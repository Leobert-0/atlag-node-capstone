import { overview } from './read-model.mjs';

// Serialize concurrent workers and record only changes observed at a scheduler pass.
export async function recordHealth(pool, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(674010)');
    const now = clock();
    const { deployments } = await overview(client, now);
    const states = deployments.map(({ node_id, dep, contact, reading }) => ({ node_id, dep, contact, reading }));
    const result = await client.query(`
      INSERT INTO demo_health_events (node_id,dep,checked_at,contact,reading)
      SELECT s.node_id,s.dep,$1,s.contact,s.reading
      FROM jsonb_to_recordset($2::jsonb) s(node_id text,dep text,contact text,reading text)
      LEFT JOIN LATERAL (SELECT h.* FROM demo_health_events h WHERE (h.node_id,h.dep)=(s.node_id,s.dep)
                         ORDER BY h.checked_at DESC LIMIT 1) prev ON true
      WHERE (prev.checked_at IS NULL OR prev.checked_at < $1)
        AND (prev.contact,prev.reading) IS DISTINCT FROM (s.contact,s.reading)`,
    [now, JSON.stringify(states)]);
    await client.query('COMMIT');
    return result.rowCount;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export function startHealthScheduler(pool) {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try { await recordHealth(pool); }
    catch { console.error('Synthetic health check failed'); }
    finally { busy = false; }
  }
  void tick();
  const timer = setInterval(tick, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
