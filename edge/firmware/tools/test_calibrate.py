import copy
import json
import math
import unittest
from pathlib import Path

from calibrate import replay, water_reading, power_report

ROOT = Path(__file__).resolve().parents[3]
TRACE = json.loads((ROOT / "edge/firmware/fixtures/calibration-demo.json").read_text())
WIRE = json.loads((ROOT / "contracts/fixtures/observations.json").read_text())


class CalibrationTests(unittest.TestCase):
    def test_raw_echoes_reproduce_shared_observations(self):
        report = replay(TRACE)
        self.assertEqual(report["source"], "synthetic")
        self.assertEqual((report["node_id"], report["dep"]), ("SIM-01", "DEMO-A"))
        self.assertEqual(len(report["observations"]), len(WIRE))
        for actual, expected in zip(report["observations"], WIRE):
            for key in ("id", "ts", "level_cm", "level_pct"):
                self.assertEqual(actual[key], expected[key])
            self.assertEqual("PROBE_INVALID" in actual["q"], "PROBE_INVALID" in expected["q"])

    def test_error_denominator_and_repeatability(self):
        metrics = replay(TRACE)["summary"]
        self.assertEqual((metrics["valid"], metrics["total"]), (5, 6))
        self.assertAlmostEqual(metrics["invalid_pct"], 100 / 6)
        self.assertAlmostEqual(metrics["bias_cm"], .1)
        self.assertAlmostEqual(metrics["mae_cm"], .5)
        self.assertAlmostEqual(metrics["rmse_cm"], math.sqrt(1.75 / 5))
        self.assertEqual(metrics["repeatability"], [
            {"surface": "still", "staff_cm": 12.5, "valid": 2, "sample_sd_cm": 0}
        ])
        missing = copy.deepcopy(TRACE)
        for r in missing["observations"]:
            r["echo_cm"] = [None] * 5
        result = replay(missing)["summary"]
        self.assertEqual(result["invalid_pct"], 100)
        self.assertIsNone(result["mae_cm"])

    def test_inclusive_blind_zone_limits_and_even_median(self):
        cfg = TRACE["geometry"]
        self.assertEqual(water_reading([25, 25, 25, None, 24], cfg)["level_pct"], 110)
        self.assertEqual(water_reading([450, 450, 450, 451, None], cfg)["level_cm"], -370)
        self.assertEqual(water_reading([25, 30, 40, 450, None], cfg)["distance_cm"], 35)
        self.assertEqual(water_reading([24, 451, None, 30, 31], cfg)["q"], ["PROBE_INVALID"])

    def test_phase_energy_includes_sleep(self):
        power = replay(TRACE)["power"]
        self.assertAlmostEqual(power["logged_j"], WIRE[0]["e_cycle_j"])
        self.assertAlmostEqual(power["phase_j"]["sleep"], 4.45)
        self.assertAlmostEqual(power["elapsed_s"], 900)
        self.assertAlmostEqual(power["logged_wh"], 23.1 / 3600)
        for start in (1900, 2100):
            log = copy.deepcopy(TRACE["power_log"])
            log["intervals"][1]["start_ms"] = start
            with self.assertRaisesRegex(ValueError, "gap, overlap"):
                power_report(log)

    def test_rejects_ambiguous_or_malformed_runs(self):
        for field, value in (("echo_cm", [20]*4), ("echo_cm", [True]*5),
                             ("staff_cm", float("nan")), ("ts", "2026-11-03T09:45:00")):
            trace = copy.deepcopy(TRACE)
            trace["observations"][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                replay(trace)
        trace = copy.deepcopy(TRACE)
        trace["observations"].append(trace["observations"][0])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            replay(trace)
        trace = copy.deepcopy(TRACE)
        trace["geometry"]["reference_cm"] = 0
        with self.assertRaisesRegex(ValueError, "positive reference"):
            replay(trace)

