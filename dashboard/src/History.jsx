import React, { useState } from "react";
import { Download, Archive } from "lucide-react";
import { PageTitle, Badge, Panel, Time, flagText, states } from "./ui";
import { exportCsv, historyRows } from "./data";
import { ActionText } from "./OfficerActions";
export function History({ deployments, now, role }) {
  const [values, setValues] = useState(emptyFilters);
  const { node, dep, from, until } = values;
  const registry = deployments.map(s => ({ node_id: s.samples[0].node_id, dep: s.dep, site: s.name, closed: s.closed }));
  const options = deployments.filter(s => !node || s.samples[0].node_id === node);
  const records = historyRows(
    options.filter((s) => !dep || s.dep === dep),
    now,
  ).filter((r) => {
    const day = r.ts.slice(0, 10); // Synthetic records use the deployment's +08:00 offset.
    return (
      (!from || day >= from) &&
      (!until || day <= until) &&
      (role !== "Viewer" || ["CRITICAL", "WARNING"].includes(r.alert))
    );
  });
  return (
    <>
      <PageTitle
        title="Observation history"
        subtitle="Measurements by deployment and Philippine date."
      >
        {role === "Officer" && (
          <button disabled={!records.length} onClick={() => exportCsv(records)}>
            <Download size={16} />
            Export demo CSV
          </button>
        )}
      </PageTitle>
      <HistoryFilters deployments={registry} values={values} change={setValues} />
      <Panel
        title="Observations"
        icon={Archive}
        aside={<span className="meta">{records.length} records</span>}
      >
        {from && until && until < from && (
          <p className="empty" role="alert">
            The end date must be on or after the start date.
          </p>
        )}
        {records.length ? (
          <HistoryTable records={records} />
        ) : (
          <p className="empty">No observations match these filters.</p>
        )}
      </Panel>
    </>
  );
}

export const emptyFilters = { node: "", dep: "", from: "", until: "" };

export function HistoryFilters({ deployments, values, change }) {
  const { node, dep, from, until } = values;
  const options = new Map();
  for (const site of deployments.filter(s => !node || s.node_id === node)) {
    // A deployment code can recur on multiple nodes. With all nodes selected it filters across them.
    options.set(site.dep, options.has(site.dep) ? { dep: site.dep } : site);
  }
  return (
    <div className="filters">
      <label>
        Node
        <select
          value={node}
          onChange={(e) => {
            change({ ...values, node: e.target.value, dep: "" });
          }}
        >
          <option value="">All nodes</option>
          {[...new Set(deployments.map((s) => s.node_id))].map(
            (n) => (
              <option key={n}>{n}</option>
            ),
          )}
        </select>
      </label>
      <label>
        Deployment
        <select value={dep} onChange={(e) => change({ ...values, dep: e.target.value })}>
          <option value="">All deployments</option>
          {[...options.values()].map((s) => (
            <option key={s.dep} value={s.dep}>
              {s.dep}{s.site && " · " + s.site}
              {s.closed ? " (closed)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        From
        <input
          type="date"
          value={from}
          onChange={(e) => change({ ...values, from: e.target.value })}
        />
      </label>
      <label>
        Through
        <input
          type="date"
          value={until}
          onChange={(e) => change({ ...values, until: e.target.value })}
        />
      </label>
      <button
        onClick={() => {
          change(emptyFilters);
        }}
      >
        Reset filters
      </button>
    </div>
  );
}

function alertChange(row) {
  if (!row.prior_alert) return "Alert opened";
  const previous = states[row.prior_alert][0];
  return row.alert ? "Changed from " + previous : previous + " released";
}

export function HistoryTable({ records }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {[
              "Measured",
              "Deployment",
              "Condition",
              "Held alert",
              "Level",
              "Quality",
            ].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={[r.node_id, r.dep, r.id].join("/")}>
              <td data-label="Measured">
                <Time value={r.ts} seconds />
                {r.clock_trusted === false && <small>Device clock uncertain</small>}
                {r.clock_trusted !== undefined && <small>Received <Time value={r.received_at} seconds /></small>}
              </td>
              <td data-label="Deployment">
                {r.site}
                <small>
                  {r.node_id} · {r.dep}
                  {r.closed ? " · Closed" : ""}
                </small>
                <small>Record {r.id}{r.applied_version != null && " · Applied revision " + r.applied_version}</small>
              </td>
              <td data-label="Condition">
                <Badge code={r.state} />
              </td>
              <td data-label="Held alert">
                {r.alert ? <Badge code={r.alert} /> : "None"}
                {r.alert_changed && <small>{alertChange(r)}</small>}
                {r.actions?.map(action => <small key={action.request_id} className="action-summary">
                  <ActionText action={action} />
                </small>)}
              </td>
              <td data-label="Level">
                <span>{r.level_cm === null ? "Unavailable" : r.level_cm + " cm · " + r.level_pct + "%"}</span>
                <small>15 min change · {r.rate_cm15 == null ? "Unavailable" : r.rate_cm15 + " cm"}</small>
              </td>
              <td data-label="Quality">{r.q.length ? flagText(r.q) : "No flags"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
