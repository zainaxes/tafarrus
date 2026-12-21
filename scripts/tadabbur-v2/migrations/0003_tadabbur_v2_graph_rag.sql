CREATE TABLE IF NOT EXISTS entity_links (
  source_id TEXT NOT NULL REFERENCES entities(canonical_id),
  target_id TEXT NOT NULL REFERENCES entities(canonical_id),
  relation_type TEXT NOT NULL CHECK(relation_type IN ('cites','explains','translates','authored_by','about_topic','related_hadith','related_masla','audio_mentions')),
  evidence_ref TEXT NOT NULL CHECK(length(trim(evidence_ref))>0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','verified','withdrawn')),
  PRIMARY KEY(source_id,target_id,relation_type)
);
CREATE INDEX IF NOT EXISTS inbound_links ON entity_links(target_id,relation_type,status);
CREATE TABLE IF NOT EXISTS topic_hubs (
  canonical_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(canonical_id),
  slug TEXT UNIQUE NOT NULL, CHECK(canonical_id='topic:'||slug)
);
CREATE TABLE IF NOT EXISTS topic_hub_links (
  topic_id TEXT NOT NULL REFERENCES topic_hubs(canonical_id),
  canonical_id TEXT NOT NULL REFERENCES entities(canonical_id),
  ordinal INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(topic_id,canonical_id)
);
CREATE TABLE IF NOT EXISTS query_aliases (
  canonical_id TEXT NOT NULL REFERENCES entities(canonical_id),
  lang_code TEXT NOT NULL, phrase TEXT NOT NULL, normalized TEXT NOT NULL,
  PRIMARY KEY(canonical_id,lang_code,normalized)
);
CREATE INDEX IF NOT EXISTS alias_match ON query_aliases(normalized,lang_code);
CREATE TABLE IF NOT EXISTS vector_sync_state (
  canonical_id TEXT NOT NULL, edition_id TEXT NOT NULL, vector_index TEXT NOT NULL,
  vector_id TEXT NOT NULL UNIQUE, content_sha256 TEXT NOT NULL, embedding_model TEXT NOT NULL,
  synced_at TEXT, PRIMARY KEY(canonical_id,edition_id,vector_index),
  FOREIGN KEY(canonical_id,edition_id) REFERENCES localized_texts(canonical_id,edition_id)
);
CREATE INDEX IF NOT EXISTS pending_vectors ON vector_sync_state(vector_index,synced_at);
