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
import { registerDemo } from '../demo-registry.mjs';
import { commitPart, sha256 } from '../store.mjs';
import { frame, replayDue } from '../simulation-feed.mjs';
import { simulationMonitor, validateSettings } from '../simulation-monitor.mjs';
import { listenLoopback, startPostgres } from '../workstation-postgres.mjs';
import shared from '../../contracts/fixtures/observations.json' with { type: 'json' };
import atlag from '../../contracts/fixtures/atlag.json' with { type: 'json' };

test('portable rules apply a validated revision to the same 30 cm trace', () => {
  const start = new Date(shared[0].ts);
  const site = { node_id:'SW02', dep:'A', profile:'level', step:0, sequence:1, config_revision:'sim-1',
    reference_cm:50, start_at:start, due_at:start, lat:14.85, lon:120.81 };
  const settings = { node_id:'SW02', dep:'A', config_revision:'sim-1', reference_cm:50,
    version:1, effective_at:start.toISOString(), start_at:start.toISOString(), end_at:null,
    warning_pct:65, critical_pct:80, warning_rise_cm:1, critical_rise_cm:2 };
  for (const change of [{ version:0 }, { version:1.5 }, { warning_pct:55 }, { critical_pct:60 },
    { warning_rise_cm:0 }, { critical_rise_cm:Infinity }, { node_id:'OTHER' }, { dep:'B' },
    { config_revision:'other' }, { reference_cm:60 }, { effective_at:shared[1].ts }]) {
    assert.throws(() => validateSettings(site, { ...settings, ...change }, settings));
  }
  for (const [revision,expected] of [[{ ...settings, version:0, warning_pct:50 },'WARNING'],[settings,'NORMAL']]) {
    const monitor = simulationMonitor();
    const first = monitor.decide(site, revision, frame(site));
    assert.equal(first.record.rate_cm15, null);
    const second = { ...site, sequence:2, step:1, due_at:new Date(shared[1].ts) };
    const { record } = monitor.decide(second, revision, frame(second));
    assert.deepEqual([record.level_cm,record.level_pct,record.rate_cm15,record.state], [30,60,0,expected]);
  }
});

