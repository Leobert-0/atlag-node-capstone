// One entry point for the software checks (SW-12). Each step runs the same
// command that its project documents. Board and field checks never run here.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';

const HARDWARE = [
  ['usb-board', 'Needs an ESP32-S3. Run backend/checks/board.test.mjs separately.'],
  ['field', 'Needs an authorized installation. Follow docs/validation-plan.md.'],
];

const works = (command, args) => spawnSync(command, args, { stdio: 'ignore', windowsHide: true }).status === 0;

// Find the tools once. A step names what it needs and is skipped with the reason.
export function findTools(env = process.env) {
  const python = env.PYTHON || 'python';
  const venv = join(root, 'edge/ml/.venv', windows ? 'Scripts/python.exe' : 'bin/python');
  const openssl = env.OPENSSL_BIN || (existsSync(gitSSL) ? gitSSL : 'openssl');
  const zig = env.ATLAG_ZIG || 'zig';
  const training = env.ATLAG_ML_PYTHON || (existsSync(venv) ? venv : python);
  return {
    python: works(python, ['-c', 'import sys; assert sys.version_info >= (3, 12)']) && python,
    pillow: works(python, ['-c', 'import PIL']) && python,
    openssl: works(openssl, ['version']) && openssl,
    zig: works(zig, ['version']) && zig,
    training: works(training, ['-c',
      'import importlib.util as u, sys; sys.exit(not all(u.find_spec(m) for m in ("tensorflow", "keras", "PIL")))']) && training,
  };
}

const missing = {
  python: 'Python 3.12 not found. Set PYTHON.',
  pillow: 'Pillow not found. Install pillow==12.3.0 for the selected Python.',
  openssl: 'OpenSSL not found. Set OPENSSL_BIN.',
  zig: 'Zig 0.14.1 not found. Set ATLAG_ZIG.',
  training: 'TensorFlow not found. Install edge/ml/requirements.txt or set ATLAG_ML_PYTHON.',
  contracts: 'Run npm ci in contracts.',
  dashboard: 'Run npm ci in dashboard.',
  backend: 'Run npm ci in backend.',
};

export function steps(tools) {
  const npm = (project, ...args) => ({ command: windows ? 'npm.cmd' : 'npm', args: ['--prefix', project, ...args], shell: windows });
  const py = (...args) => ({ command: tools.python, args });
  return [
    { name: 'verify', run: { command: process.execPath, args: ['--test', 'scripts/verify.test.mjs'] } },
    { name: 'docs', run: { command: process.execPath, args: ['--test', 'scripts/docs.test.mjs'] } },
    { name: 'contracts', needs: ['contracts'], run: npm('contracts', 'test') },
    { name: 'simulator', run: { command: process.execPath, args: ['--test', 'dashboard/checks/simulator.test.js'] } },
    { name: 'dashboard', needs: ['dashboard'], run: npm('dashboard', 'run', 'build') },
    { name: 'edge-tools', needs: ['python'], run: py('-m', 'unittest', 'discover', '-s', 'edge/firmware/tools') },
    { name: 'edge-host', needs: ['pillow'], run: py('-m', 'unittest', 'discover', '-s', 'edge/firmware/checks') },
    { name: 'rules', needs: ['python', 'zig'], run: py('edge/firmware/checks/check_rules.py', tools.zig, 'c++') },
    { name: 'wasm', needs: ['python', 'zig'], run: py('edge/firmware/checks/build_browser.py', tools.zig, '--check') },
    { name: 'ml', needs: ['python'], run: py('-m', 'unittest', 'discover', '-s', 'edge/ml') },
    // Together these three parts run every file that "npm test" runs in backend.
    // They use separate databases, ports and folders. Start them after the
    // dashboard build because Vite holds one lock for the project.
    ...['services', 'display', 'delayed'].map(part => ({ name: 'backend-' + part, stage: 1,
      needs: ['contracts', 'dashboard', 'backend', 'pillow', 'openssl'], run: npm('backend', 'run', 'test:' + part) })),
    { name: 'training', stage: 2, optional: 'Pass --training.', needs: ['training'],
      run: { command: tools.training, args: ['edge/ml/check_training.py'] } },
    { name: 'practice', stage: 3, optional: 'Pass --training.', needs: ['training'],
      run: { command: tools.training, args: ['edge/ml/practice.py'] } },
    { name: 'release', stage: 3, optional: 'Pass --training.', needs: ['training'],
      run: { command: tools.training, args: ['edge/ml/check_release.py'] } },
  ];
}

