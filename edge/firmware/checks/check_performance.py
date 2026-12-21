"""ESP-18 practice profiling over USB. No scene, network, journal write or reset."""
import argparse
from dataclasses import dataclass
import math
import statistics

from check_inference import reference, validate
from check_journal import command, connect, require, status, supported


@dataclass(frozen=True)
class Pool:
    before: int
    at_invoke: int
    minimum: int
    after: int
    largest_before: int
    largest_after: int

    @classmethod
    def parse(cls, text):
        values = [int(field) for field in text.split(",")]
        require(len(values) == 6, "Incomplete heap sample")
        pool = cls(*values)
        require(0 < pool.minimum <= min(pool.before, pool.at_invoke) and
                0 < pool.largest_before <= pool.before and
                0 < pool.largest_after <= pool.after, "Invalid heap sample")
        return pool

    def check_recovery(self, baseline, name):
        require(self.before == self.after == baseline.after and
                self.largest_before == self.largest_after == baseline.largest_after,
                f"{name} changed after warm-up: baseline {baseline}, observed {self}")


@dataclass(frozen=True)
class Sample:
    end: int
    total: int
    invoke: int
    arena: int
    stack: int
    ram: Pool
    psram: Pool


def parse(reply, mode, model, previous_end):
    source = "BARS" if mode == "BARS_HELD" else mode
    row = validate(reply, source, model, previous_end)
    start, frame, release, at, duration, end = (int(row[k]) for k in (
        "start_us", "frame_us", "release_us", "invoke_at_us", "invoke_us", "end_us"))
    require(previous_end < start and start + int(row["setup_us"]) + int(row["prepare_us"]) <= at
            and at + duration <= end, "Invalid timing or boot change")
    if mode == "BARS_HELD":
        require(start < frame < at and at + duration <= release < end,
                "Frame was not held through Invoke")
    elif mode == "BARS":
        require(start < frame < release < at, "Camera frame was not released before Invoke")
    else:
        require(frame == release == 0, "Unexpected camera activity for a fixture")
    ram, psram = Pool.parse(row["ram"]), Pool.parse(row["psram"])
    # PSRAM simultaneously holds the arena, the decoded QVGA pixels and the
    # bilinear resize workspace. Do not count the tensor arena a second time.
    require(psram.before - psram.at_invoke >= 96 * 1024 + 320 * 240 * 3 + 192 * 96 * 3,
            "Missing practice workspace")
    return Sample(end, end - start, duration, int(row["arena"]), int(row["stack_free"]), ram, psram)


def distribution(values):
    ordered = sorted(values)
    return (ordered[0], statistics.median(ordered),
            ordered[math.ceil(.95 * len(ordered)) - 1], ordered[-1])


def summarize(samples):
    print("Times in us (min, median, nearest-rank p95, max). Heap figures in bytes.")
    for mode, rows in samples.items():
        print(mode, len(rows), "invoke", distribution(s.invoke for s in rows),
              "total", distribution(s.total for s in rows),
              "arena_max", max(s.arena for s in rows), "stack_min", min(s.stack for s in rows))
        for name in ("ram", "psram"):
            heaps = [getattr(s, name) for s in rows]
            print(name, "min_free", min(h.minimum for h in heaps),
                  "max_draw", max(h.before - h.minimum for h in heaps),
                  "max_draw_at_invoke", max(h.before - h.at_invoke for h in heaps),
                  "final_free", heaps[-1].after, "final_largest", heaps[-1].largest_after)


def check(name, rounds):
    model = reference()
    modes = [*model["cases"], "BARS", "BARS_HELD"]
    samples = {mode: [] for mode in modes}
    end = 0
    with connect(name) as port:
        boot = command(port, "STATUS")
        require(supported(boot, 13) and boot.endswith("probe=disabled model=patch-v1 network=off"),
                "Use the offline profiling firmware")
        journal = status(port)
        require(command(port, "PEEK") == "QUEUE 0", "Finish pending USB replay first")
        for bad in ("MEASURE", "MEASURE FRAME", "MEASURE TARGET", "MEASURE BARS EXTRA",
                    "MEASURE UNASSESSABLE", "INFER BARS_HELD"):
            require(command(port, bad) == "REJECT", "Unexpected source accepted")
        for index in range(rounds + 1):
            # Alternate which camera path runs first, preserving both in every round.
            order = modes if index % 2 == 0 else modes[:-2] + modes[-2:][::-1]
            for mode in order:
                reply = command(port, f"MEASURE {mode}", timeout=10)
                print(index, mode, reply, flush=True)
                sample = parse(reply, mode, model, end)
                end = sample.end
                if index == 0:
                    baseline = sample
                    continue
                sample.ram.check_recovery(baseline.ram, "Internal heap")
                sample.psram.check_recovery(baseline.psram, "PSRAM")
                samples[mode].append(sample)
        require(command(port, "STATUS") == boot and status(port) == journal and
                command(port, "PEEK") == "QUEUE 0", "Board or journal changed")
    summarize(samples)
    print(f"PASS {rounds * len(modes)} measured calls after {len(modes)} warm-up calls")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("--rounds", type=int, default=25, help="Measured sets of seven calls (default 25)")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 1000:
        parser.error("Use 1 to 1000 rounds")
    check(args.port, args.rounds)
