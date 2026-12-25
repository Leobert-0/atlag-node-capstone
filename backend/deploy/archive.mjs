// Base backups with continuous archiving for a PostgreSQL server on the same host.
// Managed hosting should use its own point-in-time recovery instead.
import { appendFile, copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const slashes = path => path.replaceAll('\\', '/');
const script = slashes(fileURLToPath(new URL('./copy-wal.mjs', import.meta.url)));
const command = (mode, from, to) => `"${slashes(process.execPath)}" "${script}" ${mode} "${from}" "${to}"`;

// Restart PostgreSQL afterwards. The timeout bounds how much an idle server can lose.
export async function enableArchive(owner, archive, { timeout = '60s' } = {}) {
  await mkdir(archive, { recursive: true, mode: 0o700 });
  const settings = { archive_mode: 'on', archive_timeout: timeout,
    archive_command: command('archive', '%p', slashes(archive) + '/%f') };
  for (const [name, value] of Object.entries(settings)) {
    await owner.query(`ALTER SYSTEM SET ${name} = ${pg.escapeLiteral(value)}`);
  }
}

export async function archiveStatus(owner) {
  const { rows: [row] } = await owner.query(`SELECT archived_count::int AS archived, failed_count::int AS failed,
    last_archived_time, last_failed_time, coalesce(last_failed_time > last_archived_time, failed_count > 0) AS failing
    FROM pg_stat_archiver`);
  return row;
}

// Finish the current segment and wait until it is in the archive.
export async function flushArchive(owner, seconds = 30) {
  const { rows: [{ name }] } = await owner.query('SELECT pg_walfile_name(pg_switch_wal()) AS name');
  for (let i = 0; i < seconds * 10; i++) {
    const { rows: [{ last }] } = await owner.query('SELECT last_archived_wal AS last FROM pg_stat_archiver');
    if (last && last.slice(0, 24) >= name) return name;
    await delay(100);
  }
  throw Error('The archive did not receive the latest segment');
}

const skipped = new Set(['postmaster.pid', 'postmaster.opts', 'pg_wal', 'pg_stat_tmp', 'pg_replslot', 'pg_dynshmem']);
async function copyTree(from, to, top = true) {
  await mkdir(to, { mode: 0o700 });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (entry.name.startsWith('pgsql_tmp')) continue;
    const target = join(to, entry.name);
    if (top && skipped.has(entry.name)) {
      if (entry.isDirectory()) await mkdir(target, { mode: 0o700 });
    } else if (entry.isDirectory()) await copyTree(join(from, entry.name), target, false);
    // A table file can disappear during the copy. Replay handles that.
    else await copyFile(join(from, entry.name), target).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

// The service keeps running. The archive must hold the segments written meanwhile.
export async function baseBackup(owner, data, destination) {
  await mkdir(destination, { mode: 0o700 });
  const db = await owner.connect();
  try {
    await db.query("SELECT pg_backup_start('atlag', true)");
    await copyTree(data, join(destination, 'pg'));
    const { rows: [{ labelfile }] } = await db.query('SELECT labelfile FROM pg_backup_stop(true)');
    await writeFile(join(destination, 'pg', 'backup_label'), labelfile, { flag: 'wx' });
  } finally { db.release(); }
}

// Prepare a new data directory. Start PostgreSQL on it, then call finishRestore.
export async function prepareRestore(backup, archive, directory, { point } = {}) {
  if (await stat(join(directory, 'pg')).then(() => true, () => false)) throw Error('Restore into a new directory');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const data = join(directory, 'pg');
  await cpBackup(join(backup, 'pg'), data);
  const lines = ['archive_mode = off', `restore_command = ${pg.escapeLiteral(command('restore', slashes(archive) + '/%f', '%p'))}`];
  if (point) lines.push(`recovery_target_name = ${pg.escapeLiteral(point)}`, "recovery_target_action = 'promote'");
  await appendFile(join(data, 'postgresql.auto.conf'), lines.join('\n') + '\n');
  await writeFile(join(data, 'recovery.signal'), '');
}

async function cpBackup(from, to) {
  await mkdir(to, { mode: 0o700 });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (entry.isDirectory()) await cpBackup(join(from, entry.name), join(to, entry.name));
    else await copyFile(join(from, entry.name), join(to, entry.name));
  }
}

export async function finishRestore(owner, seconds = 60) {
  for (let i = 0; ; i++) {
    const done = await owner.query('SELECT pg_is_in_recovery() AS busy').then(r => !r.rows[0].busy, () => false);
    if (done) break;
    if (i >= seconds * 5) throw Error('Recovery did not finish');
    await delay(200);
  }
  for (const name of ['restore_command', 'recovery_target_name', 'recovery_target_action']) await owner.query('ALTER SYSTEM RESET ' + name);
}

const usage = `Set DATABASE_URL to the owner connection, then run one of:
  archive.mjs enable <archive folder>
  archive.mjs status
  archive.mjs backup <PostgreSQL data folder> <new backup folder>
  archive.mjs prepare-restore <backup folder> <archive folder> <new folder> [restore point]
  archive.mjs finish-restore`;

if (import.meta.main) {
  const [action, ...args] = process.argv.slice(2);
  const wanted = { enable: [1], status: [0], backup: [2], 'prepare-restore': [3, 4], 'finish-restore': [0] }[action];
  if (!wanted?.includes(args.length)) {
    console.error(usage);
    process.exitCode = 1;
  } else if (action === 'prepare-restore') {
    await prepareRestore(...args.slice(0, 3), { point: args[3] });
    console.log('Start PostgreSQL on ' + join(args[2], 'pg') + ' and then run finish-restore.');
  } else {
    if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL to the owner connection');
    const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      if (action === 'enable') {
        await enableArchive(owner, args[0]);
        console.log('Restart PostgreSQL to begin archiving.');
      } else if (action === 'backup') {
        await baseBackup(owner, ...args);
        console.log('Base backup finished.');
      } else if (action === 'finish-restore') {
        await finishRestore(owner);
        console.log('Recovery finished. Archiving is off until you enable it for a new folder.');
      } else {
        const status = await archiveStatus(owner);
        console.log(JSON.stringify(status));
        if (status.failing || !status.archived) process.exitCode = 1;
      }
    } finally { await owner.end(); }
  }
}
