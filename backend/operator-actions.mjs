import express from 'express';
import { randomBytes } from 'node:crypto';
import { authorize, provisionAccount, roles } from './operator-auth.mjs';
import { deploymentDetail, isShared } from './read-model.mjs';
import { IngestError, sha256 } from './store.mjs';

const id = /^[A-Za-z0-9_-]{1,8}$/;
const isId = value => typeof value === 'string' && id.test(value);
const invalid = message => new IngestError(400, message);
const conflict = () => new IngestError(409, 'This record changed or already exists. Reload and review it.');
const thresholdKeys = ['warning_pct', 'critical_pct', 'warning_rise_cm', 'critical_rise_cm'];

function checkFields(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !fields.includes(key))) throw invalid('Invalid form fields');
}

// A row lock on the installation also waits for any in-flight telemetry commit.
async function lockActive(db, node, dep, now) {
  if (!isId(node) || !isId(dep)) throw invalid('Invalid node or deployment');
  const result = await db.query(`SELECT start_at FROM simulation_sites WHERE node_id=$1 AND dep=$2
    AND start_at <= $3 AND (end_at IS NULL OR end_at > $3) FOR UPDATE`, [node,dep,now]);
  if (!result.rowCount) throw new IngestError(404, 'No active simulated deployment');
}

function write(pool, clock, operation) {
  return async (req, res) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // Lock both accounts in one order before rechecking access. Two admins
      // editing each other must not each hold a share lock the other needs.
      if (operation === account && req.body.version !== 0) {
        await db.query(`SELECT username FROM managed_accounts WHERE username IN ($1,$2)
          ORDER BY username FOR NO KEY UPDATE`, [req.operator.username, req.body.username]);
      } else {
        await db.query('SELECT username FROM managed_accounts WHERE username=$1 FOR SHARE', [req.operator.username]);
      }
      const session = await db.query(`SELECT a.username FROM operator_accounts a JOIN operator_sessions s
        USING (username,session_epoch) WHERE token_digest=$1 AND enabled AND role=$2 AND expires_at>clock_timestamp()`,
      [req.sessionDigest, req.operator.role]);
      if (!session.rowCount) throw new IngestError(401, 'Sign in again');
      const result = await operation(db, req, clock());
      await db.query('COMMIT');
      res.json(result);
    } catch (error) {
      await db.query('ROLLBACK');
      if (['23505','23P01'].includes(error.code)) throw conflict();
      throw error;
    } finally { db.release(); }
  };
}

async function officerAction(db, req, now, simulateEscalation) {
  const { node, dep } = req.params;
  const actor = req.operator.username;
  checkFields(req.body, ['request_id','transition_id','record_id','acknowledged','note','escalated']);
  const { request_id, transition_id, record_id, acknowledged, note, escalated = false } = req.body;
  if (typeof escalated !== 'boolean' || (escalated && acknowledged)) throw invalid('Escalation is a separate action.');
  if (escalated && !simulateEscalation) throw new IngestError(403, 'Escalation simulation is disabled.');
  if (typeof request_id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(request_id) ||
      typeof acknowledged !== 'boolean' || typeof note !== 'string' || note.length > 300 || note.includes('\0') ||
      (!acknowledged && !note.trim())) throw invalid('Enter a note of up to 300 characters or acknowledge the alert.');
  await lockActive(db, node, dep, now);
  const { rows: [saved] } = await db.query('SELECT * FROM officer_actions WHERE request_id=$1', [request_id]);
  if (saved) {
    if (saved.actor !== actor || saved.node_id !== node || saved.dep !== dep || saved.record_id !== record_id ||
        saved.transition_id !== transition_id || saved.acknowledged !== acknowledged ||
        saved.escalated !== escalated || saved.note !== note.trim()) throw conflict();
    return saved;
  }
  const detail = await deploymentDetail(db, node, dep, now);
  const transition = detail?.transitions.at(-1);
  if (!transition?.alert || transition.id !== transition_id || detail.deployment.latest?.id !== record_id) throw conflict();
  if (escalated) {
    if (transition.alert !== 'CRITICAL' || detail.deployment.current_condition !== 'CRITICAL' ||
        detail.deployment.held_alert !== 'CRITICAL') throw conflict();
    const review = await db.query(`SELECT 1 FROM officer_actions
      WHERE (node_id,dep,transition_id)=($1,$2,$3) AND acknowledged AND severity='CRITICAL'`,
    [node,dep,transition_id]);
    // Backfill may move the transition ID without ending the shared episode.
    if (!review.rowCount || await isShared(db,node,dep,record_id)) throw conflict();
  }
  const result = await db.query(`INSERT INTO officer_actions
    (request_id,node_id,dep,transition_id,record_id,severity,actor,acknowledged,note,escalated)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
  [request_id,node,dep,transition_id,record_id,transition.alert,actor,acknowledged,note.trim(),escalated]);
  return result.rows[0];
}

async function audit(db, req, operation, subject, dep, version, changes) {
  const result = await db.query(`INSERT INTO administration_events(actor,operation,subject,dep,version,changes)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [req.operator.username, operation, subject, dep, version, changes]);
  return result.rows[0];
}

