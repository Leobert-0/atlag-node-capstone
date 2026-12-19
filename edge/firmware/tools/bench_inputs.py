"""Generate only synthetic inputs. The ESP32 must compute all levels and decisions."""
from datetime import datetime
import json
from pathlib import Path
import sys


def generate():
    firmware = Path(__file__).resolve().parents[1]
    session = json.loads((firmware / "fixtures/calibration-demo.json").read_text())
    rows = json.loads((firmware.parents[1] / "contracts/fixtures/observations.json").read_text())
    if session["source"] != "synthetic" or len(rows) != 6:
        raise ValueError("Expected the six-row synthetic calibration trace")
    geo = session["geometry"]
    geometry = ", ".join(str(geo[key]) for key in ("mount_cm", "reference_cm", "min_echo_cm", "max_echo_cm"))
    yield "constexpr Geometry geometry{" + geometry + "};"
    yield "constexpr Input trace[] = {"
    for raw, record in zip(session["observations"], rows, strict=True):
        if (raw["id"], raw["ts"], "SIM-01", "DEMO-A") != tuple(record[k] for k in ("id", "ts", "node_id", "dep")):
            raise ValueError("Unexpected deployment or unmatched calibration row")
        echoes = ", ".join("std::nullopt" if d is None else str(d) for d in raw["echo_cm"])
        epoch = int(datetime.fromisoformat(raw["ts"]).timestamp())
        label = (record["blockage"] or "unavailable").lower()
        score = "std::nullopt" if record["conf"] is None else str(record["conf"])
        fault = "true" if "CAM_FAULT" in record["q"] else "false"
        fields = [json.dumps(record[k]) for k in ("id", "ts", "lat", "lon", "batt_v", "e_cycle_j")]
        fields.extend([str(epoch), "{" + echoes + "}", "Blockage::" + label, score, fault])
        yield "    {" + ", ".join(fields) + "},"
    yield "};"


if __name__ == "__main__":
    Path(sys.argv[1]).write_text("\n".join(generate()) + "\n", encoding="ascii")
