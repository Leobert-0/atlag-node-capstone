import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { Pool } from 'pg';
import { chromium } from 'playwright-core';
import { createApp } from '../app.mjs';
import { startNotificationWorker } from '../critical-notifications.mjs';
import { initializeSimulation, loopbackCertificate } from '../live-workstation.mjs';
import { migrate } from '../migrate.mjs';
import { provisionAccount } from '../operator-auth.mjs';
import { deliverReading, deliverEvidence, reportEvidence, frame } from '../simulation-feed.mjs';
import reports from '../../contracts/fixtures/evidence-status.json' with { type: 'json' };
import { listenLoopback, startPostgres } from '../workstation-postgres.mjs';
import atlag from '../../contracts/fixtures/atlag.json' with { type: 'json' };
import records from '../../contracts/fixtures/observations.json' with { type: 'json' };
import { sample } from '../../dashboard/src/monitorAdapter.js';

const dashboard = fileURLToPath(new URL('../../dashboard/', import.meta.url));
const node = 'SIM-01';
const detail = '/deployments/' + node + '/DEMO-A';
const browserCheck = { skip: process.env.ATLAG_BROWSER_CHECK !== '1' && 'Set ATLAG_BROWSER_CHECK=1 for Edge' };

// Only the device's sample clock is accelerated. Use real HTTPS, database
// receipts, browser timers and one host monotonic clock for elapsed times.
async function setup(t, profile = 'fault', simulateEscalation = false) {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-display-'));
  const web = join(dir, 'dashboard');
  let db, reader, ingest, server, browser, stopNotifications;
  t.after(async () => {
    await stopNotifications?.();
    await browser?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await reader?.end();
    await ingest?.end();
    await db?.pool.end();
    await db?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  });
  // Vite's project lock ignores --outDir. This test and operator-access
  // build concurrently into separate, freshly allocated temp directories.
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--bypass-lock', '--outDir', web], {
    cwd: dashboard, env: { ...process.env, VITE_OPERATOR_SESSION: '1' }, windowsHide: true,
  });
  db = await startPostgres(dir);
  await migrate(db.pool);
  const officer = randomBytes(24).toString('hex');
  await initializeSimulation(db.pool, async () => ({ officer, administrator: randomBytes(24).toString('hex') }));
  const key = db.pool.options.password;
  reader = new Pool({ ...db.pool.options, password: key, options: '-c role=demo_reader' });
  ingest = new Pool({ ...db.pool.options, password: key, options: '-c role=replay_ingest' });
  const tls = await loopbackCertificate(dir);
  if (simulateEscalation) await db.pool.query('GRANT SELECT ON demo_escalated_observations TO demo_reader');
  const app = createApp(ingest, { operatorPool: reader, simulateEscalation });
  stopNotifications = startNotificationWorker(db.pool);
  app.use(express.static(web));
  server = createServer(tls, app);
  const port = await listenLoopback(server);
  const origin = 'https://127.0.0.1:' + port;
  const bytes = await readFile(join(dashboard, 'src/monitor.wasm'));
  const { instance: { exports: core } } = await WebAssembly.instantiate(bytes);
  core._initialize();
  core.reset();
  // End the trace at startup so even the final probe fault is eligible for reads.
  const offset = Math.floor(Date.now() / 1000) * 1000 - Date.parse(records[4].ts);
  let previous;
  const connection = { port, ca: tls.cert, key, jpeg: await readFile(join(dashboard, 'public/evidence-demo.jpg')) };
  async function send(i, delayMs = 0) {
    const [lat, lon] = atlag.sites[node];
    const { record: input, reason } = frame({ node_id: node, dep: records[i].dep, lat, lon, profile,
      step: i, sequence: records[i].id, due_at: new Date(Date.parse(records[i].ts) + offset) });
    const decision = sample(core, previous, { ...input, connected: true }, previous?.next_min ?? 0);
    const start = performance.now();
    const calculated = new Date().toISOString();
    previous = decision;
    assert.equal(decision.sent, 1);
    assert.equal(decision.usable, input.blockage);
    const record = { ...input };
    for (const field of ['state', 'alert', 'rate_cm15', 'next_min', 'degraded']) {
      assert.equal(decision[field], input[field]);
      record[field] = decision[field];
    }
    // Hold the outbound message before opening the HTTPS request. Include
    // this wait in the display target, separately from the request duration.
    if (delayMs) await delay(delayMs);
    const held = performance.now() - start;
    await deliverReading(connection, { record, reason, version:0 });
    const ack = performance.now() - start;
    const { rows: [stored] } = await db.pool.query(
      'SELECT payload,received_at FROM observations WHERE (node_id,dep,id)=($1,$2,$3)', [node, record.dep, record.id]);
    assert.deepEqual(stored.payload, record);
    // Give the camera its own timestamp so measurement time cannot silently replace it.
    const capturedAt = new Date(Date.parse(record.ts) - 2000).toISOString().replace('.000Z', 'Z');
    return { record, reason, capturedAt, start, calculated, received: stored.received_at, ack, held };
  }
  await send(0);
  await send(1);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  async function signIn(role) {
    const username = role.toLowerCase();
    const password = role === 'Officer' ? officer : randomBytes(24).toString('hex');
    if (role !== 'Officer') await provisionAccount(db.pool, username, role, password);
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await context.route('https://tile.openstreetmap.org/**', route => route.abort());
    const login = await context.request.post(origin + '/v1/operator/session', {
      headers: { Origin: origin }, data: { username, password },
    });
    assert.equal(login.status(), 200);
    assert.equal((await login.json()).role, role);
    return context;
  }
  return { origin, signIn, send, upload: message => deliverEvidence(connection, message),
    failUpload: message => reportEvidence(connection, message.record, reports.abandoned), pool: db.pool };
}

