-- One decision per suggested pair. RELATED originals stay in the same split.
CREATE TABLE comparisons (
  photo uuid NOT NULL REFERENCES photos ON DELETE CASCADE,
  other uuid NOT NULL REFERENCES photos ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('RELATED','DISTINCT')),
  actor text NOT NULL REFERENCES operator_accounts,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (photo,other), CHECK (photo <> other)
);
-- A failed export can leave a gap in the version numbers.
CREATE TABLE releases (
  version integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE, originals integer NOT NULL,
  originals_sha256 text NOT NULL, rois_sha256 text NOT NULL,
  actor text NOT NULL REFERENCES operator_accounts,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
GRANT SELECT, INSERT, UPDATE(decision,actor,recorded_at) ON comparisons TO dataset_web;
GRANT SELECT, INSERT ON releases TO dataset_web;
