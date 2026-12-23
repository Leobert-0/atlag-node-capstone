-- A separate maintenance login can clear candidate bytes without reading
-- images, incident identifiers, credentials or non-simulated records.
CREATE VIEW simulated_purge_candidates WITH (security_barrier=true) AS
SELECT evidence_ref, captured_at, jpeg, removed_at FROM event_evidence
WHERE removed_at IS NULL AND cardinality(incident_holds)=0
  AND node_id IN (SELECT node_id FROM nodes WHERE simulated);

CREATE INDEX pending_evidence_expiry ON event_evidence(captured_at)
    WHERE removed_at IS NULL AND cardinality(incident_holds)=0;

-- A replay with an earlier evaluation clock must not advertise a purged JPEG.
CREATE OR REPLACE VIEW demo_evidence WITH (security_barrier=true) AS
SELECT e.node_id, e.dep, e.id,
       CASE WHEN e.removed_at IS NULL THEN e.evidence_ref END AS evidence_ref,
       e.captured_at, e.received_at, e.reason, e.captured_at + interval '720 hours' AS expires_at
FROM event_evidence e JOIN demo_deployments d USING (node_id,dep);
