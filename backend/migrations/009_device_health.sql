-- Optional reports belong to an immutable observation, including on replay.
ALTER TABLE observations
    ADD COLUMN upload_plan text CHECK (upload_plan IN ('EACH','BATCH_2','SUSPENDED')),
    ADD COLUMN queued_readings integer CHECK (queued_readings >= 0);

CREATE OR REPLACE VIEW demo_observations WITH (security_barrier=true) AS
SELECT o.node_id, o.dep, o.id, o.measured_at, o.received_at, o.payload,
       NOT ((o.payload->'q') ? 'CLOCK_UNCERTAIN') AS clock_trusted,
       p.received_at AS pending_at, f.received_at AS failed_at, n.received_at AS no_photo_at,
       o.applied_version, o.upload_plan, o.queued_readings
FROM observations o JOIN demo_deployments d USING (node_id,dep)
LEFT JOIN evidence_reports p ON (p.node_id,p.dep,p.id)=(o.node_id,o.dep,o.id) AND p.status='PENDING'
LEFT JOIN evidence_reports f ON (f.node_id,f.dep,f.id)=(o.node_id,o.dep,o.id) AND f.status='FAILED'
LEFT JOIN evidence_reports n ON (n.node_id,n.dep,n.id)=(o.node_id,o.dep,o.id) AND n.status='NONE';

-- Existing events have no recorded context. Do not backfill them from current data.
ALTER TABLE demo_health_events
    DROP CONSTRAINT demo_health_events_contact_check,
    ADD CHECK (contact IN ('ONLINE','STALE','OFFLINE','NEVER_SEEN','UNKNOWN','SUSPENDED')),
    ADD COLUMN last_contact_at timestamptz,
    ADD COLUMN measured_at timestamptz,
    ADD COLUMN details jsonb CHECK (jsonb_typeof(details) = 'object');
