"""Compile and exercise the portable firmware core using a host C++17 compiler."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

FIRMWARE = Path(__file__).resolve().parents[1]
GOLDEN = FIRMWARE.parents[1] / "contracts/fixtures/observations.json"


class RuleReplay(unittest.TestCase):
    def replay(self, lines, *args):
        completed = subprocess.run([str(self.executable), *args], input="\n".join(lines) + "\n",
                                   capture_output=True, text=True, check=True)
        rows = [row.split() for row in completed.stdout.splitlines()]
        self.assertEqual(len(lines), len(rows))
        return rows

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

