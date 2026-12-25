// SW-14 rehearsal on temporary databases with synthetic nodes. It installs an
// earlier schema, upgrades it while keeping history, loses the server, restores
// from the archive, rolls back and checks access boundaries and logs.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { openPool } from '../database.mjs';
import { archiveStatus, enableArchive, finishRestore, flushArchive, prepareRestore } from '../deploy/archive.mjs';
import { install, purposes } from '../deploy/install.mjs';
import { preflight } from '../deploy/preflight.mjs';
import { loopbackCertificate } from '../live-workstation.mjs';
import { migrate, migrations } from '../migrate.mjs';
import { provisionAccount } from '../operator-auth.mjs';
import { deliver, deviceToken } from '../simulation-feed.mjs';
import { commitPart, sha256 } from '../store.mjs';
import { encodeObservation } from 'atlag-telemetry-contract';
import { reservePort, startPostgres } from '../workstation-postgres.mjs';
import { buildTrace } from './reliability.mjs';

const backend = fileURLToPath(new URL('../', import.meta.url));
const secret = () => randomBytes(24).toString('hex');
const previous = migrations.length - 1;
// Run a documented command. Its output must never contain a credential.
const run = (file, args, env) => promisify(execFile)(process.execPath, [join(backend, 'deploy', file), ...args],
  { cwd: backend, env, windowsHide: true, timeout: 60_000 });

async function register(pool, node, token, simulated, [first]) {
  const { lat, lon, ts } = first.record;
  await pool.query('INSERT INTO nodes(node_id,token_hash,simulated) VALUES ($1,$2,$3)', [node, sha256(token), simulated]);
  await pool.query(`INSERT INTO deployments
    (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
    VALUES ($1,'DEMO-A','Synthetic staging',$2,$3,'staging','roi-fixture','datum-fixture',80,50,$4)`, [node, lat, lon, ts]);
}

