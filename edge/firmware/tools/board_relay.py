"""Forward only the six SIM-01 bench records from USB to a disposable loopback ingest."""
from hashlib import sha256
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import ssl
import sys
import time

from bench_usb import command, connect, read_reply, supported


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def pending(device, expected):
    records = []
    for index, row in enumerate(expected):
        reply = command(device, f"PEEK {index}")
        require(reply.startswith("RECORD "), "Missing pending record")
        body = reply.removeprefix("RECORD ").encode("ascii")
        require(len(body) <= 512 and json.loads(body) == row, "Unexpected pending observation")
        records.append(body)
    for invalid in (str(len(records)), "-1", "01", "0 extra"):
        require(command(device, "PEEK " + invalid) == "REJECT", "Invalid offset accepted")
    require(command(device, "PEEK") == "RECORD " + records[0].decode("ascii"), "Cursor moved")
    return records


def wait_for_reconnect(device, present, deadline):
    # Windows can list the port briefly during USB removal, before the device
    # is actually available. Keep the original ingest session alive throughout.
    removed = returned = None
    while time.monotonic() < deadline:
        now = time.monotonic()
        if not present():
            if removed is None:
                removed = now
                print("USB port disappeared.", flush=True)
            returned = None
        elif removed is not None:
            if returned is None:
                returned = now
            elif now - returned >= 2:
                try:
                    device.open()
                except OSError:
                    device.close()
                    returned = None
                else:
                    return returned - removed
        time.sleep(0.2)
    raise TimeoutError("Timed out waiting for operator USB cycle")


def power_cycle(device):
    """Wait for the operator. Do not toggle reset or arm a software restart."""
    from serial.tools.list_ports import comports

    def present():
        return any(port.device == device.port for port in comports())

    require(present(), "Cannot monitor the board port")
    device.close()
    print("READY: Critical committed, receipt withheld. Disconnect USB power for 10 seconds "
          "and reconnect to the same port.", flush=True)
    gap = wait_for_reconnect(device, present, time.monotonic() + 900)
    print(f"USB disappearance to stable return: {gap:.3f} s.", flush=True)
    time.sleep(0.9)
    device.reset_input_buffer()
    boot = command(device, "STATUS")
    require(supported(boot, 9) and "wake=other replay_at_boot=fresh" in boot,
            "Expected a fresh 0.9 through 0.11 boot after USB power removal")
    cause = boot.split(" reset=")[1].split()[0]
    print(f"Boot after USB return: reset={cause}", flush=True)
    require(cause in ("power_on", "brownout"), "Unexpected reset cause after power removal")


def check_recovery(device, expected, power_cut):
    require(command(device, "RESET") == "SYNTHETIC RESET", "Cannot start recovery trace")
    low = "12 CLEAR 3.92 0 0.91"
    unknown = "SYNTHETIC UNDETERMINED - - 15 no send"
    normal = "SYNTHETIC NORMAL - 0 15 no send"
    require(command(device, f"SAMPLE 0 {low}") == unknown, "Unexpected initial history")
    require(command(device, f"SAMPLE 900 {low}") == normal, "Missing pre-reset baseline")
    indexed = supported(command(device, "STATUS"), 9)
    if indexed:
        before = pending(device, expected)
        for row, body in zip(expected, before, strict=True):
            print("Pending", row["id"], len(body), "bytes", sha256(body).hexdigest())
    if power_cut:
        require(indexed, "Power check requires indexed queue reads")
        power_cycle(device)
    else:
        start = time.monotonic()
        require(command(device, "STALL WATCHDOG") == "STALL WATCHDOG", "Stall rejected")
        boot = read_reply(device, timeout=22)
        elapsed = time.monotonic() - start
        require(supported(boot, 7) and
                "reset=task_wdt wdt_ms=8000 wake=other replay_at_boot=fresh" in boot,
                "Expected automatic task watchdog recovery with fresh history")
        require(command(device, "STATUS") == boot, "Reset cause changed after boot")
        print(f"Watchdog reset=task_wdt, USB command to boot {elapsed:.3f} s.")
    if indexed:
        require(pending(device, expected) == before, "Pending bytes changed after reset")
        print("All pending records matched in order, byte for byte.")
    require(command(device, f"SAMPLE 1800 {low}") == unknown, "Stale baseline after reset")
    require(command(device, f"SAMPLE 2700 {low}") == normal, "Could not rebuild history")
    require(command(device, "SAMPLE 3000 40 - 4 1") == "SYNTHETIC CRITICAL CRITICAL - 2 no send",
            "High level alone did not establish Critical")
    require(command(device, "SAMPLE 3120 - - 4 1") == "SYNTHETIC UNDETERMINED CRITICAL - 2 no send",
            "Missing inputs must leave the condition unknown and retain the alert")
    require(command(device, "RESET") == "SYNTHETIC RESET", "Cannot clear recovery trace")
    print("Fresh history confirmed: Undetermined at 1800 s, Normal at 2700 s.")


