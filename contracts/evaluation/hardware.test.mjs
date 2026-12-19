import assert from 'node:assert/strict';
import test from 'node:test';
import pins from '../../docs/hardware/pins.json' with { type: 'json' };
import plan from '../../docs/hardware/plan.json' with { type: 'json' };
import template from './costs.json' with { type: 'json' };
import { costSummary } from './costs.mjs';
import { estimate } from './parts.mjs';

test('DFR0975 V1.0 camera and external signals occupy distinct pins', () => {
  // DFRobot P1 data lines Y2–Y9, followed by clock, timing and shared PMIC bus.
  const camera = pins.camera;
  const signals = ['D0','D1','D2','D3','D4','D5','D6','D7','XCLK','VSYNC','HREF','PCLK','SDA','SCL'];
  assert.deepEqual(signals.map(key => camera[key]), [39,40,41,4,7,8,46,48,45,6,42,5,1,2]);
  const used = [...Object.values(camera), ...Object.values(pins.external).map(pin => pin.gpio)];
  assert.equal(new Set(used).size, used.length);
});

test('external wiring uses exposed, unreserved pins and RTC switch controls', () => {
  // V1.0 schematic, excluding power, console, USB, camera, button, LED and boot straps.
  const available = {
    'P3.5': 11, 'P3.6': 10, 'P3.12': 12, 'P3.13': 13, 'P3.14': 14,
    'P4.4': 38, 'P4.6': 18, 'P4.7': 9, 'P4.11': 16, 'P4.12': 15, 'P4.13': 17
  };
  for (const name of ['SW1', 'SW2', 'TRIG', 'ECHO', 'PWR', 'SDA', 'SCL', 'TX', 'RX']) {
    const { gpio, header } = pins.external[name];
    assert.ok(Object.hasOwn(available, header));
    assert.equal(gpio, available[header], name);
    if (name === 'SW1' || name === 'SW2') assert.ok(gpio <= 21);
  }
});

test('provisional parts cover the cost template without supplying evidence', () => {
  assert.equal(plan.status, 'Provisional');
  assert.throws(() => costSummary(plan));
  for (const section of ['unit', 'monthly']) {
    assert.deepEqual(new Set(plan[section].map(row => row.group)), new Set(Object.keys(template[section])));
    for (const row of plan[section]) {
      assert.ok(Number.isInteger(row.qty) && row.qty > 0);
      assert.ok(['PHP', 'USD'].includes(row.currency));
      assert.ok(['allowance', 'bundled', 'listing'].includes(row.basis));
      assert.ok(Number.isFinite(row.price) && row.price >= 0);
      assert.equal(row.price === 0, row.basis === 'bundled');
      if (row.basis === 'listing') assert.equal(new URL(row.source).protocol, 'https:');
    }
  }
});

test('December plan in centavos rounds each line and separates monthly usage', () => {
  assert.deepEqual(estimate(plan), { unit: 1273323, allowance: 347000, monthly: 38688, excess: 273323 });
  const pack = estimate({ ...plan, monthlyMB: plan.packMB });
  assert.equal(pack.monthly, 48340);
  assert.equal(pack.unit, estimate(plan).unit);
});
