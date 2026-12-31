import React, { useEffect, useMemo } from "react";
import { Overview, Maintenance } from "./Overview";
import { Detail, focusDetailSection } from "./Detail";
import { Panel } from "./ui";
import { useDemoRead, apiBase, signedInMode } from "./useDemoRead";

function asSite(row, role) {
  return {
    name: row.site, node: row.node_id, dep: row.dep, route: row.node_id + "/" + row.dep,
    href: signedInMode && role === "Viewer" ? "#history/" + row.node_id + "/" + row.dep : undefined,
    point: [row.lat, row.lon], latest: row.latest && { ...row.latest, received_at: row.received_at },
    health: row.contact, staleReading: row.reading === "STALE",
    historical: row.latest && row.current_condition === null, lastContact: row.last_contact_at,
    age: row.age_seconds === null ? null : Math.floor(row.age_seconds / 60),
    since: row.opened_at, stateSince: row.state_since,
    lastValid: row.last_valid_state && { state: row.last_valid_state, ts: row.last_valid_at },
    receivedFlags: row.last_received_flags, lastReceived: row.last_observation_received_at,
    uploadPlan: row.upload_plan, uploadMinutes: row.expected_upload_min, queued: row.queued_readings,
    evidenceStatus: row.evidence_status,
    evidence: row.evidence.captured_at && { at: row.evidence.captured_at, id: row.evidence.record_id,
      status: row.evidence.status, reason: row.evidence.reason, blockage: row.evidence.blockage, conf: row.evidence.conf,
      url: signedInMode && row.evidence.ref ? apiBase + "/evidence/" + row.evidence.ref : null },
  };
}

export function DatabaseOperations({ page, node, dep, anchor, role, back }) {
  const detail = page === "detail";
  const validKey = [node, dep].every(value => typeof value === "string" && /^[A-Za-z0-9_-]{1,8}$/.test(value));
  const path = detail ? (validKey ? apiBase + "/deployments/" + node + "/" + dep : null)
    : apiBase + (signedInMode && page === "maintenance" ? "/maintenance" : "/overview");
  const read = useDemoRead(path, 15_000);
  const data = read.data;
  useEffect(() => {
    if (!data?.deployment) return;
    document.title = data.deployment.site + " · Drainage Monitor";
    focusDetailSection(anchor);
  }, [data?.deployment?.site, path, anchor]);
  if (!path || read.missing) return <Panel title="Deployment unavailable">
    <p>No active simulated deployment matches this link.</p><a href={"#" + back}>Back to {back}</a>
  </Panel>;
  const notice = read.failed ? <div role="alert" className="monitor-error">
    <p>{data ? "Could not refresh monitoring data. Readings are hidden until the dashboard reconnects."
      : "Could not load monitoring data."} Retrying automatically.</p>
    <button disabled={read.retrying} onClick={read.retry}>{read.retrying ? "Retrying…" : "Retry monitoring data"}</button>
  </div> : (!data || read.paused) && <p role="status">Loading monitoring data…</p>;
  if (!data) return notice;
  return <>
    {notice}
    <div hidden={read.failed || read.paused}>
      <MonitoringView data={data} page={page} role={role} back={back}
        requestedAt={read.failed || read.paused ? null : read.requestedAt} />
    </div>
  </>;
}

function MonitoringView({ data, page, role, back, requestedAt }) {
  const sites = useMemo(() => data.deployments?.map(row => asSite(row, role)) || [], [data, role]);
  if (page === "detail") {
    const site = { ...asSite(data.deployment), records: data.samples, transitions: data.transitions,
      healthEvents: data.health_events, notifications: data.notifications,
      simulateEscalation: data.escalation_simulation, sharedWithViewer: data.shared_with_viewer,
      currentCondition: data.deployment.current_condition,
      actions: data.actions, settings: data.settings, appliedVersion: data.deployment.applied_version };
    if (site.evidence?.url) {
      // Use the simulation's remaining lifetime, even on a different browser clock.
      const remaining = Date.parse(data.deployment.evidence.expires_at) - Date.parse(data.evaluated_at);
      if (requestedAt == null) site.evidence.url = null;
      else site.evidence.deadline = requestedAt + remaining;
    }
    return <Detail site={site} role={role} now={data.evaluated_at} back={back} database />;
  }
  const byKey = new Map(sites.map(s => [s.route, s]));
  const resolve = keys => keys.map(k => byKey.get(k.node_id + "/" + k.dep));
  const alerts = resolve(data.priority);
  if (page === "maintenance") return <Maintenance sites={sites} alerts={alerts}
    canReview={signedInMode && role === "Officer"}
    missed={resolve(data.health).filter(s => !s.latest?.alert)} now={data.evaluated_at} />;
  return <Overview sites={sites} alerts={alerts} counts={data.counts} now={data.evaluated_at}
    role={role} viewerScope={data.viewer_scope} />;
}
