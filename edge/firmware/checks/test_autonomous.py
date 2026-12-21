"""Check timing limits and expected results for the autonomous 12/13/12 cm trace."""
import unittest

from check_autonomous import compare, decisions


class AutonomousTiming(unittest.TestCase):
    def test_transport_bounds_at_both_edges(self):
        for sign in (-1, 1):
            for deviation, expected in [(5_995_000, "inside"), (5_995_001, "uncertain"),
                                        (6_005_000, "uncertain"), (6_005_001, "outside")]:
                with self.subTest(sign=sign, deviation=deviation):
                    self.assertEqual(compare(900_000_000 + sign * deviation, 5000, 900), expected)

    def test_short_control_cannot_establish_a_baseline(self):
        self.assertEqual(decisions([0, 8_000_000, 16_000_000]), [("UNDETERMINED", "-", "-")] * 3)

    def test_uncertain_pair_does_not_establish_change(self):
        times = [0, 894_004_999, 1_800_000_000]
        self.assertEqual(decisions(times)[1][0], "WARNING")
        self.assertEqual(decisions(times, [2500, 2500, 2500]),
                         [("UNDETERMINED", "-", "-")] * 3)
        rows = decisions(times, [2499, 2500, 2500])
        self.assertEqual(rows[1:], [("WARNING", "WARNING", "1"), ("UNDETERMINED", "WARNING", "-")])

    def test_two_measured_intervals(self):
        rows = decisions([0, 900_008_141, 1_800_003_275])
        self.assertEqual(rows[1:], [("WARNING", "WARNING", "1"), ("NORMAL", "WARNING", "-1")])

    def test_missed_first_or_second_window(self):
        rows = decisions([0, 893_615_000, 1_791_443_000])
        self.assertEqual(rows[1:], [("UNDETERMINED", "-", "-"), ("NORMAL", "-", "-1")])
        rows = decisions([0, 900_000_000, 1_806_000_001])
        self.assertEqual(rows[2], ("UNDETERMINED", "WARNING", "-"))
