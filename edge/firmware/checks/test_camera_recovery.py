"""ESP-04 protocol checks only. No physical camera results are inferred here."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import check_camera_recovery as camera


@patch("builtins.print", new=lambda *args, **kwargs: None)
class CameraRecovery(unittest.TestCase):
    boot = "BENCH version=0.9.0-bench reset=power_on wake=other replay_at_boot=fresh"
    saved = {"row": "original", "journal": {"sequence": 10, "version": 6}}

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "test.json"
        self.path.write_text(json.dumps(self.saved), encoding="ascii")

    def test_software_restart_cannot_start_physical_phase(self):
        for phase in ("detached", "restored"):
            with patch.object(camera, "command", return_value=self.boot.replace("power_on", "software")) as send:
                with self.assertRaisesRegex(RuntimeError, "power"):
                    camera.trial(None, phase, self.path)
                send.assert_called_once_with(None, "STATUS")

    @patch.object(camera, "check_saved")
    def test_detached_phase_rejects_attached_camera(self, check_saved):
        with patch.object(camera, "command", side_effect=[self.boot, "CAMERA PASS"]) as send:
            with self.assertRaisesRegex(RuntimeError, "physical camera"):
                camera.trial(None, "detached", self.path)
            self.assertEqual([call.args[1] for call in send.call_args_list], ["STATUS", "CAMERA"])
        self.assertFalse(self.path.with_suffix(".faults.json").exists())

    @patch.object(camera, "check_saved")
    def test_real_requests_cannot_pass_with_injected_errors(self, check_saved):
        injected = ("SIM id=11 sec=0 cm=12 version=6 warning_pct=50 camera=INIT_INJECTED "
                    "frame_us=0 class=- fault=CAM_FAULT state=UNDETERMINED alert=- "
                    "delta=- next_min=15 target_s=0 photo=-")
        with patch.object(camera, "command", return_value=injected) as send:
            with self.assertRaisesRegex(RuntimeError, "Expected camera=INIT_FAILED"):
                camera.collect(None, self.saved, ["original"], camera.MISSING, "INIT_FAILED")
            send.assert_called_once_with(None, "LOG 0 12 PATTERN", timeout=15)
        check_saved.assert_not_called()

    def test_reused_frame_stops_before_any_receipt(self):
        rows = ["original", "SIM frame_us=124", "SIM frame_us=124"]
        with patch.object(camera, "collect"), patch.object(camera, "drain") as drain:
            with self.assertRaisesRegex(RuntimeError, "fresh captures"):
                camera.finish(None, self.saved, rows, camera.RESTORED)
            drain.assert_not_called()
