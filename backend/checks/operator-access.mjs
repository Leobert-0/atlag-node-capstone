import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import https from 'node:https';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { Pool } from 'pg';
import { chromium, request } from 'playwright-core';
import { provisionAccount, roles } from '../operator-auth.mjs';
import { createApp } from '../app.mjs';
import { startHealthScheduler } from '../health-scheduler.mjs';
import { checkEscalation } from './escalation.mjs';
import { checkAccounts } from './accounts.mjs';
import atlag from '../../contracts/fixtures/atlag.json' with { type: 'json' };
import delivery from '../../contracts/fixtures/delivery.json' with { type: 'json' };

async function checkDeliveryView(page, origin, records, index, uploadText) {
  const { expected, receipts, dep, name } = delivery[index];
  const latest = receipts.find(r => r.id === expected.latest_id);
  const measured = records.find(r => r.id === expected.latest_id);
  await page.goto(origin + '/#detail/TIME-' + index + '/' + dep);
  await page.getByText('TIME-' + index + ' · Deployment ' + dep + ' · Simulated site', { exact:true }).waitFor();
  const value = label => page.getByText(label, { exact:true }).locator('..').locator('dd');
  const strip = page.locator('.state-strip');
  assert.equal(Date.parse(await strip.locator('time').getAttribute('datetime')), Date.parse(measured.ts), name);
  assert.equal(Date.parse(await value('Last successful contact').locator('time').getAttribute('datetime')),
    Date.parse(expected.last_contact_at), name);
  assert.equal(await value('Contact').innerText(), expected.contact === 'SUSPENDED' ? 'Uploads suspended' : 'Online', name);
  assert.equal(await value('Sampling interval').innerText(), measured.next_min + ' min', name);
  assert.equal(await value('Queued at measurement').innerText(), String(latest.queued_readings ?? 'Unreported'), name);
  assert.equal(await value('Expected uploads').innerText(), uploadText, name);
  const title = expected.reading === 'STALE' ? 'Last measured condition · stale reading' : 'Measured condition';
  await strip.getByText(title, {exact:true}).waitFor();
  if (latest.sample?.batt_v === null) assert.equal(await value('Battery').innerText(), 'Unavailable');
  if (measured.alert === 'CRITICAL') await strip.locator('div').nth(1).getByText('Critical').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
}

async function replaySettings(directory, initial, configured) {
  const adapter = join(directory, 'settings-replay.exe');
  const run = promisify(execFile);
  await run(process.env.ATLAG_ZIG, ['c++','-std=c++17','core/monitor.cpp','checks/replay_main.cpp','-o',adapter], {
    cwd: fileURLToPath(new URL('../../edge/firmware/', import.meta.url)), windowsHide:true,
  });
  for (const [s, expected] of [[initial,'WARNING'],[configured,'NORMAL']]) {
    const replay = run(adapter, [s.warning_pct,s.critical_pct,s.warning_rise_cm,s.critical_rise_cm,s.reference_cm].map(String),
      { windowsHide:true });
    replay.child.stdin.end('0 30 CLEAR 4 0\n900 30 CLEAR 4 0\n');
    const { stdout } = await replay;
    assert.equal(stdout.trim().split('\n')[1].split(' ')[0], expected);
  }
}

