import React from "react";
import {
  RadioTower,
  BellRing,
  WifiOff,
  Clock3,
  ListOrdered,
  ArrowRight,
  Layers,
  MapPin,
} from "lucide-react";
import {
  Badge,
  Panel,
  SiteLink,
  SiteName,
  PageTitle,
  Blockage,
  flagText,
  Time,
} from "./ui";
import { time, date, duration, minutes, priorities } from "./data";
import { SiteMap } from "./SiteMap";

function SummaryTile({ label, icon: Icon, value, hint, tone = "" }) {
  return (
    <div className={"tile " + tone}>
      <div className="tile-title">
        {label}
        <Icon size={18} />
      </div>
      <div className="stat">{value}</div>
      <small>{hint}</small>
    </div>
  );
}
function Tasks({ alerts, now, role }) {
  return (
    <Panel
      title="Active tasks"
      icon={ListOrdered}
      aside={<span className="count">{alerts.length}</span>}
      className="tasks"
    >
      <div className="task-body">
        {alerts.map((s) => (
          <SiteLink className="task" key={s.route ?? s.dep} site={s}>
            <div>
              <Badge code={s.latest.alert} />
              <span className="meta">
                {duration(minutes(now, s.since))} open
              </span>
            </div>
            <strong>
              {s.name}
              <ArrowRight size={15} />
            </strong>
            <small>
              {s.latest.node_id} · {s.dep}
            </small>
          </SiteLink>
        ))}
        {!alerts.length && <p className="empty">No open drainage alerts.</p>}
      </div>
      <a
        className="panel-link"
        href={role === "Viewer" ? "#history" : "#maintenance"}
      >
        {role === "Viewer" ? "View alert history" : "Open maintenance list"}{" "}
        <ArrowRight size={16} />
      </a>
    </Panel>
  );
}
export function Overview({ sites, now, role, counts, alerts = priorities(sites), viewerScope }) {
  const online = counts?.online ?? sites.filter((s) => s.health === "ONLINE").length;
  const newest = sites
    .map((s) => s.lastContact)
    .filter(Boolean)
    .sort()
    .at(-1);
  return (
    <>
      <PageTitle
        title="Monitoring overview"
        subtitle={viewerScope === "ESCALATED" ? "Simulation · Critical alerts shared by Officers"
          : viewerScope === "HELD" ? "Simulation · All held Critical alerts" : "Barangay Atlag, City of Malolos"}
      >
        <span className="date-line">
          <Clock3 size={15} />
          {date(now)} · {time(now)} PHT
        </span>
      </PageTitle>
      <div className="tiles">
        <SummaryTile
          label="Nodes online"
          icon={RadioTower}
          value={
            <>
              {online}
              <em> / {sites.length}</em>
            </>
          }
          hint="Simulated deployments"
          tone="mint"
        />
        <SummaryTile
          label="Active alerts"
          icon={BellRing}
          value={alerts.length}
          hint="Open drainage alerts"
          tone="peach"
        />
        <SummaryTile
          label="Stale / offline"
          icon={WifiOff}
          value={counts?.stale_or_offline ?? sites.length - online}
          hint="Devices with missed contact"
        />
        <SummaryTile
          label="Last update"
          icon={Clock3}
          value={newest ? time(newest) : "—"}
          hint="Philippine time (PHT)"
        />
      </div>
      <div className="overview-grid">
        <Tasks alerts={alerts} now={now} role={role} />
        <SiteMap sites={sites} />
      </div>
      <Panel
        title="Monitored sites"
        headingId="site-list"
        icon={Layers}
        aside={<span className="meta">{sites.length} simulated sites</span>}
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {[
                  "Site / node",
                  "Condition",
                  "Device",
                  "Water level",
                  "Last measured",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sites.map((s) => (
                <tr key={s.route ?? s.dep}>
                  <td data-label="Site / node">
                    <SiteLink site={s}>
                      <SiteName site={s} />
                    </SiteLink>
                  </td>
                  <td data-label="Condition">
                    {s.staleReading && (
                      <small>{s.route ? "Last measured" : "Last valid"} · stale reading</small>
                    )}
                    {s.historical && !s.staleReading && <small>Last measured · {s.health === "SUSPENDED" ? "uploads suspended" : "missed contact"}</small>}
                    {s.latest ? <Badge code={s.latest.state} /> : <small>{s.receivedFlags ? "Awaiting trusted measurement" : "Awaiting first reading"}</small>}
                  </td>
                  <td data-label="Device">
                    <Badge code={s.health} />
                  </td>
                  <td data-label="Water level">
                    {s.latest?.level_pct == null
                      ? "Unavailable"
                      : s.latest.level_pct + "%"}
                  </td>
                  <td data-label="Last measured">
                    <Time value={s.latest?.ts} />
                    {s.age != null && <small>{duration(s.age)} ago</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!sites.length && <p className="empty">No active deployment.</p>}
      </Panel>
    </>
  );
}
function EvidenceLink({ site, now }) {
  const available = site.evidence && Date.parse(site.evidence.at) <= Date.parse(now);
  const label = available ? "View evidence" : "View history";
  return (
    <a href={"#detail/" + (site.route ?? site.dep) + (available ? "/evidence" : "/events")}
      aria-label={label + " for " + site.name + " · " + (site.node ?? site.latest.node_id) + " · " + site.dep}>
      {label}
    </a>
  );
}

export function Maintenance({ sites, now, canReview = false, alerts = priorities(sites), missed = sites.filter(
    (s) => (s.health !== "ONLINE" || s.staleReading) && !s.latest.alert,
  ) }) {
  return (
    <>
      <PageTitle
        title="Maintenance list"
        subtitle="Inspection priority by alert severity and time open."
      />
      <Panel
        title="Inspection queue"
        icon={ListOrdered}
        aside={<span className="meta">{alerts.length} open alerts</span>}
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {[
                  "Priority",
                  "Node / site",
                  "Open alert / health",
                  "Since / duration",
                  "Level",
                  "Blockage",
                  "Evidence",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...alerts, ...missed].map((s, i) => (
                <tr key={s.route ?? s.dep}>
                  <td data-label="Priority">
                    {s.latest?.alert ? i + 1 : "Device health"}
                  </td>
                  <td data-label="Node / site">
                    <SiteLink site={s}>
                      <SiteName site={s} />
                    </SiteLink>
                  </td>
                  <td data-label="Open alert / health">
                    {s.latest?.alert && <Badge code={s.latest.alert} />}{" "}
                    {s.health !== "ONLINE" && <Badge code={s.health} />}
                    {s.staleReading && (
                      <small>
                        Stale reading · <Time value={s.latest.ts} />
                      </small>
                    )}
                    <small>
                      {s.latest ? (s.historical || s.staleReading ? "Last measured" : "Current") + " · " +
                        s.latest.state.replaceAll("_", " ").toLowerCase() :
                        s.receivedFlags ? "Awaiting trusted measurement" : "Awaiting first reading"}
                    </small>
                    {s.latest?.degraded && <small>Degraded power</small>}
                    {s.queued > 0 && <small>{s.queued} queued at measurement</small>}
                    {s.receivedFlags?.length > 0 && <small>Last received · {flagText(s.receivedFlags)}</small>}
                    {canReview && s.latest?.alert && (
                      <a href={"#detail/" + (s.route ?? s.dep) + "/review"}
                        aria-label={"Review alert for " + s.name + " · " + s.latest.node_id + " · " + s.dep}>
                        Review alert
                      </a>
                    )}
                  </td>
                  <td data-label="Since / duration">
                    {s.since || s.lastContact ? <>{time(s.since || s.lastContact)} PHT
                    <small>
                      {duration(minutes(now, s.since || s.lastContact))}{" "}
                      {s.since ? "open" : "since contact"}
                    </small></> : "No contact recorded"}
                  </td>
                  <td data-label="Level">
                    {s.latest?.level_pct == null
                      ? "Unavailable"
                      : s.latest.level_pct + "%"}
                  </td>
                  <td data-label="Blockage">
                    {s.latest ? <Blockage record={s.latest} /> : "Unavailable"}
                  </td>
                  <td data-label="Evidence">
                    <EvidenceLink site={s} now={now} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!alerts.length && <p className="empty">No open drainage alerts.</p>}
      </Panel>
      <p className="dispatch">
        <MapPin size={16} />
        Inspection priority only. Barangay or CDRRMO personnel decide whether to
        dispatch.
      </p>
    </>
  );
}
