"""USB power trial controls. No COM port or database required."""
import unittest
from unittest.mock import Mock, patch

from board_relay import wait_for_reconnect


class Reconnect(unittest.TestCase):
    def wait(self, device, present, deadline):
        with patch("board_relay.time") as clock:
            clock.monotonic.side_effect = lambda: clock.sleep.call_count * 0.25
            return wait_for_reconnect(device, present, deadline)

    def test_ignore_transient_listing_and_retry_busy_port(self):
        device = Mock()
        device.open.side_effect = [FileNotFoundError(), None]
        # Initial presence, removal, phantom reappearance, then a driver
        # that reports the port before allowing the first open.
        present = Mock(side_effect=[True, False, True, True, False] + [True]*18)
        self.assertEqual(self.wait(device, present, 10), 3.25)
        self.assertEqual(device.open.call_count, 2)
        device.close.assert_called_once()

    def test_require_removal_and_stable_return(self):
        for never_changes in [False, True]:
            device = Mock()
            with self.assertRaises(TimeoutError):
                self.wait(device, lambda: never_changes, 4)
            device.open.assert_not_called()
