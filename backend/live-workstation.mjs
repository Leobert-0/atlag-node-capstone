import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { openPool } from './database.mjs';
import { createApp } from './app.mjs';
import { purgeExpired, startRetentionWorker } from './demo-retention.mjs';
import { provisionAccount } from './operator-auth.mjs';
import { readPassword } from './provision-operator.mjs';
import { deliver, deviceToken, fetchSettings, frame, replayDue } from './simulation-feed.mjs';
import { sha256 } from './store.mjs';
import { listenLoopback } from './workstation-postgres.mjs';
import atlag from '../contracts/fixtures/atlag.json' with { type: 'json' };

export const sites = ['Canal inlet', 'West crossing', 'Meadow culvert', 'East outfall', 'North channel',
  'Footbridge', 'South inlet', 'West drain', 'Upper crossing', 'Lower channel'];
// Start each stream at a different point. The second camera escalates after 30 seconds.
const offsets = [40, 34.5, 119, 17, 19, 21, 23, 25, 27, 29];

export const operatorGrants = `GRANT SELECT ON demo_deployments,demo_observations,demo_alert_transitions,
    demo_evidence,operator_accounts,operator_simulated_images,simulation_settings,demo_critical_notifications TO demo_reader;
  GRANT SELECT,INSERT,DELETE ON operator_sessions TO demo_reader;
  GRANT SELECT,INSERT ON demo_health_events TO demo_reader;
  GRANT UPDATE(salt,scrypt_v1,version) ON operator_accounts TO demo_reader;
  GRANT INSERT ON operator_accounts,simulation_nodes,site_thresholds TO demo_reader;
  GRANT SELECT,UPDATE(role,enabled,version) ON managed_accounts TO demo_reader;
  GRANT SELECT,INSERT,UPDATE(end_at) ON simulation_sites TO demo_reader;
  GRANT SELECT,INSERT ON officer_actions,administration_events TO demo_reader`;

// The replay cursor belongs only to this local cluster. Production migrations
// and both temporary demos remain independent of the workstation simulator.
export async function initializeSimulation(pool, credentials, now = new Date()) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows: [existing] } = await db.query("SELECT to_regclass('workstation_replay') AS name");
    if (!existing.name) {
      const { officer, administrator } = await credentials();
      if (officer === administrator) throw Error('Choose different passwords for the two demo accounts');
      await provisionAccount(db, 'officer', 'Officer', officer);
      await provisionAccount(db, 'administrator', 'Administrator', administrator);
      await db.query(`CREATE ROLE demo_reader;
        CREATE ROLE replay_ingest;
        CREATE TABLE workstation_replay (
          node_id text NOT NULL, dep text NOT NULL, profile text NOT NULL, pending text,
          sequence integer NOT NULL DEFAULT 1, step integer NOT NULL DEFAULT 0,
          due_at timestamptz NOT NULL, PRIMARY KEY(node_id,dep), FOREIGN KEY (node_id,dep) REFERENCES deployments
        )`);
      for (const [i, site] of sites.entries()) {
        const node = 'SIM-' + String(i + 1).padStart(2, '0');
        const start = new Date(Math.floor(now.getTime() / 1000) * 1000 - offsets[i] * 60000);
        const profile = ['fault', 'camera', 'camera'][i] ?? 'steady';
        const token = deviceToken(pool.options.password, node);
        await db.query('INSERT INTO nodes(node_id,token_hash,simulated) VALUES ($1,$2,true)', [node, sha256(token)]);
        await db.query(`INSERT INTO deployments
          (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
          VALUES ($1,'DEMO-A',$2,$3,$4,'replay-v1','roi-fixture','datum-fixture',80,50,$5)`,
        [node, site, ...atlag.sites[node], start]);
        await db.query(`INSERT INTO workstation_replay(node_id,dep,profile,due_at)
          VALUES ($1,'DEMO-A',$2,$3)`, [node, profile, start]);
      }
    } else if (!(await db.query(`SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='workstation_replay' AND column_name='pending'`)).rowCount) {
      await db.query(`ALTER TABLE workstation_replay DROP CONSTRAINT workstation_replay_pkey,
        ADD PRIMARY KEY(node_id,dep), ADD COLUMN pending text`);
      // A pre-upgrade send might already have committed telemetry without
      // receiving its ACK. Retry the original unversioned frame in that case.
      const old = await db.query(`SELECT r.*,d.lat,d.lon FROM workstation_replay r
        JOIN simulation_sites d USING(node_id,dep) JOIN observations o USING(node_id,dep)
        WHERE o.id=r.sequence::text AND o.measured_at=r.due_at AND o.applied_version IS NULL`);
      for (const site of old.rows) {
        await db.query('UPDATE workstation_replay SET pending=$3 WHERE node_id=$1 AND dep=$2',
          [site.node_id,site.dep,JSON.stringify(frame(site))]);
      }
    }
    await db.query(operatorGrants);
    await db.query(`GRANT SELECT,UPDATE(last_contact_at) ON nodes TO replay_ingest;
      GRANT SELECT,UPDATE(site) ON deployments TO replay_ingest;
      GRANT SELECT,INSERT ON observations,evidence_reports TO replay_ingest;
      GRANT SELECT,INSERT,UPDATE(ended_at) ON critical_notifications TO replay_ingest;
      GRANT SELECT ON simulation_settings,simulation_revisions TO replay_ingest;
      GRANT SELECT(node_id,dep,id,captured_at,reason,digest),INSERT ON event_evidence TO replay_ingest`);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

