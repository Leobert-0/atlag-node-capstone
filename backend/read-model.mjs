import { readFileSync } from 'node:fs';

const statusSql = readFileSync(new URL('./queries/demo-status.sql', import.meta.url), 'utf8');
const severity = ['CRITICAL', 'WARNING', 'MAINTENANCE_ALERT'];
export const staleAfterSeconds = intervalMinutes => 2.5 * intervalMinutes * 60;

function withUploadStatus({ pending_at, failed_at, no_photo_at, ...row }, now) {
  const received = time => time && time <= now;
  const matchingImage = row.payload ? row.captured_at : row.latest && row.evidence_record_id === row.latest.id;
  let status = 'UNKNOWN';
  if (matchingImage) status = !row.evidence_ref || row.expires_at <= now ? 'EXPIRED' : 'AVAILABLE';
  else if (received(failed_at)) status = 'FAILED';
  else if (received(pending_at)) status = 'PENDING';
  else if (received(no_photo_at)) status = 'UNAVAILABLE';
  return { ...row, evidence_status: status };
}

function project(input, now) {
  const row = withUploadStatus(input, now);
  const { evidence_ref, captured_at, expires_at, evidence_record_id, evidence_reason, evidence_blockage, evidence_conf, ...site } = row;
  const age = date => date === null ? null : Math.max(0, (now - date) / 1000);
  const silence = age(site.last_contact_at);
  const ageSeconds = age(site.measured_at);
  const sampleMinutes = site.expected_interval_min;
  const uploadMinutes = !sampleMinutes || site.upload_plan === 'SUSPENDED' ? null
    : sampleMinutes * (site.upload_plan === 'BATCH_2' ? 2 : 1);
  let contact = 'UNKNOWN';
  if (silence === null) contact = 'NEVER_SEEN';
  else if (site.upload_plan === 'SUSPENDED') contact = 'SUSPENDED';
  else if (uploadMinutes) contact = silence >= 6 * uploadMinutes * 60 ? 'OFFLINE'
    : silence >= staleAfterSeconds(uploadMinutes) ? 'STALE' : 'ONLINE';
  const reading = ageSeconds === null ? 'UNAVAILABLE' : ageSeconds >= staleAfterSeconds(sampleMinutes) ? 'STALE' : 'FRESH';
  const current = reading === 'FRESH' && contact === 'ONLINE' ? site.latest.state : null;
  const expired = !evidence_ref || expires_at <= now;
  const evidence = captured_at ? {
    status: expired ? 'EXPIRED' : 'AVAILABLE',
    ref: expired ? null : evidence_ref,
    record_id: evidence_record_id, captured_at, expires_at, reason: evidence_reason,
    blockage: evidence_blockage, conf: evidence_conf,
  } : { status: site.evidence_status };
  return { ...site, age_seconds: ageSeconds, contact, reading, expected_upload_min: uploadMinutes, current_condition: current,
    held_alert: site.latest?.alert ?? null, open_seconds: age(site.opened_at), evidence };
}

// Apply the same simulation scope before counting, listing or paging rows.
// Public demo roles have no permissions on the escalation view.
export const escalationJoin = scope => scope === 'ESCALATED'
  ? 'JOIN demo_escalated_observations shared USING (node_id,dep,id)' : '';

export async function isShared(db, node, dep, id) {
  const result = await db.query(`SELECT 1 FROM demo_escalated_observations
    WHERE (node_id,dep,id)=($1,$2,$3)`, [node,dep,id]);
  return result.rowCount > 0;
}

