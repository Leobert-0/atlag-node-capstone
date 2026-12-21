"""ESP-17 synthetic-only CNN. No data files, site labels or release candidate."""
import argparse
import hashlib
import json
from pathlib import Path
import zlib

import numpy as np
from PIL import Image
import tensorflow as tf

from frames import normalized
from prepare_manifest import CLASSES
from quantize import convert, infer
from train import candidate


FIXTURES = Path(__file__).resolve().parents[1] / "firmware" / "fixtures"
COLORS = {"RED": (220, 35, 35), "GREEN": (35, 220, 35),
          "BLUE": (35, 35, 220), "GRAY": (128, 128, 128)}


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


def reference(rgb):
    # QVGA test image with a gradient. A different crop changes the input CRC.
    y, x = np.indices((240, 320))
    frame = (np.array(rgb) + ((x + 3*y) % 31 - 15)[:, :, None]).astype(np.uint8)
    crop = Image.fromarray(frame).crop((64, 24, 256, 216))
    return np.asarray(crop.resize((96, 96), Image.Resampling.BILINEAR))


def describe(data):
    frames = [reference(rgb) for rgb in COLORS.values()]
    scores, ramp, metadata = infer(data, frames)
    source, target = metadata["input"], metadata["output"]
    raw = np.rint(scores / target["scale"] + target["zero_point"]).astype(int)
    cases = {}
    for (name, rgb), frame, values in zip(COLORS.items(), frames, raw, strict=True):
        scaled = normalized(frame) / source["scale"] + source["zero_point"]
        tensor = np.rint(scaled).clip(-128, 127).astype(np.int8)
        cases[name] = dict(rgb=list(rgb), input_crc=f"{zlib.crc32(tensor.tobytes()):08x}",
                           output=values.tolist())
    cases["RAMP"] = dict(input_crc=f"{zlib.crc32(ramp):08x}", output=metadata.pop("ramp_output_int8"))
    # One complete period maps every possible RGB byte using the exported
    # scale, zero point and workstation rounding, including half-way values.
    return dict(version="patch-v1", scope="synthetic-only", seed=17, training_patches=24,
                quantized_rgb_hex=ramp[:256].hex(),
                model_sha256=hashlib.sha256(data).hexdigest(), bytes=len(data),
                class_order=list(CLASSES), cutoff=0.60, output_kind="softmax", **metadata, cases=cases)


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
