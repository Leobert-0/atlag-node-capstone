-- NULL preserves the distinction between an unreported revision and version 0.
ALTER TABLE observations ADD COLUMN applied_version integer CHECK (applied_version >= 0);

-- Retain version 0 for pre-change backlog as well as every administrator edit.
CREATE VIEW simulation_revisions WITH (security_barrier=true) AS
SELECT d.node_id,d.dep,d.start_at,d.end_at,d.config_revision,d.reference_cm::float8 AS reference_cm,
       0 AS version,d.start_at AS effective_at,50::float8 AS warning_pct,80::float8 AS critical_pct,
       1::float8 AS warning_rise_cm,2::float8 AS critical_rise_cm
FROM simulation_sites d
UNION ALL
SELECT d.node_id,d.dep,d.start_at,d.end_at,d.config_revision,d.reference_cm::float8,
       t.version,t.effective_at,t.warning_pct,t.critical_pct,t.warning_rise_cm,t.critical_rise_cm
FROM simulation_sites d JOIN site_thresholds t USING (node_id,dep);

CREATE OR REPLACE VIEW simulation_settings AS
SELECT DISTINCT ON (node_id,dep) * FROM simulation_revisions
ORDER BY node_id,dep,version DESC;

CREATE OR REPLACE VIEW demo_observations WITH (security_barrier=true) AS
SELECT o.node_id, o.dep, o.id, o.measured_at, o.received_at, o.payload,
       NOT ((o.payload->'q') ? 'CLOCK_UNCERTAIN') AS clock_trusted,
       p.received_at AS pending_at, f.received_at AS failed_at, n.received_at AS no_photo_at,
       o.applied_version
FROM observations o JOIN demo_deployments d USING (node_id,dep)
LEFT JOIN evidence_reports p ON (p.node_id,p.dep,p.id)=(o.node_id,o.dep,o.id) AND p.status='PENDING'
LEFT JOIN evidence_reports f ON (f.node_id,f.dep,f.id)=(o.node_id,o.dep,o.id) AND f.status='FAILED'
LEFT JOIN evidence_reports n ON (n.node_id,n.dep,n.id)=(o.node_id,o.dep,o.id) AND n.status='NONE';
