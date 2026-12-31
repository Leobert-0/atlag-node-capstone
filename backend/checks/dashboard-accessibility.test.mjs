import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { chromium } from 'playwright-core';
import { listenLoopback } from '../workstation-postgres.mjs';

async function serve(t, signedIn) {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-accessibility-'));
  const server = createServer(express().use(express.static(dir)));
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--bypass-lock', '--outDir', dir], {
    cwd: fileURLToPath(new URL('../../dashboard/', import.meta.url)), windowsHide: true,
    env: { ...process.env, VITE_OPERATOR_SESSION: signedIn ? '1' : '0', VITE_DEMO_OPERATIONS: '', VITE_DEMO_HISTORY: '' },
  });
  return 'http://127.0.0.1:' + await listenLoopback(server);
}

// Rendered solid surfaces only. Fail on unsupported paint instead of assuming white.
function inspectPage() {
  const pairs = new Map();
  const overflow = [];
  function rgb(color) {
    if (!color.startsWith('rgb(')) throw new Error('Expected opaque text surface, got ' + color);
    return '#' + color.match(/\d+/g).map(v => Number(v).toString(16).padStart(2, '0')).join('');
  }
  function record(el, color) {
    let background;
    for (let parent = el; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.opacity !== '1' || (!background && style.backgroundImage !== 'none'))
        throw new Error('Review non-solid paint on ' + parent.className);
      if (!background && style.backgroundColor !== 'rgba(0, 0, 0, 0)') background = style.backgroundColor;
    }
    pairs.set(rgb(color) + '/' + rgb(background), el.tagName + '.' + el.classList.value);
  }
  if (document.documentElement.scrollWidth > innerWidth) overflow.push('page');
  for (const el of document.querySelectorAll('body *')) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('script, option, .leaflet-tile-pane')) continue;
    const style = getComputedStyle(el);
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 2 && !el.closest('thead,.leaflet-map,svg'))
      overflow.push(el.tagName + '.' + el.classList.value);
    if (el.matches('input, select') || [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.data.trim()))
      record(el, el.matches('svg text') ? style.fill : style.color);
    if (el.matches('input:placeholder-shown') && el.placeholder) record(el, getComputedStyle(el, '::placeholder').color);
    if (el.matches('td[data-label]') && getComputedStyle(el, '::before').content !== 'none')
      record(el, getComputedStyle(el, '::before').color);
  }
  return { pairs: [...pairs], overflow };
}

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(value => {
    const c = parseInt(value, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function check(page, ratios) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const { pairs, overflow } = await page.evaluate(inspectPage);
  const view = page.url() + ' at ' + page.viewportSize().width;
  assert.deepEqual(overflow, [], view);
  assert.ok(pairs.length, view);
  for (const [pair, sample] of pairs) {
    const [a, b] = pair.split('/').map(luminance);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(ratio >= 4.5, view + ' ' + sample + ' ' + pair + ' ' + ratio);
    ratios.set(pair, ratio.toFixed(2));
  }
}

async function tabTo(page, selector) {
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press('Tab');
    if (await page.locator(selector + ':focus-visible').count()) {
      assert.ok(await page.locator(selector + ':focus').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2));
      return;
    }
  }
  assert.fail('Keyboard could not reach ' + selector);
}

// Figures 2.20–2.23 specify reading order and relative placement, not pixel coordinates.
async function bounds(page, selector) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box && box.width && box.height, selector + ' should be visible');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

async function checkOverviewLayout(page, desktop) {
  assert.deepEqual(await page.locator('.tile-title').allTextContents(),
    ['Nodes online', 'Active alerts', 'Stale / offline', 'Last update']);
  const tiles = await bounds(page, '.tiles');
  const map = await bounds(page, '.overview-grid .map-panel');
  const tasks = await bounds(page, '.tasks');
  assert.ok(tiles.bottom <= Math.min(map.y, tasks.y));
  assert.ok(desktop ? map.right <= tasks.x && map.width > tasks.width : tasks.bottom <= map.y,
    'The map belongs left of tasks on desktop and below them on phones');
  assert.ok((await bounds(page, '.legend')).y >= (await bounds(page, '.map-frame')).bottom);
}

