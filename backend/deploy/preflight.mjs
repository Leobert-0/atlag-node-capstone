// Check a service configuration before starting it. Prints names and outcomes, never values.
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import pg from 'pg';
import { migrations } from '../migrate.mjs';

const connections = { DATABASE_URL: 'ingest', OPERATOR_DATABASE_URL: 'operator', DEMO_RETENTION_DATABASE_URL: 'cleanup' };
// Each login must be refused these reads.
const forbidden = {
  ingest: ['SELECT jpeg FROM event_evidence LIMIT 0', 'SELECT 1 FROM operator_accounts LIMIT 0'],
  operator: ['SELECT token_hash FROM nodes LIMIT 0', 'SELECT 1 FROM observations LIMIT 0', 'SELECT jpeg FROM event_evidence LIMIT 0'],
  cleanup: ['SELECT jpeg FROM simulated_purge_candidates LIMIT 0', 'SELECT 1 FROM operator_accounts LIMIT 0',
    'SELECT 1 FROM observations LIMIT 0'],
};

export async function preflight(env, now = new Date()) {
  const results = [];
  const check = async (name, job) => {
    try {
      const problem = await job();
      results.push({ name, ok: !problem, detail: problem || '' });
    } catch (error) {
      results.push({ name, ok: false, detail: error.code ? 'Failed with ' + error.code : 'Could not be checked' });
    }
  };
  await check('required settings', () => {
    const absent = ['DATABASE_URL', 'OPERATOR_DATABASE_URL', 'TLS_KEY_FILE', 'TLS_CERT_FILE', 'PUBLIC_HOST', 'OPERATOR_DASHBOARD_DIR']
      .filter(name => !env[name]);
    return absent.length && 'Set ' + absent.join(', ');
  });
  await check('public fixture service is off', () => env.DEMO_READ_DATABASE_URL && 'Remove DEMO_READ_DATABASE_URL');
  await check('image cleanup is on', () => (env.DEMO_RETENTION_SCHEDULE !== '1' || !env.DEMO_RETENTION_DATABASE_URL) &&
    'Set DEMO_RETENTION_SCHEDULE=1 and DEMO_RETENTION_DATABASE_URL');
  await check('certificate', () => {
    const certificate = new X509Certificate(readFileSync(env.TLS_CERT_FILE));
    if (!certificate.checkPrivateKey(createPrivateKey(readFileSync(env.TLS_KEY_FILE)))) return 'The key does not match';
    const host = env.PUBLIC_HOST;
    if (!(isIP(host) ? certificate.checkIP(host) : certificate.checkHost(host))) return 'PUBLIC_HOST is not covered';
    if (new Date(certificate.validFrom) > now) return 'Not valid yet';
    const days = (new Date(certificate.validTo) - now) / 86_400_000;
    return days < 14 && 'Expires in less than 14 days';
  });
  await check('dashboard build', () => !existsSync(join(env.OPERATOR_DASHBOARD_DIR, 'index.html')) && 'index.html is missing');
  const users = [], databases = new Set();
  for (const [variable, purpose] of Object.entries(connections)) {
    if (!env[variable]) continue;
    await check(purpose + ' login', async () => {
      const { hostname, searchParams } = new URL(env[variable]);
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname) && searchParams.get('sslmode') !== 'verify-full') {
        return 'A remote database needs sslmode=verify-full';
      }
      const client = new pg.Client({ connectionString: env[variable], connectionTimeoutMillis: 5000 });
      client.on('error', () => {});
      await client.connect();
      try {
        const { rows: [role] } = await client.query(`SELECT current_user AS name, current_database() AS database,
          rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls AS broad
          FROM pg_roles WHERE rolname=current_user`);
        users.push(role.name);
        databases.add(role.database);
        if (role.broad) return 'This login has administrator privileges';
        for (const sql of forbidden[purpose]) {
          const denied = await client.query(sql).then(() => false, error => error.code === '42501');
          if (!denied) return 'This login has access it should not have';
        }
        if (purpose === 'operator') {
          const { rows: [{ version }] } = await client.query('SELECT max(version) AS version FROM schema_migrations');
          if (version !== migrations.length) return `Schema is at ${version}, this release needs ${migrations.length}`;
        }
      } finally { await client.end(); }
    });
  }
  await check('separate logins, one database', () => {
    if (new Set(users).size !== users.length) return 'Use a different login for each connection';
    return databases.size > 1 && 'All connections must use the same database';
  });
  return { ok: results.every(r => r.ok), results };
}

if (import.meta.main) {
  const { ok, results } = await preflight(process.env);
  for (const r of results) console.log((r.ok ? 'OK    ' : 'FAIL  ') + r.name + (r.detail ? ' · ' + r.detail : ''));
  process.exitCode = ok ? 0 : 1;
}
