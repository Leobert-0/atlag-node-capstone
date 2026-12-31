import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Camera,
  ClipboardList,
  ArrowLeft,
  RadioTower,
  Check,
} from "lucide-react";
import { AppliedRevision, Badge, Blockage, flagText, PageTitle, Panel, states, Time } from "./ui";
import { time, duration, stamp, levels } from "./data";
import { OfficerActions } from "./OfficerActions";

export function focusDetailSection(anchor) {
  if (anchor === "review") {
    const note = document.getElementById("officer-note");
    if (note) {
      note.focus({ preventScroll: true });
      document.getElementById("review-context")?.scrollIntoView();
      note.scrollIntoView({ block: "nearest" });
      return;
    }
    // The alert may have closed or the demo acknowledgement may already be saved.
    anchor = "events";
  }
  if (anchor !== "events" && anchor !== "evidence") return;
  document.getElementById(anchor + "-title")?.focus({ preventScroll: true });
  document.getElementById(anchor)?.scrollIntoView();
}

function Trend({ records, settings, appliedVersion }) {
  // Match SVG units to CSS pixels so shrinking the plot never shrinks its labels.
  const plot = useRef(null);
  const [{ width, height }, setSize] = useState({ width: 560, height: 195 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const em = height / 13;
  const showNames = width >= 30 * em;
  const left = 3.6 * em;
  const right = width - (showNames ? 6 : 1) * em;
  const first = Date.parse(records[0].ts);
  const span = Date.parse(records.at(-1).ts) - first;
  const x = r => left + (right - left) * (span ? (Date.parse(r.ts) - first) / span : 0.5);
  const ceiling = Math.max(100, ...records.map((r) => r.level_pct ?? 0));
  const y = v => (10.5 - (v / ceiling) * 9.5) * em;
  const guides = [0, 30, settings?.warning_pct ?? 50, settings?.critical_pct ?? 80];
  let path = "",
    connected = false;
  for (const r of records) {
    if (r.level_pct === null) {
      connected = false;
      continue;
    }
    path += (connected ? " L" : " M") + x(r) + " " + y(r.level_pct);
    connected = true;
  }
  return (
    <>
      <svg
        ref={plot}
        className="chart"
        role="img"
        aria-label="Water level as percent of the site reference height. Exact readings follow."
      >
        {guides.map((n, i) => {
          const nearby = guides.some((other, j) => i !== j && Math.abs(y(other) - y(n)) < em);
          if (nearby && i === 1) return null;
          return <g key={i} className={"guide guide-" + ["base", "reference", "warning", "critical"][i]}>
            <line x1={left} x2={right} y1={y(n)} y2={y(n)} />
            {!nearby && Number.isInteger(n) && <text x={left - 0.5 * em} y={y(n)} dy="0.35em" textAnchor="end">
              {n}%
            </text>}
            {showNames && !nearby && <text x={right + 0.5 * em} y={y(n)} dy="0.35em">
              {["", "Reference", "Warning", "Critical"][i]}
            </text>}
          </g>;
        })}
        <path d={path} className="trend" />
        {records
          .filter((r) => r.level_pct !== null)
          .map((r) => (
            <circle
              key={r.id}
              cx={x(r)}
              cy={y(r.level_pct)}
              r="3.5"
              className="plot-point"
            />
          ))}
        <text x={width < 13 * em ? 0.5 * em : left} y={12.2 * em}>
          {time(records[0].ts)}{!span || width >= 13 * em ? " PHT" : ""}
        </text>
        {span > 0 && (
          <text x={right} y={12.2 * em} textAnchor="end">
            {time(records.at(-1).ts)} PHT
          </text>
        )}
      </svg>
      <p className="chart-data">
        Current guides · Warning {guides[2]}% · Critical {guides[3]}%
        <br />{guides[1]}% is a reference only.
        {settings && <>
          <br />Configured revision {settings.version} effective <Time value={settings.effective_at} />.
          <br /><AppliedRevision version={settings.version} applied={appliedVersion} />
        </>}
      </p>
      <details className="chart-data">
        <summary>View chart readings</summary>
        {records.map((r) => (
          <p key={r.id}>
            <Time value={r.ts} seconds /> ·{" "}
            {r.level_pct === null ? "Unavailable" : r.level_pct + "%"}
          </p>
        ))}
      </details>
    </>
  );
}
function EvidencePreview({ image }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    let timer;
    function check() {
      const remaining = image.deadline - Date.now();
      // The provisional 30 days exceed the browser's maximum timer delay.
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 86_400_000));
      else setExpired(true);
    }
    check();
    return () => clearTimeout(timer);
  }, [image.deadline]);
  if (expired || !(image.deadline > Date.now())) return <span role="status">Evidence expired</span>;
  return <EvidenceImage url={image.url} />;
}