async function checkDetailLayout(page, desktop) {
  const status = await bounds(page, '.state-strip');
  const readings = await bounds(page, '.detail-grid > .panel');
  const image = await bounds(page, '#evidence');
  const history = await bounds(page, '#events');
  assert.ok(status.bottom <= readings.y);
  assert.ok(desktop ? readings.right <= image.x : readings.bottom <= image.y);
  assert.ok(Math.max(image.bottom, readings.bottom) <= history.y);
  await page.locator('.state-strip').getByRole('button', { name: 'Review acknowledgement' }).waitFor();
}

test('NFR-11 dashboard keyboard, reflow and text contrast with synthetic inputs', {
  skip: process.env.ATLAG_BROWSER_CHECK !== '1' && 'Set ATLAG_BROWSER_CHECK=1 for Edge',
}, async t => {
  const preview = await serve(t, false);
  const login = await serve(t, true);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  const ratios = new Map();
  const inspect = () => check(page, ratios);
  const snapshot = value => page.getByLabel('Demo snapshot').selectOption(value);
  const press = key => page.keyboard.press(key);
  const heading = name => page.getByRole('heading', { name, exact: true }).waitFor();

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(preview);
    await page.getByText(/Map unavailable/).waitFor();
    await checkOverviewLayout(page, width === 1440);
    const first = page.locator('.task').first();
    assert.match(await first.innerText(), /Critical.*Canal inlet/s);
    const box = await first.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 900);
    await tabTo(page, '.skip');
    await press('Enter');
    await page.locator('main:focus').waitFor();
    await tabTo(page, '.task:first-child');
    await first.hover();
    await inspect();
    await tabTo(page, '.map-skip');
    await press('Enter');
    await page.locator('#site-list:focus').waitFor();
    await press('Tab');
    await page.locator('tbody a:focus').waitFor();
    await press('Enter');
    await heading('Canal inlet');
    await page.getByText('No image for this event').waitFor();
    await checkDetailLayout(page, width === 1440);
    await tabTo(page, '.chart-data summary');
    await press('Space');
    await page.getByText(/10:20:00 PHT · 80%/).waitFor();
    assert.match(await page.locator('p.chart-data').innerText(), /Warning 50% · Critical 80%.*30% is a reference only/s);
    await inspect();
    await snapshot('Sensor outage');
    await page.getByText(/Invalid probe reading/).first().waitFor();
    assert.match(await page.locator('.state-strip').innerText(), /Undetermined.*Critical/s);
    await page.locator('.chart-data summary').press('Enter');
    await page.locator('.chart-data').getByText(/10:25:00 PHT · Unavailable/).waitFor();
    await inspect();
    await snapshot('Recovery hold');
    await inspect();
    await snapshot('High water');

    // Double the inherited text size without shrinking the CSS viewport.
    await page.addStyleTag({ content: ':root { font-size: 187.5% }' });
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '30px');
    await inspect();
    const [start, end] = await page.locator('.chart > text').evaluateAll(labels =>
      labels.map(label => label.getBoundingClientRect().toJSON()));
    assert.ok(start.height >= 24 && start.right + 4 < end.left, 'Zoomed chart times should be legible and separate');
    for (const [name, id] of [['View history for Canal inlet', 'events'], ['View evidence for West crossing', 'evidence']]) {
      await page.getByRole('link', { name: 'Maintenance', exact: true }).press('Enter');
      await heading('Maintenance list');
      const lines = await page.locator('h1').evaluate(el => {
        const word = document.createRange();
        word.setStart(el.firstChild, 0);
        word.setEnd(el.firstChild, 'Maintenance'.length);
        return word.getClientRects().length;
      });
      assert.equal(lines, 1, 'Keep Maintenance together at double text size, width ' + width);
      assert.deepEqual(await page.locator('tbody tr:first-child td').evaluateAll(cells =>
        cells.map(cell => cell.dataset.label)), ['Priority', 'Node / site', 'Open alert / health',
        'Since / duration', 'Level', 'Blockage', 'Evidence']);
      assert.ok((await bounds(page, '.dispatch')).y >= (await bounds(page, 'table')).bottom);
      await page.locator('nav [aria-current="page"][href="#maintenance"]').waitFor();
      await inspect();
      await page.getByRole('link', { name }).press('Enter');
      await page.locator('#' + id + '-title:focus').waitFor();
      await inspect();
    }
    await page.locator('.back').press('Enter');
    await heading('Maintenance list');
    const review = page.getByRole('link', { name: 'Review alert for Canal inlet · SIM-01 · DEMO-A' });
    assert.equal(await page.getByRole('link', { name: /^Review alert for/ }).count(), 2);
    await review.press('Enter');
    await page.locator('#officer-note:focus').waitFor();
    const field = await bounds(page, '#officer-note');
    assert.ok(field.y >= 0 && field.bottom <= page.viewportSize().height);
    assert.match(await page.locator('#review-context').innerText(), /Canal inlet.*SIM-01.*DEMO-A.*Critical/s);
    await inspect();
    await page.keyboard.type('Inspect inlet');
    await press('Tab');
    await press('Enter');
    await page.getByText('Demo officer acknowledged').waitFor();
    await page.getByText('Inspect inlet', { exact: true }).waitFor();
    assert.match(await page.locator('.state-strip').innerText(), /Held alert.*Critical/s);
    await page.locator('.back').press('Enter');
    await review.press('Enter');
    await page.locator('#events-title:focus').waitFor();
    assert.equal(await page.locator('#officer-note').count(), 0);
    await page.locator('.back').press('Enter');
    await heading('Maintenance list');
    await page.locator('nav [href="#overview"]').press('Enter');
    await page.getByText(/Map unavailable/).waitFor();
    await inspect();
    await snapshot('Backlog upload');
    await page.getByText('Last valid · stale reading').waitFor();
    await inspect();
    await snapshot('Missed contact');
    await page.locator('tbody').getByText('Stale', { exact: true }).waitFor();
    await inspect();
    await page.locator('nav [href="#history"]').press('Enter');
    await heading('Observation history');
    await inspect();
    await snapshot('Empty registry');
    await page.getByText('No observations match these filters.').waitFor();
    await inspect();
    await page.locator('nav [href="#overview"]').press('Enter');
    await page.getByText('No open drainage alerts.').waitFor();
    assert.equal(await page.getByText('No active deployment.').count(), 2);
    await inspect();
  }

  // Keep the pending and failed states deterministic without a real account.
  const pending = Promise.withResolvers();
  await page.route('**/v1/operator/session', route => route.request().method() === 'GET'
    ? route.fulfill({ status: 401 }) : pending.resolve(route));
  await page.goto(login);
  await heading('Drainage Condition Dashboard');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const card = await bounds(page, '.sign-card');
    assert.ok(Math.abs(card.x * 2 + card.width - width) <= 1);
    assert.ok(Math.abs(card.y * 2 + card.height - 900) <= 1);
    const username = await bounds(page, 'input[name=username]');
    const password = await bounds(page, 'input[name=password]');
    assert.ok(username.bottom <= password.y && password.bottom <= (await bounds(page, '.primary')).y);
  }
  await page.addStyleTag({ content: ':root { font-size: 187.5% }' });
  await page.getByLabel('Username').fill('demo.officer');
  await page.getByLabel('Password').fill('fixture-only');
  await page.locator('.primary').hover();
  await inspect();
  await press('Enter');
  await page.getByText('Signing in…').waitFor();
  await inspect();
  await (await pending.promise).fulfill({ status: 401 });
  await page.getByRole('alert').filter({ hasText: 'Check your username' }).waitFor();
  await inspect();
  await page.route('**/v1/operator/session', route => route.fulfill({ json: {
    username: 'demo.officer', role: 'Officer', expires_at: new Date(Date.now() + 60000).toISOString(),
  }}));
  const loading = Promise.withResolvers();
  await page.route('**/v1/operator/overview', route => loading.resolve(route));
  await press('Enter');
  await page.getByRole('status').filter({ hasText: 'Loading monitoring' }).waitFor();
  await inspect();
  await (await loading.promise).fulfill({ status: 503 });
  await page.getByRole('alert').filter({ hasText: 'Could not load monitoring' }).waitFor();
  await tabTo(page, '.monitor-error button');
  await inspect();
  assert.deepEqual(errors, []);
  t.diagnostic('Edge ' + browser.version() + ' text/background ratios ' + JSON.stringify(Object.fromEntries([...ratios].sort())));
});