// Check the badge in the viewport without scrolling, reloading or advancing timers.
async function visible(badge, start) {
  await badge.waitFor({ timeout: 60_000 });
  assert.ok(await badge.evaluate(element => {
    const box = element.getBoundingClientRect();
    return !document.hidden && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
  }));
  const elapsed = performance.now() - start;
  assert.ok(elapsed <= 60_000, 'Display exceeded 60 seconds: ' + elapsed + ' ms');
  return elapsed;
}

test('NFR-04 workstation replay from firmware decision to signed-in dashboard', browserCheck, async t => {
  const { origin, signIn, send } = await setup(t);
  const context = await signIn('Officer');
  const desktop = await context.newPage();
  const phone = await context.newPage();
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await phone.setViewportSize({ width: 390, height: 900 });
  await Promise.all([desktop.goto(origin), phone.goto(origin + '/#detail/SIM-01/DEMO-A')]);
  const task = desktop.locator('.task').filter({ hasText: 'SIM-01 · DEMO-A' });
  const strip = phone.locator('.state-strip');
  await desktop.getByText('No open drainage alerts.', { exact: true }).waitFor();
  await strip.getByText('Normal', { exact: true }).waitFor();
  await phone.getByText('Latest reading used revision 0').waitFor();
  for (const [i, label] of [[2, 'Warning'], [3, 'Critical']]) {
    const { record, start, calculated, received, ack } = await send(i);
    const [overviewMs, detailMs] = await Promise.all([
      visible(task.getByText(label, { exact: true }), start),
      visible(strip.locator('div').first().getByText(label, { exact: true }), start),
    ]);
    t.diagnostic(`${label} decision ${calculated}, receipt ${received.toISOString()}, ACK ${ack.toFixed(1)} ms, ` +
      `desktop task ${overviewMs.toFixed(1)} ms, phone detail ${detailMs.toFixed(1)} ms`);
    assert.equal(await strip.locator('time').getAttribute('datetime'), record.ts);
    assert.equal(await strip.getByText(label, { exact: true }).count(), 2);
    await phone.getByText(record.level_cm + ' cm · ' + record.level_pct + '%', { exact: true }).waitFor();
    if (label === 'Critical') await checkNotification(t, phone, origin, record);
  }
  await desktop.close();
  await t.test('a failed refresh hides old readings and preserves the officer draft across recovery', async () => {
    await checkRecovery(phone, () => send(4));
  });
});

