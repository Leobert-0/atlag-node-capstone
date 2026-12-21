"""Embed only the pinned artificial-patch fixture. No TensorFlow at firmware build time."""
import hashlib
import json
from pathlib import Path
import sys
import zlib


def generate(directory):
    data = (directory / "patch-v1.tflite").read_bytes()
    report = json.loads((directory / "patch-v1.json").read_bytes())
    sha = hashlib.sha256(data).hexdigest()
    if len(data) != report["bytes"] or sha != report["model_sha256"]:
        raise ValueError("Practice model bytes changed")
    if (report["scope"] != "synthetic-only" or report["version"] != "patch-v1"
            or report["class_order"] != ["CLEAR", "PARTIAL", "SEVERE"]
            or report["operators"] != ["CONV_2D", "FULLY_CONNECTED", "MEAN", "SOFTMAX"]
            or report["output_kind"] != "softmax" or report["cutoff"] != .60):
        raise ValueError("Unexpected practice model metadata")
    lut = bytes.fromhex(report["quantized_rgb_hex"])
    if len(lut) != 256 or f"{zlib.crc32(lut * 108):08x}" != report["cases"]["RAMP"]["input_crc"]:
        raise ValueError("Quantization lookup differs from reference ramp")
    yield f'constexpr char digest[] = "{sha}";'
    yield "alignas(16) constexpr uint8_t model_bytes[] = {"
    for i in range(0, len(data), 32):
        yield ",".join(map(str, data[i:i+32])) + ","
    yield "};"
    yield "constexpr int8_t quantize[] = {" + ",".join(str(i if i < 128 else i-256) for i in lut) + "};"


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    Path(sys.argv[1]).write_text("\n".join(generate(root / "fixtures")) + "\n", encoding="ascii")
