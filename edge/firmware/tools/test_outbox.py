from dataclasses import replace
import json
from pathlib import Path
import tempfile
import unittest

from outbox import Frame, Outbox


ROOT = Path(__file__).resolve().parents[3]
SAMPLES = json.loads((ROOT / "contracts/fixtures/observations.json").read_text())
FRAME = Frame((ROOT / "dashboard/public/evidence-demo.jpg").read_bytes(), SAMPLES[2]["ts"])


def cycle(index, **overrides):
    sample = {**SAMPLES[index], **overrides}
    del sample["id"]
    return sample


class OutboxTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "queue.db"
        self.restart()
        self.addCleanup(lambda: self.queue.close())

    def restart(self, capacity=256_000):
        if hasattr(self, "queue"):
            self.queue.close()
        self.queue = Outbox(self.path, "SIM-01", capacity)

    def test_restart_identity_order_energy_and_power_gate(self):
        # Enqueue out of timestamp order. Compare every recovered wire field apart from allocated IDs.
        for sample in [cycle(1), cycle(0), cycle(2)]:
            self.queue.capture(sample, FRAME)
        self.restart()
        self.assertEqual(self.queue.capture(cycle(3))[0], "000004")
        self.assertEqual(self.queue.replay("buffer", lambda *_: self.fail("modem woke")), 0)
        self.assertEqual(self.queue.replay("unknown", lambda *_: self.fail("modem woke")), 0)
        parts = []

        def send(part, remaining):
            parts.append(json.loads(part.body))
            return 200, part.acknowledgement()

        self.assertEqual(self.queue.replay("send", send), 4)
        for index, (part, expected_id) in enumerate(zip(parts, ["000002", "000001", "000003", "000004"])):
            self.assertEqual(part, dict(cycle(index), id=expected_id))
        self.restart()
        self.assertEqual(self.queue.capture(cycle(4))[0], "000005")

    def test_event_eligibility_survives_restart_and_relocation(self):
        review = cycle(1, q=["LOW_CONF"], blockage=None, conf=0.4, state="UNDETERMINED")
        warning = cycle(2, q=[], blockage="PARTIAL", conf=0.9)
        critical = cycle(3, q=["NO_HISTORY"], blockage="SEVERE", conf=0.9)
        self.assertEqual(self.queue.capture(review, FRAME)[1], "queued")
        self.restart()
        self.assertEqual(self.queue.capture(review, FRAME)[1], "ineligible")
        for sample in [warning, critical, dict(critical, dep="DEMO-B")]:
            self.assertEqual(self.queue.capture(sample, FRAME)[1], "queued")
        self.assertEqual(self.queue.capture(critical, FRAME)[1], "ineligible")
        self.assertEqual(self.queue.capture(cycle(3, dep="DEMO-C"), FRAME)[1], "ineligible")
        events = self.queue.db.execute("SELECT reason,captured FROM parts WHERE part='evidence' ORDER BY seq")
        self.assertEqual(list(events), [(r, FRAME.captured_at) for r in
                                        ["LOW_CONF", "NEW_ALERT", "ESCALATION", "NEW_ALERT"]])

    def test_exact_ack_and_permanent_rejection(self):
        self.queue.capture(cycle(2, q=[], blockage="PARTIAL", conf=0.9), FRAME)
        self.queue.capture(cycle(3))
        seen = []

        def mismatch(part, timeout):
            seen.append(part.id)
            return 200, {**part.acknowledgement(), "part": "evidence"}

        self.assertEqual(self.queue.replay("send", mismatch, sleep=lambda _: None), 0)
        self.assertEqual(seen, ["000001"] * 3)
        self.assertEqual(self.queue.replay("send", lambda *_: (401, {})), 0)
        self.assertEqual(self.queue.replay("send", lambda part, _: (409, {}) if part.id == "000001"
                                           else (200, part.acknowledgement())), 1)
        self.assertEqual(self.queue.db.execute("SELECT count(*) FROM parts WHERE rejected=409").fetchone(), (2,))
        self.restart()
        self.assertEqual(self.queue.replay("send", mismatch), 0)

    def test_capacity_rolls_back_and_unusable_image_preserves_telemetry(self):
        self.restart(512)
        warning = cycle(2, q=[], blockage="PARTIAL", conf=0.9)
        self.assertEqual(self.queue.capture(warning, FRAME), ("000001", "image exceeds limit or remaining capacity"))
        with self.assertRaises(BufferError):
            self.queue.capture(cycle(1))
        self.restart()
        self.assertEqual(self.queue.capture(cycle(1))[0], "000002")
        for index, (frame, expected) in enumerate([
            (replace(FRAME, jpeg=b"bad"), "invalid JPEG framing"),
            (replace(FRAME, captured_at="unknown"), "invalid capture time"),
            (replace(FRAME, jpeg=b"\xff\xd8" + bytes(39_997) + b"\xff\xd9"), "image exceeds limit or remaining capacity"),
            (replace(FRAME, jpeg=b"\xff\xd8" + bytes(39_996) + b"\xff\xd9"), "queued"),
        ]):
            self.assertEqual(self.queue.capture(dict(warning, dep=f"D{index}"), frame)[1], expected)

    def test_retry_deadline_across_session(self):
        self.queue.capture(cycle(1))
        elapsed = 0
        remaining = []

        def advance(seconds):
            nonlocal elapsed
            elapsed += seconds

        def no_link(part, budget):
            remaining.append(budget)
            advance(min(45, budget))
            raise OSError("link lost")

        self.assertEqual(self.queue.replay("send", no_link, lambda: elapsed, advance), 0)
        self.assertEqual(remaining, [60, 14])
        self.assertEqual(elapsed, 60)
        self.assertEqual(self.queue.replay("send", lambda p, _: (200, p.acknowledgement())), 1)
