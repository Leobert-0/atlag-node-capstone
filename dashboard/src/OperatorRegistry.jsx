import React, { useState } from "react";
import { PageTitle, Panel, Time } from "./ui";
import { roles } from "./data";
import { useDemoRead, apiBase } from "./useDemoRead";
import { operatorWrite } from "./operatorWrite";
import { SiteCoordinates } from "./SiteMap";

function roleOptions() {
  return Object.keys(roles).map(role => <option key={role}>{role}</option>);
}

function Accounts({ accounts, actor, save }) {
  const [username, setUsername] = useState("");
  const account = accounts.find(a => a.username === username);
  function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    save("accounts", { ...fields, username: account?.username ?? fields.username,
      version: account?.version ?? 0, enabled: fields.enabled !== "false" });
  }
  return <Panel title="Accounts">
    <form className="admin-form" key={username} onSubmit={submit}>
      <label>Account
        <select value={username} onChange={event => setUsername(event.target.value)}>
          <option value="">Create an account</option>
          {accounts.map(a => <option key={a.username} disabled={a.username === actor} value={a.username}>
            {a.username} · {a.role}{a.enabled ? "" : " · Disabled"}
          </option>)}
        </select>
      </label>
      {!account && <>
        <label>New username<input name="username" required autoComplete="off" maxLength={64}
          pattern="[a-z0-9][a-z0-9._\-]*" title="Lowercase letters, digits, dots, underscores and hyphens" /></label>
        <label>Initial password<input name="password" required type="password" autoComplete="new-password"
          minLength={12} placeholder="At least 12 characters" /></label>
      </>}
      <label>Role<select name="role" defaultValue={account?.role ?? "Viewer"}>{roleOptions()}</select></label>
      {account && <label>Access<select name="enabled" defaultValue={String(account.enabled)}>
        <option value="true">Enabled</option><option value="false">Disabled</option>
      </select></label>}
      <button className="primary">{account ? "Save account" : "Create account"}</button>
    </form>
  </Panel>;
}

const levels = [
  ["warning_pct","Warning level (%)"], ["critical_pct","Critical level (%)"],
  ["warning_rise_cm","Warning rise (cm/15 min)"], ["critical_rise_cm","Critical rise (cm/15 min)"],
];

function Settings({ site, save }) {
  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(levels.map(([name]) => [name, Number(fields.get(name))]));
    save("deployments/" + site.node_id + "/" + site.dep + "/thresholds", { ...values, version: site.version });
  }
  return <form className="admin-form" onSubmit={submit}>
    <p className="full">Registered location · {site.lat}, {site.lon}</p>
    <small className="full">Provisional thresholds · Revision {site.version} · Effective <Time value={site.effective_at} /></small>
    {site.config_revision === "replay-v1" && <p className="full">
      {site.version === 0 ? "Changing thresholds or relocating this node stops its recorded simulation. Earlier readings stay in History."
        : "Recorded simulation stopped. These thresholds need a new source of readings."}
    </p>}
    {levels.map(([name,label]) => <label key={name}>{label}
      <input name={name} type="number" step="any" min="0" required defaultValue={site[name]} />
    </label>)}
    <button className="primary">Save thresholds</button>
  </form>;
}

function Installation({ current, save }) {
  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    for (const name of ["lat","lon","mount_cm","reference_cm"]) values[name] = Number(values[name]);
    save("deployments", { ...values, previous_dep: current?.dep ?? null });
  }
  return <form className="admin-form" onSubmit={submit}>
    {current && <p className="full">Starting the new installation closes {current.dep} immediately. Its readings stay in History.</p>}
    <label>Node ID<input name="node_id" required defaultValue={current?.node_id} readOnly={Boolean(current)} maxLength={8} /></label>
    <label>Deployment ID<input name="dep" required maxLength={8} /></label>
    <label>Site name<input name="site" required maxLength={100} /></label>
    <SiteCoordinates />
    <label>Mount height (cm)<input name="mount_cm" type="number" min="0" step="any" required /></label>
    <label>Reference height (cm)<input name="reference_cm" type="number" min="0" step="any" required /></label>
    <label>Camera ROI reference<input name="roi_reference" maxLength={100} required /></label>
    <label>Datum reference<input name="datum_reference" maxLength={100} required /></label>
    <button className="primary">{current ? "Start new deployment" : "Register node"}</button>
  </form>;
}

const descriptions = { register: "Registered node", relocate: "Started deployment",
  thresholds: "Changed thresholds", account: "Saved account", password: "Changed password" };

export function OperatorRegistry() {
  const result = useDemoRead(apiBase + "/administration/deployments");
  const [node, setNode] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  async function save(route, values) {
    setBusy(true);
    setFeedback(null);
    try {
      const event = await operatorWrite("/administration/" + route, values);
      setFeedback({ message: descriptions[event.operation] + " · " + event.subject, token: event.device_token });
      if (event.operation === "register") setNode(event.subject);
      result.retry();
    } catch (failure) { setFeedback({ error: failure.message }); }
    finally { setBusy(false); }
  }
  const active = result.data?.deployments.filter(d => !d.closed) ?? [];
  const site = active.find(d => d.node_id === node);
  return <>
    <PageTitle title="Administration" subtitle="Simulated deployment registry" />
    {feedback && <div className="admin-message" role={feedback.error ? "alert" : "status"}>
      {feedback.error ?? feedback.message}
      {feedback.token && <p>Copy the simulated device token now. It appears once. <code>{feedback.token}</code></p>}
      <button onClick={() => setFeedback(null)}>Dismiss</button>
    </div>}
    {result.failed ? <p role="alert">Registry unavailable. <button onClick={result.retry}>Retry</button></p>
      : !result.data ? <p role="status">Loading registry…</p>
      : <fieldset className="admin-controls" disabled={busy}>
        <Panel title="Registered deployments">
          <label className="site-picker">Active installation
            <select value={node} onChange={event => setNode(event.target.value)}>
              <option value="">Register a new node</option>
              {active.map(d => <option key={d.node_id} value={d.node_id}>{d.node_id} · {d.site} · {d.dep}</option>)}
            </select>
          </label>
          {site ? <div key={site.node_id + "/" + site.dep}>
            <Settings site={site} save={save} />
            <details><summary>Relocate this node</summary><Installation current={site} save={save} /></details>
          </div> : <Installation save={save} />}
          <details><summary>All installations</summary>
            {result.data.deployments.map(d => <div className="event" key={d.node_id + "/" + d.dep}>
              <strong>{d.site}</strong><span>{d.node_id} · {d.dep}</span><small>{d.closed ? "Closed" : "Active"}</small>
            </div>)}
          </details>
        </Panel>
        <Accounts accounts={result.data.accounts} actor={result.data.actor} save={save} />
        <Panel title="Recent changes">
          {!result.data.events.length && <p className="empty">No administrator changes recorded.</p>}
          {result.data.events.map(e => <div className="event" key={e.event_id}>
            <strong>{descriptions[e.operation]}</strong><span>{e.subject} {e.dep} · Revision {e.version}</span>
            <span>{e.actor}</span><Time value={e.recorded_at} />
            {e.operation === "account" && <small>{e.changes.role} · {e.changes.enabled ? "Enabled" : "Disabled"}</small>}
            {e.operation === "thresholds" && <small>Warning {e.changes.warning_pct}% / +{e.changes.warning_rise_cm} cm · Critical {e.changes.critical_pct}% / +{e.changes.critical_rise_cm} cm per 15 min</small>}
          </div>)}
        </Panel>
      </fieldset>}
  </>;
}