export async function rehearse() {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-deployment-'));
  const primary = join(dir, 'primary'), archive = join(dir, 'archive'), backup = join(dir, 'backup');
  const clusters = new Set(), pools = new Set();
  let service, log = '';
  const report = {};
  const open = (db, database) => {
    const pool = openPool({ ...db.pool.options, password: db.pool.options.password, database });
    pools.add(pool);
    return pool;
  };
  async function start(directory, port) {
    const db = await startPostgres(directory, { persistent: true, port });
    clusters.add(db);
    return db;
  }
  async function stop(db, mode) {
    clusters.delete(db);
    for (const pool of pools) await pool.end();
    pools.clear();
    await db.pool.end();
    await db.stop(mode);
  }
  async function stopService() {
    if (!service) return;
    const child = service;
    service = null;
    if (child.exitCode !== null) return;
    const closed = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await closed;
  }
  try {
    // Fresh installation of the previous schema, with archiving.
    let db = await start(primary);
    const { port: dbPort, password: ownerPassword } = db.pool.options;
    await db.pool.query('CREATE DATABASE atlag_simulation');
    await db.pool.query('CREATE DATABASE atlag_field');
    await enableArchive(db.pool, archive);
    await stop(db);
    db = await start(primary, dbPort);

    const passwords = Object.fromEntries(['sim', 'field'].map(side =>
      [side, Object.fromEntries(purposes.map(p => [p, secret()]))]));
    let simulation = open(db, 'atlag_simulation');
    const field = open(db, 'atlag_field');
    await install(simulation, { prefix: 'atlag_sim', passwords: passwords.sim, through: previous });
    await install(field, { prefix: 'atlag_field', passwords: passwords.field });
    await assert.rejects(install(field, { prefix: 'atlag_field', passwords: { ...passwords.field, cleanup: 'short' } }), /at least 24/);

    const deviceKey = secret(), fieldToken = randomBytes(32).toString('base64url');
    const end = Math.floor(Date.now() / 1000) * 1000 - 60_000;
    const traces = ['STAGE-01', 'STAGE-02'].map(node => buildTrace(node, 24, 'camera', end));
    for (const trace of traces) {
      const node = trace[0].record.node_id;
      await register(simulation, node, deviceToken(deviceKey, node), true, trace);
    }
    // A stand-in for a field record. It is synthetic, but it is not marked as simulated.
    const [fieldMessage] = buildTrace('FIELD-01', 1, 'fault', end);
    await register(field, 'FIELD-01', fieldToken, false, [fieldMessage]);
    await commitPart(field, ['FIELD-01', 'DEMO-A', fieldMessage.record.id], 'telemetry', fieldMessage.record,
      sha256(encodeObservation(fieldMessage.record)));
    const officer = secret();
    await provisionAccount(simulation, 'officer', 'Officer', officer);

    // The documented service in its own process, using restricted logins only.
    const tls = await loopbackCertificate(dir);
    const dashboard = join(dir, 'dashboard');
    await mkdir(dashboard);
    await writeFile(join(dashboard, 'index.html'), '<!doctype html><title>Staging</title>');
    const port = await reservePort();
    const login = (side, purpose, database) =>
      `postgres://atlag_${side}_${purpose}:${passwords[side][purpose]}@127.0.0.1:${dbPort}/${database}`;
    const env = { PORT: String(port), PUBLIC_HOST: '127.0.0.1', DATABASE_URL: login('sim', 'ingest', 'atlag_simulation'),
      OPERATOR_DATABASE_URL: login('sim', 'operator', 'atlag_simulation'), DEMO_RETENTION_SCHEDULE: '1',
      DEMO_RETENTION_DATABASE_URL: login('sim', 'cleanup', 'atlag_simulation'), OPERATOR_DASHBOARD_DIR: dashboard,
      TLS_KEY_FILE: join(dir, 'key.pem'), TLS_CERT_FILE: join(dir, 'cert.pem') };
    const origin = 'https://127.0.0.1:' + port;
    const connection = { port, ca: tls.cert, key: deviceKey,
      jpeg: await readFile(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url)) };
    const call = (path, { method = 'GET', body, headers } = {}) => new Promise((resolve, reject) => {
      const req = request(origin + path, { method, ca: tls.cert, agent: false, signal: AbortSignal.timeout(10_000),
        headers: { Origin: origin, ...(body && { 'Content-Type': 'application/json' }), ...headers } }, res => {
        let text = '';
        res.setEncoding('utf8').on('data', chunk => { text += chunk; }).on('error', reject)
          .on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end(body);
    });
    async function startService(extra = {}) {
      const inherited = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME'].flatMap(k => process.env[k] ? [[k, process.env[k]]] : []));
      service = spawn(process.execPath, ['server.mjs'], { cwd: backend, env: { ...inherited, ...env, ...extra },
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      for (const stream of [service.stdout, service.stderr]) stream.on('data', chunk => { log += chunk; });
      for (let i = 0; ; i++) {
        if (await call('/v1/health').then(r => r.status === 200, () => false)) return;
        assert.ok(i < 100 && service.exitCode === null, 'Service did not start. ' + log);
        await delay(200);
      }
    }
    const readings = async pool => new Set((await pool.query("SELECT node_id || '/' || id AS key FROM observations")).rows.map(r => r.key));
    const sent = [];
    const send = async (from, to) => {
      for (const trace of traces) for (const message of trace.slice(from, to)) {
        await deliver(connection, message);
        sent.push(message.record.node_id + '/' + message.record.id);
      }
    };

    // An old schema or a broad login must stop the release.
    const old = await preflight(env);
    assert.equal(old.ok, false);
    assert.match(old.results.find(r => r.name === 'operator login').detail, /this release needs/);
    // The previous schema has no cleanup view, so its worker stays off until the upgrade.
    await startService({ DEMO_RETENTION_SCHEDULE: '0' });
    await send(0, 8);
    const owner = database => ({ ...process.env, DATABASE_URL: `postgres://postgres:${ownerPassword}@127.0.0.1:${dbPort}/${database}` });
    log += (await run('archive.mjs', ['backup', join(primary, 'pg'), backup], owner('postgres'))).stdout;
    await send(8, 12);
    await stopService();

    // Upgrade in place. The named point is the rollback target.
    await db.pool.query("SELECT pg_create_restore_point('before_upgrade')");
    const beforeUpgrade = [...sent];
    let began = performance.now();
    const { stdout: installed } = await run('install.mjs', [], { ...owner('atlag_simulation'), ATLAG_ROLE_PREFIX: 'atlag_sim',
      ...Object.fromEntries(purposes.map(p => ['ATLAG_' + p.toUpperCase() + '_PASSWORD', passwords.sim[p]])) });
    assert.match(installed, /atlag_sim_ingest/);
    report.upgrade_s = (performance.now() - began) / 1000;
    const ready = await preflight(env);
    assert.deepEqual(ready.results.filter(r => !r.ok), []);
    const printed = (await run('preflight.mjs', [], { ...process.env, ...env })).stdout;
    assert.ok(printed.split('\n').filter(Boolean).every(line => line.startsWith('OK')));
    log += installed + printed;
    const broad = await preflight({ ...env, DATABASE_URL: `postgres://postgres:${ownerPassword}@127.0.0.1:${dbPort}/atlag_simulation` });
    assert.match(broad.results.find(r => r.name === 'ingest login').detail, /administrator privileges/);
    const shared = await preflight({ ...env, OPERATOR_DATABASE_URL: env.DATABASE_URL });
    assert.equal(shared.ok, false);
    const wrongHost = await preflight({ ...env, PUBLIC_HOST: 'example.test' });
    assert.match(wrongHost.results.find(r => r.name === 'certificate').detail, /not covered/);
    await startService();
    await send(12, 18);
    const session = await call('/v1/operator/session', { method: 'POST', body: JSON.stringify({ username: 'officer', password: officer }) });
    assert.equal(session.status, 200);
    const cookie = session.headers['set-cookie'][0].split(';')[0];
    const overview = await call('/v1/operator/overview', { headers: { Cookie: cookie } });
    assert.equal(overview.status, 200);
    assert.equal(JSON.parse(overview.text).counts.registered, 2);

    // Simulation credentials cannot reach field records, at the database or the service.
    for (const [side, target] of [['sim', 'atlag_field'], ['field', 'atlag_simulation']]) {
      for (const purpose of purposes) {
        const client = new pg.Client({ connectionString: login(side, purpose, target) });
        await assert.rejects(client.connect(), { code: '42501' });
      }
    }
    // Even inside the field database the operator views show no field record.
    for (const view of ['demo_deployments', 'demo_observations', 'demo_evidence']) {
      assert.equal((await field.query('SELECT 1 FROM ' + view)).rowCount, 0);
    }
    assert.equal((await field.query('SELECT 1 FROM observations')).rowCount, 1);
    const fieldPath = `/v1/nodes/FIELD-01/deployments/DEMO-A/records/${fieldMessage.record.id}/telemetry`;
    for (const token of [fieldToken, deviceToken(deviceKey, 'FIELD-01'), deviceToken(deviceKey, 'STAGE-01')]) {
      const refused = await call(fieldPath, { method: 'PUT', body: encodeObservation(fieldMessage.record), headers: { Authorization: 'Bearer ' + token } });
      assert.equal(refused.status, 401);
    }

    // Provoke errors, then search every log for credentials, sessions and image bytes.
    const wrongPassword = secret();
    assert.equal((await call('/v1/operator/session', { method: 'POST', body: JSON.stringify({ username: 'officer', password: wrongPassword }) })).status, 401);
    const stage = traces[0][0].record;
    const auth = { Authorization: 'Bearer ' + deviceToken(deviceKey, stage.node_id) };
    const stagePath = `/v1/nodes/${stage.node_id}/deployments/DEMO-A/records/${stage.id}/`;
    assert.equal((await call(stagePath + 'telemetry', { method: 'PUT', body: '{"broken":', headers: auth })).status, 400);
    assert.equal((await call(stagePath + 'telemetry', { method: 'PUT',
      body: encodeObservation({ ...stage, batt_v: stage.batt_v + .1 }), headers: auth })).status, 409);
    await assert.rejects(simulation.query('INSERT INTO nodes(node_id,token_hash,simulated) VALUES ($1,$2,true)',
      [stage.node_id, sha256('x')]), { code: '23505' });

    // Lose the server. Only readings after the last archived segment are lost.
    await flushArchive(db.pool);
    const archived = [...sent];
    await send(18, 20);
    assert.equal((await archiveStatus(db.pool)).failing, false);
    await run('archive.mjs', ['status'], owner('postgres'));
    await assert.rejects(run('archive.mjs', ['backup'], owner('postgres')), /Set DATABASE_URL/);
    began = performance.now();
    await stop(db, 'immediate');
    assert.equal((await call('/v1/health')).status, 503);
    async function restore(name, options) {
      const directory = join(dir, name);
      await prepareRestore(backup, archive, directory, options);
      await copyFile(join(primary, 'cluster.key'), join(directory, 'cluster.key'));
      const copy = await start(directory, dbPort);
      await finishRestore(copy.pool);
      return copy;
    }
    db = await restore('restored');
    for (let i = 0; (await call('/v1/health')).status !== 200; i++) {
      assert.ok(i < 100, 'Service did not reconnect');
      await delay(100);
    }
    report.restore_s = (performance.now() - began) / 1000;
    simulation = open(db, 'atlag_simulation');
    const kept = await readings(simulation);
    for (const key of archived) assert.ok(kept.has(key), 'Archived reading missing after restore: ' + key);
    report.readings_restored = kept.size;
    report.acknowledged_but_lost = sent.length - kept.size;
    assert.ok(report.acknowledged_but_lost >= 0 && report.acknowledged_but_lost <= sent.length - archived.length);
    // The restarted service accepts new readings and keeps the session.
    await send(20, 24);
    assert.equal((await call('/v1/operator/session', { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await readings(simulation)).size, kept.size + 8);
    const images = (await simulation.query('SELECT sha256(jpeg) AS stored,digest FROM event_evidence')).rows;
    assert.ok(images.length && images.every(i => i.stored.equals(i.digest)));
    await assert.rejects(prepareRestore(backup, archive, join(dir, 'restored')), /new directory/);
    await stopService();
    await stop(db);

    // Roll back to the schema and data from just before the upgrade.
    db = await restore('rolled-back', { point: 'before_upgrade' });
    simulation = open(db, 'atlag_simulation');
    assert.equal((await simulation.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v, previous);
    assert.deepEqual([...await readings(simulation)].sort(), beforeUpgrade.sort());
    report.readings_after_rollback = beforeUpgrade.length;
    // The same data can be upgraded again after a fix.
    await migrate(simulation);
    assert.equal((await readings(simulation)).size, beforeUpgrade.length);
    await stop(db);

    const logs = [log, ...await Promise.all(['primary', 'restored', 'rolled-back'].map(name => readFile(join(dir, name, 'postgres.log'), 'latin1')))];
    assert.match(logs[1], /duplicate key/, 'The database log must contain the provoked error');
    const jpeg = connection.jpeg;
    const hidden = { owner: ownerPassword, officer, wrongPassword, deviceKey, fieldToken, session: cookie.split('=')[1],
      device: deviceToken(deviceKey, 'STAGE-01'), image: jpeg.subarray(200, 240).toString('latin1'),
      imageHex: jpeg.subarray(200, 220).toString('hex'), imageBase64: jpeg.subarray(201, 231).toString('base64'),
      ...Object.fromEntries(['sim', 'field'].flatMap(side => purposes.map(p => [side + p, passwords[side][p]]))) };
    for (const [name, value] of Object.entries(hidden)) for (const text of logs) assert.ok(!text.includes(value), name + ' appears in a log');
    for (const key of ['upgrade_s', 'restore_s']) report[key] = Number(report[key].toFixed(2));
    return { scope: 'SYNTHETIC_WORKSTATION', from_schema: previous, to_schema: migrations.length, readings_sent: sent.length, ...report };
  } finally {
    await stopService();
    for (const db of [...clusters]) await stop(db).catch(() => {});
    await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  }
}

if (import.meta.main) console.log(JSON.stringify(await rehearse(), null, 2));
