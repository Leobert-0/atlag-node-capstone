"""Inspect exposure failures and spatial detail on validation crops only."""

import argparse
import json
from pathlib import Path

import numpy as np

from decide import grayscale, parse_gate, rejected
from frames import inputs, read_rois, split_manifest


def measurements(rgb, gate):
    grey = grayscale(rgb)
    # Four neighbours, no padding. Artificial borders would add edges to flat crops.
    laplacian = (grey[1:-1, :-2] + grey[1:-1, 2:] + grey[:-2, 1:-1] + grey[2:, 1:-1]
                 - 4 * grey[1:-1, 1:-1])
    return {
        "exposure_rejected": bool(rejected(rgb, gate)),
        "mean": float(grey.mean()),
        "stddev": float(grey.std()),
        "highlight_pct": float(100 * np.mean(grey >= 250)),
        "laplacian_variance": float(laplacian.var()),
    }


def report(split, images, rois, size, gate):
    manifest = split_manifest(split)
    rows, crops = inputs(manifest, images, read_rois(rois, manifest), size, "validation")
    frames = [{"image_id": row["image_id"], "label": row["final_label"], **measurements(rgb, gate)}
              for row, rgb in zip(rows, crops, strict=True)]
    unusable = [f for f in frames if f["label"] == "UNASSESSABLE"]
    return {
        "split": "validation", "size": size, "exposure_gate": gate, "total": len(frames),
        "unassessable": len(unusable),
        "unassessable_passed_exposure": sum(not f["exposure_rejected"] for f in unusable),
        "assessable_rejected": sum(f["exposure_rejected"] for f in frames if f["label"] != "UNASSESSABLE"),
        "frames": frames,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("split", type=Path)
    parser.add_argument("images", type=Path)
    parser.add_argument("rois", type=Path)
    parser.add_argument("--size", type=int, choices=(96, 128), required=True)
    parser.add_argument("--gate", type=parse_gate, required=True, metavar="MIN_MEAN,MAX_MEAN,MIN_STDDEV")
    args = parser.parse_args()
    try:
        print(json.dumps(report(**vars(args)), indent=2, allow_nan=False))
    except (OSError, ValueError, KeyError) as exc:
        parser.exit(1, f"Quality report error: {exc}\n")


if __name__ == "__main__":
    main()