test('NFR-04 delayed telemetry and late evidence across three operator sessions', browserCheck, async t => {
  const { origin, signIn, send, upload, failUpload, pool } = await setup(t, 'camera');
  async function open(role, width, path) {
    const context = await signIn(role);
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin + path);
    return page;
  }
  const [officer, maintenance, viewer] = await Promise.all([
    open('Officer', 1440, '/#detail/SIM-01/DEMO-A'),
    open('Maintenance', 390, '/#detail/SIM-01/DEMO-A'),
    open('Viewer', 1440, '/#overview'),
  ]);
  const readers = [officer, maintenance];
  const condition = (page, label) => page.locator('.state-strip > div').first().getByText(label, { exact: true });
  const task = viewer.locator('.task').filter({ hasText: 'SIM-01 · DEMO-A' });
  await Promise.all(readers.map(page => condition(page, 'Normal').waitFor()));
  for (const page of readers) await page.locator('#evidence').getByText('No photo planned').waitFor();
  await viewer.getByText('No open drainage alerts.', { exact: true }).waitFor();
  const warning = await send(2);
  const warningTimes = await Promise.all(readers.map(page => visible(condition(page, 'Warning'), warning.start)));
  const overview = await viewer.request.get(origin + '/v1/operator/overview');
  assert.equal(overview.status(), 200);
  assert.deepEqual((await overview.json()).deployments, []);
  assert.equal(await task.count(), 0);
  for (const page of readers) await page.locator('#evidence').getByText('Photo upload pending').waitFor();
  assert.equal(warning.reason, 'NEW_ALERT');
  const imageRoute = '**/v1/operator/evidence/*';
  const downloads = readers.map(page => page.waitForResponse(imageRoute));
  await upload(warning);
  const oldPhotos = await checkImages(readers, warning);
  const oldUrls = (await Promise.all(downloads)).map(response => response.url());
  assert.equal(oldUrls[0], oldUrls[1]);
  t.diagnostic(`Warning decision ${warning.calculated}, receipt ${warning.received.toISOString()}, ` +
    `ACK ${warning.ack.toFixed(1)} ms, Officer/Maintenance ${warningTimes.map(ms => ms.toFixed(1)).join('/')} ms`);

  // Cross one complete refresh interval while Critical is still in transit.
  const critical = await send(3, 18_000);
  const times = await Promise.all([
    ...readers.map(page => visible(condition(page, 'Critical'), critical.start)),
    visible(task.getByText('Critical', { exact: true }), critical.start),
  ]);
  t.diagnostic(`Critical decision ${critical.calculated}, receipt ${critical.received.toISOString()}, ` +
    `pre-send ${critical.held.toFixed(1)} ms, ACK ${critical.ack.toFixed(1)} ms, ` +
    `Officer/Maintenance/Viewer ${times.map(ms => ms.toFixed(1)).join('/')} ms`);
  assert.equal(critical.reason, 'ESCALATION');
  await checkNotification(t, officer, origin, critical.record);
  assert.equal(await maintenance.locator('.notification-history').count(),0);
  const restricted = await maintenance.request.get(origin + '/v1/operator' + detail);
  assert.equal((await restricted.json()).notifications,undefined);
  await failUpload(critical);
  for (const [i, page] of readers.entries()) {
    const panel = page.locator('#evidence');
    await panel.getByText('Photo upload failed').waitFor();
    assert.equal(await panel.getByRole('button', { name: 'Retry image' }).count(), 0);
    await panel.getByText('Earlier evidence', { exact: true }).waitFor();
    assert.equal(await panel.locator('img').getAttribute('src'), oldPhotos[i]);
    assert.equal(Date.parse(await panel.locator('time').getAttribute('datetime')), Date.parse(warning.capturedAt));
    assert.equal(await page.locator('.state-strip time').getAttribute('datetime'), critical.record.ts);
  }
  assert.equal(await maintenance.locator('#officer-note').count(), 0);
  const note = officer.getByLabel('Officer note');
  await note.fill('Check the new image');
  await officer.route(imageRoute, route => route.fulfill({ status: 503 }), { times: 1 });
  await maintenance.route(imageRoute, () => {}, { times: 1 });
  const cancelled = maintenance.waitForEvent('requestfailed', request => request.url().includes('/v1/operator/evidence/'));
  await upload(critical);
  await upload(critical); // Replaying the same JPEG must preserve its association.
  const { rows } = await pool.query('SELECT node_id, dep, id, reason, captured_at, evidence_ref FROM event_evidence ORDER BY id');
  assert.deepEqual(rows.map(({ node_id, dep, id, reason, captured_at }) => [node_id, dep, id, reason, +captured_at]),
    [warning, critical].map(({ record, reason, capturedAt }) =>
      [record.node_id, record.dep, record.id, reason, Date.parse(capturedAt)]));
  assert.equal(oldUrls[0], origin + '/v1/operator/evidence/' + rows[0].evidence_ref);
  const newUrl = origin + '/v1/operator/evidence/' + rows[1].evidence_ref;
  await Promise.all(readers.map(async page => {
    const panel = page.locator('#evidence');
    await panel.getByText('Record ' + critical.record.id + ' · ESCALATION').waitFor();
    assert.equal(await panel.locator('img:visible').count(), 0);
    const retry = panel.getByRole('button', { name: 'Retry image' });
    await retry.waitFor();
    assert.equal(await panel.getByText('Photo upload failed').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const downloaded = page.waitForResponse(newUrl);
    await retry.click();
    assert.equal((await downloaded).status(), 200);
  }));
  assert.equal((await cancelled).url(), newUrl);
  await checkImages(readers, critical);
  assert.equal(await note.inputValue(), 'Check the new image');
  assert.equal((await viewer.request.get(newUrl)).status(), 403);
  assert.equal(await viewer.locator('#evidence').count(), 0);
});

