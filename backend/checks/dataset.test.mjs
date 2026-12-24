import test from 'node:test';
import assert from 'node:assert/strict';
import { request, chromium } from 'playwright-core';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { address } from '../dataset/network.mjs';
import { summarize } from '../dataset/summary.mjs';
import { initialize, python } from '../dataset/store.mjs';
import { startPostgres } from '../workstation-postgres.mjs';
import { startDataset, buildDataset } from '../dataset/launch.mjs';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const checkBrowser = process.env.ATLAG_BROWSER_CHECK === '1';
const lan = process.env.ATLAG_DATASET_LAN_TEST === '1';
const secret = () => randomBytes(24).toString('hex');
const details = {
  site: 'AT01',
  session: 'S1',
  deployment: 'P1',
  captured_at: '2026-01-01T01:00:00+08:00',
  camera: 'handheld',
  lighting: 'Morning',
  weather: 'Dry',
  water_context: 'Low',
  roi_version: 'V1',
  authorized: true,
  authorization_ref: 'DEMO-01',
  box: [2, 2, 28, 28],
};
const path = 'study/photos';

test('shared workspace requires a specific active private interface', () => {
  const interfaces = {
    local: [
      { family: 'IPv4', address: '192.168.1.11' },
      { family: 'IPv4', address: '123.1.1.1' },
    ],
  };
  assert.equal(address([], interfaces), '127.0.0.1');
  assert.equal(address(['--lan'], interfaces), '192.168.1.11');
  assert.throws(() => address(['--lan', '0.0.0.0'], interfaces));
  assert.throws(() => address(['--lan', '123.1.1.1'], interfaces));
});

test('SW-10 report counts coverage, order-independent agreement and compared duplicates', () => {
  const row = (session, choices, final, extra = {}) => ({
    site: 'AT01', deployment: 'P1', session, camera: 'handheld', lighting: 'Morning', weather: 'Dry',
    water_context: 'Low', choices, final, flags: [], ...extra,
  });
  const report = summarize([
    row('S1', ['CLEAR', 'CLEAR'], 'CLEAR'),
    row('S1', ['PARTIAL', 'CLEAR', 'PARTIAL'], 'PARTIAL', { flags: ['Dark'], similar: 'x', comparison: 'RELATED' }),
    row('S2', ['CLEAR', 'PARTIAL', 'PARTIAL'], 'PARTIAL', { similar: 'y' }),
    row('S2', ['SEVERE', 'SEVERE'], 'SEVERE', { lighting: 'Night' }),
    row('S3', ['SEVERE'], null),
    row('S3', [], null),
  ], 'study');
  assert.deepEqual(report.pending, { unreviewed: 1, one_review: 1, disagreement: 0 });
  assert.deepEqual(report.classes, { CLEAR: 1, PARTIAL: 2, SEVERE: 1, UNASSESSABLE: 0 });
  assert.deepEqual(report.remaining_to_target, { CLEAR: 599, PARTIAL: 598, SEVERE: 599 });
  assert.equal(report.sessions_per_class.PARTIAL, 2);
  assert.deepEqual(report.by_context.lighting[1], { value: 'Night', CLEAR: 0, PARTIAL: 0, SEVERE: 1, UNASSESSABLE: 0 });
  assert.equal(report.agreement.fraction, 0.5);
  assert.equal(report.agreement.votes.CLEAR.PARTIAL, 2);
  // Pooled shares are 4/8, 2/8 and 2/8, so chance agreement is 0.375.
  assert.ok(Math.abs(report.agreement.kappa - 0.2) < 1e-12);
  assert.deepEqual(report.duplicates, { suggested: 2, related: 1, distinct: 0, unreviewed: 1 });
  assert.deepEqual(report.quality, { flagged: 1, flagged_with_class: 1, unassessable: 0 });
  const empty = summarize([], 'practice');
  assert.equal(empty.agreement.fraction, null);
  assert.equal(empty.agreement.kappa, null);
  assert.equal(empty.remaining_to_target, null);
});

