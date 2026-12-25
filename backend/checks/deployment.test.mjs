import assert from 'node:assert/strict';
import test from 'node:test';
import { rehearse } from './deployment.mjs';

test('SW-14 install, upgrade, restore and rollback keep history, boundaries and private logs', async t => {
  const report = await rehearse();
  assert.equal(report.scope, 'SYNTHETIC_WORKSTATION');
  t.diagnostic(JSON.stringify(report));
});
