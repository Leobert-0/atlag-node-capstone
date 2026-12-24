SELECT d.node_id, d.dep, d.site, d.lat, d.lon, d.config_revision,
       CASE WHEN recent.received_at IS NOT NULL THEN
         CASE WHEN d.last_contact_at <= $1 THEN d.last_contact_at ELSE recent.received_at END
       END AS last_contact_at,
       latest.payload AS latest, latest.measured_at, latest.received_at, latest.applied_version,
       latest.upload_plan, latest.queued_readings,
       reports.pending_at, reports.failed_at, reports.no_photo_at,
       recent.payload->'q' AS last_received_flags, recent.received_at AS last_observation_received_at,
       coalesce(latest.payload->'next_min', recent.payload->'next_min') AS expected_interval_min,
       valid.payload->>'state' AS last_valid_state, valid.measured_at AS last_valid_at,
       opening.measured_at AS opened_at, ev.evidence_ref, ev.captured_at, ev.expires_at,
       ev.id AS evidence_record_id, ev.reason AS evidence_reason,
       ev.blockage AS evidence_blockage, ev.conf AS evidence_conf
FROM demo_deployments d
LEFT JOIN LATERAL (
    SELECT o.id,o.payload,o.measured_at,o.received_at,o.applied_version,o.upload_plan,o.queued_readings
    FROM demo_observations o WHERE (o.node_id,o.dep)=(d.node_id,d.dep)
      AND o.clock_trusted AND o.measured_at <= $1 AND o.received_at <= $1
    ORDER BY o.measured_at DESC,o.id DESC LIMIT 1
) latest ON true
-- Look up report times for the chosen reading only. LIMIT keeps this a lookup
-- by key. Without it the planner joins the whole view.
LEFT JOIN LATERAL (
    SELECT o.pending_at,o.failed_at,o.no_photo_at FROM demo_observations o
    WHERE (o.node_id,o.dep,o.id)=(d.node_id,d.dep,latest.id) LIMIT 1
) reports ON true
LEFT JOIN LATERAL (
    SELECT o.payload,o.received_at FROM demo_observations o WHERE (o.node_id,o.dep)=(d.node_id,d.dep)
      AND o.received_at <= $1 ORDER BY o.received_at DESC,o.id DESC LIMIT 1
) recent ON true
LEFT JOIN LATERAL (
    SELECT o.payload,o.measured_at FROM demo_observations o WHERE (o.node_id,o.dep)=(d.node_id,d.dep)
      AND o.clock_trusted AND o.payload->>'state' <> 'UNDETERMINED'
      AND o.measured_at <= $1 AND o.received_at <= $1
    ORDER BY o.measured_at DESC,o.id DESC LIMIT 1
) valid ON true
LEFT JOIN LATERAL (
    SELECT t.measured_at FROM demo_alert_transitions t
    WHERE (t.node_id,t.dep)=(d.node_id,d.dep) AND t.prior_alert IS NULL
      AND (t.measured_at,t.id) <= (latest.measured_at,latest.id) AND t.received_at <= $1
    ORDER BY t.measured_at DESC,t.id DESC LIMIT 1
) opening ON latest.payload->>'alert' IS NOT NULL
LEFT JOIN LATERAL (
    SELECT e.*, o.payload->>'blockage' AS blockage, o.payload->'conf' AS conf
    FROM demo_evidence e CROSS JOIN LATERAL (
        SELECT r.payload,r.clock_trusted,r.measured_at,r.received_at FROM demo_observations r
        WHERE (r.node_id,r.dep,r.id)=(d.node_id,d.dep,e.id) LIMIT 1
    ) o
    WHERE (e.node_id,e.dep)=(d.node_id,d.dep) AND o.clock_trusted
      AND o.measured_at <= $1 AND o.received_at <= $1 AND e.received_at <= $1 AND e.captured_at <= $1
    ORDER BY (e.id=latest.id) DESC,e.captured_at DESC,e.id DESC LIMIT 1
) ev ON true
WHERE d.start_at <= $1 AND (d.end_at IS NULL OR $1 < d.end_at)
  AND ($2::text IS NULL OR d.node_id=$2) AND ($3::text IS NULL OR d.dep=$3)
ORDER BY d.node_id,d.dep