export async function loopbackCertificate(dir) {
  const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const openssl = process.env.OPENSSL_BIN || (existsSync(gitSSL) ? gitSSL : 'openssl');
  const keyPath = join(dir, 'key.pem');
  const certPath = join(dir, 'cert.pem');
  await promisify(execFile)(openssl, ['req','-x509','-newkey','rsa:2048','-nodes','-days','30',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyPath,'-out',certPath],
  { windowsHide: true });
  return { cert: await readFile(certPath), key: await readFile(keyPath), minVersion: 'TLSv1.2' };
}

export async function startSimulation(pool, dir, credentials = async () => ({
  officer: await readPassword('Officer', 'ATLAG_NEW_PASSWORD'),
  administrator: await readPassword('Administrator', 'ATLAG_ADMIN_PASSWORD'),
}), { clock = () => new Date(), automatic = true } = {}) {
  const tls = await loopbackCertificate(dir);
  await initializeSimulation(pool, credentials, clock());
  const jpeg = await readFile(new URL('../dashboard/public/evidence-demo.jpg', import.meta.url));
  const ingest = openPool({ ...pool.options, password: pool.options.password, options: '-c role=replay_ingest' });
  const server = createServer(tls, createApp(ingest, { clock }));
  let timer, running, stopRetention;
  async function stop() {
    clearInterval(timer);
    await Promise.all([running, stopRetention?.()]);
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await ingest.end();
  }
  try {
    const port = await listenLoopback(server);
    const connection = { port, ca: tls.cert, jpeg, key: pool.options.password };
    const device = { send: message => deliver(connection, message), settings: site => fetchSettings(connection, site),
      monitors:new Map(), tokenHash: node => sha256(deviceToken(connection.key,node)) };
    async function tick() {
      const results = await replayDue(pool, device, clock());
      for (const { node, error } of results) {
        if (error) console.error(node, 'ingest pending. Will retry.', error.message);
      }
    }
    await tick();
    if (automatic) stopRetention = await startRetentionWorker(pool, { clock });
    else await purgeExpired(pool, clock());
    if (automatic) timer = setInterval(() => {
      if (running) return;
      running = tick().catch(() => console.error('Simulation pass failed. Will retry.'))
        .finally(() => { running = null; });
    }, 5000);
    return { stop, device, provisionToken: node => deviceToken(connection.key, node) };
  } catch (error) {
    await stop();
    throw error;
  }
}
