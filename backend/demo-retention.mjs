import { Pool } from 'pg';

// Each change to stored bytes or holds and its audit event commit together.
// UPDATE rechecks the row's active holds after competing row updates.
export async function purgeExpired(db, now = new Date(), reference = null) {
  const result = await db.query(`
    WITH changed AS (
      UPDATE simulated_purge_candidates SET jpeg=NULL, removed_at=$1
      WHERE captured_at <= $1::timestamptz - interval '720 hours'
        AND ($2::uuid IS NULL OR evidence_ref=$2)
      RETURNING evidence_ref
    ) INSERT INTO evidence_retention_events(evidence_ref,action,recorded_at)
      SELECT evidence_ref,'purge',$1 FROM changed`, [now, reference]);
  return result.rowCount;
}

// Complete the startup sweep before serving a restored simulation. Normal
// reads enforce the deadline independently of cleanup or worker availability.
export async function startRetentionWorker(pool, {
  clock = () => new Date(), schedule = setInterval, onFailure = () => console.error('Simulated evidence cleanup failed. Will retry.'),
} = {}) {
  await purgeExpired(pool, clock());
  let running, stopped = false;
  function tick() {
    if (stopped) return;
    running ??= purgeExpired(pool, clock())
      .catch(() => onFailure())
      .finally(() => { running = null; });
    return running;
  }
  const timer = schedule(tick, 60_000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await running;
  };
}

export async function changeHold(pool, action, ref, incident, now = new Date()) {
  if (!['hold','release'].includes(action) || !/^[A-Za-z0-9_-]{1,48}$/.test(incident ?? '')) {
    throw new Error('Use hold or release with an opaque incident ID of 1–48 characters');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const change = await client.query(`
      WITH changed AS (
        UPDATE event_evidence e SET incident_holds = CASE WHEN $1='hold'
          THEN array_append(e.incident_holds,$3) ELSE array_remove(e.incident_holds,$3) END
        FROM nodes n WHERE n.node_id=e.node_id AND n.simulated AND e.evidence_ref=$2
          AND e.removed_at IS NULL AND CASE WHEN $1='hold'
            THEN e.captured_at + interval '720 hours' > $4 AND NOT ($3=ANY(e.incident_holds))
            ELSE $3=ANY(e.incident_holds) END
        RETURNING e.evidence_ref
      ) INSERT INTO evidence_retention_events(evidence_ref,action,incident,recorded_at)
        SELECT evidence_ref,$1,$3,$4 FROM changed`, [action, ref, incident, now]);
    if (action === 'release' && change.rowCount) await purgeExpired(client, now, ref);
    await client.query('COMMIT');
    return change.rowCount;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

if (import.meta.main) {
  const [action, ref, incident, ...extra] = process.argv.slice(2);
  if (!process.env.DEMO_RETENTION_DATABASE_URL || extra.length ||
      !(action === 'purge' ? ref === undefined : ['hold','release'].includes(action) && ref && incident)) {
    throw new Error('Set DEMO_RETENTION_DATABASE_URL and use purge, hold <evidence UUID> <incident ID>, or release <evidence UUID> <incident ID>');
  }
  const pool = new Pool({ connectionString: process.env.DEMO_RETENTION_DATABASE_URL });
  try {
    const count = action === 'purge' ? await purgeExpired(pool) : await changeHold(pool, action, ref, incident);
    console.log(`${action}: ${count} simulated evidence records changed`);
  } finally { await pool.end(); }
}
