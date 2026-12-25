import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

export const migrations = ['001_ingest.sql', '002_demo_reads.sql', '003_evidence_retention.sql',
  '004_operator_sessions.sql', '005_operator_actions.sql', '006_password_change.sql', '007_evidence_reports.sql',
  '008_applied_settings.sql', '009_device_health.sql', '010_critical_notifications.sql',
  '011_simulated_escalation.sql', '012_account_audit.sql', '013_simulated_retention.sql'];

// "through" stops at an earlier version so that an upgrade can be rehearsed.
export async function migrate(pool, { through = migrations.length } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(674009)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY)');
    const applied = await client.query('SELECT version FROM schema_migrations');
    for (const [index, file] of migrations.slice(0, through).entries()) {
      const version = index + 1;
      if (!applied.rows.some(row => row.version === version)) {
        await client.query(await readFile(new URL('./migrations/' + file, import.meta.url), 'utf8'));
        await client.query('INSERT INTO schema_migrations VALUES ($1)', [version]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (import.meta.main) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL for the ingest database');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try { await migrate(pool); } finally { await pool.end(); }
}
