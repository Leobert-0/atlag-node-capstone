"""Compare synchronized panel, load and optional signed pack measurements."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

from calibrate import label, number, power_report


def replay(trial):
    if trial["source"] not in ("synthetic", "bench", "field"):
        raise ValueError("source must be synthetic, bench or field")
    result = {k: label(trial[k], k) for k in ("source", "node_id", "dep")}
    result["configuration"] = {k: label(trial[k], k) for k in ("panel", "charger", "battery")}
    # Use the calibration integrator's load units, phase bounds and continuity checks.
    result["load"] = power_report(trial)
    panel_j = defaultdict(float)
    durations = {"normal": 0, "degraded": 0, "interrupted": 0}
    into_pack = out_of_pack = 0.0
    unknown_ms = 0
    for row in trial["intervals"]:
        ms = row["end_ms"] - row["start_ms"]
        mode = row["monitoring"]
        if mode not in durations:
            raise ValueError("monitoring must be normal, degraded or interrupted")
        durations[mode] += ms
        panel = number(row["mean_panel_mw"], "mean_panel_mw")
        if panel < 0:
            raise ValueError("Expected nonnegative panel input")
        panel_j[label(row["sun"], "sun")] += panel * ms / 1_000_000
        if row["mean_pack_mw"] is None:
            unknown_ms += ms
        else:
            energy = number(row["mean_pack_mw"], "mean_pack_mw") * ms / 1_000_000
            into_pack += max(energy, 0)
            out_of_pack += max(-energy, 0)
    total = sum(panel_j.values())
    result["panel"] = {"by_sun_j": dict(panel_j), "logged_j": total, "logged_wh": total / 3600}
    result["monitoring_s"] = {mode: ms / 1000 for mode, ms in durations.items()}
    result["pack_unknown_s"] = unknown_ms / 1000
    result["pack"] = None if unknown_ms else {
        "in_j": into_pack, "out_j": out_of_pack, "net_wh": (into_pack - out_of_pack) / 3600}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trial", type=Path)
    args = parser.parse_args()
    try:
        trial = json.loads(args.trial.read_text(encoding="utf-8-sig"))
        print(json.dumps(replay(trial), indent=2, allow_nan=False))
    except (OSError, KeyError, TypeError, ValueError, OverflowError) as exc:
        parser.exit(2, f"Solar trial input error: {exc}\n")


if __name__ == "__main__":
    main()
