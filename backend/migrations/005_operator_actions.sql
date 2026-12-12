CREATE TABLE officer_actions (
    request_id uuid PRIMARY KEY,
    node_id text NOT NULL,
    dep text NOT NULL,
    transition_id text NOT NULL,
    record_id text NOT NULL,
    severity text NOT NULL CHECK (severity IN ('MAINTENANCE_ALERT','WARNING','CRITICAL')),
    actor text NOT NULL REFERENCES operator_accounts(username),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    acknowledged boolean NOT NULL,
    note text NOT NULL CHECK (length(note) <= 300 AND (acknowledged OR length(btrim(note)) > 0)),
    FOREIGN KEY (node_id,dep,transition_id) REFERENCES observations,
    FOREIGN KEY (node_id,dep,record_id) REFERENCES observations
);
CREATE INDEX deployment_actions ON officer_actions(node_id,dep,recorded_at);
CREATE UNIQUE INDEX one_acknowledgement ON officer_actions(node_id,dep,transition_id) WHERE acknowledged;

CREATE TABLE site_thresholds (
    node_id text NOT NULL,
    dep text NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    effective_at timestamptz NOT NULL,
    warning_pct double precision NOT NULL,
    critical_pct double precision NOT NULL,
    warning_rise_cm double precision NOT NULL,
    critical_rise_cm double precision NOT NULL,
    PRIMARY KEY (node_id,dep,version),
    FOREIGN KEY (node_id,dep) REFERENCES deployments,
    CHECK (0 < warning_pct AND warning_pct < critical_pct AND critical_pct <= 100),
    CHECK (0 < warning_rise_cm AND warning_rise_cm <= critical_rise_cm AND critical_rise_cm < 'Infinity')
);

ALTER TABLE operator_accounts ADD COLUMN version integer NOT NULL DEFAULT 1;
CREATE TABLE administration_events (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor text NOT NULL REFERENCES operator_accounts(username),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    operation text NOT NULL CHECK (operation IN ('account','register','relocate','thresholds')),
    subject text NOT NULL,
    dep text,
    version integer NOT NULL,
    changes jsonb NOT NULL
);

-- The web login can register simulated devices and close simulated installations.
CREATE VIEW simulation_nodes AS
SELECT node_id, token_hash, simulated FROM nodes WHERE simulated WITH CASCADED CHECK OPTION;
CREATE VIEW simulation_sites AS
SELECT * FROM deployments WHERE node_id IN (SELECT node_id FROM nodes WHERE simulated)
WITH CASCADED CHECK OPTION;
CREATE VIEW managed_accounts AS SELECT username, role, enabled, version FROM operator_accounts;

CREATE VIEW simulation_settings AS
SELECT d.node_id,d.dep,d.start_at,d.end_at,d.config_revision,d.reference_cm::float8 AS reference_cm,
       coalesce(t.version,0) AS version,coalesce(t.effective_at,d.start_at) AS effective_at,
       coalesce(t.warning_pct,50) AS warning_pct,coalesce(t.critical_pct,80) AS critical_pct,
       coalesce(t.warning_rise_cm,1) AS warning_rise_cm,coalesce(t.critical_rise_cm,2) AS critical_rise_cm
FROM simulation_sites d LEFT JOIN LATERAL (
    SELECT * FROM site_thresholds c WHERE (c.node_id,c.dep)=(d.node_id,d.dep)
    ORDER BY version DESC LIMIT 1
) t ON true;
