// SW-13 workstation exercise. Synthetic nodes send to the real HTTPS service
// process while operators read, some nodes lose contact, PostgreSQL restarts
// and one node moves. Every stored effect is compared with the input trace.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { encodeObservation } from 'atlag-telemetry-contract';
import { loopbackCertificate, operatorGrants } from '../live-workstation.mjs';
import { migrate } from '../migrate.mjs';
import { provisionAccount } from '../operator-auth.mjs';
import { deliver, deviceToken, frame } from '../simulation-feed.mjs';
import { commitPart, sha256 } from '../store.mjs';
import { reservePort, startPostgres } from '../workstation-postgres.mjs';
import records from '../../contracts/fixtures/observations.json' with { type: 'json' };

const backend = fileURLToPath(new URL('../', import.meta.url));
const { lat, lon } = records[0];
const id = r => [r.node_id, r.dep, r.id].join('/');
const wire = ms => new Date(ms).toISOString().replace('.000Z', 'Z');

export function percentiles(values) {
  if (!values.length) return { count: 0, p50: null, p95: null, max: null };
  const sorted = [...values].sort((a, b) => a - b);
  const at = q => Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(1));
  return { count: sorted.length, p50: at(.5), p95: at(.95), max: at(1) };
}

// Build each node's readings first. The recorded cycle supplies conditions,
// intervals and images. Only identity, time and coordinates change here.
export function buildTrace(node, count, profile, end, moveAt = null) {
  const messages = [];
  let site = { node_id: node, dep: 'DEMO-A', lat, lon, step: 0, sequence: 1, profile };
  let offset = 0;
  for (let i = 0; i < count; i++) {
    if (i === moveAt) site = { ...site, dep: 'DEMO-B', step: 0, sequence: 1 };
    const message = frame({ ...site, due_at: new Date(offset) });
    messages.push({ offset, message });
    offset += message.record.next_min * 60_000;
    site = { ...site, step: message.next, sequence: site.sequence + 1 };
  }
  const shift = end - messages.at(-1).offset;
  return messages.map(({ offset: at, message }) => {
    message.record.ts = wire(at + shift);
    return { ...message, due_at: at + shift };
  });
}

export function expectedTransitions(messages) {
  const held = new Map();
  const events = [];
  for (const { record } of messages) {
    const site = record.node_id + '/' + record.dep;
    if ((held.get(site) ?? null) !== record.alert) events.push([id(record), held.get(site) ?? null, record.alert]);
    held.set(site, record.alert);
  }
  return events;
}

const transitionSql = 'SELECT node_id,dep,id,prior_alert,alert FROM alert_transitions ORDER BY node_id,dep,measured_at,id';
const transitionRows = async pool => (await pool.query(transitionSql)).rows.map(r => [id(r), r.prior_alert, r.alert]);

async function statementTimes(directory) {
  const groups = { insert_observation: [], commit: [], read_status: [], read_history: [] };
  for (const name of await readdir(directory)) {
    const text = await readFile(join(directory, name), 'utf8');
    for (const entry of text.split(/^(?=\d{4}-\d\d-\d\d )/m)) {
      const found = /duration: ([\d.]+) ms\s+(?:execute [^:]+|statement): ([\s\S]*)/.exec(entry);
      if (!found) continue;
      const [, ms, sql] = found;
      const group = /INSERT INTO observations/.test(sql) ? 'insert_observation' : /^\s*COMMIT/.test(sql) ? 'commit'
        : /page AS MATERIALIZED/.test(sql) ? 'read_history' : /FROM demo_deployments d/.test(sql) ? 'read_status' : null;
      if (group) groups[group].push(Number(ms));
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([name, times]) => [name, percentiles(times)]));
}

