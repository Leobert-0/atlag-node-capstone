import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { Pool } from 'pg';
import { createApp } from '../app.mjs';
import { initializeSimulation, startSimulation } from '../live-workstation.mjs';
import { migrate } from '../migrate.mjs';
import { frame, replayDue } from '../simulation-feed.mjs';
import { listenLoopback, startPostgres } from '../workstation-postgres.mjs';
import shared from '../../contracts/fixtures/observations.json' with { type: 'json' };
import atlag from '../../contracts/fixtures/atlag.json' with { type: 'json' };

test('the replay maps the shared samples exactly and loops without a second startup', () => {
  const site = { node_id:'SIM-01', dep:'DEMO-A', lat:14.85, lon:120.81,
    step:0, profile:'fault', due_at:new Date(shared[0].ts) };
  const history = new Map();
  for (let i = 0; i < 100; i++) {
    const { record, next } = frame({ ...site, sequence:i+1 });
    if (i < shared.length) {
      const sample = shared[i];
      assert.deepEqual({ ...record, id:sample.id, ts:sample.ts }, sample);
      assert.equal(Date.parse(record.ts), Date.parse(sample.ts));
    }
    const time = site.due_at.getTime();
    const prior = history.get(time - 900000);
    assert.equal(record.rate_cm15, prior == null || record.level_cm == null ? null : record.level_cm - prior);
    history.set(time, record.level_cm);
    site.step = next;
    site.due_at = new Date(time + record.next_min * 60000);
    assert.notEqual(next, 0);
  }
});

