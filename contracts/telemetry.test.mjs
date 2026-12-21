import test from 'node:test';
import assert from 'node:assert/strict';
import samples from './fixtures/observations.json' with { type: 'json' };
import scenarios from './fixtures/delivery.json' with { type: 'json' };
import schema from './telemetry-v1.schema.json' with { type: 'json' };
import reports from './fixtures/evidence-status.json' with { type: 'json' };
import { encodeFixture, numberTokenLimit, payloadLimit, encodeEvidenceStatus, evidenceStatusLimit } from './fixture-wire.mjs';

test('optional evidence reports are bounded and only the server can confirm delivery or expiry', t => {
  for (const report of [reports.expected, reports.noPhoto, reports.abandoned]) {
    const body = encodeEvidenceStatus(report);
    assert.deepEqual(JSON.parse(body), report);
    assert.ok(Buffer.byteLength(body) <= evidenceStatusLimit);
    t.diagnostic(`${report.status} ${Buffer.byteLength(body)} bytes`);
  }
  for (const report of [reports.legacy, {}, { ...reports.expected, v: 2 }, { ...reports.expected, id: 'x' },
    ...['UNKNOWN', 'AVAILABLE', 'EXPIRED', 'UNAVAILABLE'].map(status => ({ v: 1, status }))]) {
    assert.throws(() => encodeEvidenceStatus(report));
  }
});

test('synthetic wire bodies have unique replay keys and round-trip without loss', t => {
  const keys = new Set();
  for (const sample of samples) {
    const body = encodeFixture(sample);
    assert.deepEqual(JSON.parse(body), sample);
    keys.add(JSON.stringify([sample.node_id, sample.dep, sample.id]));
    t.diagnostic(`${sample.id} ${Buffer.byteLength(body)} bytes`);
  }
  assert.equal(keys.size, samples.length);
});

test('compact profile stays within budget even at independent field maxima', t => {
  // Upper bound, including combinations that would be physically contradictory.
  // Property names and punctuation are counted by the actual compact serializer.
  const widest = {};
  for (const [key, field] of Object.entries(schema.properties)) {
    if (field.const !== undefined) widest[key] = field.const;
    else if (field.enum) widest[key] = field.enum.reduce((a, b) =>
      JSON.stringify(a).length > JSON.stringify(b).length ? a : b);
    else if (key === 'ts') widest[key] = '2026-11-03T10:15:00+08:00';
    else if (field.maxLength) widest[key] = 'X'.repeat(field.maxLength);
    else if (field.type === 'array') widest[key] = field.items.enum;
    else if ([field.type].flat().includes('boolean')) widest[key] = false;
    else {
      assert.ok([field.type].flat().includes('number'));
      widest[key] = Number('9'.repeat(numberTokenLimit));
    }
  }
  const bytes = Buffer.byteLength(JSON.stringify(widest));
  assert.ok(bytes <= payloadLimit);
  t.diagnostic(`Conservative compact UTF-8 bound: ${bytes} bytes`);
});

test('invalid records cannot masquerade as supported fixtures', () => {
  for (const override of [
    { v: 2 }, { node_id: 'node too long' }, { node_id: 'é' }, { lon: 181 },
    { conf: null }, { conf: 1.1 }, { lat: NaN }, { q: ['CAM_FAULT'] },
    { q: ['LOW_CONF'] }, { q: ['PROBE_INVALID'] }, { q: ['NO_HISTORY'] },
    { level_pct: null }, { level_cm: null, level_pct: null, rate_cm15: 0 },
    { ts: '2026-02-30T00:00:00Z' }, { ts: '2026-11-03T10:15:00' },
    { next_min: 0 }, { alert: 'NORMAL' }, { q: ['UNKNOWN'] },
    { lat: 14.1234567890123 }, { received_at: samples[0].ts },
  ]) assert.throws(() => encodeFixture({ ...samples[1], ...override }));
});

test('fixed-window changes match measured heights within the synthetic deployment', () => {
  for (const sample of samples) {
    const baseline = samples.find(other => other.dep === sample.dep &&
      other.node_id === sample.node_id && Date.parse(sample.ts) - Date.parse(other.ts) === 900_000);
    const change = baseline?.level_cm != null && sample.level_cm != null
      ? sample.level_cm - baseline.level_cm : null;
    assert.equal(sample.rate_cm15, change);
  }
});

test('the reference trace preserves rule priority, held severity and low-power cadence', () => {
  // Columns are the expected node outputs for this recorded input sequence.
  // The release firmware can replay the same trace against these golden values.
  const expected = [
    ['000001', 'UNDETERMINED', null, 15],              // No 15-minute baseline.
    ['000002', 'NORMAL', null, 15],                    // Clear, 24%, zero rise.
    ['000003', 'WARNING', 'WARNING', 5],               // At 50% with failed camera.
    ['000004', 'CRITICAL', 'CRITICAL', 5],             // At 80%, curtailed by power policy.
    ['000005', 'UNDETERMINED', 'CRITICAL', 5],         // Both sensors failed.
    ['000006', 'MAINTENANCE_ALERT', 'CRITICAL', 5],    // Lower valid sample inside hold.
  ];
  assert.deepEqual(samples.map(s => [s.id, s.state, s.alert, s.next_min]), expected);
  for (const sample of samples.filter(s => s.level_cm !== null)) {
    assert.equal(sample.level_pct, 100 * sample.level_cm / 50);
  }
});

for (const scenario of scenarios) {
  test(scenario.name, () => {
    const records = scenario.receipts.map(receipt => {
      const record = samples.find(s => s.node_id === scenario.node_id &&
        s.dep === scenario.dep && s.id === receipt.id);
      assert.ok(record);
      assert.ok(Date.parse(record.ts) <= Date.parse(receipt.received_at));
      const sample = { ...record, ...receipt.sample };
      encodeFixture(sample);
      return { ...sample, plan: receipt.upload_plan };
    });
    const latest = records.reduce((a, b) => Date.parse(a.ts) > Date.parse(b.ts) ? a : b);
    const contactTime = Math.max(...scenario.receipts.map(r => Date.parse(r.received_at)));
    const age = instant => (Date.parse(scenario.as_of) - instant) / 60_000;
    const interval = latest.next_min;
    const silence = age(contactTime);
    const upload = latest.plan === 'SUSPENDED' ? null : interval * (latest.plan === 'BATCH_2' ? 2 : 1);
    if ('expected_upload_min' in scenario.expected) assert.equal(upload, scenario.expected.expected_upload_min);
    const status = upload === null ? 'SUSPENDED' :
      silence >= upload * 6 ? 'OFFLINE' : silence >= upload * 2.5 ? 'STALE' : 'ONLINE';
    assert.equal(status, scenario.expected.contact);
    assert.equal(latest.id, scenario.expected.latest_id);
    assert.equal(contactTime, Date.parse(scenario.expected.last_contact_at));
    assert.equal(age(Date.parse(latest.ts)) >= interval * 2.5 ? 'STALE' : 'FRESH', scenario.expected.reading);
  });
}
