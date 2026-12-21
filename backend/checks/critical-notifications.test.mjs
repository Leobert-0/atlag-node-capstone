import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeObservation } from 'atlag-telemetry-contract';
import samples from '../../contracts/fixtures/observations.json' with { type: 'json' };
import { processNotifications } from '../critical-notifications.mjs';
import { registerDemo } from '../demo-registry.mjs';
import { migrate } from '../migrate.mjs';
import { commitPart, sha256 } from '../store.mjs';
import { startPostgres } from '../workstation-postgres.mjs';

const [, normal, warning, critical, fault] = samples;
const at = seconds => new Date(Date.parse(critical.ts) + seconds * 1000);
const stamp = seconds => at(seconds).toISOString().replace('.000Z','Z');

test('Critical notification simulation with a persistent database and a controlled receipt clock', async t => {
  const dir = await mkdtemp(join(tmpdir(),'atlag-notify-'));
  let db;
  async function open() {
    db = await startPostgres(dir,{persistent:true});
    await migrate(db.pool);
  }
  async function close() {
    await db?.pool.end();
    await db?.stop();
    db = null;
  }
  t.after(async () => {
    await close();
    await rm(dir,{recursive:true,force:true,maxRetries:12,retryDelay:150});
  });
  await open();
  const register = node => registerDemo(db.pool,node,randomBytes(32).toString('base64url'));
  const deliver = (seconds, failure) => processNotifications(db.pool,at(seconds),failure);
  async function send(node_id, record, receipt = record.ts) {
    const value = { ...record,node_id };
    await commitPart(db.pool,[node_id,value.dep,value.id],'telemetry',value,
      sha256(encodeObservation(value)),null,{},receipt);
  }
  const history = async node => (await db.pool.query(`SELECT * FROM demo_critical_notifications
    WHERE node_id=$1 ORDER BY queued_at`,[node])).rows;

  await t.test('a lost provider reply survives restart and competing retries confirm one delivery', async () => {
    await register('RESTART');
    await send('RESTART',warning);
    assert.deepEqual(await history('RESTART'),[]);
    await Promise.all([send('RESTART',critical),send('RESTART',critical)]);
    assert.equal((await history('RESTART'))[0].status,'PENDING');
    assert.equal(await deliver(1,'UNAVAILABLE'),1);
    assert.equal(await deliver(5),0);
    assert.equal(await deliver(6,'REPLY_LOST'),1);
    const [pending] = await history('RESTART');
    assert.equal(pending.status,'RETRY');
    assert.deepEqual(pending.next_attempt_at,at(21));
    assert.equal(pending.delivered_at,null);
    await close();
    await open();
    await send('RESTART',critical,at(18));
    assert.equal(await deliver(20),0);
    const passes = await Promise.all([deliver(21),deliver(21)]);
    assert.equal(passes[0]+passes[1],1);
    const notices = await history('RESTART');
    assert.equal(notices.length,1);
    const [saved] = notices;
    assert.equal(saved.status,'DELIVERED');
    assert.equal(saved.record_id,critical.id);
    assert.equal(saved.latency_ms,6000);
    assert.deepEqual(saved.attempts.map(a => [a.attempt,a.outcome,a.reason,Date.parse(a.attempted_at)]),[
      [1,'FAILED','UNAVAILABLE',+at(1)],[2,'UNCONFIRMED','REPLY_LOST',+at(6)],[3,'DELIVERED',null,+at(21)],
    ]);
    assert.equal((await db.pool.query('SELECT * FROM simulated_deliveries')).rowCount,1);
    assert.equal((await db.pool.query('SELECT * FROM officer_actions')).rowCount,0);
  });

  await t.test('held severity and backfill preserve the original intent until a live release and new Critical', async () => {
    await send('RESTART',fault);
    await send('RESTART',{ ...normal,id:'backfill',ts:stamp(120) },at(301));
    await send('RESTART',{ ...critical,id:'earlier',ts:stamp(-60) },at(302));
    await send('RESTART',{ ...critical,id:'still',ts:stamp(310) });
    assert.deepEqual((await history('RESTART')).map(n=>n.record_id),[critical.id]);
    await send('RESTART',{ ...normal,id:'closed',ts:stamp(2400) });
    await send('RESTART',{ ...critical,id:'again',ts:stamp(3300) });
    assert.equal(await deliver(3301,'REJECTED'),1);
    assert.equal(await deliver(3330),0);
    const notices = await history('RESTART');
    assert.deepEqual(notices.map(n=>n.status),['DELIVERED','FAILED']);
    assert.equal(notices[1].attempts[0].reason,'REJECTED');
  });

  await t.test('skip historical, stale, uncertain, future, field and retired observations', async () => {
    for (const node of ['OLD','STALE','CLOCK','FUTURE','FIELD','MOVED','HELD']) await register(node);
    await send('OLD',{ ...normal,ts:stamp(30) });
    await send('OLD',critical,at(31));
    await send('STALE',critical,at(750));
    await send('CLOCK',{ ...critical,q:[...critical.q,'CLOCK_UNCERTAIN'] });
    await send('FUTURE',critical,at(-1));
    await db.pool.query("UPDATE nodes SET simulated=false WHERE node_id='FIELD'");
    await send('FIELD',critical);
    await db.pool.query("UPDATE deployments SET end_at=$1 WHERE node_id='MOVED'",[at(1)]);
    await send('MOVED',critical,at(2));
    await send('HELD',fault);
    assert.equal((await db.pool.query("SELECT * FROM critical_notifications WHERE node_id <> 'RESTART'")).rowCount,0);
    // A first fresh confirmation after stale backlog is still actionable.
    await send('STALE',{ ...critical,id:'fresh',ts:stamp(900) });
    assert.equal(await deliver(901),1);
    assert.deepEqual((await history('STALE')).map(n=>n.record_id),['fresh']);
  });

  await t.test('bound retries and stop pending work after release, retirement or expiry', async () => {
    for (const node of ['DOWN','ENDED','RETIRED']) {
      await register(node);
      await send(node,critical);
    }
    assert.equal(await deliver(0,'UNAVAILABLE'),3);
    await send('ENDED',{ ...normal,ts:stamp(1) });
    await db.pool.query("UPDATE deployments SET end_at=$1 WHERE node_id='RETIRED'",[at(2)]);
    assert.equal(await deliver(5,'UNAVAILABLE'),3);
    assert.equal(await deliver(20,'UNAVAILABLE'),1);
    await register('EXPIRED');
    await send('EXPIRED',critical,at(749));
    assert.equal(await deliver(749,'UNAVAILABLE'),1);
    assert.equal(await deliver(754),1);
    assert.equal(await deliver(900),0);
    const [failed] = await history('DOWN');
    assert.equal(failed.status,'FAILED');
    assert.equal(failed.attempts.length,3);
    for (const [node,reason] of [['ENDED','ALERT_ENDED'],['RETIRED','INACTIVE'],['EXPIRED','STALE']]) {
      const [stopped] = await history(node);
      assert.deepEqual([stopped.status,stopped.cancelled_reason,stopped.attempts.length],['CANCELLED',reason,1]);
    }
  });
  await t.test('a lost final reply leaves delivery unconfirmed without another send', async () => {
    await register('LOST');
    await send('LOST',critical);
    await deliver(0,'UNAVAILABLE');
    await deliver(5,'UNAVAILABLE');
    await deliver(20,'REPLY_LOST');
    const [notice] = await history('LOST');
    assert.deepEqual([notice.status,notice.delivered_at,notice.next_attempt_at],['UNCONFIRMED',null,null]);
    assert.equal(await deliver(21),0);
    assert.equal((await db.pool.query("SELECT * FROM simulated_deliveries WHERE node_id='LOST'")).rowCount,1);
  });
});
