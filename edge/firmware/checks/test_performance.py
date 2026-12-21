"""Host controls for the ESP-18 practice profiler. All readings here are synthetic."""
from dataclasses import replace
import unittest

from check_performance import Pool, distribution, parse, reference


class PerformanceChecks(unittest.TestCase):
    def setUp(self):
        self.model = reference()
        self.bars = (
            f'PRACTICE source=BARS sha={self.model["model_sha256"]} bytes=11072 '
            'input=00112233 output=4,-31,-101 score256=132 class=- quality=LOW_CONF '
            'frame_us=300 setup_us=50 prepare_us=450 invoke_us=100 arena=56924 stack_free=1492 '
            'start_us=100 invoke_at_us=620 release_us=730 end_us=800 '
            'ram=332000,310000,309000,332000,237568,237568 '
            'psram=8384000,7983400,7980300,8384000,8257536,8257536')

    def test_frame_lifetime(self):
        held = parse(self.bars, "BARS_HELD", self.model, 90)
        self.assertEqual((held.total, held.invoke), (700, 100))
        early = self.bars.replace("release_us=730", "release_us=600")
        parse(early, "BARS", self.model, 90)
        for mode, line in [("BARS", self.bars), ("BARS_HELD", early)]:
            with self.subTest(mode=mode), self.assertRaises(RuntimeError):
                parse(line, mode, self.model, 90)

    def test_reset_or_bad_phase_timing(self):
        with self.assertRaises(RuntimeError):
            parse(self.bars, "BARS_HELD", self.model, 101)
        for bad in ("release_us=705", "frame_us=630", "end_us=690", "prepare_us=520"):
            key = bad.split("=")[0] + "="
            old = next(field for field in self.bars.split() if field.startswith(key))
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):
                parse(self.bars.replace(old, bad), "BARS_HELD", self.model, 90)

    def test_recovery_checks_free_bytes_and_contiguous_space(self):
        baseline = Pool.parse("110,60,50,100,90,80")
        stable = Pool.parse("100,60,50,100,80,80")
        stable.check_recovery(baseline, "ram")
        for sample in (replace(stable, after=99), replace(stable, largest_after=79),
                       replace(stable, before=99, after=99), replace(stable, largest_before=79)):
            with self.subTest(sample=sample), self.assertRaises(RuntimeError):
                sample.check_recovery(baseline, "ram")

    def test_reject_impossible_heaps_and_missing_workspace(self):
        for values in ("100,60", "100,60,61,100,80,80", "100,60,40,100,80,105"):
            with self.subTest(values=values), self.assertRaises(RuntimeError):
                Pool.parse(values)
        with self.assertRaisesRegex(RuntimeError, "workspace"):
            parse(self.bars.replace("7983400", "8250000"), "BARS_HELD", self.model, 90)

    def test_nearest_rank(self):
        self.assertEqual(distribution([9]), (9, 9, 9, 9))
        self.assertEqual(distribution(range(20, 0, -1)), (1, 10.5, 19, 20))
