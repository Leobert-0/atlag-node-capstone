-- Account history is returned in the administration API. Allow only the
-- public account fields and keep signed-in password changes payload-free.
ALTER TABLE administration_events ADD CONSTRAINT account_event_fields CHECK (
    CASE operation
        WHEN 'account' THEN dep IS NULL AND actor <> subject
            AND subject ~ '^[a-z0-9][a-z0-9._-]{0,63}$'
            AND changes->>'role' IN ('Officer','Maintenance','Viewer','Administrator')
            AND jsonb_typeof(changes->'enabled') = 'boolean'
            AND changes = jsonb_build_object('role',changes->>'role','enabled',changes->'enabled')
        WHEN 'password' THEN dep IS NULL AND actor = subject AND changes = '{}'::jsonb
        ELSE true
    END IS TRUE
);