function validateAccount(req, res, next) {
  checkFields(req.body, ['username','role','password','version','enabled']);
  const { username, role, password, version, enabled } = req.body;
  if (typeof username !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(username) || !roles.includes(role) ||
      typeof enabled !== 'boolean') throw invalid('Check the username and role.');
  if (!Number.isInteger(version) || version < 0 || version >= 2147483647) throw invalid('Invalid account version.');
  if (username === req.operator.username) throw invalid('Use a different administrator to edit your own account.');
  if (version === 0) {
    if (!enabled || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 512) {
      throw invalid('Use a password of at least 12 characters and at most 512 bytes.');
    }
  } else if (password !== undefined) throw invalid('Unexpected password field');
  next();
}

async function account(db, req) {
  const { username, role, password, version, enabled } = req.body;
  if (version === 0) {
    await provisionAccount(db, username, role, password);
  } else {
    const changed = await db.query(`UPDATE managed_accounts SET role=$2,enabled=$3,version=version+1
      WHERE username=$1 AND version=$4 AND (role,enabled) IS DISTINCT FROM ($2,$3)`, [username,role,enabled,version]);
    if (!changed.rowCount) throw conflict();
  }
  return audit(db, req, 'account', username, null, version+1, { role, enabled });
}

async function install(db, req, now, provisionToken) {
  const fields = ['node_id','dep','previous_dep','site','lat','lon','roi_reference','datum_reference','mount_cm','reference_cm'];
  checkFields(req.body, fields);
  const { node_id, dep, previous_dep, site, lat, lon, roi_reference, datum_reference, mount_cm, reference_cm } = req.body;
  if (!isId(node_id) || !isId(dep) || ![site,roi_reference,datum_reference].every(value =>
    typeof value === 'string' && value.trim() && value.length <= 100 && !value.includes('\0')) ||
    ![lat,lon,mount_cm,reference_cm].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lon)>180 ||
    mount_cm <= 0 || reference_cm <= 0) throw invalid('Check the installation IDs, location, references and heights.');
  let token;
  if (previous_dep === null) {
    token = provisionToken ? provisionToken(node_id) : randomBytes(32).toString('base64url');
    await db.query('INSERT INTO simulation_nodes(node_id,token_hash,simulated) VALUES ($1,$2,true)',
      [node_id,sha256(token)]);
  } else {
    await lockActive(db, node_id, previous_dep, now);
    const closed = await db.query(`UPDATE simulation_sites SET end_at=$3 WHERE node_id=$1 AND dep=$2
      AND start_at < $3 AND end_at IS NULL AND NOT EXISTS (SELECT 1 FROM demo_observations
        WHERE node_id=$1 AND dep=$2 AND clock_trusted AND measured_at >= $3)`, [node_id,previous_dep,now]);
    if (!closed.rowCount) throw conflict();
  }
  await db.query(`INSERT INTO simulation_sites
    (node_id,dep,site,lat,lon,config_revision,roi_reference,datum_reference,mount_cm,reference_cm,start_at)
    VALUES ($1,$2,$3,$4,$5,'sim-1',$6,$7,$8,$9,$10)`,
  [node_id,dep,site.trim(),lat,lon,roi_reference.trim(),datum_reference.trim(),mount_cm,reference_cm,now]);
  const event = await audit(db, req, previous_dep ? 'relocate' : 'register', node_id, dep, 1, { ...req.body, effective_at: now });
  return { ...event, device_token: token };
}

