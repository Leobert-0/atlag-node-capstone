import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { Pool } from 'pg';
import { chromium } from 'playwright-core';
import { createApp } from '../app.mjs';
import { initializeSimulation, loopbackCertificate } from '../live-workstation.mjs';
import { migrate } from '../migrate.mjs';
import { deliver } from '../simulation-feed.mjs';
import { listenLoopback, startPostgres } from '../workstation-postgres.mjs';
import atlag from '../../contracts/fixtures/atlag.json' with { type: 'json' };
import records from '../../contracts/fixtures/observations.json' with { type: 'json' };
import { sample } from '../../dashboard/src/monitorAdapter.js';

const dashboard = fileURLToPath(new URL('../../dashboard/', import.meta.url));
const node = 'SIM-01';
const detail = '/deployments/' + node + '/DEMO-A';

// Only the device's sample clock is accelerated. Use real HTTPS, database
// receipts, browser timers and one host monotonic clock for elapsed times.
test('NFR-04 workstation replay from firmware decision to signed-in dashboard', {
  skip: process.env.ATLAG_BROWSER_CHECK !== '1' && 'Set ATLAG_BROWSER_CHECK=1 for Edge',
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-display-'));
  const web = join(dir, 'dashboard');
  let db, reader, ingest, server, browser;
  t.after(async () => {
    await browser?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await reader?.end();
    await ingest?.end();
    await db?.pool.end();
    await db?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  });
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', web], {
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
  const app = createApp(ingest, { operatorPool: reader });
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
  async function send(i) {
    const input = records[i];
    const decision = sample(core, previous, { ...input, connected: true }, previous?.next_min ?? 0);
    const start = performance.now();
    const calculated = new Date().toISOString();
    previous = decision;
    assert.equal(decision.sent, 1);
    const [lat, lon] = atlag.sites[node];
    const record = { ...input, lat, lon, ts: new Date(Date.parse(input.ts) + offset).toISOString().replace('.000Z', 'Z') };
    for (const field of ['state', 'alert', 'rate_cm15', 'next_min', 'degraded']) {
      assert.equal(decision[field], input[field]);
      record[field] = decision[field];
    }
    await deliver({ port, ca: tls.cert, key }, { record });
    const ack = performance.now() - start;
    const { rows: [stored] } = await db.pool.query(
      'SELECT payload,received_at FROM observations WHERE (node_id,dep,id)=($1,$2,$3)', [node, record.dep, record.id]);
    assert.deepEqual(stored.payload, record);
    return { record, start, calculated, received: stored.received_at, ack };
  }
  await send(0);
  await send(1);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.route('https://tile.openstreetmap.org/**', route => route.abort());
  const login = await context.request.post(origin + '/v1/operator/session', {
    headers: { Origin: origin }, data: { username: 'officer', password: officer },
  });
  assert.equal(login.status(), 200);
  const desktop = await context.newPage();
  const phone = await context.newPage();
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await phone.setViewportSize({ width: 390, height: 900 });
  await Promise.all([desktop.goto(origin), phone.goto(origin + '/#detail/SIM-01/DEMO-A')]);
  const task = desktop.locator('.task').filter({ hasText: 'SIM-01 · DEMO-A' });
  const strip = phone.locator('.state-strip');
  await desktop.getByText('No open drainage alerts.', { exact: true }).waitFor();
  await strip.getByText('Normal', { exact: true }).waitFor();
  // Check the badge in the viewport, without scrolling, reloading or advancing timers.
  async function visible(badge, start) {
    await badge.waitFor({ timeout: 60_000 });
    assert.ok(await badge.evaluate(element => {
      const box = element.getBoundingClientRect();
      return !document.hidden && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
    }));
    return performance.now() - start;
  }
  for (const [i, label] of [[2, 'Warning'], [3, 'Critical']]) {
    const { record, start, calculated, received, ack } = await send(i);
    const [overviewMs, detailMs] = await Promise.all([
      visible(task.getByText(label, { exact: true }), start),
      visible(strip.locator('div').first().getByText(label, { exact: true }), start),
    ]);
    t.diagnostic(`${label} decision ${calculated}, receipt ${received.toISOString()}, ACK ${ack.toFixed(1)} ms, ` +
      `desktop task ${overviewMs.toFixed(1)} ms, phone detail ${detailMs.toFixed(1)} ms`);
    assert.ok(Math.max(overviewMs, detailMs) <= 60_000);
    assert.equal(await strip.locator('time').getAttribute('datetime'), record.ts);
    assert.equal(await strip.getByText(label, { exact: true }).count(), 2);
    await phone.getByText(record.level_cm + ' cm · ' + record.level_pct + '%', { exact: true }).waitFor();
  }
  await desktop.close();
  await t.test('a failed refresh hides old readings and preserves the officer draft across recovery', async () => {
    await checkRecovery(phone, () => send(4));
  });
});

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
