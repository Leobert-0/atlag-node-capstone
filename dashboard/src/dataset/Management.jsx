import React, { useState, useEffect } from "react";
import { codes, names } from "./api";

export function Reviewers({ api, notify, busy, setBusy }) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    api("reviewers")
      .then(setPeople)
      .catch((e) => notify(e.message, true));
  }, [api, notify]);
  async function save(path, data, form) {
    setBusy(true);
    try {
      await api(path, "POST", data);
      form?.reset();
      setPeople(await api("reviewers"));
      notify(form ? "Reviewer created." : "Reviewer access updated.");
    } catch (e) {
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Reviewers</h1>
      <p>
        Give each person one private account. Any two reviewers can label a photo. A third can settle a
        disagreement.
      </p>
      <div className="work-grid">
        <section className="panel paper stack">
          <h2>Reviewer access</h2>
          {people.length === 0 && <p>No reviewer accounts yet.</p>}
          {people.map((r) => (
            <div className="row spread" key={r.username}>
              <strong>{r.username}</strong>
              <button
                disabled={busy}
                onClick={() => save("reviewers/" + r.username, { enabled: !r.enabled })}
              >
                {r.enabled ? "Disable" : "Enable"}
              </button>
            </div>
          ))}
        </section>
        <form
          className="panel paper stack"
          onSubmit={(e) => {
            e.preventDefault();
            save("reviewers", Object.fromEntries(new FormData(e.currentTarget)), e.currentTarget);
          }}
        >
          <h2>Add reviewer</h2>
          <label>
            Reviewer ID
            <input
              required
              name="username"
              pattern="[a-z0-9][a-z0-9._\-]{0,63}"
              placeholder="reviewer-01"
              autoComplete="off"
            />
          </label>
          <label>
            Temporary password
            <input required name="password" minLength={12} type="password" autoComplete="new-password" />
          </label>
          <small>
            Use at least 12 characters. Reviewers can change their password from the account menu.
          </small>
          <button disabled={busy} className="primary">
            Create reviewer
          </button>
        </form>
      </div>
    </>
  );
}

function Report() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  async function load(event) {
    setError("");
    setReport(null);
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 8000000) throw Error();
      const data = JSON.parse(await file.text());
      const scores = data.validation?.int8 ?? data;
      const split = data.validation ? "validation" : data.split;
      const rate = (value) => value === null || (Number.isFinite(value) && value >= 0 && value <= 1);
      if (
        !["test", "validation"].includes(split) ||
        !/^[a-f0-9]{64}$/.test(data.model_sha256) ||
        !rate(scores.accuracy_all_assessable) ||
        !rate(scores.macro_f1) ||
        !codes.slice(0, 3).every((c) => rate(scores.per_class[c].recall))
      )
        throw Error();
      setReport({ scores, split, hash: data.model_sha256 });
    } catch {
      setError("Choose a valid training report or prediction evaluation JSON file.");
    }
  }
  const percent = (n) => (n === null ? "No samples" : (n * 100).toFixed(1) + "%");
  return (
    <div className="stack panel paper">
      <h2>Model results</h2>
      <p>Open a local training report or evaluation JSON. Results stay in this tab.</p>
      <label>
        Report file
        <input type="file" accept=".json" onChange={load} />
      </label>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <strong>
            Provisional · {report.split} · {report.hash.slice(0, 12)}
          </strong>
          <p>Assessable accuracy · {percent(report.scores.accuracy_all_assessable)}</p>
          <p>Macro F1 · {percent(report.scores.macro_f1)}</p>
          {codes.slice(0, 3).map((c) => (
            <p key={c}>
              {names[c]} recall · {percent(report.scores.per_class[c].recall)}
            </p>
          ))}
          <small>
            Check the source and split before reporting results. Synthetic runs are practice only.
          </small>
        </>
      )}
    </div>
  );
}

export function Release({ rows, api, notify, busy, setBusy }) {
  const [result, setResult] = useState(null);
  const ready = rows.filter((r) => r.final);
  const uncompared = ready.filter((r) => r.similar && !r.comparison).length;
  const rejected = ready.filter((r) => r.final === "UNASSESSABLE").length;
  async function save(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      const ids = new TextEncoder().encode(ready.map((r) => r.id).join(","));
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", ids));
      const snapshot = Array.from(hash, (n) => n.toString(16).padStart(2, "0")).join("");
      setResult(await api("export", "POST", { confirmed: true, snapshot }));
      form.reset();
      notify("Private export created.");
    } catch (err) {
      form.reset();
      notify(err.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Study export</h1>
      <div className="work-grid">
        <form className="panel paper stack" onSubmit={save}>
          <h2>{ready.length} complete originals</h2>
          <p>
            {ready.length - rejected} assessable · {rejected} for quality evaluation ·{" "}
            {rows.length - ready.length} pending and excluded
          </p>
          {!!uncompared && (
            <p>{uncompared} possible duplicates have not been compared. The release lists them as unreviewed.</p>
          )}
          <p>
            Save original bytes, the review CSV, crop definitions and a release record in a new private folder on
            this workstation. Each release gets its own version number.
          </p>
          <label className="tick">
            <input type="checkbox" required />I checked permission, crop boundaries, capture details, quality
            flags and near duplicates.
          </label>
          <button className="primary" disabled={!ready.length || busy}>
            {busy ? "Exporting…" : "Create private export"}
          </button>
          {result && (
            <div>
              <strong>
                {result.count} originals saved · Dataset version {result.version}
              </strong>
              <p>~/.atlag-capstone/dataset/exports/{result.name}</p>
              <small>
                Follow the ML guide to prepare a grouped split. Manage this copy under the agreed retention
                terms.
              </small>
            </div>
          )}
        </form>
        <Report />
      </div>
    </>
  );
}