// Node and unittest exit 0 when tests are skipped. Bring those counts forward.
export function skippedTests(output) {
  const text = output.replace(/\x1b\[[0-9;]*m/g, '');
  const node = [...text.matchAll(/^\s*(?:ℹ|#) skipped (\d+)\s*$/gm)].at(-1);
  const python = [...text.matchAll(/^OK \((?:.*, )?skipped=(\d+)/gm)].at(-1);
  const count = Number(node?.[1] ?? python?.[1] ?? 0);
  const reasons = [...text.matchAll(/^\s*﹣ (.+?) \([\d.]+ms\) # (.+)$/gm)].map(([, name, reason]) => name + ' · ' + reason.trim());
  return { count, reasons };
}

// The part of a log that explains a failure, short enough for one annotation.
export function failureText(output, limit = 3000) {
  const text = output.replace(/\x1b\[[0-9;]*m/g, '');
  const starts = [/^\s*✖ failing tests:/m, /^(?:FAIL|ERROR): /m, /^Traceback /m].map(p => text.search(p)).filter(i => i >= 0);
  return starts.length ? text.slice(Math.min(...starts)).slice(0, limit) : text.slice(-limit);
}

function execute({ command, args, shell = false }, env) {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd: root, env, shell, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => chunks.push(chunk));
    child.on('error', error => resolve({ code: 1, output: String(error) }));
    child.on('close', code => resolve({ code: code ?? 1, output: Buffer.concat(chunks).toString('utf8') }));
  });
}

// Start at most three commands together so timing checks keep spare cores.
async function pool(jobs, limit = 3) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await queue.shift()();
  }));
}

export async function verify(list, { only = [], training = false, browser = false, strict = false, tools = {}, execute: run = execute } = {}) {
  const unknown = only.filter(name => !list.some(step => step.name === name));
  if (unknown.length) throw Error('Unknown check: ' + unknown.join(', '));
  const env = { ...process.env, ATLAG_BROWSER_CHECK: browser ? '1' : '0' };
  // Never let a board left in the terminal's environment join a software run.
  for (const name of Object.keys(env)) if (name.startsWith('ATLAG_BOARD_')) delete env[name];
  if (tools.openssl) env.OPENSSL_BIN = tools.openssl;
  if (tools.python) env.PYTHON = tools.python;
  if (tools.zig) env.ATLAG_ZIG = tools.zig;
  const check = async step => {
    if (step.optional && !training && !only.includes(step.name)) {
      return { name: step.name, status: 'skipped', note: step.optional, expected: true };
    }
    const absent = (step.needs ?? []).filter(need => !tools[need]);
    if (absent.length) {
      return { name: step.name, status: 'skipped', note: absent.map(need => missing[need] ?? need).join(' ') };
    }
    const start = performance.now();
    const { code, output } = await run(step.run, env);
    const seconds = (performance.now() - start) / 1000;
    // Commands overlap, so print each log whole when its command finishes.
    console.log('\n=== ' + step.name + ' ===\n' + output);
    // Annotations stay readable without signing in to GitHub.
    if (code !== 0 && env.GITHUB_ACTIONS) {
      const message = failureText(output).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
      console.log('::error title=' + step.name + ' failed::' + message);
    }
    return { name: step.name, status: code === 0 ? 'passed' : 'failed', seconds,
      note: code === 0 ? '' : 'exit ' + code, skipped: skippedTests(output) };
  };
  const chosen = list.filter(step => !only.length || only.includes(step.name));
  const results = Array(chosen.length);
  for (const stage of [...new Set(chosen.map(step => step.stage ?? 0))].sort()) {
    await pool(chosen.flatMap((step, i) => (step.stage ?? 0) === stage
      ? [async () => { results[i] = await check(step); }] : []));
  }
  // With --strict, a missing tool fails the run. CI uses this so that a
  // broken setup cannot look like a passing suite.
  const failed = results.some(r => r.status === 'failed' || (strict && r.status === 'skipped' && !r.expected));
  const passed = results.some(r => r.status === 'passed');
  return { results, ok: passed && !failed };
}

export function summarize({ results, ok }, { browser = false } = {}) {
  const lines = ['', 'Software verification'];
  for (const r of results) {
    const time = r.seconds === undefined ? '' : ' ' + r.seconds.toFixed(1) + ' s';
    lines.push('  ' + r.status.toUpperCase().padEnd(8) + r.name + time + (r.note ? ' · ' + r.note : ''));
    if (r.skipped?.count) {
      lines.push('           ' + r.skipped.count + ' test(s) skipped inside this check');
      for (const reason of r.skipped.reasons) lines.push('           - ' + reason);
    }
  }
  if (!browser) lines.push('  SKIPPED browser workflows · Pass --browser with Microsoft Edge installed.');
  for (const [name, note] of HARDWARE) lines.push('  SKIPPED ' + name + ' · ' + note);
  lines.push('', ok ? 'Passed. Skipped checks have no result.' : 'Failed or incomplete.');
  return lines.join('\n');
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    only: { type: 'string', multiple: true, default: [] },
    browser: { type: 'boolean', default: false },
    training: { type: 'boolean', default: false },
    strict: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
  } });
  const tools = findTools();
  for (const project of ['contracts', 'dashboard', 'backend']) tools[project] = existsSync(join(root, project, 'node_modules'));
  const list = steps(tools);
  if (values.list) {
    for (const step of list) console.log(step.name + (step.optional ? ' (optional)' : ''));
  } else {
    const only = values.only.flatMap(value => value.split(',')).filter(Boolean);
    const report = await verify(list, { ...values, only, tools });
    console.log(summarize(report, values));
    process.exitCode = report.ok ? 0 : 1;
  }
}
