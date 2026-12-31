import React, { useRef, useState } from "react";
import { Badge, Time } from "./ui";
import { operatorWrite } from "./operatorWrite";

export function ActionText({ action }) {
  return <>
    <strong>{action.actor} {action.escalated ? "escalated to Viewer in simulation" : action.acknowledged ? "acknowledged" : "added a note"}</strong>
    <Time value={action.recorded_at} seconds={action.escalated} />
    {action.note && <span>{action.note}</span>}
  </>;
}

export function OfficerActions({ site }) {
  const [submitted, setSubmitted] = useState([]);
  const [note, setNote] = useState("");
  const [draftFor, setDraftFor] = useState(null);
  const [reviewFor, setReviewFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(null);
  const transition = site.transitions.at(-1);
  const version = transition?.id + "/" + site.latest.id;
  const changed = note && draftFor !== version;
  const open = site.latest.alert && transition?.alert;
  const saved = new Set(site.actions.map(a => a.request_id));
  const actions = [...submitted.filter(a => !saved.has(a.request_id)), ...site.actions];
  const acknowledged = actions.some(a => a.transition_id === transition?.id && a.acknowledged);
  const shared = site.sharedWithViewer || actions.some(a => a.escalated && a.transition_id === transition?.id);
  const canShare = site.simulateEscalation && acknowledged && !shared && transition?.alert === "CRITICAL"
    && site.latest.alert === "CRITICAL" && site.currentCondition === "CRITICAL";
  const confirming = canShare && reviewFor === version && !changed;

  async function submit(acknowledge, escalate = false) {
    if (busy || changed || !open || (!acknowledge && !note.trim())) return;
    if (escalate && !confirming) return;
    const data = { record_id: site.latest.id, transition_id: transition.id, acknowledged: acknowledge, note: note.trim() };
    if (escalate) data.escalated = true;
    const signature = JSON.stringify(data);
    if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const result = await operatorWrite("/deployments/" + site.route + "/actions", {
        ...data, request_id: pending.current.id,
      });
      setSubmitted(previous => [result, ...previous]);
      pending.current = null;
      setNote("");
      setReviewFor(null);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <>
    {(open || note) && <form className="ack-form" onSubmit={event => {
      event.preventDefault();
      if (!confirming) submit(false);
    }}>
      <label>{confirming ? "Private escalation reason" : "Officer note"}
        <input id="officer-note" aria-describedby={open ? "review-context" : undefined}
          maxLength={300} value={note} disabled={busy}
          onChange={e => {
            if (!note) setDraftFor(version);
            setNote(e.target.value);
            setError("");
          }} placeholder={confirming ? "Why does this need review?" : "Add an inspection note"} />
      </label>
      {changed && <span role="alert">{open ? "A new reading arrived. Review it before saving." : "The alert closed. Your draft is unsaved."}
        {open && <button type="button" onClick={() => setDraftFor(version)}>Use draft for record {site.latest.id}</button>}
      </span>}
      {open && !acknowledged && <button type="button" className="primary" onClick={() => submit(true)}
        disabled={busy || changed}>Acknowledge alert</button>}
      {!confirming && <button disabled={busy || changed || !open || !note.trim()}>Save note</button>}
      {canShare && !confirming && <button type="button" disabled={busy || changed}
        onClick={() => setReviewFor(version)}>Review simulated escalation</button>}
      {confirming && <>
        <p className="escalation-review">
          Share record {site.latest.id} and later readings with the Viewer while this Critical alert stays open.
          The reason stays private to Officers. This simulation sends no messages and dispatches no one.
        </p>
        <button type="button" className="primary" disabled={busy || !note.trim()}
          onClick={() => submit(false, true)}>Escalate to Viewer</button>
        <button type="button" disabled={busy} onClick={() => setReviewFor(null)}>Cancel</button>
      </>}
      {site.simulateEscalation && shared && <small className="escalation-review">Shared with the Viewer in this simulation.</small>}
      {site.simulateEscalation && open === "CRITICAL" && !shared && !canShare &&
        <small className="escalation-review">{site.currentCondition === "CRITICAL"
          ? "Acknowledge this Critical alert before simulating escalation."
          : "Simulated escalation requires a fresh Critical condition."}</small>}
      {error && <span role="alert">{error}</span>}
      <span role="status">{busy ? "Saving…" : !error && !note && submitted[0]?.record_id === site.latest.id ? "Saved" : ""}</span>
    </form>}
    {actions.map(action => <div className="event" key={action.request_id}>
      <Badge code={action.severity} />
      <ActionText action={action} />
      <small>Record {action.record_id}</small>
    </div>)}
  </>;
}
