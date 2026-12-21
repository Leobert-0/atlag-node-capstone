"""Measure autonomous ESP32-S3 deep sleeps over USB (24 s, 45 min or 32 min)."""
import argparse
from datetime import datetime
from pathlib import Path
import re
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from bench_usb import command, connect, read_reply, supported

# Synthetic height, current condition, held alert and next interval in minutes.
ADAPTIVE = [
    (12, "UNDETERMINED", "-", 15),
    (25, "WARNING", "WARNING", 5),
    (26, "WARNING", "WARNING", 5),
    (27, "WARNING", "WARNING", 5),
    (40, "CRITICAL", "CRITICAL", 2),
    (12, "UNDETERMINED", "CRITICAL", 2),
]


def expect(line, pattern):
    match = re.fullmatch(pattern, line)
    if not match:
        raise RuntimeError(f"Unexpected bench reply, expected {pattern}")
    print(datetime.now().astimezone().isoformat(timespec="milliseconds"), line, flush=True)
    return match


def replay_adaptive(port, starts, *, micros):
    # Use the same PC-measured offsets in both modes. No rounding to ideal slots.
    offsets = [round(t - starts[0]) for t in starts]
    print(f"Measured elapsed seconds {offsets}", flush=True)
    pairs = {1: 0, 4: 1}
    for end, start in pairs.items():
        raw = starts[end] - starts[start]
        encoded = offsets[end] - offsets[start]
        print(f"Cycles {start+1} to {end+1}: USB {raw:.3f} s, replay {encoded} s", flush=True)
        if (abs(raw - 900) <= 6) != (abs(encoded - 900) <= 6):
            print("Rounding changes eligibility at the provisional 6 s boundary", flush=True)
    trials = [("RESET", 0, 1), ("RESET DRIFT", 6, 1)]
    if micros:
        trials.append(("RESET DRIFT", 6, 1_000_000))
    for reset, bound, scale in trials:
        timestamps = [round((t - starts[0]) * scale) for t in starts]
        sample = "SAMPLE_US" if scale > 1 else "SAMPLE"
        print(f"{sample} elapsed={timestamps} tolerance={bound} s", flush=True)
        expect(command(port, reset), "SYNTHETIC RESET")
        for i, (ts, step) in enumerate(zip(timestamps, ADAPTIVE, strict=True)):
            cm, state, alert, minutes = step
            delta = "-"
            j = pairs.get(i)
            if j is not None and abs(ts - timestamps[j] - 900 * scale) <= bound * scale:
                delta = str(cm - ADAPTIVE[j][0])
            expect(command(port, f"{sample} {ts} {cm} CLEAR 3.92 0 0.91"),
                   f"SYNTHETIC {state} {alert} {delta} {minutes} no send")


def measure(port, mode):
    states = ["UNDETERMINED", "NORMAL", "NORMAL", "NORMAL"]
    minutes = [15] * 4
    if mode == "adaptive":
        states = [step[1] for step in ADAPTIVE]
        minutes = [step[3] for step in ADAPTIVE]
    boot = command(port, "RESTART", timeout=8)
    if not supported(boot, 4 if mode == "adaptive" else 3):
        raise RuntimeError("Unsupported firmware or model for cadence test")
    version = re.escape(boot.split()[1])
    status = rf"BENCH {version} .* wake={{}} replay_at_boot={{}} probe=disabled model=(?:none|patch-v1) network=off"
    expect(boot, status.format("other", "fresh"))
    starts = []
    port.write(f"CADENCE {mode.upper()}\n".encode("ascii"))
    for cycle, (state, next_min) in enumerate(zip(states, minutes, strict=True), start=1):
        if cycle > 1:
            target = 8 if mode == "quick" else minutes[cycle - 2] * 60
            expect(read_reply(port, target + 60), status.format("timer", "restored"))
        marker = read_reply(port)
        starts.append(time.perf_counter())
        expect(marker, f"START cycle={cycle} mode={mode} inputs=synthetic")
        if cycle > 1:
            interval = starts[-1] - starts[-2]
            print(f"USB start interval {interval:.3f} s, error {interval - target:+.3f} s", flush=True)
            if abs(interval - target) > max(1, target * 0.05):
                raise RuntimeError("Interval outside bench sanity bounds")
        expect(read_reply(port, 15), r"CAMERA PASS sensor=OV2640 pid=0x26 pattern=1 jpeg_bytes=[1-9]\d* "
                                     r"decoded_qvga=1 deinit=0x0 elapsed_ms=\d+")
        period = 8 if mode == "quick" else next_min * 60
        end = expect(read_reply(port), rf"END cycle={cycle} state={state} next_min={next_min} "
                                       rf"active_us=([1-9]\d*) target_s={period if cycle < len(states) else 0}")
        if int(end[1]) >= period * 1_000_000:
            raise RuntimeError("Work exceeded the cycle budget")
    expect(read_reply(port), "CADENCE DONE")
    expect(command(port, "SAMPLE 0 12 CLEAR 3.92 0 0.91"), "SYNTHETIC UNDETERMINED - - 15 no send")
    if mode == "adaptive":
        replay_adaptive(port, starts, micros="version=0.4.0-bench " not in boot)
    expect(command(port, "RESET"), "SYNTHETIC RESET")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--full", dest="mode", action="store_const", const="full",
                       help="Run three real 15-minute intervals")
    modes.add_argument("--adaptive", dest="mode", action="store_const", const="adaptive",
                       help="Run 15/5/5/5/2 minutes and replay measured timestamps")
    args = parser.parse_args()
    with connect(args.port) as device:
        measure(device, args.mode or "quick")
