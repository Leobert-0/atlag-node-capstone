import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sample } from "../src/monitorAdapter.js";
import observations from "../../contracts/fixtures/observations.json" with { type: "json" };
import recovery from "../../edge/firmware/fixtures/power-recovery.json" with { type: "json" };

const bytes = readFileSync(new URL("../src/monitor.wasm", import.meta.url));
const { instance: { exports: core } } = await WebAssembly.instantiate(bytes);
core._initialize();
test("compiled firmware matches the shared trace", () => {
  core.reset();
  let row;
  for (const [i, obs] of observations.entries()) {
    const elapsed = i ? (Date.parse(obs.ts) - Date.parse(observations[i-1].ts)) / 60000 : 0;
    row = sample(core, row, { level_cm: obs.level_cm, blockage: obs.blockage, conf: obs.conf,
      batt_v: obs.batt_v, connected: true }, elapsed);
    for (const key of ["state", "alert", "next_min", "rate_cm15", "degraded"])
      assert.equal(row[key], obs[key], key + " at " + obs.ts);
    assert.equal(row.usable, obs.blockage);
  }
});

test("simulator keeps exact windows when the bench tests clock drift", () => {
  core.reset();
  const input = { level_cm: 12, blockage: "CLEAR", conf: .91, batt_v: 3.92, connected: true };
  const start = sample(core, null, input, 0);
  const early = sample(core, start, input, 895 / 60);
  assert.equal(early.rate_cm15, null);
  assert.equal(early.state, "UNDETERMINED");
  const exact = sample(core, early, input, 5 / 60);
  assert.equal(exact.rate_cm15, 0);
  assert.equal(exact.state, "NORMAL");
});

test("power and LTE independently buffer data, then flush on permitted send", () => {
  core.reset();
  const input = { level_cm: 40, blockage: "CLEAR", conf: .45, batt_v: 3.55, connected: true };
  let row = sample(core, null, input, 0);
  assert.equal(row.state, "CRITICAL");
  assert.equal(row.usable, null);
  assert.equal(row.queued, 1);
  row = sample(core, row, { ...input, batt_v: 3.9, connected: false }, 15);
  assert.equal(row.queued, 2);
  row = sample(core, row, { ...input, batt_v: 3.9, level_cm: null }, 15);
  assert.equal(row.state, "UNDETERMINED");
  assert.equal(row.alert, "CRITICAL");
  assert.equal(row.sent, 3);
  assert.equal(row.queued, 0);
});

test("degraded Normal batches two readings and suspension defers both until recovery", () => {
  core.reset();
  const input = { level_cm: 12, blockage: "CLEAR", conf: .91, connected: true };
  let row = sample(core, null, { ...input, batt_v: 3.92 }, 0);
  for (const [batt_v, sent, queued] of [
    [3.92, 1, 0], [3.65, 0, 1], [3.65, 2, 0], [3.55, 0, 1], [3.55, 0, 2], [3.92, 3, 0],
  ]) {
    row = sample(core, row, { ...input, batt_v }, row.next_min);
    assert.deepEqual([row.state, row.next_min, row.sent, row.queued], ["NORMAL", 15, sent, queued]);
  }
});

test("power recovery sends a queued escalation before starting another Normal batch", () => {
  core.reset();
  let row;
  for (const step of recovery) {
    const input = { level_cm: step.level_cm, batt_v: step.batt_v, blockage: "CLEAR", conf: .91, connected: true };
    const pending = (row?.queued ?? 0) + 1;
    row = sample(core, row, input, row?.next_min ?? 0);
    for (const key of ["minute", "state", "alert", "next_min", "queued"])
      assert.equal(row[key], step[key], key + " at minute " + step.minute);
    assert.equal(row.sent, pending - step.queued);
  }
});
