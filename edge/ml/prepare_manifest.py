"""Freeze a private, deduplicated set of original frames into evaluation splits."""

import argparse
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path


CLASSES = ("CLEAR", "PARTIAL", "SEVERE")
LABELS = (*CLASSES, "UNASSESSABLE")
FRACTIONS = {"train": .70, "validation": .15, "test": .15}
FIELDS = """image_id sha256 site deployment session captured_at camera lighting weather
water_context roi_version authorization_ref annotator_a label_a annotator_b label_b
adjudicator final_label""".split()


def read_originals(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if set(reader.fieldnames or []) != set(FIELDS) or len(reader.fieldnames) != len(FIELDS):
            raise ValueError("Expected the documented original-frame CSV header")
        originals = []
        ids, hashes = set(), set()
        for line, raw in enumerate(reader, 2):
            if None in raw or None in raw.values():
                raise ValueError(f"Row {line}: incorrect column count")
            row = {k: raw[k].strip() for k in FIELDS}
            if any(not row[k] for k in FIELDS if k not in ("adjudicator", "final_label")):
                raise ValueError(f"Row {line}: missing provenance or independent label")
            digest = row["sha256"].lower()
            if not re.fullmatch(r"[0-9a-f]{64}", digest):
                raise ValueError(f"Row {line}: invalid SHA-256")
            if row["image_id"] in ids or digest in hashes:
                raise ValueError(f"Row {line}: repeated image ID or original content digest")
            ids.add(row["image_id"])
            hashes.add(digest)
            row["sha256"] = digest
            if datetime.fromisoformat(row["captured_at"]).utcoffset() is None:
                raise ValueError(f"Row {line}: capture time needs a UTC offset")
            a, b = row["label_a"], row["label_b"]
            reviewers = {row["annotator_a"], row["annotator_b"]}
            if len(reviewers) != 2 or a not in LABELS or b not in LABELS:
                raise ValueError(f"Row {line}: two independent labels required")
            if a == b:
                if row["final_label"] not in ("", a) or row["adjudicator"]:
                    raise ValueError(f"Row {line}: unexpected adjudication for matching labels")
                row["final_label"] = a
            elif (row["final_label"] not in LABELS or not row["adjudicator"]
                  or row["adjudicator"] in reviewers):
                raise ValueError(f"Row {line}: disagreement requires a third reviewer and final label")
            originals.append(row)
    return sorted(originals, key=lambda r: r["image_id"])


def freeze(originals, group_by, seed):
    groups = defaultdict(list)
    for row in originals:
        group = (row["site"],) if group_by == "site" else (row["site"], row["deployment"], row["session"])
        groups[group].append(row)
    eligible = sum(any(r["final_label"] in CLASSES for r in rows) for rows in groups.values())
    if eligible < 3:
        raise ValueError("Need at least three independent groups containing assessable originals")

    def counts(rows):
        return Counter(r["final_label"] for r in rows)

    def order(key):
        # Large assessable groups first. Hash breaks ties reproducibly across machines.
        tie = hashlib.sha256(json.dumps([seed, key]).encode()).hexdigest()
        return (-sum(r["final_label"] in CLASSES for r in groups[key]), tie)

    totals = counts(originals)
    assigned = {name: Counter() for name in FRACTIONS}
    assignments = {}
    for group in sorted(groups, key=order):
        sizes = counts(groups[group])
        has_classes = any(sizes[c] for c in CLASSES)
        empty = [s for s in FRACTIONS if not any(assigned[s][c] for c in CLASSES)]
        choices = empty if has_classes and eligible == len(empty) else FRACTIONS

        def cost(split):
            # Change in squared distance from per-class targets, scaled by class size.
            return sum(((assigned[split][c] + sizes[c] - FRACTIONS[split] * totals[c]) ** 2
                        - (assigned[split][c] - FRACTIONS[split] * totals[c]) ** 2)
                       / max(1, totals[c]) for c in LABELS)

        split = min(choices, key=cost)
        assigned[split].update(sizes)
        for row in groups[group]:
            assignments[row["image_id"]] = split
        eligible -= int(has_classes)

    agreed = sum(r["label_a"] == r["label_b"] for r in originals)
    return {
        "manifest_version": 1, "group_by": group_by, "seed": seed,
        "originals_sha256": hashlib.sha256(json.dumps(originals, sort_keys=True).encode()).hexdigest(),
        "originals": len(originals), "independent_groups": len(groups),
        "agreement": {"matching": agreed, "total": len(originals), "fraction": agreed / len(originals)},
        "split_counts": {s: {c: assigned[s][c] for c in LABELS} for s in FRACTIONS},
        "missing_class_coverage": {s: [c for c in CLASSES if not assigned[s][c]] for s in FRACTIONS},
        "frames": [{**r, "split": assignments[r["image_id"]]} for r in originals],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("release", type=Path)
    parser.add_argument("--group-by", choices=("session", "site"), default="session")
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args()
    try:
        report = freeze(read_originals(args.csv), args.group_by, args.seed)
        with args.release.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, indent=2, allow_nan=False)
            stream.write("\n")
        print(json.dumps({k: v for k, v in report.items() if k != "frames"}, indent=2))
    except (ValueError, OSError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
