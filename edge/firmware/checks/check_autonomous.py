"""Observe three board-scheduled color-bar frames across RTC timer wakes."""
import argparse
from datetime import datetime
import re

from check_sync import SECOND, clock_samples, frame_time, now_us, require
from bench_usb import command, connect, read_reply, supported


def compare(interval_us, radius_us, target_s):
    """Only report a match when the complete USB timing range fits."""
    error = abs(interval_us - target_s * SECOND)
    limit = (6 if target_s == 900 else 1) * SECOND
    if error + radius_us <= limit:
        return "inside"
    if error - radius_us > limit:
        return "outside"
    return "uncertain"


def decisions(times, radii=(0, 0, 0)):
    # The first rise is +1 cm. A subsequent fall cannot clear a held Warning.
    rise, fall = [compare(b - a, ra + rb, 900) == "inside"
                  for a, b, ra, rb in zip(times, times[1:], radii, radii[1:])]
    held = "WARNING" if rise else "-"
    return [("UNDETERMINED", "-", "-"),
            ("WARNING", held, "1") if rise else ("UNDETERMINED", "-", "-"),
            ("NORMAL", held, "-1") if fall else ("UNDETERMINED", held, "-")]


def measure(port, full, passive):
    period, settle = (900, 60) if full else (8, 5)
    restart = command(port, "RESTART", timeout=8)
    require(supported(restart, 6) and "wake=other replay_at_boot=fresh" in restart,
            "Expected bench firmware 0.6 through 0.8 with fresh history")
    arm = command(port, "AUTO FULL" if full else "AUTO QUICK")
    require(arm == f"AUTO settle_s={settle} inputs=synthetic", "Trial did not start")
    print(datetime.now().astimezone().isoformat(timespec="milliseconds"), arm, flush=True)
    board, observed, stamps = [], [], []
    for cycle in range(1, 4):
        wake = read_reply(port, (settle if cycle == 1 else period) + 60)
        require(supported(wake, 6) and "wake=timer replay_at_boot=restored" in wake,
                "Missing timer wake or damaged RTC snapshot")
        marker = read_reply(port)
        received = now_us()
        match = re.fullmatch(rf"AUTO cycle={cycle} period_s={period} wake_us=(\d+)", marker)
        require(match, "Unexpected autonomous cycle")
        samples = [] if passive else clock_samples(port)
        reply = read_reply(port, timeout=15)
        frame = re.fullmatch(r"STAMP pattern=1 start_us=(\d+) frame_us=(\d+) end_us=(\d+)", reply)
        require(frame, "Missing OV2640 pattern timestamp")
        start, capture, end = map(int, frame.groups())
        wake_us = int(match[1])
        require(wake_us < start <= capture <= end, "Invalid order of camera timestamps")
        if not passive:
            samples.extend(clock_samples(port))
            stamp, radius = frame_time(samples, start, capture, end)
            stamps.append((stamp, radius))
        result = read_reply(port)
        row = re.fullmatch(rf"AUTO END cycle={cycle} elapsed_us=(\d+) state=(\w+) "
                           r"alert=(\w+|-) delta_cm=(-?\d+|-) sleep_us=(\d+)", result)
        require(row, "Invalid cycle report")
        elapsed = int(row[1])
        require((elapsed == 0 if cycle == 1 else elapsed > board[-1]), "Invalid RTC time")
        require((int(row[5]) > 0) == (cycle < 3), "Unexpected next sleep")
        print(datetime.now().astimezone().isoformat(timespec="milliseconds"),
              result, f"frame_us={capture} wake_to_frame_us={capture-wake_us}", flush=True)
        if cycle > 1:
            print(f"wake_marker_gap_us={received-last_received} rtc_gap_us={elapsed-board[-1]}", flush=True)
            if not passive:
                gap = stamp - stamps[-2][0]
                margin = radius + stamps[-2][1]
                print(f"frame_gap_us={gap} error_us={gap-period*SECOND} usb_radius_us={margin} "
                      f"reference={compare(gap, margin, period)}", flush=True)
        last_received = received
        board.append(elapsed)
        observed.append(row.group(2, 3, 4))
    require(read_reply(port) == "AUTO DONE", "Board did not finish")
    require(observed == decisions(board), "Rule result disagrees with the board's own timestamps")
    if not passive:
        times, radii = zip(*stamps)
        print(f"Decision agreement with USB midpoint estimates: {observed == decisions(times)}")
        bounded = decisions(times, radii)
        print(f"USB results requiring the full uncertainty range inside each window: {bounded}")
        print(f"Decision agreement with bounded USB reference: {observed == bounded}", flush=True)
    # No commands after arming in passive mode, including at the end.


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("--full", action="store_true", help="60 s settling sleep and two 900 s intervals")
    parser.add_argument("--passive", action="store_true", help="Listen only after arming, without clock queries")
    args = parser.parse_args()
    with connect(args.port) as device:
        measure(device, args.full, args.passive)
