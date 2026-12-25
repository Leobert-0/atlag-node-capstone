import React, { useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Images, RefreshCw, Trash2, Upload } from "lucide-react";
import { names, codes, time } from "./api";

const descriptions = [
  "Below about 10% coverage",
  "About 10–50%, or a partial screen with visible passage",
  "Above 50%, or waste hides the opening",
  "Darkness, blur or another obstruction prevents a judgment",
];
const imageUrl = (collection, id) => "/v1/operator/" + collection + "/photos/" + id;
const idText = (r) => r.id.slice(0, 8);

function Frame({ collection, row, admin, close, submit, decide, remove, next, previous, busy }) {
  const [choice, setChoice] = useState("");
  const [loaded, setLoaded] = useState("loading");
  const [compare, setCompare] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canVote = !admin && row.task && loaded === "ready";
  useEffect(() => {
    if (!canVote) return;
    const onKey = (e) => {
      if (!e.altKey && !e.ctrlKey && !e.metaKey && !busy && /^[1-4]$/.test(e.key))
        setChoice(codes[+e.key - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, canVote]);
  return (
    <>
      <div className="row spread">
        <button onClick={close} disabled={busy}>
          <ArrowLeft size={18} />
          {admin ? "Library" : "My queue"}
        </button>
        <div className="row">
          <button aria-label="Previous photo" disabled={!previous || busy} onClick={previous}>
            <ChevronLeft />
          </button>
          <button aria-label="Next photo" disabled={!next || busy} onClick={next}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="work-grid">
        <figure>
          <div className={compare ? "viewer paired" : "viewer"}>
            {loaded !== "ready" && (
              <span role="status">
                {loaded === "loading" ? "Loading crop…" : "Photo unavailable. Refresh the library."}
              </span>
            )}
            <img
              src={imageUrl(collection, row.id)}
              alt="Drainage opening for review"
              onLoad={() => setLoaded("ready")}
              onError={() => setLoaded("failed")}
            />
            {compare && <img src={imageUrl(collection, row.similar)} alt="Earlier similar photo" />}
          </div>
          <figcaption>
            {compare
              ? "Current photo followed by earlier photo " + row.similar.slice(0, 8)
              : "Review crop · " + row.roi_version}
            <small>
              {row.dimensions.join(" × ")} px original · Crop [{row.box.join(", ")}] ·{" "}
              {row.camera === "installed" ? "Installed camera" : "Handheld reference"}
            </small>
          </figcaption>
        </figure>
        <section className="stack">
          <div>
            <h1>
              {row.site} · {row.session}
            </h1>
            <small>
              {time(row.captured_at)} · {idText(row)}
            </small>
          </div>
          {admin ? (
            <>
              <div className="paper panel stack">
                <h2>{names[row.final] || row.status}</h2>
                {row.choices.map((c, i) => (
                  <div key={i} className="row spread">
                    <span>
                      {i === 2 ? "Decision · " : ""}
                      {row.actors[i]}
                    </span>
                    <strong>{names[c]}</strong>
                  </div>
                ))}
                {row.similar && (
                  <button onClick={() => setCompare(!compare)}>
                    {compare ? "Hide comparison" : "Compare possible duplicate"}
                  </button>
                )}
                {row.comparison && (
                  <p>
                    {row.comparison === "RELATED"
                      ? "Kept together with the earlier photo in every split."
                      : "Marked as a different scene."}
                  </p>
                )}
                {compare && (
                  <div className="row">
                    <button
                      disabled={busy}
                      aria-pressed={row.comparison === "RELATED"}
                      onClick={() => decide("RELATED")}
                    >
                      Keep together
                    </button>
                    <button
                      disabled={busy}
                      aria-pressed={row.comparison === "DISTINCT"}
                      onClick={() => decide("DISTINCT")}
                    >
                      Different scenes
                    </button>
                    <small>For an unwanted copy, delete the photo below.</small>
                  </div>
                )}
                {!!row.flags.length && <p>Provisional quality flags · {row.flags.join(", ")}</p>}
                <small>
                  {row.deployment} · {row.lighting} · {row.weather} · {row.water_context}
                </small>
                <small>Permission reference · {row.authorization_ref}</small>
              </div>
              {deleting ? (
                <div className="stack">
                  <p>Delete this original, preview and all its reviews? Existing exports are separate.</p>
                  <div className="row">
                    <button disabled={busy} onClick={() => setDeleting(false)}>
                      Cancel
                    </button>
                    <button disabled={busy} className="primary" onClick={remove}>
                      Confirm deletion
                    </button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setDeleting(true)}>
                  <Trash2 size={16} />
                  Delete photo
                </button>
              )}
            </>
          ) : row.task ? (
            <>
              <div>
                <h2>{row.task === "resolve" ? "Resolve disagreement" : "Label the opening"}</h2>
                {row.choices && <p>Independent labels · {row.choices.map((c) => names[c]).join(" and ")}</p>}
                <small>Provisional guide · Judge visible waste in the crop only.</small>
              </div>
              <div className="choices">
                {codes.map((code, i) => (
                  <button
                    key={code}
                    disabled={!canVote || busy}
                    aria-pressed={choice === code}
                    onClick={() => setChoice(code)}
                  >
                    <kbd>{i + 1}</kbd>
                    <span>
                      {names[code]}
                      <small>{descriptions[i]}</small>
                    </span>
                    {choice === code && <Check size={20} />}
                  </button>
                ))}
              </div>
              <button
                disabled={!canVote || !choice || busy}
                className="primary"
                onClick={() => submit(choice)}
              >
                {busy
                  ? "Saving…"
                  : row.task === "resolve"
                    ? "Save final decision"
                    : "Save label and continue"}
              </button>
              <small>Submitted reviews are locked. Select a label or use keys 1–4.</small>
            </>
          ) : (
            <p>{row.status}. No further action needed from you.</p>
          )}
        </section>
      </div>
    </>
  );
}

export function Library({ admin, collection, rows, api, refresh, setPage, busy, setBusy, notify }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(admin ? "All" : "My tasks");
  const [id, setId] = useState(null);
  const [page, setIndex] = useState(0);
  const matches = rows.filter(
    (r) =>
      (filter === "All" ||
        filter === r.status ||
        (filter === "My tasks" && r.task) ||
        (filter === "Check quality" && (r.flags?.length || (r.similar && !r.comparison)))) &&
      [r.site, r.session, r.id, r.roi_version].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const index = matches.findIndex((r) => r.id === id);
  const row = matches[index];
  const perPage = 24;
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / perPage) - 1));
  function open(next) {
    setId(next);
    notify("");
    window.scrollTo(0, 0);
  }
  async function perform(label) {
    setBusy(true);
    try {
      const path = collection + "/photos/" + id;
      if (admin) await api(path, "DELETE");
      else await api(path + "/reviews", "POST", { label, task: row.task });
      const updated = await refresh();
      const upcoming =
        !admin &&
        updated &&
        [...matches.slice(index + 1), ...matches.slice(0, index)].find((m) =>
          updated.some((r) => r.id === m.id && r.task),
        );
      setId(upcoming?.id || null);
      if (updated) notify(admin ? "Photo deleted." : "Review saved.");
      window.scrollTo(0, 0);
    } catch (e) {
      await refresh();
      setId(null);
      notify(e.message, true);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }
  async function decide(decision) {
    setBusy(true);
    try {
      await api(collection + "/photos/" + id + "/comparison", "POST", { other: row.similar, decision });
      if (await refresh()) notify("Comparison saved.");
    } catch (e) {
      await refresh();
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  if (row)
    return (
      <Frame
        key={id}
        {...{ admin, collection, row, busy }}
        submit={perform}
        decide={decide}
        close={() => open(null)}
        previous={index > 0 ? () => open(matches[index - 1].id) : null}
        next={matches[index + 1] ? () => open(matches[index + 1].id) : null}
        remove={() => perform()}
      />
    );
  const paired = rows.filter((r) => r.choices?.length >= 2);
  const agreed = paired.filter((r) => r.choices[0] === r.choices[1]).length;
  return (
    <>
      <div className="row spread">
        <div>
          <h1>{admin ? "Photo library" : "Review queue"}</h1>
          <p>
            {rows.length} photos ·{" "}
            {admin
              ? rows.filter((r) => r.final).length + " complete"
              : rows.filter((r) => r.task).length + " awaiting your review"}
          </p>
        </div>
        <div className="row">
          <button aria-label="Refresh photos" onClick={refresh}>
            <RefreshCw size={17} />
          </button>
          {admin ? (
            <button className="primary" onClick={() => setPage("Import")}>
              <Upload size={17} />
              Import photos
            </button>
          ) : (
            <button
              className="primary"
              disabled={!matches.some((r) => r.task)}
              onClick={() => open(matches.find((r) => r.task).id)}
            >
              Start review
            </button>
          )}
        </div>
      </div>
      {admin && (
        <div className="balance panel">
          {codes.map((code) => {
            const count = rows.filter((r) => r.final === code).length;
            const target = collection === "study" && code !== "UNASSESSABLE";
            return (
              <div key={code}>
                <span>{names[code]}</span>
                <strong>
                  {count}
                  {target && <small> / 600</small>}
                </strong>
                {target && <progress max="600" value={count} aria-label={names[code]} />}
              </div>
            );
          })}
          <div>
            <span>Initial agreement</span>
            <strong>{paired.length ? Math.round((100 * agreed) / paired.length) + "%" : "—"}</strong>
            <small>
              {agreed} of {paired.length} pairs
            </small>
          </div>
        </div>
      )}
      {rows.length === 0 ? (
        <section className="vacant">
          <Images size={36} />
          <h2>No photos yet</h2>
          <p>
            {admin
              ? "Import the first session to begin independent review."
              : "An administrator can import a session for review."}
          </p>
        </section>
      ) : (
        <>
          <div className="row spread">
            <label>
              Find photos
              <input
                type="search"
                value={query}
                placeholder="Site, session, ROI or ID"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIndex(0);
                }}
              />
            </label>
            <label>
              Review status
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setIndex(0);
                }}
              >
                {(admin
                  ? ["All", "Unreviewed", "One review", "Disagreement", "Complete", "Check quality"]
                  : ["My tasks", "To label", "Resolve", "Submitted", "Complete", "All"]
                ).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          {!matches.length && <p>No photos match this view.</p>}
          <div className="library">
            {matches.slice(current * perPage, (current + 1) * perPage).map((r) => (
              <button key={r.id} onClick={() => open(r.id)}>
                <img loading="lazy" alt="" src={imageUrl(collection, r.id)} />
                <span>
                  {r.site} · {r.session}
                  <small>
                    {idText(r)} · {names[r.final] || r.status}
                  </small>
                  {((r.similar && r.comparison !== "DISTINCT") || !!r.flags?.length) && (
                    <small className="warning">
                      {[
                        r.comparison === "RELATED"
                          ? "Related photo"
                          : r.similar && !r.comparison
                            ? "Possible duplicate"
                            : "",
                        ...r.flags,
                      ].filter(Boolean).join(" · ")}
                    </small>
                  )}
                </span>
              </button>
            ))}
          </div>
          {matches.length > perPage && (
            <div className="row">
              <button disabled={!current} onClick={() => setIndex(current - 1)}>
                Previous
              </button>
              Page {current + 1} of {Math.ceil(matches.length / perPage)}
              <button
                disabled={(current + 1) * perPage >= matches.length}
                onClick={() => setIndex(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