test('SW-10 an existing workspace gains comparisons and releases without losing reviews', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-upgrade-test-'));
  let db;
  t.after(async () => {
    await db?.pool.end();
    await db?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
  db = await startPostgres(dir, { persistent: true });
  await db.pool.query('CREATE TABLE dataset_versions(version int PRIMARY KEY)');
  await db.pool.query(await readFile(new URL('../dataset/001_workspace.sql', import.meta.url), 'utf8'));
  await db.pool.query(`INSERT INTO dataset_versions VALUES (1);
    INSERT INTO operator_accounts(username,role,salt,scrypt_v1) VALUES
      ('a','Reviewer',decode(repeat('00',16),'hex'),decode(repeat('00',64),'hex'));
    INSERT INTO crops VALUES ('practice','V1','AT01','P1','{0,0,8,8}','{8,8}');
    INSERT INTO photos(collection,roi_version,metadata,sha256,signature,flags,original,preview,added_by)
      VALUES ('practice','V1','{}',repeat('a',64),B'0'::bit(64),'{}','x','x','a');
    INSERT INTO reviews SELECT id,1,'a','CLEAR' FROM photos`);
  await initialize(db.pool);
  await initialize(db.pool);
  assert.deepEqual(
    (await db.pool.query('SELECT version FROM dataset_versions ORDER BY version')).rows.map((r) => r.version),
    [1, 2],
  );
  assert.equal((await db.pool.query('SELECT label FROM reviews')).rows[0].label, 'CLEAR');
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM comparisons')).rows[0].n, 0);
});

test('private dataset, independent reviews, concurrency, training handoff and restart', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlag-review-test-'));
  const web = join(dir, 'web');
  const args = lan ? ['--lan'] : [];
  const clients = [];
  let service;
  const passwords = { administrator: secret(), a: secret(), b: secret(), c: secret() };
  process.env.ATLAG_DATASET_PASSWORD = passwords.administrator;
  t.after(async () => {
    delete process.env.ATLAG_DATASET_PASSWORD;
    for (const c of clients) await c.dispose();
    await service?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
  if (checkBrowser) await buildDataset(web);
  service = await startDataset(dir, web, args);
  if (lan) assert.match(service.url, /^https:/);
  async function login(username) {
    const c = await request.newContext({
      baseURL: service.url + 'v1/operator/',
      ignoreHTTPSErrors: lan,
      extraHTTPHeaders: { Origin: new URL(service.url).origin, 'X-Reviewer': username || 'guest' },
    });
    clients.push(c);
    if (username)
      assert.equal(
        (await c.post('session', { data: { username, password: passwords[username] } })).status(),
        200,
      );
    return c;
  }
  async function json(reply, status = 200) {
    const res = await reply;
    if (res.status() !== status) assert.fail(res.status() + ' ' + (await res.text()));
    return status === 200 || status === 201 ? res.json() : null;
  }
  const admin = await login('administrator');
  for (const username of ['a', 'b', 'c']) {
    const r = await admin.post('reviewers', { data: { username, password: passwords[username] } });
    assert.equal(r.status(), 201);
  }
  const [a, b, c, guest] = await Promise.all(['a', 'b', 'c', null].map(login));
  assert.equal((await guest.get(path)).status(), 401);
  assert.equal((await a.post('export', { data: { confirmed: true } })).status(), 403);
  assert.equal((await a.get('reviewers')).status(), 403);
  assert.equal((await a.post(path)).status(), 403);
  assert.equal((await admin.post('export', { data: { confirmed: true } })).status(), 409);
  await exec(python, [
    '-c',
    String.raw`
from PIL import Image
import sys, pathlib
for i in range(14):
    Image.new('RGB',(32,32),(i*15,30,60)).save(pathlib.Path(sys.argv[1])/str(i),'PNG')
`,
    dir,
  ]);
  const upload = (bytes, meta = details, where = path) =>
    admin.post(where, {
      data: bytes,
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Capture': encodeURIComponent(JSON.stringify(meta)),
      },
    });
  const first = await readFile(join(dir, '0'));
  assert.equal((await upload(first, { ...details, authorized: false })).status(), 400);
  assert.equal((await upload(Buffer.from('broken'))).status(), 400);
  assert.equal((await upload(first, { ...details, box: [1, 1, 200, 200] })).status(), 400);
  const submit = (client, id, label, task = 'label') =>
    client.post(path + '/' + id + '/reviews', { data: { label, task } });
  for (let i = 0; i < 10; i++) {
    const data = await readFile(join(dir, String(i)));
    const { id } = await json(
      upload(data, { ...details, session: 'S' + Math.min(3, 1 + Math.floor(i / 3)) }),
      201,
    );
    const label = ['CLEAR', 'PARTIAL', 'SEVERE'][i % 3];
    if (i === 0) {
      assert.equal((await upload(data)).status(), 409);
      assert.equal((await guest.get(path + '/' + id)).status(), 401);
      assert.equal((await a.get(path + '/' + id)).status(), 200);
      assert.equal((await a.delete(path + '/' + id)).status(), 403);
      assert.equal((await submit(admin, id, label)).status(), 403);
      assert.equal((await submit(a, id, 'INVALID')).status(), 400);
      await json(submit(a, id, 'PARTIAL'), 204);
      const blind = (await json(b.get(path)))[0];
      assert.equal(blind.choices, undefined);
      assert.equal(blind.actors, undefined);
      assert.equal(blind.task, 'label');
      assert.equal((await submit(a, id, label)).status(), 409);
      await json(submit(b, id, label), 204);
      assert.equal((await submit(b, id, label, 'resolve')).status(), 409);
      assert.equal((await submit(c, id, label)).status(), 409);
      assert.equal((await json(c.get(path)))[0].task, 'resolve');
      await json(submit(c, id, label, 'resolve'), 204);
    } else if (i === 9) {
      const results = await Promise.all([a, b, c].map((client) => submit(client, id, 'UNASSESSABLE')));
      assert.deepEqual(results.map((r) => r.status()).sort(), [204, 204, 409]);
    } else {
      await json(submit(a, id, label), 204);
      await json(submit(b, id, label), 204);
    }
  }
  await json(upload(await readFile(join(dir, '10')), details, 'practice/photos'), 201);
  const pending = await json(upload(await readFile(join(dir, '11'))), 201);
  const photos = await json(admin.get(path));
  assert.equal(photos.length, 11);
  assert.ok(photos[1].similar && photos[1].flags.includes('Low contrast'));
  assert.equal((await json(admin.get('practice/photos'))).length, 1);
  const pair = path + '/' + photos[1].id + '/comparison';
  assert.equal((await a.post(pair, { data: { other: photos[0].id, decision: 'RELATED' } })).status(), 403);
  assert.equal((await a.get('study/report')).status(), 403);
  assert.equal((await admin.post(pair, { data: { other: photos[0].id, decision: 'SAME' } })).status(), 400);
  assert.equal((await admin.post(pair, { data: { other: photos[2].id, decision: 'RELATED' } })).status(), 409);
  await json(admin.post(pair, { data: { other: photos[0].id, decision: 'DISTINCT' } }), 204);
  // Photo 4 is the first of session S2. Its closest earlier photo belongs to S1.
  const linked = photos[3];
  assert.equal(linked.session, 'S2');
  assert.equal(photos.find((p) => p.id === linked.similar).session, 'S1');
  await json(
    admin.post(path + '/' + linked.id + '/comparison', { data: { other: linked.similar, decision: 'RELATED' } }),
    204,
  );
  const library = await json(admin.get('study/report'));
  assert.equal(library.originals, 11);
  assert.equal(library.complete, 10);
  assert.equal(library.duplicates.related, 1);
  assert.equal(library.duplicates.distinct, 1);
  assert.equal((await json(admin.get('practice/report'))).originals, 1);
  const snapshotOf = photos => createHash('sha256')
    .update(
      photos
        .filter((r) => r.final)
        .map((r) => r.id)
        .join(','),
    )
    .digest('hex');
  const snapshot = snapshotOf(photos);
  assert.equal((await admin.post('export', { data: { confirmed: true, snapshot: 'stale' } })).status(), 409);
  const result = await json(admin.post('export', { data: { confirmed: true, snapshot } }));
  assert.equal(result.count, 10);
  let output = join(dir, 'exports', result.name);
  const release = JSON.parse(await readFile(join(output, 'release.json')));
  assert.equal(release.dataset_version, result.version);
  assert.deepEqual(release.crops.V1, { site: 'AT01', deployment: 'P1', dimensions: [32, 32], box: details.box });
  assert.equal(release.library_report.complete, 10);
  const practiceHash = createHash('sha256').update(await readFile(join(dir, '10'))).digest('hex');
  assert.equal((await readdir(join(output, 'images'))).length, 10);
  await assert.rejects(readFile(join(output, 'images', practiceHash)), { code: 'ENOENT' });
  assert.ok(!(await readFile(join(output, 'originals.csv'), 'utf8')).includes(practiceHash));
  const prepare = (name) =>
    exec(
      python,
      [join(root, 'edge/ml/prepare_manifest.py'), 'originals.csv', name, '--dataset', 'release.json'],
      { cwd: output },
    );
  // The related pair joins sessions S1 and S2, leaving too few independent groups.
  await assert.rejects(prepare('split.json'), /three independent groups/);
  await json(
    admin.post(path + '/' + linked.id + '/comparison', { data: { other: linked.similar, decision: 'DISTINCT' } }),
    204,
  );
  const second = await json(admin.post('export', { data: { confirmed: true, snapshot } }));
  assert.ok(second.version > result.version);
  output = join(dir, 'exports', second.name);
  await prepare('split.json');
  await prepare('again.json');
  assert.ok((await readFile(join(output, 'split.json'))).equals(await readFile(join(output, 'again.json'))));
  const report = JSON.parse(await readFile(join(output, 'split.json')));
  assert.equal(report.dataset.version, second.version);
  assert.equal(report.near_duplicates.distinct, 2);
  assert.equal(report.agreement.matching, 9);
  assert.equal(report.frames.find((f) => f.adjudicator).adjudicator, 'c');
  assert.equal(report.frames.filter((f) => f.final_label === 'UNASSESSABLE').length, 1);
  assert.deepEqual(JSON.parse(await readFile(join(output, 'rois.json'))), { V1: details.box });
  if (process.env.ATLAG_CHECK_TRAINING_INPUTS === '1') {
    await exec(
      python,
      [
        '-c',
        `import sys, json, pathlib
sys.path.insert(0,sys.argv[1])
from frames import split_manifest, inputs
data = split_manifest(pathlib.Path("split.json"))
for part in ("train","validation"):
    rows, images = inputs(data,pathlib.Path("images"),json.loads(pathlib.Path("rois.json").read_text()),96,part)
    assert images.shape == (len(rows),96,96,3)
`,
        join(root, 'edge/ml'),
      ],
      { cwd: output },
    );
  }
  for (const f of report.frames)
    assert.equal(
      createHash('sha256')
        .update(await readFile(join(output, 'images', f.sha256)))
        .digest('hex'),
      f.sha256,
    );
  await json(admin.delete(path + '/' + pending.id), 204);
  assert.equal((await a.get(path + '/' + pending.id)).status(), 404);
  await json(admin.post('reviewers/c', { data: { enabled: false } }), 204);
  assert.equal((await c.get(path)).status(), 401);
  await service.close();
  service = null;
  delete process.env.ATLAG_DATASET_PASSWORD;
  service = await startDataset(dir, web, args);
  const restored = await login('administrator');
  assert.equal((await json(restored.get(path))).length, 10);
  if (checkBrowser) await browserTest(service.url, passwords, dir);
  await t.test('SW-07 deleted training previews and later exports exclude the original, previous copies remain separate', async () => {
    const id = photos[0].id;
    const hash = createHash('sha256').update(first).digest('hex');
    const preview = path + '/' + id;
    const response = await restored.get(preview);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['cache-control'], 'no-store');
    await json(restored.delete(preview), 204);
    assert.equal((await restored.get(preview)).status(), 404);
    assert.equal((await restored.post('export', { data: { confirmed: true, snapshot } })).status(), 409);
    const remaining = await json(restored.get(path));
    const next = await json(restored.post('export', { data: { confirmed: true, snapshot: snapshotOf(remaining) } }));
    assert.equal(next.count, 9);
    const updated = join(dir, 'exports', next.name);
    assert.ok(!(await readFile(join(updated, 'originals.csv'), 'utf8')).includes(id));
    await assert.rejects(readFile(join(updated, 'images', hash)), { code: 'ENOENT' });
    assert.ok((await readFile(join(output, 'images', hash))).equals(first));
  });
});

