import copy
import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from prepare_manifest import FIELDS
from quality_reasons import check, prepare
from test_manifest import synthetic_rows


class QualityReasonTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.originals = Path(tmp.name) / "originals.csv"
        self.rows = synthetic_rows()[:8]
        # One adjudication to unassessable and one away from it.
        self.rows[0]["final_label"] = "UNASSESSABLE"
        self.rows[3].update(label_b="CLEAR", adjudicator="c", final_label="CLEAR")
        self.write_rows()

    def write_rows(self):
        with self.originals.open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(self.rows)

    def test_prepare_once_and_count_only_final_decisions(self):
        path = self.originals.with_suffix(".json")
        command = [sys.executable, Path(__file__).with_name("quality_reasons.py"), self.originals, path]
        before = self.originals.read_bytes()
        subprocess.run([*command, "--prepare"], check=True, capture_output=True)
        log = json.loads(path.read_bytes())
        first, second = log["rejections"]
        self.assertEqual([first["image_id"], second["image_id"]],
                         [self.rows[0]["image_id"], self.rows[7]["image_id"]])
        first["reason"], second["reason"] = "GLARE", "WATER"
        path.write_text(json.dumps(log))
        self.assertNotEqual(subprocess.run([*command, "--prepare"], capture_output=True).returncode, 0)
        result = subprocess.run(command, check=True, capture_output=True)
        self.assertEqual(json.loads(result.stdout), {"unassessable": 2, "by_reason": {"GLARE": 1, "WATER": 1}})
        self.assertEqual(self.originals.read_bytes(), before)

    def test_incomplete_duplicate_wrong_or_stale_log(self):
        expected = prepare(self.originals)
        with self.assertRaisesRegex(ValueError, "one reason"):
            check(expected, expected)
        log = copy.deepcopy(expected)
        a, b = log["rejections"]
        a["reason"] = b["reason"] = "BLUR"
        for rows in ([a], [a, a], [a, dict(b, reason="CLEAR")], [a, dict(b, image_id=self.rows[3]["image_id"])]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                check(expected, dict(log, rejections=rows))
        self.rows[0]["lighting"] = "overcast"
        self.write_rows()
        with self.assertRaisesRegex(ValueError, "different originals"):
            check(prepare(self.originals), log)

    def test_no_exclusions(self):
        self.rows = self.rows[1:4]
        self.write_rows()
        expected = prepare(self.originals)
        self.assertEqual(check(expected, expected), {"unassessable": 0, "by_reason": {}})
