"""Turn crops and model scores into the decisions that evaluation counts."""

import numpy as np

from prepare_manifest import CLASSES


def grayscale(rgb):
    red, green, blue = np.moveaxis(rgb.astype(np.int64), -1, 0)
    return (299 * red + 587 * green + 114 * blue + 500) // 1000


def rejected(rgb, gate):
    """Check exposure on the resized crop, the same pixels that enter the model."""
    if gate is None:
        return False
    grey = grayscale(rgb)
    return not gate["min_mean"] <= grey.mean() <= gate["max_mean"] or grey.std() < gate["min_stddev"]


def parse_gate(text):
    low, high, spread = map(float, text.split(","))
    if not 0 <= low < high <= 255 or not np.isfinite(spread) or spread < 0:
        raise ValueError("Expected minimum mean, maximum mean and minimum deviation")
    return {"min_mean": low, "max_mean": high, "min_stddev": spread}


def decide(rows, crops, scores, cutoff, gate=None):
    if not np.isfinite(scores).all():
        raise ValueError("Invalid model outputs")
    decisions = {}
    for row, rgb, values in zip(rows, crops, scores, strict=True):
        if rejected(rgb, gate):
            decisions[row["image_id"]] = "QUALITY_REJECT"
        else:
            decisions[row["image_id"]] = CLASSES[int(np.argmax(values))] if max(values) >= cutoff else "LOW_CONF"
    return decisions
