import React, { useEffect, useState } from "react";
import { codes, names } from "./api";

const contexts = {
  site: "Site",
  camera: "Camera source",
  lighting: "Lighting",
  weather: "Weather",
  water_context: "Water context",
};
const share = (n) => (n === null ? "—" : Math.round(n * 100) + "%");

function Table({ caption, columns, rows }) {
  return (
    <div className="scroll" role="region" aria-label={caption} tabIndex="0">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...values]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {values.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DatasetReport({ api, collection, rows, notify }) {
  const [data, setData] = useState(null);
  const [field, setField] = useState("site");
  useEffect(() => {
    let current = true;
    api(collection + "/report")
      .then((r) => current && setData(r))
      .catch((e) => current && notify(e.message, true));
    return () => {
      current = false;
    };
  }, [api, collection, rows, notify]);
  if (!data) return <p role="status">Loading report…</p>;
  const { agreement, duplicates, quality, pending } = data;
  const missing = Object.entries(contexts).flatMap(([key, title]) =>
    data.by_context[key].flatMap((row) => {
      const absent = codes.slice(0, 3).filter((c) => !row[c]);
      return absent.length ? [title + " " + row.value + " has no " + absent.map((c) => names[c]).join(" or ")] : [];
    }),
  );
  return (
    <>
      <h1>Dataset report</h1>
      <p>
        {data.originals} originals · {data.complete} complete · {pending.unreviewed} unreviewed ·{" "}
        {pending.one_review} with one review · {pending.disagreement} to resolve
      </p>
      <section className="panel paper stack">
        <h2>Class distribution</h2>
        <Table
          caption="Completed photos by class"
          columns={["Class", "Photos", "Sessions", ...(data.remaining_to_target ? ["Still needed"] : [])]}
          rows={codes.map((c) => [
            names[c],
            data.classes[c],
            data.sessions_per_class[c],
            ...(data.remaining_to_target ? [data.remaining_to_target[c] ?? "—"] : []),
          ])}
        />
        <label>
          Compare by
          <select value={field} onChange={(e) => setField(e.target.value)}>
            {Object.entries(contexts).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <Table
          caption={"Completed photos by " + contexts[field].toLowerCase()}
          columns={[contexts[field], ...codes.map((c) => names[c])]}
          rows={data.by_context[field].map((row) => [row.value, ...codes.map((c) => row[c])])}
        />
        {!!missing.length && (
          <details>
            <summary>{missing.length} coverage gaps</summary>
            <ul>
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <section className="panel paper stack">
        <h2>Reviewer agreement</h2>
        <p>
          {agreement.matching} of {agreement.pairs} first pairs match · {share(agreement.fraction)} · Kappa{" "}
          {agreement.kappa === null ? "—" : agreement.kappa.toFixed(2)}
        </p>
        <small>
          Kappa adjusts for matches expected by chance. The acceptance level is Open. Final decisions by a third
          reviewer do not change these figures.
        </small>
        <Table
          caption="First two labels, in either order"
          columns={["Label", ...codes.map((c) => names[c])]}
          rows={codes.map((a, i) => [
            names[a],
            ...codes.map((b, j) => (j < i ? "" : agreement.votes[a][b])),
          ])}
        />
      </section>
      <section className="panel paper stack">
        <h2>Duplicates and image quality</h2>
        <p>
          {duplicates.suggested} suggested pairs · {duplicates.related} kept together · {duplicates.distinct}{" "}
          different · {duplicates.unreviewed} not compared
        </p>
        <p>
          {quality.unassessable} unassessable · {quality.flagged} with provisional quality flags, of which{" "}
          {quality.flagged_with_class} received a class
        </p>
        <small>Use Library → Check quality to compare the remaining pairs.</small>
      </section>
      <section className="panel paper stack">
        <h2>Sessions</h2>
        <Table
          caption="Completeness by session"
          columns={["Site / deployment / session", "Photos", "Complete"]}
          rows={data.sessions.map((s) => [s.name, s.originals, s.complete])}
        />
      </section>
    </>
  );
}
