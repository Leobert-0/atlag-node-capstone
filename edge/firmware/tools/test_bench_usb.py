"""USB framing controls with no serial hardware."""
import unittest
from unittest.mock import Mock

from bench_usb import read_reply


class USBReply(unittest.TestCase):
    def test_timeout_partway_through_reply(self):
        port = Mock()
        port.read_until.side_effect = [b"boot\r\n", b"ATLA", b"", b"G SIM id=1\r", b"\n"]
        self.assertEqual(read_reply(port), "SIM id=1")

    def test_ignore_oversized_line_and_suffix(self):
        port = Mock()
        port.read_until.side_effect = [b"ATLAG " + b"x"*594, b"ATLAG FALSE\n", b"ATLAG DONE\n"]
        self.assertEqual(read_reply(port), "DONE")
