"""Artificial inputs and exact INT8 outputs for comparing a board with the workstation."""

import hashlib
import zlib

import numpy as np
from PIL import Image

from frames import normalized
from prepare_manifest import CLASSES
from quantize import infer


COLORS = {"RED": (220, 35, 35), "GREEN": (35, 220, 35),
          "BLUE": (35, 35, 220), "GRAY": (128, 128, 128)}


def reference(rgb, size=96):
    # QVGA test image with a gradient. A different crop changes the input CRC.
    y, x = np.indices((240, 320))
    frame = (np.array(rgb) + ((x + 3*y) % 31 - 15)[:, :, None]).astype(np.uint8)
    crop = Image.fromarray(frame).crop((64, 24, 256, 216))
    return np.asarray(crop.resize((size, size), Image.Resampling.BILINEAR))


def vectors(data, size=96):
    frames = [reference(rgb, size) for rgb in COLORS.values()]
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
    return dict(quantized_rgb_hex=ramp[:256].hex(), model_sha256=hashlib.sha256(data).hexdigest(),
                bytes=len(data), class_order=list(CLASSES), **metadata, cases=cases)
