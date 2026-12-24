"""Optional TensorFlow smoke test on artificial RGB patches, including a locked holdout."""

import argparse
import csv
import hashlib
import io
import json
import tempfile
from pathlib import Path

from PIL import Image

from frames import crop, split_manifest
from prepare_manifest import FIELDS, freeze, read_originals
from test_manifest import synthetic_rows
from train import train


def smoke(folder, model, imagenet):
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
