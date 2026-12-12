import React, { useEffect, useMemo } from "react";
import { Overview, Maintenance } from "./Overview";
import { Detail } from "./Detail";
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
  const read = useDemoRead(path, 60_000);
  const data = read.data;
  const sites = useMemo(() => data?.deployments?.map(row => asSite(row, role)) || [], [data, role]);
  useEffect(() => {
    if (!data?.deployment) return;
    document.title = data.deployment.site + " · Drainage Monitor";
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
  }, [data?.deployment?.site, path, anchor]);
  if (!path || read.missing) return <Panel title="Deployment unavailable">
    <p>No active simulated deployment matches this link.</p><a href={"#" + back}>Back to {back}</a>
  </Panel>;
  if (read.failed) return <div role="alert"><p>Could not load monitoring data.</p>
    <button onClick={read.retry}>Retry monitoring data</button></div>;
  if (!data) return <p role="status">Loading monitoring data…</p>;
  if (detail) {
    const site = { ...asSite(data.deployment), records: data.samples, transitions: data.transitions,
      actions: data.actions, settings: data.settings };
    return <Detail site={site} role={role} now={data.evaluated_at} back={back} database />;
  }
  const byKey = new Map(sites.map(s => [s.route, s]));
  const resolve = keys => keys.map(k => byKey.get(k.node_id + "/" + k.dep));
  const alerts = resolve(data.priority);
  if (page === "maintenance") return <Maintenance sites={sites} alerts={alerts}
    missed={resolve(data.health).filter(s => !s.latest?.alert)} now={data.evaluated_at} />;
  return <Overview sites={sites} alerts={alerts} counts={data.counts} now={data.evaluated_at} role={role} />;
}
