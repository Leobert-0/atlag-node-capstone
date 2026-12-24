"""Optional TensorFlow check of comparison, packaging and the single held-out score. Artificial images only."""

import argparse
import csv
import hashlib
import io
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

from compare_candidates import compare, table
from decide import parse_gate
from prepare_manifest import FIELDS, freeze, read_originals
from release import digest, held_out, package, verify
from test_manifest import synthetic_rows
from train import train


COLORS = {"CLEAR": (40, 190, 60), "PARTIAL": (190, 60, 40), "SEVERE": (50, 60, 200), "UNASSESSABLE": (6, 6, 6)}


def refuses(message, action, *args):
    try:
        action(*args)
    except ValueError as error:
        assert message in str(error), error
    else:
        raise AssertionError(f"Accepted: {message}")


def check(folder):
    rng = np.random.default_rng(3)
    images = folder / "images"
    images.mkdir()
    rows = synthetic_rows()
    for row in rows:
        ramp = np.linspace(-25, 25, 120)[None, :, None]
        pixels = np.array(COLORS[row["final_label"] or row["label_a"]]) + ramp + rng.integers(-12, 13, (104, 120, 3))
        stream = io.BytesIO()
        Image.fromarray(pixels.clip(0, 255).astype(np.uint8)).save(stream, format="PNG")
        row["sha256"] = hashlib.sha256(stream.getvalue()).hexdigest()
        (images / row["sha256"]).write_bytes(stream.getvalue())
    source = folder / "originals.csv"
    with source.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    split, rois = folder / "split.json", folder / "rois.json"
    manifest = freeze(read_originals(source), "session", 10)
    split.write_text(json.dumps(manifest), encoding="utf-8")
    rois.write_text(json.dumps({"roi-1": [4, 1, 112, 100]}), encoding="utf-8")

    def run(name, seed, epochs, gate):
        train(argparse.Namespace(split=split, images=images, rois=rois, output=folder / name, model="cnn", size=96,
                                 imagenet=False, epochs=epochs, fine_tune_epochs=1, batch=4, seed=seed, cutoff=.60,
                                 patience=30, gate=gate))
        return folder / name

    # Nothing before the final step may open a held-out image.
    held = [r["sha256"] for r in manifest["frames"] if r["split"] == "test"]
    away = {name: (images / name).read_bytes() for name in held}
    for name in held:
        (images / name).unlink()
    gate = parse_gate("35,225,5")
    good, weak = run("good", 1, 30, gate), run("weak", 2, 1, gate)
    other = run("other-gate", 1, 1, None)
    refuses("quality_gate differs", compare, [good, other])
    result = compare([weak, good])
    assert [c["run"] for c in result["candidates"]] == ["good", "weak"], table(result)
    best = result["candidates"][0]["int8"]
    assert best["accuracy"] == 1 and best["severe_recall"] == 1, table(result)
    assert best["matrix"]["UNASSESSABLE"]["QUALITY_REJECT"] == best["unassessable"] > 0
    comparison = folder / "comparison.json"
    comparison.write_text(json.dumps(result), encoding="utf-8")

    refuses("reason", package, weak, comparison, split, images, rois, folder / "weak-release", "synthetic", "")
    refuses("versioned dataset", package, good, comparison, split, images, rois, folder / "study", "study", "")
    outputs = [folder / "release-1", folder / "release-2"]
    for output in outputs:
        package(good, comparison, split, images, rois, output, "synthetic", "")
    first, second = ({f.name: digest(f.read_bytes()) for f in o.iterdir() if f.name != "release.json"} for o in outputs)
    assert first == second and set(first) == {"model.tflite", "parity.json", "training-report.json", "comparison.json"}
    parity = json.loads((outputs[0] / "parity.json").read_bytes())
    assert set(parity["cases"]) == {"RED", "GREEN", "BLUE", "GRAY", "RAMP"} and len(parity["quantized_rgb_hex"]) == 512

    altered = bytearray((outputs[1] / "model.tflite").read_bytes())
    altered[-1] ^= 1
    (outputs[1] / "model.tflite").write_bytes(altered)
    refuses("model.tflite changed", verify, outputs[1])

    for name, data in away.items():
        (images / name).write_bytes(data)
    final = held_out(outputs[0], split, images, rois)
    assert final["scope"] == "synthetic" and final["assessable"] == sum(
        r["split"] == "test" and r["final_label"] != "UNASSESSABLE" for r in manifest["frames"])
    refuses("already been used", held_out, outputs[0], split, images, rois)
    print("Synthetic comparison, release and single held-out score passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check(Path(tmp))
