import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import net from 'node:net';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const exec = promisify(execFile);
const dashboard = fileURLToPath(new URL('../../dashboard/', import.meta.url));
const script = fileURLToPath(new URL('../../dashboard/checks/database-history.js', import.meta.url));

export async function checkHistoryBrowser(origin, certFile, listen, directory, recover) {
  const reservation = net.createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const url = 'http://127.0.0.1:' + port;
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1',
    '--port', String(port), '--strictPort'], { cwd: dashboard, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, DEMO_API_ORIGIN: origin, NODE_EXTRA_CA_CERTS: certFile, VITE_DEMO_OPERATIONS: 'database' } });
  const exited = once(vite, 'exit');
  // Use the same pinned CLI and system browser as the fixture preview check.
  const cli = (...args) => exec(process.execPath, [process.env.npm_execpath, 'exec', '--yes',
    '--package=@playwright/cli@0.1.25', '--', 'playwright-cli', '-s=atlag-db-' + port, ...args],
    { cwd: directory, timeout: 60_000, windowsHide: true });
  try {
    const deadline = Date.now() + 15_000;
    while (true) {
      if (vite.exitCode !== null || Date.now() > deadline) throw new Error('Vite test server did not start');
      if (await fetch(url).then(r => r.ok, () => false)) break;
      await delay(100);
    }
    await cli('open', url + '/#history', '--browser', 'msedge');
    const { stdout } = await cli('run-code', '--filename', script);
    assert.match(stdout, /### Result\s+"?Verified database history on desktop and phone/, stdout);
    const operational = await cli('run-code', '--filename', join(dashboard, 'checks/database-monitoring.js'));
    assert.match(operational.stdout, /### Result\s+"?Verified database monitoring/, operational.stdout);
    for (const fresh of [false, true]) {
      await recover(fresh);
      const label = fresh ? 'Measured condition' : 'Last measured condition · stale reading';
      const checkFile = join(directory, 'check-recovery.js');
      await writeFile(checkFile, `async page => {
        await page.clock.fastForward(15001);
        await page.getByText('Online', {exact:true}).waitFor();
        await page.getByText('${label}', {exact:true}).waitFor();
        return "Verified recovery";
      }`);
      const probe = await cli('run-code', '--filename', checkFile);
      assert.match(probe.stdout, /### Result\s+"?Verified recovery/, probe.stdout);
    }
  } catch (error) {
    const snapshot = join(directory, 'failed-page.yml');
    await cli('snapshot', '--filename', snapshot);
    throw new Error((error.stdout ?? error.message) + '\n' + (await readFile(snapshot, 'utf8')).slice(0, 3500));
  } finally {
    try { await cli('close'); } finally { vite.kill(); await exited; }
  }
}
