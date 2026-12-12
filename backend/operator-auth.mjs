import express from 'express';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { IngestError, sha256 } from './store.mjs';

export const roles = ['Officer', 'Maintenance', 'Viewer', 'Administrator'];
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
const lifetimeMs = 8 * 60 * 60 * 1000;
const derive = promisify(scrypt);
const passwordKey = (password, salt) => derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const usernamePattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const dummySalt = randomBytes(16);
const dummyKey = randomBytes(64);

export async function provisionAccount(db, username, role, password, allowedRoles = roles) {
  if (typeof username !== 'string' || !usernamePattern.test(username) || !allowedRoles.includes(role) ||
      typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 512) {
    throw new Error('Use a lowercase account ID, a supported role and a password of at least 12 characters (maximum 512 bytes)');
  }
  const salt = randomBytes(16);
  await db.query('INSERT INTO operator_accounts(username,role,salt,scrypt_v1) VALUES ($1,$2,$3,$4)',
    [username, role, salt, await passwordKey(password, salt)]);
}

export function authorize(...permitted) {
  return (req, res, next) => {
    if (!req.operator) return res.sendStatus(401);
    if (!permitted.includes(req.operator.role)) return res.sendStatus(403);
    next();
  };
}

// Mounted only on the operator API. The acquisition clock never sets session expiry.
export function operatorAuth(db, { dataset = false } = {}) {
  const cookie = dataset ? '__Host-atlag_dataset' : '__Host-atlag_session';
  const pattern = new RegExp('(?:^|;\\s*)' + cookie + '=([A-Za-z0-9_-]{43})(?:;|$)');
  const router = express.Router();
  let hashing = 0;
  const attempts = new Map();
  function allowAttempt(key, limit) {
    const now = Date.now();
    for (const [id, value] of attempts) if (value.until <= now) attempts.delete(id);
    const window = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    if (window.count >= limit || hashing >= 4) return false;
    window.count++;
    attempts.set(key, window);
    return true;
  }
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (!['GET','HEAD'].includes(req.method) && req.get('Origin') !== req.protocol + '://' + req.get('host')) {
      return res.sendStatus(403);
    }
    const match = pattern.exec(req.get('Cookie') ?? '');
    req.sessionDigest = match && sha256(match[1]);
    next();
  });
  router.post('/session', express.json({ limit: '3kb' }), async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || !usernamePattern.test(username) ||
        typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 512) {
      throw new IngestError(401, 'Invalid username or password');
    }
    if (!allowAttempt(req.socket.remoteAddress, 20)) return res.set('Retry-After','60').sendStatus(429);
    hashing++;
    let account;
    try {
      const { rows } = await db.query('SELECT * FROM operator_accounts WHERE username=$1 AND enabled', [username]);
      account = rows[0];
      const derived = await passwordKey(password, account?.salt ?? dummySalt);
      if (!timingSafeEqual(derived, account?.scrypt_v1 ?? dummyKey) || !account) {
        throw new IngestError(401, 'Invalid username or password');
      }
    } finally { hashing--; }
    const token = randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + lifetimeMs);
    const issued = await db.query(`WITH revoked AS (DELETE FROM operator_sessions WHERE token_digest=$1 OR expires_at <= now())
      INSERT INTO operator_sessions(token_digest,username,expires_at,session_epoch)
      SELECT $2,username,$4,session_epoch FROM operator_accounts WHERE username=$3 AND enabled AND session_epoch=$5`,
    [req.sessionDigest, sha256(token), account.username, expires, account.session_epoch]);
    if (!issued.rowCount) throw new IngestError(401, 'Invalid username or password');
    res.cookie(cookie, token, { ...cookieOptions, expires }).json({ username: account.username, role: account.role, expires_at: expires });
  });
  router.delete('/session', async (req, res) => {
    if (req.sessionDigest) await db.query('DELETE FROM operator_sessions WHERE token_digest=$1', [req.sessionDigest]);
    res.clearCookie(cookie, cookieOptions).sendStatus(204);
  });
  router.use(async (req, res, next) => {
    const account = req.sessionDigest && (await db.query(`SELECT a.username,a.role,s.expires_at
      FROM operator_sessions s JOIN operator_accounts a USING (username)
      WHERE s.token_digest=$1 AND s.expires_at > now() AND a.enabled AND s.session_epoch=a.session_epoch`, [req.sessionDigest])).rows[0];
    if (!account) return res.status(401).json({ error: 'Sign in required' });
    req.operator = account;
    next();
  });
  router.get('/session', (req, res) => res.json(req.operator));
  router.post('/password', express.json({ limit: '7kb' }), async (req, res) => {
    const { current_password: current, new_password: replacement } = req.body ?? {};
    if (typeof current !== 'string' || !current || Buffer.byteLength(current) > 512 ||
        typeof replacement !== 'string' || replacement.length < 12 || Buffer.byteLength(replacement) > 512 ||
        replacement === current || Object.keys(req.body).length !== 2) {
      throw new IngestError(400, 'Choose a different password of at least 12 characters and at most 512 bytes');
    }
    const { username } = req.operator;
    if (!allowAttempt('password/' + username, 5)) return res.set('Retry-After','60').sendStatus(429);
    hashing++;
    try {
      const { rows: [account] } = await db.query(
        'SELECT salt,scrypt_v1,session_epoch FROM operator_accounts WHERE username=$1 AND enabled', [username]);
      if (!account || !timingSafeEqual(await passwordKey(current, account.salt), account.scrypt_v1)) {
        throw new IngestError(403, 'Incorrect current password');
      }
      const salt = randomBytes(16);
      const hash = await passwordKey(replacement, salt);
      // Recheck the version and session after both asynchronous derivations.
      // Migration 004 rotates session_epoch, invalidating all earlier logins.
      const changed = await db.query(`WITH changed AS (
        UPDATE operator_accounts a SET salt=$1,scrypt_v1=$2,version=version+1
        WHERE username=$3 AND enabled AND session_epoch=$4 AND EXISTS (
          SELECT 1 FROM operator_sessions s WHERE s.token_digest=$5 AND s.username=a.username
          AND s.session_epoch=a.session_epoch AND s.expires_at>clock_timestamp())
        RETURNING username,version)
        INSERT INTO administration_events(actor,operation,subject,version,changes)
          SELECT username,'password',username,version,'{}'::jsonb FROM changed`,
      [salt,hash,username,account.session_epoch,req.sessionDigest]);
      if (!changed.rowCount) throw new IngestError(401, 'Sign in again');
      res.clearCookie(cookie, cookieOptions).sendStatus(204);
    } finally { hashing--; }
  });
  return router;
}
