"""Workstation reference for the device outbox. Each database belongs to one node."""
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
import json
import re
import sqlite3
import time


SEVERITY = {None: 0, "MAINTENANCE_ALERT": 1, "WARNING": 2, "CRITICAL": 3}


def instant(stamp):
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)", stamp):
        raise ValueError("Expected whole seconds with an explicit UTC offset")
    return int(datetime.fromisoformat(stamp).timestamp())


@dataclass(frozen=True)
class Frame:
    jpeg: bytes
    captured_at: str


@dataclass(frozen=True)
class Part:
    node_id: str
    dep: str
    id: str
    part: str
    body: bytes
    captured_at: str | None
    reason: str | None

    def acknowledgement(self):
        return dict(node_id=self.node_id, dep=self.dep, id=self.id, part=self.part,
                    sha256=sha256(self.body).hexdigest())


class Outbox:
    def __init__(self, path, node_id, capacity_bytes):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,8}", node_id) or capacity_bytes <= 0:
            raise ValueError("Invalid node or payload capacity")
        self.node_id = node_id
        self.capacity_bytes = capacity_bytes
        self.db = sqlite3.connect(path, isolation_level="IMMEDIATE")
        self.db.executescript("""
            PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS device (singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                node TEXT NOT NULL, sequence INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS previous (dep TEXT PRIMARY KEY, held INTEGER, review INTEGER);
            CREATE TABLE IF NOT EXISTS parts (seq INTEGER, dep TEXT, id TEXT, part TEXT, body BLOB,
                measured INTEGER, captured TEXT, reason TEXT, rejected INTEGER,
                PRIMARY KEY(seq,part));
        """)
        with self.db:
            self.db.execute("INSERT OR IGNORE INTO device VALUES (1,?,0)", (node_id,))
        if self.db.execute("SELECT node FROM device").fetchone()[0] != node_id:
            self.db.close()
            raise ValueError("Queue already belongs to a different node")

    def close(self):
        self.db.close()

    def capture(self, sample, frame=None):
        """Assign identity and commit one completed cycle. Return (id, evidence outcome)."""
        dep = sample["dep"]
        if sample["node_id"] != self.node_id or "id" in sample or not re.fullmatch(r"[A-Za-z0-9_-]{1,8}", dep):
            raise ValueError("Expected this node's unnumbered cycle")
        measured = instant(sample["ts"])
        held = SEVERITY[sample["alert"]]
        usable = not {"CAM_FAULT", "IMG_DARK"}.intersection(sample["q"])
        review = usable and "LOW_CONF" in sample["q"]
        with self.db:
            # Take the writer lock before reading identity, event state or free capacity.
            self.db.execute("UPDATE device SET sequence=sequence+1")
            seq = self.db.execute("SELECT sequence FROM device").fetchone()[0]
            record_id = f"{seq:06d}"
            if len(record_id) > 12:
                raise OverflowError("Record sequence exhausted")
            body = json.dumps(dict(sample, id=record_id), separators=(",", ":"), allow_nan=False).encode()
            if len(body) > 512:
                raise ValueError("Telemetry exceeds 512 bytes")
            used = self.db.execute("SELECT coalesce(sum(length(body)),0) FROM parts").fetchone()[0]
            free = self.capacity_bytes - used - len(body)
            if free < 0:
                raise BufferError("Queue full, cycle was not stored")
            prior = self.db.execute("SELECT held,review FROM previous WHERE dep=?", (dep,)).fetchone()
            previous_held, previous_review = prior or (0, False)
            reason = None
            if usable and held > previous_held:
                reason = "ESCALATION" if previous_held else "NEW_ALERT"
            elif review and not previous_review:
                reason = "LOW_CONF"
            sql = "INSERT INTO parts VALUES (?,?,?,?,?,?,?,?,NULL)"
            self.db.execute(sql, (seq, dep, record_id, "telemetry", body, measured, None, None))
            outcome = "ineligible"
            if reason:
                outcome = "missing"
                if frame is not None:
                    jpeg = frame.jpeg
                    if not jpeg.startswith(b"\xff\xd8") or not jpeg.endswith(b"\xff\xd9"):
                        outcome = "invalid JPEG framing"
                    elif len(jpeg) > 40_000 or len(jpeg) > free:
                        outcome = "image exceeds limit or remaining capacity"
                    else:
                        try:
                            instant(frame.captured_at)
                        except (TypeError, ValueError):
                            outcome = "invalid capture time"
                        else:
                            self.db.execute(sql, (seq, dep, record_id, "evidence", jpeg, measured,
                                                  frame.captured_at, reason))
                            outcome = "queued"
            self.db.execute("INSERT OR REPLACE INTO previous VALUES (?,?,?)", (dep, held, review))
        return record_id, outcome

    def _next(self):
        # Telemetry first so an older missing image never delays later measurements.
        row = self.db.execute("""
            SELECT dep,id,part,body,captured,reason FROM parts WHERE rejected IS NULL
            ORDER BY (part='evidence'),measured,seq LIMIT 1
        """).fetchone()
        return Part(self.node_id, *row) if row else None

    def replay(self, delivery, send, clock=time.monotonic, sleep=time.sleep):
        """One sender per node. send(part, remaining_seconds) returns (HTTP status, JSON ACK).

        The transport must enforce the supplied total request deadline and disable redirects.
        An OSError denotes an ambiguous or failed exchange.
        """
        if delivery != "send":
            return 0
        deadline = clock() + 60
        acknowledged = 0
        while clock() < deadline and (part := self._next()):
            for attempt in range(3):
                remaining = deadline - clock()
                if remaining <= 0:
                    return acknowledged
                try:
                    status, ack = send(part, remaining)
                except OSError:
                    status, ack = 0, None
                key = (part.dep, part.id, part.part)
                if status == 200 and ack == part.acknowledgement():
                    with self.db:
                        self.db.execute("DELETE FROM parts WHERE dep=? AND id=? AND part=?", key)
                    acknowledged += 1
                    break
                if status in (400, 409, 413, 415, 422):
                    # Keep rejected bytes for inspection, including a dependent image.
                    with self.db:
                        self.db.execute("""UPDATE parts SET rejected=? WHERE dep=? AND id=?
                                           AND (part=? OR ?='telemetry')""", (status, *key, part.part))
                    break
                if status in (401, 403) or attempt == 2:
                    return acknowledged
                sleep(min(2 ** attempt, max(0, deadline - clock())))
        return acknowledged
