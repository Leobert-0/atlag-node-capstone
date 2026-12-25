import express from 'express';
import { encodeObservation, validTimestamp, payloadLimit, encodeEvidenceStatus, evidenceStatusLimit } from 'atlag-telemetry-contract';
import { commitPart, sha256, IngestError } from './store.mjs';
import { demoReads } from './demo-reads.mjs';
import { operatorAuth } from './operator-auth.mjs';

const route = '/v1/nodes/:node/deployments/:dep/records/:id';
const fatalUtf8 = new TextDecoder('utf-8', { fatal: true });

function telemetry(req) {
  let record;
  try {
    record = JSON.parse(fatalUtf8.decode(req.body));
    encodeObservation(record);
  } catch {
    throw new IngestError(400, 'Invalid v1 telemetry');
  }
  const { node, dep, id } = req.params;
  if (record.node_id !== node || record.dep !== dep || record.id !== id) {
    throw new IngestError(400, 'Envelope and record identity differ');
  }
  return record;
}

function evidenceStatus(req) {
  try {
    const report = JSON.parse(fatalUtf8.decode(req.body));
    encodeEvidenceStatus(report);
    return report.status;
  } catch {
    throw new IngestError(400, 'Invalid evidence report');
  }
}

function deliveryReport(req, part, record) {
  const upload_plan = req.get('X-Upload-Plan');
  const queued = req.get('X-Queued-Readings');
  if (upload_plan === undefined && queued === undefined) return {};
  if (part !== 'telemetry' ||
      (upload_plan !== undefined && !['EACH','BATCH_2','SUSPENDED'].includes(upload_plan)) ||
      (upload_plan === 'BATCH_2' && (!record.degraded || record.state !== 'NORMAL')) ||
      (upload_plan === 'SUSPENDED' && !record.degraded) ||
      (queued !== undefined && (!/^(0|[1-9]\d{0,9})$/.test(queued) || Number(queued) > 2147483647))) {
    throw new IngestError(400, 'Invalid delivery report');
  }
  return { upload_plan, queued_readings: queued === undefined ? undefined : Number(queued) };
}

function evidence(req) {
  const capturedAt = req.get('X-Captured-At');
  const reason = req.get('X-Event-Reason');
  const bytes = req.body;
  if (!validTimestamp(capturedAt) || !['NEW_ALERT', 'ESCALATION', 'LOW_CONF'].includes(reason) ||
      bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    throw new IngestError(400, 'Invalid JPEG framing or event metadata');
  }
  return { capturedAt, reason, bytes };
}

export function createApp(pool, { demoPool, operatorPool, clock, provisionToken, simulateEscalation } = {}) {
  if (operatorPool && demoPool) throw new Error('Choose either signed-in operator reads or the public fixture preview');
  const app = express();
  app.disable('x-powered-by');
  async function authenticate(req, res, next) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('Authorization') ?? '');
    const found = token && await pool.query(
      'SELECT node_id FROM nodes WHERE node_id=$1 AND token_hash=$2', [req.params.node, sha256(token[1])]);
    if (!found?.rowCount) throw new IngestError(401, 'Invalid device credential');
    next();
  }
  function accept(part, type, limit, decode) {
    app.put(route + '/' + part, authenticate, express.raw({ type, limit, inflate: false }), async (req, res) => {
      if (!req.is(type)) throw new IngestError(415, 'Unsupported content type');
      if (!Buffer.isBuffer(req.body)) throw new IngestError(400, 'Missing request body');
      const value = decode(req);
      const { node, dep, id } = req.params;
      const digest = sha256(req.body);
      const header = req.get('X-Settings-Version');
      if (header !== undefined && (part !== 'telemetry' || !/^(0|[1-9]\d{0,9})$/.test(header) ||
          Number(header) > 2147483647 || value.q.includes('CLOCK_UNCERTAIN'))) {
        throw new IngestError(400, 'Invalid settings revision');
      }
      const applied_version = header === undefined ? undefined : Number(header);
      const report = deliveryReport(req, part, value);
      await commitPart(pool, [node, dep, id], part, value, digest, applied_version, report);
      res.json({ node_id: node, dep, id, part, sha256: digest.toString('hex'), applied_version, ...report });
    });
  }
  // For uptime checks. It reveals nothing beyond whether storage answers.
  app.get('/v1/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  accept('telemetry', 'application/json', payloadLimit, telemetry);
  accept('evidence-status', 'application/json', evidenceStatusLimit, evidenceStatus);
  accept('evidence', 'image/jpeg', 40000, evidence);
  app.get('/v1/nodes/:node/deployments/:dep/settings', authenticate, async (req, res) => {
    const { at } = req.query;
    if (at !== undefined && (typeof at !== 'string' || !validTimestamp(at))) {
      throw new IngestError(400, 'Invalid settings time');
    }
    const { rows } = await pool.query(`SELECT * FROM simulation_revisions WHERE node_id=$1 AND dep=$2
      AND start_at <= $3 AND (end_at IS NULL OR end_at > $3)
      AND effective_at <= least($3, $4::timestamptz) ORDER BY version DESC LIMIT 1`,
    [req.params.node, req.params.dep, clock?.() ?? new Date(), at]);
    if (!rows.length) throw new IngestError(404, 'No active simulated installation');
    res.set('Cache-Control', 'no-store').json(rows[0]);
  });
  if (demoPool) app.use('/v1/demo', demoReads(demoPool, clock));
  if (operatorPool) app.use('/v1/operator', operatorAuth(operatorPool), demoReads(operatorPool, clock,
    { authenticated: true, provisionToken, simulateEscalation }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof IngestError) return res.status(err.status).json({ error: err.message });
    if ([400, 413, 415].includes(err.status)) return res.status(err.status).json({ error: 'Invalid request body' });
    res.status(503).json({ error: 'Storage unavailable' });
  });
  return app;
}
