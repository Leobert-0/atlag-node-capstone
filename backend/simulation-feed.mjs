import { createHmac } from 'node:crypto';
import { request } from 'node:https';
import { encodeObservation, encodeEvidenceStatus } from 'atlag-telemetry-contract';
import reports from '../contracts/fixtures/evidence-status.json' with { type: 'json' };
import shared from '../contracts/fixtures/observations.json' with { type: 'json' };
import tail from '../contracts/fixtures/replay-tail.json' with { type: 'json' };
import { sha256 } from './store.mjs';

// Recorded node outputs checked by edge/firmware/checks/check_rules.py.
// The server never infers a condition from the level or image.
const cycle = [...shared, ...tail.map(([level_cm, blockage, rate_cm15, state, alert, next_min]) => ({
  ...shared[1], level_cm, level_pct: level_cm * 2, blockage, rate_cm15, state, alert, next_min,
  q: rate_cm15 === null ? ['NO_HISTORY'] : [],
}))];

export function deviceToken(key, node) {
  return createHmac('sha256', key).update('atlag-replay-v1/' + node).digest('base64url');
}

export function frame(site) {
  const { node_id, dep, lat, lon, step, due_at, sequence, profile } = site;
  const base = cycle[step];
  const record = { ...base, node_id, dep, lat, lon, id: String(sequence),
    ts: due_at.toISOString().replace('.000Z', 'Z') };
  let reason;
  if (profile === 'camera' && (step === 2 || step === 3)) {
    record.blockage = step === 2 ? 'PARTIAL' : 'SEVERE';
    record.conf = .91;
    record.q = base.q.filter(flag => flag !== 'CAM_FAULT');
    reason = step === 2 ? 'NEW_ALERT' : 'ESCALATION';
  }
  // A completed recovery ends with two steady readings. Resume at the
  // Warning, skipping the startup sample and its already-known baseline.
  const next = profile === 'steady' ? 1 : step === cycle.length - 1 ? 2 : step + 1;
  return { record, reason, next };
}

function put({ port, ca, key }, record, part, body, metadata = {}) {
  const { node_id, dep, id } = record;
  const path = `/v1/nodes/${node_id}/deployments/${dep}/records/${id}/${part}`;
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, ca, path, agent: false, method: 'PUT',
      headers: { Authorization: 'Bearer ' + deviceToken(key, node_id),
        'Content-Type': part === 'evidence' ? 'image/jpeg' : 'application/json', ...metadata },
      signal: AbortSignal.timeout(5000) }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(Error('Ingest returned ' + res.statusCode));
        try {
          const ack = JSON.parse(data);
          if (ack.node_id !== node_id || ack.dep !== dep || ack.id !== id ||
              ack.part !== part || ack.sha256 !== sha256(body).toString('hex')) {
            throw Error('Mismatched ingest acknowledgement');
          }
          resolve();
        } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

export function reportEvidence(connection, record, report) {
  return put(connection, record, 'evidence-status', encodeEvidenceStatus(report));
}

export async function deliverReading(connection, { record, reason }) {
  await put(connection, record, 'telemetry', encodeObservation(record));
  await reportEvidence(connection, record, reason ? reports.expected : reports.noPhoto);
}

export async function deliver(connection, message) {
  await deliverReading(connection, message);
  if (message.reason) await deliverEvidence(connection, message);
}

export function deliverEvidence(connection, { record, reason }) {
  return put(connection, record, 'evidence', connection.jpeg,
    { 'X-Captured-At': record.ts, 'X-Event-Reason': reason });
}

// A single local producer. Advance only after every required part is durable.
// If interrupted, re-create the same bytes and identity from the saved cursor.
export async function replayDue(pool, send, now = new Date(), limit = 24) {
  const { rows } = await pool.query(`
    SELECT r.*,d.lat,d.lon FROM workstation_replay r
    JOIN simulation_sites d USING(node_id,dep)
    JOIN simulation_settings s USING(node_id,dep)
    WHERE d.end_at IS NULL AND d.start_at <= r.due_at AND s.version=0
      AND s.reference_cm=50 AND r.due_at <= $1 ORDER BY r.node_id`, [now]);
  const results = [];
  for (const site of rows) {
    const result = { node: site.node_id, sent: 0 };
    results.push(result);
    while (site.due_at <= now && result.sent < limit) {
      const message = frame(site);
      try { await send(message); }
      catch (error) {
        result.error = error;
        break;
      }
      const nextTime = new Date(site.due_at.getTime() + message.record.next_min * 60_000);
      const update = await pool.query(`UPDATE workstation_replay r SET step=$4, due_at=$5, sequence=sequence+1
        WHERE node_id=$1 AND dep=$2 AND sequence=$3 AND EXISTS (
          SELECT 1 FROM simulation_settings s WHERE (s.node_id,s.dep)=(r.node_id,r.dep)
          AND s.version=0 AND s.end_at IS NULL)
        RETURNING sequence`, [site.node_id, site.dep, site.sequence, message.next, nextTime]);
      if (!update.rowCount) break;
      Object.assign(site, { step: message.next, due_at: nextTime, sequence: update.rows[0].sequence });
      result.sent++;
    }
  }
  return results;
}
