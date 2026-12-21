"""Exercise only the USB bench journal. Acknowledge this run's test data in memory."""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import time

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from bench_usb import command, connect, read_reply, supported


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def fields(line, prefix):
    label, body = line.split(" ", 1)
    require(label == prefix, f"Expected {prefix}, got {label}")
    return dict(token.split("=") for token in body.split())


def status(port):
    return {key: int(value) for key, value in fields(command(port, "JOURNAL"), "JOURNAL").items()}


def restart(port):
    boot = command(port, "RESTART", timeout=8)
    require(supported(boot, 8) and "reset=software" in boot and "replay_at_boot=fresh" in boot,
            "Expected software restart with fresh history")


def expect_row(line, version, warning, sec, cm, state, alert, delta, minutes, camera, event="-", target=0):
    row = fields(line, "SIM")
    valid = camera in ("SIM", "PATTERN")
    expected = dict(sec=sec, cm=cm, version=version, warning_pct=warning, state=state,
                    alert=alert, delta=delta, next_min=minutes, camera=camera, photo=event,
                    fault="-" if valid else "CAM_FAULT", target_s=target)
    expected["class"] = "CLEAR" if valid else "-"
    for key, value in expected.items():
        require(row[key] == str(value), f"Expected {key}={value}, got {row[key]}")
    require((int(row["frame_us"]) > 0) == (camera == "PATTERN"), "Wrong frame validity")
    print(line, flush=True)
    return line


def unchanged(port, rows):
    require(status(port)["records"] == len(rows), "Unexpected queue length")
    for index, row in enumerate(rows):
        require(command(port, f"ROW {index}") == row, "Queued record changed")


def receipt(line):
    return f"CONFIRM telemetry {fields(line, 'SIM')['id']} {sha256(line.encode('ascii')).hexdigest()}"


def drain(port, rows):
    unchanged(port, rows)
    require(command(port, receipt(rows[1])) == "REJECT", "Out-of-order receipt accepted")
    for row in rows:
        require(command(port, "ROW 0") == row, "Wrong journal head")
        require(command(port, receipt(row)).startswith("JOURNAL "), "Telemetry receipt rejected")
    require(status(port)["records"] == 0, "Pending telemetry")


def settings(port):
    initial = status(port)
    require(not initial["records"] and not initial["photo"], "Inspect existing journal before running")
    restart(port)
    v = initial["version"]
    if initial["warning_pct"] != 50:
        v += 1
        command(port, f"APPLY {v} 50")
    rows = []
    for sec, delta in [(0, "-"), (900, 0)]:
        rows.append(expect_row(command(port, f"LOG {sec} 30 CLEAR"), v, 50, sec, 30,
                               "WARNING", "WARNING", delta, 5, "SIM"))
    v += 1
    saved = command(port, f"APPLY {v} 65")
    require(saved.startswith(f"JOURNAL version={v} warning_pct=65 "), "Edit rejected")
    for sec, alert in [(1800, "WARNING"), (2700, "WARNING"), (3600, "-")]:
        rows.append(expect_row(command(port, f"LOG {sec} 30 CLEAR"), v, 65, sec, 30,
                               "NORMAL", alert, 0, 15, "SIM"))
        # A repeated settings fetch must not restart the candidate recovery.
        require(command(port, f"APPLY {v} 65") == command(port, "JOURNAL"), "Retry failed")
    restart(port)
    saved = command(port, "JOURNAL")
    require(saved.startswith(f"JOURNAL version={v} warning_pct=65 "), "Settings lost on restart")
    for edit in (f"{v-1} 50", f"{v} 50", f"{v+1} 0", f"{v+1} 80", f"{v+1} 65.5",
                 "01 60", "-1 60", "2147483648 60", "99999999999999999 60", "2 nan"):
        require(command(port, "APPLY " + edit) == "REJECT", "Unexpected edit accepted")
        require(command(port, "JOURNAL") == saved, "Rejected edit mutated settings")
    unchanged(port, rows)
    for sec, state, delta in [(0, "UNDETERMINED", "-"), (900, "NORMAL", 0), (1800, "NORMAL", 0)]:
        rows.append(expect_row(command(port, f"LOG {sec} 30 CLEAR"), v, 65, sec, 30,
                               state, "-", delta, 15, "SIM"))
    require(command(port, "LOG 2700 30 CLEAR") == "REJECT", "Queue overflow accepted")
    drain(port, rows)
    require(command(port, f"APPLY {v+1} 50").startswith(f"JOURNAL version={v+1} warning_pct=50 "),
            "Could not restore provisional 50% setting")
    return v + 1


