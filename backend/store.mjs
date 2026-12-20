import { createHash } from 'node:crypto';
import { trackCritical } from './critical-notifications.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest();

export class IngestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Lock the installation while checking its effective dates, including closed deployments.
async function storeTelemetry(client, key, record, digest, version, { upload_plan, queued_readings }, fixtureReceipt) {
  const valid = await client.query(
    `SELECT 1 FROM deployments WHERE node_id=$1 AND dep=$2 AND lat=$3 AND lon=$4
       AND ($6 OR (start_at <= $5 AND (end_at IS NULL OR $5 < end_at))) FOR SHARE`,
    [key[0], key[1], record.lat, record.lon, record.ts, record.q.includes('CLOCK_UNCERTAIN')]);
  if (!valid.rowCount) throw new IngestError(400, 'Unknown deployment, coordinates or measurement period');
  if (version !== null) {
    const { rows } = await client.query(`SELECT version FROM simulation_revisions
      WHERE node_id=$1 AND dep=$2 AND effective_at <= $3 ORDER BY version DESC LIMIT 1`,
    [key[0],key[1],record.ts]);
    if (rows[0]?.version !== version) throw new IngestError(400, 'Revision does not match measurement time');
  }
  const inserted = await client.query(
    `INSERT INTO observations (node_id, dep, id, measured_at, payload, digest, applied_version, upload_plan, queued_readings, received_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10,clock_timestamp())) ON CONFLICT DO NOTHING`,
    [...key, record.ts, record, digest, version, upload_plan, queued_readings, fixtureReceipt]);
  if (!inserted.rowCount) {
    const same = await client.query(
      `SELECT 1 FROM observations WHERE node_id=$1 AND dep=$2 AND id=$3 AND digest=$4
       AND applied_version IS NOT DISTINCT FROM $5 AND upload_plan IS NOT DISTINCT FROM $6
       AND queued_readings IS NOT DISTINCT FROM $7`, [...key, digest, version, upload_plan, queued_readings]);
    if (!same.rowCount) throw new IngestError(409, 'Record identity already has different content');
  }
  return inserted.rowCount;
}

async function storeEvidence(client, key, part, value, digest) {
  // Serialize competing NONE reports and JPEG commits on the contact row
  // that both writers already update. Observations stay insert-only.
  await client.query('SELECT node_id FROM nodes WHERE node_id=$1 FOR UPDATE', [key[0]]);
  const parent = await client.query('SELECT payload FROM observations WHERE node_id=$1 AND dep=$2 AND id=$3', key);
  if (!parent.rowCount) throw new IngestError(424, 'Telemetry acknowledgement required first');
  const { q, alert } = parent.rows[0].payload;
  const report = part === 'evidence-status';
  const none = report && value === 'NONE';
  const eligible = report ? alert || q.includes('LOW_CONF')
    : value.reason === 'LOW_CONF' ? q.includes('LOW_CONF') : alert;
  if (!none && (q.includes('CAM_FAULT') || q.includes('IMG_DARK') || !eligible)) {
    throw new IngestError(400, 'Image reason is inconsistent with the observation');
  }
  const conflict = await client.query(
    `SELECT 1 FROM evidence_reports WHERE node_id=$1 AND dep=$2 AND id=$3 AND (status='NONE') <> $4
     UNION ALL SELECT 1 FROM event_evidence WHERE node_id=$1 AND dep=$2 AND id=$3 AND $4`,
    [...key, none]);
  if (conflict.rowCount) throw new IngestError(409, 'Conflicting evidence intent');
  if (!report) return storeImage(client, key, value, digest);
  const receipt = [...key, value, digest];
  const inserted = await client.query(
    `INSERT INTO evidence_reports (node_id,dep,id,status,digest) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT DO NOTHING`, receipt);
  if (!inserted.rowCount) {
    const same = await client.query(
      'SELECT 1 FROM evidence_reports WHERE node_id=$1 AND dep=$2 AND id=$3 AND status=$4 AND digest=$5', receipt);
    if (!same.rowCount) throw new IngestError(409, 'Report already has different content');
  }
}

async function storeImage(client, key, image, digest) {
  const values = [...key, image.capturedAt, image.reason, digest];
  const inserted = await client.query(
    `INSERT INTO event_evidence (node_id,dep,id,captured_at,reason,digest,jpeg)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, [...values, image.bytes]);
  if (!inserted.rowCount) {
    const same = await client.query(
      `SELECT 1 FROM event_evidence WHERE node_id=$1 AND dep=$2 AND id=$3
         AND captured_at=$4 AND reason=$5 AND digest=$6`, values);
    if (!same.rowCount) throw new IngestError(409, 'Evidence identity already has different content');
  }
}

export async function commitPart(pool, key, part, value, digest, version = null, report = {}, fixtureReceipt = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let inserted;
    if (part === 'telemetry') inserted = await storeTelemetry(client, key, value, digest, version, report, fixtureReceipt);
    else await storeEvidence(client, key, part, value, digest);
    const { rows: [node] } = await client.query(
      'UPDATE nodes SET last_contact_at=greatest(last_contact_at,clock_timestamp()) WHERE node_id=$1 RETURNING simulated', [key[0]]);
    // The contact row serializes competing receipts before we inspect the latest reading.
    if (inserted && node.simulated && !value.q.includes('CLOCK_UNCERTAIN')) await trackCritical(client, key, value);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.status === 409) console.warn('Conflicting ingest replay', ...key, part);
    throw error;
  } finally {
    client.release();
  }
}
