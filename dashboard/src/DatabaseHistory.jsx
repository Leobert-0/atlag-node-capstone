import React, { useState } from "react";
import { Archive, Download } from "lucide-react";
import { emptyFilters, HistoryFilters, HistoryTable } from "./History";
import { PageTitle, Panel } from "./ui";

import { useDemoRead, apiBase, signedInMode } from "./useDemoRead";

function dateBoundary(day, followingDay = false) {
  const start = Date.parse(day + "T00:00:00+08:00");
  return new Date(start + (followingDay ? 86_400_000 : 0)).toISOString().replace(".000Z", "Z");
}

export function DatabaseHistory({ nodeFilter = "", deploymentFilter = "" }) {
  const [values, setValues] = useState({ ...emptyFilters, node: nodeFilter, dep: deploymentFilter });
  const [pages, setPages] = useState([]);
  const registry = useDemoRead(apiBase + "/deployments");
  const { node, dep, from, until } = values;
  const invalid = from && until && until < from;
  const filters = new URLSearchParams();
  if (node) filters.set("node", node);
  if (dep) filters.set("dep", dep);
  if (from) filters.set("from", dateBoundary(from));
  if (until) filters.set("until", dateBoundary(until, true));
  const query = new URLSearchParams(filters);
  query.set("limit", "50");
  if (pages.length) query.set("cursor", pages.at(-1));
  const page = useDemoRead(invalid ? null : apiBase + "/history?" + query);
  const records = page.data?.observations;
  return (
    <>
      <PageTitle title="Observation history" subtitle={page.data?.viewer_scope === "ESCALATED"
        ? "Simulation · Readings shared from each Officer escalation until the Critical alert ends."
        : "Measurements by deployment and Philippine date."}>
        {!signedInMode && records?.length > 0 &&
          <a href={"/v1/demo/history.csv?" + filters} download>
            <Download size={16} /> Export demo CSV
          </a>}
      </PageTitle>
      {registry.failed && <p role="alert">Could not load deployment filters. <button onClick={registry.retry}>Retry filters</button></p>}
      <HistoryFilters deployments={registry.data?.deployments ?? []} values={values}
        change={next => { setValues(next); setPages([]); }} />
      <Panel title="Observations" icon={Archive} aside={records && <span className="meta">Page {pages.length + 1}</span>}>
        {invalid ? <p role="alert">The end date must be on or after the start date.</p>
          : page.failed ? <p role="alert">Could not load database history. <button onClick={page.retry}>Retry history</button></p>
          : !records ? <p role="status">Loading database history…</p>
          : records.length ? <HistoryTable records={records} />
          : <p className="empty">No observations match these filters.</p>}
        {pages.length > 0 && <button onClick={() => setPages(p => p.slice(0, -1))}>Previous page</button>}
        {page.data?.next_cursor && <button onClick={() => setPages(p => [...p, page.data.next_cursor])}>Next page</button>}
      </Panel>
    </>
  );
}
