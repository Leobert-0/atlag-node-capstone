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


def valid_box(box, width, height):
    return (isinstance(box, list) and len(box) == 4 and all(type(x) is int for x in box)
            and 0 <= box[0] < box[2] <= width and 0 <= box[1] < box[3] <= height)


def read_release(path, originals):
    """Check the export and retain the oriented frame size for each released crop."""
    raw = path.read_bytes()
    release = json.loads(raw)
    if release["release_format"] != 1:
        raise ValueError("Unknown release format")
    roi_bytes = (path.parent / "rois.json").read_bytes()
    for name, contents in (("originals.csv", (path.parent / "originals.csv").read_bytes()),
                           ("rois.json", roi_bytes)):
        if hashlib.sha256(contents).hexdigest() != release["files"][name]:
            raise ValueError(f"{name} changed since export")
    rois = json.loads(roi_bytes)
    crops = release["crops"]
    versions = {row["roi_version"] for row in originals}
    if (not isinstance(rois, dict) or not isinstance(crops, dict)
            or set(rois) != versions or set(crops) != versions):
        raise ValueError("ROI versions differ between originals.csv, rois.json and release.json")
    dimensions = {}
    for version, crop in crops.items():
        if not isinstance(crop, dict):
            raise ValueError("Invalid released crop definition")
        size = crop.get("dimensions")
        if (not isinstance(size, list) or len(size) != 2
                or any(type(x) is not int or x <= 0 for x in size)):
            raise ValueError("Invalid released frame dimensions")
        if (not valid_box(crop.get("box"), *size) or not valid_box(rois[version], *size)
                or crop["box"] != rois[version]):
            raise ValueError("ROI must match the released box and fit the oriented frame")
        dimensions[version] = size
    for row in originals:
        crop = crops[row["roi_version"]]
        if (crop["site"], crop["deployment"]) != (row["site"], row["deployment"]):
            raise ValueError("A photo does not match its released crop definition")
    pairs = [{k: pair[k] for k in ("image_id", "similar_to", "decision")} for pair in release["similar_pairs"]]
    return {"version": release["dataset_version"], "name": release["name"],
            "release_sha256": hashlib.sha256(raw).hexdigest(),
            "rois_sha256": release["files"]["rois.json"], "roi_dimensions": dimensions,
            "similar_pairs": pairs}


def group_key(row, group_by):
    return (row["site"],) if group_by == "site" else (row["site"], row["deployment"], row["session"])


def leakage(frames, group_by, pairs):
    """Check a finished assignment without using the code that produced it."""
    splits = {row["image_id"]: row["split"] for row in frames}
    if len(splits) != len(frames) or len({row["sha256"] for row in frames}) != len(frames):
        raise ValueError("Duplicate frame or image ID")
    seen = {}
    for row in frames:
        if seen.setdefault(group_key(row, group_by), row["split"]) != row["split"]:
            raise ValueError(f"A {group_by} appears in more than one split")
    if any(p["decision"] == "RELATED" and splits[p["image_id"]] != splits[p["similar_to"]] for p in pairs):
        raise ValueError("Related originals appear in different splits")


def freeze(originals, group_by, seed, dataset=None):
    pairs = dataset["similar_pairs"] if dataset else []
    keys = {row["image_id"]: group_key(row, group_by) for row in originals}
    if any(p["decision"] not in ("RELATED", "DISTINCT", "UNREVIEWED")
           or p["image_id"] not in keys or p["similar_to"] not in keys for p in pairs):
        raise ValueError("Unknown photo or decision in the reviewed pairs")
    # Join whole sessions or sites that contain related originals.
    parent = {key: key for key in keys.values()}

    def root(key):
        while parent[key] != key:
            key = parent[key]
        return key

    for pair in pairs:
        if pair["decision"] == "RELATED":
            low, high = sorted((root(keys[pair["image_id"]]), root(keys[pair["similar_to"]])))
            parent[high] = low
    groups = defaultdict(list)
    for row in originals:
        groups[root(keys[row["image_id"]])].append(row)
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
    frames = [{**r, "split": assignments[r["image_id"]]} for r in originals]
    leakage(frames, group_by, pairs)
    decisions = Counter(p["decision"] for p in pairs)
    return {
        "manifest_version": 2, "group_by": group_by, "seed": seed, "dataset": dataset,
        "originals_sha256": hashlib.sha256(json.dumps(originals, sort_keys=True).encode()).hexdigest(),
        "originals": len(originals), "independent_groups": len(groups),
        "agreement": {"matching": agreed, "total": len(originals), "fraction": agreed / len(originals)},
        "split_counts": {s: {c: assigned[s][c] for c in LABELS} for s in FRACTIONS},
        "missing_class_coverage": {s: [c for c in CLASSES if not assigned[s][c]] for s in FRACTIONS},
        "near_duplicates": {
            **{d.lower(): decisions[d] for d in ("RELATED", "DISTINCT", "UNREVIEWED")},
            "unreviewed_across_splits": sum(
                p["decision"] == "UNREVIEWED"
                and assignments[p["image_id"]] != assignments[p["similar_to"]] for p in pairs),
        },
        "frames": frames,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("release", type=Path)
    parser.add_argument("--group-by", choices=("session", "site"), default="session")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--dataset", type=Path, help="release.json exported beside the CSV")
    args = parser.parse_args()
    try:
        originals = read_originals(args.csv)
        if args.dataset and args.csv.resolve() != (args.dataset.parent / "originals.csv").resolve():
            raise ValueError("Use the originals.csv exported with this release")
        dataset = read_release(args.dataset, originals) if args.dataset else None
        report = freeze(originals, args.group_by, args.seed, dataset)
        with args.release.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, indent=2, allow_nan=False)
            stream.write("\n")
        summary = {k: v for k, v in report.items() if k not in ("frames", "dataset")}
        summary["dataset_version"] = dataset["version"] if dataset else None
        print(json.dumps(summary, indent=2))
    except (ValueError, OSError, KeyError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
