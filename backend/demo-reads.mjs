import express from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { validTimestamp } from 'atlag-telemetry-contract';
import { deploymentDetail, escalationJoin, history, historyCsv, isShared, overview } from './read-model.mjs';
import { IngestError } from './store.mjs';
import { authorize } from './operator-auth.mjs';
import { operatorActions } from './operator-actions.mjs';

const identity = /^[A-Za-z0-9_-]{1,8}$/;
const recordId = /^[A-Za-z0-9_-]{1,12}$/;
const token = tuple => Buffer.from(JSON.stringify(tuple)).toString('base64url');

// History bounds and cursors must work in both Date and timestamptz.
// The wire format alone permits year zero, leap seconds and wider offsets.
function historyTime(value) {
  return validTimestamp(value) && !value.startsWith('0000-') && Number.isFinite(Date.parse(value)) &&
    (value.endsWith('Z') || Number(value.slice(-5,-3)) < 16);
}

function filters(query, csv) {
  const { node, dep, from, until, limit = '250', cursor } = query;
  const allowed = csv ? ['node','dep','from','until'] : ['node','dep','from','until','limit','cursor'];
  const invalid = () => new IngestError(400, 'Invalid history filter, page size or cursor');
  if (Object.keys(query).some(k => !allowed.includes(k) || typeof query[k] !== 'string') ||
      [node,dep].some(v => v !== undefined && !identity.test(v)) ||
      [from,until].some(v => v !== undefined && !historyTime(v)) ||
      (from && until && Date.parse(from) >= Date.parse(until)) ||
      !/^[1-9]\d{0,3}$/.test(limit) || Number(limit) > 1000) throw invalid();
  let tuple = null;
  if (cursor !== undefined) {
    try { tuple = JSON.parse(Buffer.from(cursor, 'base64url').toString()); } catch { throw invalid(); }
    if (!Array.isArray(tuple) || tuple.length !== 4 || !tuple.every(v => typeof v === 'string') ||
        !historyTime(tuple[0]) || !identity.test(tuple[1]) || !identity.test(tuple[2]) ||
        !recordId.test(tuple[3]) || token(tuple) !== cursor) throw invalid();
  }
  return { node, dep, from, until, limit: Number(limit), cursor: tuple };
}

async function* csvExport(pool, filter, now) {
  const client = await pool.connect();
  let finished = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    let cursor = null;
    do {
      const page = await history(client, { ...filter, cursor }, now);
      yield historyCsv(page.rows, !cursor);
      cursor = page.next;
    } while (cursor);
    await client.query('COMMIT');
    finished = true;
  } finally {
    try { if (!finished) await client.query('ROLLBACK'); }
    finally { client.release(); }
  }
}

