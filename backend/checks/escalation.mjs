import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import https from 'node:https';
import { request } from 'playwright-core';
import { createApp } from '../app.mjs';

export async function checkEscalation(t, { pool, webPool, ingestPool, tls, listen, passwords, addNode, observe, records }) {
  const [, normal, warning, critical, fault] = records;
  const node = 'ESC';
  const path = '/deployments/ESC/DEMO-A';
  const api = '/v1/operator';
  let now = new Date(warning.ts);
  await pool.query('GRANT SELECT ON demo_escalated_observations TO test_operator');
  const server = https.createServer(tls, createApp(ingestPool, {
    operatorPool:webPool, clock:() => now, simulateEscalation:true,
  }));
  const origin = 'https://127.0.0.1:' + await listen(server);
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function login(role) {
    const client = await request.newContext({ baseURL:origin, ignoreHTTPSErrors:true, extraHTTPHeaders:{ Origin:origin } });
    t.after(() => client.dispose());
    const reply = await client.post(api + '/session', { data:{ username:role.toLowerCase(), password:passwords.get(role) } });
    assert.equal(reply.status(),200,role);
    return client;
  }
  const officer = await login('Officer');
  const viewer = await login('Viewer');
  async function read(client, route) {
    const reply = await client.get(api + route);
    assert.equal(reply.status(),200,route + ' ' + await reply.text());
    return reply.json();
  }
  const view = route => read(viewer,route);
  const detail = () => read(officer,path);
  const submit = (data, client = officer) => client.post(api + path + '/actions', { data });
  const action = (id, escalated = false) => ({
    request_id:randomUUID(), transition_id:id, record_id:id, acknowledged:!escalated,
    escalated, note:escalated ? 'Private exercise reason' : '',
  });
  const share = action(critical.id,true);
  await addNode(node);
  await observe(node,warning);
  for (const client of [viewer,await login('Maintenance'),await login('Administrator')]) {
    assert.equal((await submit(share,client)).status(),403);
  }
  assert.equal((await submit(action(warning.id))).status(),200);
  assert.equal((await submit(action(warning.id,true))).status(),409);
  now = new Date(critical.ts);
  await observe(node,critical);
  assert.equal((await submit(share)).status(),409); // Warning review cannot authorize Critical.
  assert.equal((await submit(action(critical.id))).status(),200);
  assert.equal((await submit({ ...share, acknowledged:true })).status(),400);
  assert.equal((await submit({ ...share, note:'  ' })).status(),400);
  assert.equal((await submit({ ...share, actor:'somebody' })).status(),400);
  assert.deepEqual((await view('/overview')).deployments,[]);
  assert.deepEqual((await view('/deployments')).deployments,[]);
  assert.deepEqual((await view('/history')).observations,[]);
  now = new Date(Date.parse(critical.ts) + 750000);
  assert.equal((await submit(share)).status(),409); // stale at exactly 2.5 intervals
  const fresh = { ...critical, id:'reviewed', ts:'2026-11-03T10:35:00+08:00' };
  now = new Date(fresh.ts);
  await observe(node,fresh);
  assert.equal((await submit(share)).status(),409);
  const current = { ...share, record_id:fresh.id };
  const before = await detail();
  assert.equal(before.escalation_simulation,true);
  const replies = await Promise.all([submit(current),submit(current),submit({ ...current, request_id:randomUUID() })]);
  const successful = replies.filter(r => r.status() === 200);
  assert.ok(replies.every(r => [200,409].includes(r.status())));
  assert.ok(successful.length >= 1 && replies.some(r => r.status() === 409));
  const saved = await successful[0].json();
  assert.equal(saved.actor,'officer');
  assert.ok(Date.parse(saved.recorded_at));
  assert.deepEqual([saved.node_id,saved.dep,saved.transition_id,saved.record_id],[node,'DEMO-A',critical.id,fresh.id]);
  const retry = { ...current, request_id:saved.request_id };
  assert.deepEqual(await (await submit(retry)).json(),saved);
  assert.equal((await submit({ ...retry, escalated:false })).status(),409);
  const after = await detail();
  assert.equal(after.actions.filter(a => a.escalated).length,1);
  for (const key of ['deployment','transitions','samples','notifications']) assert.deepEqual(after[key],before[key]);
  const followUp = { ...current, request_id:randomUUID(), escalated:false, note:'Response recorded' };
  assert.equal((await submit(followUp)).status(),200);
  const audit = (await read(officer,'/history?node=ESC')).observations[0].actions;
  assert.deepEqual(audit.map(a => a.note),[current.note,followUp.note]);
  assert.deepEqual((await view('/overview')).priority,[{node_id:node,dep:'DEMO-A'}]);
  assert.deepEqual((await view('/deployments')).deployments.map(d => d.node_id),[node]);
  for (const route of [path,'/history.csv','/maintenance','/evidence/unknown']) {
    assert.equal((await viewer.get(api + route)).status(),403);
  }
  // A held Critical with an invalid probe stays visible but cannot authorize a new escalation.
  const step = async (record,id,time) => {
    const ts = '2026-11-03T' + time + ':00+08:00';
    now = new Date(ts);
    await observe(node,{ ...record,id,ts });
  };
  await step(fault,'fault','10:40');
  const page = await view('/history?limit=1');
  assert.equal(page.observations[0].id,'fault');
  assert.ok(page.next_cursor);
  const last = await view('/history?limit=1&cursor=' + page.next_cursor);
  assert.equal(last.next_cursor,null);
  assert.equal(last.observations[0].id,fresh.id);
  for (const row of [page.observations[0],last.observations[0]]) {
    assert.equal(row.actions,undefined);
    assert.equal(row.prior_alert,undefined);
    assert.equal(row.evidence_status,undefined);
  }
  await step(normal,'release','11:15');
  await step(critical,'reopened','11:30');
  assert.equal((await view('/overview')).counts.registered,0);
  assert.equal((await submit(action('reopened',true))).status(),409);
  assert.deepEqual((await view('/history?node=ESC')).observations.map(o=>o.id),['fault',fresh.id]);
  assert.equal((await submit(action('reopened'))).status(),200);
  assert.equal((await submit(action('reopened',true))).status(),200);
  assert.equal((await view('/overview')).counts.registered,1);
  await step(critical,'later','11:35');
  // Backfill changes the derived transition without sharing the older reading.
  await observe(node,{ ...critical,id:'earlier',ts:'2026-11-03T11:25:00+08:00' },now.toISOString());
  assert.equal((await detail()).shared_with_viewer,true);
  assert.equal((await submit({ ...action('earlier'),record_id:'later' })).status(),200);
  assert.equal((await submit({ ...action('earlier',true),record_id:'later' })).status(),409);
  assert.deepEqual((await view('/history?node=ESC')).observations.map(o=>o.id),['later','reopened','fault',fresh.id]);
  await observe(node,{ ...normal,id:'gap',ts:'2026-11-03T11:32:00+08:00' },now.toISOString());
  assert.equal((await detail()).shared_with_viewer,false);
  assert.equal((await view('/overview')).counts.registered,0);
  await pool.query("UPDATE deployments SET end_at=$1 WHERE node_id='ESC'",[new Date(+now + 1000)]);
  now = new Date(+now + 1000);
  assert.equal((await submit(action('reopened',true))).status(),404);
  assert.deepEqual((await view('/overview')).priority,[]);
  assert.ok((await view('/deployments')).deployments[0].closed);
  assert.equal((await view('/history?node=ESC')).observations.length,3);
}
