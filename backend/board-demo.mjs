import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openPool } from './database.mjs';
import samples from '../contracts/fixtures/observations.json' with { type: 'json' };
import { createApp } from './app.mjs';
import { registerDemo } from './demo-registry.mjs';
import { loopbackCertificate } from './live-workstation.mjs';
import { listenLoopback } from './workstation-postgres.mjs';

// Disposable simulation only. The relay has no database credentials or camera commands.
export async function loadBoardTrace(pool, directory, serialPort, { recovery = false } = {}) {
  const token = randomBytes(32).toString('base64url');
  await registerDemo(pool, 'SIM-01', token);
  await pool.query(`UPDATE deployments SET site='ESP32-S3 USB bench' WHERE node_id='SIM-01';
    CREATE ROLE bench_ingest;
    GRANT SELECT, UPDATE(last_contact_at) ON nodes TO bench_ingest;
    GRANT SELECT, UPDATE(site) ON deployments TO bench_ingest;
    GRANT SELECT, INSERT, UPDATE(ended_at) ON critical_notifications TO bench_ingest;
    GRANT SELECT, INSERT ON observations TO bench_ingest`);
  const tls = await loopbackCertificate(directory);
  const ingest = openPool({ ...pool.options, password: pool.options.password, options: '-c role=bench_ingest' });
  const server = createServer(tls, createApp(ingest));
  try {
    const port = await listenLoopback(server);
    const relay = fileURLToPath(new URL('../edge/firmware/tools/board_relay.py', import.meta.url));
    for (let pass = 0; pass < (recovery ? 2 : 1); pass++) {
      const powerCut = recovery && !pass && process.env.ATLAG_BOARD_POWER_CUT === '1';
      const run = promisify(execFile)(process.env.PYTHON || 'python',
        [relay, serialPort, String(port), join(directory, 'cert.pem')], {
          timeout: powerCut ? 16 * 60000 : 60000, windowsHide: true,
          env: { ...process.env, ATLAG_BENCH_TOKEN: token, ATLAG_BOARD_RECOVERY: recovery && !pass ? '1' : '0' },
        });
      // Show the operator prompt before the relay has finished waiting for USB.
      if (powerCut) run.child.stdout.pipe(process.stdout, { end: false });
      const { stdout } = await run;
      if (!powerCut) console.log(stdout.trim());
    }
    const stored = await pool.query("SELECT payload FROM observations ORDER BY measured_at");
    assert.deepEqual(stored.rows.map(row => row.payload), samples);
    const transitions = await pool.query("SELECT alert FROM alert_transitions ORDER BY measured_at");
    assert.deepEqual(transitions.rows.map(row => row.alert), ['WARNING', 'CRITICAL']);
    // Align synthetic receipt/contact times with the fixture clock only in this temporary database.
    await pool.query(`UPDATE observations SET received_at=measured_at;
      UPDATE nodes SET last_contact_at=(SELECT max(measured_at) FROM observations) WHERE node_id='SIM-01'`);
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await ingest.end();
  }
}