export async function exercise({ seconds = 40, nodes = 12, interval = 250 } = {}) {
  assert.ok(nodes >= 10 && nodes <= 50 && seconds >= 20 && interval >= 50, 'Use 10-50 nodes, 20 s or more and 50 ms or more');
  const dir = await mkdtemp(join(tmpdir(), 'atlag-reliability-'));
  const source = join(dir, 'source'), backup = join(dir, 'backup'), timings = join(dir, 'timings');
  const settings = ['logging_collector=on', 'log_directory=' + timings.replaceAll('\\', '/'), 'log_min_duration_statement=0',
    'log_parameter_max_length=0', 'log_line_prefix=%m_'];
  let db, restored, service, serviceLog = '', serviceExit = null;
  const failures = [];
  try {
    db = await startPostgres(source, { persistent: true, settings });
    await migrate(db.pool);
    const { port: dbPort, password } = db.pool.options;
    await db.pool.query(`CREATE ROLE demo_reader; CREATE ROLE replay_ingest; ${operatorGrants};
      GRANT SELECT,UPDATE(last_contact_at) ON nodes TO replay_ingest;
      GRANT SELECT,UPDATE(site) ON deployments TO replay_ingest;
      GRANT SELECT,INSERT ON observations,evidence_reports TO replay_ingest;
      GRANT SELECT,INSERT,UPDATE(ended_at,status,next_attempt_at,cancelled_reason) ON critical_notifications TO replay_ingest;
      GRANT SELECT,INSERT ON notification_attempts,simulated_deliveries TO replay_ingest;
      GRANT SELECT ON simulation_settings,simulation_revisions TO replay_ingest;
      GRANT SELECT(node_id,dep,id,captured_at,reason,digest),INSERT ON event_evidence TO replay_ingest`);
    const passwords = {};
    for (const role of ['Officer', 'Maintenance', 'Viewer']) {
      passwords[role] = randomBytes(20).toString('hex');
      await provisionAccount(db.pool, role.toLowerCase(), role, passwords[role]);
    }

    // Three nodes lose contact. The last of them moves while it is offline.
    const names = Array.from({ length: nodes }, (_, i) => 'LOAD-' + String(i).padStart(2, '0'));
    const offline = new Set(names.slice(-3));
    const mover = names.at(-1);
    const count = Math.floor(seconds * 1000 / interval);
    const end = Math.floor(Date.now() / 1000) * 1000 - 60_000;
    const traces = new Map(names.map((node, i) => [node, buildTrace(node, count, i % 3 ? 'fault' : 'camera', end,
      node === mover ? Math.floor(count / 2) : null)]));
    for (const [node, trace] of traces) {
      const move = trace.find(({ record }) => record.dep === 'DEMO-B');
      await db.pool.query('INSERT INTO nodes(node_id,token_hash,simulated) VALUES ($1,$2,true)',
        [node, sha256(deviceToken(password, node))]);
      for (const [dep, start, stop] of [['DEMO-A', trace[0].record.ts, move?.record.ts], ...(move ? [['DEMO-B', move.record.ts]] : [])]) {
        await db.pool.query(`INSERT INTO deployments
          (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at,end_at)
          VALUES ($1,$2,'Synthetic load',$3,$4,'load','roi-fixture','datum-fixture',80,50,$5,$6)`, [node, dep, lat, lon, start, stop]);
      }
    }
    const all = [...traces.values()].flat();

    // Run the documented entry point in its own process.
    const tls = await loopbackCertificate(dir);
    const port = await reservePort();
    const url = role => `postgres://postgres:${password}@127.0.0.1:${dbPort}/postgres?options=${encodeURIComponent('-c role=' + role)}`;
    const env = { ...process.env, PORT: String(port), DATABASE_URL: url('replay_ingest'), OPERATOR_DATABASE_URL: url('demo_reader'),
      TLS_KEY_FILE: join(dir, 'key.pem'), TLS_CERT_FILE: join(dir, 'cert.pem') };
    for (const name of ['DEMO_READ_DATABASE_URL', 'DEMO_RETENTION_SCHEDULE', 'OPERATOR_DASHBOARD_DIR']) delete env[name];
    service = spawn(process.execPath, ['server.mjs'], { cwd: backend, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    service.stderr.on('data', chunk => { serviceLog += chunk; });
    service.on('exit', code => { serviceExit = code ?? 'signal'; });
    const origin = 'https://127.0.0.1:' + port;
    const connection = { port, ca: tls.cert, key: password,
      jpeg: await readFile(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url)) };

    function api(path, { method = 'GET', body, cookie } = {}) {
      return new Promise((resolve, reject) => {
        const started = performance.now();
        const req = request(origin + '/v1/operator' + path, { method, ca: tls.cert, agent: false, signal: AbortSignal.timeout(10_000),
          headers: { Origin: origin, ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) } }, res => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', chunk => { text += chunk; });
          res.on('error', reject);
          res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - started, headers: res.headers,
            data: res.headers['content-type']?.includes('json') ? JSON.parse(text) : null }));
        });
        req.on('error', reject);
        req.end(body && JSON.stringify(body));
      });
    }
    // Commit telemetry but discard the reply. The node must send it again.
    function loseReply({ record, version }) {
      return new Promise((resolve, reject) => {
        const req = request({ host: '127.0.0.1', port, ca: tls.cert, agent: false, method: 'PUT', signal: AbortSignal.timeout(5000),
          path: `/v1/nodes/${record.node_id}/deployments/${record.dep}/records/${record.id}/telemetry`,
          headers: { Authorization: 'Bearer ' + deviceToken(password, record.node_id), 'Content-Type': 'application/json' } }, res => {
          const { statusCode } = res;
          res.destroy();
          resolve(statusCode === 200);
        });
        req.on('error', reject);
        req.end(encodeObservation(record));
      });
    }
    for (let tries = 0; ; tries++) {
      assert.equal(serviceExit, null, 'Service stopped during startup: ' + serviceLog);
      if (await api('/session').then(r => r.status === 401, () => false)) break;
      assert.ok(tries < 75, 'Service did not start');
      await delay(200);
    }

    const start = performance.now();
    const elapsed = () => performance.now() - start;
    const outage = { from: .1 * seconds * 1000, until: .6 * seconds * 1000 };
    const stopAt = .62 * seconds * 1000;
    const window = { stopped: null, ready: null, firstAck: null };
    const metrics = { connected: [], backlog: [], reads: { overview: [], detail: [], history: [], viewer: [] },
      lostReplies: 0, retries: 0, unavailableReads: 0, backlogs: {} };
    const acknowledged = new Map();
    const database = { down: false, recovered: null };

    async function sendTrace(node) {
      const trace = traces.get(node);
      let next = 0;
      while (next < trace.length) {
        const due = next * interval;
        if (elapsed() < due) await delay(due - elapsed());
        if (offline.has(node) && elapsed() >= outage.from && elapsed() < outage.until) {
          await delay(outage.until - elapsed());
          metrics.backlogs[node] = { from: elapsed(), readings: Math.min(trace.length, Math.floor(elapsed() / interval) + 1) - next };
        }
        const message = trace[next];
        const backlog = metrics.backlogs[node];
        for (let attempt = 0; ; attempt++) {
          assert.ok(attempt < 300 && serviceExit === null, 'Delivery stopped for ' + id(message.record) + '. ' + serviceLog);
          try {
            if (attempt === 0 && next % 10 === 3 && await loseReply(message)) metrics.lostReplies++;
            const began = performance.now();
            await deliver(connection, message);
            const took = performance.now() - began;
            (backlog && !backlog.done ? metrics.backlog : metrics.connected).push(took);
            break;
          } catch {
            metrics.retries++;
            await delay(100);
          }
        }
        acknowledged.set(id(message.record), elapsed());
        if (window.ready !== null) window.firstAck ??= elapsed();
        next++;
        if (backlog && !backlog.done && next * interval >= elapsed()) backlog.done = elapsed();
      }
      if (metrics.backlogs[node]) metrics.backlogs[node].done ??= elapsed();
    }

    let sending = true;
    async function readAs(role) {
      const login = await api('/session', { method: 'POST', body: { username: role.toLowerCase(), password: passwords[role] } });
      assert.equal(login.status, 200, role + ' sign-in');
      const cookie = login.headers['set-cookie'][0].split(';')[0];
      const paths = role === 'Viewer' ? [['viewer', '/overview']] : role === 'Maintenance' ? [['overview', '/maintenance'], ['detail', '/deployments/LOAD-01/DEMO-A']]
        : [['overview', '/overview'], ['detail', '/deployments/LOAD-00/DEMO-A'], ['history', '/history?limit=50']];
      for (let i = 0; sending; i++) {
        const [kind, path] = paths[i % paths.length];
        const began = elapsed();
        const reply = await api(path, { cookie }).catch(error => ({ status: 0, error }));
        if (reply.status === 200) metrics.reads[kind].push(reply.ms);
        // A refused read counts as downtime only if it overlapped the restart.
        else if (window.stopped !== null && (database.down || began < database.recovered)) metrics.unavailableReads++;
        else failures.push(role + ' ' + path + ' returned ' + (reply.status || reply.error.message));
        await delay(400);
      }
      return cookie;
    }

    async function restartDatabase() {
      await delay(stopAt - elapsed());
      database.down = true;
      window.stopped = elapsed();
      await db.pool.end();
      await db.stop();
      db = null;
      window.beforeBackup = new Set(acknowledged.keys());
      // A cold copy of the stopped cluster is the backup for the restore below.
      await cp(source, backup, { recursive: true, errorOnExist: true, force: false });
      db = await startPostgres(source, { persistent: true, port: dbPort, settings });
      window.ready = elapsed();
      await delay(1000);
      database.recovered = elapsed();
      database.down = false;
    }

    const readers = Promise.all(['Officer', 'Maintenance', 'Viewer'].map(readAs));
    readers.catch(() => {});
    const restart = restartDatabase();
    restart.catch(() => {});
    try {
      await Promise.all([...names.map(sendTrace), restart]);
    } finally { sending = false; }
    const duration = elapsed();
    const [officer] = await readers;
    assert.deepEqual(failures, []);
    assert.equal(serviceExit, null, 'The service must survive the database restart');

    // Compare stored readings, order, transitions and images with the trace.
    const { rows } = await db.pool.query('SELECT node_id,dep,id,payload,received_at FROM observations ORDER BY node_id,dep,measured_at,id');
    assert.equal(rows.length, all.length);
    assert.deepEqual(rows.map(r => r.payload), all.map(m => m.record));
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].node_id === rows[i - 1].node_id && rows[i].dep === rows[i - 1].dep) {
        assert.ok(rows[i].received_at >= rows[i - 1].received_at, 'Out of order receipt at ' + id(rows[i]));
      }
    }
    const transitions = expectedTransitions(all);
    assert.deepEqual(await transitionRows(db.pool), transitions);
    const images = all.filter(m => m.reason).map(m => id(m.record));
    const imageSql = 'SELECT node_id,dep,id,sha256(jpeg) AS stored,digest FROM event_evidence ORDER BY node_id,dep,captured_at,id';
    const stored = (await db.pool.query(imageSql)).rows;
    assert.deepEqual(stored.map(id), images);
    for (const image of stored) assert.ok(image.stored.equals(image.digest) && image.digest.equals(sha256(connection.jpeg)));

    // Live counts exclude the closed installation. History retains it.
    const live = await api('/overview', { cookie: officer });
    assert.equal(live.status, 200, 'The session survives the database restart');
    const latest = new Map(all.map(m => [m.record.node_id, m.record]));
    assert.equal(live.data.counts.registered, nodes);
    assert.equal(live.data.counts.online, nodes);
    assert.equal(live.data.counts.open_alerts, [...latest.values()].filter(r => r.alert).length);
    assert.deepEqual(live.data.deployments.map(d => id(d.latest)), names.map(node => id(latest.get(node))));
    let archived = 0, cursor = null;
    do {
      const page = await api('/history?limit=1000&node=' + mover + '&dep=DEMO-A' + (cursor ? '&cursor=' + cursor : ''), { cookie: officer });
      assert.equal(page.status, 200);
      assert.ok(page.data.observations.every(o => o.closed));
      archived += page.data.observations.length;
      cursor = page.data.next_cursor;
    } while (cursor);
    assert.equal(archived, traces.get(mover).filter(m => m.record.dep === 'DEMO-A').length);
    await db.pool.end();
    await db.stop();
    db = null;

    // Open the backup. Every reading acknowledged before the copy must exist.
    // Later acknowledged readings are absent, which measures the recovery gap.
    const restoreStarted = performance.now();
    restored = await startPostgres(backup, { persistent: true });
    await migrate(restored.pool);
    const restoreMs = performance.now() - restoreStarted;
    const kept = new Set((await restored.pool.query('SELECT node_id,dep,id FROM observations')).rows.map(id));
    for (const key of window.beforeBackup) assert.ok(kept.has(key), 'Acknowledged reading missing from backup: ' + key);
    const keptImages = (await restored.pool.query(imageSql)).rows;
    for (const image of keptImages) assert.ok(image.stored.equals(image.digest));
    for (const key of images) if (window.beforeBackup.has(key)) assert.ok(keptImages.some(row => id(row) === key), 'Missing image ' + key);
    // If a node still held its later readings, sending everything again must
    // rebuild the same history. Early identities exercise duplicate handling.
    for (const { record, reason } of all) {
      const key = [record.node_id, record.dep, record.id];
      await commitPart(restored.pool, key, 'telemetry', record, sha256(encodeObservation(record)));
      if (reason) await commitPart(restored.pool, key, 'evidence',
        { capturedAt: record.ts, reason, bytes: connection.jpeg }, sha256(connection.jpeg));
    }
    assert.equal((await restored.pool.query('SELECT 1 FROM observations')).rowCount, all.length);
    assert.deepEqual(await transitionRows(restored.pool), transitions);
    assert.deepEqual((await restored.pool.query(imageSql)).rows.map(id), images);

    const round = value => Number((value / 1000).toFixed(2));
    return {
      scope: 'SYNTHETIC_WORKSTATION',
      workload: { nodes, seconds_planned: seconds, seconds_measured: round(duration), send_interval_ms: interval, readings: all.length,
        images: images.length, transitions: transitions.length, simulated_days_per_node: Number(((all.at(-1).due_at - all[0].due_at) / 86_400_000).toFixed(1)),
        operator_sessions: 3, lost_replies: metrics.lostReplies, retries: metrics.retries },
      connected_delivery_ms: percentiles(metrics.connected),
      backlog_delivery_ms: percentiles(metrics.backlog),
      backlog: Object.fromEntries(Object.entries(metrics.backlogs).map(([node, b]) =>
        [node, { queued_readings: b.readings, outage_s: round(outage.until - outage.from), drained_s: round(b.done - b.from) }])),
      database_restart: { unavailable_s: round(window.ready - window.stopped), first_ack_after_ready_s: round(window.firstAck - window.ready),
        reads_refused: metrics.unavailableReads, service_restarted: false },
      operator_reads_ms: Object.fromEntries(Object.entries(metrics.reads).map(([k, v]) => [k, percentiles(v)])),
      database_statements_ms: await statementTimes(timings),
      restore: { open_s: round(restoreMs), readings_in_backup: kept.size, acknowledged_after_backup: all.length - kept.size,
        images_in_backup: keptImages.length },
    };
  } finally {
    if (service && serviceExit === null) {
      const closed = new Promise(resolve => service.once('exit', resolve));
      service.kill();
      await closed;
    }
    for (const cluster of [db, restored]) {
      if (!cluster) continue;
      if (!cluster.pool.ending) await cluster.pool.end();
      await cluster.stop();
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { seconds: { type: 'string', default: '40' }, nodes: { type: 'string', default: '12' },
    interval: { type: 'string', default: '250' }, output: { type: 'string' } } });
  const report = JSON.stringify(await exercise({ seconds: Number(values.seconds), nodes: Number(values.nodes),
    interval: Number(values.interval) }), null, 2);
  if (values.output) await writeFile(values.output, report + '\n', { flag: 'wx' });
  console.log(report);
}
