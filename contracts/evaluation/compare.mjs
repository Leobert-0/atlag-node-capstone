import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { encodeObservation, payloadLimit } from '../fixture-wire.mjs';
import samples from '../fixtures/observations.json' with { type: 'json' };
import { baseline, compareDesigns, criteria } from './designs.mjs';
import { costSummary, validReference } from './costs.mjs';

const metrics = {
  cost_php: ['NFR-16', 'Complete unit (PHP)', baseline.cost_php, 'cost-record'],
  performance: ['FR-01–17', 'Performance (1–5)', baseline.performance, 'review'],
  reliability: ['NFR-05–07', 'Reliability (1–5)', baseline.reliability, 'review'],
  load_wh_day: ['FR-11, NFR-08', 'Normal load including sleep (Wh/day)', baseline.load_wh_day],
  maintainability_scalability: ['NFR-14/15', 'Maintainability and scalability (1–5)', baseline.maintainability_scalability, 'review'],
  active_j: ['FR-11', 'Active cycle excluding standby (J)', 23.1],
  no_sun_hours: ['NFR-08', 'Normal operation without solar input (h)', 513.6],
  capture_inference_s: ['NFR-02', 'Capture and inference (s)', 6],
  lte_session_s: ['FR-08', 'LTE session (s)', 25],
  wake_receipt_s: ['FR-08/12', 'Wake to backend receipt (s)', 31],
  telemetry_bytes: ['NFR-09', 'Normal telemetry body (bytes)', 215],
  telemetry_max_bytes: ['NFR-09', 'Largest telemetry body (bytes)', null],
  jpeg_max_bytes: ['NFR-09', 'Largest event JPEG (bytes)', null],
  inference_max_s: ['NFR-02', 'Longest single inference (s)', null],
  alert_max_s: ['NFR-04', 'Longest eligible calculation to display (s)', null],
  monthly_bytes: ['NFR-09', 'Total modem traffic per node (bytes/month)', null],
};

function checkedEntries(entries) {
  if (!Array.isArray(entries)) throw Error('Expected an array of evidence entries');
  const byKey = new Map();
  const fields = ['metric', 'value', 'source', 'date', 'ref', 'n'];
  for (const row of entries) {
    if (!row || !fields.every(key => Object.hasOwn(row, key)) || Object.keys(row).length !== fields.length) {
      throw Error('Each entry needs exactly ' + fields.join(', '));
    }
    const { metric, value, source, date, ref, n } = row;
    if (typeof metric !== 'string' || !Object.hasOwn(metrics, metric) || byKey.has(metric)) {
      throw Error('Unknown or repeated metric');
    }
    const kind = metrics[metric][3];
    const sources = kind ? [kind] : ['bench', 'field'];
    if (source !== 'synthetic' && !sources.includes(source)) throw Error('Invalid source for ' + metric);
    if (!validReference(date, ref) ||
        !Number.isSafeInteger(n) || n < 1) throw Error('Invalid ref, date or sample count for ' + metric);
    if (!Number.isFinite(value) || value < 0 ||
        (value === 0 && !['no_sun_hours', 'monthly_bytes'].includes(metric)) ||
        (metric.endsWith('_bytes') && !Number.isSafeInteger(value)) ||
        (kind === 'review' && (!Number.isInteger(value) || value > 5))) {
      throw Error('Invalid value for ' + metric);
    }
    byKey.set(metric, row);
  }
  if (entries.some(row => row.source === 'synthetic') && entries.some(row => row.source !== 'synthetic')) {
    throw Error('Keep synthetic and actual inputs in separate reports');
  }
  if (byKey.get('telemetry_bytes')?.value > byKey.get('telemetry_max_bytes')?.value) {
    throw Error('Normal record exceeds the reported maximum');
  }
  return byKey;
}

const monthLimit = 50_000_000;
const maxJpeg = 40_000;
const targets = {
  cost_php: [6000, 10000],
  no_sun_hours: [72, Infinity],
  inference_max_s: [0, 3],
  alert_max_s: [0, 60],
  telemetry_max_bytes: [0, payloadLimit],
  jpeg_max_bytes: [0, maxJpeg],
  monthly_bytes: [0, monthLimit],
};

function targetCheck(key, row) {
  if (!targets[key]) return '—';
  const [min, max] = targets[key];
  const range = !min ? '≤' + max : max === Infinity ? '≥' + min : min + '–' + max;
  if (!row) return range;
  return range + (row.value < min || row.value > max ? ' (outside)' : ' (within)');
}

export function traffic(bytes, minutes, events) {
  const records = 30 * 24 * 60 / minutes;
  const telemetry = records * bytes;
  const remaining = monthLimit - telemetry - events * maxJpeg;
  return { records, telemetry, remaining };
}

function projections() {
  const sizes = samples.map(row => Buffer.byteLength(encodeObservation(row)));
  const jpeg = statSync(new URL('../../dashboard/public/evidence-demo.jpg', import.meta.url)).size;
  const largest = Math.max(...sizes);
  const normal = samples.find(row => row.state === 'NORMAL');
  const rows = [
    ['Table 3.8', 215, 15], ['Normal fixture', Buffer.byteLength(encodeObservation(normal)), 15],
    ['Largest fixture', largest, 15],
    ...[15, 5, 2].map(minutes => ['Wire limit', payloadLimit, minutes]),
  ];
  return [
    '## NFR-09 · Synthetic payloads and 30-day projections',
    '',
    `The ${sizes.length} compact v1 samples span ${Math.min(...sizes)}–${largest} bytes. The generated JPEG is ${jpeg.toLocaleString('en-US')} bytes. Table 3.8 assumes 215 bytes per record.`,
    '',
    'Each row projects a fixed cadence for one node. The last column subtracts telemetry and 1,200 images of 40,000 bytes each from 50,000,000 bytes. A negative balance exceeds the budget even before headers, replies, TLS and retries.',
    '',
    '| Basis | Bytes/record | Interval (min) | Records | Telemetry (MB) | Balance (bytes) |',
    '|---|---:|---:|---:|---:|---:|',
    ...rows.map(([label, bytes, minutes]) => {
      const { records, telemetry, remaining } = traffic(bytes, minutes, 1200);
      return `| ${label} | ${bytes} | ${minutes} | ${records} | ${(telemetry / 1e6).toFixed(4)} | ${remaining.toLocaleString('en-US')} |`;
    }),
    '',
    'Use measured modem totals to evaluate the monthly target. The 1,200 images are a stress assumption, beyond what some event patterns would trigger.',
  ];
}

