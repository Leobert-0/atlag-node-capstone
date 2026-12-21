import { readFileSync } from 'node:fs';
import { sample } from '../dashboard/src/monitorAdapter.js';

// Use the same portable C++ monitor as the browser simulator. Only the
// simulated producer loads it. Ingest never recomputes an observed state.
const module = new WebAssembly.Module(readFileSync(new URL('../dashboard/src/monitor.wasm', import.meta.url)));
const limits = ['warning_pct','critical_pct','warning_rise_cm','critical_rise_cm'];
const severity = [null,'MAINTENANCE_ALERT','WARNING','CRITICAL'];

export function validateSettings(site, settings, previous) {
  if (!settings || settings.node_id !== site.node_id || settings.dep !== site.dep ||
      settings.config_revision !== site.config_revision || settings.reference_cm !== site.reference_cm ||
      !Number.isFinite(settings.reference_cm) || settings.reference_cm <= 0 ||
      !Number.isSafeInteger(settings.version) || settings.version < 0 || settings.version > 2147483647 ||
      !(Date.parse(settings.start_at) === site.start_at.getTime() &&
        Date.parse(settings.effective_at) >= site.start_at && Date.parse(settings.effective_at) <= site.due_at) ||
      settings.end_at !== null || !limits.every(k => Number.isFinite(settings[k])) ||
      !(settings.warning_pct > 0 && settings.warning_pct < settings.critical_pct && settings.critical_pct <= 100 &&
        settings.warning_rise_cm > 0 && settings.warning_rise_cm <= settings.critical_rise_cm)) {
    throw Error('Invalid deployment settings');
  }
  if (!previous) return;
  const priorTime = new Date(previous.effective_at).getTime();
  const effective = Date.parse(settings.effective_at);
  const conflict = settings.version === previous.version &&
    (effective !== priorTime || limits.some(k => settings[k] !== previous[k]));
  if (settings.version < previous.version || effective < priorTime || conflict) {
    throw Error('Stale or conflicting settings');
  }
}

export function simulationMonitor() {
  const core = new WebAssembly.Instance(module).exports;
  core._initialize();
  let settings, previous;
  function observe(record, revision) {
    if (settings?.version !== revision.version) {
      if (!core.configure(revision.reference_cm, ...limits.map(k => revision[k]), !settings)) {
        throw Error('Monitor rejected settings');
      }
      settings = revision;
    }
    const elapsed = previous ? (Date.parse(record.ts) - Date.parse(previous.ts)) / 60000 : 0;
    const response = sample(core, previous, { ...record, connected:true }, elapsed);
    previous = response;
    return response;
  }
  function decide(site, revision, message) {
    validateSettings(site, revision, settings);
    const { record } = message;
    const prior = previous?.alert ?? null;
    const result = observe(record, revision);
    for (const key of ['state','alert','rate_cm15','next_min','degraded']) record[key] = result[key];
    record.level_pct = record.level_cm === null ? null : Number((100 * record.level_cm / revision.reference_cm).toFixed(6));
    record.q = record.q.filter(flag => flag !== 'NO_HISTORY');
    if (record.level_cm !== null && result.rate_cm15 === null) record.q.push('NO_HISTORY');
    const raised = severity.indexOf(result.alert) > severity.indexOf(prior);
    const reason = site.profile === 'camera' && result.usable && raised
      ? (prior ? 'ESCALATION' : 'NEW_ALERT') : undefined;
    // This serial replay sends every cycle and starts the next reading only
    // after acknowledging its predecessor. Catch-up work is not a device queue.
    return { ...message, reason, version:revision.version, upload_plan:'EACH', queued_readings:0 };
  }
  return { observe, decide };
}

// Restore the exact water windows, alert hold and revision changes from
// acknowledged inputs. Never replay another installation into this monitor.
export async function restoreMonitor(pool, site) {
  const monitor = simulationMonitor();
  const { rows } = await pool.query(`SELECT o.payload,s.* FROM observations o
    JOIN simulation_revisions s ON (s.node_id,s.dep,s.version)=(o.node_id,o.dep,coalesce(o.applied_version,0))
    WHERE o.node_id=$1 AND o.dep=$2 AND o.measured_at < $3
      AND NOT ((o.payload->'q') ? 'CLOCK_UNCERTAIN')
    ORDER BY o.measured_at,o.id`, [site.node_id,site.dep,site.due_at]);
  for (const row of rows) monitor.observe(row.payload, row);
  return monitor;
}
