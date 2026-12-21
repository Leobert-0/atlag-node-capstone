"""Host controls for the PROFILE checker. These replies are synthetic."""
import unittest

from check_vision import supported, validate


class VisionChecks(unittest.TestCase):
    reply = ("PROFILE width=320 height=240 jpeg=5600 start_us=200 frame_us=280 end_us=500 "
             "decode_us=120 prepare_us=80 free_psram=8000000 tensor=27648 bars=76325410 "
             "pattern=deadbeef reference=938fab26")

    def test_bench_version(self):
        for minor, allowed in ((9, False), (10, True), (11, True), (12, True), (13, True), (14, True), (15, False)):
            self.assertEqual(supported(f"BENCH version=0.{minor}.0-bench reset=software", 10), allowed)

    def test_dimensions_and_timing(self):
        self.assertEqual(validate(self.reply, "QVGA", 150), (500, (5600, 120, 80, 300, 8000000)))
        with self.assertRaises(RuntimeError):
            validate(self.reply, "VGA", 150)
        with self.assertRaises(RuntimeError):
            validate(self.reply, "QVGA", 500)

    def test_reject_bad_inputs(self):
        for old, bad in (("76325410", "71254360"), ("938fab26", "bd236a7b"),
                         ("27648", "9216"), ("end_us=500", "end_us=400"),
                         ("jpeg=5600", "jpeg=0"), ("8000000", "0")):
            with self.subTest(old=old), self.assertRaises(RuntimeError):
                validate(self.reply.replace(old, bad), "QVGA", 150)
