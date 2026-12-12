-- Keep the immutable receipt after retiring JPEG bytes. Replays still match
-- their original digest and capture time without recreating an expired image.
ALTER TABLE event_evidence
    ALTER COLUMN jpeg DROP NOT NULL,
    ADD COLUMN removed_at timestamptz,
    ADD COLUMN incident_holds text[] NOT NULL DEFAULT '{}',
    ADD CHECK ((removed_at IS NULL) = (jpeg IS NOT NULL)),
    ADD CHECK (removed_at IS NULL OR cardinality(incident_holds) = 0);

CREATE TABLE evidence_retention_events (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    evidence_ref uuid NOT NULL REFERENCES event_evidence(evidence_ref),
    action text NOT NULL CHECK (action IN ('hold','release','purge')),
    incident text,
    recorded_at timestamptz NOT NULL,
    db_actor text NOT NULL DEFAULT current_user,
    CHECK ((action = 'purge') = (incident IS NULL))
);
