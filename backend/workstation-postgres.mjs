import { execFile, spawn } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import EmbeddedPostgres from 'embedded-postgres';
import { openPool } from './database.mjs';

const exec = promisify(execFile);

export async function listenLoopback(server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return server.address().port;
}

// Servers that stop and start again need a port that no other program receives
// meanwhile. Windows and Linux assign automatic ports from 32768 upwards.
export async function reservePort() {
  for (let i = 0; i < 50; i++) {
    const port = randomInt(20000, 32000);
    const probe = net.createServer();
    const free = await new Promise(resolve => probe.once('error', () => resolve(false)).listen(port, '127.0.0.1', () => resolve(true)));
    if (!free) continue;
    await new Promise(resolve => probe.close(resolve));
    return port;
  }
  throw Error('No free loopback port found');
}

// Only the opt-in workstation simulation reopens a cluster. Never initialize
// over an unknown data directory or replace a missing cluster credential.
export async function startPostgres(directory, { persistent = false, port, settings = [] } = {}) {
  const databaseDir = join(directory, 'pg');
  let password = randomBytes(32).toString('hex');
  let initialize = true;
  if (persistent) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const secret = join(directory, 'cluster.key');
    const exists = async path => stat(path).then(() => true, error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    });
    if (await exists(databaseDir)) {
      if ((await readFile(join(databaseDir, 'PG_VERSION'), 'utf8')).trim() !== '18') {
        throw Error('The simulation requires its original PostgreSQL 18 cluster');
      }
      password = await readFile(secret, 'utf8');
      if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Invalid simulation cluster key');
      initialize = false;
    } else {
      await writeFile(secret, password, { flag: 'wx', mode: 0o600 });
    }
  }
  // A restart rehearsal reuses the port so that a running service can reconnect.
  port ??= await reservePort();
  const flags = settings.flatMap(setting => ['-c', setting]);
  const db = new EmbeddedPostgres({ databaseDir, port, password, authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8'], postgresFlags: ['-h', '127.0.0.1', ...flags], onLog() {} });
  if (initialize) await db.initialise();
  let stop;
  if (process.platform === 'win32') {
    // Let pg_ctl join the Windows I/O workers on shutdown.
    const { pg_ctl } = await import('@embedded-postgres/windows-x64');
    const cluster = ['-D', databaseDir, '-w'];
    const launcher = spawn(pg_ctl, [...cluster, '-l', join(directory, 'postgres.log'),
      '-o', [`-h 127.0.0.1 -p ${port}`, ...flags].join(' '), 'start'], { stdio: 'ignore', windowsHide: true });
    const [code] = await once(launcher, 'exit');
    if (code !== 0) throw new Error('Workstation PostgreSQL failed to start');
    stop = (mode = 'fast') => exec(pg_ctl, [...cluster, '-m', mode, 'stop']);
  } else {
    await db.start();
    stop = () => db.stop();
  }
  const pool = openPool({ host: '127.0.0.1', port, database: 'postgres', user: 'postgres', password });
  return { pool, stop };
}