def faults(port, version):
    restart(port)
    rows = []
    for sec, cm, source, state, alert, delta, minutes in [
        (0, 12, "PATTERN", "UNDETERMINED", "-", "-", 15),
        (900, 12, "INIT_FAIL", "UNDETERMINED", "-", 0, 15),
        (1800, 40, "INIT_FAIL", "CRITICAL", "CRITICAL", 28, 2),
        (2700, 12, "PATTERN", "NORMAL", "CRITICAL", -28, 15),
    ]:
        rows.append(expect_row(command(port, f"LOG {sec} {cm} {source}"), version, 50, sec, cm,
                               state, alert, delta, minutes, "PATTERN" if source == "PATTERN"
                               else "INIT_INJECTED"))
    require(command(port, "PHOTO") == "REJECT", "Unusable frame produced evidence")
    drain(port, rows)


def photo(port, parent):
    marker, size, metadata = command(port, "PHOTO").split(" ", 2)
    require(marker == "PHOTO" and metadata == parent and 0 < int(size) <= 8192, "Wrong photo metadata")
    data = bytearray()
    while len(data) < int(size):
        chunk = port.read(int(size) - len(data))
        require(chunk, "Incomplete JPEG")
        data.extend(chunk)
    with Image.open(BytesIO(data)) as image:
        require(image.format == "JPEG" and image.size == (320, 240), "Unexpected test pattern")
        image.load()
    return bytes(data)


def run(port, version):
    restart(port)
    rows = []
    starts = []
    port.write(b"RUN QUICK\n")
    # No further writes through RUN DONE. The board schedules all four cycles.
    for sec, cm, state, alert, delta, minutes, event, target in [
        (0, 12, "UNDETERMINED", "-", "-", 15, "-", 8),
        (900, 30, "WARNING", "WARNING", 18, 5, "NEW_ALERT", 8),
        (1200, 40, "CRITICAL", "CRITICAL", "-", 2, "FULL", 8),
        (1320, 12, "UNDETERMINED", "CRITICAL", "-", 2, "-", 0),
    ]:
        if rows:
            wake = read_reply(port, 15)
            require("wake=timer replay_at_boot=restored" in wake, "Expected RTC timer restore")
        line = read_reply(port)
        starts.append(time.perf_counter())
        rows.append(expect_row(line, version, 50, sec, cm, state, alert, delta, minutes,
                               "PATTERN", event, target))
        stack = fields(read_reply(port), "STACK")
        print("Minimum free stack bytes", stack["free_min_bytes"], flush=True)
    require(read_reply(port) == "RUN DONE", "Missing end marker")
    print("USB record gaps (s)", [round(b-a, 6) for a, b in zip(starts, starts[1:])])
    original = photo(port, rows[1])
    digest = sha256(original).hexdigest()
    print(f"Pattern bytes={len(original)} sha256={digest}")
    photo_id = fields(rows[1], "SIM")["id"]
    ack = f"CONFIRM evidence {photo_id} {digest}"
    require(command(port, ack) == "REJECT", "Premature evidence receipt accepted")
    restart(port)
    require(photo(port, rows[1]) == original, "JPEG changed on restart")
    drain(port, rows)
    restart(port)
    for wrong in [ack[:-64] + "0"*64, f"CONFIRM evidence 0 {digest}", receipt(rows[1])]:
        require(command(port, wrong) == "REJECT", "Invalid receipt accepted")
    require(photo(port, rows[1]) == original, "Telemetry receipt changed pending photo")
    require(command(port, ack).startswith("JOURNAL "), "Photo receipt rejected")
    restart(port)
    require(command(port, "PHOTO") == "REJECT" and not status(port)["photo"], "Photo still pending")
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    args = parser.parse_args()
    with connect(args.port) as device:
        require(supported(command(device, "STATUS"), 8), "Requires bench firmware 0.8 through 0.12")
        first = status(device)["sequence"]
        revision = settings(device)
        faults(device, revision)
        records = run(device, revision)
        require([int(fields(line, "SIM")["id"]) for line in records] == list(range(first+13, first+17)),
                "Unexpected record identities")
        print("PASS", command(device, "JOURNAL"))
