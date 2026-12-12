import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sample } from "../src/monitorAdapter.js";
import observations from "../../contracts/fixtures/observations.json" with { type: "json" };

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
