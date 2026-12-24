import express from 'express';
import { createServer } from 'node:http';
import { createServer as https } from 'node:https';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { openPool } from '../database.mjs';
import { readPassword } from '../provision-operator.mjs';
import { provisionAccount } from '../operator-auth.mjs';
import { startPostgres } from '../workstation-postgres.mjs';
import { address, tlsOptions } from './network.mjs';
import { datasetApp } from './app.mjs';
import { initialize } from './store.mjs';

export async function buildDataset(web) {
  await promisify(execFile)(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--config', 'dataset.config.js', '--outDir', web],
    {
      cwd: fileURLToPath(new URL('../../dashboard/', import.meta.url)),
      windowsHide: true,
    },
  );
}

export async function startDataset(dir, web, args = []) {
  const host = address(args);
  const db = await startPostgres(dir, { persistent: true });
  let pool, server;
  async function close() {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await pool?.end();
    await db.pool.end();
    await db.stop();
  }
  try {
    await initialize(db.pool);
    if (!(await db.pool.query("SELECT 1 FROM operator_accounts WHERE role='Administrator'")).rowCount) {
      const password = await readPassword('Dataset administrator', 'ATLAG_DATASET_PASSWORD');
      await provisionAccount(db.pool, 'administrator', 'Administrator', password);
    }
    pool = openPool({
      ...db.pool.options,
      password: db.pool.options.password,
      options: '-c role=dataset_web',
    });
    const app = datasetApp(pool, join(dir, 'exports'));
    app.use(express.static(web, { index: 'dataset.html' }));
    const tls = await tlsOptions(host, dir);
    server = tls ? https(tls, app) : createServer(app);
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, host, resolve));
    return { url: (tls ? 'https' : 'http') + '://' + host + ':' + server.address().port + '/', close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (import.meta.main) {
  const web = await mkdtemp(join(tmpdir(), 'atlag-labels-'));
  const dir = join(homedir(), '.atlag-capstone', 'dataset');
  let service, terminal;
  try {
    await buildDataset(web);
    service = await startDataset(dir, web, process.argv.slice(2));
    console.log('Atlag dataset workspace: ' + service.url);
    console.log('Sign in as administrator. Private data stays in ' + dir);
    console.log('Enter q to stop.');
    terminal = createInterface({ input: process.stdin });
    await new Promise((resolve) => {
      terminal.on('line', (line) => {
        if (line.trim().toLowerCase() === 'q') resolve();
      });
      terminal.once('close', resolve);
      terminal.once('SIGINT', resolve);
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } finally {
    terminal?.close();
    await service?.close();
    await rm(web, { recursive: true, force: true });
  }
}
