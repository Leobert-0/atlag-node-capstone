"""Forward only the six SIM-01 bench records from USB to a disposable loopback ingest."""
from hashlib import sha256
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import ssl
import sys

from bench_usb import command, connect


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def relay(name, port, certificate):
    root = Path(__file__).resolve().parents[3]
    expected = json.loads((root / "contracts/fixtures/observations.json").read_text())
    context = ssl.create_default_context(cafile=certificate)
    headers = {"Authorization": "Bearer " + os.environ["ATLAG_BENCH_TOKEN"],
               "Content-Type": "application/json"}
    exercise = os.environ.get("ATLAG_BOARD_RECOVERY") == "1"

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
                remaining -= 1
                require(command(device, ack) == f"QUEUE {remaining}", "Receipt did not advance the queue")
                print("Synthetic", row["id"], row["state"], "held", row["alert"] or "-", len(body), "bytes")
            require(command(device, "PEEK") == "QUEUE 0", "Unexpected pending record")
            if complete:
                return
        raise RuntimeError("Incomplete board replay")


if __name__ == "__main__":
    relay(sys.argv[1], int(sys.argv[2]), sys.argv[3])
