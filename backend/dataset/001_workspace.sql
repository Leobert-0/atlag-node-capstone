-- Dedicated cluster for the labeling tool. No grants on monitoring data.
CREATE TABLE operator_accounts (
  username text PRIMARY KEY CHECK (username ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  role text NOT NULL CHECK (role IN ('Administrator','Reviewer')),
  salt bytea NOT NULL CHECK (octet_length(salt)=16),
  scrypt_v1 bytea NOT NULL CHECK (octet_length(scrypt_v1)=64),
  enabled boolean NOT NULL DEFAULT true,
  session_epoch uuid NOT NULL DEFAULT gen_random_uuid(),
  version integer NOT NULL DEFAULT 1
);
CREATE FUNCTION rotate_operator_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.session_epoch := gen_random_uuid(); RETURN NEW; END $$;
CREATE TRIGGER changed_operator_access BEFORE UPDATE OF enabled,role,salt,scrypt_v1 ON operator_accounts
FOR EACH ROW EXECUTE FUNCTION rotate_operator_epoch();
CREATE TABLE operator_sessions (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest)=32),
  username text NOT NULL REFERENCES operator_accounts,
  session_epoch uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE administration_events (
  actor text NOT NULL REFERENCES operator_accounts, recorded_at timestamptz NOT NULL DEFAULT now(),
  operation text NOT NULL, subject text NOT NULL, version integer NOT NULL, changes jsonb NOT NULL
);
CREATE TABLE crops (
  collection text NOT NULL CHECK (collection IN ('practice','study')),
  roi_version text NOT NULL, site text NOT NULL, deployment text NOT NULL,
  box integer[4] NOT NULL, dimensions integer[2] NOT NULL,
  PRIMARY KEY(collection,roi_version)
);
CREATE TABLE photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), collection text NOT NULL, roi_version text NOT NULL,
  metadata jsonb NOT NULL, sha256 text NOT NULL UNIQUE CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  signature bit(64) NOT NULL, flags text[] NOT NULL, original bytea NOT NULL, preview bytea NOT NULL,
  added_by text NOT NULL REFERENCES operator_accounts, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (collection,roi_version) REFERENCES crops
);
CREATE TYPE photo_label AS ENUM ('CLEAR','PARTIAL','SEVERE','UNASSESSABLE');
CREATE TABLE reviews (
  photo uuid NOT NULL REFERENCES photos ON DELETE CASCADE, position integer NOT NULL CHECK(position BETWEEN 1 AND 3),
  actor text NOT NULL REFERENCES operator_accounts, label photo_label NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(photo,position), UNIQUE(photo,actor)
);
CREATE ROLE dataset_web;
GRANT SELECT, INSERT, UPDATE(salt,scrypt_v1,version,enabled) ON operator_accounts TO dataset_web;
GRANT SELECT, INSERT, DELETE ON operator_sessions TO dataset_web;
GRANT SELECT, INSERT ON crops,reviews TO dataset_web;
GRANT INSERT ON administration_events TO dataset_web;
GRANT SELECT, INSERT, DELETE, UPDATE(flags) ON photos TO dataset_web;
