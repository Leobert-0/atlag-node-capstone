"""Prepare or check a private log of final UNASSESSABLE decisions before splitting."""

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

from prepare_manifest import read_originals


REASONS = ("DARK", "GLARE", "BLUR", "OCCLUDED", "WATER", "FRAMING")


def prepare(originals):
    rows = read_originals(originals)
    if not rows:
        raise ValueError("No reviewed originals")
    return {
        "originals_sha256": hashlib.sha256(originals.read_bytes()).hexdigest(),
        "rejections": [{"image_id": row["image_id"], "reason": ""}
                       for row in rows if row["final_label"] == "UNASSESSABLE"],
    }


def check(expected, log):
    if not isinstance(log, dict) or log.get("originals_sha256") != expected["originals_sha256"]:
        raise ValueError("Reason log belongs to a different originals.csv")
    if not isinstance(log.get("rejections"), list):
        raise ValueError("Expected a list of quality rejections")
    pending = {row["image_id"] for row in expected["rejections"]}
    counts = Counter()
    for index, row in enumerate(log["rejections"], 1):
        if not isinstance(row, dict) or set(row) != {"image_id", "reason"}:
            raise ValueError(f"Entry {index} needs only image_id and reason")
        if not isinstance(row["image_id"], str) or row["image_id"] not in pending:
            raise ValueError(f"Entry {index} is a duplicate or has no final quality rejection")
        pending.remove(row["image_id"])
        if row["reason"] not in REASONS:
            raise ValueError(f"Entry {index} needs one reason from {', '.join(REASONS)}")
        counts[row["reason"]] += 1
    if pending:
        raise ValueError(f"Missing {len(pending)} quality rejection record(s)")
    return {"unassessable": counts.total(), "by_reason": dict(counts)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("originals", type=Path)
    parser.add_argument("log", type=Path)
    parser.add_argument("--prepare", action="store_true", help="Create a new blank log")
    args = parser.parse_args()
    try:
        expected = prepare(args.originals)
        if args.prepare:
            with args.log.open("x", encoding="utf-8") as stream:
                json.dump(expected, stream, indent=2)
                stream.write("\n")
            print(f"Prepared {len(expected['rejections'])} quality rejection record(s)")
        else:
            log = json.loads(args.log.read_text(encoding="utf-8-sig"))
            print(json.dumps(check(expected, log), indent=2, sort_keys=True))
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Quality log error: {exc}\n")


if __name__ == "__main__":
    main()
