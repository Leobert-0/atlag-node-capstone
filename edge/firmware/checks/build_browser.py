"""Rebuild or verify the dashboard's small, self-contained firmware test module."""

import argparse
import subprocess
import tempfile
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zig", nargs="?", default="zig")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    firmware = Path(__file__).resolve().parents[1]
    asset = firmware.parents[1] / "dashboard" / "src" / "monitor.wasm"
    # Keep the linker output on the same Windows volume as the project.
    with tempfile.TemporaryDirectory(dir=firmware) as directory:
        output = Path(directory) / asset.name
        subprocess.run([args.zig, "c++", "-target", "wasm32-wasi", "-std=c++17", "-fno-exceptions",
                        "-fno-rtti", "-Oz", "-s", "-mexec-model=reactor", str(firmware / "checks/simulator.cpp"),
                        str(firmware / "core/monitor.cpp"), "-o", str(output)], check=True)
        if args.check:
            if asset.read_bytes() != output.read_bytes():
                parser.exit(1, "Rebuild monitor.wasm with Zig 0.14.1 and rerun the simulator checks.\n")
            print("Simulator matches the compiled firmware adapter.")
        else:
            asset.write_bytes(output.read_bytes())


if __name__ == "__main__":
    main()
