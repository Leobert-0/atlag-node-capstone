import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Pool } from 'pg';
import { request } from 'playwright-core';
import { createApp } from '../app.mjs';
import { registerDemo } from '../demo-registry.mjs';
import { changeHold, purgeExpired, startRetentionWorker } from '../demo-retention.mjs';
import { loopbackCertificate, operatorGrants } from '../live-workstation.mjs';
import { migrate } from '../migrate.mjs';
import { provisionAccount } from '../operator-auth.mjs';
import { commitPart, sha256 } from '../store.mjs';
import { listenLoopback, startPostgres } from '../workstation-postgres.mjs';
import records from '../../contracts/fixtures/observations.json' with { type:'json' };

test('SW-07 scheduled cleanup coalesces ticks, retries safely and drains on shutdown', async () => {
  let tick, finish, failed = 0, calls = 0;
  const pool = { async query() {
    calls++;
    if (calls === 2) throw new Error('private database detail');
    if (calls === 3) await new Promise(resolve => { finish = resolve; });
    return { rowCount:0 };
  } };
  const stop = await startRetentionWorker(pool, {
    schedule(callback, ms) {
      assert.equal(ms, 60_000);
      tick = callback;
      return { unref() {} };
    },
    onFailure(...args) { assert.equal(args.length, 0); failed++; },
  });
  assert.equal(calls, 1);
  await tick();
  assert.equal(failed, 1);
  const pass = tick();
  assert.equal(tick(), pass);
  let stopped = false;
  const closing = stop().then(() => { stopped = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  finish();
  await closing;
  await tick();
  assert.equal(calls, 3);
});

test('SW-07 restored monitoring evidence expires across previews, exports, holds and replay', async t => {
  const root = await mkdtemp(join(tmpdir(), 'atlag-retention-'));
  const source = join(root, 'source');
  const restored = join(root, 'restore');
  let db, stopWorker;
  const pools = [], servers = [], clients = [];
  async function closeDatabase() {
    if (!db) return;
    await db.pool.end();
    await db.stop();
    db = null;
  }
  t.after(async () => {
    await stopWorker?.();
    for (const client of clients) await client.dispose();
    for (const server of servers) await new Promise(resolve => server.close(resolve));
    for (const pool of pools) await pool.end();
    await closeDatabase();
    await rm(root, { recursive:true, force:true, maxRetries:12, retryDelay:150 });
  });
  db = await startPostgres(source, { persistent:true });
  await migrate(db.pool);
  await db.pool.query(`CREATE ROLE demo_reader;
    ${operatorGrants};
    CREATE ROLE cleanup;
    GRANT SELECT(evidence_ref,captured_at), UPDATE(jpeg,removed_at) ON simulated_purge_candidates TO cleanup;
    GRANT INSERT(evidence_ref,action,recorded_at) ON evidence_retention_events TO cleanup`);
  const password = randomBytes(24).toString('hex');
  await provisionAccount(db.pool, 'officer', 'Officer', password);
  const bytes = await readFile(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url));
  const record = records[2];
  const capture = Date.parse(record.ts);
  const end = new Date(capture + 720 * 3600_000);
  const before = new Date(end.getTime() - 1);
  const key = node => [node, record.dep, record.id];
  const upload = (node, capturedAt) => commitPart(db.pool, key(node), 'evidence',
    { capturedAt, reason:'NEW_ALERT', bytes }, sha256(bytes));
  const refs = {};
  for (const node of ['EXPIRED','HELD','FRESH','FIELD']) {
    await registerDemo(db.pool, node, randomBytes(32).toString('base64url'));
    const ts = new Date(capture + (node === 'FRESH' ? 60_000 : 0)).toISOString();
    const sample = { ...record, ts, node_id:node, q:[], blockage:'PARTIAL', conf:0.92 };
    await commitPart(db.pool, key(node), 'telemetry', sample, sha256(JSON.stringify(sample)), null, {}, ts);
    await upload(node, ts);
    const result = await db.pool.query(`UPDATE event_evidence SET received_at=captured_at + interval '1 hour'
      WHERE node_id=$1 RETURNING evidence_ref`, [node]);
    refs[node] = result.rows[0].evidence_ref;
  }
  await db.pool.query("UPDATE nodes SET simulated=false WHERE node_id='FIELD'");
  assert.equal(await changeHold(db.pool, 'hold', refs.HELD, 'case-7', before), 1);
  // Make a cold copy of a stopped, temporary cluster. Reopen only the copy.
  await closeDatabase();
  await cp(source, restored, { recursive:true, errorOnExist:true, force:false });
  db = await startPostgres(restored, { persistent:true });
  await migrate(db.pool);
  function role(name) {
    const pool = new Pool({ ...db.pool.options, password:db.pool.options.password, options:'-c role=' + name });
    pools.push(pool);
    return pool;
  }
  const reader = role('demo_reader'), maintenance = role('cleanup');
  await assert.rejects(maintenance.query('SELECT jpeg FROM simulated_purge_candidates'), { code:'42501' });
  await assert.rejects(maintenance.query('SELECT * FROM event_evidence'), { code:'42501' });
  await assert.rejects(reader.query('SELECT * FROM simulated_purge_candidates'), { code:'42501' });
  let now = before;
  const clock = () => now;
  const tls = await loopbackCertificate(root);
  async function open(options) {
    const server = https.createServer(tls, createApp(db.pool, { ...options, clock }));
    servers.push(server);
    const origin = 'https://127.0.0.1:' + await listenLoopback(server);
    const client = await request.newContext({ baseURL:origin, ignoreHTTPSErrors:true, extraHTTPHeaders:{ Origin:origin } });
    clients.push(client);
    return client;
  }
  const officer = await open({ operatorPool:reader });
  const demo = await open({ demoPool:reader });
  const api = '/v1/operator';
  assert.equal((await officer.post(api + '/session', { data:{ username:'officer', password } })).status(), 200);
  const photo = node => officer.get(api + '/evidence/' + refs[node]);
  const stored = async node => (await db.pool.query(
    'SELECT jpeg IS NOT NULL AS present FROM event_evidence WHERE node_id=$1', [node])).rows[0].present;
  for (const node of ['EXPIRED','HELD']) {
    const response = await photo(node);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['cache-control'], 'no-store');
  }
  now = end;
  // The API must withhold expired bytes even if cleanup cannot commit.
  await db.pool.query('REVOKE INSERT(evidence_ref,action,recorded_at) ON evidence_retention_events FROM cleanup');
  await assert.rejects(startRetentionWorker(maintenance, { clock }), { code:'42501' });
  assert.ok(await stored('EXPIRED'));
  for (const node of ['EXPIRED','HELD']) {
    assert.equal((await photo(node)).status(), 404);
    const detail = await (await officer.get(api + '/deployments/' + node + '/DEMO-A')).json();
    assert.equal(detail.deployment.evidence.status, 'EXPIRED');
    assert.equal(detail.deployment.evidence.ref, null);
    const history = await (await officer.get(api + '/history?node=' + node)).json();
    assert.equal(history.observations[0].evidence_ref, null);
    assert.equal(history.observations[0].evidence_status, 'EXPIRED');
  }
  assert.equal((await officer.get(api + '/history.csv')).status(), 403);
  const csv = await (await demo.get('/v1/demo/history.csv')).text();
  assert.ok(csv.includes(refs.FRESH));
  for (const node of ['EXPIRED','HELD','FIELD']) assert.ok(!csv.includes(refs[node]));
  assert.ok(!csv.includes('case-7'));
  await db.pool.query('GRANT INSERT(evidence_ref,action,recorded_at) ON evidence_retention_events TO cleanup');
  let tick;
  stopWorker = await startRetentionWorker(maintenance, { clock, schedule(fn) { tick = fn; return { unref() {} }; } });
  assert.equal(await stored('EXPIRED'), false);
  assert.equal((await photo('FRESH')).status(), 200);
  assert.equal((await photo('FIELD')).status(), 404);
  await upload('EXPIRED', record.ts);
  assert.equal(await stored('EXPIRED'), false);
  now = before;
  const rewound = await (await officer.get(api + '/deployments/EXPIRED/DEMO-A')).json();
  assert.equal(rewound.deployment.evidence.status, 'EXPIRED');
  assert.equal(rewound.deployment.evidence.ref, null);
  assert.ok(!(await (await demo.get('/v1/demo/history.csv')).text()).includes(refs.EXPIRED));
  now = new Date(end.getTime() + 60_000);
  const counts = await Promise.all([tick(), purgeExpired(maintenance, now)]);
  assert.deepEqual(counts.sort(), [0,1]);
  assert.equal(await stored('HELD'), true);
  assert.equal(await stored('FIELD'), true);
  assert.equal(await changeHold(db.pool, 'release', refs.HELD, 'case-7', now), 1);
  assert.equal(await stored('HELD'), false);
  const audit = await db.pool.query(`SELECT node_id,db_actor FROM evidence_retention_events
    JOIN event_evidence USING(evidence_ref) WHERE action='purge' ORDER BY node_id`);
  assert.deepEqual(audit.rows.map(r => [r.node_id,r.db_actor]),
    [['EXPIRED','cleanup'],['FRESH','cleanup'],['HELD','postgres']]);
});
