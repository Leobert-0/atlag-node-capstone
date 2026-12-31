import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import { listenLoopback as listen, startPostgres } from '../workstation-postgres.mjs';
import { Pool } from 'pg';
import { createApp } from '../app.mjs';
import { processNotifications } from '../critical-notifications.mjs';
import { migrate } from '../migrate.mjs';
import { registerDemo } from '../demo-registry.mjs';
import { checkDemoReads } from './demo-reads.mjs';
import records from '../../contracts/fixtures/observations.json' with { type: 'json' };

const exec = promisify(execFile);
const tokens = Object.fromEntries(['SIM-01', 'QUEUE'].map(n => [n, randomBytes(32).toString('base64url')]));
const jpeg = await readFile(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url));
let dir, pool, ingestPool, api, ca, stopDatabase;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'atlag-ingest-'));
  ({ pool, stop: stopDatabase } = await startPostgres(dir));
  await migrate(pool);
  await migrate(pool);
  for (const [node, token] of Object.entries(tokens)) {
    await registerDemo(pool, node, token);
  }
  await pool.query(`CREATE ROLE fixture_ingest;
    GRANT SELECT, UPDATE(last_contact_at) ON nodes TO fixture_ingest;
    GRANT SELECT, UPDATE(site) ON deployments TO fixture_ingest;
    GRANT SELECT, INSERT ON observations,evidence_reports TO fixture_ingest;
    GRANT SELECT, INSERT, UPDATE(ended_at,status,next_attempt_at,cancelled_reason) ON critical_notifications TO fixture_ingest;
    GRANT SELECT, INSERT ON notification_attempts,simulated_deliveries TO fixture_ingest;
    GRANT SELECT ON simulation_settings,simulation_revisions TO fixture_ingest;
    GRANT SELECT(node_id,dep,id,captured_at,reason,digest), INSERT ON event_evidence TO fixture_ingest`);
  ingestPool = new Pool({ ...pool.options, password: pool.options.password,
    options: '-c role=fixture_ingest' });
  const openssl = process.env.OPENSSL_BIN || 'openssl';
  await exec(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')]);
  ca = await readFile(join(dir, 'cert.pem'));
  api = https.createServer({ cert: ca, key: await readFile(join(dir, 'key.pem')), minVersion: 'TLSv1.2' }, createApp(ingestPool));
  await listen(api);
});

after(async () => {
  if (api) await new Promise(resolve => api.close(resolve));
  if (ingestPool) await ingestPool.end();
  if (pool) await pool.end();
  if (stopDatabase) await stopDatabase();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
});

