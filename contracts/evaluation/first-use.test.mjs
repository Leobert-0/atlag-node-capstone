import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, timeAttempt } from './first-use.mjs';

const setup = { source: 'synthetic', code: 'P001', device: 'phone', viewport: '390x900' };

async function replay(elapsed, answers) {
  const times = [50, 50 + elapsed];
  const prompts = ['', '', ...answers];
  return timeAttempt(setup, async () => prompts.shift(), () => times.shift());
}

test('timing ends before scoring, including an exact 30 s answer and a late answer', async () => {
  const exact = await replay(30000, ['0', '1', '4', '1']);
  const late = await replay(30000.1, ['1', '4', '1']);
  const rows = [exact, { ...late, code: 'P002' }];
  const result = summarize(rows, 'synthetic');
  assert.deepEqual(result.attempts.map(row => row.correct_within_30s), [true, false]);
  assert.deepEqual(result.attempts.map(row => row.seconds), [30, 30.001]);
  assert.equal(result.phone.attempts, 2);
  assert.equal(result.desktop.attempts, 0);
});

test('assistance is separate and wrong, incomplete and unanswered attempts remain in the denominator', async () => {
  const assisted = await replay(17000, ['1', '4', '2']);
  const rows = [assisted, { ...assisted, code: 'P002', state: 'Warning' },
    { ...assisted, code: 'P003', site: 'West crossing' },
    { ...assisted, code: 'P004', state: 'No answer' },
    { ...assisted, code: 'P005', device: 'desktop', viewport: '1440x900',
      site: 'No answer', state: 'No answer' }];
  const result = summarize(rows, 'synthetic');
  assert.deepEqual(result.total, { attempts: 5, correct_within_30s: 1, unassisted_correct_within_30s: 0 });
  assert.equal(result.desktop.attempts, 1);
});

test('reject duplicate codes across devices, source mixing, and invalid attempt data', async () => {
  const row = await replay(8000, ['1', '4', '1']);
  assert.throws(() => summarize([row, { ...row, device: 'desktop' }], 'synthetic'), /repeated/);
  assert.throws(() => summarize([row], 'participant'), /Mixed/);
  for (const patch of [{ code: 'name' }, { viewport: 'mobile' }, { source: 'test' },
    { elapsed_ms: -1 }, { assisted: 'yes' }, { task: 'sensor outage' }, { state: null }]) {
    assert.throws(() => summarize([{ ...row, ...patch }], 'synthetic'));
  }
});
