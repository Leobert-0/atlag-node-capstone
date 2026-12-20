import { staleAfterSeconds } from './read-model.mjs';

// Simulation only. A late receipt can change historical transitions, but it
// cannot open or end the current notification episode.
export async function trackCritical(db, key, record) {
  const critical = record.alert === 'CRITICAL';
  if (critical && record.state !== 'CRITICAL') return;
  const current = `
    SELECT o.node_id,o.dep,o.id,o.received_at,o.measured_at FROM observations o
    JOIN deployments d USING (node_id,dep)
    WHERE (o.node_id,o.dep,o.id)=($1,$2,$3)
      AND o.measured_at <= o.received_at AND (d.end_at IS NULL OR d.end_at > o.received_at)
      AND NOT EXISTS (
        SELECT 1 FROM observations newer WHERE (newer.node_id,newer.dep)=(o.node_id,o.dep)
          AND NOT ((newer.payload->'q') ? 'CLOCK_UNCERTAIN')
          AND newer.measured_at <= o.received_at
          AND (newer.measured_at,newer.id) > (o.measured_at,o.id)
      )`;
  if (!critical) {
    await db.query(`UPDATE critical_notifications n SET ended_at=c.received_at
      FROM (${current}) c WHERE (n.node_id,n.dep)=(c.node_id,c.dep) AND n.ended_at IS NULL`, key);
    return;
  }
  // Use the same inclusive stale boundary as the monitoring projection.
  await db.query(`INSERT INTO critical_notifications (node_id,dep,id,queued_at,next_attempt_at)
    SELECT c.node_id,c.dep,c.id,c.received_at,c.received_at FROM (${current}) c
    WHERE extract(epoch FROM c.received_at-c.measured_at) < $4
    ON CONFLICT DO NOTHING`, [...key, staleAfterSeconds(record.next_min)]);
}

// No network transport, recipient list or client-controlled fault settings.
// A lost reply leaves one durable delivery that a retry can confirm.
async function simulateDelivery(db, key, now, fault) {
  if (fault === 'UNAVAILABLE' || fault === 'REJECTED') return fault;
  const receipt = await db.query(`INSERT INTO simulated_deliveries(node_id,dep,id,delivered_at)
    VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [...key,now]);
  return receipt.rowCount && fault === 'REPLY_LOST' ? fault : null;
}

const backoffMs = [5000, 15000];

// Keep the simulated inbox and attempt log in one local transaction. Locks
// never span an external request. Competing workers skip already claimed rows.
export async function processNotifications(pool, now = new Date(), fault = null) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows } = await db.query(`
      SELECT n.node_id,n.dep,n.id,
        CASE WHEN NOT b.simulated OR d.start_at > $1 OR d.end_at <= $1 THEN 'INACTIVE'
             WHEN n.ended_at IS NOT NULL THEN 'ALERT_ENDED'
             WHEN extract(epoch FROM $1::timestamptz-o.measured_at) >=
                  (o.payload->>'next_min')::float8 * $2 THEN 'STALE' END AS cancel,
        (SELECT count(*)::int+1 FROM notification_attempts a
         WHERE (a.node_id,a.dep,a.id)=(n.node_id,n.dep,n.id)) AS attempt,
        EXISTS (SELECT 1 FROM simulated_deliveries s
                WHERE (s.node_id,s.dep,s.id)=(n.node_id,n.dep,n.id)) AS delivered
      FROM critical_notifications n JOIN nodes b USING (node_id)
      JOIN deployments d USING (node_id,dep) JOIN observations o USING (node_id,dep,id)
      WHERE n.next_attempt_at <= $1
      ORDER BY n.next_attempt_at,n.node_id,n.dep,n.id LIMIT 20
      FOR UPDATE OF n SKIP LOCKED FOR SHARE OF d SKIP LOCKED`, [now,staleAfterSeconds(1)]);
    for (const job of rows) {
      const key = [job.node_id,job.dep,job.id];
      let status = 'CANCELLED', next = null;
      if (job.delivered || !job.cancel) {
        // On a lost reply the inbox can confirm acceptance without resending.
        const reason = job.delivered ? null : await simulateDelivery(db, key, now, fault);
        const outcome = reason === 'REPLY_LOST' ? 'UNCONFIRMED' : reason ? 'FAILED' : 'DELIVERED';
        await db.query(`INSERT INTO notification_attempts(node_id,dep,id,attempt,attempted_at,outcome,reason)
          VALUES ($1,$2,$3,$4,$5,$6,$7)`, [...key,job.attempt,now,outcome,reason]);
        status = outcome;
        if (reason && reason !== 'REJECTED' && job.attempt <= backoffMs.length) {
          status = 'RETRY';
          next = new Date(now.getTime() + backoffMs[job.attempt-1]);
        }
      }
      await db.query(`UPDATE critical_notifications SET status=$4,next_attempt_at=$5,cancelled_reason=$6
        WHERE (node_id,dep,id)=($1,$2,$3)`, [...key,status,next,status === 'CANCELLED' ? job.cancel : null]);
    }
    await db.query('COMMIT');
    return rows.length;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

export function startNotificationWorker(pool, clock = () => new Date()) {
  let running;
  function tick() {
    running ??= processNotifications(pool, clock())
      .catch(() => console.error('Simulated notification pass failed'))
      .finally(() => { running = null; });
  }
  tick();
  const timer = setInterval(tick, 1000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
