"""ESP-17 synthetic-only CNN. No data files, site labels or release candidate."""
import argparse
import json
from pathlib import Path

import numpy as np
import tensorflow as tf

from frames import normalized
from parity import vectors
from quantize import convert
from train import candidate


FIXTURES = Path(__file__).resolve().parents[1] / "firmware" / "fixtures"


def train_patches():
    tf.keras.utils.set_random_seed(17)
    tf.config.experimental.enable_op_determinism()
    rng = np.random.default_rng(17)
    labels = np.tile(np.arange(3), 8)
    colors = rng.integers(0, 70, size=(len(labels), 3))
    colors[np.arange(len(labels)), labels] = rng.integers(190, 256, size=len(labels))
    colors[:3] = np.eye(3, dtype=int) * 255
    patches = np.broadcast_to(colors[:, None, None, :], (len(labels), 96, 96, 3)).astype(np.uint8)
    model, _ = candidate("cnn", 96, False)
    model.compile(optimizer=tf.keras.optimizers.Adam(.003), loss="sparse_categorical_crossentropy")
    for _ in range(12):
        model.train_on_batch(normalized(patches), labels)
    return convert(model, patches)


def describe(data):
    return dict(version="patch-v1", scope="synthetic-only", seed=17, training_patches=24,
                cutoff=0.60, output_kind="softmax", **vectors(data))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="Train in memory and write into a new directory")
    args = parser.parse_args()
    directory = args.export or FIXTURES
    model = directory / "patch-v1.tflite"
    report = directory / "patch-v1.json"
    if args.export:
        data = train_patches()
        metadata = describe(data)
        directory.mkdir(parents=True, exist_ok=False)
        model.write_bytes(data)
        report.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    elif describe(model.read_bytes()) != json.loads(report.read_bytes()):
        raise SystemExit("Practice model or workstation vectors do not match the fixture")
    print("Synthetic practice reference OK", report)