async function thresholds(db, req, now) {
  const { node, dep } = req.params;
  checkFields(req.body, ['version', ...thresholdKeys]);
  const { version, warning_pct, critical_pct, warning_rise_cm, critical_rise_cm } = req.body;
  if (!Number.isInteger(version) || !thresholdKeys.every(key => Number.isFinite(req.body[key])) ||
      !(warning_pct > 0 && warning_pct < critical_pct && critical_pct <= 100 &&
        warning_rise_cm > 0 && warning_rise_cm <= critical_rise_cm)) {
    throw invalid('Use increasing level percentages up to 100 and positive rise limits in ascending order.');
  }
  await lockActive(db, node, dep, now);
  const { rows: [previous] } = await db.query('SELECT * FROM simulation_settings WHERE node_id=$1 AND dep=$2', [node,dep]);
  if (previous.version !== version || thresholdKeys.every(key => previous[key] === req.body[key])) throw conflict();
  await db.query(`INSERT INTO site_thresholds(node_id,dep,version,effective_at,warning_pct,critical_pct,warning_rise_cm,critical_rise_cm)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [node,dep,version+1,now,warning_pct,critical_pct,warning_rise_cm,critical_rise_cm]);
  return audit(db, req, 'thresholds', node, dep, version+1, { warning_pct,critical_pct,warning_rise_cm,critical_rise_cm,effective_at:now });
}

export function operatorActions(pool, clock, provisionToken, simulateEscalation) {
  const router = express.Router();
  const json = express.json({ limit: '5kb' });
  router.post('/deployments/:node/:dep/actions', authorize('Officer'), json,
    write(pool, clock, (db,req,now) => officerAction(db,req,now,simulateEscalation)));
  router.use('/administration', authorize('Administrator'));
  router.get('/administration/deployments', async (req, res) => {
    const { rows: deployments } = await pool.query(`SELECT s.*,d.site,d.lat,d.lon,coalesce(s.end_at <= $1,false) AS closed,
        latest.applied_version,latest.measured_at
      FROM simulation_settings s JOIN demo_deployments d USING(node_id,dep)
      LEFT JOIN LATERAL (
        SELECT o.applied_version,o.measured_at FROM demo_observations o
        WHERE (o.node_id,o.dep)=(s.node_id,s.dep) AND o.clock_trusted AND o.measured_at <= $1 AND o.received_at <= $1
        ORDER BY o.measured_at DESC,o.id DESC LIMIT 1
      ) latest ON true
      WHERE s.start_at <= $1 ORDER BY s.node_id,s.start_at`, [clock()]);
    const { rows: accounts } = await pool.query('SELECT * FROM managed_accounts ORDER BY username');
    const { rows: events } = await pool.query('SELECT * FROM administration_events ORDER BY event_id DESC LIMIT 50');
    res.json({ source:'SIMULATED', deployments, accounts, events, actor:req.operator.username });
  });
  router.post('/administration/accounts', json, validateAccount, write(pool, clock, account));
  router.post('/administration/deployments', json, write(pool, clock, (db,req,now) => install(db,req,now,provisionToken)));
  router.post('/administration/deployments/:node/:dep/thresholds', json, write(pool, clock, thresholds));
  return router;
}
