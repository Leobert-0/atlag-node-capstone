import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { openPool } from './database.mjs';
import { encodeObservation, encodeEvidenceStatus } from 'atlag-telemetry-contract';
import reports from '../contracts/fixtures/evidence-status.json' with { type: 'json' };
import samples from '../contracts/fixtures/observations.json' with { type: 'json' };
import atlag from '../contracts/fixtures/atlag.json' with { type: 'json' };
import { registerDemo } from './demo-registry.mjs';
import { demoReads } from './demo-reads.mjs';
import { startHealthScheduler } from './health-scheduler.mjs';
import { processNotifications, startNotificationWorker } from './critical-notifications.mjs';
import { operatorAuth, provisionAccount, roles } from './operator-auth.mjs';
import { readPassword } from './provision-operator.mjs';
import { migrate } from './migrate.mjs';
import { commitPart, IngestError, sha256 } from './store.mjs';
import { listenLoopback, startPostgres } from './workstation-postgres.mjs';
import { operatorGrants, sites as names, startSimulation } from './live-workstation.mjs';
import { loadBoardTrace } from './board-demo.mjs';

const dashboard = fileURLToPath(new URL('../dashboard/', import.meta.url));
const live = process.argv[2] === '--live';
const board = process.argv[2] === '--board';
if (board && !process.argv[3]) throw Error('Supply the board USB-UART port, e.g. COM5');
const simulateEscalation = process.argv[2] === '--escalation';
const signedIn = live || simulateEscalation || process.argv[2] === '--signin';
const accountRole = simulateEscalation ? 'Officer' : process.argv[3] ?? 'Officer';
if (signedIn && !roles.includes(accountRole)) throw new Error('Choose Officer, Maintenance, Viewer or Administrator');
const at = time => '2026-11-03T' + time + ':00+08:00';

async function seed(pool) {
  const jpeg = await readFile(join(dashboard, 'public', 'evidence-demo.jpg'));
  for (const [i, name] of names.entries()) {
    const node = 'SIM-' + String(i + 1).padStart(2, '0');
    await registerDemo(pool, node, randomBytes(32).toString('base64url'));
    const [lat, lon] = atlag.sites[node];
    const dep = samples[0].dep;
    await pool.query('UPDATE deployments SET site=$1,lat=$2,lon=$3 WHERE node_id=$4', [name,lat,lon,node]);
    async function save(sample, receipt = sample.ts, report = reports.legacy, deliveryReport) {
      const record = { ...sample, node_id: node, lat, lon };
      const key = [node, record.dep, record.id];
      await commitPart(pool, key, 'telemetry', record, sha256(encodeObservation(record)), null, deliveryReport, receipt);
      if (report) {
        await commitPart(pool, key, 'evidence-status', report.status, sha256(encodeEvidenceStatus(report)));
        await pool.query('UPDATE evidence_reports SET received_at=$4 WHERE (node_id,dep,id)=($1,$2,$3)', [...key, receipt]);
      }
      await pool.query('UPDATE nodes SET last_contact_at=$2 WHERE node_id=$1', [node, receipt]);
    }
    const warning = { ...samples[2], q: [], blockage: 'PARTIAL', conf: .91 };
    if (i === 0) {
      await pool.query('UPDATE deployments SET start_at=$2 WHERE node_id=$1', [node, at('09:00')]);
      await pool.query(`INSERT INTO deployments SELECT node_id,'DEMO-OLD','Former inlet',lat,lon,
        config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at - interval '1 day',start_at
        FROM deployments WHERE node_id=$1`, [node]);
      await save({ ...samples[1], dep: 'DEMO-OLD', ts: at('08:00') });
      // Stop before the probe fault for the two-role Critical review exercise.
      for (const r of samples.slice(0, simulateEscalation ? 4 : 5)) await save(r);
    } else if (i === 1) {
      await save(warning, warning.ts, reports.expected);
      await commitPart(pool, [node, dep, warning.id], 'evidence',
        { bytes: jpeg, capturedAt: warning.ts, reason: 'NEW_ALERT' }, sha256(jpeg));
      await pool.query('UPDATE event_evidence SET received_at=$2 WHERE node_id=$1', [node, at('10:16')]);
      await save({ ...warning, id: 'repeat', ts: at('10:24') }, at('10:24'), reports.noPhoto);
    } else if (i === 2) {
      await save({ ...samples[1], ts: at('08:45') }, at('10:24'));
    } else if (i === 3) {
      await save({ ...samples[1], ts: at('08:45') });
    } else if (i === 4 || i === 5) {
      await save(warning, warning.ts, i === 4 ? reports.expected : reports.abandoned);
    } else if (i === 6 || i === 7) {
      await save({ ...samples[1], ts: at('10:22'), degraded:true, batt_v:null }, at('10:22'), reports.noPhoto,
        i === 6 ? { upload_plan:'BATCH_2', queued_readings:1 } : { upload_plan:'SUSPENDED' });
    } else if (i === 8) {
      await save({ ...samples[1], ts: at('10:22') });
    }
  }
}

