"""ESP-04. Run attached controls or operator-assisted camera recovery in separate phases."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from check_journal import (command, connect, drain, expect_row, faults, fields, photo,
                           require, restart, status, supported, unchanged)
from check_power_photo import prepare

# Synthetic seconds, level cm, condition, held alert, delta cm and next minutes.
MISSING = [
    (0, 12, "UNDETERMINED", "-", "-", 15),
    (900, 12, "UNDETERMINED", "-", 0, 15),
    (1800, 40, "CRITICAL", "CRITICAL", 28, 2),
    (2700, 12, "UNDETERMINED", "CRITICAL", -28, 2),
]
RESTORED = [
    (0, 12, "UNDETERMINED", "-", "-", 15),
    (900, 12, "NORMAL", "-", 0, 15),
]
SAME_BOOT = [
    (3600, 12, "NORMAL", "CRITICAL", 0, 15),
    (4500, 12, "NORMAL", "CRITICAL", 0, 15),
    (5400, 12, "NORMAL", "-", 0, 15),
]


def check_saved(port, saved, rows):
    original = saved["journal"]
    expected = dict(original, records=len(rows), sequence=original["sequence"] + len(rows) - 1)
    require(status(port) == expected, "Unexpected journal, settings or photo identity")
    unchanged(port, rows)
    data = photo(port, saved["row"])
    require(len(data) == saved["size"] and sha256(data).hexdigest() == saved["digest"],
            "Original pattern changed")
    return data


def collect(port, saved, rows, trace, camera):
    source = "INIT_FAIL" if camera == "INIT_INJECTED" else "PATTERN"
    for step in trace:
        sec, cm = step[:2]
        line = command(port, f"LOG {sec} {cm} {source}", timeout=15)
        require(line.startswith("SIM "), "Missing observation or unexpected reboot")
        row = expect_row(line, saved["journal"]["version"], 50, *step, camera)
        values = fields(row, "SIM")
        require(int(values["id"]) == saved["journal"]["sequence"] + len(rows), "Unexpected ID")
        if camera != "PATTERN":
            require(values["frame_us"] == "0", "Failed camera reported a timestamp")
        rows.append(row)
    return check_saved(port, saved, rows)


def finish(port, saved, rows, trace):
    # No driver reset, preview or separate camera command before the first recovery sample.
    original = collect(port, saved, rows, trace, "PATTERN")
    frames = [int(fields(row, "SIM")["frame_us"]) for row in rows[-len(trace):]]
    require(frames == sorted(set(frames)), "Expected fresh captures on the restored boot")
    drain(port, rows)
    require(photo(port, saved["row"]) == original, "Telemetry receipt changed the original pattern")
    ack = f"CONFIRM evidence {saved['journal']['photo']} {saved['digest']}"
    require(command(port, ack).startswith("JOURNAL "), "Image receipt rejected")
    end = status(port)
    require(not end["records"] and not end["photo"], "Pending test data remains")
    print("Recovery passed.", command(port, "JOURNAL"))


def trial(port, phase, path):
    boot = command(port, "STATUS")
    require(supported(boot, 9), "Use firmware 0.9 through 0.11 bench")
    fault_path = path.with_suffix(".faults.json")
    if phase == "prepare":
        require(not path.exists() and not fault_path.exists(), "Choose a new comparison file")
        initial = status(port)
        require(not initial["records"] and not initial["photo"] and initial["warning_pct"] == 50,
                "Requires an empty test journal and the 50% Warning setting")
        faults(port, initial["version"])
        prepare(port, path)
        return

    saved = json.loads(path.read_text(encoding="ascii"))
    rows = [saved["row"]]
    if phase == "injected":
        require(not fault_path.exists(), "Physical trial already started")
        check_saved(port, saved, rows)
        restart(port)
        print("Injected control only. Camera stays attached.")
        collect(port, saved, rows, MISSING, "INIT_INJECTED")
        finish(port, saved, rows, SAME_BOOT)
        return

    require(phase in ("detached", "restored"), "Unknown camera phase")
    require(" reset=power_on " in boot and "wake=other replay_at_boot=fresh" in boot,
            "Confirm power was removed before changing the camera")
    print(boot)
    if phase == "detached":
        require(not fault_path.exists(), "Fault trace already recorded")
        check_saved(port, saved, rows)
        diagnostic = command(port, "CAMERA", timeout=15)
        print(diagnostic)
        require(diagnostic.startswith("CAMERA FAIL init="), "Expected physical camera init failure")
        collect(port, saved, rows, MISSING, "INIT_FAILED")
        with fault_path.open("x", encoding="ascii") as file:
            json.dump(rows[1:], file)
        print("Detached checks passed. Original pattern and metadata match.")
        return

    rows.extend(json.loads(fault_path.read_text(encoding="ascii")))
    require(len(rows) == 1 + len(MISSING), "Incomplete fault trace")
    check_saved(port, saved, rows)
    finish(port, saved, rows, RESTORED)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("phase", choices=("prepare", "injected", "detached", "restored"))
    parser.add_argument("comparison", type=Path, help="Reuse the same local JSON path for all phases")
    args = parser.parse_args()
    with connect(args.port) as device:
        trial(device, args.phase, args.comparison)
    print("Serial port closed.")
