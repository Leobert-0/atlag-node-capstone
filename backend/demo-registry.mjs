import { Pool } from 'pg';
import records from '../contracts/fixtures/observations.json' with { type: 'json' };
import { sha256 } from './store.mjs';

// Local fixture setup only. Both inserts must succeed together.
export async function registerDemo(pool, node, token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token ?? '')) throw new Error('Supply a 32-byte base64url device token');
  const { dep, lat, lon } = records[0];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO nodes(node_id,token_hash,simulated) VALUES ($1,$2,true)', [node, sha256(token)]);
    await client.query(`INSERT INTO deployments
      (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
      VALUES ($1,$2,'Synthetic site',$3,$4,'demo','roi-fixture','datum-fixture',80,50,'2026-11-01T00:00:00Z')`,
    [node, dep, lat, lon]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (import.meta.main) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL for the fixture database');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try { await registerDemo(pool, records[0].node_id, process.env.DEMO_DEVICE_TOKEN); }
  finally { await pool.end(); }
}
