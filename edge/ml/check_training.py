"""Optional TensorFlow smoke test on artificial RGB patches, including a locked holdout."""

import argparse
import csv
import hashlib
import io
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

from decide import parse_gate
from frames import crop, inputs, split_manifest
from prepare_manifest import FIELDS, freeze, read_originals
from quality_report import measurements, report as quality_report
from test_manifest import synthetic_rows
from train import train


def check_oriented_roi(folder):
    # Orientation 6 turns a 12 x 16 source into a 16 x 12 upright frame.
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[274] = 6
    Image.new("RGB", (12, 16)).save(buf, format="JPEG", exif=exif)
    digest = hashlib.sha256(buf.getvalue()).hexdigest()
    (folder / digest).write_bytes(buf.getvalue())
    row = dict(sha256=digest, split="train", roi_version="v1", final_label="CLEAR")
    dimensions = {"v1": [16, 12]}
    data = {"frames": [row], "dataset": {"roi_dimensions": dimensions}}
    rois = {"v1": [0, 0, 8, 8]}
    _, images = inputs(data, folder, rois, 96, "train")
    assert images.shape == (1, 96, 96, 3)
    for stale in ({"v1": [12, 12]}, {"v1": [12, 16]}, {}, None):
        data["dataset"]["roi_dimensions"] = stale
        try:
            inputs(data, folder, rois, 96, "train")
            raise AssertionError("Stale ROI dimensions accepted")
        except ValueError as error:
            assert "dimensions" in str(error)


def check_quality(split, folder, rois):
    gate = parse_gate("35,225,12")
    for invalid in ("35,225,nan", "35,225,inf"):
        try:
            parse_gate(invalid)
            raise AssertionError("Nonfinite gate accepted")
        except ValueError:
            pass
    # Same histogram, different structure. Exposure cannot tell these apart.
    bands = np.zeros((96, 96, 3), dtype=np.uint8)
    bands[48:] = 255
    stripes = bands.reshape(2, 48, 96, 3).transpose(1, 0, 2, 3).reshape(bands.shape)
    a, b = measurements(bands, gate), measurements(stripes, gate)
    assert a["mean"] == b["mean"] == 127.5 and a["stddev"] == b["stddev"] == 127.5
    assert not a["exposure_rejected"] and not b["exposure_rejected"]
    assert a["highlight_pct"] == b["highlight_pct"] == 50
    assert a["laplacian_variance"] < b["laplacian_variance"]
    # All validation patches here are solid colours. Held-out files are absent.
    result = quality_report(split, folder, rois, 96, gate)
    assert result["unassessable"] > 0 and result["unassessable_passed_exposure"] == 0
    assert result["assessable_rejected"] == result["total"] - result["unassessable"] > 0
    assert all(f["laplacian_variance"] == 0 for f in result["frames"])


def smoke(folder, model, imagenet):
    check_oriented_roi(folder)
    source = folder / "frames.csv"
    rows = synthetic_rows()
    with source.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS)
        writer.writeheader()
        for i, row in enumerate(rows):
            buf = io.BytesIO()
            Image.new("RGB", (120, 104), (i, i % 4 * 80, 200 - i)).save(buf, format="PNG")
            row["sha256"] = hashlib.sha256(buf.getvalue()).hexdigest()
            (folder / row["sha256"]).write_bytes(buf.getvalue())
            writer.writerow(row)
    split = folder / "split.json"
    manifest = freeze(read_originals(source), "session", 10)
    for row in manifest["frames"]:
        if row["split"] == "test" or (row["split"] == "train" and row["final_label"] == "UNASSESSABLE"):
            (folder / row["sha256"]).unlink()
    split.write_text(json.dumps(manifest), encoding="utf-8")
    rois = folder / "rois.json"
    rois.write_text(json.dumps({"roi-1": [4, 1, 112, 100]}), encoding="utf-8")
    check_quality(split, folder, rois)
    output = folder / "synthetic-only"
    report = train(argparse.Namespace(split=split, images=folder, rois=rois, output=output, model=model,
                                     size=96, imagenet=imagenet, epochs=1, fine_tune_epochs=1,
                                     batch=8, seed=1, cutoff=.60, patience=1, gate=None))
    assert report["input"]["shape"] == [1, 96, 96, 3] and report["output"]["shape"] == [1, 3]
    assert len((output / "ramp.int8").read_bytes()) == 96 * 96 * 3
    assert hashlib.sha256((output / "candidate.tflite").read_bytes()).hexdigest() == report["model_sha256"]
    assert report["validation"]["int8"]["unassessable"] > 0
    assert report["calibration"]["assessable_originals"] == sum(
        r["split"] == "train" and r["final_label"] != "UNASSESSABLE" for r in manifest["frames"])
    row = next(r for r in manifest["frames"] if r["split"] == "validation")
    (folder / row["sha256"]).write_bytes(b"altered")
    try:
        crop(row, folder, {}, 96)
        raise AssertionError("Changed bytes accepted")
    except ValueError as error:
        assert "bytes changed" in str(error)
    row["split"] = "train"
    split.write_text(json.dumps(manifest), encoding="utf-8")
    try:
        split_manifest(split)
        raise AssertionError("Changed split accepted")
    except ValueError as error:
        assert "Split changed" in str(error)
    print("Synthetic round trip passed", model, report["bytes"], "bytes", report["operators"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=["cnn", "mobilenet-v1", "mobilenet-v2"], default="cnn")
    parser.add_argument("--imagenet", action="store_true")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        smoke(Path(tmp), options.model, options.imagenet)
