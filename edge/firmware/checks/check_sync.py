"""Time three OV2640 test patterns on PC deadlines across two ESP32 timer wakes."""
import argparse
from datetime import datetime
from pathlib import Path
import re
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from bench_usb import command, connect, read_reply

SECOND = 1_000_000


def now_us():
    return time.perf_counter_ns() // 1000


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def clock_samples(port):
    # The ESP32 reads its timer between the PC write and read. Collect a
    # fresh mapping on each boot, never extrapolate across deep sleep.
    samples = []
    for _ in range(5):
        before = now_us()
        reply = command(port, "CLOCK")
        after = now_us()
        match = re.fullmatch(r"CLOCK boot_us=(\d+)", reply)
        require(match, "Missing ESP32 clock sample")
        samples.append((before, int(match[1]), after))
    return samples


def frame_time(samples, start, frame, end):
    # Intersect transport bounds assuming constant relative clock offset
    # over this short capture. These bounds exclude oscillator calibration.
    require(samples[4][1] < start <= frame <= end < samples[5][1], "Invalid frame time")
    lower = max(before - boot for before, boot, _ in samples)
    upper = min(after - boot for _, boot, after in samples)
    require(0 <= upper - lower <= 50_000, "Inconsistent or imprecise USB clock samples")
    return frame + (lower + upper) // 2, (upper - lower + 1) // 2


def wait_until(deadline):
    remaining = deadline - now_us()
    if remaining > 0:
        time.sleep(remaining / SECOND)


def capture(port, deadline):
    wait_until(deadline - 200_000)
    samples = clock_samples(port)
    wait_until(deadline)
    reply = command(port, "STAMP", timeout=15)
    match = re.fullmatch(r"STAMP pattern=1 start_us=(\d+) frame_us=(\d+) end_us=(\d+)", reply)
    require(match, "OV2640 timestamp or pattern decode failed")
    start, frame, end = map(int, match.groups())
    samples.extend(clock_samples(port))
    stamp, radius = frame_time(samples, start, frame, end)
    print(datetime.now().astimezone().isoformat(timespec="milliseconds"),
          f"capture_offset_us={frame-start} usb_radius_us={radius} "
          f"start_error_us={stamp-frame+start-deadline}", flush=True)
    return stamp, radius


def measure(port, full):
    period, sleep_s = (900, 880) if full else (8, 5)
    status = ("BENCH version=0.5.0-bench ", "BENCH version=0.6.0-bench ", "BENCH version=0.7.0-bench ")
    restart = command(port, "RESTART", timeout=8)
    require(restart.startswith(status) and "wake=other replay_at_boot=fresh" in restart,
            "Expected a fresh restart on bench firmware 0.5 through 0.7")
    require(command(port, "RESET DRIFT") == "SYNTHETIC RESET", "Drift mode unavailable")
    origin = now_us() + 300_000
    first = previous = None
    for i, level in enumerate([12, 13, 12]):
        deadline = origin + i * period * SECOND
        if i:
            line = command(port, "SLEEP SYNC" if full else "SLEEP")
            require(line == f"SLEEP timer_s={sleep_s} replay=synthetic", "Sleep was rejected")
            wake = read_reply(port, timeout=period + 45)
            require(wake.startswith(status) and "wake=timer replay_at_boot=restored" in wake,
                    "Expected timer wake with restored history")
            print(f"cycle={i+1} wake_lead_us={deadline-now_us()}", flush=True)
        stamp, radius = capture(port, deadline)
        if previous is None:
            first = stamp
        else:
            gap = stamp - previous
            margin = radius + previous_radius
            error = gap - period * SECOND
            print(f"frame_interval_us={gap} error_us={error} usb_radius_us={margin}", flush=True)
            require(abs(error) + margin <= (6 * SECOND if full else SECOND),
                    "Frame interval outside or uncertain at the bench boundary")
        elapsed = stamp - first
        result = command(port, f"SAMPLE_US {elapsed} {level} CLEAR 3.92 0 0.91")
        expected = "UNDETERMINED - - 15"
        if full and i:
            expected = "WARNING WARNING 1 5" if i == 1 else "NORMAL WARNING -1 15"
        require(result == f"SYNTHETIC {expected} no send", "Unexpected measured-time rule result")
        print(f"elapsed_us={elapsed} {result}", flush=True)
        previous, previous_radius = stamp, radius
    require(command(port, "RESET") == "SYNTHETIC RESET", "Could not reset test history")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("--full", action="store_true", help="Use two real 900 s intervals")
    args = parser.parse_args()
    with connect(args.port) as device:
        measure(device, args.full)
