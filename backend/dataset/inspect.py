"""Decode one bounded upload, producing an upright, metadata-free review preview."""

import base64
import io
import json
import sys

from PIL import Image, ImageOps, ImageStat


def inspect(raw, box):
    with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG")) as source:
        if source.width * source.height > 32_000_000 or getattr(source, "n_frames", 1) != 1:
            raise ValueError("Expected one frame up to 32 megapixels")
        if "A" in source.getbands() or "transparency" in source.info:
            raise ValueError("Use an opaque photo")
        frame = ImageOps.exif_transpose(source).convert("RGB")
    left, top, right, bottom = box or [0, 0, *frame.size]
    if not (0 <= left < right <= frame.width and 0 <= top < bottom <= frame.height):
        raise ValueError("Crop outside the upright image")
    region = frame.crop((left, top, right, bottom))
    grey = region.convert("L")
    stats = ImageStat.Stat(grey)
    flags = []
    if stats.mean[0] < 35:
        flags.append("Dark")
    if stats.mean[0] > 225:
        flags.append("Bright")
    if stats.stddev[0] < 12:
        flags.append("Low contrast")
    # Difference hash suggests candidates for human comparison, never a class.
    small = grey.resize((9, 8), Image.Resampling.LANCZOS)
    bits = "".join(str(int(small.getpixel((x, y)) > small.getpixel((x+1, y))))
                   for y in range(8) for x in range(8))
    region.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    output = io.BytesIO()
    region.save(output, format="JPEG", quality=91)
    return {"box": [left, top, right, bottom], "size": frame.size, "flags": flags,
            "signature": bits, "preview": base64.b64encode(output.getvalue()).decode("ascii")}


if __name__ == "__main__":
    try:
        print(json.dumps(inspect(sys.stdin.buffer.read(), json.loads(sys.argv[1]))))
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        sys.exit(2)