// Remount for each evidence reference so a slow previous photo cannot
// appear under the next record's capture time and classification.
function EvidenceImage({ url }) {
  const [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let disposed = false, src;
    const timer = setTimeout(() => controller.abort(), 10_000);
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (disposed) return;
        if (response.status === 401) {
          window.dispatchEvent(new Event("operator-session-ended"));
          return;
        }
        if ([403, 404].includes(response.status)) {
          setPhoto({ unavailable: true });
          return;
        }
        if (!response.ok) throw new Error("Image request failed");
        const jpeg = await response.blob();
        if (disposed) return;
        if (jpeg.type !== "image/jpeg") throw new Error("Unexpected evidence type");
        src = URL.createObjectURL(jpeg);
        setPhoto({ src });
      } catch {
        if (!disposed) setPhoto({ failed: true });
      } finally {
        clearTimeout(timer);
      }
    }
    load();
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [url, attempt]);
  if (!photo) return <span role="status">Loading verification image…</span>;
  if (photo.unavailable) return <span role="status">Image unavailable.</span>;
  if (photo.failed) return <>
    <Camera size={28} />
    <span role="status">Could not load the verification image.</span>
    <button type="button" onClick={() => { setPhoto(null); setAttempt(n => n + 1); }}>Retry image</button>
  </>;
  return <img src={photo.src} alt="Simulated drainage channel at the event capture time"
    onError={() => setPhoto({ failed: true })} />;
}

const uploadLabels = {
  PENDING: "Photo upload pending",
  FAILED: "Photo upload failed",
  UNAVAILABLE: "No photo planned",
  UNKNOWN: "Photo upload status unknown",
};

function uploadText(plan, minutes) {
  if (plan === "SUSPENDED") return "Suspended";
  if (minutes == null) return "Unknown";
  return minutes + " min" + (plan === "BATCH_2" ? " · batched" : plan ? "" : " · assumed");
}

const notificationStatus = {
  PENDING: "Queued", RETRY: "Retry scheduled", DELIVERED: "Delivered to simulator",
  FAILED: "Delivery failed", UNCONFIRMED: "Delivery unconfirmed", CANCELLED: "Cancelled",
};
const notificationReason = {
  UNAVAILABLE: "Simulator unavailable", REJECTED: "Simulator rejected the message",
  REPLY_LOST: "Confirmation lost", INACTIVE: "Installation inactive",
  ALERT_ENDED: "Critical alert ended", STALE: "Reading became stale",
};

function NotificationHistory({ notifications }) {
  if (!notifications?.length) return null;
  return <details className="notification-history">
    <summary>Simulated Critical notifications · {notificationStatus[notifications[0].status]}</summary>
    <small>No one was contacted. Showing up to 20 events, newest first.</small>
    {notifications.map(n => <div key={n.record_id} className="event">
      <div>
        <strong>Record {n.record_id} · {notificationStatus[n.status]}</strong>
        <small>Measured · <Time value={n.measured_at} seconds /></small>
        <small>Queued · <Time value={n.queued_at} seconds /></small>
        {n.delivered_at && <small>Simulated delivery · <Time value={n.delivered_at} seconds /> · {n.latency_ms} ms from receipt</small>}
        {n.status === "RETRY" && <small>Next attempt · <Time value={n.next_attempt_at} seconds /></small>}
        {n.cancelled_reason && <small>{notificationReason[n.cancelled_reason]}</small>}
      </div>
      <div>
        {n.attempts.map(a => <small key={a.attempt}>
          Attempt {a.attempt} · <Time value={a.attempted_at} seconds /> · {notificationReason[a.reason] || "Confirmed"}
        </small>)}
      </div>
    </div>)}
  </details>;
}

