"""Keep a color-bar JPEG pending during the separate ESP-02 USB power test."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from check_journal import expect_row, fields, photo, receipt, require, restart, status, unchanged
from bench_usb import command, connect, supported


def prepare(port, path):
    initial = status(port)
    require(not initial["records"] and not initial["photo"], "Inspect the existing journal first")
    require(not path.exists(), "Use a new comparison file")
    restart(port)
    row = expect_row(command(port, "LOG 0 40 PATTERN"), initial["version"], initial["warning_pct"],
                     0, 40, "CRITICAL", "CRITICAL", "-", 2, "PATTERN", "NEW_ALERT")
    saved = status(port)
    require(saved["photo"] == saved["sequence"] == initial["sequence"] + 1, "Wrong pending ID")
    unchanged(port, [row])
    data = photo(port, row)
    digest = sha256(data).hexdigest()
    with path.open("x", encoding="ascii") as file:
        json.dump(dict(row=row, journal=saved, size=len(data), digest=digest), file)
    print("Pattern ready", len(data), "bytes", digest)


def verify(port, path):
    saved = json.loads(path.read_text(encoding="ascii"))
    row = saved["row"]
    require(status(port) == saved["journal"], "Journal metadata changed")
    unchanged(port, [row])
    data = photo(port, row)
    require(len(data) == saved["size"] and sha256(data).hexdigest() == saved["digest"],
            "Pattern content changed")
    identity = fields(row, "SIM")["id"]
    ack = f"CONFIRM evidence {identity} {saved['digest']}"
    require(command(port, ack) == "REJECT", "Premature image acknowledgement accepted")
    require(command(port, receipt(row)).startswith("JOURNAL "), "Parent receipt rejected")
    require(photo(port, row) == data, "Telemetry acknowledgement changed the pattern")
    require(command(port, ack).startswith("JOURNAL "), "Image receipt rejected")
    end = status(port)
    require(not end["records"] and not end["photo"] and command(port, "PHOTO") == "REJECT",
            "Pending work remains")
    print("Matched row, settings, capture timestamp, reason and JPEG digest.", len(data), "bytes")
    print("Separate receipts confirmed.", command(port, "JOURNAL"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("action", choices=("prepare", "verify"))
    parser.add_argument("comparison", type=Path, help="Local metadata and hash only")
    args = parser.parse_args()
    with connect(args.port) as device:
        require(supported(command(device, "STATUS"), 9), "Use firmware 0.9 through 0.13 bench")
        (prepare if args.action == "prepare" else verify)(device, args.comparison)
    if args.action == "prepare":
        print("Keep USB connected until the relay prompt.")