test('the replay maps the shared samples exactly and loops without a second startup', () => {
  const site = { node_id:'SIM-01', dep:'DEMO-A', lat:14.85, lon:120.81,
    reference_cm:50, config_revision:'replay-v1', start_at:new Date(shared[0].ts),
    step:0, profile:'fault', due_at:new Date(shared[0].ts) };
  const monitor = simulationMonitor();
  const revision = { node_id:site.node_id, dep:site.dep, reference_cm:50, config_revision:site.config_revision,
    start_at:shared[0].ts, effective_at:shared[0].ts, end_at:null, version:0,
    warning_pct:50, critical_pct:80, warning_rise_cm:1, critical_rise_cm:2 };
  const history = new Map();
  for (let i = 0; i < 100; i++) {
    const { record, next } = monitor.decide(site,revision,frame({ ...site, sequence:i+1 }));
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

test('upgrade retains an unacknowledged legacy frame and independent device credentials', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-upgrade-'));
  const { pool, stop } = await startPostgres(dir);
  let live;
  t.after(async () => {
    await live?.stop();
    await pool.end();
    await stop();
    await rm(dir, { recursive:true, force:true, maxRetries:12, retryDelay:150 });
  });
  await migrate(pool);
  await initializeSimulation(pool, async () => ({
    officer:randomBytes(20).toString('hex'), administrator:randomBytes(20).toString('hex'),
  }));
  // Recreate the pre-SW-02 cursor layout only in this disposable cluster.
  await pool.query(`ALTER TABLE workstation_replay DROP COLUMN pending,
    DROP CONSTRAINT workstation_replay_pkey, ADD PRIMARY KEY(node_id)`);
  const { rows:[site] } = await pool.query(`SELECT r.*,d.lat,d.lon FROM workstation_replay r
    JOIN simulation_sites d USING(node_id,dep) WHERE r.node_id='SIM-01'`);
  const { record } = frame(site);
  const digest = sha256(JSON.stringify(record));
  await commitPart(pool,[record.node_id,record.dep,record.id],'telemetry',record,digest);
  const manualToken = randomBytes(32).toString('base64url');
  await registerDemo(pool,'MANUAL',manualToken);
  live = await startSimulation(pool,dir,() => assert.fail('unexpected provisioning'),{ automatic:false });
  const { rows } = await pool.query("SELECT digest,applied_version FROM observations WHERE node_id='SIM-01' ORDER BY measured_at");
  assert.deepEqual(rows[0], { digest,applied_version:null });
  assert.equal(rows[1].applied_version,0);
  assert.equal((await pool.query("SELECT 1 FROM workstation_replay WHERE node_id='MANUAL'")).rowCount,0);
  assert.equal((await pool.query("SELECT 1 FROM nodes WHERE node_id='MANUAL' AND token_hash=$1",[sha256(manualToken)])).rowCount,1);
});

test('persistent HTTPS replay survives a PostgreSQL restart, lost ACK and site changes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-live-'));
  let officer = randomBytes(20).toString('hex');
  const administrator = randomBytes(20).toString('hex');
  const passwords = async () => ({ officer, administrator });
  let simulatedTime;
  const clock = () => simulatedTime ?? new Date();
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
    live = await startSimulation(db.pool, dir, first ? passwords : () => assert.fail('credentials reset'), { automatic:false, clock });
    reader = new Pool({ ...db.pool.options, password: db.pool.options.password, options:'-c role=demo_reader' });
    web = createServer(createApp(null, { operatorPool:reader, clock, provisionToken:live.provisionToken }));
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
  assert.deepEqual([first.upload_plan, first.queued_readings, first.expected_upload_min], ['EACH',0,5]);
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
  const failed = await replayDue(db.pool, { ...live.device, send:async message => {
    await live.device.send(message);
    throw Error('lost reply');
  } }, next);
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
  const retry = await replayDue(db.pool, live.device, next);
  assert.equal(retry.find(r => r.node === 'SIM-02').sent, 1);
  assert.deepEqual(await counts(), committed);
  const saved = await api(path);
  assert.equal(saved.actions[0].request_id, action.request_id);
  assert.equal(saved.deployment.held_alert, 'CRITICAL');
  assert.equal((await api('overview')).counts.registered, 10);
  await db.pool.query(`UPDATE deployments SET end_at=now() WHERE node_id='SIM-01';
    INSERT INTO site_thresholds VALUES ('SIM-02','DEMO-A',1,now(),65,80,1,2);
    UPDATE nodes SET simulated=false WHERE node_id='SIM-03'`);
  const results = await replayDue(db.pool, live.device, new Date(next.getTime() + 900000));
  assert.equal(results.length, 8);
  assert.ok(results.every(r => r.sent >= 1 && !r.error));
  assert.equal((await api('overview')).counts.registered, 8);
  await t.test('new installations adopt revisions, preserve pending records and reset history on relocation', async () => {
    // Isolate the clocks of the two installations from the original ten.
    await db.pool.query('UPDATE nodes SET simulated=false');
    const base = Math.ceil(Date.now() / 1000) * 1000 + 5000;
    const advance = seconds => { simulatedTime = new Date(base + seconds * 1000); };
    const admin = () => api('session', { username:'administrator', password:administrator });
    const registry = 'administration/deployments';
    const site = { node_id:'NEW', dep:'A', previous_dep:null, site:'Synthetic inlet', lat:14.85, lon:120.81,
      mount_cm:80, reference_cm:50, roi_reference:'roi-1', datum_reference:'datum-1' };
    const revision = { version:0, warning_pct:65, critical_pct:80, warning_rise_cm:1, critical_rise_cm:2 };
    const versions = async () => (await api(registry)).deployments.map(d => [d.dep,d.version,d.applied_version]);
    const pass = async () => {
      const results = await replayDue(db.pool, live.device, clock());
      for (const result of results) assert.ifError(result.error);
      return results.reduce((total,item) => total + item.sent, 0);
    };
    advance(0.5);
    await admin();
    const created = await api(registry,site);
    assert.ok(created.device_token);
    advance(1);
    assert.equal(await pass(),1);
    assert.deepEqual(await versions(),[['A',0,0]]);
    // Leave the 5-minute observation unsent. Edit thresholds before the
    // next pass. Backlog must fetch the revision effective at measurement.
    advance(302);
    await api(registry + '/NEW/A/thresholds',revision);
    assert.deepEqual(await versions(),[['A',1,0]]);
    advance(601);
    assert.equal(await pass(),2);
    assert.deepEqual(await versions(),[['A',1,1]]);
    advance(1501);
    let queued;
    const failed = await replayDue(db.pool, { ...live.device, send:async message => {
      queued = message;
      throw Error('interrupted before send');
    } },clock());
    assert.equal(failed[0].error.message,'interrupted before send');
    assert.deepEqual([queued.record.state,queued.record.alert,queued.record.rate_cm15],['NORMAL','WARNING',0]);
    advance(1502);
    await api(registry + '/NEW/A/thresholds',{ ...revision,version:1,warning_pct:55 });
    await api(registry,{ ...site,dep:'B',previous_dep:'A',reference_cm:75,lat:14.86 });
    assert.deepEqual(await versions(),[['A',2,1],['B',0,null]]);
    advance(1503);
    await close();
    await start(false);
    const history = (await api('history?node=NEW')).observations;
    assert.deepEqual(history.map(r => [r.dep,r.id,r.applied_version,r.state]), [
      ['B','1',0,'UNDETERMINED'],['A','4',1,'NORMAL'],['A','3',1,'UNDETERMINED'],
      ['A','2',0,'WARNING'],['A','1',0,'WARNING'],
    ]);
    assert.equal(history[1].ts,queued.record.ts);
    assert.deepEqual([history[0].level_pct,history[0].rate_cm15,history[0].alert,history[0].lat],[40,null,null,14.86]);
    assert.equal(await pass(),0);
    advance(2402);
    assert.equal(await pass(),1);
    const { deployment,settings } = await api('deployments/NEW/B');
    assert.deepEqual([deployment.latest.state,deployment.latest.rate_cm15,deployment.applied_version,settings.reference_cm],
      ['NORMAL',0,0,75]);
    await admin();
    assert.deepEqual(await versions(),[['A',2,1],['B',0,0]]);
    assert.equal((await api(registry)).events.filter(e => e.operation === 'thresholds').length,2);
  });
});
