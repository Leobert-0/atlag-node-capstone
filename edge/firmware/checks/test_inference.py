"""No device or ML environment required for these practice protocol controls."""
import json
from pathlib import Path
import tempfile
import unittest

from check_inference import reference, supported, validate
from bench_model import generate


class InferenceChecks(unittest.TestCase):
    def setUp(self):
        self.model = reference()
        self.reply = (f'PRACTICE source=RED sha={self.model["model_sha256"]} bytes=11072 '
                      'input=3ff2ab59 output=123,-124,-127 score256=251 class=CLEAR quality=OK '
                      'frame_us=0 setup_us=2400 prepare_us=127000 invoke_us=10230 arena=56924 stack_free=2000')

    def test_exact_vector(self):
        validate(self.reply, "RED", self.model, 0)
        for old, bad in (("RED", "GREEN"), ("sha=", "sha=0"), ("11072", "11073"),
                         ("3ff2ab59", "3ff2ab58"), ("-124", "-125"), ("251", "250"),
                         ("CLEAR", "PARTIAL"), ("OK", "LOW_CONF"), ("56924", "99000"),
                         ("10230", "0"), ("frame_us=0", "frame_us=1")):
            with self.subTest(old=old), self.assertRaises(RuntimeError):
                validate(self.reply.replace(old, bad), "RED", self.model, 0)

    def test_low_confidence_withholds_class(self):
        gray = (self.reply.replace("RED", "GRAY").replace("3ff2ab59", "be135b8b")
                .replace("123,-124,-127", "-39,-35,-54").replace("251", "93")
                .replace("CLEAR", "-").replace("OK", "LOW_CONF"))
        validate(gray, "GRAY", self.model, 0)
        with self.assertRaises(RuntimeError):
            validate(gray.replace("class=-", "class=PARTIAL"), "GRAY", self.model, 0)

    def test_rejection_and_camera_time(self):
        rejected = "PRACTICE source=UNASSESSABLE class=- quality=REJECT invoke_us=0"
        validate(rejected, "UNASSESSABLE", self.model, 0)
        with self.assertRaises(RuntimeError):
            validate(rejected + " score256=251", "UNASSESSABLE", self.model, 0)
        bars = self.reply.replace("RED", "BARS").replace("frame_us=0", "frame_us=100")
        validate(bars, "BARS", self.model, 99)
        with self.assertRaises(RuntimeError):
            validate(bars, "BARS", self.model, 100)

    def test_offline_version(self):
        boot = "BENCH version=0.12.0-bench probe=disabled model=patch-v1 network=off"
        self.assertTrue(supported(boot, 12))
        for bad in ("none", "unknown"):
            self.assertFalse(supported(boot.replace("patch-v1", bad)))
        self.assertFalse(supported(boot.replace("off", "on")))
        self.assertFalse(supported(boot.replace("0.12", "0.11")))

    def test_build_rejects_wrong_bytes_scope_or_quantization(self):
        fixtures = Path(__file__).resolve().parents[1] / "fixtures"
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            model = (fixtures / "patch-v1.tflite").read_bytes()
            for key, changed in (("scope", "field"), ("quantized_rgb_hex", "00" * 256),
                                 ("class_order", ["SEVERE", "PARTIAL", "CLEAR"]), ("bytes", 0)):
                (folder / "patch-v1.tflite").write_bytes(model)
                (folder / "patch-v1.json").write_text(json.dumps({**self.model, key: changed}))
                with self.subTest(key=key), self.assertRaises(ValueError):
                    list(generate(folder))
