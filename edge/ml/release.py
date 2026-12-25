"""Package one compared candidate for firmware, verify a package, or score it once on held-out data."""

import argparse
import hashlib
import json
from pathlib import Path
import shutil

from compare_candidates import read_run
from decide import decide
from evaluate_predictions import evaluate
from frames import inputs, read_rois, split_manifest
from parity import vectors
from quantize import infer


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dump(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def score(model, manifest, images, rois, size, split, cutoff, gate):
    rows, crops = inputs(manifest, images, rois, size, split)
    return evaluate(manifest, decide(rows, crops, infer(model, crops)[0], cutoff, gate), split)


def package(run, comparison_path, split, images, rois_path, output, scope, reason):
    report, report_sha = read_run(run)
    comparison_raw = comparison_path.read_bytes()
    comparison = json.loads(comparison_raw)
    ranked = [c["report_sha256"] for c in comparison["candidates"]]
    if report_sha not in ranked:
        raise ValueError("This run is not part of the comparison")
    if ranked[0] != report_sha and not reason:
        raise ValueError("Give a reason for choosing a candidate that did not rank first")
    manifest = split_manifest(split)
    rois = read_rois(rois_path, manifest)
    if digest(split.read_bytes()) != report["manifest_sha256"] or rois != report["roi_by_version"]:
        raise ValueError("Use the split and crop definitions from training")
    if scope == "study" and not manifest["dataset"]:
        raise ValueError("A study release needs a versioned dataset export")
    model = (run / "candidate.tflite").read_bytes()
    size, cutoff, gate = report["options"]["size"], report["confidence_cutoff"], report["quality_gate"]
    # Score the packaged bytes again instead of trusting the training report.
    again = score(model, manifest, images, rois, size, "validation", cutoff, gate)
    if json.loads(json.dumps(again)) != report["validation"]["int8"]:
        raise ValueError("The exported model does not reproduce its validation results")
    parity = vectors(model, size)
    output.mkdir(parents=True, exist_ok=False)
    try:
        (output / "model.tflite").write_bytes(model)
        dump(output / "parity.json", parity)
        shutil.copyfile(run / "report.json", output / "training-report.json")
        (output / "comparison.json").write_bytes(comparison_raw)
        files = {f.name: digest(f.read_bytes()) for f in sorted(output.iterdir())}
        dump(output / "release.json", {
            "release_format": 1, "name": output.name, "scope": scope, "status": "Provisional",
            "model_sha256": report["model_sha256"], "bytes": len(model), "model": report["options"]["model"],
            **{k: report[k] for k in ("class_order", "output_kind", "input", "output", "operators", "preprocess",
                                      "roi_by_version", "manifest_sha256", "dataset_version", "environment",
                                      "source_sha256")},
            "confidence_cutoff": cutoff, "quality_gate": gate,
            "selection": {"rank": ranked.index(report_sha) + 1, "of": len(ranked), "reason": reason},
            "validation": again, "held_out": "Not evaluated", "board": "Open", "files": files})
    except BaseException:
        shutil.rmtree(output)
        raise
    return verify(output)


def verify(directory):
    release = json.loads((directory / "release.json").read_bytes())
    if release["release_format"] != 1:
        raise ValueError("Unknown release format")
    present = {f.name for f in directory.iterdir()} - {"release.json"}
    if present != set(release["files"]):
        raise ValueError("Release files are missing or unexpected")
    for name, expected in release["files"].items():
        if digest((directory / name).read_bytes()) != expected:
            raise ValueError(f"{name} changed since packaging")
    model = (directory / "model.tflite").read_bytes()
    if digest(model) != release["model_sha256"]:
        raise ValueError("The release describes another model")
    if vectors(model, release["input"]["shape"][1]) != json.loads((directory / "parity.json").read_bytes()):
        raise ValueError("This interpreter does not reproduce the parity outputs")
    return release


def held_out(directory, split, images, rois_path):
    release = verify(directory)
    if release["quality_gate"] is None:
        raise ValueError("Freeze a quality gate before using held-out data")
    record = split.with_suffix(".held-out.json")
    if record.exists():
        raise ValueError(f"This split has already been used. See {record.name}")
    manifest = split_manifest(split)
    if digest(split.read_bytes()) != release["manifest_sha256"]:
        raise ValueError("Use the split from training")
    if manifest["missing_class_coverage"]["test"]:
        raise ValueError("Missing class in test")
    rois = read_rois(rois_path, manifest)
    if rois != release["roi_by_version"]:
        raise ValueError("Use the crop definitions from training")
    metrics = score((directory / "model.tflite").read_bytes(), manifest, images, rois, release["input"]["shape"][1],
                    "test", release["confidence_cutoff"], release["quality_gate"])
    severe = metrics["per_class"]["SEVERE"]["recall"]
    result = {"scope": release["scope"], "split": "test", "release": release["name"],
              "release_sha256": digest((directory / "release.json").read_bytes()),
              "model_sha256": release["model_sha256"], "manifest_sha256": release["manifest_sha256"],
              "dataset_version": release["dataset_version"],
              "targets": {"accuracy_at_least_85": metrics["accuracy_all_assessable"] >= .85,
                          "severe_recall_at_least_90": severe >= .90}, **metrics}
    with record.open("x", encoding="utf-8") as stream:
        json.dump(result, stream, indent=2, allow_nan=False)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    pack = commands.add_parser("package")
    for name in ("run", "comparison", "split", "images", "rois", "output"):
        pack.add_argument(name, type=Path)
    pack.add_argument("--scope", choices=("synthetic", "study"), required=True)
    pack.add_argument("--reason", default="")
    check = commands.add_parser("verify")
    check.add_argument("release", type=Path)
    test = commands.add_parser("held-out", help="Allowed once per split")
    for name in ("release", "split", "images", "rois"):
        test.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        if args.command == "package":
            result = package(args.run, args.comparison, args.split, args.images, args.rois, args.output,
                             args.scope, args.reason)
            print("Provisional release", result["name"], result["model_sha256"])
        elif args.command == "verify":
            print("Release files and parity outputs match", verify(args.release)["model_sha256"])
        else:
            result = held_out(args.release, args.split, args.images, args.rois)
            print(json.dumps({k: v for k, v in result.items() if k != "by_context"}, indent=2))
    except (ValueError, OSError, KeyError) as exc:
        parser.exit(1, str(exc) + "\n")