export async function checkOperatorAccess(t, { pool, ingestPool, tls, listen, directory, addNode, observe, records }) {
  await pool.query(`CREATE ROLE test_operator;
    GRANT SELECT ON demo_deployments,demo_observations,demo_alert_transitions,demo_evidence,
      operator_accounts,operator_simulated_images,demo_critical_notifications TO test_operator;
    GRANT SELECT,INSERT,DELETE ON operator_sessions TO test_operator;
    GRANT SELECT,INSERT ON demo_health_events TO test_operator;
    GRANT UPDATE(salt,scrypt_v1,version) ON operator_accounts TO test_operator;
    GRANT INSERT ON operator_accounts,simulation_nodes,site_thresholds TO test_operator;
    GRANT SELECT,UPDATE(role,enabled,version) ON managed_accounts TO test_operator;
    GRANT SELECT,INSERT,UPDATE(end_at) ON simulation_sites TO test_operator;
    GRANT SELECT ON simulation_settings TO test_operator;
    GRANT SELECT,INSERT ON officer_actions,administration_events TO test_operator`);
  const webPool = new Pool({ ...pool.options, password: pool.options.password, options: '-c role=test_operator' });
  t.after(() => webPool.end());
  const passwords = new Map();
  for (const role of roles) {
    const password = randomBytes(24).toString('hex');
    await provisionAccount(pool, role.toLowerCase(), role, password);
    passwords.set(role, password);
  }
  let now = new Date('2026-11-03T10:30:00+08:00');
  const reads = { operatorPool: webPool, clock: () => now };
  const app = createApp(ingestPool, reads);
  const webDir = join(directory, 'operator-dashboard');
  app.use(express.static(webDir));
  const server = https.createServer(tls, app);
  const port = await listen(server);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'https://127.0.0.1:' + port;
  // Each context has its own cookie jar. Only the disposable test certificate is self-signed.
  const context = await request.newContext({ baseURL: origin, ignoreHTTPSErrors: true, extraHTTPHeaders: { Origin: origin } });
  t.after(() => context.dispose());
  const api = '/v1/operator';
  const login = (role, password = passwords.get(role)) => context.post(api + '/session', {
    data: { username: role.toLowerCase(), password },
  });
  const { rows: [image] } = await pool.query("SELECT evidence_ref,captured_at FROM demo_evidence WHERE node_id='PHOTO'");
  const imagePath = '/evidence/' + image.evidence_ref;
  await t.test('protected reads, real sessions and per-role data scope', async session => {
    assert.equal((await context.get('/v1/demo/history')).status(), 404);
    for (const path of ['/overview','/maintenance','/history','/history.csv','/administration/deployments',imagePath]) {
      assert.equal((await context.get(api + path)).status(), 401);
    }
    assert.equal((await login('Officer','incorrect')).status(), 401);
    const routes = ['/overview','/maintenance','/history','/deployments/PHOTO/DEMO-A',
      '/administration/deployments','/history.csv',imagePath];
    const access = {
      Officer: [200,200,200,200,403,403,200], Maintenance: [403,200,403,200,403,403,200],
      Viewer: [200,403,200,403,403,403,403], Administrator: [403,403,403,403,200,403,403],
    };
    for (const role of roles) {
      const reply = await login(role);
      assert.equal(reply.status(), 200);
      const header = reply.headers()['set-cookie'];
      for (const part of ['__Host-atlag_session=','HttpOnly','Secure','SameSite=Strict','Path=/']) assert.ok(header.includes(part));
      assert.equal((await (await context.get(api + '/session')).json()).role, role);
      for (const [i, path] of routes.entries()) {
        assert.equal((await context.get(api + path)).status(), access[role][i], role + ' ' + path);
      }
      const exportPath = '/history.csv?node=ARCHIVE&dep=DEMO-A';
      assert.equal((await context.get(api + exportPath)).status(), 403, role);
      assert.equal((await context.get('/v1/demo' + exportPath)).status(), 404, role);
      if (role === 'Officer') {
        assert.ok(Array.isArray((await (await context.get(api + '/deployments/PHOTO/DEMO-A')).json()).notifications));
        assert.equal((await context.get(api + '/deployments/PRIVATE/DEMO-A')).status(), 404);
        now = new Date(image.captured_at.getTime() + 720 * 3600_000);
        assert.equal((await context.get(api + imagePath)).status(), 404);
        now = new Date('2026-11-03T10:30:00+08:00');
      }
      if (role === 'Maintenance') {
        assert.equal((await (await context.get(api + '/deployments/PHOTO/DEMO-A')).json()).notifications, undefined);
      }
      if (role === 'Viewer') {
        const page = await (await context.get(api + '/history?limit=2')).json();
        assert.equal(page.observations.length, 2);
        assert.ok(page.next_cursor);
        const next = await (await context.get(api + '/history?limit=2&cursor=' + page.next_cursor)).json();
        assert.ok([...page.observations, ...next.observations].every(r => r.alert === 'CRITICAL'));
        const view = await (await context.get(api + '/overview')).json();
        assert.ok(view.deployments.length > 0 && view.deployments.every(d => d.held_alert === 'CRITICAL'));
        assert.ok(view.deployments.every(d => d.evidence.status === 'UNAVAILABLE'));
        assert.ok([...view.deployments, ...page.observations].every(r => !('evidence_status' in r)));
        assert.equal(view.counts.registered, view.deployments.length);
        assert.deepEqual((await (await context.get(api + '/history?node=PAGES')).json()).observations, []);
        assert.deepEqual((await (await context.get(api + '/history?node=LOAD-2')).json()).observations, []);
        assert.ok(!(await (await context.get(api + '/deployments')).json()).deployments.some(d => d.node_id === 'PAGES'));
      }
      assert.equal((await context.delete(api + '/session', { headers: { Origin: 'https://different.invalid' } })).status(), 403);
      const oldCookie = header.split(';')[0];
      assert.equal((await context.delete(api + '/session')).status(), 204);
      assert.equal((await context.get(api + '/session', { headers: { Cookie: oldCookie } })).status(), 401);
    }
    assert.equal((await login('Officer')).status(), 200);
    await session.test('operator scheduler checks empty registry, clock faults, missed uploads and two stages of recovery',
      checkHealth);
    await pool.query("UPDATE operator_sessions SET expires_at=now() WHERE username='officer'");
    assert.equal((await context.get(api + imagePath)).status(), 401);
    assert.equal((await login('Officer')).status(), 200);
    await pool.query("UPDATE operator_accounts SET enabled=false WHERE username='officer'");
    assert.equal((await context.get(api + '/overview')).status(), 401);
    await pool.query("UPDATE operator_accounts SET enabled=true WHERE username='officer'");
    assert.equal((await context.get(api + '/overview')).status(), 401);
    await assert.rejects(webPool.query('SELECT jpeg FROM event_evidence'), { code: '42501' });
    await assert.rejects(webPool.query('SELECT * FROM simulated_deliveries'), { code: '42501' });
    await assert.rejects(webPool.query('DELETE FROM critical_notifications'), { code: '42501' });
    await assert.rejects(webPool.query("UPDATE operator_accounts SET role='Officer'"), { code: '42501' });
  });
  async function checkHealth() {
    const original = now;
    now = new Date('2000-01-01T00:00:00Z');
    let tick;
    const stop = startHealthScheduler(reads, (callback, interval) => {
      assert.equal(interval, 60000);
      tick = callback;
      return { unref() {} };
    });
    try {
      await tick();
      assert.equal((await pool.query('SELECT 1 FROM demo_health_events WHERE checked_at=$1',[now])).rowCount, 0);
      const get = async () => (await context.get(api + '/deployments/CHECK/DEMO-A')).json();
      await addNode('CHECK');
      now = new Date('2026-11-03T07:59:00+08:00');
      await tick();
      assert.equal((await get()).health_events[0].contact,'NEVER_SEEN');
      const at = time => '2026-11-03T' + time + '+08:00';
      async function pass(time, sample, metadata) {
        now = new Date(at(time));
        if (sample) await observe('CHECK',sample,now,metadata);
        await tick();
        return get();
      }
      const uncertain = await pass('07:59:30',{ ...records[4], q:[...records[4].q,'CLOCK_UNCERTAIN'] });
      assert.equal(uncertain.deployment.latest,null);
      assert.equal(uncertain.health_events[0].reading,'UNAVAILABLE');
      assert.deepEqual(uncertain.health_events[0].details.received_flags,['CAM_FAULT','PROBE_INVALID','CLOCK_UNCERTAIN']);
      await pass('08:00:00',{ ...records[1],ts:at('08:00:00') });
      await pass('08:37:30');
      await pass('09:30:00');
      const backlog = await pass('09:31:00',{ ...records[0], ts:at('07:45:00') });
      assert.equal(backlog.deployment.current_condition,null);
      assert.equal(Date.parse(backlog.health_events[0].measured_at),Date.parse(at('08:00:00')));
      assert.equal(Date.parse(backlog.health_events[0].last_contact_at),+now);
      const fresh = await pass('09:32:00',{ ...records[1],id:'fresh',ts:at('09:32:00') },
        { upload_plan:'EACH',queued_readings:0 });
      assert.equal(fresh.deployment.current_condition,'NORMAL');
      assert.deepEqual(fresh.health_events.map(e => [e.contact,e.reading]).reverse(),[
        ['NEVER_SEEN','UNAVAILABLE'],['ONLINE','UNAVAILABLE'],['ONLINE','FRESH'],['STALE','STALE'],
        ['OFFLINE','STALE'],['ONLINE','STALE'],['ONLINE','FRESH'],
      ]);
      await pass('10:15:00',records[2]);
      await pass('10:25:00',{ ...records[4],id:'fault' },{upload_plan:'SUSPENDED',queued_readings:2});
      const resumed = await pass('10:30:00',records[5],{upload_plan:'EACH',queued_readings:0});
      assert.deepEqual(resumed.health_events.slice(0,3).map(e => [e.contact,e.details.flags,e.details.queued_readings]),[
        ['ONLINE',[],0],['SUSPENDED',['CAM_FAULT','PROBE_INVALID'],2],['ONLINE',['CAM_FAULT'],null],
      ]);
      assert.equal(resumed.deployment.held_alert,'CRITICAL');
    } finally {
      await stop();
      now = original;
    }
  }
  await t.test('officer actions are scoped, durable and idempotent under competing writes', async () => {
    const path = api + '/deployments/LOAD-3/DEMO-A';
    const submit = data => context.post(path + '/actions', { data });
    const action = { request_id: randomUUID(), transition_id: '000004', record_id: '000004',
      acknowledged: true, note: 'Inspection requested' };
    assert.equal((await submit(action)).status(), 401);
    for (const role of ['Maintenance','Viewer','Administrator','Officer']) {
      assert.equal((await login(role)).status(), 200);
      if (role !== 'Officer') assert.equal((await submit(action)).status(), 403);
      if (role !== 'Administrator') {
        for (const route of ['accounts','deployments','deployments/PHOTO/DEMO-A/thresholds']) {
          assert.equal((await context.post(api + '/administration/' + route, { data: {} })).status(), 403);
        }
      }
    }
    assert.equal((await submit({ ...action, actor: 'other' })).status(), 400);
    assert.equal((await submit({ ...action, acknowledged:false, escalated:true })).status(), 403);
    assert.equal((await context.post(path + '/actions', { data:action, headers:{Origin:'https://different.invalid'} })).status(), 403);
    assert.equal((await submit({ ...action, record_id: 'older' })).status(), 409);
    assert.equal((await context.post(api + '/deployments/PRIVATE/DEMO-A/actions', { data:action })).status(), 404);
    const replies = await Promise.all([submit(action),submit(action)]);
    assert.deepEqual(replies.map(r => r.status()), [200,200]);
    assert.deepEqual(await replies[0].json(), await replies[1].json());
    assert.equal((await submit({ ...action, note: 'Conflict' })).status(), 409);
    assert.equal((await submit({ ...action, request_id:randomUUID() })).status(), 409);
    assert.equal((await submit({ ...action, request_id:randomUUID(), acknowledged:false, note:'Follow up' })).status(), 200);
    const detail = await (await context.get(path)).json();
    assert.equal(detail.actions.length, 2);
    assert.equal(detail.actions[0].actor, 'officer');
    assert.equal(detail.deployment.held_alert, 'CRITICAL');
    const timeline = await (await context.get(api + '/history?node=LOAD-3')).json();
    assert.equal(timeline.observations[0].actions[1].note, 'Follow up');
    await addNode('REVIEW');
    const review = api + '/deployments/REVIEW/DEMO-A';
    const acknowledge = id => context.post(review + '/actions', {
      data: { ...action, request_id:randomUUID(), record_id:id, transition_id:id },
    });
    await observe('REVIEW', records[2]);
    assert.equal((await acknowledge(records[2].id)).status(), 200);
    await observe('REVIEW', records[3]);
    assert.equal((await acknowledge(records[2].id)).status(), 409);
    assert.equal((await acknowledge(records[3].id)).status(), 200);
    const escalated = await (await context.get(review)).json();
    assert.deepEqual(escalated.actions.map(a => a.severity), ['CRITICAL','WARNING']);
    assert.equal((await login('Maintenance')).status(), 200);
    const maintenance = await (await context.get(path)).json();
    assert.equal(maintenance.actions, undefined);
    assert.equal(maintenance.settings.warning_pct, 50);
    await assert.rejects(webPool.query('DELETE FROM officer_actions'), { code: '42501' });
  });
  await t.test('administrator versions, account revocation, simulated relocation and device settings', async () => {
    assert.equal((await login('Administrator')).status(), 200);
    const post = (route,data) => context.post(api + '/administration/' + route, { data });
    const password = randomBytes(24).toString('hex');
    const account = { username:'reviewer', role:'Officer', enabled:true, version:0, password };
    assert.equal((await post('accounts',account)).status(), 200);
    const user = await request.newContext({ baseURL:origin, ignoreHTTPSErrors:true, extraHTTPHeaders:{Origin:origin} });
    try {
      assert.equal((await user.post(api + '/session',{data:{username:account.username,password}})).status(), 200);
      const edit = { username:'reviewer', role:'Viewer', enabled:false, version:1 };
      assert.equal((await post('accounts',edit)).status(), 200);
      assert.equal((await user.get(api + '/session')).status(), 401);
      assert.equal((await post('accounts',edit)).status(), 409);
      assert.equal((await post('accounts',{ ...edit, username:'administrator' })).status(), 400);
    } finally { await user.dispose(); }
    const site = { node_id:'TEST13', dep:'FIRST', previous_dep:null, site:'Mock crossing', lat:14.85, lon:120.81,
      mount_cm:80, reference_cm:50, roi_reference:'roi-1', datum_reference:'datum-1' };
    const created = await post('deployments',site);
    assert.equal(created.status(), 200);
    const { device_token } = await created.json();
    const settings = '/v1/nodes/TEST13/deployments/FIRST/settings';
    const device = { headers:{Authorization:'Bearer ' + device_token} };
    assert.equal((await context.get(settings)).status(), 401);
    assert.equal((await context.get(settings.replace('TEST13','PHOTO'),device)).status(), 401);
    const initial = await (await context.get(settings,device)).json();
    assert.equal(initial.warning_pct, 50);
    assert.equal((await context.get(settings + '?at=invalid',device)).status(),400);
    assert.equal((await context.get(settings + '?at=2026-11-01T00:00:00Z',device)).status(),404);
    const change = { version:0, warning_pct:65, critical_pct:80, warning_rise_cm:1, critical_rise_cm:2 };
    const route = 'deployments/TEST13/FIRST/thresholds';
    assert.equal((await post(route,{...change,critical_pct:40})).status(), 400);
    assert.equal((await post('deployments/PRIVATE/DEMO-A/thresholds',change)).status(), 404);
    const attempts = await Promise.all([post(route,change),post(route,change)]);
    assert.deepEqual(attempts.map(r => r.status()).sort(), [200,409]);
    const configured = await (await context.get(settings,device)).json();
    assert.deepEqual([configured.version, configured.warning_pct], [1,65]);
    if (process.env.ATLAG_ZIG) await replaySettings(directory, initial, configured);
    now = new Date(now.getTime()+1000);
    assert.equal((await post('deployments',{ ...site, previous_dep:'FIRST' })).status(), 409);
    assert.equal((await context.get(settings,device)).status(), 200);
    assert.equal((await post('deployments',{ ...site, previous_dep:'FIRST',dep:'SECOND' })).status(), 200);
    assert.equal((await context.get(settings,device)).status(), 404);
    assert.equal((await (await context.get(settings.replace('FIRST','SECOND'),device)).json()).version, 0);
    const registry = await (await context.get(api + '/administration/deployments')).json();
    assert.equal(registry.events.length, 5);
    assert.ok(registry.events.every(e => e.actor === 'administrator' && e.recorded_at));
    assert.ok(!JSON.stringify(registry).includes(password) && !JSON.stringify(registry).includes(device_token));
    await assert.rejects(webPool.query('DELETE FROM administration_events'), { code:'42501' });
  });
  await t.test('SW-06 account access and audit', async session =>
    checkAccounts(session, { pool, webPool, ingestPool, tls, listen, passwords, imagePath, clock:reads.clock }));
  await t.test('opt-in simulated escalation and Viewer access', async session =>
    checkEscalation(session, { pool, webPool, ingestPool, tls, listen, passwords, addNode, observe, records }));
  if (process.env.ATLAG_BROWSER_CHECK !== '1') return;
  await t.test('signed-in desktop and phone workflows for the four roles', async () => {
    const dashboard = fileURLToPath(new URL('../../dashboard/', import.meta.url));
    await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js','build','--outDir',webDir], {
      cwd: dashboard, env: { ...process.env, VITE_OPERATOR_SESSION: '1' }, windowsHide: true,
    });
    assert.equal((await context.get('/evidence-demo.jpg')).status(), 404);
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const browserContext = await browser.newContext({ ignoreHTTPSErrors: true });
      await browserContext.route('https://tile.openstreetmap.org/**', route => route.abort());
      const page = await browserContext.newPage();
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      for (const [i, role] of roles.entries()) {
        await page.setViewportSize({ width: i % 2 === 0 ? 1440 : 390, height: 900 });
        await page.goto(origin + '/#overview');
        await page.getByLabel('Username').fill(role.toLowerCase());
        if (i === 0) {
          await page.getByLabel('Password', { exact: true }).fill('incorrect');
          await page.getByRole('button', { name: 'Sign in', exact: true }).click();
          await page.getByRole('alert').filter({ hasText: 'Check your username and password.' }).waitFor();
        }
        await page.getByLabel('Password', { exact: true }).fill(passwords.get(role));
        await page.getByRole('button', { name:'Sign in', exact:true }).click();
        const heading = { Officer:'Monitoring overview', Maintenance:'Maintenance list', Viewer:'Monitoring overview', Administrator:'Administration' }[role];
        await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        await page.reload();
        await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        assert.equal(await page.getByLabel('Preview role').count(), 0);
        const change = page.getByRole('button', { name:/Change password for/ });
        await change.click();
        const dialog = page.getByRole('dialog', { name:'Change password' });
        await dialog.waitFor();
        assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth));
        if (role === 'Maintenance') {
          const updated = randomBytes(24).toString('hex');
          await dialog.getByLabel('Current password').fill(passwords.get(role));
          await dialog.getByLabel('New password', {exact:true}).fill(updated);
          await dialog.getByLabel('Confirm new password').fill(updated + 'x');
          await dialog.getByRole('button',{name:'Save password'}).click();
          await dialog.getByText('The new passwords do not match.').waitFor();
          await dialog.getByLabel('Confirm new password').fill(updated);
          const saved = page.waitForResponse(r => r.url().endsWith('/v1/operator/password'));
          await dialog.getByRole('button',{name:'Save password'}).click();
          assert.equal((await saved).status(),204);
          await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
          assert.equal(await page.getByRole('alert').innerText(), 'Password changed. Sign in with your new password.');
          passwords.set(role, updated);
          await page.getByLabel('Username').fill('maintenance');
          await page.getByLabel('Password',{exact:true}).fill(updated);
          await page.getByRole('button',{name:'Sign in',exact:true}).click();
          await page.getByRole('heading',{name:heading,exact:true}).waitFor();
        } else {
          await page.keyboard.press('Escape');
          await dialog.waitFor({state:'hidden'});
        }
        if (role === 'Officer' || role === 'Maintenance') {
          await page.evaluate(() => { location.hash = 'detail/CHECK/DEMO-A'; });
          const history = page.locator('.health-history');
          await history.locator('summary').click();
          for (const text of ['Contact restored · Stale reading','Fresh reading received','Uploads resumed',
            '2 queued at measurement','Camera fault · Invalid probe reading']) {
            await history.getByText(text).first().waitFor();
          }
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          // Use the same evaluation times as the API fixtures, then restore the live test clock.
          const previousTime = now;
          try {
            for (const [index, uploads] of [[2,'15 min · assumed'], [5,'30 min · batched'], [8,'Suspended'], [9,'5 min']]) {
              now = new Date(delivery[index].as_of);
              await checkDeliveryView(page, origin, records, index, uploads);
            }
          } finally {
            now = previousTime;
          }
          // At the original clock this suspension predates the stale-reading boundary.
          await page.evaluate(() => { location.hash = 'detail/TIME-8/DEMO-A'; });
          await page.getByText('Uploads suspended',{exact:true}).waitFor();
          await page.getByText('Last measured condition · uploads suspended',{exact:true}).waitFor();
          await page.getByRole('navigation').getByText('Maintenance', { exact:true }).click();
          const queue = page.locator('tbody a[href="#detail/PHOTO/DEMO-A"]');
          await queue.waitFor();
          const review = page.locator('a[href="#detail/PHOTO/DEMO-A/review"]');
          if (role === 'Officer') {
            await review.press('Enter');
            await page.locator('#officer-note:focus').waitFor();
            assert.match(await page.locator('#review-context').innerText(), /PHOTO.*DEMO-A/);
            await page.getByRole('link', {name:'Back to maintenance'}).click();
            await queue.waitFor();
          } else {
            assert.equal(await page.getByRole('link', {name:/^Review alert for/}).count(), 0);
          }
          await page.locator('a[href="#detail/PHOTO/DEMO-A/evidence"]').click();
          const frame = page.locator('#evidence img');
          await frame.waitFor();
          assert.ok(await frame.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
          if (role === 'Officer') {
            await page.getByText(/Current guides .*Warning 50%/).waitFor();
            await page.getByText('Applied revision unreported').waitFor();
            await page.getByRole('link', {name:'Back to maintenance'}).click();
            await review.click();
            await page.locator('#officer-note:focus').waitFor();
            await page.getByLabel('Officer note').fill('Initial review');
            await page.getByRole('button', { name:'Acknowledge alert' }).click();
            await page.getByText('officer acknowledged', {exact:true}).waitFor();
            await page.getByLabel('Officer note').fill('Review completed');
            await page.getByRole('button', { name:'Save note' }).click();
            await page.getByText('Review completed',{exact:true}).waitFor();
            await page.reload();
            await page.getByText('Review completed',{exact:true}).waitFor();
            assert.equal(await page.getByRole('button',{name:'Acknowledge alert'}).count(),0);
            await page.getByRole('navigation').getByText('History').click();
            await page.getByRole('combobox',{name:'Node',exact:true}).selectOption('PHOTO');
            await page.getByText('Initial review',{exact:true}).waitFor();
            assert.equal(await page.getByText('Export demo CSV').count(), 0);
          } else {
            assert.equal(await page.getByLabel('Officer note').count(), 0);
            assert.equal(await page.getByText('Review completed',{exact:true}).count(),0);
            // SW-07: expire a loaded preview before the next 15 s poll. Move
            // the API evaluation clock, leaving the JPEG capture time intact.
            const previous = now;
            const expiry = await browserContext.newPage();
            try {
              await expiry.clock.install();
              now = new Date(image.captured_at.getTime() + 720 * 3600_000 - 6000);
              await expiry.goto(page.url());
              const photo = expiry.locator('#evidence img');
              await photo.waitFor({ timeout:7000 });
              const src = await photo.getAttribute('src');
              assert.ok(src.startsWith('blob:'));
              await expiry.clock.fastForward(6001);
              await expiry.locator('#evidence').getByText('Evidence expired').waitFor({ timeout:3000 });
              assert.equal(await photo.count(), 0);
              assert.equal(await expiry.evaluate(url => fetch(url).then(() => true, () => false), src), false);
            } finally {
              now = previous;
              await expiry.close();
            }
            // A private image can expire or access can change after the
            // detail response. Only temporary download failures offer retry.
            const probe = await browserContext.newPage();
            for (const status of [403, 404, 401]) {
              await probe.route('**/v1/operator/evidence/*', route => route.fulfill({ status }), { times: 1 });
              if (probe.url() === 'about:blank') await probe.goto(page.url());
              else await probe.reload();
              if (status === 401) {
                await probe.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
              } else {
                await probe.locator('#evidence').getByText('Image unavailable.', { exact: true }).waitFor();
                assert.equal(await probe.getByRole('button', { name: 'Retry image' }).count(), 0);
              }
              assert.equal(await probe.locator('#evidence img').count(), 0);
            }
            await probe.close();
          }
        }
        if (role === 'Viewer') {
          await page.locator('tbody a').first().click();
          await page.getByRole('heading', { name: 'Observation history' }).waitFor();
          await page.locator('tbody tr').first().waitFor();
          assert.equal(await page.getByText('Export demo CSV').count(), 0);
          assert.equal(await page.locator('tbody').getByText(/Alert opened|Changed from|released/).count(), 0);
        }
        if (role === 'Administrator') {
          await page.getByLabel('Active installation').selectOption('PHOTO');
          await page.getByLabel('Warning level (%)').fill('57');
          await page.getByRole('button',{name:'Save thresholds'}).click();
          await page.getByRole('status').filter({hasText:'Changed thresholds'}).waitFor();
          await page.reload();
          await page.getByLabel('Active installation').selectOption('PHOTO');
          assert.equal(await page.getByLabel('Warning level (%)').inputValue(),'57');
          await page.getByText(/Configured revision 1/).waitFor();
          await page.getByText('Applied revision unreported').waitFor();
          await page.getByLabel('New username').fill('new.viewer');
          await page.getByLabel('Initial password').fill(randomBytes(24).toString('hex'));
          await page.getByRole('button',{name:'Create account'}).click();
          await page.getByRole('status').filter({hasText:'Saved account'}).waitFor();
          await page.getByLabel('Active installation').selectOption('');
          const fields = { 'Node ID':'SIM-13','Deployment ID':'NEW-13','Site name':'New crossing',
            Latitude:'14.81',Longitude:'120.8','Mount height (cm)':'80','Reference height (cm)':'50',
            'Camera ROI reference':'cam-1','Datum reference':'ref-1' };
          for (const [label,value] of Object.entries(fields)) await page.getByLabel(label,{exact:true}).fill(value);
          const picker = page.getByLabel('Choose simulated site');
          await page.getByText(/Map incomplete/).waitFor();
          await picker.locator('.leaflet-overlay-pane path').waitFor({state:'attached'});
          await page.getByRole('button',{name:'Atlag', exact:true}).click();
          await picker.click({position:{x:145,y:115}});
          const chosen = await Promise.all(['Latitude','Longitude'].map(async label =>
            Number(await page.getByLabel(label,{exact:true}).inputValue())));
          assert.ok(chosen.every((value,i) => Math.abs(value-atlag.center[i]) < .005));
          await page.getByRole('button',{name:'Register node'}).click();
          await page.getByRole('status').filter({hasText:'Registered node'}).waitFor();
          await page.getByRole('button',{name:'Save thresholds'}).waitFor();
          const saved = await pool.query("SELECT lat,lon FROM deployments WHERE node_id='SIM-13' AND dep='NEW-13'");
          assert.deepEqual([saved.rows[0].lat, saved.rows[0].lon].map(Number), chosen);
          await page.getByText('Registered location · ' + chosen.join(', ')).waitFor();
          await page.setViewportSize({ width:1440, height:900 });
          await page.getByText('Relocate this node').click();
          await picker.click({position:{x:360,y:170}});
          assert.ok(await page.getByLabel('Latitude',{exact:true}).inputValue());
          await page.setViewportSize({ width:390, height:900 });
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), role + ' page overflow');
        if (role === 'Administrator') {
          await pool.query("UPDATE operator_sessions SET expires_at=now()+interval '10 seconds' WHERE username='administrator'");
          await page.clock.install();
          await page.reload();
          await page.getByRole('heading', { name: heading, exact: true }).waitFor();
          await page.clock.fastForward(11_000);
        } else if (role === 'Officer') {
          const second = await browserContext.newPage();
          await second.goto(origin);
          await second.getByRole('heading', { name: heading, exact: true }).waitFor();
          await page.getByRole('button', { name:'Sign out', exact:true }).click();
          await second.getByRole('button', { name:'Sign in', exact:true }).waitFor();
          await second.close();
        } else await page.getByRole('button', { name: 'Sign out', exact:true }).click();
        await page.getByRole('button', { name:'Sign in', exact:true }).waitFor();
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
