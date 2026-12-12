import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { Pool } from 'pg';
import { provisionAccount } from './operator-auth.mjs';

export async function readPassword(label = 'New account', variable = 'ATLAG_NEW_PASSWORD') {
  if (process.env[variable]) return process.env[variable];
  if (!process.stdin.isTTY) throw new Error('Enter a password in a terminal or provide ' + variable);
  process.stdout.write(label + ' password (12+ characters, input hidden): ');
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: true });
  try { return await prompt.question(''); }
  finally { prompt.close(); process.stdout.write('\n'); }
}

if (import.meta.main) {
  const [username, role] = process.argv.slice(2);
  if (!process.env.DATABASE_URL || !username || !role) throw new Error('Set DATABASE_URL and supply username and role');
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  try { await provisionAccount(db, username, role, await readPassword()); }
  finally { await db.end(); }
}
