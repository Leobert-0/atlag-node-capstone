import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrace, exercise, expectedTransitions, percentiles } from './reliability.mjs';

test('SW-13 trace keeps identity, order and a fresh history after relocation', () => {
  const end = Date.parse('2026-11-03T10:00:00Z');
  const trace = buildTrace('LOAD-11', 60, 'camera', end, 30);
  assert.equal(new Set(trace.map(m => m.record.dep + '/' + m.record.id)).size, 60);
  assert.ok(trace.every((m, i) => !i || m.due_at > trace[i - 1].due_at));
  assert.equal(trace.at(-1).due_at, end);
  assert.deepEqual([trace[30].record.dep, trace[30].record.id, trace[30].record.rate_cm15], ['DEMO-B', '1', null]);
  const events = expectedTransitions(trace);
  assert.deepEqual(events[0].slice(1), [null, 'WARNING']);
  assert.ok(events.filter(([key]) => key.includes('DEMO-B'))[0][1] === null, 'A move starts without a held alert');
  assert.deepEqual(percentiles([3, 1, 2, 4]), { count: 4, p50: 2, p95: 4, max: 4 });
});

// The exercise asserts every stored effect. Limits here are wide because this
// runs beside other checks. Use the command in the README for timing records.
test('SW-13 sustained nodes and sessions survive outages, a database restart, relocation and restore', async t => {
  const report = await exercise({ seconds: 25 });
  assert.equal(report.workload.readings, 1200);
  assert.ok(report.workload.lost_replies > 50);
  assert.ok(Object.values(report.backlog).every(b => b.queued_readings >= 45));
  assert.equal(report.database_restart.service_restarted, false);
  assert.ok(report.connected_delivery_ms.max < 60_000);
  assert.ok(report.restore.acknowledged_after_backup > 0);
  t.diagnostic(JSON.stringify({ connected: report.connected_delivery_ms, backlog: report.backlog, restart: report.database_restart }));
});
