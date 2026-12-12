"""Score the decisions from one frozen model against a selected manifest split."""

import argparse
import csv
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

from prepare_manifest import CLASSES, LABELS


DECISIONS = (*CLASSES, "LOW_CONF", "QUALITY_REJECT")


def ratio(numerator, denominator):
    return numerator / denominator if denominator else None


def metrics(pairs):
    matrix = {label: dict.fromkeys(DECISIONS, 0) for label in LABELS}
    for label, decision in pairs:
        matrix[label][decision] += 1
    per_class = {}
    correct = accepted = total = 0
    for label in CLASSES:
        row = matrix[label]
        true_positive = row[label]
        support = sum(row.values())
        predicted = sum(matrix[truth][label] for truth in CLASSES)
        correct += true_positive
        total += support
        accepted += sum(row[c] for c in CLASSES)
        per_class[label] = {
            "support": support, "precision": ratio(true_positive, predicted),
            "recall": ratio(true_positive, support), "f1": ratio(2 * true_positive, support + predicted),
        }
    return {
        "matrix": matrix, "per_class": per_class,
        "assessable": total, "accepted_assessable": accepted, "correct": correct,
        "accuracy_all_assessable": ratio(correct, total), "accuracy_accepted_only": ratio(correct, accepted),
        "macro_f1": (sum(per_class[c]["f1"] for c in CLASSES) / len(CLASSES)
                     if all(per_class[c]["support"] for c in CLASSES) else None),
        "low_conf_rate_assessable": ratio(sum(matrix[c]["LOW_CONF"] for c in CLASSES), total),
        "quality_reject_rate_assessable": ratio(sum(matrix[c]["QUALITY_REJECT"] for c in CLASSES), total),
        "unassessable": sum(matrix["UNASSESSABLE"].values()),
        "unassessable_assigned_class": sum(matrix["UNASSESSABLE"][c] for c in CLASSES),
    }


def evaluate(manifest, predictions, split):
    frames = {r["image_id"]: r for r in manifest["frames"] if r["split"] == split}
    if not frames or set(predictions) != set(frames):
        raise ValueError("Expected exactly one decision for every original on the selected split")
    pairs = []
    by_context = {field: defaultdict(list) for field in ("site", "lighting", "water_context", "camera")}
    for key, frame in frames.items():
        decision = predictions[key]
        if decision not in DECISIONS:
            raise ValueError("Unknown model decision")
        pair = (frame["final_label"], decision)
        pairs.append(pair)
        for field, groups in by_context.items():
            groups[frame[field]].append(pair)
    return {**metrics(pairs), "by_context": {
        field: {value: metrics(group) for value, group in groups.items()} for field, groups in by_context.items()
    }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("predictions", type=Path)
    parser.add_argument("--split", required=True, choices=("validation", "test"))
    parser.add_argument("--model-sha256", required=True)
    args = parser.parse_args()
    try:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", args.model_sha256):
            raise ValueError("Expected a SHA-256 for the evaluated artifact")
        manifest_bytes = args.manifest.read_bytes()
        manifest = json.loads(manifest_bytes)
        with args.predictions.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if reader.fieldnames != ["image_id", "decision"]:
                raise ValueError("Expected image_id,decision columns")
            predictions = {}
            for row in reader:
                if None in row or row["image_id"] in predictions:
                    raise ValueError("Malformed or duplicate prediction")
                predictions[row["image_id"]] = row["decision"]
        print(json.dumps({"model_sha256": args.model_sha256.lower(), "split": args.split,
                          "manifest_sha256": hashlib.sha256(manifest_bytes).hexdigest(),
                          **evaluate(manifest, predictions, args.split)}, indent=2))
    except (ValueError, OSError, KeyError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
