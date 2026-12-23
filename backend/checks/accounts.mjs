import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import https from 'node:https';
import { setTimeout as delay } from 'node:timers/promises';
import { request } from 'playwright-core';
import { createApp } from '../app.mjs';
import { provisionAccount } from '../operator-auth.mjs';

const api = '/v1/operator';
const accounts = api + '/administration/accounts';
const registry = api + '/administration/deployments';
const secret = () => randomBytes(24).toString('hex');

export async function checkAccounts(t, { pool, webPool, ingestPool, tls, listen, passwords, imagePath, clock }) {
  // Isolate the sign-in rate window from the other role and browser exercises.
  const server = https.createServer(tls, createApp(ingestPool, { operatorPool:webPool, clock }));
  const origin = 'https://127.0.0.1:' + await listen(server);
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function client(username, password, status = 200) {
    const http = await request.newContext({ baseURL:origin, ignoreHTTPSErrors:true, extraHTTPHeaders:{ Origin:origin } });
    t.after(() => http.dispose());
    if (username) {
      const reply = await http.post(api + '/session', { data:{ username, password } });
      assert.equal(reply.status(), status, username);
    }
    return http;
  }
  const admins = ['admin-a','admin-b'];
  const editors = [];
  for (const name of admins) {
    const password = secret();
    await provisionAccount(pool, name, 'Administrator', password);
    editors.push(await client(name, password));
  }
  const [first, second] = editors;
  const username = 'access-review';
  const password = secret();
  const initial = { username, role:'Officer', enabled:true, version:0, password };
  const edit = { username, role:'Viewer', enabled:true, version:1 };
  const post = (http, data) => http.post(accounts, { data });
  const events = async () => (await pool.query(
    'SELECT * FROM administration_events WHERE subject=$1 ORDER BY event_id', [username])).rows;

  await t.test('direct account requests cannot grant access or reset credentials', async () => {
    const guest = await client();
    assert.equal((await post(guest, initial)).status(), 401);
    for (const role of ['Officer','Maintenance','Viewer']) {
      const user = await client(role.toLowerCase(), passwords.get(role));
      assert.equal((await post(user, initial)).status(), 403);
      assert.equal((await user.get(registry)).status(), 403);
    }
    assert.equal((await first.post(accounts, { data:initial, headers:{ Origin:'https://different.invalid' } })).status(), 403);
    assert.equal((await post(first, { ...initial, actor:admins[1] })).status(), 400);
    assert.equal((await post(first, initial)).status(), 200);
    assert.equal((await post(second, initial)).status(), 409);
    assert.equal((await post(first, { ...edit, password:secret() })).status(), 400);
    assert.equal((await first.post(api + '/password', {
      data:{ username, current_password:password, new_password:secret() },
    })).status(), 400);
    for (const version of [-1, 2147483648]) {
      assert.equal((await post(first, { ...edit, version })).status(), 400);
    }
    assert.equal((await events()).length, 1);
  });

  await t.test('competing edits commit one revision and revoke both independent sessions', async () => {
    const sessions = [await client(username, password), await client(username, password)];
    for (const user of sessions) assert.equal((await user.get(api + imagePath)).status(), 200);
    const changes = [edit, { ...edit, role:'Maintenance' }];
    const replies = await Promise.all(editors.map((http,i) => post(http, changes[i])));
    assert.deepEqual(replies.map(r => r.status()).sort(), [200,409]);
    const winner = replies.findIndex(r => r.status() === 200);
    const { role } = changes[winner];
    for (const user of sessions) assert.equal((await user.get(api + imagePath)).status(), 401);
    const current = { username, role, enabled:true, version:2 };
    assert.equal((await post(second, current)).status(), 409);
    const changed = await client(username, password);
    assert.equal((await (await changed.get(api + '/session')).json()).role, role);
    assert.equal((await changed.get(api + imagePath)).status(), role === 'Viewer' ? 403 : 200);
    assert.equal((await post(first, { ...current, enabled:false })).status(), 200);
    assert.equal((await changed.get(api + '/session')).status(), 401);
    await client(username, password, 401);
    assert.equal((await post(second, { ...current, role:'Officer', version:3 })).status(), 200);
    for (const user of [...sessions, changed]) {
      for (const route of ['/session','/overview','/history','/history.csv',imagePath]) {
        assert.equal((await user.get(api + route)).status(), 401, route);
      }
      assert.equal((await post(user, edit)).status(), 401);
      assert.equal((await user.post(api + '/password', {
        data:{ current_password:password, new_password:secret() },
      })).status(), 401);
    }
    const restored = await client(username, password);
    assert.equal((await restored.get(api + imagePath)).status(), 200);
    const expected = [
      [admins[0], 'Officer', true], [admins[winner], role, true],
      [admins[0], role, false], [admins[1], 'Officer', true],
    ];
    const audit = await events();
    assert.equal(audit.length, expected.length);
    for (const [i, entry] of audit.entries()) {
      const [actor, role, enabled] = expected[i];
      const { event_id, recorded_at, ...fields } = entry;
      assert.ok(event_id && Number.isFinite(recorded_at.getTime()));
      assert.deepEqual(fields, { actor, operation:'account', subject:username, dep:null,
        version:i+1, changes:{ role, enabled } });
    }
    const view = await (await first.get(registry)).json();
    assert.deepEqual(view.accounts.find(a => a.username === username), { ...current, role:'Officer', version:4 });
    assert.deepEqual(view.events.filter(e => e.subject === username).reverse(), JSON.parse(JSON.stringify(audit)));
  });

  await t.test('invalid audit payloads and missing audit permission cannot leave partial edits', async () => {
    for (const [operation, changes] of [
      ['account', { role:'Viewer', enabled:true, password:'forbidden' }],
      ['password', { token:'forbidden' }],
    ]) {
      await assert.rejects(webPool.query(`INSERT INTO administration_events(actor,operation,subject,version,changes)
        VALUES ($1,$2,$3,5,$4)`, [operation === 'password' ? username : admins[0], operation, username, changes]),
      { code:'23514' });
    }
    const user = await client(username, password);
    await pool.query('REVOKE INSERT ON administration_events FROM test_operator');
    try {
      assert.equal((await post(first, { ...edit, version:4 })).status(), 503);
    } finally {
      await pool.query('GRANT INSERT ON administration_events TO test_operator');
    }
    assert.equal((await user.get(api + imagePath)).status(), 200);
    assert.equal((await events()).length, 4);
  });

  await t.test('two administrators demoting one another leave one authorized writer', async () => {
    // Hold both rows until both transactions are waiting, independent of HTTP scheduling.
    const barrier = await pool.connect();
    let replies;
    try {
      await barrier.query('BEGIN');
      await barrier.query('SELECT username FROM managed_accounts WHERE username=ANY($1) FOR SHARE', [admins]);
      replies = Promise.all(editors.map((http,i) => post(http, { ...edit, username:admins[1-i] })));
      const deadline = Date.now() + 5000;
      while ((await barrier.query(`SELECT pid FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%managed_accounts%'`)).rowCount < 2) {
        assert.ok(Date.now() < deadline, 'Expected two waiting account edits');
        await delay(10);
        await barrier.query('SELECT pg_stat_clear_snapshot()');
      }
    } finally {
      await barrier.query('ROLLBACK');
      barrier.release();
    }
    const results = await replies;
    assert.deepEqual(results.map(r => r.status()).sort(), [200,401]);
    const winner = results.findIndex(r => r.status() === 200);
    assert.equal((await editors[winner].get(registry)).status(), 200);
    assert.equal((await editors[1-winner].get(registry)).status(), 401);
    const audit = await pool.query('SELECT actor,subject FROM administration_events WHERE subject=ANY($1)', [admins]);
    assert.deepEqual(audit.rows, [{ actor:admins[winner], subject:admins[1-winner] }]);
  });
}
