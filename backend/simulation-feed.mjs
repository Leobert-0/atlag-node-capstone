import { createHmac } from 'node:crypto';
import { request } from 'node:https';
import { encodeObservation, encodeEvidenceStatus } from 'atlag-telemetry-contract';
import reports from '../contracts/fixtures/evidence-status.json' with { type: 'json' };
import shared from '../contracts/fixtures/observations.json' with { type: 'json' };
import tail from '../contracts/fixtures/replay-tail.json' with { type: 'json' };
import { sha256 } from './store.mjs';
import { restoreMonitor } from './simulation-monitor.mjs';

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
  if (profile === 'level') record.level_cm = 30;
  const next = profile === 'steady' || profile === 'level' ? 1 : step === cycle.length - 1 ? 2 : step + 1;
  return { record, reason, next };
}

function exchange({ port, ca, key }, { node_id, dep }, suffix, body, headers) {
  const path = `/v1/nodes/${node_id}/deployments/${dep}/${suffix}`;
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, ca, path, agent: false, method: body ? 'PUT' : 'GET',
      headers: { Authorization: 'Bearer ' + deviceToken(key, node_id), ...headers },
      signal: AbortSignal.timeout(5000) }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(Error('Ingest returned ' + res.statusCode));
        try { resolve(JSON.parse(data)); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

export function fetchSettings(connection, site) {
  const at = site.due_at.toISOString().replace('.000Z','Z');
  return exchange(connection, site, 'settings?at=' + encodeURIComponent(at));
}

async function put(connection, record, part, body, metadata = {}) {
  const ack = await exchange(connection, record, 'records/' + record.id + '/' + part, body,
    { 'Content-Type': part === 'evidence' ? 'image/jpeg' : 'application/json', ...metadata });
  if (ack.node_id !== record.node_id || ack.dep !== record.dep || ack.id !== record.id ||
      ack.part !== part || ack.sha256 !== sha256(body).toString('hex') ||
      ack.applied_version !== metadata['X-Settings-Version'] || ack.upload_plan !== metadata['X-Upload-Plan'] ||
      ack.queued_readings !== metadata['X-Queued-Readings']) throw Error('Mismatched ingest acknowledgement');
}

export function reportEvidence(connection, record, report) {
  return put(connection, record, 'evidence-status', encodeEvidenceStatus(report));
}

export async function deliverReading(connection, { record, reason, version, upload_plan, queued_readings }) {
  const headers = {};
  if (version !== undefined) headers['X-Settings-Version'] = version;
  if (upload_plan !== undefined) headers['X-Upload-Plan'] = upload_plan;
  if (queued_readings !== undefined) headers['X-Queued-Readings'] = queued_readings;
  await put(connection, record, 'telemetry', encodeObservation(record), headers);
  await reportEvidence(connection, record, reason ? reports.expected : reports.noPhoto);
}

export async function deliver(connection, message) {
  await deliverReading(connection, message);
  if (message.reason) await deliverEvidence(connection, message);
}

export function deliverEvidence(connection, { record, reason, capturedAt = record.ts }) {
  return put(connection, record, 'evidence', connection.jpeg,
    { 'X-Captured-At': capturedAt, 'X-Event-Reason': reason });
}

// Only the private workstation producer owns these cursors. Keep the old
// installation until its pending bytes have been acknowledged, even on a move.
export async function replayDue(pool, device, now = new Date(), limit = 24) {
  // A manually provisioned device from an older cluster retains its own
  // credential. Never replace it or impersonate an external producer.
  const fresh = await pool.query(`SELECT d.node_id,d.dep,n.token_hash FROM simulation_sites d
    JOIN nodes n USING(node_id) LEFT JOIN workstation_replay r USING(node_id,dep)
    WHERE r.node_id IS NULL AND d.end_at IS NULL AND d.start_at <= $1`, [now]);
  for (const site of fresh.rows) {
    if (!site.token_hash.equals(device.tokenHash(site.node_id))) continue;
    await pool.query(`INSERT INTO workstation_replay(node_id,dep,profile,due_at)
      SELECT node_id,dep,'level',to_timestamp(ceil(extract(epoch FROM start_at)))
      FROM simulation_sites WHERE node_id=$1 AND dep=$2 AND end_at IS NULL
      ON CONFLICT DO NOTHING`, [site.node_id,site.dep]);
  }
  const { rows } = await pool.query(`
    SELECT r.*,d.lat,d.lon,d.config_revision,d.reference_cm::float8,d.start_at,d.end_at
    FROM workstation_replay r
    JOIN simulation_sites d USING(node_id,dep)
    WHERE (d.end_at IS NULL OR r.pending IS NOT NULL) AND d.start_at <= r.due_at
      AND r.due_at <= $1 ORDER BY r.node_id,d.start_at`, [now]);
  const results = [];
  for (const site of rows) {
    const result = { node:site.node_id, dep:site.dep, sent:0 };
    results.push(result);
    // Reuse a monitor only at its acknowledged cursor. Drop it immediately
    // on interruption so a failed send cannot advance the water history.
    const cached = device.monitors.get(site.node_id);
    device.monitors.delete(site.node_id);
    let monitor = cached?.dep === site.dep && cached.sequence === site.sequence && !site.pending
      ? cached.monitor : null;
    while (site.due_at <= now && result.sent < limit) {
      let message;
      try {
        if (site.pending) message = JSON.parse(site.pending);
        else {
          if (site.end_at) break;
          monitor ??= await restoreMonitor(pool, site);
          const settings = await device.settings(site);
          message = monitor.decide(site, settings, frame(site));
          encodeObservation(message.record);
          // Text preserves property order for the digest on exact replay.
          const saved = await pool.query(`UPDATE workstation_replay r SET pending=$4
            WHERE node_id=$1 AND dep=$2 AND sequence=$3 AND pending IS NULL
            AND EXISTS (SELECT 1 FROM simulation_sites d WHERE (d.node_id,d.dep)=(r.node_id,r.dep)
              AND d.end_at IS NULL)`, [site.node_id,site.dep,site.sequence,JSON.stringify(message)]);
          if (!saved.rowCount) break;
        }
        await device.send(message);
      } catch (error) {
        result.error = error;
        break;
      }
      const nextTime = new Date(site.due_at.getTime() + message.record.next_min * 60_000);
      const update = await pool.query(`UPDATE workstation_replay SET step=$4, due_at=$5, sequence=sequence+1,pending=NULL
        WHERE node_id=$1 AND dep=$2 AND sequence=$3
        RETURNING sequence`, [site.node_id, site.dep, site.sequence, message.next, nextTime]);
      if (!update.rowCount) break;
      Object.assign(site, { step: message.next, due_at: nextTime, sequence: update.rows[0].sequence, pending:null });
      result.sent++;
    }
    if (monitor && !result.error && !site.end_at && result.sent) {
      device.monitors.set(site.node_id, { dep:site.dep, sequence:site.sequence, monitor });
    }
  }
  return results;
}
