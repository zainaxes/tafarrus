-- Private, additive content store. The original media and corpus tables stay intact.
CREATE SCHEMA IF NOT EXISTS tadabbur;
REVOKE ALL ON SCHEMA tadabbur FROM PUBLIC;
SET LOCAL search_path = tadabbur, pg_catalog;
CREATE TABLE IF NOT EXISTS sources (
  source_id text PRIMARY KEY, domain text NOT NULL, bucket text, object_key text, etag text,
  bytes bigint CHECK (bytes >= 0), sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  provenance jsonb NOT NULL DEFAULT '{}', quarantined boolean NOT NULL DEFAULT false,
  UNIQUE (bucket,object_key,sha256)
);
CREATE TABLE IF NOT EXISTS editions (
  edition_id text PRIMARY KEY, domain text NOT NULL, kind text NOT NULL,
  lang text NOT NULL CHECK (lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]+)*$'),
  direction text CHECK (direction IN ('rtl','ltr')), title text, metadata jsonb NOT NULL DEFAULT '{}',
  UNIQUE (domain,edition_id)
);
CREATE TABLE IF NOT EXISTS entities (
  canonical_id text PRIMARY KEY, domain text NOT NULL,
  CHECK (split_part(canonical_id,':',1)=domain AND length(split_part(canonical_id,':',2))>0),
  UNIQUE (domain,canonical_id)
);
CREATE TABLE IF NOT EXISTS documents (
  canonical_id text NOT NULL, domain text NOT NULL, edition_id text NOT NULL,
  source_id text NOT NULL REFERENCES sources, locator jsonb NOT NULL,
  body text CHECK (length(btrim(body))>0), metadata jsonb NOT NULL DEFAULT '{}',
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (canonical_id,edition_id),
  FOREIGN KEY (domain,canonical_id) REFERENCES entities(domain,canonical_id),
  FOREIGN KEY (domain,edition_id) REFERENCES editions(domain,edition_id),
  CHECK (body IS NULL OR content_sha256=encode(sha256(convert_to(body,'UTF8')),'hex')),
  CHECK (domain<>'quran' OR canonical_id ~ '^quran:[1-9][0-9]*:[1-9][0-9]*$'),
  CHECK (domain<>'hadith' OR canonical_id ~ '^hadith:[a-z0-9_-]+:[a-z0-9.]+$'),
  CHECK (domain<>'masail' OR canonical_id ~ '^masail:[a-z0-9_-]+:v[0-9]+:p[0-9]+:m[0-9]+$'),
  UNIQUE(canonical_id,edition_id,content_sha256)
);
CREATE INDEX IF NOT EXISTS doc_edition ON documents (edition_id,canonical_id);
CREATE INDEX IF NOT EXISTS doc_source ON documents(source_id);
CREATE INDEX IF NOT EXISTS doc_search ON documents USING gin
  (to_tsvector('simple'::regconfig, public.taffarus_norm_text(body))) WHERE body IS NOT NULL;
CREATE TABLE IF NOT EXISTS verification_passports (
  canonical_id text NOT NULL, edition_id text NOT NULL, content_sha256 text NOT NULL,
  source_verified boolean NOT NULL DEFAULT false, identity_verified boolean NOT NULL DEFAULT false,
  integrity_verified boolean NOT NULL DEFAULT false, rights_verified boolean NOT NULL DEFAULT false,
  scholarly_reviewed boolean NOT NULL DEFAULT false, reviewer_name text, reviewed_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (canonical_id,edition_id),
  FOREIGN KEY (canonical_id,edition_id,content_sha256) REFERENCES documents(canonical_id,edition_id,content_sha256),
  CHECK (NOT scholarly_reviewed OR (nullif(btrim(reviewer_name),'') IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK (NOT rights_verified OR nullif(btrim(evidence->>'rights'),'') IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS entity_links (
  source_id text REFERENCES entities, target_id text REFERENCES entities, relation_type text NOT NULL,
  evidence_ref text NOT NULL, reviewed boolean NOT NULL DEFAULT false,
  PRIMARY KEY(source_id,target_id,relation_type,evidence_ref)
);
CREATE TABLE IF NOT EXISTS query_aliases (
  canonical_id text REFERENCES entities, lang text NOT NULL, phrase text NOT NULL,
  PRIMARY KEY (lang,phrase,canonical_id)
);
CREATE TABLE IF NOT EXISTS corrections_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, canonical_id text NOT NULL REFERENCES entities,
  edition_id text NOT NULL REFERENCES editions, evidence_ref text NOT NULL,
  reason text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION reject_correction_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Append corrections only'; END $$;
CREATE OR REPLACE TRIGGER corrections_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON corrections_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_correction_change();
CREATE TABLE IF NOT EXISTS corpus_releases (
  version text PRIMARY KEY, registry_sha256 text NOT NULL CHECK (registry_sha256 ~ '^[a-f0-9]{64}$'),
  published_at timestamptz
);
CREATE TABLE IF NOT EXISTS release_items (
  version text REFERENCES corpus_releases, canonical_id text, edition_id text, content_sha256 text NOT NULL,
  PRIMARY KEY(version,canonical_id,edition_id),
  FOREIGN KEY(canonical_id,edition_id,content_sha256) REFERENCES documents(canonical_id,edition_id,content_sha256)
);
CREATE TABLE IF NOT EXISTS vector_sync_state (
  canonical_id text, edition_id text, vector_index text, embedding_model text NOT NULL, content_sha256 text NOT NULL,
  synced_at timestamptz, PRIMARY KEY(canonical_id,edition_id,vector_index),
  FOREIGN KEY(canonical_id,edition_id,content_sha256) REFERENCES documents(canonical_id,edition_id,content_sha256)
);
CREATE TABLE IF NOT EXISTS indexnow_queue (
  version text, canonical_id text, edition_id text, notified_at timestamptz,
  PRIMARY KEY(version,canonical_id,edition_id),
  FOREIGN KEY(version,canonical_id,edition_id) REFERENCES release_items
);
CREATE OR REPLACE VIEW published_documents WITH (security_barrier=true) AS
  SELECT d.*,r.version FROM documents d JOIN sources s USING (source_id)
  JOIN verification_passports p USING (canonical_id,edition_id,content_sha256)
  JOIN release_items i USING (canonical_id,edition_id,content_sha256)
  JOIN corpus_releases r USING(version)
  WHERE NOT s.quarantined AND p.source_verified AND p.identity_verified AND p.integrity_verified
    AND d.metadata->>'source_disagreement' IS DISTINCT FROM 'true'
    AND p.rights_verified AND p.scholarly_reviewed AND r.published_at IS NOT NULL
    AND r.version=(SELECT version FROM corpus_releases WHERE published_at IS NOT NULL ORDER BY published_at DESC,version DESC LIMIT 1);
REVOKE ALL ON ALL TABLES IN SCHEMA tadabbur FROM PUBLIC;
