// Facilitator's terminal only. Keep the participant's High water view unchanged.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const task = 'officer-high-water-v1';
const sites = ['Canal inlet', 'West crossing', 'Meadow culvert', 'East outfall', 'Other', 'No answer'];
const states = ['Normal', 'Maintenance Alert', 'Warning', 'Critical', 'Undetermined', 'Other', 'No answer'];

function validateSetup({ source, code, device, viewport }) {
  if (!['synthetic', 'participant'].includes(source) ||
      typeof code !== 'string' || !/^P[0-9]{3,6}$/.test(code) ||
      !['desktop', 'phone'].includes(device) ||
      typeof viewport !== 'string' || !/^[1-9]\d{1,4}x[1-9]\d{1,4}$/.test(viewport)) {
    throw Error('Expected synthetic or participant, an anonymous code like P001, desktop or phone and a viewport like 390x900');
  }
}

export function summarize(rows, source) {
  const seen = new Set();
  const attempts = rows.map(row => {
    validateSetup(row);
    if (row.source !== source || row.task !== task || seen.has(row.code)) {
      throw Error('Mixed sources, different task or repeated first-use code');
    }
    seen.add(row.code);
    const { code, device, viewport, started_at, elapsed_ms, site, state, assisted } = row;
    if (typeof started_at !== 'string' || !Number.isFinite(Date.parse(started_at)) ||
        new Date(started_at).toISOString() !== started_at ||
        !Number.isSafeInteger(elapsed_ms) || elapsed_ms < 1 ||
        !sites.includes(site) || !states.includes(state) || typeof assisted !== 'boolean') {
      throw Error('Invalid attempt for ' + code);
    }
    const correct = site === 'Canal inlet' && state === 'Critical';
    const timely = elapsed_ms <= 30000;
    return { code, device, viewport, started_at, seconds: elapsed_ms / 1000, site, state,
      assisted, correct, within_30s: timely, correct_within_30s: correct && timely };
  });
  function counts(group) {
    const correct = group.filter(row => row.correct_within_30s);
    return { attempts: group.length, correct_within_30s: correct.length,
      unassisted_correct_within_30s: correct.filter(row => !row.assisted).length };
  }
  return { source, task, total: counts(attempts),
    desktop: counts(attempts.filter(row => row.device === 'desktop')),
    phone: counts(attempts.filter(row => row.device === 'phone')), attempts };
}

export async function timeAttempt(setup, ask, now = () => performance.now()) {
  validateSetup(setup);
  await ask('Press Enter when the participant sees the Officer overview in High water. ');
  const start = now();
  const started_at = new Date().toISOString();
  await ask('Press Enter on the first complete answer or when the attempt ends. ');
  const elapsed_ms = Math.ceil(now() - start);
  async function choose(prompt, choices) {
    const list = choices.map((label, i) => (i + 1) + ' ' + label).join(', ');
    while (true) {
      const index = (await ask(prompt + ' (' + list + ') ')).trim();
      if (/^[1-9]$/.test(index) && Number(index) <= choices.length) return choices[index - 1];
    }
  }
  const site = await choose('Site given', sites);
  const state = await choose('State given', states);
  const assisted = await choose('Assistance given', ['No', 'Yes']) === 'Yes';
  return { ...setup, task, started_at, elapsed_ms, site, state, assisted };
}

async function main([action, source, code, device, viewport, ...extra]) {
  if (!['synthetic', 'participant'].includes(source) || extra.length ||
      !['record', 'summary'].includes(action) || (action === 'summary' && code)) {
    throw Error('Use record <source> <code> <device> <viewport> or summary <source>');
  }
  const directory = join(import.meta.dirname, '../../private/first-use', task, source);
  mkdirSync(directory, { recursive: true });
  const rows = readdirSync(directory).filter(name => name.endsWith('.json')).map(name => {
    const row = JSON.parse(readFileSync(join(directory, name), 'utf8'));
    if (name !== row.code + '.json') throw Error('Attempt code and filename differ');
    return row;
  });
  const summary = summarize(rows, source);
  if (action === 'summary') {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  const setup = { source, code, device, viewport };
  validateSetup(setup);
  if (rows.some(row => row.code === code)) throw Error('First use already recorded for ' + code);
  if (!process.stdin.isTTY) throw Error('Run the timer in an interactive terminal');
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('Which site would you inspect first, and what condition is reported there?');
    const attempt = await timeAttempt(setup, prompt => terminal.question(prompt));
    const result = summarize([attempt], source);
    writeFileSync(join(directory, code + '.json'), JSON.stringify(attempt, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ source, task, ...result.attempts[0] }, null, 2));
  } finally {
    terminal.close();
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error('First-use task failed:', error.message);
    process.exitCode = 1;
  }
}
