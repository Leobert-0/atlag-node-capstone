"""Host controls for malformed or contradictory ESP-19 bench replies."""
import unittest

from check_fusion import C, QUICK, Step, reference, traces, validate


class FusionChecks(unittest.TestCase):
    def setUp(self):
        self.model = reference()
        self.red = (
            "FUSION inputs=synthetic cycle=0 t_s=900 source=RED quality=OK class=CLEAR "
            "frame_us=0 invoke_us=10233 input=3ff2ab59 output=123,-124,-127 score256=251 "
            "probe=OK level_cm=12 level_pct=24 delta_cm15=0 state=NORMAL alert=- next_min=15")

    def test_trace_changes_require_exact_15_minute_pairs(self):
        for title, steps in traces():
            levels = {}
            for step in steps:
                with self.subTest(trace=title, time=step.sec):
                    if step.sec is None:
                        self.assertIsNone(step.delta)
                        continue
                    baseline = levels.get(step.sec - 900)
                    if baseline is None or step.cm is None:
                        self.assertIsNone(step.delta)
                    else:
                        self.assertAlmostEqual(step.delta, step.cm - baseline)
                    levels[step.sec] = step.cm

    def test_decision_and_measurement_are_independent(self):
        validate(self.red, QUICK[1], self.model)
        for bad in ("inputs=live", "cycle=2", "t_s=901", "level_pct=12", "level_cm=13",
                    "delta_cm15=1", "probe=INVALID", "state=WARNING", "alert=WARNING",
                    "next_min=5", "score256=250", "class=SEVERE", "output=123,-123,-127",
                    "input=00000000", "invoke_us=0", "frame_us=10"):
            key = bad.split("=")[0] + "="
            old = next(field for field in self.red.split() if field.startswith(key))
            with self.subTest(field=bad), self.assertRaises(RuntimeError):
                validate(self.red.replace(old, bad), QUICK[1], self.model)

    def test_rejected_frame_cannot_fabricate_a_class(self):
        dark = (
            "FUSION inputs=synthetic cycle=6 t_s=2520 source=DARK quality=DARK class=- "
            "frame_us=0 invoke_us=0 input=- output=- score256=- probe=OK level_cm=12 "
            "level_pct=24 delta_cm15=- state=UNDETERMINED alert=CRITICAL next_min=2")
        validate(dark, QUICK[-1], self.model, 6)
        for old, new in (("class=-", "class=CLEAR"), ("invoke_us=0", "invoke_us=20"),
                         ("alert=CRITICAL", "alert=-"), ("score256=-", "score256=235")):
            with self.subTest(key=old), self.assertRaises(RuntimeError):
                validate(dark.replace(old, new), QUICK[-1], self.model, 6)

    def test_camera_freshness_and_low_confidence(self):
        bars = (
            "FUSION inputs=synthetic cycle=0 t_s=0 source=BARS quality=LOW_CONF class=- "
            "frame_us=305 invoke_us=10000 input=12345678 output=12,-37,-103 score256=140 "
            "probe=OK level_cm=40 level_pct=80 delta_cm15=- state=CRITICAL alert=CRITICAL next_min=2")
        step = Step(0, "BARS", 40, None, C, C, 2)
        self.assertEqual(validate(bars, step, self.model, previous_frame=304), 305)
        with self.assertRaises(RuntimeError):
            validate(bars, step, self.model, previous_frame=305)
        with self.assertRaises(RuntimeError):
            validate(bars.replace("class=-", "class=CLEAR"), step, self.model)

    def test_invalid_probe_has_no_level(self):
        missing = (
            "FUSION inputs=synthetic cycle=0 t_s=1320 source=FAULT quality=CAMERA_FAULT class=- "
            "frame_us=0 invoke_us=0 input=- output=- score256=- probe=INVALID level_cm=- "
            "level_pct=- delta_cm15=- state=UNDETERMINED alert=CRITICAL next_min=2")
        step = Step(1320, "FAULT", None, None, "UNDETERMINED", C, 2)
        validate(missing, step, self.model)
        with self.assertRaises(RuntimeError):
            validate(missing.replace("level_cm=-", "level_cm=0"), step, self.model)