function HealthHistory({ events }) {
  if (!events?.length) return null;
  return <details className="health-history">
    <summary>Recent health changes ({events.length})</summary>
    {events.map((event, i) => {
      const prior = events[i + 1];
      const restored = event.contact === "ONLINE" && ["STALE", "OFFLINE"].includes(prior?.contact);
      const resumed = event.contact === "ONLINE" && prior?.contact === "SUSPENDED";
      const fresh = event.reading === "FRESH" && prior?.reading === "STALE";
      const d = event.details;
      const reading = { FRESH: "Fresh reading", STALE: "Stale reading", UNAVAILABLE: "No trusted reading" };
      return <div key={event.checked_at} className="event">
        <Time value={event.checked_at} />
        <div>
          <strong>{restored ? "Contact restored" : resumed ? "Uploads resumed" : states[event.contact][0]}
            {" · "}{fresh ? "Fresh reading received" : reading[event.reading]}</strong>
          {event.last_contact_at && <small>Last contact · <Time value={event.last_contact_at} /></small>}
          {event.measured_at && <small>Measured · <Time value={event.measured_at} />
            {" · "}{flagText(d.flags)}{d.degraded && " · Degraded power"}</small>}
          {d?.received_flags?.length > 0 && d.received_flags.join() !== d.flags?.join() &&
            <small>Last received · {flagText(d.received_flags)}</small>}
          {d?.expected_interval_min != null && <small>Sampling · {d.expected_interval_min} min
            {" · Uploads · "}{uploadText(d.upload_plan, d.expected_upload_min)}
            {d.queued_readings != null && " · " + d.queued_readings + " queued at measurement"}</small>}
        </div>
      </div>;
    })}
  </details>;
}
export function Detail({ site: s, now, role, back, ack, onAck, database = false }) {
  const [note, setNote] = useState("");
  const r = s.latest;
  if (!r) return <>
    <a className="back" href={"#" + back}><ArrowLeft size={15} />Back to {back}</a>
    <PageTitle title={s.name} subtitle={s.node + " · Deployment " + s.dep + " · Simulated site"} />
    <Panel title={s.receivedFlags ? "Awaiting trusted measurement" : "Awaiting first reading"}>
      <Badge code={s.health} /><p>Last successful contact · <Time value={s.lastContact} /></p>
      {s.receivedFlags?.length > 0 && <p>Last received · <Time value={s.lastReceived} /> · {flagText(s.receivedFlags)}</p>}
      <HealthHistory events={s.healthEvents} />
    </Panel>
  </>;
  const image =
    s.evidence && Date.parse(s.evidence.at) <= Date.parse(now)
      ? s.evidence
      : null;
  const imageRecord =
    image && s.records.find((record) => record.id === image.id);
  const canReview = (onAck || s.actions) && role === "Officer" && r.alert && !ack;
  const readings = [
    [
      "Water level",
      r.level_cm === null
        ? "Unavailable"
        : r.level_cm + " cm · " + r.level_pct + "%",
    ],
    [
      "15-minute change",
      r.rate_cm15 === null
        ? "Unavailable"
        : (r.rate_cm15 > 0 ? "+" : "") + r.rate_cm15 + " cm/15 min",
    ],
    ["Visible blockage", levels[r.blockage] || "Unavailable"],
    ["Battery", r.batt_v == null ? "Unavailable" : r.batt_v + " V"],
    [
      "Charging",
      r.charging === null ? "Unknown" : r.charging ? "Charging" : "Idle",
    ],
    ["Device link", r.comm],
  ];
  return (
    <>
      <a className="back" href={"#" + back}>
        <ArrowLeft size={15} />
        Back to {back}
      </a>
      <PageTitle
        title={s.name}
        subtitle={r.node_id + " · Deployment " + s.dep + " · Simulated site"}
      />
      <div className="state-strip">
        <div>
          <small>
            {s.staleReading
              ? "Last measured condition · stale reading"
              : s.health === "SUSPENDED" ? "Last measured condition · uploads suspended"
              : s.historical ? "Last measured condition · missed contact" : "Measured condition"}
          </small>
          <Badge code={r.state} />
          {s.stateSince && <small>Since {stamp(s.stateSince)}</small>}
        </div>
        <div>
          <small>Held alert</small>
          {r.alert ? <Badge code={r.alert} /> : "No open alert"}
          {s.since && <small>Open since {stamp(s.since)}</small>}
        </div>
        <div>
          <small>Last measured</small>
          <Time value={r.ts} />
          <small>{duration(s.age)} ago</small>
        </div>
        {canReview && (
          <button
            onClick={() => focusDetailSection("review")}
          >
            {s.actions ? "Review officer actions" : "Review acknowledgement"}
          </button>
        )}
      </div>
      <div className="detail-grid">
        <Panel
          title="Water level trend"
          icon={Activity}
          aside={
            <span className="meta">
              Provisional guides · % of site reference
            </span>
          }
        >
          <Trend records={s.records} settings={s.settings} appliedVersion={s.appliedVersion} />
          {database && <small>Up to 50 most recent trusted measurements.</small>}
          <dl className="readings">
            {readings.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <div id="evidence">
          <Panel title="Verification image" headingId="evidence-title" icon={Camera}>
            {database ? (
              <div className="no-image">
                {!image?.url && <Camera size={28} />}
                {image?.id !== r.id && <>
                  <strong role="status">{uploadLabels[s.evidenceStatus] ?? uploadLabels.UNKNOWN}</strong>
                  <small>Latest record {r.id}</small>
                  {r.q.includes("CAM_FAULT") && <span>Camera unavailable at measurement time.</span>}
                </>}
                {image && <>
                  <strong>{image.id === r.id ? "Event evidence" : "Earlier evidence"}</strong>
                  {image.url
                    ? <EvidencePreview key={image.url} image={image} />
                    : <span>{image.status === "EXPIRED" ? "Evidence expired" : "Image reference available · metadata only"}</span>}
                  <Time value={image.at} />
                  <small>Record {image.id} · {image.reason}</small>
                  {image.conf != null && <small><Blockage record={image} /> · {Math.round(image.conf * 100)}% model score</small>}
                </>}
              </div>
            ) : !database && imageRecord ? (
              <figure>
                <img
                  src="/evidence-demo.jpg"
                  alt="Generated drainage view with floating debris in a concrete channel"
                />
                <figcaption>
                  <strong>
                    {image.at !== r.ts ? "Earlier evidence" : "Event evidence"}{" "}
                    · synthetic image
                  </strong>
                  <Time value={image.at} />
                  <small>
                    <Blockage record={imageRecord} /> ·{" "}
                    {Math.round(imageRecord.conf * 100)}% model score
                  </small>
                </figcaption>
              </figure>
            ) : (
              <div className="no-image">
                <Camera size={28} />
                <strong>No image for this event</strong>
                <span>
                  {r.q.includes("CAM_FAULT")
                    ? "Camera unavailable at measurement time."
                    : "No verification image was linked to this reading."}
                </span>
              </div>
            )}
          </Panel>
        </div>
      </div>
      <Panel title="Device health" icon={RadioTower}>
        <dl className="readings">
          <div>
            <dt>Contact</dt>
            <dd>
              <Badge code={s.health} />
            </dd>
          </div>
          <div>
            <dt>Last successful contact</dt>
            <dd>
              <Time value={s.lastContact} />
            </dd>
          </div>
          <div>
            <dt>Observation received</dt>
            <dd>
              <Time value={r.received_at} />
            </dd>
          </div>
          <div>
            <dt>Sampling interval</dt>
            <dd>{r.next_min} min</dd>
          </div>
          {database && <>
            <div><dt>Expected uploads</dt><dd>{uploadText(s.uploadPlan, s.uploadMinutes)}</dd></div>
            <div><dt>Queued at measurement</dt><dd>{s.queued ?? "Unreported"}</dd></div>
          </>}
          <div>
            <dt>Power mode</dt>
            <dd>{r.degraded ? "Degraded" : "Standard"}</dd>
          </div>
          {r.state === "UNDETERMINED" && s.lastValid && (
            <div>
              <dt>Last valid condition</dt>
              <dd>
                <Badge code={s.lastValid.state} />
                <small>{stamp(s.lastValid.ts)}</small>
              </dd>
            </div>
          )}
          <div>
            <dt>Quality flags</dt>
            <dd>{flagText(r.q)}</dd>
          </div>
          {database && <div><dt>Last received flags</dt><dd>
            {flagText(s.receivedFlags)}
            <small><Time value={s.lastReceived} /></small>
          </dd></div>}
        </dl>
        <HealthHistory events={s.healthEvents} />
      </Panel>
      <div id="events">
        <Panel title="Alert history" headingId="events-title" icon={ClipboardList}>
          {canReview && (
            <div className="event" id="review-context">
              <strong>{s.name} · {r.node_id} · {s.dep}</strong>
              <span>Held alert <Badge code={r.alert} /></span>
              <span>Measured <Time value={r.ts} /></span>
            </div>
          )}
          {onAck && canReview && (
            <form
              className="ack-form"
              onSubmit={(e) => {
                e.preventDefault();
                onAck({ ts: now, note: note.trim() });
                setNote("");
              }}
            >
              <label>
                Officer note (optional)
                <input
                  id="officer-note"
                  aria-describedby="review-context"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  placeholder="Add an inspection note"
                />
              </label>
              <button className="primary">Acknowledge in demo</button>
            </form>
          )}
          {s.actions && <OfficerActions key={s.route} site={s} />}
          {role === "Officer" && <NotificationHistory notifications={s.notifications} />}
          {database && <small>Up to 50 most recent alert changes.</small>}
          {!s.transitions.length && (
            <p className="empty">No drainage alert events.</p>
          )}
          {[...s.transitions].reverse().map((t) => (
            <div className="event" key={t.id}>
              <Badge code={t.alert || "NORMAL"} />
              <Time value={t.ts} />
              <span>{t.alert ? "Device reported alert" : "Alert cleared"}</span>
            </div>
          ))}
          {ack && (
            <div className="event">
              <Check size={16} />
              <strong>Demo officer acknowledged</strong>
              <Time value={ack.ts} />
              {ack.note && <span>{ack.note}</span>}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
