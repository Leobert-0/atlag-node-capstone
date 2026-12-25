"""Compare finished training runs on the same validation split. Never reads test images."""

import argparse
import hashlib
import json
from pathlib import Path

from evaluate_predictions import DECISIONS
from prepare_manifest import CLASSES, LABELS


SHARED = ("manifest_sha256", "class_order", "preprocess", "roi_by_version", "confidence_cutoff", "quality_gate")


def read_run(directory):
    raw = (directory / "report.json").read_bytes()
    report = json.loads(raw)
    model = (directory / "candidate.tflite").read_bytes()
    if hashlib.sha256(model).hexdigest() != report["model_sha256"] or len(model) != report["bytes"]:
        raise ValueError(f"{directory.name}: the exported model changed since training")
    return report, hashlib.sha256(raw).hexdigest()


def summary(metrics):
    return {"accuracy": metrics["accuracy_all_assessable"], "accuracy_accepted": metrics["accuracy_accepted_only"],
            "macro_f1": metrics["macro_f1"], "severe_recall": metrics["per_class"]["SEVERE"]["recall"],
            "support": {c: metrics["per_class"][c]["support"] for c in CLASSES},
            "low_conf_rate": metrics["low_conf_rate_assessable"],
            "quality_reject_rate": metrics["quality_reject_rate_assessable"],
            "unassessable": metrics["unassessable"],
            "unassessable_assigned_class": metrics["unassessable_assigned_class"], "matrix": metrics["matrix"]}


def compare(directories):
    if len(directories) < 2:
        raise ValueError("Choose at least two training runs")
    runs = [(directory.name, *read_run(directory)) for directory in directories]
    first = runs[0][1]
    for name, report, _ in runs[1:]:
        for field in SHARED:
            if report[field] != first[field]:
                raise ValueError(f"{name}: {field} differs, so the results are not comparable")
    if len({report["model_sha256"] for _, report, _ in runs}) != len(runs):
        raise ValueError("The same model appears twice")
    candidates = []
    for name, report, digest in runs:
        floats, ints = (summary(report["validation"][kind]) for kind in ("float", "int8"))
        notes = []
        if report["validation"]["review_qat"]:
            notes.append("INT8 loses more than two percentage points of accuracy")
        if ints["severe_recall"] < .90:
            notes.append("Severe recall is below the 90% target on validation")
        if ints["accuracy"] < .85:
            notes.append("Accuracy is below the 85% target on validation")
        candidates.append({"run": name, "report_sha256": digest, "model_sha256": report["model_sha256"],
                           "model": report["options"]["model"], "size": report["options"]["size"],
                           "bytes": report["bytes"], "operators": report["operators"],
                           "float": floats, "int8": ints,
                           "accuracy_drop_pp": report["validation"]["accuracy_drop_pp"], "notes": notes})
    candidates.sort(key=lambda c: (-c["int8"]["macro_f1"], -c["int8"]["severe_recall"], c["bytes"], c["run"]))
    return {"comparison_format": 1, "status": "Provisional", "split": "validation",
            **{field: first[field] for field in SHARED}, "dataset_version": first["dataset_version"],
            "order": "INT8 macro F1, then severe recall, then model bytes",
            "hardware": "Open. Memory, latency and energy need the selected board.", "candidates": candidates}


def percent(value):
    return "no samples" if value is None else f"{100 * value:.1f}%"


def table(result):
    lines = ["| Run | Model | KB | Float accuracy | INT8 accuracy | Macro F1 | Severe recall | Low confidence "
             "| Quality reject | Unassessable given a class |", "|---|---|---|---|---|---|---|---|---|---|"]
    for c in result["candidates"]:
        i = c["int8"]
        lines.append(f"| {c['run']} | {c['model']} {c['size']} | {c['bytes'] / 1024:.0f} "
                     f"| {percent(c['float']['accuracy'])} | {percent(i['accuracy'])} | {i['macro_f1']:.3f} "
                     f"| {percent(i['severe_recall'])} | {percent(i['low_conf_rate'])} "
                     f"| {percent(i['quality_reject_rate'])} "
                     f"| {i['unassessable_assigned_class']} of {i['unassessable']} |")
    for c in result["candidates"]:
        for kind in ("float", "int8"):
            lines += ["", f"{c['run']} · {kind} · rows are reviewed labels", "",
                      "| Label | " + " | ".join(DECISIONS) + " |", "|---" * (len(DECISIONS) + 1) + "|"]
            lines += [f"| {label} | " + " | ".join(str(c[kind]["matrix"][label][d]) for d in DECISIONS) + " |"
                      for label in LABELS]
        lines += [""] + ["- " + note for note in c["notes"]]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New JSON file for the comparison")
    parser.add_argument("runs", type=Path, nargs="+", help="Training output directories")
    args = parser.parse_args()
    try:
        result = compare(args.runs)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, indent=2, allow_nan=False)
        print(table(result))
    except (ValueError, OSError, KeyError) as exc:
        parser.exit(1, str(exc) + "\n")
