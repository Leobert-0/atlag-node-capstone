import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { encodeObservation } from 'atlag-telemetry-contract';
import { sha256 } from '../store.mjs';
import records from '../../contracts/fixtures/observations.json' with { type:'json' };

const columns = [
  'node_id','dep','site','closed','id','v','ts','measured_at','received_at','clock_trusted',
  'lat','lon','level_cm','level_pct','rate_cm15','blockage','conf','state','alert','alert_changed',
  'prior_alert','q','batt_v','charging','e_cycle_j','next_min','comm','degraded','captured_at',
  'evidence_reason','expires_at','evidence_ref','evidence_status','applied_version',
];

// Use an independent CSV reader so embedded returns, commas and quotes count
// as cell content. The integration suite already uses Python for the queue.
async function parseCsv(body) {
  const read = promisify(execFile)(process.env.PYTHON || 'python', ['-c',
    'import csv,io,json,sys; print(json.dumps(list(csv.reader(io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8", newline=""), strict=True))))'],
  { windowsHide:true, maxBuffer:4 * 1024 * 1024 });
  read.child.stdin.end(body);
  const { stdout } = await read;
  return JSON.parse(stdout);
}

export async function checkHistoryExport(t, { pool, addNode, observe, get }) {
  const node = 'REPORT';
  const from = '2026-11-03T00:00:00+08:00';
  const until = '2026-11-04T00:00:00+08:00';
  const start = Date.parse(from);
  const iso = ms => new Date(ms).toISOString().replace('.000Z','Z');
  const boundary = iso(start + 30_000_000);
  const oldSite = 'Old, "west"\r\nCanal · A';
  const newSite = '=Simulated inlet';
  await addNode(node);
  await pool.query('UPDATE deployments SET end_at=$2,site=$3 WHERE node_id=$1', [node,boundary,oldSite]);
  await pool.query(`INSERT INTO deployments SELECT node_id,'DEMO-B',$2,lat,lon,config_revision,
    roi_reference,datum_reference,mount_cm,reference_cm,end_at,NULL FROM deployments WHERE node_id=$1`,
  [node,newSite]);
  // Paired times straddle both 50-row browser pages and 250-row CSV chunks.
  // Reuse local record numbers after moving. Keep one guard on each side of the day.
  const samples = new Map([[498,records[2]], [499,records[3]], [501,records[3]], [752,records[4]], [753,records[5]]]);
  const rows = [];
  for (let i = -1; i <= 1003; i++) {
    const dep = i < 500 ? 'DEMO-A' : 'DEMO-B';
    const id = String(i < 500 ? i+2 : i-498).padStart(6, '0');
    const offset = i === -1 ? -1 : i === 1002 ? 86399 : i === 1003 ? 86400 : Math.floor(i/2)*120;
    const time = start + offset * 1000;
    const ts = i % 2 ? iso(time) : iso(time + 8*3600_000).replace('Z','+08:00');
    const sample = { ...(samples.get(i) ?? records[1]), node_id:node, dep, id, ts };
    if (i === 501) sample.q = [...sample.q,'CLOCK_UNCERTAIN'];
    rows.push({ sample, received:iso(time + 1000), revision:i % 2 ? 0 : null,
      digest:sha256(encodeObservation(sample)).toString('hex') });
  }
  const late = rows.find(r => r.sample.alert === 'WARNING');
  // Bulk-load validated synthetic observations, then use real HTTPS ingest
  // for the older deployment's missing Warning after the move.
  await pool.query(`INSERT INTO observations(node_id,dep,id,measured_at,received_at,payload,digest,applied_version)
    SELECT sample->>'node_id',sample->>'dep',sample->>'id',(sample->>'ts')::timestamptz,
      received,sample,decode(digest,'hex'),revision
    FROM jsonb_to_recordset($1) r(sample jsonb, received timestamptz, digest text, revision int)`,
  [JSON.stringify(rows.filter(r => r !== late))]);
  const base = '/v1/demo/history';
  const query = new URLSearchParams({ node, from, until });
  async function history(params) {
    const result = await get(base + '?' + params);
    assert.equal(result.status, 200);
    return result.json();
  }
  const previous = new URLSearchParams({ node, dep:'DEMO-A', limit:1 });
  assert.equal((await history(previous)).observations[0].prior_alert, null);
  late.received = '2026-11-04T00:02:00Z';
  await observe(node, late.sample, late.received);
  assert.equal((await history(previous)).observations[0].prior_alert, 'WARNING');

  await t.test('1,003 readings across a relocation match every exported field in measurement order', async () => {
    const params = new URLSearchParams(query);
    params.set('limit','50');
    const observations = [];
    const expected = rows.slice(1,-1).reverse();
    for (let page = 0; page < 21; page++) {
      const data = await history(params);
      assert.equal(data.observations.length, page === 20 ? 3 : 50);
      observations.push(...data.observations);
      if (page === 20) assert.equal(data.next_cursor,null);
      else {
        assert.ok(data.next_cursor);
        params.set('cursor',data.next_cursor);
      }
    }
    const csv = await get(base + '.csv?' + query);
    assert.equal(csv.status,200);
    assert.match(csv.headers['content-disposition'],/atlag-synthetic-history.csv/);
    const [header,...cells] = await parseCsv(csv.body);
    assert.deepEqual(header,columns);
    assert.equal(cells.length,expected.length);
    for (const [i, row] of observations.entries()) {
      const { sample, received, revision } = expected[i];
      for (const [key, value] of Object.entries(sample)) assert.deepEqual(row[key], value, i + ' ' + key);
      assert.equal(row.measured_at,new Date(sample.ts).toISOString());
      assert.equal(row.received_at,new Date(received).toISOString());
      assert.equal(row.applied_version,revision);
      assert.equal(row.clock_trusted,!sample.q.includes('CLOCK_UNCERTAIN'));
      assert.equal(row.closed,sample.dep === 'DEMO-A');
      assert.equal(row.site,row.closed ? oldSite : newSite);
      assert.deepEqual(cells[i], columns.map(key => {
        assert.ok(Object.hasOwn(row,key),key);
        if (key === 'site' && !row.closed) return "'" + newSite;
        if (key === 'q') return row.q.join('|');
        return String(row[key] ?? '');
      }), 'CSV row ' + i);
    }
    assert.deepEqual(observations.filter(r => r.alert_changed).reverse().map(r => [r.dep,r.prior_alert,r.alert]), [
      ['DEMO-A',null,'WARNING'], ['DEMO-A','WARNING','CRITICAL'],
      ['DEMO-B',null,'CRITICAL'], ['DEMO-B','CRITICAL',null],
    ]);
    const utc = new URLSearchParams({ node, from:iso(start), until:iso(Date.parse(until)) });
    assert.equal((await get(base + '.csv?' + utc)).body, csv.body);
    const old = await get(base + '.csv?' + query + '&dep=DEMO-A');
    assert.deepEqual((await parseCsv(old.body)).slice(1), cells.slice(-500));
    const none = await get(base + '.csv?' + query + '&dep=ABSENT');
    assert.deepEqual(await parseCsv(none.body), [columns]);
  });
  await t.test('invalid date ranges, unrepresentable times and pagination on export return 400', async () => {
    for (const params of [{from,until:from}, {from:until,until:from}, {from:'0000-01-01T00:00:00Z'},
      {until:'2026-11-03T23:59:60Z'}, {from:'2026-11-03T00:00:00+16:00'}, {until:'2026-11-03'}]) {
      for (const path of [base,base + '.csv']) {
        assert.equal((await get(path + '?' + new URLSearchParams(params))).status,400,JSON.stringify(params));
      }
    }
    const { next_cursor } = await history(query);
    const cursor = Buffer.from(JSON.stringify(['0000-01-01T00:00:00Z',node,'DEMO-A','000002'])).toString('base64url');
    assert.equal((await get(base + '?' + query + '&cursor=' + cursor)).status,400);
    for (const extra of ['limit=50','cursor=' + next_cursor,'node=PRIVATE']) {
      assert.equal((await get(base + '.csv?' + query + '&' + extra)).status,400);
    }
  });
}
