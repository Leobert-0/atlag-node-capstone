import { Pool } from 'pg';

// A PostgreSQL restart ends idle and checked-out connections. Without these
// listeners Node treats that as an uncaught error and stops the service.
// Queries still fail and return 503. The pool reconnects on the next request.
export function openPool(options) {
  const pool = new Pool({ connectionTimeoutMillis: 5000, ...options });
  pool.on('connect', client => client.on('error', () => {}));
  pool.on('error', () => console.error('Database connection lost. The next request reconnects.'));
  return pool;
}
