CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE nodes (
    node_id text PRIMARY KEY CHECK (node_id ~ '^[A-Za-z0-9_-]{1,8}$'),
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    simulated boolean NOT NULL,
    last_contact_at timestamptz
);

CREATE TABLE deployments (
    node_id text NOT NULL REFERENCES nodes,
    dep text NOT NULL CHECK (dep ~ '^[A-Za-z0-9_-]{1,8}$'),
    site text NOT NULL,
    lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lon double precision NOT NULL CHECK (lon BETWEEN -180 AND 180),
    config_revision text NOT NULL,
    roi_reference text NOT NULL,
    datum_reference text NOT NULL,
    mount_cm numeric NOT NULL CHECK (mount_cm > 0),
    reference_cm numeric NOT NULL CHECK (reference_cm > 0),
    start_at timestamptz NOT NULL,
    end_at timestamptz CHECK (end_at > start_at),
    PRIMARY KEY (node_id, dep),
    EXCLUDE USING gist (node_id WITH =, tstzrange(start_at,end_at,'[)') WITH &&)
);

CREATE TABLE observations (
    node_id text NOT NULL,
    dep text NOT NULL,
    id text NOT NULL CHECK (id ~ '^[A-Za-z0-9_-]{1,12}$'),
    measured_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    payload jsonb NOT NULL,
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    PRIMARY KEY (node_id, dep, id),
    FOREIGN KEY (node_id, dep) REFERENCES deployments
);
CREATE INDEX observation_history ON observations (node_id, dep, measured_at, id);

-- Immutable samples are the event source. Backfill is reconciled by measurement order.
CREATE VIEW alert_transitions AS
    SELECT node_id, dep, id, measured_at, received_at, prior_alert, alert
    FROM (
        SELECT node_id, dep, id, measured_at, received_at, payload->>'alert' AS alert,
               lag(payload->>'alert') OVER (PARTITION BY node_id, dep ORDER BY measured_at,id) AS prior_alert
        FROM observations WHERE NOT ((payload->'q') ? 'CLOCK_UNCERTAIN')
    ) ordered
    WHERE prior_alert IS DISTINCT FROM alert;

CREATE TABLE event_evidence (
    node_id text NOT NULL,
    dep text NOT NULL,
    id text NOT NULL,
    captured_at timestamptz NOT NULL,
    reason text NOT NULL CHECK (reason IN ('NEW_ALERT', 'ESCALATION', 'LOW_CONF')),
    received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    jpeg bytea NOT NULL CHECK (octet_length(jpeg) BETWEEN 4 AND 40000),
    PRIMARY KEY (node_id, dep, id),
    FOREIGN KEY (node_id, dep, id) REFERENCES observations
);
