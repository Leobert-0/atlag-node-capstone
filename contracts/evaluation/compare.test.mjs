import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareDesigns } from './designs.mjs';
import { report, traffic } from './compare.mjs';
import costs from './costs.json' with { type: 'json' };
import { costSummary } from './costs.mjs';

test('a missing unit price keeps the cost open and monthly charges stay separate', () => {
  const input = structuredClone(costs);
  input.source = 'synthetic';
  const line = { php: 600.05, date: '2026-12-12', ref: 'DEMO', basis: 'receipt' };
  for (const key of Object.keys(input.unit)) input.unit[key] = line;
  input.unit.camera = null;
  input.monthly.mobile_data = { ...line, php: 299.99, basis: 'quote' };
  input.monthly.hosting = { ...line, php: 0 };
  assert.equal(costSummary(input).monthly, 299.99);
  assert.equal(costSummary(input).unit, null);
  assert.doesNotMatch(report([], input), /Revised scenario/);
  input.unit.camera = { ...line, basis: 'quote', date: '2026-12-13' };
  assert.equal(costSummary(input).unit, 7200.60);
  const output = report([], input);
  assert.match(output, /8000 \| 7200.6 \| -799.4/);
  assert.match(output, /synthetic, 2026-12-13, includes-quotes/);
  assert.match(output, /Revised scenario/);
});

test('cost totals reject malformed lines, mixed sources and double-counting', () => {
  assert.throws(() => report([sample], costs), /either/);
  assert.throws(() => report([{ ...sample, metric: 'active_j' }], costs), /separate/);
  assert.throws(() => costSummary({ ...costs, unit: {} }), /needs exactly/);
  for (const php of [-1, '600', 6.005, Infinity]) {
    const input = structuredClone(costs);
    input.unit.modem_and_antenna = { php, ref: 'X', date: '2026-12-12', basis: 'quote' };
    assert.throws(() => costSummary(input), /Invalid cost/);
  }
});

test('published scores, leaders and margins agree with Tables 3.16 and 3.22', () => {
  const { main, runs } = compareDesigns();
  assert.deepEqual(main.totals, [69.40, 61, 82.46]);
  assert.equal(main.margin, 13.06);
  assert.deepEqual(runs.map(r => [...r.totals, r.margin]), [
    [31.40, 22, 33.24, 1.84], [32.60, 20.56, 32.84, 0.24],
    [31.20, 21.16, 32.80, 1.60], [31.80, 20.74, 33.15, 1.35],
    [33.40, 20.68, 33.06, 0.34], [32.20, 22, 33.24, 1.04],
    [31.40, 21.82, 32.89, 1.49], [32.80, 20.08, 33.08, 0.28],
    [30.80, 22.54, 33.11, 2.31], [30.40, 22.42, 32.89, 2.49],
  ]);
  assert.equal(runs.filter(r => r.ranking === 'D3 > D1 > D2').length, 9);
  assert.equal(runs[4].ranking, 'D1 > D3 > D2');
});

test('new minima renormalize all alternatives and a tie has zero lead', () => {
  const { normalized } = compareDesigns({ cost_php: 6000, load_wh_day: 0.29 });
  assert.deepEqual(normalized[0], [82, 40, 60, 50, 100]);
  assert.deepEqual(normalized[2], [100, 80, 80, 100, 80]);
  const { main } = compareDesigns({ cost_php: 7275, performance: 2, reliability: 3,
    load_wh_day: 0.58, maintainability_scalability: 5 });
  assert.equal(main.ranking, 'D1 = D3 > D2');
  assert.equal(main.margin, 0);
});

test('30-day byte budget keeps deficits and uses decimal KB and MB', () => {
  assert.deepEqual(traffic(215, 15, 0), { records: 2880, telemetry: 619200, remaining: 49380800 });
  assert.equal(traffic(355, 15, 1200).remaining, 977600);
  assert.equal(traffic(512, 2, 1200).remaining, -9059200);
});

test('published report matches the current encoder, fixture JPEG and comparison', () => {
  const file = new URL('../../docs/chapter-3-comparison.md', import.meta.url);
  assert.equal(report(), readFileSync(file, 'utf8').replaceAll('\r\n', '\n'));
  assert.doesNotMatch(report(), /Revised scenario/);
});

const sample = { metric: 'cost_php', value: 6000, source: 'synthetic', date: '2026-12-12', ref: 'EX-01', n: 1 };

test('revised scenario preserves baseline and labels missing and out-of-range values', () => {
  const output = report([sample, { ...sample, metric: 'alert_max_s', value: 60.01 },
    { ...sample, metric: 'monthly_bytes', value: 50000000 }]);
  assert.match(output, /Synthetic exercise only/);
  assert.match(output, /6000–10000 \(within\)/);
  assert.match(output, /≤60 \(outside\)/);
  assert.match(output, /≤50000000 \(within\)/);
  assert.match(output, /0.71 \| — \| — \| — \| Open/);
  assert.match(output, /82.46[\s\S]+Revised scenario[\s\S]+84.26/);
  assert.match(report([{ ...sample, source: 'cost-record' }]), /Provisional/);
});

test('bad inputs, duplicate metrics and mixed simulation and trial evidence fail closed', () => {
  for (const patch of [{ n: 0 }, { value: null }, { value: -5 }, { value: Infinity },
    { metric: 'performance', value: 4.1 }, { metric: 'monthly_bytes', value: 0.1 },
    { date: '2026-02-30' }, { source: 'bench' }, { ref: '' }, { metric: 'cost' }, { extra: 1 }]) {
    assert.throws(() => report([{ ...sample, ...patch }]));
  }
  assert.throws(() => report([sample, sample]), /repeated/);
  assert.throws(() => report([sample, { ...sample, metric: 'active_j', source: 'field' }]), /separate/);
  assert.throws(() => report([{ ...sample, metric: 'telemetry_bytes', value: 355 },
    { ...sample, metric: 'telemetry_max_bytes', value: 314 }]), /maximum/);
});
