import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadBoardTrace } from '../board-demo.mjs';
import { migrate } from '../migrate.mjs';
import { startPostgres } from '../workstation-postgres.mjs';
import samples from '../../contracts/fixtures/observations.json' with { type: 'json' };

const port = process.env.ATLAG_BOARD_PORT;
test('USB bench replays SIM-01 twice without duplicate records or alerts', {
  skip: !port && 'Set ATLAG_BOARD_PORT for the physical ESP32-S3',
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlag-usb-'));
  let db;
  try {
    db = await startPostgres(directory);
    await migrate(db.pool);
    await loadBoardTrace(db.pool, directory, port, { recovery: true });
    const result = await db.pool.query('SELECT payload FROM observations ORDER BY measured_at');
    assert.deepEqual(result.rows.map(row => row.payload), samples);
    assert.equal((await db.pool.query('SELECT * FROM alert_transitions')).rowCount, 2);
    assert.equal((await db.pool.query('SELECT * FROM event_evidence')).rowCount, 0);
    assert.equal((await db.pool.query('SELECT * FROM nodes WHERE NOT simulated')).rowCount, 0);
  } finally {
    if (db) {
      await db.pool.end();
      await db.stop();
    }
    await rm(directory, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  }
});
