"""Replay a single deployment's ultrasonic calibration and optional power log."""
import argparse
import json
import math
import statistics
from collections import defaultdict
from datetime import datetime
from pathlib import Path


def number(value, field):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    return value


def label(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} must be nonempty text")
    return value


def water_reading(echoes, geometry):
    if not isinstance(echoes, list) or len(echoes) != 5:
        raise ValueError("Each observation needs five echo slots; use null for timeouts")
    distances = [number(d, "echo_cm") for d in echoes if d is not None]
    valid = [d for d in distances if geometry["min_echo_cm"] <= d <= geometry["max_echo_cm"]]
    result = {"valid_echoes": len(valid), "distance_cm": None,
              "level_cm": None, "level_pct": None, "q": ["PROBE_INVALID"]}
    if len(valid) >= 3:
        median = statistics.median(valid)
        level = geometry["mount_cm"] - median
        result.update(distance_cm=median, level_cm=level,
                      level_pct=100 * level / geometry["reference_cm"], q=[])
    return result


def power_report(log):
    """Integrate interval-mean load power. Bound intervals explicitly at phase changes."""
    phases = defaultdict(float)
    last_end = None
    elapsed = 0
    intervals = log["intervals"]
    if not isinstance(intervals, list) or not intervals:
        raise ValueError("Power log needs at least one measured interval")
    for row in intervals:
        start = number(row["start_ms"], "start_ms")
        end = number(row["end_ms"], "end_ms")
        if "mean_load_mw" in row:
            if "load_v" in row or "load_ma" in row:
                raise ValueError("Use either interval mean power or a sampled voltage/current pair")
            power = number(row["mean_load_mw"], "mean_load_mw")
        else:
            volts = number(row["load_v"], "load_v")
            current = number(row["load_ma"], "load_ma")
            if volts < 0 or current < 0:
                raise ValueError("Load voltage and load current must be nonnegative")
            power = volts * current
        phase = label(row["phase"], "phase")
        if power < 0 or start < 0 or end <= start:
            raise ValueError("Expected nonnegative load and a positive elapsed interval")
        if last_end is not None and start != last_end:
            raise ValueError("Power intervals have a gap, overlap or clock reset; split the trace")
        phases[phase] += power * (end - start) / 1_000_000
        elapsed += end - start
        last_end = end
    joules = sum(phases.values())
    return {"measurement_point": label(log["measurement_point"], "measurement_point"),
            "elapsed_s": elapsed / 1000, "phase_j": dict(phases),
            "logged_j": joules, "logged_wh": joules / 3600}


def replay(session):
    source = session["source"]
    if source not in ("synthetic", "bench", "field"):
        raise ValueError("source must be synthetic, bench or field")
    result = {"source": source}
    for key in ("node_id", "dep", "calibration_id", "datum", "roi_reference"):
        result[key] = label(session[key], key)
    geometry = {k: number(session["geometry"][k], k) for k in
                ("mount_cm", "reference_cm", "min_echo_cm", "max_echo_cm")}
    if geometry["reference_cm"] <= 0 or not 0 < geometry["min_echo_cm"] < geometry["max_echo_cm"]:
        raise ValueError("Expected a positive reference height and increasing positive echo limits")
    result["geometry"] = geometry
    observations = []
    errors = []
    repeats = defaultdict(list)
    seen = set()
    for sample in session["observations"]:
        record_id = label(sample["id"], "id")
        if record_id in seen:
            raise ValueError(f"Duplicate observation ID {record_id}")
        seen.add(record_id)
        ts = label(sample["ts"], "ts")
        if datetime.fromisoformat(ts).utcoffset() is None:
            raise ValueError("Measurement time needs an explicit UTC offset")
        reference = number(sample["staff_cm"], "staff_cm")
        condition = label(sample["surface"], "surface")
        reading = water_reading(sample["echo_cm"], geometry)
        error = None
        if reading["level_cm"] is not None:
            error = reading["level_cm"] - reference
            errors.append(error)
            repeats[(condition, reference)].append(reading["level_cm"])
        observations.append({"id": record_id, "ts": ts, "surface": condition,
                             "staff_cm": reference, **reading, "error_cm": error})
    total = len(observations)
    if not total:
        raise ValueError("A calibration run needs at least one reference observation")
    result["observations"] = observations
    result["summary"] = {
        "total": total, "valid": len(errors), "invalid_pct": 100 * (total - len(errors)) / total,
        "mae_cm": statistics.mean(map(abs, errors)) if errors else None,
        "rmse_cm": math.sqrt(statistics.mean(e * e for e in errors)) if errors else None,
        "bias_cm": statistics.mean(errors) if errors else None,
        "repeatability": [
            {"surface": surface, "staff_cm": reference, "valid": len(values),
             "sample_sd_cm": statistics.stdev(values)}
            for (surface, reference), values in repeats.items() if len(values) >= 2
        ],
    }
    if "power_log" in session:
        result["power"] = power_report(session["power_log"])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("session", type=Path)
    args = parser.parse_args()
    try:
        session = json.loads(args.session.read_text(encoding="utf-8-sig"))
        print(json.dumps(replay(session), indent=2, allow_nan=False))
    except (OSError, KeyError, TypeError, ValueError, OverflowError) as exc:
        parser.exit(2, f"Calibration input error: {exc}\n")


if __name__ == "__main__":
    main()

