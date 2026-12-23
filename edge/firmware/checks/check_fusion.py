"""ESP-19 offline fusion with practice inputs, five simulated echoes and no journal writes."""
import argparse
from dataclasses import dataclass
import json
import math
from pathlib import Path
import re
import time

from check_inference import reference
from check_journal import command, connect, fields, read_reply, require, status, supported
from calibrate import water_reading


GEOMETRY = json.loads((Path(__file__).resolve().parents[1] / "fixtures" /
                       "calibration-demo.json").read_bytes())["geometry"]
U, N, M, W, C = "UNDETERMINED", "NORMAL", "MAINTENANCE_ALERT", "WARNING", "CRITICAL"


@dataclass(frozen=True)
class Step:
    sec: int | None
    source: str
    cm: float | None
    delta: float | None
    state: str
    alert: str
    minutes: int

    def echoes(self):
        if self.cm is None:
            return [68, 68, None, 24.99, 450.01]
        distance = GEOMETRY["mount_cm"] - self.cm
        return [distance, distance - .2, distance + .2, None, 20]

    def request(self):
        seconds = self.sec if self.sec is not None else "-"
        slots = " ".join("-" if value is None else f"{value:g}" for value in self.echoes())
        return f"FUSE {seconds} {self.source} {slots}"


# The validation-plan expectations are independent of the firmware Monitor.
QUICK = [
    Step(0, "RED", 12, None, U, "-", 15),
    Step(900, "RED", 12, 0, N, "-", 15),
    Step(1800, "GREEN", 12, 0, M, M, 5),
    Step(2100, "BARS", 25, None, W, W, 5),
    Step(2400, "BARS", 40, None, C, C, 2),
    Step(2520, "DARK", 12, None, U, C, 2),
]


def traces():
    yield "adaptive", QUICK
    for source, state in (("RED", N), ("GREEN", M), ("BLUE", M), ("GRAY", U), ("RAMP", U)):
        yield "below boundary " + source, [
            Step(0, "RED", 24.05, None, U, "-", 15),
            Step(900, source, 24.95, .9, state, M if state == M else "-", 5 if state == M else 15)]
    yield "rise without an image", [
        Step(0, "RED", 10, None, U, "-", 15),
        Step(900, "FAULT", 11, 1, W, W, 5),
        Step(1200, "DARK", 40, None, C, C, 2),
        Step(1320, "FAULT", None, None, U, C, 2)]
    yield "one window below critical", [
        Step(0, "BLUE", 37.95, None, W, W, 5),
        Step(900, "BLUE", 39.95, 2, W, W, 5),
        Step(1200, "FAULT", 40, None, C, C, 2)]
    yield "warning threshold without an image", [
        Step(0, "FAULT", 25, None, W, W, 5),
        Step(900, "FAULT", 25, 0, W, W, 5)]
    yield "dark maintenance", [
        Step(0, "GREEN", 12, None, U, "-", 15),
        Step(900, "GREEN", 12, 0, M, M, 5),
        Step(1200, "GRAY", 12, None, U, M, 5),
        Step(1800, "DARK", 12, 0, U, M, 15),
        Step(2100, "DARK", 25, 13, W, W, 5)]
    yield "two adjacent windows", [
        Step(0, "BLUE", 25, None, W, W, 5),
        Step(300, "BLUE", 26, None, W, W, 5),
        Step(600, "BLUE", 27, None, W, W, 5),
        Step(900, "BLUE", 27, 2, W, W, 5),
        Step(1200, "BLUE", 28, 2, W, W, 5),
        Step(1500, "BLUE", 29, 2, W, W, 5),
        Step(1800, "BLUE", 29, 2, C, C, 2)]
    for middle, cm, last in [("BLUE", None, "BLUE"), ("GRAY", 27, "BLUE"),
                             ("BLUE", 27, "GRAY"), ("FAULT", 27, "BLUE"),
                             ("BLUE", 26, "BLUE"), ("GREEN", 27, "BLUE")]:
        yield "broken windows", [
            Step(0, "BLUE", 25, None, W, W, 5),
            Step(900, middle, cm, None if cm is None else cm - 25, U if cm is None else W, W, 5),
            Step(1800, last, 29, None if cm is None else 29 - cm, W, W, 5)]
    yield "hold and release", [
        Step(0, "FAULT", 40, None, C, C, 2),
        Step(900, "RED", 12, -28, N, C, 15),
        Step(1799, "RED", 12, None, U, C, 2),
        Step(1800, "DARK", 12, 0, U, C, 2),
        Step(2699, "RED", 12, 0, N, C, 15),
        Step(2700, "RED", 12, 0, N, "-", 15)]
    # A strict two-minute grid cannot supply an exact 15-minute pair. Compare
    # with one additional water-only reference without changing the scheduler.
    critical = Step(0, "FAULT", 40, None, C, C, 2)
    low = [Step(t, "RED", 12, None, U, C, 2) for t in range(120, 3601, 120)]
    yield "two-minute grid after Critical", [critical, *low]
    yield "extra water reference at minute 15", [
        critical, *low[:7], Step(900, "FAULT", 12, -28, U, C, 2), *low[7:14],
        Step(1800, "RED", 12, 0, N, C, 15),
        Step(2700, "RED", 12, 0, N, C, 15),
        Step(3600, "RED", 12, 0, N, "-", 15)]
    yield "clock and probe loss", [
        Step(0, "RED", 12, None, U, "-", 15),
        Step(None, "RED", 12, None, U, "-", 15),
        Step(900, "RED", None, None, U, "-", 15),
        Step(1800, "RED", 12, None, U, "-", 15),
        Step(2700, "RED", 12, 0, N, "-", 15),
        Step(None, "FAULT", 40, None, C, C, 2)]