function ranking(values) {
  const { main, runs, normalized } = compareDesigns(values);
  return [
    'Weights follow cost, performance, reliability, daily load, then maintainability and scalability. The two resource scores use the lowest value divided by each design’s value. Ratings use the team’s Table 3.13 score divided by five. Round each ratio to two decimals before weighting.',
    '',
    '| Normalized score | D1 | D2 | D3 |',
    '|---|---:|---:|---:|',
    ...criteria.map((key, i) => `| ${metrics[key][1]} | ${normalized.map(row => (row[i] / 100).toFixed(2)).join(' | ')} |`),
    '',
    '| Run | Weights | D1 | D2 | D3 | Ranking | Lead |',
    '|---|---|---:|---:|---:|---|---:|',
    ...[main, ...runs].map(({ weights, totals, ranking, margin }, i) =>
      `| ${i ? i + ' / 40 pts' : 'Main / 100 pts'} | ${weights.join('–')} | ${totals.map(n => n.toFixed(2)).join(' | ')} | ${ranking} | ${margin.toFixed(2)} |`),
  ];
}

export function report(entries = [], costs) {
  const byKey = checkedEntries(entries);
  const summary = costs === undefined ? null : costSummary(costs);
  if (summary) {
    if (byKey.has('cost_php')) throw Error('Use either cost_php or an itemized cost file');
    if (entries.some(row => (row.source === 'synthetic') !== (costs.source === 'synthetic'))) {
      throw Error('Keep synthetic costs and actual evidence separate');
    }
    if (summary.unit !== null) {
      const items = Object.values(costs.unit);
      const date = items.map(row => row.date).sort().at(-1);
      const ref = items.some(row => row.basis === 'quote') ? 'includes-quotes' : 'receipts';
      byKey.set('cost_php', { value: summary.unit, source: costs.source, date, ref, n: 1 });
    }
  }
  const adjusted = criteria.some(key => byKey.has(key));
  const rows = Object.entries(metrics).map(([key, [ids, label, plan]]) => {
    const row = byKey.get(key);
    const evidence = row ? `${row.source}, ${row.date}, ${row.ref}, n=${row.n}` : 'Open';
    const delta = row && plan !== null ? Number((row.value - plan).toFixed(6)) : '—';
    return `| ${ids} | ${label} | ${plan ?? '—'} | ${row?.value ?? '—'} | ${delta} | ${targetCheck(key, row)} | ${evidence} |`;
  });
  return [
    '# Chapter 3 comparison for Design 3',
    '',
    entries[0]?.source === 'synthetic' || costs?.source === 'synthetic' ? '**Synthetic exercise only.** All supplied values are simulated.' :
      !entries.length && !summary ? '**Open.** No prototype measurements or revised team ratings have been supplied.' :
        '**Provisional.** Supplied evidence needs review against the validation plan.',
    '',
    '## Planning estimates and supplied evidence',
    '',
    'Tables 3.3–3.6, 3.8 and 3.14 give planning values. Differences are supplied values minus estimates. A dash means no comparable value.',
    '',
    '| Requirement | Metric | Plan | Supplied | Difference | Provisional target | Evidence |',
    '|---|---|---:|---:|---:|---|---|',
    ...rows,
    '',
    'The target column checks individual numbers only. Review recurring costs separately from the PHP 8,000 midpoint. The 21.4-day autonomy estimate becomes 513.6 hours. An ongoing trial gives a lower bound only.',
    '',
    'Time individual inference separately from capture. For Warning and Critical, time calculation to first display separately from wake to backend receipt. The 23.1 J active estimate excludes standby. The synthetic calibration trace includes sleep in its 23.1 J total.',
    '',
    ...(summary?.lines ?? []),
    ...projections(),
    '',
    '## Published assumptions · Tables 3.12–3.16 and 3.19–3.22',
    '',
    'Design 3 leads the main comparison and nine of ten sensitivity runs. In run 5, Design 1 leads by 0.34 points out of 40.',
    '',
    ...ranking(),
    ...(adjusted ? [
      '',
      '## Revised scenario · Design 3',
      '',
      `Replaced ${criteria.filter(key => byKey.has(key)).join(', ')}. All remaining values, including Designs 1 and 2, retain the paper’s estimates. A ranking cannot establish requirement acceptance.`,
      '',
      ...ranking(Object.fromEntries([...byKey].map(([key, row]) => [key, row.value]))),
    ] : []),
    '',
  ].join('\n');
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: {
      input: { type: 'string' }, costs: { type: 'string' }, output: { type: 'string' },
    } });
    const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
    const markdown = report(values.input ? read(values.input) : [], values.costs ? read(values.costs) : undefined);
    if (values.output) writeFileSync(values.output, markdown, { flag: 'wx' });
    else process.stdout.write(markdown);
  } catch (error) {
    console.error('Comparison failed:', error.message);
    process.exitCode = 1;
  }
}
