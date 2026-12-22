import assert from 'node:assert/strict';
import https from 'node:https';
import { Pool } from 'pg';
import { randomBytes } from 'node:crypto';
import { registerDemo } from '../demo-registry.mjs';
import { createApp } from '../app.mjs';
import { recordHealth } from '../health-scheduler.mjs';
import { changeHold, purgeExpired } from '../demo-retention.mjs';
import { checkHistoryBrowser } from './dashboard-browser.mjs';
import { checkHistoryExport } from './history-export.mjs';
import { checkOperatorAccess } from './operator-access.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import records from '../../contracts/fixtures/observations.json' with { type: 'json' };
import delivery from '../../contracts/fixtures/delivery.json' with { type: 'json' };
import reports from '../../contracts/fixtures/evidence-status.json' with { type: 'json' };

const iso = stamp => new Date(stamp).toISOString();

// Each scenario has its own node. Writes pass through the same service as the queue.
// Only the test database owner sets receipt times to replay the shared timelines.
export async function checkDemoReads(t, { pool, put, tokens, tls, listen, ingestPool, ingestServer, directory }) {
  await pool.query(`CREATE ROLE fixture_demo;
    GRANT SELECT ON demo_deployments,demo_observations,demo_alert_transitions,demo_evidence TO fixture_demo;
    GRANT SELECT,INSERT ON demo_health_events TO fixture_demo`);
  const reader = new Pool({ ...pool.options, password: pool.options.password, options: '-c role=fixture_demo' });
  let now = new Date(records[0].ts);
  const server = https.createServer(tls, createApp(ingestPool, { demoPool: reader, clock: () => now }));
  await listen(server);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await reader.end();
  });
  function get(path, target = server) {
    return new Promise((resolve, reject) => {
      const req = https.get({ host: '127.0.0.1', port: target.address().port, ca: tls.cert, path, agent: false }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { body += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, body,
          json: () => JSON.parse(body), headers: res.headers }));
      });
      req.on('error', reject);
    });
  }
  async function addNode(node) {
    tokens[node] = randomBytes(32).toString('base64url');
    await registerDemo(pool, node, tokens[node]);
  }
  async function observe(node, sample, received = sample.ts, { upload_plan, queued_readings } = {}) {
    const record = { ...sample, node_id: node };
    const headers = {};
    if (upload_plan !== undefined) headers['X-Upload-Plan'] = upload_plan;
    if (queued_readings !== undefined) headers['X-Queued-Readings'] = queued_readings;
    const reply = await put(record, { headers });
    assert.equal(reply.status, 200);
    assert.deepEqual([reply.body.upload_plan, reply.body.queued_readings], [upload_plan, queued_readings]);
    await pool.query('UPDATE observations SET received_at=$4 WHERE node_id=$1 AND dep=$2 AND id=$3',
      [node, record.dep, record.id, received]);
    await pool.query('UPDATE nodes SET last_contact_at=$2 WHERE node_id=$1', [node, received]);
  }
  async function snapshot() {
    const reply = await get('/v1/demo/overview');
    assert.equal(reply.status, 200, reply.body);
    return reply.json();
  }
  await t.test('shared receipt timelines distinguish silence from reading age, including equality', async () => {
    for (const [i, scenario] of delivery.entries()) {
      const node = 'TIME-' + i;
      await addNode(node);
      for (const r of scenario.receipts) {
        await observe(node, { ...records.find(o => o.id === r.id), ...r.sample }, r.received_at, r);
      }
      now = new Date(scenario.as_of);
      const site = (await snapshot()).deployments.find(s => s.node_id === node);
      assert.deepEqual([site.latest.id,site.contact,site.reading,site.last_contact_at],
        [scenario.expected.latest_id,scenario.expected.contact,scenario.expected.reading,iso(scenario.expected.last_contact_at)]);
      const latest = scenario.receipts.find(r => r.id === scenario.expected.latest_id);
      assert.deepEqual([site.upload_plan,site.queued_readings], [latest.upload_plan ?? null,latest.queued_readings ?? null]);
      assert.equal(site.expected_interval_min, site.latest.next_min);
      assert.equal(site.expected_upload_min, 'expected_upload_min' in scenario.expected
        ? scenario.expected.expected_upload_min : site.expected_interval_min);
      if (site.reading === 'STALE' || site.contact === 'SUSPENDED') assert.equal(site.current_condition, null);
      if (site.contact === 'SUSPENDED') assert.equal(site.held_alert, 'CRITICAL');
    }
  });
  await t.test('delivery metadata is bounded, telemetry-only and immutable on retry', async () => {
    await addNode('PLAN');
    const record = { ...records[1], node_id:'PLAN' };
    for (const headers of [
      { 'X-Upload-Plan':'UNKNOWN' }, { 'X-Upload-Plan':'BATCH_2' }, { 'X-Upload-Plan':'SUSPENDED' },
      ...['-1','01','1.2','2147483648'].map(value => ({ 'X-Queued-Readings':value })),
    ]) assert.equal((await put(record,{headers})).status,400);
    const headers = { 'X-Upload-Plan':'EACH', 'X-Queued-Readings':0 };
    assert.equal((await put(record,{ headers,part:'evidence-status',body:JSON.stringify(reports.noPhoto) })).status,400);
    const accepted = await put(record,{headers});
    assert.equal(accepted.status,200);
    assert.deepEqual(await put(record,{headers}),accepted);
    assert.equal((await put(record)).status,409);
    assert.equal((await put(record,{headers:{ ...headers,'X-Queued-Readings':1 }})).status,409);
  });
  await t.test('scheduler records exact stale/offline boundaries once, then backlog and fresh recovery', async () => {
    const node = 'HEALTH';
    await addNode(node);
    const start = Date.parse(records[1].ts);
    const check = async seconds => {
      now = new Date(start + seconds * 1000);
      await recordHealth(reader, () => now);
    };
    await check(-1);
    await observe(node, records[1]);
    for (const sec of [0,2249,2250,2251,5399,5400]) await check(sec);
    await Promise.all([check(5401),check(5401)]);
    await observe(node, records[0], new Date(start + 5500_000).toISOString());
    await check(5500);
    const fresh = { ...records[1], id: 'new', ts: '2026-11-03T11:32:00+08:00' };
    await observe(node, fresh);
    await check(5520);
    const events = await pool.query('SELECT contact,reading,checked_at FROM demo_health_events WHERE node_id=$1 ORDER BY checked_at', [node]);
    assert.deepEqual(events.rows.map(r => [r.contact,r.reading,(r.checked_at - start)/1000]), [
      ['NEVER_SEEN','UNAVAILABLE',-1], ['ONLINE','FRESH',0], ['STALE','STALE',2250],
      ['OFFLINE','STALE',5400], ['ONLINE','STALE',5500], ['ONLINE','FRESH',5520],
    ]);
  });
  await t.test('open episodes keep their original start across escalation and faults; equal severities rank by duration', async () => {
    for (const node of ['EARLY','LATER','UNCERT','NEW']) await addNode(node);
    for (const r of records.slice(2,5)) await observe('EARLY', r);
    await observe('LATER', records[3]);
    await observe('UNCERT', { ...records[1], q: ['CLOCK_UNCERTAIN'] });
    now = new Date(records[4].ts);
    const data = await snapshot();
    const early = data.deployments.find(s => s.node_id === 'EARLY');
    assert.deepEqual([early.current_condition,early.held_alert,early.opened_at,early.open_seconds,early.last_valid_state],
      ['UNDETERMINED','CRITICAL',iso(records[2].ts),600,'CRITICAL']);
    const ranked = data.priority.map(r => r.node_id);
    assert.ok(ranked.includes('EARLY') && ranked.includes('LATER') && ranked.indexOf('EARLY') < ranked.indexOf('LATER'));
    const unknown = data.deployments.find(s => s.node_id === 'UNCERT');
    assert.deepEqual([unknown.latest,unknown.contact,unknown.reading,unknown.last_received_flags],
      [null,'ONLINE','UNAVAILABLE',['CLOCK_UNCERTAIN']]);
    assert.equal(data.deployments.find(s => s.node_id === 'NEW').contact, 'NEVER_SEEN');
    assert.ok(data.health.some(s => s.node_id === 'EARLY'));
    // Close, then reopen. A prior episode must not extend the new duration.
    await observe('EARLY', { ...records[1], id: 'clear', ts: '2026-11-03T11:00:00+08:00' });
    const reopened = { ...records[2], id: 'reopen', ts: '2026-11-03T11:15:00+08:00' };
    await observe('EARLY', reopened);
    now = new Date(reopened.ts);
    assert.equal((await snapshot()).deployments.find(s => s.node_id === 'EARLY').opened_at, iso(reopened.ts));
  });
  await t.test('history keeps retired deployments, scoped identities, missing measurements, and ordered transitions in JSON and CSV', async () => {
    const node = 'ARCHIVE';
    await addNode(node);
    for (const i of [3,2,4]) await observe(node, records[i], records[5].ts);
    await pool.query('UPDATE deployments SET end_at=$2,site=$3 WHERE node_id=$1', [node, records[5].ts, 'Old, "west"']);
    await pool.query(`INSERT INTO deployments SELECT node_id,'DEMO-B','New site',lat,lon,config_revision,
      roi_reference,datum_reference,mount_cm,reference_cm,end_at,NULL FROM deployments WHERE node_id=$1 AND dep='DEMO-A'`, [node]);
    await observe(node, { ...records[1], id: records[3].id, dep: 'DEMO-B', ts: records[5].ts });
    now = new Date(records[5].ts);
    const sites = (await snapshot()).deployments.filter(s => s.node_id === node);
    assert.deepEqual(sites.map(s => [s.dep,s.held_alert]), [['DEMO-B',null]]);
    const base = '/v1/demo/history?node=ARCHIVE&limit=2';
    const page = (await get(base)).json();
    const next = (await get(base + '&cursor=' + page.next_cursor)).json();
    assert.ok(page.next_cursor);
    assert.equal(next.next_cursor, null);
    const all = [...page.observations,...next.observations];
    assert.deepEqual(all.map(r => [r.dep,r.id,r.closed]), [['DEMO-B','000004',false],['DEMO-A','000005',true],
      ['DEMO-A','000004',true],['DEMO-A','000003',true]]);
    assert.deepEqual([all[1].level_cm,all[1].alert_changed,all[2].prior_alert], [null,false,'WARNING']);
    const filter = '?node=ARCHIVE&dep=DEMO-A&from=' + encodeURIComponent(records[3].ts) +
      '&until=' + encodeURIComponent(records[5].ts);
    const json = (await get('/v1/demo/history' + filter)).json().observations;
    const csv = await get('/v1/demo/history.csv' + filter);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.deepEqual(json.map(r => r.id), ['000005','000004']);
    assert.match(csv.body, /"Old, ""west"""/);
    assert.ok(csv.body.indexOf('"000005"') < csv.body.indexOf('"000004"'));
    assert.equal(csv.body.trimEnd().split('\r\n').length, 3);
    for (const q of ['limit=0','cursor=wrong','from=yesterday','dep=DEMO-A&dep=DEMO-B','source=field']) {
      assert.equal((await get('/v1/demo/history?' + q)).status, 400);
    }
  });
  await t.test('CSV exports every page once when measurements share the same timestamp', async () => {
    const node = 'PAGES';
    await addNode(node);
    const ids = Array.from({ length: 251 }, (_, index) => String(index + 1).padStart(6, '0'));
    // Use equal timestamps to force the record ID tie-break at the default 250-row boundary.
    for (const id of ids) {
      assert.equal((await put({ ...records[1], node_id: node, id })).status, 200);
    }
    const first = (await get('/v1/demo/history?node=PAGES')).json();
    const second = (await get('/v1/demo/history?node=PAGES&cursor=' + first.next_cursor)).json();
    assert.equal(first.observations.length, 250);
    assert.equal(second.next_cursor, null);
    const expected = [...ids].reverse();
    assert.deepEqual([...first.observations,...second.observations].map(r => r.id), expected);
    const csv = await get('/v1/demo/history.csv?node=PAGES');
    const [header, ...lines] = csv.body.trimEnd().split('\r\n');
    assert.ok(header.startsWith('node_id,dep,'));
    assert.deepEqual(lines.map(line => line.split(',')[4].slice(1,-1)), expected);
  });
  await t.test('field installations and image bytes stay private; evidence has its own clock and expiry', async () => {
    await addNode('PRIVATE');
    await pool.query("UPDATE nodes SET simulated=false WHERE node_id='PRIVATE'");
    await observe('PRIVATE', records[2]);
    assert.equal((await get('/v1/demo/overview', ingestServer)).status, 404);
    assert.ok(!(await snapshot()).deployments.some(s => s.node_id === 'PRIVATE'));
    assert.deepEqual((await get('/v1/demo/history?node=PRIVATE')).json().observations, []);
    assert.equal((await get('/v1/demo/history.csv?node=PRIVATE')).body.trim().split('\r\n').length, 1);
    await assert.rejects(reader.query('SELECT jpeg FROM event_evidence'), { code: '42501' });
    await assert.rejects(reader.query('SELECT token_hash FROM nodes'), { code: '42501' });
    const node = 'PHOTO';
    await addNode(node);
    const sample = { ...records[2], q: [], blockage: 'PARTIAL', conf: 0.92 };
    await observe(node, sample);
    const captured = '2026-11-03T10:14:58+08:00';
    const jpeg = await readFile(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url));
    assert.equal((await put({ ...sample, node_id: node }, { part:'evidence', body:jpeg,
      headers:{ 'Content-Type':'image/jpeg','X-Captured-At':captured,'X-Event-Reason':'NEW_ALERT' } })).status, 200);
    await pool.query('UPDATE event_evidence SET received_at=$1 WHERE node_id=$2', [records[3].ts,node]);
    await observe(node, records[4]);
    now = new Date(records[4].ts);
    const ev = (await snapshot()).deployments.find(s => s.node_id === node).evidence;
    assert.deepEqual([ev.status,ev.captured_at,ev.record_id], ['AVAILABLE',iso(captured),sample.id]);
    assert.ok(ev.ref);
    now = new Date(ev.expires_at);
    const expired = (await snapshot()).deployments.find(s => s.node_id === node).evidence;
    assert.deepEqual([expired.status,expired.ref], ['EXPIRED',null]);
    const observation = (await get('/v1/demo/history?node=PHOTO')).json().observations.find(o => o.id === sample.id);
    assert.equal(observation.evidence_ref, null);
  });
  now = new Date(delivery[2].as_of);
  await t.test('active detail isolates ten nodes, bounded trusted samples, transitions and dated evidence', async () => {
    // The scale suite used wall-clock receipts. Bring its arrivals onto the shared replay clock.
    await pool.query("UPDATE observations SET received_at=measured_at WHERE node_id LIKE 'LOAD-%'");
    await pool.query("UPDATE nodes n SET last_contact_at=(SELECT max(received_at) FROM observations o WHERE n.node_id=o.node_id) WHERE n.node_id LIKE 'LOAD-%'");
    const active = (await snapshot()).deployments.filter(s => s.node_id.startsWith('LOAD-'));
    assert.equal(active.length, 10);
    for (const site of active) {
      const detail = (await get('/v1/demo/deployments/' + site.node_id + '/' + site.dep)).json();
      const { state_since, ...projection } = detail.deployment;
      assert.deepEqual(projection, site);
      assert.equal(state_since, site.measured_at);
      assert.equal(detail.samples.length, 1);
      assert.equal(detail.samples[0].node_id, site.node_id);
    }
    for (const path of ['PRIVATE/DEMO-A','ARCHIVE/DEMO-A','LOAD-0/DEMO-A','MISSING/DEMO-A']) {
      assert.equal((await get('/v1/demo/deployments/' + path)).status, 404);
    }
    const photo = (await get('/v1/demo/deployments/PHOTO/DEMO-A')).json();
    assert.equal(photo.deployment.evidence.status, 'AVAILABLE');
    assert.equal(photo.deployment.evidence_status, 'UNKNOWN');
    assert.deepEqual([photo.deployment.evidence.blockage, photo.deployment.evidence.conf], ['PARTIAL', 0.92]);
    assert.ok(Date.parse(photo.deployment.evidence.captured_at) < Date.parse(photo.samples.at(-1).ts));
    assert.deepEqual(photo.transitions.map(e => e.alert), ['WARNING','CRITICAL']);
    const uncertain = (await get('/v1/demo/deployments/UNCERT/DEMO-A')).json();
    assert.deepEqual(uncertain.samples, []);
    await pool.query("UPDATE observations SET received_at=measured_at WHERE node_id='PAGES'");
    const paged = (await get('/v1/demo/deployments/PAGES/DEMO-A')).json();
    assert.equal(paged.samples.length, 50);
    assert.deepEqual([paged.samples[0].id, paged.samples.at(-1).id], ['000202','000251']);
  });
  if (process.env.ATLAG_BROWSER_CHECK === '1') {
    await t.test('database monitoring and history render on desktop and phone and refresh after reconnect', async () => {
      async function recover(fresh) {
        if (fresh) await observe('TIME-1', { ...records[1], id: 'fresh', ts: now.toISOString().replace('.000Z','Z') });
        else await observe('TIME-1', records[0], now.toISOString());
      }
      await checkHistoryBrowser('https://127.0.0.1:' + server.address().port, join(directory, 'cert.pem'), listen, directory, recover);
    });
  }
  await t.test('operator access', sub => checkOperatorAccess(sub, {
    pool, ingestPool, tls, listen, directory, addNode, observe, records,
  }));
  await t.test('simulated evidence expires at capture plus 720 hours and survives only active incident holds', async () => {
    const sample = { ...records[2], q: [], blockage: 'PARTIAL', conf: .92 };
    const options = { part: 'evidence', body: Buffer.from([255,216,255,217]), headers: {
      'Content-Type':'image/jpeg', 'X-Captured-At':sample.ts, 'X-Event-Reason':'NEW_ALERT',
    } };
    const create = async node => {
      await observe(node, sample);
      const ack = await put({ ...sample, node_id: node }, options);
      assert.equal(ack.status, 200);
      await pool.query('UPDATE event_evidence SET received_at=$2 WHERE node_id=$1', [node, sample.ts]);
      const result = await pool.query('SELECT evidence_ref FROM event_evidence WHERE node_id=$1', [node]);
      return { ref: result.rows[0].evidence_ref, ack };
    };
    for (const node of ['HOLD','EXPIRE','FIELD']) await addNode(node);
    const held = await create('HOLD');
    const expired = await create('EXPIRE');
    const field = await create('FIELD');
    await pool.query("UPDATE nodes SET simulated=false WHERE node_id='FIELD'");
    const end = new Date(Date.parse(sample.ts) + 720 * 3600_000);
    const before = new Date(end.getTime() - 1);
    assert.equal(await purgeExpired(pool, before, expired.ref), 0);
    assert.equal(await changeHold(pool, 'hold', field.ref, 'case-1', before), 0);
    assert.deepEqual((await Promise.all([1,2].map(() => changeHold(pool, 'hold', held.ref, 'case-1', before)))).sort(), [0,1]);
    assert.equal(await changeHold(pool, 'hold', held.ref, 'case-2', before), 1);
    assert.equal(await changeHold(pool, 'hold', expired.ref, 'late', end), 0);
    assert.equal(await purgeExpired(pool, end, expired.ref), 1);
    await purgeExpired(pool, end);
    now = end;
    const detail = (await get('/v1/demo/deployments/HOLD/DEMO-A')).json().deployment;
    assert.deepEqual([detail.evidence.status, detail.evidence.ref], ['EXPIRED', null]);
    assert.equal(await changeHold(pool, 'release', held.ref, 'case-1', end), 1);
    const bytes = async ref => (await pool.query('SELECT jpeg FROM event_evidence WHERE evidence_ref=$1', [ref])).rows[0].jpeg;
    assert.deepEqual(await bytes(held.ref), options.body);
    assert.equal(await changeHold(pool, 'release', held.ref, 'case-2', end), 1);
    assert.equal(await changeHold(pool, 'release', held.ref, 'case-2', end), 0);
    assert.deepEqual(await put({ ...sample, node_id: 'HOLD' }, options), held.ack);
    assert.equal(await bytes(held.ref), null);
    assert.equal(await bytes(expired.ref), null);
    assert.deepEqual(await bytes(field.ref), options.body);
    const audit = await pool.query('SELECT action,incident FROM evidence_retention_events WHERE evidence_ref=$1 ORDER BY event_id', [held.ref]);
    assert.deepEqual(audit.rows.map(r => [r.action,r.incident]), [
      ['hold','case-1'],['hold','case-2'],['release','case-1'],['release','case-2'],['purge',null],
    ]);
    await assert.rejects(reader.query('SELECT * FROM evidence_retention_events'), { code:'42501' });
  });
  await t.test('evidence reports survive lost receipts, failure, late success and expiry', async () => {
    const node = 'UPLOAD';
    await addNode(node);
    const record = { ...records[2], node_id: node, q: [], blockage: 'PARTIAL', conf: .91,
      ts: new Date(Date.now() - 60000).toISOString().replace(/\.\d+Z$/, 'Z') };
    const part = 'evidence-status';
    const report = (value, target = record) => put(target, { part, body: JSON.stringify(value) });
    const detail = async () => (await get('/v1/demo/deployments/UPLOAD/DEMO-A')).json().deployment;
    const check = async status => {
      now = new Date(Date.now() + 1000);
      const site = await detail();
      assert.equal(site.evidence_status, status);
      assert.equal(site.held_alert, 'WARNING');
      assert.equal(site.latest.id, record.id);
      const history = (await get('/v1/demo/history?node=UPLOAD')).json().observations;
      assert.equal(history[0].evidence_status, status);
      assert.ok((await get('/v1/demo/history.csv?node=UPLOAD')).body.trimEnd().endsWith('"' + status + '",'));
    };
    assert.equal((await report(reports.expected)).status, 424);
    const telemetry = JSON.stringify(record).padEnd(512);
    assert.equal((await put(record, { body:telemetry + ' ' })).status, 413);
    assert.equal((await put(record, { body:telemetry })).status, 200);
    await check('UNKNOWN');
    assert.equal((await put(record, { part, body:' '.repeat(33) })).status, 413);
    assert.equal((await put(record, { part, body:'{}', token:tokens.QUEUE })).status, 401);
    assert.equal((await report({ v:1, status:'AVAILABLE' })).status, 400);
    assert.equal((await report(reports.expected, records[2])).status, 400);
    const pending = await report(reports.expected);
    assert.equal(pending.status, 200);
    assert.equal(pending.body.part, part);
    assert.deepEqual(await report(reports.expected), pending);
    assert.equal((await report({ status:'PENDING', v:1 })).status, 409);
    assert.equal((await report(reports.noPhoto)).status, 409);
    const image = { part:'evidence', headers:{ 'Content-Type':'image/jpeg',
      'X-Captured-At':record.ts, 'X-Event-Reason':'NEW_ALERT' }, body:Buffer.alloc(40000) };
    image.body.writeUInt16BE(0xffd8);
    image.body.writeUInt16BE(0xffd9, 39998);
    assert.equal((await put(record, { ...image, body:image.body.subarray(0, 200) })).status, 400);
    await check('PENDING');
    const failure = await report(reports.abandoned);
    assert.equal(failure.status, 200);
    assert.deepEqual(await report(reports.expected), pending);
    await check('FAILED');
    const success = await put(record, image);
    assert.equal(success.status, 200);
    assert.deepEqual(await report(reports.abandoned), failure);
    await check('AVAILABLE');
    // Replay the read clock before the JPEG receipt. Later receipts must not
    // appear in either the detail projection or the historical export.
    const { rows: [receipt] } = await pool.query(
      "SELECT received_at FROM evidence_reports WHERE node_id=$1 AND status='FAILED'", [node]);
    now = new Date(receipt.received_at.getTime() + 1);
    assert.equal((await detail()).evidence_status, 'FAILED');
    const past = (await get('/v1/demo/history?node=UPLOAD')).json().observations[0];
    assert.deepEqual([past.evidence_status, past.evidence_ref], ['FAILED', null]);
    now = new Date(Date.now() + 1000);
    const { evidence } = await detail();
    assert.equal(evidence.record_id, record.id);
    now = new Date(evidence.expires_at);
    assert.equal(await purgeExpired(pool, now, evidence.ref), 1);
    assert.deepEqual(await put(record, image), success);
    assert.equal((await detail()).evidence_status, 'EXPIRED');
    assert.equal((await detail()).evidence.ref, null);
    assert.equal((await pool.query('SELECT * FROM evidence_reports WHERE node_id=$1', [node])).rowCount, 2);
    await assert.rejects(reader.query('SELECT * FROM evidence_reports'), { code:'42501' });

    const other = { ...record, id:'other' };
    await observe(node, other);
    const noPhoto = { part, body:JSON.stringify(reports.noPhoto).padEnd(32) };
    const none = await put(other, noPhoto);
    assert.equal(none.status, 200);
    assert.deepEqual(await put(other, noPhoto), none);
    assert.equal((await put(other, image)).status, 409);
    assert.equal((await detail()).evidence_status, 'UNAVAILABLE');
    const race = { ...record, id:'race' };
    await observe(node, race);
    const competing = await Promise.all([report(reports.noPhoto, race), put(race, image)]);
    assert.deepEqual(competing.map(r => r.status).sort(), [200,409]);
  });
  now = new Date('2026-11-05T00:00:00+08:00');
  await t.test('SW-08 History and CSV', sub => checkHistoryExport(sub, { pool, addNode, observe, get }));
}
