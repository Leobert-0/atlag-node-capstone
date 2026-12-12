ALTER TABLE event_evidence ADD COLUMN evidence_ref uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;

-- The demo reader gets privileges on these views only. Field nodes, credentials
-- and image bytes are outside the read interface, including direct object lookups.
CREATE VIEW demo_deployments WITH (security_barrier=true) AS
SELECT d.node_id, d.dep, d.site, d.lat, d.lon, d.config_revision, d.start_at, d.end_at,
       n.last_contact_at
FROM deployments d JOIN nodes n USING (node_id) WHERE n.simulated;

CREATE VIEW demo_observations WITH (security_barrier=true) AS
SELECT o.node_id, o.dep, o.id, o.measured_at, o.received_at, o.payload,
       NOT ((o.payload->'q') ? 'CLOCK_UNCERTAIN') AS clock_trusted
FROM observations o JOIN demo_deployments d USING (node_id,dep);

CREATE VIEW demo_alert_transitions WITH (security_barrier=true) AS
SELECT t.* FROM alert_transitions t JOIN demo_deployments d USING (node_id,dep);

CREATE VIEW demo_evidence WITH (security_barrier=true) AS
SELECT e.node_id, e.dep, e.id, e.evidence_ref, e.captured_at, e.received_at, e.reason,
       e.captured_at + interval '720 hours' AS expires_at
FROM event_evidence e JOIN demo_deployments d USING (node_id,dep);

CREATE TABLE demo_health_events (
    node_id text NOT NULL, dep text NOT NULL, checked_at timestamptz NOT NULL,
    contact text NOT NULL CHECK (contact IN ('ONLINE','STALE','OFFLINE','NEVER_SEEN','UNKNOWN')),
    reading text NOT NULL CHECK (reading IN ('FRESH','STALE','UNAVAILABLE')),
    PRIMARY KEY (node_id,dep,checked_at),
    FOREIGN KEY (node_id,dep) REFERENCES deployments
);