export async function overview(db, now = new Date(), viewerScope = null) {
  const sql = viewerScope === 'ESCALATED'
    ? `SELECT s.* FROM (${statusSql}) s JOIN demo_escalated_observations shared
       ON (shared.node_id,shared.dep,shared.id)=(s.node_id,s.dep,s.latest->>'id') ORDER BY s.node_id,s.dep`
    : statusSql;
  const { rows } = await db.query(sql, [now, null, null]);
  const deployments = rows.filter(row => !viewerScope || row.latest?.alert === 'CRITICAL')
    .map(row => {
      const site = project(row, now);
      if (viewerScope) {
        // An earlier image or last valid state may come from outside this alert.
        site.evidence = { status: 'UNAVAILABLE' };
        delete site.evidence_status;
        delete site.applied_version;
        delete site.queued_readings;
        delete site.upload_plan;
        delete site.expected_upload_min;
        delete site.last_received_flags;
        site.last_valid_state = null;
        site.last_valid_at = null;
      }
      return site;
    });
  const priority = deployments.filter(site => site.held_alert).sort((a, b) =>
    severity.indexOf(a.held_alert) - severity.indexOf(b.held_alert) || a.opened_at - b.opened_at);
  const key = ({ node_id, dep }) => ({ node_id, dep });
  const health = deployments.filter(site => site.contact !== 'ONLINE' || site.reading !== 'FRESH' ||
    site.latest?.degraded || site.latest?.q.length || site.last_received_flags?.length || site.queued_readings > 0);
  return { source: 'SIMULATED', viewer_scope: viewerScope ?? undefined, evaluated_at: now, deployments, priority: priority.map(key), health: health.map(key),
    counts: { registered: deployments.length, online: deployments.filter(s => s.contact === 'ONLINE').length,
      open_alerts: priority.length, stale_or_offline: deployments.filter(s => ['STALE','OFFLINE'].includes(s.contact)).length } };
}

// Fetch status, trusted chart samples and alert events in the same database snapshot.
export async function deploymentDetail(db, node, dep, now) {
  const { rows } = await db.query(`
    SELECT s.*, (SELECT min(measured_at) FROM (
      SELECT o.measured_at, count(*) FILTER (WHERE o.payload->>'state' <> s.latest->>'state')
        OVER (ORDER BY o.measured_at DESC,o.id DESC ROWS UNBOUNDED PRECEDING) AS changes
      FROM demo_observations o WHERE (o.node_id,o.dep)=($2,$3) AND o.clock_trusted
        AND o.measured_at <= $1 AND o.received_at <= $1
    ) run WHERE changes=0) AS state_since,
      ARRAY(SELECT o.payload FROM demo_observations o
      WHERE (o.node_id,o.dep)=($2,$3) AND o.clock_trusted AND o.measured_at <= $1 AND o.received_at <= $1
      ORDER BY o.measured_at DESC,o.id DESC LIMIT 50) AS samples,
      ARRAY(SELECT jsonb_build_object('id',t.id,'ts',t.measured_at,'alert',t.alert)
      FROM demo_alert_transitions t WHERE (t.node_id,t.dep)=($2,$3) AND t.measured_at <= $1 AND t.received_at <= $1
      ORDER BY t.measured_at DESC,t.id DESC LIMIT 50) AS transitions,
      ARRAY(SELECT jsonb_build_object('checked_at',h.checked_at,'contact',h.contact,'reading',h.reading,
          'last_contact_at',h.last_contact_at,'measured_at',h.measured_at,'details',h.details)
      FROM demo_health_events h WHERE (h.node_id,h.dep)=($2,$3) AND h.checked_at <= $1
      ORDER BY h.checked_at DESC LIMIT 50) AS health_events
    FROM (${statusSql}) s`, [now, node, dep]);
  if (!rows.length) return null;
  const { samples, transitions, health_events, ...site } = rows[0];
  return { source: 'SIMULATED', evaluated_at: now, deployment: project(site, now),
    samples: samples.reverse(), transitions: transitions.reverse(), health_events };
}

