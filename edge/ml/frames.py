"""Read reviewed originals by content hash. No test images enter model selection."""

import hashlib
import io
import json
import re

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

from prepare_manifest import CLASSES, freeze


def split_manifest(path):
    data = json.loads(path.read_bytes())
    originals = [{k: v for k, v in row.items() if k != "split"} for row in data["frames"]]
    if data["manifest_version"] != 2:
        raise ValueError("Prepare the split again with the current manifest tool")
    if (data["group_by"] not in ("site", "session")
            or freeze(originals, data["group_by"], data["seed"], data["dataset"]) != data):
        raise ValueError("Split changed since preparation")
    for split in ("train", "validation"):
        if data["missing_class_coverage"][split]:
            raise ValueError(f"Missing class in {split}")
    return data


def read_rois(path, data):
    raw = path.read_bytes()
    if data["dataset"] and hashlib.sha256(raw).hexdigest() != data["dataset"]["rois_sha256"]:
        raise ValueError("Crop definitions differ from the released dataset")
    return json.loads(raw)


def crop(frame, directory, rois, size):
    digest = frame["sha256"]
    if not re.fullmatch("[0-9a-f]{64}", digest):
        raise ValueError("Invalid original digest")
    raw = (directory / digest).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Original bytes changed")
    with Image.open(io.BytesIO(raw)) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
    box = rois[frame["roi_version"]]
    if (len(box) != 4 or any(type(x) is not int for x in box)
            or not 0 <= box[0] < box[2] <= image.width or not 0 <= box[1] < box[3] <= image.height):
        raise ValueError("ROI outside oriented frame")
    return image.crop(box).resize((size, size), Image.Resampling.BILINEAR)


def inputs(data, directory, rois, size, split):
    rows = [f for f in data["frames"] if f["split"] == split
            and (split != "train" or f["final_label"] in CLASSES)]
    return rows, np.stack([np.asarray(crop(row, directory, rois, size)) for row in rows])


def augment(rgb, rng):
    image = Image.fromarray(rgb)
    image = ImageEnhance.Brightness(image).enhance(rng.uniform(.85, 1.15))
    image = ImageEnhance.Contrast(image).enhance(rng.uniform(.85, 1.15))
    image = image.rotate(rng.uniform(-5, 5), Image.Resampling.BILINEAR,
                         translate=tuple(rng.integers(-3, 4, 2)))
    if rng.random() < .2:
        image = image.filter(ImageFilter.GaussianBlur(.65))
    pixels = np.asarray(image) + rng.normal(0, 2, rgb.shape)
    if rng.random() < .2:
        y, x = rng.integers(0, len(rgb) - 8, 2)
        pixels[y:y+8, x:x+8] = 128
    return np.clip(pixels, 0, 255).astype(np.uint8)


def normalized(rgb):
    return rgb.astype(np.float32) / 127.5 - 1
