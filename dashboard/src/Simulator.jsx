import React, { useEffect, useState } from "react";
import { SlidersHorizontal, Radio, RotateCcw } from "lucide-react";
import loadMonitor from "./monitor.wasm?init";
import { sample } from "./monitorAdapter";
import { Badge, PageTitle, Panel } from "./ui";
import { levels } from "./data";
import observations from "../../contracts/fixtures/observations.json";

const defaults = { level_cm: 12, blockage: "CLEAR", conf: .91, batt_v: 3.92, connected: true };
function baseline(core) {
  core.reset();
  const first = sample(core, null, defaults, 0);
  return [sample(core, first, defaults, 15), first];
}
function level(row) {
  return row.level_cm === null ? "Probe invalid" : row.level_cm + " cm · " + row.level_cm * 2 + "%";
}
function image(row) {
  return levels[row.usable] ?? (row.blockage ? "Low confidence" : "Camera fault");
}
function delivery(row) {
  if (row.sent) return row.sent + " sent";
  return row.queued + " queued · " + (row.connected ? "Power policy" : "Link down");
}

function Experiment({ core }) {
  const [rows, setRows] = useState(() => baseline(core));
  const [step, setStep] = useState("15");
  const [input, setInput] = useState(defaults);
  const last = rows[0];
  const elapsed = step === "auto" ? last.next_min : Number(step);
  function change(key, value) { setInput({ ...input, [key]: value }); }
  function reset() {
    setInput(defaults);
    setStep("15");
    setRows(baseline(core));
  }
  function replay() {
    core.reset();
    const trace = [];
    for (const [i, record] of observations.entries()) {
      const minutes = i ? (Date.parse(record.ts) - Date.parse(observations[i-1].ts)) / 60000 : 0;
      trace.unshift(sample(core, trace[0], { ...record, connected: true }, minutes));
    }
    setRows(trace);
  }
  return <>
    <PageTitle title="Device simulator" subtitle="One synthetic node · 50 cm reference · Provisional thresholds">
      <button onClick={reset}><RotateCcw size={16} /> Reset</button>
    </PageTitle>
    <div className="detail-grid simulator">
      <Panel title="Next reading" icon={SlidersHorizontal}>
        <form className="admin-form" onSubmit={event => {
          event.preventDefault();
          setRows([sample(core, last, input, elapsed), ...rows.slice(0, 49)]);
        }}>
          <label>Water level (cm)
            <input type="number" min="0" max="100" step="0.5" required disabled={input.level_cm === null}
              value={input.level_cm ?? ""} onChange={e => change("level_cm", e.target.value === "" ? "" : Number(e.target.value))} />
          </label>
          <label>Probe
            <select value={input.level_cm === null ? "off" : "on"}
              onChange={e => change("level_cm", e.target.value === "off" ? null : defaults.level_cm)}>
              <option value="on">Working</option><option value="off">Invalid echo</option>
            </select>
          </label>
          <label>Visible blockage
            <select value={input.blockage ?? ""} onChange={e => change("blockage", e.target.value || null)}>
              {Object.entries(levels).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              <option value="">Camera fault</option>
            </select>
          </label>
          <label>Confidence (%)
            <input type="number" min="0" max="100" required disabled={!input.blockage}
              value={input.conf === "" ? "" : Math.round(input.conf * 100)}
              onChange={e => change("conf", e.target.value === "" ? "" : Number(e.target.value)/100)} />
          </label>
          <label>Resting battery (V)
            <input type="number" min="0" max="5" step="0.01" required value={input.batt_v}
              onChange={e => change("batt_v", e.target.value === "" ? "" : Number(e.target.value))} />
          </label>
          <label>LTE link
            <select value={String(input.connected)} onChange={e => change("connected", e.target.value === "true")}>
              <option value="true">Connected</option><option value="false">Disconnected</option>
            </select>
          </label>
          <label>Advance time
            <select value={step} onChange={e => setStep(e.target.value)}>
              <option value="15">15 minutes</option>
              <option value="auto">Scheduled · {last.next_min} min</option>
            </select>
          </label>
          <button className="primary">Take reading</button>
        </form>
      </Panel>
      <Panel title="Node decision" icon={Radio} aside={<small>+{last.minute} min</small>}>
        <dl className="simulation-result" aria-live="polite">
          <div><dt>Condition</dt><dd><Badge code={last.state} /></dd></div>
          <div><dt>Held alert</dt><dd>{last.alert ? <Badge code={last.alert} /> : "None"}</dd></div>
          <div><dt>Water</dt><dd>{level(last)}</dd></div>
          <div><dt>15-min change</dt><dd>{last.rate_cm15 === null ? "Unavailable" : last.rate_cm15 + " cm"}</dd></div>
          <div><dt>Camera</dt><dd>{image(last)}</dd></div>
          <div><dt>Battery</dt><dd>{last.batt_v} V · {last.degraded ? "Degraded" : "Normal"}</dd></div>
          <div><dt>Simulated delivery</dt><dd>{delivery(last)}</dd></div>
          <div><dt>Next interval</dt><dd>{last.next_min} min</dd></div>
        </dl>
      </Panel>
    </div>
    <Panel title="Reading log" aside={<button onClick={replay}>Replay example</button>}>
      <p className="simulation-note">This browser keeps the last 50 readings until you leave. Replay replaces them with six
        reference readings. Delivery is simulated locally. No data goes to the registry or History.</p>
      {rows.map(row => <div className="event" key={row.minute}>
        <strong>+{row.minute} min</strong><Badge code={row.state} />
        <span>{level(row)}</span><span>{image(row)}</span><span>{row.batt_v} V</span><small>{delivery(row)}</small>
      </div>)}
    </Panel>
  </>;
}

export function Simulator() {
  const [core, setCore] = useState(null);
  useEffect(() => {
    let active = true;
    loadMonitor().then(instance => {
      instance.exports._initialize();
      if (active) setCore(instance.exports);
    }).catch(() => { if (active) setCore(false); });
    return () => { active = false; };
  }, []);
  if (core === false) return <p role="alert">Cannot load the simulator. Reload in a browser with WebAssembly enabled.</p>;
  return core ? <Experiment core={core} /> : <p role="status">Loading simulator…</p>;
}

