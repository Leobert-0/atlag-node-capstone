import React, { useEffect, useState } from "react";
import { ArrowLeft, ImagePlus, Upload, X } from "lucide-react";

const fields = [
  ["site", "Site ID", "AT-01"],
  ["deployment", "Deployment ID", "PILOT-01"],
  ["session", "Session ID", "S-01"],
  ["roi_version", "ROI version", "AT01-V1"],
  ["lighting", "Lighting", "Daylight"],
  ["weather", "Weather", "Overcast"],
  ["water_context", "Water context", "Low water"],
  ["authorization_ref", "Permission reference", "AUTH-01"],
];

function Capture({ item, remove, update }) {
  const [url, setUrl] = useState();
  useEffect(() => {
    const ref = URL.createObjectURL(item.file);
    setUrl(ref);
    return () => URL.revokeObjectURL(ref);
  }, [item.file]);
  return (
    <div className="capture">
      <img src={url} alt="" />
      <div>
        <strong>{item.file.name}</strong>
        <small>{(item.file.size / 1048576).toFixed(2)} MiB</small>
        {item.error && <small role="alert">{item.error}</small>}
      </div>
      <label>
        Captured in PHT
        <input
          type="datetime-local"
          required
          step="1"
          value={item.time}
          onChange={(e) => update(e.target.value)}
        />
      </label>
      <button type="button" aria-label={"Remove " + item.file.name} onClick={remove}>
        <X size={18} />
      </button>
    </div>
  );
}

export function Import({ collection, api, done, busy, setBusy }) {
  const study = collection === "study";
  const [files, setFiles] = useState([]);
  const [crop, setCrop] = useState(false);
  const [status, setStatus] = useState("");
  const [added, setAdded] = useState(0);
  function choose(event) {
    const selected = Array.from(event.target.files);
    setFiles((old) => [...old, ...selected.map((file) => ({ file, time: "", key: crypto.randomUUID() }))]);
    event.target.value = "";
  }
  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const box = crop ? ["left", "top", "right", "bottom"].map((k) => Number(data[k])) : null;
    setBusy(true);
    const retry = [];
    for (const [i, item] of files.entries()) {
      setStatus("Importing " + (i + 1) + " of " + files.length + "…");
      const captured_at = item.time + (item.time.length === 16 ? ":00" : "") + "+08:00";
      try {
        await api(
          collection + "/photos",
          "POST",
          { ...data, box, authorized: data.authorized === "on", captured_at },
          item.file,
        );
      } catch (e) {
        retry.push({ ...item, error: e.message });
      }
    }
    const total = added + files.length - retry.length;
    setBusy(false);
    if (!retry.length) return done(total);
    setAdded(total);
    setFiles(retry);
    setStatus(total + " imported. Check the remaining photos below.");
  }
  return (
    <form className="imports" onSubmit={submit}>
      <div className="row spread">
        <h1>Import photos</h1>
        <button disabled={busy} type="button" onClick={() => done(added)}>
          <ArrowLeft size={17} />
          Back to library
        </button>
      </div>
      <p>Use one capture session per batch. Keep names and identifying details out of the form.</p>
      <fieldset disabled={busy} className="work-grid">
        <div>
          <label className="picker">
            <ImagePlus size={29} />
            Choose photos
            <small>JPEG or PNG · Up to 16 MiB and 32 megapixels each</small>
            <input type="file" multiple accept="image/jpeg,image/png" onChange={choose} />
          </label>
          {files.length > 1 && (
            <div className="row spread">
              <strong>{files.length} photos</strong>
              <button
                type="button"
                disabled={!files[0].time}
                onClick={() => setFiles(files.map((f) => ({ ...f, time: f.time || files[0].time })))}
              >
                Copy first time to blank fields
              </button>
            </div>
          )}
          <div className="captures">
            {files.map((item) => (
              <Capture
                key={item.key}
                item={item}
                remove={() => setFiles(files.filter((f) => f !== item))}
                update={(time) => setFiles(files.map((f) => (f === item ? { ...f, time } : f)))}
              />
            ))}
          </div>
        </div>
        <section className="panel paper stack">
          <h2>Session details</h2>
          <div className="inputs">
            {fields.map(([key, label, hint]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  required
                  maxLength={64}
                  placeholder={hint}
                  defaultValue={!study && key === "authorization_ref" ? "PRACTICE" : ""}
                />
              </label>
            ))}
          </div>
          <label>
            Camera source
            <select name="camera">
              <option value="handheld">Handheld reference</option>
              <option value="installed">Installed camera</option>
            </select>
          </label>
          <label className="tick">
            <input type="checkbox" checked={crop} onChange={(e) => setCrop(e.target.checked)} />
            Crop the region of interest (ROI)
          </label>
          {crop ? (
            <>
              <small>Upright pixel coordinates. Right and bottom are exclusive.</small>
              <div className="inputs">
                {["Left", "Top", "Right", "Bottom"].map((axis) => (
                  <label key={axis}>
                    {axis}
                    <input type="number" min="0" max="32000000" required name={axis.toLowerCase()} />
                  </label>
                ))}
              </div>
            </>
          ) : (
            <small>
              The entire upright photo will be reviewed. Keep the same framing and dimensions for each ROI
              version.
            </small>
          )}
          {study && (
            <label className="tick">
              <input required type="checkbox" name="authorized" />I verified these are authorized Atlag
              originals with agreed retention terms and no identifying content.
            </label>
          )}
          <button disabled={!files.length || busy} className="primary">
            <Upload size={18} />
            Import {files.length || ""} {files.length === 1 ? "photo" : "photos"}
          </button>
          {status && <p role="status">{status}</p>}
        </section>
      </fieldset>
    </form>
  );
}
