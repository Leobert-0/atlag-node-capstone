// Create or upgrade one database and its restricted logins. Safe to repeat.
import pg from 'pg';
import { migrate } from '../migrate.mjs';

export const purposes = ['ingest', 'operator', 'cleanup'];
const variables = { ingest: 'ATLAG_INGEST_PASSWORD', operator: 'ATLAG_OPERATOR_PASSWORD', cleanup: 'ATLAG_CLEANUP_PASSWORD' };

const grants = {
  ingest: `GRANT SELECT, UPDATE(last_contact_at) ON nodes TO ROLE;
    GRANT SELECT, UPDATE(site) ON deployments TO ROLE;
    GRANT SELECT, INSERT ON observations, evidence_reports TO ROLE;
    GRANT SELECT(node_id,dep,id,captured_at,reason,digest), INSERT ON event_evidence TO ROLE;
    GRANT SELECT ON simulation_settings, simulation_revisions TO ROLE;
    GRANT SELECT, INSERT, UPDATE(ended_at,status,next_attempt_at,cancelled_reason) ON critical_notifications TO ROLE;
    GRANT SELECT, INSERT ON notification_attempts, simulated_deliveries TO ROLE`,
  operator: `GRANT SELECT ON demo_deployments, demo_observations, demo_alert_transitions, demo_evidence,
      operator_simulated_images, operator_accounts, simulation_settings, demo_critical_notifications TO ROLE;
    GRANT SELECT, INSERT, DELETE ON operator_sessions TO ROLE;
    GRANT SELECT, INSERT ON demo_health_events, officer_actions, administration_events TO ROLE;
    GRANT UPDATE(salt,scrypt_v1,version) ON operator_accounts TO ROLE;
    GRANT INSERT ON operator_accounts, simulation_nodes, site_thresholds TO ROLE;
    GRANT SELECT, UPDATE(role,enabled,version) ON managed_accounts TO ROLE;
    GRANT SELECT, INSERT, UPDATE(end_at) ON simulation_sites TO ROLE;
    GRANT SELECT ON schema_migrations TO ROLE`,
  cleanup: `GRANT SELECT(evidence_ref,captured_at), UPDATE(jpeg,removed_at) ON simulated_purge_candidates TO ROLE;
    GRANT INSERT(evidence_ref,action,recorded_at) ON evidence_retention_events TO ROLE`,
};

export async function install(owner, { prefix, passwords, through }) {
  if (!/^[a-z][a-z_]{2,30}$/.test(prefix ?? '')) throw Error('Use a lowercase role prefix such as atlag_staging');
  for (const purpose of purposes) {
    if (typeof passwords[purpose] !== 'string' || passwords[purpose].length < 24) {
      throw Error('Use a random password of at least 24 characters for the ' + purpose + ' login');
    }
  }
  if (new Set(purposes.map(p => passwords[p])).size !== purposes.length) throw Error('Use a different password for each login');
  await migrate(owner, { through });
  const db = await owner.connect();
  try {
    await db.query('BEGIN');
    // A failed statement must not write a password to the server log.
    await db.query("SET LOCAL log_min_error_statement='panic'; SET LOCAL log_statement='none'; SET LOCAL log_min_duration_statement=-1");
    const { rows: [{ name }] } = await db.query('SELECT current_database() AS name');
    await db.query(`REVOKE CONNECT ON DATABASE ${pg.escapeIdentifier(name)} FROM PUBLIC`);
    for (const purpose of purposes) {
      const role = prefix + '_' + purpose;
      const id = pg.escapeIdentifier(role);
      const exists = (await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [role])).rowCount;
      await db.query(`${exists ? 'ALTER' : 'CREATE'} ROLE ${id} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
        NOBYPASSRLS PASSWORD ${pg.escapeLiteral(passwords[purpose])}`);
      await db.query(`GRANT CONNECT ON DATABASE ${pg.escapeIdentifier(name)} TO ${id}`);
      // The cleanup view arrives with migration 013.
      const { rows: [{ ready }] } = await db.query("SELECT to_regclass('simulated_purge_candidates') IS NOT NULL AS ready");
      if (purpose !== 'cleanup' || ready) await db.query(grants[purpose].replaceAll('ROLE', id));
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

if (import.meta.main) {
  const { DATABASE_URL, ATLAG_ROLE_PREFIX } = process.env;
  if (!DATABASE_URL) throw Error('Set DATABASE_URL to the owner connection of a dedicated database');
  const owner = new pg.Pool({ connectionString: DATABASE_URL });
  try {
    await install(owner, { prefix: ATLAG_ROLE_PREFIX,
      passwords: Object.fromEntries(purposes.map(p => [p, process.env[variables[p]]])) });
    console.log('Schema and restricted logins are ready: ' + purposes.map(p => ATLAG_ROLE_PREFIX + '_' + p).join(', '));
  } finally { await owner.end(); }
}
