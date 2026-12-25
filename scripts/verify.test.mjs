import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { globSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { failureText, skippedTests, steps, summarize, verify } from './verify.mjs';

const step = (name, extra = {}) => ({ name, run: { command: name, args: [] }, ...extra });
const runner = codes => async ({ command }) => ({ code: codes[command] ?? 0, output: '' });

test('one failing check fails the run and later checks still report', async () => {
  const report = await verify([step('a'), step('b'), step('c')], { execute: runner({ b: 3 }) });
  assert.equal(report.ok, false);
  assert.deepEqual(report.results.map(r => r.status), ['passed', 'failed', 'passed']);
  assert.match(summarize(report), /FAILED\s+b .*exit 3/);
});

test('a missing tool is reported and fails only a strict run', async () => {
  const list = [step('a'), step('rules', { needs: ['zig'] })];
  const open = await verify(list, { execute: runner({}) });
  assert.equal(open.ok, true);
  assert.match(summarize(open), /SKIPPED rules · Zig 0\.14\.1 not found/);
  assert.equal((await verify(list, { strict: true, execute: runner({}) })).ok, false);
});

test('a failure excerpt starts at the failing test and stays short', () => {
  const node = '✔ fine\n' + 'x\n'.repeat(5000) + '✖ failing tests:\n\nAssertionError: 1 !== 2\n';
  assert.equal(failureText(node), '✖ failing tests:\n\nAssertionError: 1 !== 2\n');
  assert.match(failureText('ok\nERROR: test_a\nboom'), /^ERROR: test_a\nboom$/);
  assert.equal(failureText('y'.repeat(9000)).length, 3000);
});

test('a run with no completed check cannot pass', async () => {
  const report = await verify([step('rules', { needs: ['zig'] })], { execute: runner({}) });
  assert.equal(report.ok, false);
});

test('optional training is listed as skipped and stays out of the strict result', async () => {
  const list = [step('a'), step('training', { optional: 'Pass --training.' })];
  const report = await verify(list, { strict: true, execute: runner({}) });
  assert.equal(report.ok, true);
  assert.equal(report.results[1].status, 'skipped');
  assert.equal((await verify(list, { training: true, execute: runner({}) })).results[1].status, 'passed');
});

test('board settings never reach a software check, and hardware is listed as skipped', async () => {
  process.env.ATLAG_BOARD_PORT = 'COM5';
  try {
    let seen;
    const report = await verify([step('a')], { execute: async (_, env) => { seen = env; return { code: 0, output: '' }; } });
    assert.equal(seen.ATLAG_BOARD_PORT, undefined);
    assert.equal(seen.ATLAG_BROWSER_CHECK, '0');
    assert.match(summarize(report), /SKIPPED usb-board/);
    assert.match(summarize(report), /SKIPPED field/);
  } finally {
    delete process.env.ATLAG_BOARD_PORT;
  }
});

test('skipped tests inside a passing suite are carried into the summary', () => {
  const node = '✔ one (1ms)\n﹣ USB bench replays SIM-01 (0.2ms) # Set ATLAG_BOARD_PORT\nℹ pass 1\nℹ skipped 1\n';
  assert.deepEqual(skippedTests(node), { count: 1, reasons: ['USB bench replays SIM-01 · Set ATLAG_BOARD_PORT'] });
  assert.equal(skippedTests('Ran 4 tests in 0.1s\n\nOK (skipped=2)\n').count, 2);
  assert.equal(skippedTests('ℹ skipped 0\n').count, 0);
});

test('the command exits nonzero for an unknown check', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./verify.mjs', import.meta.url)), '--only', 'nope']);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr.toString(), /Unknown check: nope/);
  assert.equal(new Set(steps({}).map(s => s.name)).size, steps({}).length);
});

test('stages run in order with at most three commands together', async () => {
  let active = 0, peak = 0;
  const order = [];
  const list = [0, 0, 0, 0, 0, 1, 1].map((stage, i) => step('s' + i, { stage }));
  await verify(list, { execute: async ({ command }) => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    order.push(command);
    return { code: 0, output: '' };
  } });
  assert.equal(peak, 3);
  assert.deepEqual(order.slice(-2).sort(), ['s5', 's6']);
});

test('the three backend parts cover every backend test file', () => {
  const backend = new URL('../backend/', import.meta.url);
  const { scripts } = JSON.parse(readFileSync(new URL('package.json', backend), 'utf8'));
  const cwd = fileURLToPath(backend);
  const all = readdirSync(new URL('checks/', backend)).filter(name => name.endsWith('.test.mjs')).sort();
  const pattern = /"(checks\/[^"]+)"/.exec(scripts['test:services'])[1];
  const services = globSync(pattern, { cwd }).map(path => path.replace(/^checks[\\/]/, ''));
  assert.deepEqual([...services, 'alert-display.test.mjs'].sort(), all);
  // The other two parts divide one file with the same expression.
  const only = /--test-name-pattern="([^"]+)" (\S+)/.exec(scripts['test:delayed']);
  const skip = /--test-skip-pattern="([^"]+)" (\S+)/.exec(scripts['test:display']);
  assert.deepEqual(only.slice(1), skip.slice(1));
  assert.equal(only[2], 'checks/alert-display.test.mjs');
});
