"""Compile and exercise the portable firmware core using a host C++17 compiler."""
import argparse
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

FIRMWARE = Path(__file__).resolve().parents[1]
GOLDEN = FIRMWARE.parents[1] / "contracts/fixtures/observations.json"
sys.path.insert(0, str(FIRMWARE / "tools"))
from outbox import Frame, Outbox


class RuleReplay(unittest.TestCase):
    def replay(self, lines, *args, micros=False):
        if micros:
            args = ("--us", *args)
        completed = subprocess.run([str(self.executable), *args], input="\n".join(lines) + "\n",
                                   capture_output=True, text=True, check=True)
        rows = [row.split() for row in completed.stdout.splitlines()]
        self.assertEqual(len(lines), len(rows))
        return rows

    def test_measured_wake_offsets(self):
        # 2026-12-18 FR-01 USB starts rounded from elapsed seconds in the QA log.
        measured = (0, 895, 1793, 2692)
        ideal = (0, 900, 1800, 2700)
        missing = ["UNDETERMINED", "-", "-"]
        normal = ["NORMAL", "-", "0"]
        for offsets in (measured, ideal):
            lines = [f"{ts} 12 CLEAR 3.92 0 0.91" for ts in offsets]
            expected = missing if offsets == measured else normal
            self.assertEqual([r[:3] for r in self.replay(lines)], [missing] + [expected] * 3)
            self.assertEqual([r[:3] for r in self.replay(lines, "DRIFT")], [missing] + [normal] * 3)

    def test_drift_timestamp_precision(self):
        # First 0.4.0-bench interval. A whole-second timestamp can hide a boundary
        # crossing. Compare two encodings with a synthetic +1 cm rise below 50%.
        elapsed = 893.615
        for ts, expected in [(int(elapsed), ["UNDETERMINED", "-", "-"]),
                             (round(elapsed), ["WARNING", "WARNING", "1"])]:
            rows = self.replay(["0 12 CLEAR 4 0", f"{ts} 13 CLEAR 4 0"], "DRIFT")
            self.assertEqual(rows[-1][:3], expected)

    def test_power_on_camera_windows(self):
        # 2026-12-21 ESP-03. Elapsed microseconds per clock, never mixed across boots.
        unknown = ["UNDETERMINED", "-", "-"]
        supported = [unknown, ["WARNING", "WARNING", "1"], ["NORMAL", "WARNING", "-1"]]
        for clock, times, drift in [
            ("full RTC", (0, 900_003_647, 1_800_010_830), supported),
            ("full USB", (0, 896_977_989, 1_795_012_603), supported),
            ("short RTC", (0, 8_010_218, 16_010_097), [unknown] * 3),
            ("short USB", (0, 7_988_267, 15_970_574), [unknown] * 3),
        ]:
            lines = [f"{ts} {level} CLEAR 3.92 0 0.91" for ts, level in zip(times, (12, 13, 12))]
            for mode, expected in [((), [unknown] * 3), (("DRIFT",), drift)]:
                with self.subTest(clock=clock, mode=mode):
                    rows = self.replay(lines, *mode, micros=True)
                    self.assertEqual([row[:3] for row in rows], expected)

    def test_drift_limits_and_validity(self):
        for gap, delta in [(893, "-"), (894, "-2"), (906, "-2"), (907, "-"), (1800, "-")]:
            with self.subTest(gap=gap):
                result = self.replay(["0 14 CLEAR 4 0", f"{gap} 12 CLEAR 4 0"], "DRIFT")
                self.assertEqual(result[-1][2], delta)
        for history, delta in [
            ([(8, 9), (11, 12)], "1"),   # Closest to second 10 wins.
            ([(9, 9), (11, 12)], "-"),   # Equidistant.
            ([(9, 9), (10, 14), (11, 12)], "-1"),
            ([(9, 9), (10, "-")], "-"),  # Exact probe fault takes priority.
            ([(8, 9), (11, "-")], "-"),
            ([(-1, 10)], "-"),
        ]:
            lines = [f"{ts} {cm} CLEAR 4 0" for ts, cm in history]
            row = self.replay(lines + ["910 13 CLEAR 4 0"], "DRIFT")[-1]
            self.assertEqual(row[2], delta)
            if delta == "-":
                self.assertEqual(row[0], "UNDETERMINED")
        self.assertEqual(self.replay(["0 10 CLEAR 4 0", "895 - CLEAR 4 0"], "DRIFT")[-1][2], "-")
        self.assertEqual(self.replay(["0 10 CLEAR 4 0", "907 40 - 4 1"], "DRIFT")[-1][:3],
                         ["CRITICAL", "CRITICAL", "-"])

    def test_subsecond_baselines(self):
        start = 1_800_000_000_987_654
        for gap in (893_615_000, 893_999_999, 894_000_000, 899_999_999, 900_000_000,
                    900_000_001, 906_000_000, 906_000_001):
            lines = [f"{start} 12 CLEAR 4 0", f"{start + gap} 13 CLEAR 4 0"]
            for settings, tolerance in [((), 0), (("DRIFT",), 6_000_000)]:
                with self.subTest(gap=gap, tolerance=tolerance):
                    row = self.replay(lines, *settings, micros=True)[-1]
                    expected = ["WARNING", "WARNING", "1"] if abs(gap - 900_000_000) <= tolerance else [
                        "UNDETERMINED", "-", "-"]
                    self.assertEqual(row[:3], expected)

    def test_subsecond_order_and_recovery(self):
        rows = self.replay(["0 11 CLEAR 4 0", "1 12 CLEAR 4 0", "1 14 CLEAR 4 0",
                            "0 11 CLEAR 4 0", "900000001 12 CLEAR 4 0"], "DRIFT", micros=True)
        self.assertEqual(rows[2:4], [["REJECT"], ["REJECT"]])
        self.assertEqual(rows[-1][:3], ["NORMAL", "-", "0"])
        for end, held in [(2_700_000_000, "CRITICAL"), (2_700_000_001, "-")]:
            lines = ["0 40 - 4 1", "900000001 12 CLEAR 4 0", "1800000001 12 CLEAR 4 0",
                     f"{end} 12 CLEAR 4 0"]
            self.assertEqual(self.replay(lines, "DRIFT", micros=True)[-1][:3], ["NORMAL", held, "0"])
        # Whole seconds that overflow uint64 microseconds must not alter history.
        rows = self.replay(["0 12 CLEAR 4 0", "18446744073710 12 CLEAR 4 0", "900 12 CLEAR 4 0"])
        self.assertEqual(rows[1], ["REJECT"])
        self.assertEqual(rows[2][:3], ["NORMAL", "-", "0"])

    def test_drift_adjacent_windows_and_hold(self):
        for middle, end, expected in [
            (894, 1800, "CRITICAL"), (906, 1806, "CRITICAL"),
            (893, 1794, "WARNING"), (894, 1801, "WARNING"),
            (894, 1788, "WARNING"), (906, 1812, "WARNING"),
        ]:
            with self.subTest(middle=middle, end=end):
                lines = ["0 25 SEVERE 4 0", f"{middle} 27 SEVERE 4 0", f"{end} 29 SEVERE 4 0"]
                self.assertEqual(self.replay(lines, "DRIFT")[-1][0], expected)
        # Accepting a near baseline must never shorten the actual recovery hold.
        for end, held in [(2693, "CRITICAL"), (2694, "-")]:
            lines = ["0 40 - 4 1", "894 12 CLEAR 4 0", "1794 12 CLEAR 4 0", f"{end} 12 CLEAR 4 0"]
            self.assertEqual(self.replay(lines, "DRIFT")[-1][:3], ["NORMAL", held, "0"])

    def test_shared_wire_observations(self):
        records = json.loads(GOLDEN.read_text())
        inputs = []
        for r in records:
            ts = int(datetime.fromisoformat(r["ts"]).timestamp())
            level = r["level_cm"] if r["level_cm"] is not None else "-"
            inputs.append(f"{ts} {level} {r['blockage'] or '-'} {r['batt_v']} {int('CAM_FAULT' in r['q'])} {r['conf'] or 0}")
        for r, (state, alert, rate, interval, degraded, delivery) in zip(records, self.replay(inputs)):
            with self.subTest(record=r["id"]):
                self.assertEqual((state, alert, int(interval), degraded == "yes", delivery),
                                 (r["state"], r["alert"] or "-", r["next_min"], r["degraded"], "send"))
                self.assertEqual(None if rate == "-" else float(rate), r["rate_cm15"])

    def test_continuous_simulation_and_wrap(self):
        golden = json.loads(GOLDEN.read_text())
        tail = json.loads(GOLDEN.with_name("replay-tail.json").read_text())
        for usable in [False, True]:
            records = [r.copy() for r in golden]
            if usable:
                for r, blockage in zip(records[2:4], ["PARTIAL", "SEVERE"]):
                    r.update(blockage=blockage, conf=.91)
            for cm, blockage, rate, state, alert, minutes in tail:
                records.append(dict(level_cm=cm, blockage=blockage, rate_cm15=rate,
                                    state=state, alert=alert, next_min=minutes, batt_v=3.92, conf=.91))
            trace = records + records[2:]
            lines, ts = [], 0
            for r in trace:
                level = r["level_cm"] if r["level_cm"] is not None else "-"
                lines.append(f"{ts} {level} {r['blockage'] or '-'} {r['batt_v']} 0 {r['conf'] or 0}")
                ts += r["next_min"] * 60
            for expected, actual in zip(trace, self.replay(lines)):
                state, alert, rate, interval, degraded, delivery = actual
                self.assertEqual((state, alert, None if rate == "-" else float(rate), int(interval),
                                  degraded == "yes", delivery),
                                 (expected["state"], expected["alert"] or "-", expected["rate_cm15"],
                                  expected["next_min"], expected.get("degraded", False), "send"))

    def test_severe_requires_both_nonoverlapping_windows(self):
        lines = [f"{minute*60} {25+2*minute/15} SEVERE 4 0" for minute in range(0, 31, 5)]
        states = [row[0] for row in self.replay(lines)]
        self.assertEqual(states, ["WARNING"] * 6 + ["CRITICAL"])
        for replacement in ["900 - SEVERE 4 0", "900 27 - 4 0", "900 24 SEVERE 4 0"]:
            changed = lines.copy()
            changed[3] = replacement
            self.assertEqual(self.replay(changed)[-1][0], "WARNING")
        self.assertEqual(self.replay(lines[:-1] + ["1800 29 - 4 0"])[-1][0], "WARNING")
        self.assertEqual(self.replay(lines[:-1] + ["1800 29 SEVERE 4 0 .59"])[-1][0], "WARNING")
        self.assertEqual(self.replay(lines[:-1] + ["1800 29 SEVERE 4 0 .60"])[-1][0], "CRITICAL")

    def test_level_change_and_class_boundaries(self):
        cases = [(24.05, 24.95, "CLEAR", "NORMAL"), (24.05, 24.95, "PARTIAL", "MAINTENANCE_ALERT"),
                 (24.05, 24.95, "SEVERE", "MAINTENANCE_ALERT"), (25, 25, "-", "WARNING"),
                 (10, 11, "CLEAR", "WARNING"), (12, 12, "-", "UNDETERMINED")]
        for start, finish, label, state in cases:
            with self.subTest(case=(start, finish, label)):
                self.assertEqual(self.replay([f"0 {start} CLEAR 4 0", f"900 {finish} {label} 4 0"])[1][0], state)
        self.assertEqual(self.replay(["0 40 - 4 1"])[0][:4], ["CRITICAL", "CRITICAL", "-", "2"])
        self.assertEqual(self.replay(["0 30 - 4 1"], "65")[0][0], "UNDETERMINED")

    def test_recovery_requires_elapsed_valid_support(self):
        lines = ["0 26 CLEAR 4 0", "900 20 CLEAR 4 0", "1800 20 - 4 1", "2700 20 CLEAR 4 0"]
        self.assertEqual([r[1] for r in self.replay(lines)], ["WARNING", "WARNING", "WARNING", "-"])
        self.assertEqual(self.replay(lines[:2] + ["1800 25 CLEAR 4 0", "2700 20 CLEAR 4 0"])[-1][1], "WARNING")

    def test_power_and_night_policy(self):
        lines = ["0 12 CLEAR 3.7 0", "900 12 CLEAR 3.65 0", "1800 12 CLEAR 3.65 0",
                 "2700 40 - 3.6 1", "3000 40 - 3.59 1", "3300 40 - - 1"]
        rows = self.replay(lines)
        self.assertEqual([r[-1] for r in rows], ["send","buffer","send","send","buffer","unknown"])
        self.assertEqual([r[3:5] for r in rows[3:5]], [["5","yes"],["5","yes"]])
        self.assertEqual(rows[0][4], "no")
        self.assertEqual(rows[-1][:2], ["CRITICAL","CRITICAL"])
        dark = self.replay(["0 12 PARTIAL 4 0","900 12 PARTIAL 4 0","1200 12 - 4 1","2100 25 - 4 1"])
        self.assertEqual(dark[2][:4], ["UNDETERMINED","MAINTENANCE_ALERT","-","15"])
        self.assertEqual(dark[3][:4], ["WARNING","WARNING","13","5"])

    def test_power_recovery_with_workstation_outbox(self):
        trace = json.loads((FIRMWARE / "fixtures/power-recovery.json").read_text())
        lines = [f"{r['minute'] * 60} {r['level_cm']} CLEAR {r['batt_v']} 0 0.91" for r in trace]
        decisions = self.replay(lines)
        template = json.loads(GOLDEN.read_text())[0]
        del template["id"]
        start = datetime.fromisoformat(template["ts"])
        jpeg = (FIRMWARE.parents[1] / "dashboard/public/evidence-demo.jpg").read_bytes()
        sent, expected = [], []

        def send(part, budget):
            sent.append(part)
            return 200, part.acknowledgement()

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "power.db"
            minute = 0
            for step, decision in zip(trace, decisions, strict=True):
                state, alert, rate, interval, degraded, delivery = decision
                self.assertEqual(minute, step["minute"])
                self.assertEqual((state, alert, int(interval), degraded),
                                 (step["state"], step["alert"] or "-", step["next_min"],
                                  "yes" if step["batt_v"] < 3.70 else "no"))
                stamp = (start + timedelta(minutes=minute)).isoformat()
                sample = dict(template, ts=stamp, state=state, alert=None if alert == "-" else alert,
                              level_cm=step["level_cm"], level_pct=2 * step["level_cm"],
                              rate_cm15=None if rate == "-" else float(rate), q=["NO_HISTORY"] if rate == "-" else [],
                              next_min=int(interval), batt_v=step["batt_v"], degraded=degraded == "yes")
                # Reopen each cycle to exercise durable storage between send opportunities.
                queue = Outbox(path, template["node_id"], 128_000)
                try:
                    record_id, _ = queue.capture(sample, Frame(jpeg, stamp))
                    expected.append(dict(sample, id=record_id))
                    before = len(sent)
                    queue.replay(delivery, send)
                    if step["queued"]:
                        self.assertEqual(len(sent), before, f"Unexpected send at minute {minute}")
                    actual = [json.loads(p.body) for p in sent if p.part == "telemetry"]
                    self.assertEqual(actual, expected[:len(expected) - step["queued"]], f"Minute {minute}")
                    if minute == 75:
                        self.assertEqual([(p.id, p.reason, p.captured_at, p.body == jpeg)
                                          for p in sent if p.part == "evidence"],
                                         [(expected[4]["id"], "NEW_ALERT", expected[4]["ts"], True),
                                          (expected[5]["id"], "ESCALATION", expected[5]["ts"], True)])
                finally:
                    queue.close()
                minute += int(interval)

    def test_unknown_power_and_rejected_sample_preserve_deferred_alert(self):
        rows = self.replay(["0 40 CLEAR - 0", "300 40 CLEAR 3.59 0", "300 40 CLEAR 3.92 0",
                            "900 12 CLEAR 3.65 0", "1800 12 CLEAR 3.65 0", "2700 12 CLEAR 3.65 0"])
        self.assertEqual(rows[0], ["CRITICAL", "CRITICAL", "-", "2", "-", "unknown"])
        self.assertEqual(rows[1][-3:], ["5", "yes", "buffer"])
        self.assertEqual(rows[2], ["REJECT"])
        self.assertEqual(rows[3], ["NORMAL", "CRITICAL", "-28", "15", "yes", "send"])
        self.assertEqual([row[-1] for row in rows[4:]], ["buffer", "send"])

    def test_clock_gaps_and_rejected_samples(self):
        rows = self.replay(["120 12 CLEAR 4 0","240 13 CLEAR 4 0","240 40 CLEAR 4 0",
                            "0 40 CLEAR 4 0","-1 40 - 4 1","1140 13 CLEAR 4 0"])
        self.assertEqual(rows[1][2], "-")
        self.assertEqual(rows[2:4], [["REJECT"], ["REJECT"]])
        self.assertEqual(rows[4][:3], ["CRITICAL","CRITICAL","-"])
        self.assertEqual(rows[5][:3], ["NORMAL","CRITICAL","0"])
        self.assertEqual(self.replay(["1140 13 CLEAR 4 0"])[0][:3], ["UNDETERMINED","-","-"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("compiler", nargs="+", help="C++ driver, e.g. clang++ or zig c++")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as build:
        executable = Path(build) / ("replay.exe" if os.name == "nt" else "replay")
        subprocess.run([*args.compiler, "-std=c++17", "-Wall", "-Wextra", "-Werror",
                        str(FIRMWARE / "core/monitor.cpp"), str(FIRMWARE / "checks/replay_main.cpp"),
                        "-o", str(executable)], check=True)
        RuleReplay.executable = executable
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(RuleReplay)
        success = unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful()
    raise SystemExit(0 if success else 1)

