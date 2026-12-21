import delivery from "../../contracts/fixtures/delivery.json";
import observations from "../../contracts/fixtures/observations.json";
import atlag from "../../contracts/fixtures/atlag.json";

function located(record) {
  const [lat, lon] = atlag.sites[record.node_id];
  return { ...record, lat, lon };
}
const samples = observations.map(located);

export const at = (time) => "2026-11-03T" + time + ":00+08:00";
const fmt = (options) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", ...options });
const clock = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const preciseClock = fmt({ hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const calendar = fmt({ day: "2-digit", month: "short", year: "numeric" });
export const time = (iso) => clock.format(new Date(iso));
export const date = (iso) => calendar.format(new Date(iso));
export const stamp = (iso) => date(iso) + " · " + time(iso) + " PHT";
export const preciseStamp = (iso) => date(iso) + " · " + preciseClock.format(new Date(iso)) + " PHT";
export const minutes = (end, start) =>
  Math.floor((Date.parse(end) - Date.parse(start)) / 60000);
export const duration = (n) =>
  n < 60 ? n + " min" : Math.floor(n / 60) + " h " + (n % 60) + " min";
export const levels = {
  CLEAR: "Clear",
  PARTIAL: "Partially blocked",
  SEVERE: "Severely blocked",
};
export const severity = ["CRITICAL", "WARNING", "MAINTENANCE_ALERT"];
export const roles = {
  Officer: ["Overview", "Maintenance", "History"],
  Maintenance: ["Maintenance"],
  Viewer: ["Overview", "History"],
  Administrator: ["Administration"],
};
function simulation(node, dep, hour, changes) {
  return located({ ...samples[1], node_id: node, dep, ts: at(hour), ...changes });
}
const west = simulation("SIM-02", "DEMO-B", "10:05", {
  id: "000011",
  level_cm: 28,
  level_pct: 56,
  rate_cm15: 0,
  state: "WARNING",
  alert: "WARNING",
  next_min: 5,
  blockage: "PARTIAL",
});
const meadow = simulation("SIM-03", "DEMO-C", "10:15", { id: "000021" });
const east = simulation("SIM-04", "DEMO-D", "08:45", { id: "000031" });
const archive = {
  ...samples[1],
  dep: "DEMO-OLD",
  ts: "2026-10-22T08:15:00+08:00",
};
export const sites = [
  { dep: "DEMO-A", name: "Canal inlet", samples },
  {
    dep: "DEMO-B",
    name: "West crossing",
    evidence: { at: west.ts, id: west.id },
    samples: [
      west,
      {
        ...west,
        id: "000012",
        ts: at("10:20"),
        level_cm: 29,
        level_pct: 58,
        rate_cm15: 1,
      },
    ],
  },
  {
    dep: "DEMO-C",
    name: "Meadow culvert",
    samples: [meadow],
  },
  { dep: "DEMO-D", name: "East outfall", samples: [east] },
  {
    dep: "DEMO-OLD",
    name: "Former canal station",
    closed: true,
    samples: [archive],
  },
];
const backlog = delivery.find(
  (s) => s.name === "Backlog restores contact with old measurements",
);
const staleBoundary = delivery.find(
  (s) => s.name === "Stale contact at the provisional boundary",
);
const replays = { "Backlog upload": backlog, "Missed contact": staleBoundary };
export const snapshots = {
  "High water": at("10:20"),
  "Sensor outage": at("10:25"),
  "Recovery hold": at("10:30"),
  "Backlog upload": backlog.as_of,
  "Missed contact": staleBoundary.as_of,
  "Empty registry": at("10:30"),
};
export function project(snapshot) {
  if (snapshot === "Empty registry") return [];
  const now = snapshots[snapshot];
  const replay = replays[snapshot];
  return sites
    .filter((s) => !s.closed && (!replay || s.dep === replay.dep))
    .map((s) => {
      const records = s.samples.flatMap((r) => {
        const receipt = replay
          ? replay.receipts.find((p) => p.id === r.id)?.received_at
          : r.ts;
        return receipt && Date.parse(receipt) <= Date.parse(now)
          ? [{ ...r, received_at: receipt }]
          : [];
      });
      const latest = records.at(-1);
      // Synthetic service timestamps. Contact is independent of device-reported link.
      const lastContact = records
        .map((r) => r.received_at)
        .sort()
        .at(-1);
      const age = minutes(now, latest.ts);
      const intervalMs = latest.next_min * 60000;
      const missed = (Date.parse(now) - Date.parse(lastContact)) / intervalMs;
      const health =
        missed >= 6 ? "OFFLINE" : missed >= 2.5 ? "STALE" : "ONLINE";
      const transitions = records.filter(
        (r, i) => r.alert !== (i ? records[i - 1].alert : null),
      );
      const lastClosed = records.findLastIndex((r) => r.alert === null);
      const since = latest.alert ? records[lastClosed + 1].ts : null;
      const stateSince = records.findLast(
        (r, i) => i === 0 || records[i - 1].state !== r.state,
      ).ts;
      const staleReading =
        Date.parse(now) - Date.parse(latest.ts) >= intervalMs * 2.5;
      const lastValid = records.findLast((r) => r.state !== "UNDETERMINED");
      return {
        ...s,
        point: [latest.lat, latest.lon],
        samples: records,
        records,
        latest,
        lastContact,
        age,
        health,
        staleReading,
        lastValid,
        since,
        stateSince,
        transitions,
      };
    });
}
export function priorities(rows) {
  return rows
    .filter((s) => s.latest.alert)
    .sort(
      (a, b) =>
        severity.indexOf(a.latest.alert) - severity.indexOf(b.latest.alert) ||
        Date.parse(a.since) - Date.parse(b.since),
    );
}
export function historyRows(deployments, now) {
  return deployments
    .flatMap((s) =>
      s.samples
        .filter((r) => Date.parse(r.ts) <= Date.parse(now))
        .map((r) => ({
          ...r,
          site: s.name,
          closed: !!s.closed,
          received_at: r.received_at ?? r.ts,
        })),
    )
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
}
export function exportCsv(rows) {
  const keys = [
    "node_id",
    "dep",
    "site",
    "closed",
    "id",
    "ts",
    "received_at",
    "blockage",
    "conf",
    "level_cm",
    "level_pct",
    "rate_cm15",
    "state",
    "alert",
    "q",
    "batt_v",
    "comm",
    "next_min",
    "degraded",
    "charging",
  ];
  const quote = (v) =>
    '"' +
    String(Array.isArray(v) ? v.join("|") : (v ?? "")).replaceAll('"', '""') +
    '"';
  const csv = [
    keys.join(","),
    ...rows.map((r) => keys.map((k) => quote(r[k])).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: "atlag-synthetic-observations.csv",
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