export function demoReads(pool, clock = () => new Date(), { authenticated = false, provisionToken, simulateEscalation = false } = {}) {
  const router = express.Router();
  const viewerScope = req => req.operator?.role === 'Viewer' ? (simulateEscalation ? 'ESCALATED' : 'HELD') : null;
  const allow = (...roles) => authenticated ? authorize(...roles) : (req, res, next) => next();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/overview', allow('Officer','Viewer'), async (req, res) =>
    res.json(await overview(pool, clock(), viewerScope(req))));
  if (authenticated) {
    router.use(operatorActions(pool, clock, provisionToken, simulateEscalation));
    router.get('/maintenance', allow('Officer','Maintenance'), async (req, res) => res.json(await overview(pool, clock())));
    router.get('/evidence/:ref', allow('Officer','Maintenance'), async (req, res) => {
      const { ref } = req.params;
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref)) return res.sendStatus(404);
      const { rows } = await pool.query(`SELECT jpeg FROM operator_simulated_images WHERE evidence_ref=$1
        AND received_at <= $2 AND captured_at <= $2 AND captured_at + interval '720 hours' > $2`, [ref,clock()]);
      if (!rows.length) return res.sendStatus(404);
      res.type('jpeg').send(rows[0].jpeg);
    });
  }
  router.get('/deployments/:node/:dep', allow('Officer','Maintenance'), async (req, res) => {
    const { node, dep } = req.params;
    if (!identity.test(node) || !identity.test(dep)) throw new IngestError(400, 'Invalid deployment identity');
    const data = await deploymentDetail(pool, node, dep, clock());
    if (!data) throw new IngestError(404, 'No active simulated deployment');
    if (req.operator) {
      const { rows } = await pool.query('SELECT * FROM simulation_settings WHERE node_id=$1 AND dep=$2', [node,dep]);
      data.settings = rows[0];
    }
    if (req.operator?.role === 'Officer') {
      if (simulateEscalation) {
        data.escalation_simulation = true;
        data.shared_with_viewer = data.deployment.held_alert === 'CRITICAL' &&
          await isShared(pool,node,dep,data.deployment.latest.id);
      }
      const notifications = await pool.query(`SELECT * FROM demo_critical_notifications
        WHERE node_id=$1 AND dep=$2 AND queued_at <= $3 ORDER BY queued_at DESC,record_id DESC LIMIT 20`,
      [node,dep,data.evaluated_at]);
      data.notifications = notifications.rows;
      const { rows } = await pool.query(`SELECT * FROM officer_actions WHERE node_id=$1 AND dep=$2
        ORDER BY recorded_at DESC`, [node,dep]);
      data.actions = rows;
    }
    res.json(data);
  });
  async function registry(req, res) {
    const scope = viewerScope(req);
    const { rows } = await pool.query(`SELECT node_id, dep, site, start_at, end_at,
      coalesce(end_at <= $1,false) AS closed FROM demo_deployments d WHERE start_at <= $1
      AND (NOT $2::boolean OR EXISTS (SELECT 1 FROM demo_observations o ${escalationJoin(scope)}
        WHERE (o.node_id,o.dep)=(d.node_id,d.dep)
        AND o.clock_trusted AND o.received_at <= $1 AND o.measured_at <= $1 AND o.payload->>'alert' = 'CRITICAL'))
      ORDER BY node_id,start_at`, [clock(),Boolean(scope)]);
    res.json({ source: 'SIMULATED', deployments: rows });
  }
  router.get('/deployments', allow('Officer','Viewer'), registry);
  router.get('/history', allow('Officer','Viewer'), async (req, res) => {
    const scope = viewerScope(req);
    const page = await history(pool, filters(req.query, false), clock(), scope);
    if (req.operator?.role === 'Officer' && page.rows.length) {
      const keys = page.rows.map(({node_id, dep, id}) => ({node_id, dep, id}));
      const { rows } = await pool.query(`SELECT a.* FROM officer_actions a JOIN
        jsonb_to_recordset($1::jsonb) k(node_id text,dep text,id text)
        ON (a.node_id,a.dep,a.record_id)=(k.node_id,k.dep,k.id) ORDER BY a.recorded_at`, [JSON.stringify(keys)]);
      const byKey = new Map(page.rows.map(r => [[r.node_id,r.dep,r.id].join('/'),r]));
      for (const action of rows) {
        const record = byKey.get([action.node_id,action.dep,action.record_id].join('/'));
        (record.actions ??= []).push(action);
      }
    }
    res.json({ source: 'SIMULATED', viewer_scope: scope ?? undefined, observations: page.rows, next_cursor: page.next && token(page.next) });
  });
  router.get('/history.csv', allow(), async (req, res) => {
    const filter = filters(req.query, true);
    const chunks = csvExport(pool, filter, clock());
    try {
      // The first query can fail. Surface that error before starting a download.
      const first = await chunks.next();
      res.attachment('atlag-synthetic-history.csv').type('text/csv');
      res.write(first.value);
      await pipeline(Readable.from(chunks), res);
    } finally {
      await chunks.return();
    }
  });
  return router;
}
