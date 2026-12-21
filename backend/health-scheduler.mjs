import { overview } from './read-model.mjs';

// Serialize concurrent workers and record only changes observed at a scheduler pass.
export async function recordHealth(pool, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(674010)');
    const now = clock();
    const { deployments } = await overview(client, now);
    // Keep dates as context only. A new reading with unchanged health is
    // already retained in observations and needs no transition of its own.
    const states = deployments.map(site => ({
      node_id: site.node_id, dep: site.dep, contact: site.contact, reading: site.reading,
      last_contact_at: site.last_contact_at, measured_at: site.measured_at,
      details: {
        flags: site.latest?.q ?? null, received_flags: site.last_received_flags,
        degraded: site.latest?.degraded ?? null, queued_readings: site.queued_readings,
        upload_plan: site.upload_plan, expected_upload_min: site.expected_upload_min,
        expected_interval_min: site.expected_interval_min,
      },
    }));
    const result = await client.query(`
      INSERT INTO demo_health_events (node_id,dep,checked_at,contact,reading,last_contact_at,measured_at,details)
      SELECT s.node_id,s.dep,$1,s.contact,s.reading,s.last_contact_at,s.measured_at,s.details
      FROM jsonb_to_recordset($2::jsonb) s(node_id text,dep text,contact text,reading text,
        last_contact_at timestamptz,measured_at timestamptz,details jsonb)
      LEFT JOIN LATERAL (SELECT h.* FROM demo_health_events h WHERE (h.node_id,h.dep)=(s.node_id,s.dep)
                         ORDER BY h.checked_at DESC LIMIT 1) prev ON true
      WHERE (prev.checked_at IS NULL OR prev.checked_at < $1)
        AND (prev.contact,prev.reading,prev.details) IS DISTINCT FROM (s.contact,s.reading,s.details)`,
    [now, JSON.stringify(states)]);
    await client.query('COMMIT');
    return result.rowCount;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export function startHealthScheduler({ operatorPool, demoPool, clock }, schedule = setInterval) {
  const pool = operatorPool ?? demoPool;
  if (!pool) return;
  let running;
  function tick() {
    running ??= recordHealth(pool, clock)
      .catch(() => console.error('Synthetic health check failed'))
      .finally(() => { running = null; });
    return running;
  }
  void tick();
  const timer = schedule(tick, 60_000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
