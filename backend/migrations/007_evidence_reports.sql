-- A delayed retry must not erase an earlier failure or change its receipt time.
CREATE TABLE evidence_reports (
    node_id text NOT NULL, dep text NOT NULL, id text NOT NULL,
    status text NOT NULL CHECK (status IN ('PENDING','NONE','FAILED')),
    received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    PRIMARY KEY (node_id,dep,id,status),
    FOREIGN KEY (node_id,dep,id) REFERENCES observations
);

-- Keep the existing simulation boundary and reader grants. Expose only
-- receipt times so an earlier evaluation cannot see a future report.
CREATE OR REPLACE VIEW demo_observations WITH (security_barrier=true) AS
SELECT o.node_id, o.dep, o.id, o.measured_at, o.received_at, o.payload,
       NOT ((o.payload->'q') ? 'CLOCK_UNCERTAIN') AS clock_trusted,
       p.received_at AS pending_at, f.received_at AS failed_at, n.received_at AS no_photo_at
FROM observations o JOIN demo_deployments d USING (node_id,dep)
LEFT JOIN evidence_reports p ON (p.node_id,p.dep,p.id)=(o.node_id,o.dep,o.id) AND p.status='PENDING'
LEFT JOIN evidence_reports f ON (f.node_id,f.dep,f.id)=(o.node_id,o.dep,o.id) AND f.status='FAILED'
LEFT JOIN evidence_reports n ON (n.node_id,n.dep,n.id)=(o.node_id,o.dep,o.id) AND n.status='NONE';