function put(record, options = {}) {
  const { node_id, dep, id } = record;
  const { part = 'telemetry', body = JSON.stringify(record), token = tokens[node_id], headers = {} } = options;
  const path = `/v1/nodes/${node_id}/deployments/${dep}/records/${id}/${part}`;
  return new Promise((resolve, reject) => {
    const req = https.request({ host: '127.0.0.1', port: api.address().port, method: 'PUT', path, ca,
      agent: false, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers } }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('authentication, schema, wire-byte limit, deployment and envelope fail before storage', async () => {
  const r = records[0];
  for (const [record, options, status] of [
    [r, { token: tokens.QUEUE }, 401], [r, { token: 'unknown', body: 'x'.repeat(900) }, 401],
    [r, { body: ' '.repeat(513) }, 413], [r, { body: '{' }, 400],
    [r, { headers: { 'Content-Type': 'text/plain' } }, 415],
    [{ ...r, level_cm: null }, {}, 400], [{ ...r, lon: 0 }, {}, 400],
    [{ ...r, dep: 'UNKNOWN' }, {}, 400], [{ ...r, ts: '2025-10-01T00:00:00Z' }, {}, 400],
    [r, { body: JSON.stringify(records[1]) }, 400],
  ]) assert.equal((await put(record, options)).status, status);
  assert.equal((await pool.query('SELECT * FROM observations')).rowCount, 0);
  assert.equal((await pool.query('SELECT * FROM nodes WHERE last_contact_at IS NOT NULL')).rowCount, 0);
});

test('concurrent retries, a late Warning and an uncertain clock preserve the Critical timeline', async () => {
  const critical = records[3];
  const replies = await Promise.all([put(critical), put(critical)]);
  assert.equal(replies[0].status, 200);
  assert.deepEqual(replies[0], replies[1]);
  assert.equal((await put({ ...critical, batt_v: 3.6 })).status, 409);
  assert.equal((await put(records[2])).status, 200);
  assert.equal((await put({ ...records[1], id: 'unsynced', q: ['CLOCK_UNCERTAIN'], ts: '2000-01-01T00:00:00Z' })).status, 200);
  const result = await pool.query('SELECT id, prior_alert, alert FROM alert_transitions ORDER BY measured_at');
  assert.deepEqual(result.rows, [{ id: '000003', prior_alert: null, alert: 'WARNING' },
    { id: '000004', prior_alert: 'WARNING', alert: 'CRITICAL' }]);
  assert.equal((await pool.query('SELECT * FROM observations')).rowCount, 3);
});

test('failure during contact update rolls back telemetry before ACK', async () => {
  await pool.query(`CREATE FUNCTION fail_contact() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'simulated storage failure'; END $$;
    CREATE TRIGGER stop_commit BEFORE UPDATE ON nodes FOR EACH ROW EXECUTE FUNCTION fail_contact()`);
  try {
    assert.equal((await put(records[0])).status, 503);
    assert.equal((await pool.query('SELECT * FROM observations WHERE id=$1', [records[0].id])).rowCount, 0);
  } finally {
    await pool.query('DROP TRIGGER stop_commit ON nodes');
  }
  assert.equal((await put(records[0])).status, 200);
});

test('evidence requires a committed eligible parent, valid framing, bounded size and stable metadata', async () => {
  const r = { ...records[2], id: 'event', q: [], blockage: 'PARTIAL', conf: 0.91 };
  const headers = { 'Content-Type': 'image/jpeg', 'X-Captured-At': r.ts, 'X-Event-Reason': 'NEW_ALERT' };
  const image = { part: 'evidence', body: jpeg, headers };
  assert.equal((await put(r, image)).status, 424);
  assert.equal((await put(r)).status, 200);
  assert.equal((await put(r, { ...image, body: 'no image' })).status, 400);
  assert.equal((await put(r, { ...image, body: Buffer.alloc(40001) })).status, 413);
  assert.equal((await put(records[2], image)).status, 400);
  const saved = await put(r, image);
  assert.equal(saved.status, 200);
  assert.deepEqual(await put(r, image), saved);
  assert.equal((await put(r, { ...image, headers: { ...headers, 'X-Captured-At': records[0].ts } })).status, 409);
  const stored = await pool.query('SELECT jpeg FROM event_evidence WHERE id=$1', [r.id]);
  assert.equal(stored.rowCount, 1);
  assert.deepEqual(stored.rows[0].jpeg, jpeg);
});

test('workstation queue survives partial JPEG uploads, relocation and lost receipts over TLS', async () => {
  const script = fileURLToPath(new URL('./queue_client.py', import.meta.url));
  async function replay(stage) {
    await exec(process.env.PYTHON || 'python', [script, stage, dir, String(api.address().port)], {
      env: { ...process.env, TEST_DEVICE_TOKEN: tokens.QUEUE },
    });
  }
  await replay('outage');
  assert.equal((await pool.query("SELECT id FROM observations WHERE node_id='QUEUE'")).rowCount, 7);
  assert.equal((await pool.query("SELECT id FROM event_evidence WHERE node_id='QUEUE'")).rowCount, 0);

  const start = '2026-11-03T10:45:00+08:00';
  await pool.query("UPDATE deployments SET end_at=$1 WHERE node_id='QUEUE' AND dep='DEMO-A'", [start]);
  await pool.query(`INSERT INTO deployments
    (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
    VALUES ('QUEUE','DEMO-B','Moved queue fixture',14.86,120.81,'demo-2','roi-b','datum-b',80,50,$1)`, [start]);
  await replay('relocated');
  assert.equal((await pool.query("SELECT id FROM event_evidence WHERE node_id='QUEUE'")).rowCount, 1);
  await replay('reconnect');
  const stored = await pool.query("SELECT payload FROM observations WHERE node_id='QUEUE' ORDER BY id");
  assert.equal(stored.rowCount, 9);
  assert.deepEqual(stored.rows.slice(-2).map(row => row.payload), [
    { ...records[4], node_id:'QUEUE', id:'000008', ts:'2026-11-03T10:40:00+08:00' },
    { ...records[0], node_id:'QUEUE', id:'000009', dep:'DEMO-B', lat:14.86, ts:start },
  ]);
  assert.deepEqual(stored.rows.slice(0, 6).map(row => row.payload), records.map(r => ({ ...r, node_id: 'QUEUE' })));
  const images = await pool.query("SELECT dep,id,jpeg,captured_at,reason FROM event_evidence WHERE node_id='QUEUE'");
  assert.equal(images.rowCount, 1);
  assert.deepEqual([images.rows[0].dep, images.rows[0].id], ['DEMO-A', '000007']);
  assert.deepEqual(images.rows[0].jpeg, jpeg);
  assert.equal(images.rows[0].reason, 'LOW_CONF');
  assert.equal(images.rows[0].captured_at.toISOString(), '2026-11-03T02:34:59.000Z');
  const events = await pool.query("SELECT alert FROM alert_transitions WHERE node_id='QUEUE' ORDER BY measured_at");
  assert.deepEqual(events.rows.map(row => row.alert), ['WARNING', 'CRITICAL']);
});

test('ten simulated identities and a relocation isolate late records and alert transitions', async () => {
  const start = '2026-11-03T10:00:00+08:00';
  const nodes = Array.from({ length: 10 }, (_, i) => 'LOAD-' + i);
  await Promise.all(nodes.map(async (node, i) => {
    tokens[node] = randomBytes(32).toString('base64url');
    await registerDemo(pool, node, tokens[node]);
    assert.equal((await put({ ...records[i % records.length], node_id: node })).status, 200);
  }));
  const node = nodes[0];
  await pool.query('UPDATE deployments SET end_at=$1 WHERE node_id=$2', [start, node]);
  await pool.query(`INSERT INTO deployments
    (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
    VALUES ($1,'DEMO-B','Relocated fixture',14.86,120.81,'demo-2','roi-b','datum-b',85,60,$2)`, [node, start]);
  const moved = { ...records[1], id: records[0].id, node_id: node, dep: 'DEMO-B', lat: 14.86, level_pct: 20 };
  assert.equal((await put(moved)).status, 200);
  assert.equal((await put({ ...records[1], node_id: node })).status, 400);
  const late = { ...records[3], node_id: node, ts: '2026-11-03T09:50:00+08:00' };
  assert.equal((await put(late)).status, 200);
  const counts = await pool.query('SELECT count(*)::int AS n FROM deployments WHERE node_id=ANY($1) AND end_at IS NULL', [nodes]);
  assert.equal(counts.rows[0].n, 10);
  const copies = await pool.query('SELECT dep FROM observations WHERE node_id=$1 AND id=$2 ORDER BY dep', [node, moved.id]);
  assert.deepEqual(copies.rows.map(row => row.dep), ['DEMO-A', 'DEMO-B']);
  const events = await pool.query('SELECT dep,alert FROM alert_transitions WHERE node_id=$1', [node]);
  assert.deepEqual(events.rows, [{ dep: 'DEMO-A', alert: 'CRITICAL' }]);
});

test('synthetic read service on the ingested database', async t => {
  await checkDemoReads(t, { pool, put, tokens, listen, ingestPool, ingestServer: api, directory: dir,
    tls: { cert: ca, key: await readFile(join(dir, 'key.pem')), minVersion: 'TLSv1.2' } });
});

test('only a trusted measurement can confirm its effective settings revision', async () => {
  const node = 'CONFIG';
  tokens[node] = randomBytes(32).toString('base64url');
  await registerDemo(pool,node,tokens[node]);
  const before = { ...records[0], node_id:node };
  const current = { ...records[1], node_id:node };
  await pool.query('INSERT INTO site_thresholds VALUES ($1,$2,1,$3,65,80,1,2)', [node,current.dep,current.ts]);
  const send = (record, version) => put(record, { headers:{ 'X-Settings-Version':version } });
  for (const version of ['-1','01','1.0','2147483648','2','0']) {
    assert.equal((await send(current,version)).status,400);
  }
  assert.equal((await send({ ...current, q:['CLOCK_UNCERTAIN'] },1)).status,400);
  assert.equal((await send(before,1)).status,400);
  const accepted = await send(current,1);
  assert.equal(accepted.status,200);
  assert.equal(accepted.body.applied_version,1);
  assert.deepEqual(await send(current,1),accepted);
  assert.equal((await put(current)).status,409);
  assert.equal((await send(before,0)).body.applied_version,0);
  const { rows } = await pool.query('SELECT applied_version FROM observations WHERE node_id=$1 ORDER BY measured_at',[node]);
  assert.deepEqual(rows.map(row => row.applied_version),[0,1]);
});

test('HTTPS Critical receipt stays identical across a simulated delivery failure and a retry', async () => {
  const node = 'NOTICE';
  tokens[node] = randomBytes(32).toString('base64url');
  await registerDemo(pool,node,tokens[node]);
  const ts = new Date(Date.now()-1000).toISOString().replace(/\.\d+Z$/,'Z');
  const record = { ...records[3], node_id:node, ts };
  const reply = await put(record);
  assert.equal(reply.status,200);
  assert.deepEqual(Object.keys(reply.body).sort(),['dep','id','node_id','part','sha256']);
  const now = Date.now()+100;
  await processNotifications(ingestPool,new Date(now),'UNAVAILABLE');
  assert.deepEqual(await put(record),reply);
  await processNotifications(ingestPool,new Date(now+5000));
  const { rows } = await pool.query('SELECT * FROM demo_critical_notifications WHERE node_id=$1',[node]);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].attempts.map(a=>a.outcome),['FAILED','DELIVERED']);
});
