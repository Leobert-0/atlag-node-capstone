import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { openPool } from './database.mjs';
import express from 'express';
import { createApp } from './app.mjs';
import { startHealthScheduler } from './health-scheduler.mjs';
import { startNotificationWorker } from './critical-notifications.mjs';
import { startRetentionWorker } from './demo-retention.mjs';

const { DATABASE_URL, TLS_KEY_FILE, TLS_CERT_FILE, PORT = 8443 } = process.env;
if (!DATABASE_URL || !TLS_KEY_FILE || !TLS_CERT_FILE) {
  throw new Error('Set DATABASE_URL, TLS_KEY_FILE and TLS_CERT_FILE before starting ingest');
}
const pool = openPool({ connectionString: DATABASE_URL });
const demoPool = process.env.DEMO_READ_DATABASE_URL
  ? openPool({ connectionString: process.env.DEMO_READ_DATABASE_URL }) : undefined;
const operatorPool = process.env.OPERATOR_DATABASE_URL ? openPool({ connectionString: process.env.OPERATOR_DATABASE_URL }) : undefined;
const scheduleRetention = process.env.DEMO_RETENTION_SCHEDULE === '1';
if (scheduleRetention && !process.env.DEMO_RETENTION_DATABASE_URL) {
  throw new Error('Scheduled simulation cleanup requires DEMO_RETENTION_DATABASE_URL');
}
const retentionPool = scheduleRetention ? openPool({ connectionString: process.env.DEMO_RETENTION_DATABASE_URL }) : undefined;
const reads = { demoPool, operatorPool };
const app = createApp(pool, reads);
const stopRetention = retentionPool && await startRetentionWorker(retentionPool);
const stopHealth = startHealthScheduler(reads);
const stopNotifications = operatorPool && startNotificationWorker(pool);
if (operatorPool && process.env.OPERATOR_DASHBOARD_DIR) app.use(express.static(process.env.OPERATOR_DASHBOARD_DIR));
const server = createServer({
  key: readFileSync(TLS_KEY_FILE), cert: readFileSync(TLS_CERT_FILE), minVersion: 'TLSv1.2',
}, app);
server.listen(Number(PORT), '127.0.0.1');
async function stop() {
  await Promise.all([stopHealth?.(), stopNotifications?.(), stopRetention?.()]);
  server.close(() => Promise.all([pool.end(), demoPool?.end(), operatorPool?.end(), retentionPool?.end()]));
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
