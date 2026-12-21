"""Host controls for ESP-14. No camera, serial port or display required."""
import unittest
from unittest.mock import Mock, patch

import check_alignment as alignment


class AlignmentChecks(unittest.TestCase):
    reply = ("ALIGN source=TARGET width=320 height=240 start_us=100 frame_us=125 end_us=150 "
             "result=ALIGNED low=20 high=236 x=24 y=24 w=48 h=48 edges=288")

    def test_guide_matches_qvga_crop_and_marker(self):
        from PIL import Image
        image = alignment.framing_guide(Image.new("RGB", (320, 240), "white"))
        for point in ((64, 24), (255, 215)):
            self.assertEqual(image.getpixel(point), (0, 255, 255))
        for point in ((112, 72), (207, 167)):
            self.assertEqual(image.getpixel(point), (0, 255, 0))
        self.assertEqual(image.getpixel((256, 216)), (255, 255, 255))

    def test_separate_real_and_synthetic_inputs(self):
        validate = alignment.validate
        self.assertEqual(validate(self.reply, "QVGA", "TARGET", 99)[0], 150)
        for source, mode, previous, change in [
            ("TARGET", "QVGA", 100, ("", "")),
            ("TARGET", "VGA", 0, ("", "")),
            ("CENTER", "QVGA", 0, ("", "")),
            ("CENTER", "QVGA", 0, ("TARGET", "CENTER")),
            ("TARGET", "QVGA", 0, ("125", "0")),
            ("TARGET", "QVGA", 0, ("125", "151")),
        ]:
            with self.subTest(change=change), self.assertRaises(RuntimeError):
                validate(self.reply.replace(*change), mode, source, previous)

    def test_reject_invalid_marker_diagnostics(self):
        for bad in ("x=30", "y=49", "w=0", "h=70", "edges=0", "result=SHIFTED",
                    "result=OK", "high=19", "low=-1"):
            key = bad.split("=")[0] + "="
            old = next(token for token in self.reply.split() if token.startswith(key))
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):
                alignment.validate(self.reply.replace(old, bad), "QVGA", "TARGET", 0)

    @patch("builtins.print")
    @patch("check_alignment.command")
    def test_default_never_requests_a_scene(self, send, _):
        send.side_effect = lambda port, line, **kw: "SYNTHETIC RESET" if line == "RESET" else "REJECT"
        cases = [(i, {"result": result, "x": x, "y": y, "w": 48, "h": 48})
                 for i, (_, result, origin) in enumerate(alignment.TRIALS)
                 for x, y in [origin or (0, 0)]]
        with patch.object(alignment, "replay"), patch.object(alignment, "validate", side_effect=cases * 2):
            alignment.synthetic(None)
        self.assertTrue(all("TARGET" not in call.args[1].split() for call in send.call_args_list))

    @patch("builtins.print")
    @patch("check_alignment.command")
    def test_operator_must_shift_and_restore(self, send, _):
        with patch.dict("sys.modules", {"tkinter": Mock()}):
            import tkinter as tk
            window = tk.Tk.return_value
            window.winfo_screenwidth.return_value = 1920
            window.winfo_screenheight.return_value = 1080

            def click_three():
                click = tk.Button.call_args.kwargs["command"]
                send.assert_not_called()
                for _ in range(3):
                    click()

            window.mainloop.side_effect = click_three
            second = self.reply.replace("100", "200").replace("125", "225").replace("150", "250")
            third = self.reply.replace("100", "300").replace("125", "325").replace("150", "350")
            send.side_effect = [self.reply, second, third]
            with self.assertRaisesRegex(RuntimeError, "incomplete"):
                alignment.physical(None)
            send.reset_mock()
            send.side_effect = [self.reply, second.replace("x=24", "x=33").replace("ALIGNED", "SHIFTED"), third]
            alignment.physical(None)
            self.assertEqual(send.call_count, 3)