async function browserTest(url, passwords, dir) {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ ignoreHTTPSErrors: lan, viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const button = (name) => page.getByRole('button', { name, exact: true });
    async function signIn(user) {
      await page.getByLabel('Username').fill(user);
      await page.getByLabel('Password', { exact: true }).fill(passwords[user]);
      await button('Sign in').click();
      await page.getByLabel('Collection').waitFor();
    }
    async function inspect(name) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
      if (process.env.ATLAG_DATASET_SHOTS)
        await page.screenshot({ path: join(process.env.ATLAG_DATASET_SHOTS, name + '.png'), fullPage: true });
    }
    await page.goto(url);
    await signIn('administrator');
    await button('Import photos').click();
    await page.locator('input[type=file]').setInputFiles([12, 13].map((i) => join(dir, String(i))));
    for (const [key, value] of Object.entries(details)) {
      if (
        ['site', 'deployment', 'session', 'roi_version', 'lighting', 'weather', 'water_context'].includes(key)
      )
        await page.locator('input[name="' + key + '"]').fill(key === 'roi_version' ? 'V2' : value);
    }
    await page.getByLabel('Captured in PHT').first().fill('2026-01-01T01:00:00');
    await button('Copy first time to blank fields').click();
    await inspect('import');
    await button('Import 2 photos').click();
    await page.getByText('2 imported.').waitFor();
    await page.getByLabel('Collection').selectOption('study');
    await page.getByText('10 photos · 10 complete').waitFor();
    await inspect('library');
    await button('Report').click();
    await page.getByRole('heading', { name: 'Reviewer agreement' }).waitFor();
    await page.getByText('9 of 10 first pairs match').waitFor();
    await inspect('report');
    await page.setViewportSize({ width: 390, height: 840 });
    await inspect('report-phone');
    await page.setViewportSize({ width: 1440, height: 900 });
    await button('Library').click();
    await page.getByLabel('Review status').selectOption('Check quality');
    await page.locator('.library button', { hasText: 'Possible duplicate' }).first().click();
    await button('Compare possible duplicate').click();
    await button('Keep together').click();
    await page.getByText('Comparison saved.').waitFor();
    await inspect('comparison');
    await button('Export').click();
    await page.getByRole('checkbox').check();
    await button('Create private export').click();
    await page.getByText(/10 originals saved · Dataset version \d+/).waitFor();
    await button('Reviewers').click();
    await page.getByLabel('Reviewer ID').fill('reviewer-01');
    await page.getByLabel('Temporary password').fill(secret());
    await button('Create reviewer').click();
    await page.getByText('Reviewer created.').waitFor();
    await page.setViewportSize({ width: 390, height: 840 });
    await inspect('team');
    await button('Sign out').click();
    await page.setViewportSize({ width: 390, height: 840 });
    await signIn('a');
    await button('Start review').click();
    await page.getByRole('button', { name: /Below about/ }).click();
    await inspect('review');
    await button('Save label and continue').click();
    await page.getByText('Review saved.').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
