-- Reuse the append-only officer audit and request IDs. An escalation has a
-- private reason in note and cannot double as the acknowledgement.
ALTER TABLE officer_actions ADD COLUMN escalated boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT critical_escalation CHECK (
        NOT escalated OR (severity='CRITICAL' AND NOT acknowledged)
    );
CREATE UNIQUE INDEX one_escalation_per_transition ON officer_actions(node_id,dep,transition_id)
    WHERE escalated;
CREATE UNIQUE INDEX one_escalation_per_record ON officer_actions(node_id,dep,record_id)
    WHERE escalated;

-- Share from the reviewed observation forward, never the entire installation.
-- A release (including one filled in later) cuts off that grant. Tie ordering
-- matches the device alert history. No officer identities or notes in this view.
CREATE VIEW demo_escalated_observations WITH (security_barrier=true) AS
SELECT o.node_id,o.dep,o.id FROM demo_observations o
WHERE o.clock_trusted AND o.payload->>'alert'='CRITICAL' AND EXISTS (
    SELECT 1 FROM officer_actions a JOIN demo_observations reviewed
      ON (reviewed.node_id,reviewed.dep,reviewed.id)=(a.node_id,a.dep,a.record_id)
    WHERE a.escalated AND (a.node_id,a.dep)=(o.node_id,o.dep)
      AND (reviewed.measured_at,reviewed.id) <= (o.measured_at,o.id)
      AND NOT EXISTS (
          SELECT 1 FROM demo_observations step
          WHERE (step.node_id,step.dep)=(o.node_id,o.dep) AND step.clock_trusted
            AND (step.measured_at,step.id) > (reviewed.measured_at,reviewed.id)
            AND (step.measured_at,step.id) <= (o.measured_at,o.id)
            AND step.payload->>'alert' IS DISTINCT FROM 'CRITICAL'
      )
);
