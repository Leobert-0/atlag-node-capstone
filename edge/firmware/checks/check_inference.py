"""ESP-17 practice vectors, OV2640 color bars and synthetic decision replay."""
import argparse
import hashlib
import json
from pathlib import Path
import statistics

from check_journal import command, connect, fields, require, status, supported


def reference():
    directory = Path(__file__).resolve().parents[1] / "fixtures"
    manifest = json.loads((directory / "patch-v1.json").read_bytes())
    data = (directory / "patch-v1.tflite").read_bytes()
    require(manifest["scope"] == "synthetic-only" and manifest["version"] == "patch-v1" and
            hashlib.sha256(data).hexdigest() == manifest["model_sha256"] and
            len(data) == manifest["bytes"], "Practice model mismatch")
    require(set(manifest["cases"]) == {"RED", "GREEN", "BLUE", "GRAY", "RAMP"} and
            manifest["class_order"] == ["CLEAR", "PARTIAL", "SEVERE"] and
            manifest["output"] == dict(dtype="int8", shape=[1, 3], scale=1/256, zero_point=-128),
            "Unexpected practice model profile")
    return manifest


def validate(reply, source, model, previous_frame):
    row = fields(reply, "PRACTICE")
    require(row["source"] == source, "Wrong source")
    if source == "UNASSESSABLE":
        require(row == {"source": source, "class": "-", "quality": "REJECT", "invoke_us": "0"},
                "A rejected image must bypass the model")
        return row
    require(row["sha"] == model["model_sha256"] and int(row["bytes"]) == model["bytes"],
            "Wrong model")
    values = [int(value) for value in row["output"].split(",")]
    require(len(values) == 3 and all(-128 <= value <= 127 for value in values), "Invalid INT8 vector")
    if source == "BARS":
        require(int(row["frame_us"]) > previous_frame, "Missing or old camera timestamp")
    else:
        expected = model["cases"][source]
        require(row["frame_us"] == "0" and row["input"] == expected["input_crc"],
                "Wrong input or synthetic frame time")
        require(values == expected["output"], "INT8 result differs from workstation")
    units = max(values) + 128
    accepted = units / 256 >= model["cutoff"]
    label = model["class_order"][values.index(max(values))] if accepted else "-"
    require(int(row["score256"]) == units and row["class"] == label and
            row["quality"] == ("OK" if accepted else "LOW_CONF"), "Invalid class or score")
    require(0 < int(row["arena"]) <= 96 * 1024 and int(row["stack_free"]) > 0 and
            all(int(row[key]) > 0 for key in ("setup_us", "prepare_us", "invoke_us")),
            "Invalid memory or timing measurement")
    return row


def replay(port, row):
    # The PC bridges only the practice result into an isolated SAMPLE trace.
    label = row["class"]
    rejected = int(row["quality"] == "REJECT")
    score = "-" if rejected else str(int(row["score256"]) / 256)
    require(command(port, "RESET") == "SYNTHETIC RESET", "Cannot reset trace")
    low = {"CLEAR": "NORMAL", "PARTIAL": "MAINTENANCE_ALERT",
           "SEVERE": "MAINTENANCE_ALERT", "-": "UNDETERMINED"}[label]
    for sec, cm, state in [(0, 12, "UNDETERMINED"), (900, 12, low), (1800, 40, "CRITICAL")]:
        result = command(port, f"SAMPLE {sec} {cm} {label} 3.92 {rejected} {score}")
        require(result.startswith(f"SYNTHETIC {state} "), f"Unexpected condition at {sec}: {result}")


def check(name):
    model = reference()
    rows = []
    frame = 0
    with connect(name) as port:
        boot = command(port, "STATUS")
        require(supported(boot, 12) and boot.endswith("probe=disabled model=patch-v1 network=off"),
                "Use the offline 0.12 through 0.14 bench firmware")
        journal = status(port)
        for bad in ("INFER", "INFER FRAME", "INFER RED EXTRA", "INFER TARGET", "INFER UNKNOWN"):
            require(command(port, bad) == "REJECT", "Unexpected inference source accepted")
        for _ in range(5):
            for source in (*model["cases"], "UNASSESSABLE", "BARS"):
                reply = command(port, f"INFER {source}", timeout=10)
                print(reply, flush=True)
                row = validate(reply, source, model, frame)
                if source == "BARS":
                    frame = int(row["frame_us"])
                else:
                    replay(port, row)
                if source != "UNASSESSABLE":
                    rows.append(row)
        require(command(port, "RESET") == "SYNTHETIC RESET", "Cannot clear trace")
        require(status(port) == journal and command(port, "STATUS") == boot, "Board state changed")
    for key in ("setup_us", "invoke_us", "arena", "stack_free"):
        values = [int(row[key]) for row in rows]
        print(key, "min/median/max", min(values), statistics.median(values), max(values))
    print("PASS 25 exact vectors, 5 rejections, 5 camera patterns, 90 synthetic decisions")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    check(parser.parse_args().port)
