"""Exercise the USB clock comparison without opening a serial port."""
import unittest

from check_sync import frame_time


class ClockBounds(unittest.TestCase):
    def setUp(self):
        # Board boot timer lags the PC clock by 10,000 us. Ten exchanges,
        # with the frame between samples five and six.
        self.samples = [(t + 9990, t, t + 10010) for t in range(100, 1100, 100)]

    def test_intersects_both_sides_and_rounds_radius_outward(self):
        self.samples[2] = (10297, 300, 10312)
        self.samples[8] = (10890, 900, 10904)
        self.assertEqual(frame_time(self.samples, 510, 550, 590), (10550, 4))

    def test_rejects_reboot_or_clock_jump(self):
        self.samples[-1] = (10990, 10, 11010)
        with self.assertRaises(RuntimeError):
            frame_time(self.samples, 510, 550, 590)

    def test_rejects_uncertain_transport(self):
        samples = [(t, t, t + 50001) for _, t, _ in self.samples]
        with self.assertRaises(RuntimeError):
            frame_time(samples, 510, 550, 590)

    def test_rejects_frames_outside_capture(self):
        for frame in (0, 509, 591):
            with self.subTest(frame=frame), self.assertRaises(RuntimeError):
                frame_time(self.samples, 510, frame, 590)
