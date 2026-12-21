-- One simulation intent per uninterrupted, device-held Critical alert.
-- Its triggering record stays fixed even if backfill changes alert_transitions.
CREATE TABLE critical_notifications (
    node_id text NOT NULL, dep text NOT NULL, id text NOT NULL,
    queued_at timestamptz NOT NULL,
    ended_at timestamptz,
    status text NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','RETRY','DELIVERED','FAILED','UNCONFIRMED','CANCELLED')),
    next_attempt_at timestamptz,
    cancelled_reason text CHECK (cancelled_reason IN ('INACTIVE','ALERT_ENDED','STALE')),
    PRIMARY KEY (node_id,dep,id),
    FOREIGN KEY (node_id,dep,id) REFERENCES observations,
    CHECK ((status IN ('PENDING','RETRY')) = (next_attempt_at IS NOT NULL)),
    CHECK ((status='CANCELLED') = (cancelled_reason IS NOT NULL))
);
CREATE UNIQUE INDEX one_critical_notification ON critical_notifications(node_id,dep)
    WHERE ended_at IS NULL;
CREATE INDEX due_notifications ON critical_notifications(next_attempt_at)
    WHERE next_attempt_at IS NOT NULL;

CREATE TABLE notification_attempts (
    node_id text NOT NULL, dep text NOT NULL, id text NOT NULL,
    attempt smallint NOT NULL CHECK (attempt BETWEEN 1 AND 3),
    attempted_at timestamptz NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('DELIVERED','FAILED','UNCONFIRMED')),
    reason text CHECK (reason IN ('UNAVAILABLE','REJECTED','REPLY_LOST')),
    PRIMARY KEY (node_id,dep,id,attempt),
    FOREIGN KEY (node_id,dep,id) REFERENCES critical_notifications,
    CHECK ((outcome='DELIVERED') = (reason IS NULL)),
    CHECK ((outcome='UNCONFIRMED') = (reason='REPLY_LOST'))
);

-- The simulated provider's inbox. Retries use the original identity.
CREATE TABLE simulated_deliveries (
    node_id text NOT NULL, dep text NOT NULL, id text NOT NULL,
    delivered_at timestamptz NOT NULL,
    PRIMARY KEY (node_id,dep,id),
    FOREIGN KEY (node_id,dep,id) REFERENCES critical_notifications
);

CREATE VIEW demo_critical_notifications WITH (security_barrier=true) AS
SELECT n.node_id,n.dep,n.id AS record_id,o.measured_at,n.queued_at,n.status,
       n.next_attempt_at,n.cancelled_reason,
       CASE WHEN n.status='DELIVERED' THEN s.delivered_at END AS delivered_at,
       CASE WHEN n.status='DELIVERED' THEN
         round(extract(epoch FROM s.delivered_at - n.queued_at)*1000)::float8 END AS latency_ms,
       ARRAY(SELECT jsonb_build_object('attempt',a.attempt,'attempted_at',a.attempted_at,
                                      'outcome',a.outcome,'reason',a.reason)
             FROM notification_attempts a WHERE (a.node_id,a.dep,a.id)=(n.node_id,n.dep,n.id)
             ORDER BY a.attempt) AS attempts
FROM critical_notifications n
JOIN demo_deployments d USING (node_id,dep)
JOIN observations o USING (node_id,dep,id)
LEFT JOIN simulated_deliveries s USING (node_id,dep,id);
