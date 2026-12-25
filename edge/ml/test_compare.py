import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from compare_candidates import compare, table
from evaluate_predictions import metrics


def report(model, decisions, **changes):
    truth = ["CLEAR"] * 10 + ["PARTIAL"] * 10 + ["SEVERE"] * 10 + ["UNASSESSABLE"] * 2
    result = metrics(list(zip(truth, decisions, strict=True)))
    base = {"manifest_sha256": "a" * 64, "class_order": ["CLEAR", "PARTIAL", "SEVERE"], "preprocess": "p",
            "roi_by_version": {"V1": [0, 0, 8, 8]}, "confidence_cutoff": .6, "quality_gate": None,
            "dataset_version": 1, "model_sha256": hashlib.sha256(model).hexdigest(), "bytes": len(model),
            "options": {"model": "cnn", "size": 96}, "operators": [],
            "validation": {"float": result, "int8": result, "accuracy_drop_pp": 0, "review_qat": False}}
    return {**base, **changes}


class CompareTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def run_dir(self, name, content, model):
        folder = self.root / name
        folder.mkdir(exist_ok=True)
        (folder / "candidate.tflite").write_bytes(model)
        (folder / "report.json").write_text(json.dumps(content))
        return folder

    def test_order_denominators_and_notes(self):
        right = ["CLEAR"] * 10 + ["PARTIAL"] * 10
        # Two severe photos are rejected. They still count as missed.
        a = self.run_dir("a", report(b"aa", right + ["SEVERE"] * 8 + ["LOW_CONF", "QUALITY_REJECT"]
                                     + ["CLEAR", "QUALITY_REJECT"]), b"aa")
        b = self.run_dir("b", report(b"b", right + ["SEVERE"] * 10 + ["QUALITY_REJECT"] * 2), b"b")
        result = compare([a, b])
        self.assertEqual([c["run"] for c in result["candidates"]], ["b", "a"])
        low = result["candidates"][1]
        self.assertEqual(low["int8"]["severe_recall"], .8)
        self.assertEqual(low["int8"]["support"]["SEVERE"], 10)
        self.assertEqual(low["int8"]["accuracy"], 28 / 30)
        self.assertEqual(low["int8"]["accuracy_accepted"], 1)
        self.assertEqual(low["int8"]["unassessable_assigned_class"], 1)
        self.assertEqual(low["notes"], ["Severe recall is below the 90% target on validation"])
        self.assertIn("| a | cnn 96 | 0 | 93.3% | 93.3% |", table(result))

    def test_incomparable_or_changed_runs_are_refused(self):
        decisions = ["CLEAR"] * 32
        a = self.run_dir("a", report(b"a", decisions), b"a")
        for field, value in (("manifest_sha256", "b" * 64), ("confidence_cutoff", .7),
                             ("quality_gate", {"min_mean": 35}), ("roi_by_version", {"V1": [1, 0, 8, 8]})):
            other = self.run_dir("b", report(b"b", decisions, **{field: value}), b"b")
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, field):
                compare([a, other])
        with self.assertRaisesRegex(ValueError, "at least two"):
            compare([a])
        with self.assertRaisesRegex(ValueError, "appears twice"):
            compare([a, self.run_dir("c", copy.deepcopy(report(b"a", decisions)), b"a")])
        with self.assertRaisesRegex(ValueError, "changed since training"):
            compare([a, self.run_dir("d", report(b"d", decisions), b"edited")])


if __name__ == "__main__":
    unittest.main()
