import csv
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from evaluate_predictions import evaluate
from prepare_manifest import CLASSES, FIELDS, freeze, leakage, read_originals


def synthetic_rows():
    rows = []
    for session in range(10):
        for label in (*CLASSES, "UNASSESSABLE"):
            key = f"frame-{session}-{label}"
            rows.append(dict(image_id=key, sha256=hashlib.sha256(key.encode()).hexdigest(),
                             site=f"site-{session % 4}", deployment="demo", session=str(session),
                             camera="synthetic", lighting="day", weather="dry", water_context="low",
                             roi_version="roi-1", authorization_ref="synthetic-only",
                             captured_at="2026-01-01T10:00:00+08:00", annotator_a="a", label_a=label,
                             annotator_b="b", label_b=label, final_label="", adjudicator=""))
    rows[0].update(label_b="PARTIAL", final_label="CLEAR", adjudicator="c")
    return rows


class ManifestTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "originals.csv"
        self.rows = synthetic_rows()

    def read(self, rows):
        with self.path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
        return read_originals(self.path)

    def test_session_and_site_holdouts_are_order_independent(self):
        for group in ("site", "session"):
            result = freeze(self.read(self.rows), group, 10)
            self.assertEqual(result, freeze(self.read(reversed(self.rows)), group, 10))
            self.assertEqual(result["agreement"]["matching"], 39)
            seen = {}
            for r in result["frames"]:
                self.assertEqual(seen.setdefault(r[group], r["split"]), r["split"])
            self.assertEqual(set(seen.values()), {"train", "test", "validation"})
            self.assertFalse(any(result["missing_class_coverage"].values()))

    def test_originals_and_independent_labels_required(self):
        for change in (dict(sha256=self.rows[1]["sha256"]), dict(image_id=self.rows[1]["image_id"]),
                       dict(adjudicator="b"), dict(final_label=""), dict(annotator_a="b"),
                       dict(authorization_ref=""), dict(captured_at="2026-01-01")):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.read([{**self.rows[0], **change}, *self.rows[1:]])
        with self.assertRaises(ValueError):
            freeze(self.read(self.rows[:8]), "session", 1)

    def test_related_originals_share_a_split_and_leaks_are_rejected(self):
        originals = self.read(self.rows)
        plain = freeze(originals, "session", 1)
        first = {split: next(r for r in plain["frames"] if r["split"] == split)["image_id"]
                 for split in ("train", "validation", "test")}
        pair = {"image_id": first["train"], "similar_to": first["test"], "decision": "RELATED"}
        dataset = {"version": 3, "name": "demo", "release_sha256": "a"*64, "rois_sha256": "b"*64,
                   "similar_pairs": [pair]}
        for group in ("session", "site"):
            joined = freeze(originals, group, 1, dataset)
            splits = {r["image_id"]: r["split"] for r in joined["frames"]}
            self.assertEqual(splits[pair["image_id"]], splits[pair["similar_to"]])
            self.assertEqual(joined, freeze(self.read(reversed(self.rows)), group, 1, dataset))
        self.assertEqual(freeze(originals, "session", 1, dataset)["independent_groups"], 9)

        # The final check catches a leak even when the assignment is supplied by hand.
        with self.assertRaisesRegex(ValueError, "Related originals"):
            leakage(plain["frames"], "session", [pair])
        moved = [dict(r) for r in plain["frames"]]
        moved[0]["split"] = "test" if moved[0]["split"] != "test" else "train"
        with self.assertRaisesRegex(ValueError, "more than one split"):
            leakage(moved, "session", [])
        with self.assertRaises(ValueError):
            freeze(originals, "session", 1, {**dataset, "similar_pairs": [{**pair, "similar_to": "deleted"}]})

        open_pair = freeze(originals, "session", 1, {**dataset, "similar_pairs": [{**pair, "decision": "UNREVIEWED"}]})
        self.assertEqual(open_pair["near_duplicates"], {
            "related": 0, "distinct": 0, "unreviewed": 1, "unreviewed_across_splits": 1})

    def test_release_files_and_crops_are_checked(self):
        self.read(self.rows)
        rois = self.path.with_name("rois.json")
        rois.write_text('{"roi-1": [0, 0, 8, 8]}')
        rows = [{**r, "site": "site-1"} for r in self.rows]
        self.read(rows)
        digest = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.path, rois)}
        release = self.path.with_name("release.json")
        content = {"release_format": 1, "dataset_version": 2, "name": "study-demo", "files": digest,
                   "crops": {"roi-1": {"site": "site-1", "deployment": "demo",
                                       "box": [0, 0, 8, 8], "dimensions": [12, 12]}}, "similar_pairs": []}
        root = Path(__file__).parent

        def prepare(name):
            release.write_text(json.dumps(content))
            return subprocess.run([sys.executable, root / "prepare_manifest.py", self.path, self.path.with_name(name),
                                   "--dataset", release], capture_output=True, text=True)

        accepted = prepare("a.json")
        self.assertEqual(accepted.returncode, 0, accepted.stderr)
        self.assertEqual(json.loads(accepted.stdout)["dataset_version"], 2)
        dataset = json.loads(self.path.with_name("a.json").read_text())["dataset"]
        self.assertEqual(dataset["roi_dimensions"], {"roi-1": [12, 12]})
        crop = content["crops"]["roi-1"]
        for field, value, expected in (("dimensions", [12, True], "frame dimensions"),
                                       ("dimensions", [7, 12], "released box"),
                                       ("box", [1, 1, 8, 8], "released box"),
                                       ("box", [False, 0, 8, 8], "released box")):
            with self.subTest(field=field, value=value):
                content["crops"]["roi-1"] = {**crop, field: value}
                self.assertIn(expected, prepare("invalid.json").stderr)
        content["crops"]["roi-1"] = crop
        content["crops"]["unused"] = crop
        self.assertIn("ROI versions differ", prepare("unused.json").stderr)
        del content["crops"]["unused"]
        content["crops"]["roi-1"]["site"] = "site-2"
        self.assertIn("crop definition", prepare("b.json").stderr)
        content["crops"]["roi-1"]["site"] = "site-1"
        rois.write_text('{"roi-1": [1, 0, 8, 8]}')
        self.assertIn("rois.json changed", prepare("c.json").stderr)

    def test_rejected_severe_remains_in_denominator(self):
        manifest = freeze(self.read(self.rows), "session", 1)
        predictions = {r["image_id"]: r["final_label"] for r in manifest["frames"] if r["split"] == "test"}
        for key, label in predictions.items():
            if label == "SEVERE":
                predictions[key] = "LOW_CONF"
            if label == "UNASSESSABLE":
                predictions[key] = "QUALITY_REJECT"
        report = evaluate(manifest, predictions, "test")
        self.assertEqual(report["per_class"]["SEVERE"]["recall"], 0)
        self.assertEqual(report["accuracy_all_assessable"], 2/3)
        self.assertEqual(report["accuracy_accepted_only"], 1)
        predictions.popitem()
        with self.assertRaises(ValueError):
            evaluate(manifest, predictions, "test")

    def test_freeze_and_score_cli(self):
        self.read(self.rows)
        root = Path(__file__).parent
        release = self.path.with_suffix(".json")
        freeze_cmd = [sys.executable, root / "prepare_manifest.py", self.path, release]
        subprocess.run(freeze_cmd, check=True, capture_output=True)
        self.assertNotEqual(subprocess.run(freeze_cmd, capture_output=True).returncode, 0)
        manifest = json.loads(release.read_bytes())
        predictions = release.with_suffix(".predictions.csv")
        with predictions.open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["image_id", "decision"])
            for row in manifest["frames"]:
                if row["split"] == "validation":
                    writer.writerow([row["image_id"], "QUALITY_REJECT"])
        run = subprocess.run([sys.executable, root / "evaluate_predictions.py", release, predictions,
                              "--model-sha256", "a"*64, "--split", "validation"], check=True, capture_output=True)
        report = json.loads(run.stdout)
        self.assertEqual(report["quality_reject_rate_assessable"], 1)
        self.assertEqual(report["manifest_sha256"], hashlib.sha256(release.read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