// Page after applying access and time filters. Compute transitions once over
// each relevant deployment's full timeline, including events before the page.
const historySql = scope => `
  WITH page AS MATERIALIZED (
    SELECT o.node_id, o.dep, o.id, o.payload, o.measured_at, o.received_at, o.clock_trusted, o.applied_version,
      d.site, d.end_at
    FROM demo_observations o JOIN demo_deployments d USING (node_id,dep)
    ${escalationJoin(scope)}
    WHERE ($1::text IS NULL OR o.node_id=$1) AND ($2::text IS NULL OR o.dep=$2)
      AND ($3::timestamptz IS NULL OR o.measured_at >= $3)
      AND ($4::timestamptz IS NULL OR o.measured_at < $4)
      AND ($6::timestamptz IS NULL OR (o.measured_at,o.node_id,o.dep,o.id) < ($6,$7,$8,$9))
      AND (NOT $11::boolean OR (o.clock_trusted AND o.received_at <= $5 AND o.measured_at <= $5
        AND o.payload->>'alert' = 'CRITICAL'))
    ORDER BY o.measured_at DESC,o.node_id DESC,o.dep DESC,o.id DESC LIMIT $10
  ), transitions AS MATERIALIZED (
    SELECT node_id,dep,id,prior_alert FROM demo_alert_transitions
    WHERE NOT $11::boolean AND (node_id,dep) IN (SELECT node_id,dep FROM page)
  )
  SELECT o.payload, o.measured_at, o.received_at, o.clock_trusted, o.site, o.end_at,
         r.pending_at, r.failed_at, r.no_photo_at, o.applied_version,
         t.id IS NOT NULL AS alert_changed, t.prior_alert,
         e.captured_at, e.reason AS evidence_reason, e.expires_at,
         CASE WHEN e.expires_at > $5 THEN e.evidence_ref END AS evidence_ref
  FROM page o CROSS JOIN LATERAL (
    SELECT s.pending_at,s.failed_at,s.no_photo_at FROM demo_observations s
    WHERE (s.node_id,s.dep,s.id)=(o.node_id,o.dep,o.id) LIMIT 1
  ) r
  LEFT JOIN transitions t USING (node_id,dep,id)
  LEFT JOIN demo_evidence e ON (e.node_id,e.dep,e.id)=(o.node_id,o.dep,o.id) AND NOT $11::boolean
    AND e.received_at <= $5 AND e.captured_at <= $5
  ORDER BY o.measured_at DESC,o.node_id DESC,o.dep DESC,o.id DESC`;

export async function history(db, { node, dep, from, until, cursor, limit }, now = new Date(), viewerScope = null) {
  const result = await db.query(historySql(viewerScope), [node, dep, from, until, now,
    ...(cursor ?? [null,null,null,null]), limit + 1, Boolean(viewerScope)]);
  const rows = result.rows.slice(0, limit).map(row => {
    const { payload, end_at, ...extra } = withUploadStatus(row, now);
    if (viewerScope) {
      delete extra.evidence_status;
      delete extra.applied_version;
      delete extra.prior_alert;
      delete extra.alert_changed;
    }
    return { ...payload, ...extra, closed: end_at !== null && end_at <= now };
  });
  const last = rows.at(-1);
  const next = result.rowCount > limit ? [last.ts, last.node_id, last.dep, last.id] : null;
  return { rows, next };
}

const columns = ['node_id','dep','site','closed','id','v','ts','measured_at','received_at','clock_trusted',
  'lat','lon','level_cm','level_pct','rate_cm15','blockage','conf','state','alert','alert_changed','prior_alert',
  'q','batt_v','charging','e_cycle_j','next_min','comm','degraded','captured_at','evidence_reason','expires_at','evidence_ref','evidence_status',
  'applied_version'];

export function historyCsv(rows, header = true) {
  function cell(value) {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.join('|');
    if (typeof value !== 'string') return String(value);
    // Keep registry strings and legally hyphen-prefixed IDs literal in spreadsheet programs.
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const lines = rows.map(r => columns.map(k => cell(r[k])).join(','));
  if (header) lines.unshift(columns.join(','));
  return lines.join('\r\n') + '\r\n';
}