def relay(name, port, certificate):
    root = Path(__file__).resolve().parents[3]
    expected = json.loads((root / "contracts/fixtures/observations.json").read_text())
    context = ssl.create_default_context(cafile=certificate)
    headers = {"Authorization": "Bearer " + os.environ["ATLAG_BENCH_TOKEN"],
               "Content-Type": "application/json"}
    exercise = os.environ.get("ATLAG_BOARD_RECOVERY") == "1"
    watchdog = exercise and os.environ.get("ATLAG_BOARD_WATCHDOG") == "1"
    power_cut = exercise and os.environ.get("ATLAG_BOARD_POWER_CUT") == "1"
    require(not (watchdog and power_cut), "Select one recovery method per trial")

    def put(body, row):
        conn = HTTPSConnection("127.0.0.1", port, context=context, timeout=5)
        try:
            path = f"/v1/nodes/SIM-01/deployments/DEMO-A/records/{row['id']}/telemetry"
            conn.request("PUT", path, body, headers)
            response = conn.getresponse()
            require(response.status == 200, f"Ingest returned {response.status}. Record retained.")
            receipt = json.loads(response.read(1024))
        finally:
            conn.close()
        identity = {key: row[key] for key in ("node_id", "dep", "id")}
        wanted = dict(identity, part="telemetry", sha256=sha256(body).hexdigest())
        require(receipt == wanted, "Mismatched receipt. Record retained.")
        return "ACK {node_id} {dep} {id} {part} {sha256}".format(**receipt)

    with connect(name) as device:
        if power_cut:
            require(supported(command(device, "STATUS"), 9), "Power check requires 0.9 through 0.11 bench")
            require(command(device, "PEEK") == "QUEUE 0", "Inspect pending work before a power trial")
        elif watchdog:
            require(supported(command(device, "STATUS"), 7),
                    "Watchdog check requires bench firmware 0.7 through 0.11")
        # A prior process may have stopped mid-batch. Drain that suffix first.
        # A fresh complete replay then fills the new, empty database idempotently.
        for attempt in range(2):
            response = command(device, "DEMO")
            require(response.startswith("QUEUE "), "Unable to open the board queue")
            remaining = int(response.split()[1])
            require(0 < remaining <= len(expected), "Unexpected queue length")
            complete = remaining == len(expected)
            for row in expected[-remaining:]:
                line = command(device, "PEEK")
                require(line.startswith("RECORD "), "Missing board record")
                body = line.removeprefix("RECORD ").encode("ascii")
                require(len(body) <= 512 and json.loads(body) == row, "Unexpected USB observation")
                ack = put(body, row)
                if exercise and complete and row == expected[0]:
                    # Drop this good ACK, try invalid ones, then restart without acknowledging.
                    for wrong in (ack[:-64] + "0" * 64, ack.replace("SIM-01", "SIM-02"),
                                  ack.replace("000001", "000002"), ack.replace("telemetry", "evidence")):
                        require(command(device, wrong) == "REJECT", "Accepted a bad receipt")
                    boot = command(device, "RESTART", timeout=8)
                    require(boot.startswith("BENCH ") and "replay_at_boot=fresh" in boot,
                            "No restart detected")
                    require(command(device, "PEEK") == line, "Queue changed at restart")
                    require(put(body, row) == ack, "Duplicate receipt changed")
                    print("Confirmed reset, rejected bad receipts and recovered lost acknowledgement.")
                if (watchdog or power_cut) and complete and row == expected[3]:
                    # Lose the Critical receipt after commit, with three records still in NVS.
                    check_recovery(device, expected[3:], power_cut)
                    require(command(device, "PEEK") == line, "Pending bytes changed at reset")
                    require(put(body, row) == ack, "Critical retry receipt changed")
                    print("Confirmed unchanged Critical record and matching retry receipt.")
                remaining -= 1
                require(command(device, ack) == f"QUEUE {remaining}", "Receipt did not advance the queue")
                print("Synthetic", row["id"], row["state"], "held", row["alert"] or "-", len(body), "bytes")
            require(command(device, "PEEK") == "QUEUE 0", "Unexpected pending record")
            if complete:
                return
        raise RuntimeError("Incomplete board replay")


if __name__ == "__main__":
    relay(sys.argv[1], int(sys.argv[2]), sys.argv[3])