def validate(line, step, model, cycle=0, previous_frame=0):
    row = fields(line, "FUSION")
    require(row["inputs"] == "synthetic" and int(row["cycle"]) == cycle and
            row["t_s"] == ("-" if step.sec is None else str(step.sec)) and
            row["source"] == step.source, "Wrong sample identity")
    frame = int(row["frame_us"])
    if step.source in ("DARK", "FAULT"):
        expected = "DARK" if step.source == "DARK" else "CAMERA_FAULT"
        require(row["quality"] == expected and frame == 0 and row["invoke_us"] == "0" and
                all(row[key] == "-" for key in ("class", "input", "output", "score256")),
                "Rejected image contributed to inference")
    else:
        values = list(map(int, row["output"].split(",")))
        require(len(values) == 3 and all(-128 <= v <= 127 for v in values)
                and int(row["invoke_us"]) > 0, "Missing INT8 inference")
        if step.source == "BARS":
            require(frame > previous_frame and re.fullmatch("[0-9a-f]{8}", row["input"]),
                    "Missing fresh camera frame")
        else:
            case = model["cases"][step.source]
            require(not frame and case["input_crc"] == row["input"] and values == case["output"],
                    "Workstation vector mismatch")
        units = max(values) + 128
        usable = units / 256 >= model["cutoff"]
        label = model["class_order"][values.index(max(values))] if usable else "-"
        require(int(row["score256"]) == units and row["class"] == label and
                row["quality"] == ("OK" if usable else "LOW_CONF"), "Invalid class or confidence")
    level = water_reading(step.echoes(), GEOMETRY)
    require(row["probe"] == ("INVALID" if level["q"] else "OK"), "Wrong probe validity")
    for key, expected in (("level_cm", level["level_cm"]), ("level_pct", level["level_pct"]),
                          ("delta_cm15", step.delta)):
        require(row[key] == "-" if expected is None else
                math.isclose(float(row[key]), expected, abs_tol=1e-6), f"Wrong {key}")
    require((row["state"], row["alert"], int(row["next_min"])) ==
            (step.state, step.alert, step.minutes), f"Wrong decision for {step}")
    return max(previous_frame, frame)


