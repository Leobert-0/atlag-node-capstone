"""Check the two bench crops against training code or an attached OV2640 board."""
import argparse
import hashlib
import io
from pathlib import Path
import statistics
import sys
import tempfile
import zlib

from check_journal import command, connect, fields, require, status, supported

# Shared between the ML environment and the USB bench, which have separate dependencies.
# Source width, height, exclusive crop bounds, full 96x96x3 INT8 CRC32.
CASES = {
    "QVGA": (320, 240, (64, 24, 256, 216), "938fab26"),
    "VGA": (640, 480, (128, 48, 512, 432), "bd236a7b"),
}


def check_reference():
    import numpy as np
    from PIL import Image
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml"))
    from frames import crop, normalized

    with tempfile.TemporaryDirectory() as folder:
        for mode, (width, height, box, expected) in CASES.items():
            y, x = np.indices((height, width))
            rgb = np.stack([3*x + 5*y, x ^ y, x*y + 67], axis=2).astype(np.uint8)
            raw = io.BytesIO()
            Image.fromarray(rgb).save(raw, format="PNG")
            digest = hashlib.sha256(raw.getvalue()).hexdigest()
            (Path(folder) / digest).write_bytes(raw.getvalue())
            row = {"sha256": digest, "roi_version": mode}
            image = crop(row, Path(folder), {mode: box}, 96)
            scaled = normalized(np.asarray(image)) / (1 / 128)
            tensor = np.rint(scaled).clip(-128, 127).astype(np.int8)
            crc = f"{zlib.crc32(tensor.tobytes()):08x}"
            require(tensor.shape == (96, 96, 3) and crc == expected,
                    f"{mode} training reference changed to {crc}")
            print(mode, "training reference PASS", crc)


def validate(reply, mode, previous_end):
    width, height, _, expected = CASES[mode]
    row = fields(reply, "PROFILE")
    require((int(row["width"]), int(row["height"])) == (width, height), "Wrong resolution")
    require(row["bars"] == "76325410", "Unexpected RGB bar order or missing pattern")
    require(row["tensor"] == "27648" and row["reference"] == expected, "INT8 mismatch")
    start, frame, end, decode, prepare, jpeg, free = (
        int(row[key]) for key in ("start_us", "frame_us", "end_us", "decode_us",
                                  "prepare_us", "jpeg", "free_psram"))
    require(previous_end < start <= frame < end and decode > 0 and prepare > 0
            and decode + prepare <= end - frame, "Unexpected camera timing or reset")
    require(jpeg > 0 and 0 < free < 8388608, "Invalid JPEG length or PSRAM reading")
    return end, (jpeg, decode, prepare, end - start, free)


def check_board(name):
    samples = {mode: [] for mode in CASES}
    with connect(name) as port:
        boot = command(port, "STATUS")
        require(supported(boot, 10) and "model=none network=off" in boot, "Use 0.10 or 0.11 bench")
        before = status(port)
        for invalid in ("PROFILE", "PROFILE UXGA", "PROFILE VGA EXTRA"):
            require(command(port, invalid) == "REJECT", "Invalid profile command accepted")
        end = 0
        for _ in range(5):
            for mode in CASES:
                reply = command(port, f"PROFILE {mode}", timeout=10)
                end, sample = validate(reply, mode, end)
                samples[mode].append(sample)
                print(reply, flush=True)
        require(status(port) == before and command(port, "STATUS") == boot, "Board state changed")
    for mode, rows in samples.items():
        print(mode, len(rows), "PASS (min / median / max)")
        for label, values in zip(("jpeg", "decode_us", "prepare_us", "total_us", "free_psram"),
                                 zip(*rows), strict=True):
            print(label, min(values), statistics.median(values), max(values))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--reference", action="store_true", help="Use the edge/ml environment")
    source.add_argument("port", nargs="?", help="USB-UART port for the bench environment")
    args = parser.parse_args()
    if args.reference:
        check_reference()
    else:
        check_board(args.port)
