"""Check timing limits and expected results for the autonomous 12/13/12 cm trace."""
import unittest
from unittest.mock import patch

from check_autonomous import compare, decisions, start_trial


class AutonomousStart(unittest.TestCase):
    boot = "BENCH version=0.9.0-bench reset={} wdt_ms=8000 wake=other replay_at_boot=fresh"

    @patch("check_autonomous.command")
    def test_power_on_keeps_the_original_boot(self, command):
        command.side_effect = [self.boot.format("power_on"), "CLOCK boot_us=123", "armed"]
        self.assertEqual(start_trial(None, full=True, power_on=True), "armed")
        self.assertEqual([call.args[1] for call in command.call_args_list],
                         ["STATUS", "CLOCK", "AUTO FULL"])

    @patch("check_autonomous.command")
    def test_default_still_restarts(self, command):
        command.side_effect = [self.boot.format("software"), "CLOCK boot_us=234", "armed"]
        start_trial(None, full=False, power_on=False)
        self.assertEqual([call.args[1] for call in command.call_args_list],
                         ["RESTART", "CLOCK", "AUTO QUICK"])

    def test_power_on_rejects_other_boot_causes_before_arming(self):
        for cause in ("software", "task_wdt", "brownout", "deep_sleep", "other"):
            with self.subTest(cause=cause), patch("check_autonomous.command") as command:
                command.return_value = self.boot.format(cause)
                with self.assertRaisesRegex(RuntimeError, "power_on"):
                    start_trial(None, full=True, power_on=True)
                command.assert_called_once_with(None, "STATUS", timeout=8)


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