def quick(port, model):
    port.write(b"FUSE QUICK\n")
    start = None
    for cycle, step in enumerate(QUICK, 1):
        if cycle > 1:
            boot = read_reply(port, 22)
            require(supported(boot, 14) and "reset=deep_sleep" in boot and
                    "wake=timer replay_at_boot=restored probe=disabled model=patch-v1 network=off"
                    in boot, "Expected timer wake with restored history")
        require(read_reply(port) == f"FUSION_START cycle={cycle}", "Missing cycle start")
        now = time.monotonic()
        if start is not None:
            gap = now - start
            target = QUICK[cycle - 2].minutes
            print(f"USB interval {gap:.3f} s, accelerated target {target} s", flush=True)
            require(abs(gap - target) < .75, "Unexpected accelerated interval")
        start = now
        line = read_reply(port, 10)
        print(line, flush=True)
        validate(line, step, model, cycle)
        stack = fields(read_reply(port), "STACK")
        print("stack_free_min_bytes", stack["free_min_bytes"], flush=True)
        require(int(stack["free_min_bytes"]) > 0, "No stack margin")
    require(read_reply(port) == "FUSION DONE", "Missing trial completion")


def check(name):
    model = reference()
    with connect(name) as port:
        boot = command(port, "STATUS")
        require(supported(boot, 14) and boot.endswith("probe=disabled model=patch-v1 network=off"),
                "Use the offline fusion firmware")
        journal = status(port)
        require(not journal["records"] and not journal["photo"] and command(port, "PEEK") == "QUEUE 0",
                "Finish pending USB replay first")
        require(command(port, "FUSE RESET") == "FUSION RESET", "Reset failed")
        require(command(port, "RESET") == "SYNTHETIC RESET", "Cannot reset SAMPLE")
        require(command(port, "SAMPLE 0 40 - 3.92 1").startswith("SYNTHETIC CRITICAL CRITICAL "),
                "Missing independent SAMPLE alert")
        first = QUICK[0].request()
        validate(command(port, first), QUICK[0], model)
        bad = [first, "FUSE RESET extra", "FUSE 900 RED 68 68 68 -", "FUSE 900 RED 68 68 68 - - 0"]
        bad += [f"FUSE 900 {source} 40 40 40 - -" for source in ("FRAME", "TARGET", "CLEAR", "BARS_HELD")]
        bad += [f"FUSE {sec} RED 40 40 40 - -" for sec in ("-2", "nan", "900.0", "18446744073710")]
        bad += [f"FUSE 900 RED 40 40 40 {value} -" for value in ("nan", "inf", "5x")]
        for request in bad:
            require(command(port, request) == "REJECT", f"Unexpected acceptance of {request}")
        validate(command(port, QUICK[1].request()), QUICK[1], model)
        require(command(port, "SAMPLE 900 12 CLEAR 3.92 0") ==
                "SYNTHETIC NORMAL CRITICAL -28 15 no send", "FUSE changed SAMPLE history")
        require(command(port, "FUSE 899 RED 40 40 40 - -") == "REJECT", "Backward time accepted")
        total, frame = 0, 0
        for title, steps in traces():
            print("Trace", title)
            require(command(port, "FUSE RESET") == "FUSION RESET", "Reset failed")
            for step in steps:
                line = command(port, step.request(), timeout=10)
                print(line, flush=True)
                frame = validate(line, step, model, previous_frame=frame)
                total += 1
        require(command(port, "STATUS") == boot, "Unexpected restart")
        quick(port, model)
        validate(command(port, first), QUICK[0], model)
        require(command(port, "FUSE RESET") == "FUSION RESET", "Reset failed")
        require(status(port) == journal and command(port, "PEEK") == "QUEUE 0", "Queue changed")
    print(f"PASS {total} trace steps, {len(bad)+1} rejections, {len(QUICK)} autonomous cycles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    check(parser.parse_args().port)
