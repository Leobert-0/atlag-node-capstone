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


def start_trial(port, full, power_on):
    # Preserve an operator's power-on boot instead of silently replacing it
    # with the normal software restart. Never arm on a timer or brownout boot.
    boot = command(port, "STATUS" if power_on else "RESTART", timeout=8)
    require(supported(boot, 6) and "wake=other replay_at_boot=fresh" in boot,
            "Expected bench firmware 0.6 through 0.10 with fresh history")
    if power_on:
        require(" reset=power_on " in boot, "Expected power_on after operator USB reconnection")
    uptime = command(port, "CLOCK")
    require(re.fullmatch(r"CLOCK boot_us=\d+", uptime), "Missing starting clock")
    print(boot, uptime, flush=True)
    return command(port, "AUTO FULL" if full else "AUTO QUICK")


def measure(port, full, passive, power_on=False):
    period, settle = (900, 60) if full else (8, 5)
    arm = start_trial(port, full, power_on)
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
            print(f"cycle={cycle} pc_frame_us={stamp} usb_radius_us={radius} "
                  f"clock_samples={samples}", flush=True)
        result = read_reply(port)
        row = re.fullmatch(rf"AUTO END cycle={cycle} elapsed_us=(\d+) state=(\w+) "
                           r"alert=(\w+|-) delta_cm=(-?\d+|-) sleep_us=(\d+)", result)
        require(row, "Invalid cycle report")
        elapsed = int(row[1])
        require((elapsed == 0 if cycle == 1 else elapsed > board[-1]), "Invalid RTC time")
        require((int(row[5]) > 0) == (cycle < 3), "Unexpected next sleep")
        print(datetime.now().astimezone().isoformat(timespec="milliseconds"),
              result, f"wake_us={wake_us} start_us={start} frame_us={capture} end_us={end} "
              f"wake_to_frame_us={capture-wake_us}", flush=True)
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
        span = times[-1] - times[0]
        print(f"pc_span_us={span} rtc_span_us={board[-1]} error_us={span-2*period*SECOND} "
              f"usb_radius_us={radii[0]+radii[-1]}")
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
    parser.add_argument("--power-on", action="store_true",
                        help="Require a fresh power-on boot and skip the software restart")
    args = parser.parse_args()
    with connect(args.port) as device:
        measure(device, args.full, args.passive, args.power_on)