test('SW-05 Officer shares a reviewed Critical with a separate Viewer in simulation', browserCheck, async t => {
  const { origin, signIn, send } = await setup(t,'fault',true);
  await send(2);
  const { record } = await send(3);
  const officer = await (await signIn('Officer')).newPage();
  const viewer = await (await signIn('Viewer')).newPage();
  for (const page of [officer,viewer]) page.setDefaultTimeout(8000);
  await officer.setViewportSize({ width:390,height:900 });
  await viewer.setViewportSize({ width:1440,height:900 });
  await officer.goto(origin + '/#detail/SIM-01/DEMO-A');
  await viewer.goto(origin);
  await viewer.getByText('No open drainage alerts.').waitFor();
  const button = name => officer.getByRole('button',{ name, exact:true });
  const review = button('Review simulated escalation');
  await officer.getByText(/Acknowledge this Critical alert/).waitFor();
  assert.equal(await review.count(),0);
  await button('Acknowledge alert').click();
  await review.click();
  const confirm = button('Escalate to Viewer');
  assert.ok(await confirm.isDisabled());
  await officer.getByLabel('Private escalation reason').fill('Private review for the exercise');
  await button('Cancel').click();
  assert.equal((await (await viewer.request.get(origin + '/v1/operator/overview')).json()).counts.registered,0);
  await review.click();
  await officer.getByText('Share record ' + record.id, { exact:false }).waitFor();
  assert.ok(await officer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await confirm.click();
  const saved = officer.getByText('officer escalated to Viewer in simulation',{exact:true});
  await saved.waitFor();
  await officer.reload();
  await saved.waitFor();
  assert.equal(await review.count(),0);
  const read = async () => (await officer.request.get(origin + '/v1/operator' + detail)).json();
  const data = await read();
  assert.equal(data.actions.length,2);
  assert.equal(data.deployment.held_alert,'CRITICAL');
  assert.equal(data.notifications.length,1);
  await viewer.reload();
  await viewer.locator('.task').filter({ hasText:'Canal inlet' }).click();
  await viewer.getByRole('heading',{ name:'Observation history' }).waitFor();
  await viewer.locator('tbody tr').first().waitFor();
  assert.equal(await viewer.locator('tbody tr').count(),1);
  assert.equal(await viewer.getByText(/Private review|officer escalated/).count(),0);
  assert.ok(await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await send(4);
  const held = await read();
  assert.equal(held.deployment.latest.state,'UNDETERMINED');
  assert.equal(held.deployment.held_alert,'CRITICAL');
  assert.deepEqual(held.notifications,data.notifications);
});

async function checkNotification(t, page, origin, record) {
  const history = page.locator('.notification-history');
  await history.locator('summary').filter({hasText:'Delivered to simulator'}).waitFor({timeout:20000});
  await history.locator('summary').click();
  await history.getByText(/Attempt 1 .*Confirmed/).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const data = await (await page.request.get(origin + '/v1/operator' + detail)).json();
  assert.equal(data.actions.length,0);
  assert.equal(data.notifications.length,1);
  const [notice] = data.notifications;
  assert.equal(notice.record_id,record.id);
  assert.equal(notice.status,'DELIVERED');
  assert.equal(notice.attempts.length,1);
  assert.ok(notice.latency_ms >= 0);
  t.diagnostic(`Simulated Critical delivery from receipt: ${notice.latency_ms} ms, record ${notice.record_id}`);
  await history.locator('summary').click();
}

async function checkImages(pages, { record, reason, capturedAt }) {
  return Promise.all(pages.map(async page => {
    const panel = page.locator('#evidence');
    await panel.getByText('Record ' + record.id + ' · ' + reason).waitFor();
    await panel.getByText('Event evidence', { exact: true }).waitFor();
    assert.equal(Date.parse(await panel.locator('time').getAttribute('datetime')), Date.parse(capturedAt));
    const strip = page.locator('.state-strip');
    assert.equal(await strip.locator('time').getAttribute('datetime'), record.ts);
    assert.equal(await strip.locator('div').nth(1).locator('.badge.' + record.alert).count(), 1);
    const image = panel.locator('img');
    await image.waitFor();
    assert.ok(await image.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    return image.getAttribute('src');
  }));
}

async function checkRecovery(page, sendFault) {
  page.setDefaultTimeout(7000);
  await page.clock.install();
  await page.reload();
  const note = page.getByLabel('Officer note');
  const retry = page.getByRole('button', { name: 'Retry monitoring data' });
  const route = '**/v1/operator' + detail;
  await note.fill('Review the image');
  await page.route(route, request => request.fulfill({ status: 503 }), { times: 1 });
  await page.clock.fastForward(15_001);
  await retry.waitFor();
  assert.equal(await page.locator('.state-strip').isVisible(), false);
  assert.equal(await note.isVisible(), false);
  await retry.click();
  await note.waitFor();
  assert.equal(await note.inputValue(), 'Review the image');

  // Leave one request unanswered. Repeated reconnects must not start a
  // second request while the first is waiting for its deadline.
  let reads = 0;
  await page.route(route, () => { reads++; });
  const pending = page.waitForRequest(route);
  const cancelled = page.waitForEvent('requestfailed', request => request.url().endsWith(detail));
  await page.clock.fastForward(15_001);
  await pending;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.clock.fastForward(10_001);
  await retry.waitFor();
  await cancelled;
  assert.equal(reads, 1);
  await page.unroute(route);
  await sendFault();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByText('A new reading arrived.', { exact: false }).waitFor();
  assert.equal(await note.inputValue(), 'Review the image');
  assert.ok(await page.getByRole('button', { name: 'Save note' }).isDisabled());
  await page.locator('.state-strip').getByText('Undetermined').waitFor();
  await page.locator('.state-strip').getByText('Critical').waitFor();

  // Simulate backgrounding the phone. The first foreground read rechecks access.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.route(route, request => request.fulfill({ status: 401 }), { times: 1 });
  await page.clock.fastForward(60_000);
  assert.equal(await page.locator('.state-strip').isVisible(), false);
  assert.equal(await note.inputValue(), 'Review the image');
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
  assert.equal(await page.locator('#officer-note').count(), 0);
}
