CREATE TABLE operator_accounts (
    username text PRIMARY KEY CHECK (username ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
    role text NOT NULL CHECK (role IN ('Officer','Maintenance','Viewer','Administrator')),
    salt bytea NOT NULL CHECK (octet_length(salt)=16),
    scrypt_v1 bytea NOT NULL CHECK (octet_length(scrypt_v1)=64),
    enabled boolean NOT NULL DEFAULT true,
    session_epoch uuid NOT NULL DEFAULT gen_random_uuid()
);
CREATE TABLE operator_sessions (
    token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest)=32),
    username text NOT NULL REFERENCES operator_accounts ON DELETE CASCADE,
    session_epoch uuid NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX operator_session_expiry ON operator_sessions(expires_at);

CREATE FUNCTION rotate_operator_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.session_epoch := gen_random_uuid();
    RETURN NEW;
END $$;
CREATE TRIGGER changed_operator_access BEFORE UPDATE OF enabled,role,salt,scrypt_v1 ON operator_accounts
FOR EACH ROW EXECUTE FUNCTION rotate_operator_epoch();

CREATE VIEW operator_simulated_images WITH (security_barrier=true) AS
SELECT e.node_id,e.dep,e.evidence_ref,e.captured_at,e.received_at,e.jpeg
FROM event_evidence e JOIN demo_deployments d USING (node_id,dep)
WHERE e.removed_at IS NULL;