test('persistent HTTPS replay survives a PostgreSQL restart, lost ACK and site changes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-live-'));
  let officer = randomBytes(20).toString('hex');
  const passwords = async () => ({ officer, administrator: randomBytes(20).toString('hex') });
  let db, live, reader, web, origin, cookie;
  async function close() {
    if (web?.listening) await new Promise(resolve => web.close(resolve));
    await reader?.end();
    await live?.stop();
    await db?.pool.end();
    await db?.stop();
    db = live = reader = web = null;
  }
  t.after(async () => {
    await close();
    await rm(dir, { recursive:true, force:true, maxRetries:12, retryDelay:150 });
  });
  async function api(path, body) {
    const r = await fetch(origin + '/v1/operator/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, 'Content-Type':'application/json', cookie:cookie ?? '' },
      body: body && JSON.stringify(body),
    });
    assert.equal(r.status, 200, path);
    if (path === 'session') cookie = r.headers.get('set-cookie').split(';')[0];
    return r.json();
  }
  async function start(first) {
    db = await startPostgres(dir, { persistent:true });
    await migrate(db.pool);
    if (first) {
      await assert.rejects(initializeSimulation(db.pool, async () => ({ officer, administrator:'bad' })));
      assert.equal((await db.pool.query('SELECT * FROM operator_accounts')).rowCount, 0);
    }
    live = await startSimulation(db.pool, dir, first ? passwords : () => assert.fail('credentials reset'));
    reader = new Pool({ ...db.pool.options, password: db.pool.options.password, options:'-c role=demo_reader' });
    web = createServer(createApp(null, { operatorPool:reader }));
    origin = 'http://127.0.0.1:' + await listenLoopback(web);
    await api('session', { username:'officer', password:officer });
  }
  await start(true);
  const before = await api('overview');
  assert.equal(before.counts.registered, 10);
  for (const site of before.deployments) {
    assert.deepEqual([site.lat, site.lon], atlag.sites[site.node_id]);
    assert.deepEqual([site.latest.lat, site.latest.lon], [site.lat, site.lon]);
  }
  const first = before.deployments.find(s => s.node_id === 'SIM-01');
  assert.equal(first.evidence_status, 'UNAVAILABLE');
  assert.equal(before.deployments.find(s => s.node_id === 'SIM-02').evidence_status, 'AVAILABLE');
  assert.deepEqual([first.latest.state,first.held_alert], ['UNDETERMINED','CRITICAL']);
  const path = 'deployments/SIM-01/DEMO-A';
  const { transitions } = await api(path);
  const action = await api(path + '/actions', { request_id: randomUUID(), acknowledged:true,
    transition_id:transitions.at(-1).id, record_id:first.latest.id, note:'Simulated inspection' });
  await assert.rejects(reader.query('SELECT * FROM workstation_replay'), { code:'42501' });
  await t.test('password changes target the signed-in user and revoke independent sessions', async () => {
    const oldCookie = cookie;
    cookie = undefined;
    await api('session', { username:'officer', password:officer });
    const password = randomBytes(20).toString('hex');
    const body = { current_password:officer, new_password:password };
    const post = (data, token = cookie, source = origin) => fetch(origin + '/v1/operator/password', {
      method: 'POST', headers: { 'Content-Type':'application/json', origin:source, cookie:token },
      body: JSON.stringify(data),
    });
    assert.equal((await post(body, '')).status, 401);
    assert.equal((await post(body, cookie, 'https://different.invalid')).status, 403);
    assert.equal((await post({ ...body, username:'administrator' })).status, 400);
    assert.equal((await post({ ...body, new_password:'short' })).status, 400);
    assert.equal((await post({ ...body, new_password:officer })).status, 400);
    assert.equal((await post({ ...body, current_password:'incorrect' })).status, 403);
    const replies = await Promise.all([post(body),post(body)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [204,401]);
    for (const token of [cookie, oldCookie]) {
      const result = await fetch(origin + '/v1/operator/session', { headers:{ cookie:token } });
      assert.equal(result.status, 401);
    }
    const old = await fetch(origin + '/v1/operator/session', { method:'POST',
      headers:{ origin, 'Content-Type':'application/json' },
      body:JSON.stringify({ username:'officer', password:officer }) });
    assert.equal(old.status, 401);
    officer = password;
  });
  const next = (await db.pool.query("SELECT due_at FROM workstation_replay WHERE node_id='SIM-02'")).rows[0].due_at;
  const failed = await replayDue(db.pool, async message => {
    await live.send(message);
    throw Error('lost reply');
  }, next);
  assert.equal(failed.find(r => r.node === 'SIM-02').error.message, 'lost reply');
  const counts = async () => (await db.pool.query(`SELECT
    (SELECT count(*) FROM observations) AS readings,
    (SELECT count(*) FROM evidence_reports) AS reports,
    (SELECT count(*) FROM event_evidence) AS images,
    (SELECT count(*) FROM alert_transitions) AS changes`)).rows[0];
  const committed = await counts();
  assert.equal(committed.reports, committed.readings);
  assert.equal(Number(committed.images), 4);
  await close();
  await start(false);
  const audit = await db.pool.query("SELECT actor,subject,version,changes FROM administration_events WHERE operation='password'");
  assert.deepEqual(audit.rows, [{ actor:'officer',subject:'officer',version:2,changes:{} }]);
  const retry = await replayDue(db.pool, live.send, next);
  assert.equal(retry.find(r => r.node === 'SIM-02').sent, 1);
  assert.deepEqual(await counts(), committed);
  const saved = await api(path);
  assert.equal(saved.actions[0].request_id, action.request_id);
  assert.equal(saved.deployment.held_alert, 'CRITICAL');
  assert.equal((await api('overview')).counts.registered, 10);
  await db.pool.query(`UPDATE deployments SET end_at=now() WHERE node_id='SIM-01';
    INSERT INTO site_thresholds VALUES ('SIM-02','DEMO-A',1,now(),65,80,1,2);
    UPDATE nodes SET simulated=false WHERE node_id='SIM-03'`);
  const results = await replayDue(db.pool, live.send, new Date(next.getTime() + 900000));
  assert.equal(results.length, 7);
  assert.ok(results.every(r => r.sent === 1 && !r.error));
  assert.equal((await api('overview')).counts.registered, 8);
});
