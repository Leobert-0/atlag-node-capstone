"""Replay one outbox across process restarts and relocation against isolated HTTPS."""
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import ssl
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "edge/firmware/tools"))
from outbox import Frame, Outbox


def run(stage, directory, port):
    context = ssl.create_default_context(cafile=str(directory / "cert.pem"))
    calls = []
    samples = json.loads((ROOT / "contracts/fixtures/observations.json").read_text())
    jpeg = (ROOT / "dashboard/public/evidence-demo.jpg").read_bytes()
    queue = Outbox(directory / "outbox.db", "QUEUE", 128_000)

    def send(part, budget):
        calls.append((part.id, part.part))
        conn = HTTPSConnection("127.0.0.1", port, context=context, timeout=budget)
        headers = {"Authorization": "Bearer " + os.environ["TEST_DEVICE_TOKEN"]}
        if part.part == "telemetry":
            headers["Content-Type"] = "application/json"
        else:
            headers.update({"Content-Type": "image/jpeg", "X-Captured-At": part.captured_at,
                            "X-Event-Reason": part.reason})
        try:
            route = f"/v1/nodes/{part.node_id}/deployments/{part.dep}/records/{part.id}/{part.part}"
            if part.part == "evidence":
                assert (part.dep, part.id, part.reason, part.captured_at, part.body) == (
                    "DEMO-A", "000007", "LOW_CONF", "2026-11-03T10:34:59+08:00", jpeg)
                if stage == "outage":
                    # Close the TLS connection mid-body, before an image can commit.
                    headers["Content-Length"] = str(len(part.body))
                    conn.request("PUT", route, body=part.body[:len(part.body)//2], headers=headers)
                    raise OSError("Simulated link loss during image upload")
            conn.request("PUT", route, body=part.body, headers=headers)
            response = conn.getresponse()
            body = json.loads(response.read())
            assert response.status == 200, (response.status, body)
            if ((stage == "outage" and len(calls) == 1)
                    or (stage == "relocated" and part.part == "evidence")):
                raise OSError("Simulated loss of committed ACK")
            return response.status, body
        finally:
            conn.close()

    try:
        if stage == "outage":
            for sample in samples:
                sample["node_id"] = "QUEUE"
                expected = sample.pop("id")
                assert queue.capture(sample)[0] == expected
            review = dict(samples[-1], ts="2026-11-03T10:35:00+08:00", q=["LOW_CONF"],
                          conf=0.42, blockage=None, state="UNDETERMINED", rate_cm15=-15.5)
            assert queue.capture(review, Frame(jpeg, "2026-11-03T10:34:59+08:00")) == ("000007", "queued")
            assert queue.replay("send", send, sleep=lambda _: None) == 7
            assert calls[0] == calls[1] == ("000001", "telemetry")
            assert calls[-3:] == [("000007", "evidence")] * 3
            fault = dict(samples[4], ts="2026-11-03T10:40:00+08:00")
            assert queue.capture(fault, Frame(jpeg, fault["ts"])) == ("000008", "ineligible")
        elif stage == "relocated":
            moved = dict(samples[0], node_id="QUEUE", dep="DEMO-B", lat=14.86, ts="2026-11-03T10:45:00+08:00")
            del moved["id"]
            assert queue.capture(moved) == ("000009", "ineligible")
            assert queue.replay("send", send, sleep=lambda _: None) == 2
            assert calls == [("000008", "telemetry"), ("000009", "telemetry")] + [("000007", "evidence")] * 3
        elif stage == "reconnect":
            assert queue.replay("send", send) == 1
            assert calls == [("000007", "evidence")]
            assert queue.db.execute("SELECT count(*) FROM parts").fetchone()[0] == 0
        else:
            raise ValueError("Unknown replay stage")
    finally:
        queue.close()


if __name__ == "__main__":
    run(sys.argv[1], Path(sys.argv[2]), int(sys.argv[3]))