const dir = await mkdtemp(join(tmpdir(), 'atlag-demo-'));
let database, reader, server, terminal, simulation, stopHealth, stopNotifications;
let requestStop;
const stopped = new Promise(resolve => { requestStop = resolve; });
process.once('SIGINT', requestStop);
process.once('SIGTERM', requestStop);
try {
  const web = join(dir, 'dashboard');
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', web],
    { cwd: dashboard, env: { ...process.env, VITE_DEMO_OPERATIONS: 'database', VITE_OPERATOR_SESSION: signedIn ? '1' : '0' }, windowsHide: true });
  const data = live ? join(homedir(), '.atlag-capstone', 'simulation') : dir;
  database = await startPostgres(data, { persistent: live });
  await migrate(database.pool);
  if (live) {
    simulation = await startSimulation(database.pool, dir);
  } else {
    if (board) await loadBoardTrace(database.pool, dir, process.argv[3]);
    else await seed(database.pool);
    await database.pool.query(`CREATE ROLE demo_reader;
      GRANT SELECT,INSERT ON demo_health_events TO demo_reader;
      GRANT SELECT ON demo_deployments,demo_observations,demo_alert_transitions,demo_evidence TO demo_reader`);
  }
  if (signedIn && !live) {
    const password = await readPassword(accountRole);
    await provisionAccount(database.pool, accountRole.toLowerCase(), accountRole, password);
    if (simulateEscalation) {
      const viewer = await readPassword('Viewer', 'ATLAG_VIEWER_PASSWORD');
      if (viewer === password) throw Error('Use different passwords for Officer and Viewer');
      await provisionAccount(database.pool, 'viewer', 'Viewer', viewer);
      await database.pool.query('GRANT SELECT ON demo_escalated_observations TO demo_reader');
    }
    await database.pool.query(operatorGrants);
    // Replay a temporary failure and retry on the same clock as the seeded readings.
    const criticalTime = Date.parse(samples[3].ts);
    await processNotifications(database.pool, new Date(criticalTime), 'UNAVAILABLE');
    await processNotifications(database.pool, new Date(criticalTime + 5000));
  }
  reader = openPool({ ...database.pool.options, password: database.pool.options.password, options: '-c role=demo_reader' });
  const started = Date.now();
  const timeOrigin = Date.parse(board ? samples.at(-1).ts : at('10:25'));
  const clock = live ? () => new Date() : () => new Date(timeOrigin + Date.now() - started);
  stopHealth = startHealthScheduler(signedIn ? { operatorPool:reader, clock } : { demoPool:reader, clock });
  const app = express();
  if (signedIn) {
    stopNotifications = startNotificationWorker(database.pool, clock);
    app.use('/v1/operator', operatorAuth(reader), demoReads(reader, clock,
      { authenticated: true, provisionToken: simulation?.provisionToken, simulateEscalation }));
    app.get('/evidence-demo.jpg', (req, res) => res.sendStatus(404));
  } else app.use('/v1/demo', demoReads(reader, clock));
  app.use(express.static(web));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof IngestError) return res.status(err.status).json({ error: err.message });
    if ([400, 413, 415].includes(err.status)) return res.status(err.status).json({ error: 'Invalid request body' });
    res.status(503).json({ error: 'Demo request unavailable' });
  });
  server = createServer(app);
  const port = await listenLoopback(server);
  terminal = createInterface({ input: process.stdin });
  terminal.on('line', line => { if (line.trim().toLowerCase() === 'q') requestStop(); });
  terminal.on('SIGINT', requestStop);
  console.log(`Synthetic monitoring dashboard: http://127.0.0.1:${port}/`);
  if (live) {
    console.log('Continuous simulation. Sign in as officer or administrator.');
    console.log('Type q and press Enter to stop. Simulation data stays in ' + data);
  } else {
    if (simulateEscalation) console.log('Escalation simulation. Sign in as officer and viewer in separate browser profiles.');
    else if (signedIn) console.log('Sign in as ' + accountRole.toLowerCase() + ' with the password chosen at startup.');
    console.log(board ? 'One ESP32-S3 USB replay. Six synthetic readings. No live data.' : 'Ten simulated nodes.');
    console.log('Type q and press Enter to close the temporary database.');
  }
  await stopped;
} finally {
  terminal?.close();
  await Promise.all([stopHealth?.(), stopNotifications?.()]);
  await simulation?.stop();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  if (reader) await reader.end();
  if (database) {
    await database.pool.end();
    await database.stop();
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
}
