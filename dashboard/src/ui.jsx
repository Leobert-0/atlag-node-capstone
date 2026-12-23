import React from "react";
import {
  Circle,
  Diamond,
  Triangle,
  Square,
  CircleHelp,
  WifiOff,
  Clock3,
  Radio,
  Pause,
} from "lucide-react";
import { stamp, preciseStamp, levels } from "./data";

export const states = {
  NORMAL: ["Normal", Circle],
  MAINTENANCE_ALERT: ["Maintenance Alert", Square],
  WARNING: ["Warning", Triangle],
  CRITICAL: ["Critical", Diamond],
  UNDETERMINED: ["Undetermined", CircleHelp],
  OFFLINE: ["Offline", WifiOff],
  SUSPENDED: ["Uploads suspended", Pause],
  STALE: ["Stale", Clock3],
  ONLINE: ["Online", Radio],
  NEVER_SEEN: ["Never seen", Clock3],
  UNKNOWN: ["Unknown", CircleHelp],
};
const faults = {
  CAM_FAULT: "Camera fault",
  PROBE_INVALID: "Invalid probe reading",
  NO_HISTORY: "Missing 15-minute baseline",
  LOW_CONF: "Low confidence",
  IMG_DARK: "Image too dark",
  CLOCK_UNCERTAIN: "Uncertain clock",
};
export function flagText(flags) {
  return flags?.map(q => faults[q] || q).join(" · ") || "None reported";
}
export function Badge({ code }) {
  const [label, Icon] = states[code];
  return (
    <span className={"badge " + code}>
      <Icon size={13} aria-hidden="true" />
      {label}
    </span>
  );
}
export function AppliedRevision({ version, applied }) {
  if (applied == null) return <span>Applied revision unreported</span>;
  return <span>Latest reading used revision {applied}{applied !== version && " · Awaiting updated reading"}</span>;
}

export function SiteName({ site }) {
  return (
    <>
      <strong>{site.name}</strong>
      <small>
        {site.node ?? site.latest.node_id} · {site.dep}
      </small>
    </>
  );
}
export function Time({ value, seconds = false }) {
  if (!value) return "Unavailable";
  return <time dateTime={value}>{seconds ? preciseStamp(value) : stamp(value)}</time>;
}
export function Blockage({ record }) {
  return record.blockage ? levels[record.blockage] : "Unavailable";
}
export function PageTitle({ title, children, subtitle }) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
export function Panel({ title, headingId, icon: Icon, aside, children, className = "" }) {
  return (
    <section className={"panel " + className}>
      <div className="panel-heading">
        <h2 id={headingId} tabIndex={headingId ? -1 : undefined}>
          {Icon && <Icon size={20} aria-hidden="true" />}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
export function SiteLink({ site, children, ...props }) {
  return (
    <a href={site.href ?? "#detail/" + (site.route ?? site.dep)} {...props}>
      {children}
    </a>
  );
}
