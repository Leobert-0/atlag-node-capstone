import json
import unittest
from pathlib import Path

from solar import replay


class SolarTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "fixtures" / "solar-demo.json"
        self.trial = json.loads(path.read_text())

    def test_separate_meter_totals_include_interruption(self):
        report = replay(self.trial)
        self.assertEqual(report["source"], "synthetic")
        for key in ("panel", "charger", "battery"):
            self.assertEqual(report["configuration"][key], self.trial[key])
        self.assertEqual(report["load"]["elapsed_s"], 900)
        self.assertAlmostEqual(report["load"]["logged_j"], 23.55)
        self.assertEqual(report["panel"]["by_sun_j"], {"bright": 300, "shade": 6, "dark": 0})
        self.assertAlmostEqual(report["panel"]["logged_wh"], 306 / 3600)
        self.assertEqual(report["monitoring_s"], {"normal": 300, "degraded": 300, "interrupted": 300})
        self.assertEqual(report["pack"]["in_j"], 235)
        self.assertAlmostEqual(report["pack"]["out_j"], 12.9)
        self.assertAlmostEqual(report["pack"]["net_wh"], 222.1 / 3600)

    def test_sun_during_discharge(self):
        self.trial["intervals"] = self.trial["intervals"][:1]
        report = replay(self.trial)
        self.assertEqual(report["panel"]["logged_j"], 10)
        self.assertAlmostEqual(report["pack"]["net_wh"], -12 / 3600)

    def test_missing_pack_meter_is_unknown_even_in_sun(self):
        self.trial["intervals"][1]["mean_pack_mw"] = None
        report = replay(self.trial)
        self.assertEqual(report["pack_unknown_s"], 290)
        self.assertIsNone(report["pack"])
        self.assertEqual(report["panel"]["logged_j"], 306)

    def test_reject_incomplete_or_invalid_intervals(self):
        row = self.trial["intervals"][1]
        for key, value in (("start_ms", 9999), ("start_ms", 10001), ("mean_panel_mw", None),
                           ("mean_panel_mw", -1), ("mean_pack_mw", True), ("sun", " "),
                           ("monitoring", "unknown"), ("mean_load_mw", float("nan"))):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                self.trial["intervals"][1] = {**row, key: value}
                replay(self.trial)
