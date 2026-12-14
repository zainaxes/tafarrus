-- =============================================================================
-- Taffarus SEO, AEO & Multilingual Search — Phase 1 D1 Migration
-- Extends `0001_tadabbur_d1.sql` additively with:
--   1. Canonical Hadith Families & Isnad/Matn/Stub deduplication columns
--   2. Pairwise Hadith Similarity Audit Queue (`hadith_similarity_edges`)
--   3. Quran 114-Surah & 6,236-Ayah Search/SEO Index (`quran_surahs_index`, `quran_ayahs_index`, `quran_fts`)
--   4. Multilingual Closed Topic Taxonomy (`topic_hubs`, `topic_hubs_fts`, `topic_hub_links`)
--   5. Bidirectional Cross-Reference Graph (`entity_citations`)
--   6. Timestamped Media Segments & Transcript Index (`media_segments_index`, `media_segments_fts`)
--   7. Crawler Outbox (`indexnow_queue`) & Batch Job Tracking (`seo_job_runs`)
--
-- Reversible via `docs/seo/rollbacks/0003_seo_hadith_families_and_hubs_rollback.sql`.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. Canonical Hadith Families (Parent Entity for Deduplicated Chains)
-- Note: Deliberately omits a single forced family authenticity grade so
-- conflicting classical Muhaddith assessments across chains stay explicit.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hadith_families (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  slug                TEXT UNIQUE NOT NULL,
  narrative_title_en  TEXT NOT NULL,
  narrative_title_ur  TEXT,
  primary_hadith_id   TEXT REFERENCES hadith_entries(id) ON DELETE SET NULL,
  member_count        INTEGER NOT NULL DEFAULT 1,
  seo_tier            INTEGER NOT NULL DEFAULT 2 CHECK (seo_tier IN (1, 2, 3)),
  is_manual_lock      INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_lock IN (0, 1)),
  editorial_status    TEXT NOT NULL DEFAULT 'auto'
                        CHECK (editorial_status IN ('auto', 'reviewed', 'approved', 'hold')),
  last_tagged_at      INTEGER,
  created_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_hadith_families_tier
  ON hadith_families (seo_tier, editorial_status, member_count DESC);

CREATE INDEX IF NOT EXISTS idx_hadith_families_primary
  ON hadith_families (primary_hadith_id);

-- -----------------------------------------------------------------------------
-- 2. Extend `hadith_entries` with Isnad/Matn Split, Normalization & Family Roles
-- Original `text_arabic`, `text_english`, `text_urdu`, `classical_grade`, and
-- `classical_grader` remain untouched.
-- -----------------------------------------------------------------------------
ALTER TABLE hadith_entries ADD COLUMN isnad_ar TEXT;
ALTER TABLE hadith_entries ADD COLUMN matn_ar TEXT;
ALTER TABLE hadith_entries ADD COLUMN matn_ar_norm TEXT;
ALTER TABLE hadith_entries ADD COLUMN matn_dedup_norm TEXT;
ALTER TABLE hadith_entries ADD COLUMN tail_commentary_ar TEXT;
ALTER TABLE hadith_entries ADD COLUMN matn_word_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hadith_entries ADD COLUMN narrative_title_en TEXT;
ALTER TABLE hadith_entries ADD COLUMN narrative_title_ur TEXT;
ALTER TABLE hadith_entries ADD COLUMN alt_refs_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE hadith_entries ADD COLUMN is_stub_narration INTEGER NOT NULL DEFAULT 0 CHECK (is_stub_narration IN (0, 1));
ALTER TABLE hadith_entries ADD COLUMN stub_parent_id TEXT;
ALTER TABLE hadith_entries ADD COLUMN family_id INTEGER REFERENCES hadith_families(id) ON DELETE SET NULL;
ALTER TABLE hadith_entries ADD COLUMN canonical_role TEXT NOT NULL DEFAULT 'standalone'
  CHECK (canonical_role IN ('primary', 'duplicate_chain', 'related_variant', 'stub_parent', 'standalone'));
ALTER TABLE hadith_entries ADD COLUMN similarity_to_lead REAL NOT NULL DEFAULT 1.0;
ALTER TABLE hadith_entries ADD COLUMN split_confidence TEXT NOT NULL DEFAULT 'low'
  CHECK (split_confidence IN ('high', 'medium', 'low'));
ALTER TABLE hadith_entries ADD COLUMN seo_tier INTEGER NOT NULL DEFAULT 2 CHECK (seo_tier IN (1, 2, 3));
ALTER TABLE hadith_entries ADD COLUMN is_manual_lock INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_lock IN (0, 1));
ALTER TABLE hadith_entries ADD COLUMN last_tagged_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_hadith_entries_family_role
  ON hadith_entries (family_id, canonical_role);

CREATE INDEX IF NOT EXISTS idx_hadith_entries_seo_tier
  ON hadith_entries (canonical_role, seo_tier, book_slug);

CREATE INDEX IF NOT EXISTS idx_hadith_entries_stub_parent
  ON hadith_entries (stub_parent_id);

CREATE INDEX IF NOT EXISTS idx_hadith_entries_matn_norm
  ON hadith_entries (matn_ar_norm);

-- -----------------------------------------------------------------------------
-- 3. Pairwise Hadith Similarity Audit & Override Queue
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hadith_similarity_edges (
  hadith_a_id         TEXT NOT NULL REFERENCES hadith_entries(id) ON DELETE CASCADE,
  hadith_b_id         TEXT NOT NULL REFERENCES hadith_entries(id) ON DELETE CASCADE,
  jaccard_score       REAL NOT NULL DEFAULT 0.0,
  cosine_score        REAL,
  match_type          TEXT NOT NULL CHECK (match_type IN ('exact_matn', 'near_duplicate', 'semantic_variant')),
  review_status       TEXT NOT NULL DEFAULT 'auto'
                        CHECK (review_status IN ('auto', 'needs_review', 'approved', 'rejected_split')),
  reviewed_by         TEXT,
  reviewed_at         INTEGER,
  created_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (hadith_a_id, hadith_b_id),
  CHECK (hadith_a_id < hadith_b_id)
);

CREATE INDEX IF NOT EXISTS idx_hadith_sim_edges_review
  ON hadith_similarity_edges (review_status, jaccard_score DESC);

-- -----------------------------------------------------------------------------
-- 4. Quran Surahs & Ayahs SEO / Hybrid Search Index
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quran_surahs_index (
  surah_number        INTEGER PRIMARY KEY CHECK (surah_number BETWEEN 1 AND 114),
  slug                TEXT UNIQUE NOT NULL,
  name_ar             TEXT NOT NULL,
  name_en             TEXT NOT NULL,
  name_ur             TEXT,
  meaning_en          TEXT NOT NULL,
  revelation_place    TEXT NOT NULL CHECK (revelation_place IN ('makkah', 'madinah')),
  ayah_count          INTEGER NOT NULL,
  revelation_context  TEXT,
  audio_track_id      TEXT,
  seo_tier            INTEGER NOT NULL DEFAULT 1 CHECK (seo_tier IN (1, 2, 3)),
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS quran_ayahs_index (
  id                  TEXT PRIMARY KEY, -- '{surah}:{ayah}'
  surah_number        INTEGER NOT NULL REFERENCES quran_surahs_index(surah_number) ON DELETE CASCADE,
  ayah_number         INTEGER NOT NULL,
  juz_number          INTEGER,
  sajdah_hanafi       INTEGER NOT NULL DEFAULT 0 CHECK (sajdah_hanafi IN (0, 1)),
  text_uthmani        TEXT NOT NULL,
  text_imlai_norm     TEXT NOT NULL,
  text_en             TEXT NOT NULL,
  text_ur             TEXT,
  transliteration_en  TEXT,
  tafsir_summary_en   TEXT,
  tafsir_source       TEXT,
  narrative_title_en  TEXT,
  narrative_title_ur  TEXT,
  user_queries_text   TEXT NOT NULL DEFAULT '',
  seo_tier            INTEGER NOT NULL DEFAULT 1 CHECK (seo_tier IN (1, 2, 3)),
  last_tagged_at      INTEGER,
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (surah_number, ayah_number)
);

CREATE INDEX IF NOT EXISTS idx_quran_ayahs_surah
  ON quran_ayahs_index (surah_number, ayah_number);

CREATE INDEX IF NOT EXISTS idx_quran_ayahs_imlai_norm
  ON quran_ayahs_index (text_imlai_norm);

CREATE VIRTUAL TABLE IF NOT EXISTS quran_fts USING fts5(
  ayah_key UNINDEXED,
  narrative_title_en,
  text_imlai_norm,
  text_en,
  text_ur,
  transliteration_en,
  user_queries_text,
  content='quran_ayahs_index',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS quran_ayahs_ai AFTER INSERT ON quran_ayahs_index BEGIN
  INSERT INTO quran_fts(
    rowid, ayah_key, narrative_title_en, text_imlai_norm, text_en, text_ur, transliteration_en, user_queries_text
  ) VALUES (
    new.rowid,
    new.id,
    coalesce(new.narrative_title_en, ''),
    coalesce(new.text_imlai_norm, ''),
    coalesce(new.text_en, ''),
    coalesce(new.text_ur, ''),
    coalesce(new.transliteration_en, ''),
    coalesce(new.user_queries_text, '')
  );
END;

CREATE TRIGGER IF NOT EXISTS quran_ayahs_ad AFTER DELETE ON quran_ayahs_index BEGIN
  INSERT INTO quran_fts(
    quran_fts, rowid, ayah_key, narrative_title_en, text_imlai_norm, text_en, text_ur, transliteration_en, user_queries_text
  ) VALUES (
    'delete',
    old.rowid,
    old.id,
    coalesce(old.narrative_title_en, ''),
    coalesce(old.text_imlai_norm, ''),
    coalesce(old.text_en, ''),
    coalesce(old.text_ur, ''),
    coalesce(old.transliteration_en, ''),
    coalesce(old.user_queries_text, '')
  );
END;

CREATE TRIGGER IF NOT EXISTS quran_ayahs_au AFTER UPDATE ON quran_ayahs_index BEGIN
  INSERT INTO quran_fts(
    quran_fts, rowid, ayah_key, narrative_title_en, text_imlai_norm, text_en, text_ur, transliteration_en, user_queries_text
  ) VALUES (
    'delete',
    old.rowid,
    old.id,
    coalesce(old.narrative_title_en, ''),
    coalesce(old.text_imlai_norm, ''),
    coalesce(old.text_en, ''),
    coalesce(old.text_ur, ''),
    coalesce(old.transliteration_en, ''),
    coalesce(old.user_queries_text, '')
  );
  INSERT INTO quran_fts(
    rowid, ayah_key, narrative_title_en, text_imlai_norm, text_en, text_ur, transliteration_en, user_queries_text
  ) VALUES (
    new.rowid,
    new.id,
    coalesce(new.narrative_title_en, ''),
    coalesce(new.text_imlai_norm, ''),
    coalesce(new.text_en, ''),
    coalesce(new.text_ur, ''),
    coalesce(new.transliteration_en, ''),
    coalesce(new.user_queries_text, '')
  );
END;

-- -----------------------------------------------------------------------------
-- 5. Closed Multilingual Topic Taxonomy (`topic_hubs` + `topic_hub_links`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS topic_hubs (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_hub_id       INTEGER REFERENCES topic_hubs(id) ON DELETE SET NULL,
  slug                TEXT UNIQUE NOT NULL,
  category_group      TEXT NOT NULL CHECK (category_group IN (
                        'faith', 'worship', 'character', 'family_society', 'life_hardship', 'afterlife', 'seasonal', 'aqeedah_foundations'
                      )),
  intent_type         TEXT NOT NULL CHECK (intent_type IN (
                        'concept', 'ruling', 'seasonal_hijri', 'prophetic_story', 'dua_zikr'
                      )),
  title_en            TEXT NOT NULL,
  title_ur            TEXT,
  title_ar            TEXT,
  aliases_json        TEXT NOT NULL DEFAULT '[]',
  aliases_search      TEXT NOT NULL DEFAULT '',
  aeo_answer_en       TEXT,
  aeo_answer_ur       TEXT,
  related_questions_json TEXT NOT NULL DEFAULT '[]',
  editorial_status    TEXT NOT NULL DEFAULT 'draft'
                        CHECK (editorial_status IN ('draft', 'reviewed', 'approved')),
  is_indexable        INTEGER NOT NULL DEFAULT 0 CHECK (is_indexable IN (0, 1)),
  is_manual_lock      INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_lock IN (0, 1)),
  last_meaningful_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  created_at          INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_topic_hubs_indexable
  ON topic_hubs (is_indexable, category_group, slug);

CREATE VIRTUAL TABLE IF NOT EXISTS topic_hubs_fts USING fts5(
  slug UNINDEXED,
  title_en,
  title_ur,
  title_ar,
  aliases_search,
  aeo_answer_en,
  content='topic_hubs',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS topic_hubs_ai AFTER INSERT ON topic_hubs BEGIN
  INSERT INTO topic_hubs_fts(rowid, slug, title_en, title_ur, title_ar, aliases_search, aeo_answer_en)
  VALUES (new.id, new.slug, new.title_en, coalesce(new.title_ur, ''), coalesce(new.title_ar, ''), new.aliases_search, coalesce(new.aeo_answer_en, ''));
END;

CREATE TRIGGER IF NOT EXISTS topic_hubs_ad AFTER DELETE ON topic_hubs BEGIN
  INSERT INTO topic_hubs_fts(topic_hubs_fts, rowid, slug, title_en, title_ur, title_ar, aliases_search, aeo_answer_en)
  VALUES ('delete', old.id, old.slug, old.title_en, coalesce(old.title_ur, ''), coalesce(old.title_ar, ''), old.aliases_search, coalesce(old.aeo_answer_en, ''));
END;

CREATE TRIGGER IF NOT EXISTS topic_hubs_au AFTER UPDATE ON topic_hubs BEGIN
  INSERT INTO topic_hubs_fts(topic_hubs_fts, rowid, slug, title_en, title_ur, title_ar, aliases_search, aeo_answer_en)
  VALUES ('delete', old.id, old.slug, old.title_en, coalesce(old.title_ur, ''), coalesce(old.title_ar, ''), old.aliases_search, coalesce(old.aeo_answer_en, ''));
  INSERT INTO topic_hubs_fts(rowid, slug, title_en, title_ur, title_ar, aliases_search, aeo_answer_en)
  VALUES (new.id, new.slug, new.title_en, coalesce(new.title_ur, ''), coalesce(new.title_ar, ''), new.aliases_search, coalesce(new.aeo_answer_en, ''));
END;

CREATE TABLE IF NOT EXISTS topic_hub_links (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  hub_id                  INTEGER NOT NULL REFERENCES topic_hubs(id) ON DELETE CASCADE,
  hadith_family_id        INTEGER REFERENCES hadith_families(id) ON DELETE CASCADE,
  ayah_key                TEXT REFERENCES quran_ayahs_index(id) ON DELETE CASCADE,
  track_id                TEXT,
  track_segment_start_sec INTEGER,
  book_id                 TEXT,
  masail_id               TEXT REFERENCES masail_entries(id) ON DELETE CASCADE,
  relevance_score         REAL NOT NULL CHECK (relevance_score >= 0.0 AND relevance_score <= 1.0),
  is_featured             INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  tagging_method          TEXT NOT NULL CHECK (tagging_method IN (
                            'manual', 'explicit_citation', 'llm_verified', 'hybrid_auto'
                          )),
  contextual_note_en      TEXT,
  model_version           TEXT,
  created_at              INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (
    (hadith_family_id IS NOT NULL) +
    (ayah_key IS NOT NULL) +
    (track_id IS NOT NULL) +
    (book_id IS NOT NULL) +
    (masail_id IS NOT NULL) = 1
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hub_hadith
  ON topic_hub_links (hub_id, hadith_family_id) WHERE hadith_family_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_hub_ayah
  ON topic_hub_links (hub_id, ayah_key) WHERE ayah_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_hub_track
  ON topic_hub_links (hub_id, track_id, coalesce(track_segment_start_sec, -1)) WHERE track_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_hub_book
  ON topic_hub_links (hub_id, book_id) WHERE book_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_hub_masail
  ON topic_hub_links (hub_id, masail_id) WHERE masail_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hub_links_render
  ON topic_hub_links (hub_id, is_featured DESC, relevance_score DESC);
CREATE INDEX IF NOT EXISTS idx_hub_links_ayah
  ON topic_hub_links (ayah_key) WHERE ayah_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_hub_links_hadith
  ON topic_hub_links (hadith_family_id) WHERE hadith_family_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_hub_links_track
  ON topic_hub_links (track_id) WHERE track_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 6. Bidirectional Cross-Reference Graph (`entity_citations`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS entity_citations (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type         TEXT NOT NULL CHECK (source_type IN ('ayah', 'hadith_family', 'track', 'media_segment', 'book', 'masail')),
  source_id           TEXT NOT NULL,
  target_type         TEXT NOT NULL CHECK (target_type IN ('ayah', 'hadith_family', 'track', 'media_segment', 'book', 'masail')),
  target_id           TEXT NOT NULL,
  start_sec           INTEGER,
  citation_type       TEXT NOT NULL CHECK (citation_type IN ('quotes', 'explains', 'tafsir_link', 'thematic')),
  confidence          REAL NOT NULL DEFAULT 1.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
  is_manual_lock      INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_lock IN (0, 1)),
  review_status       TEXT NOT NULL DEFAULT 'auto' CHECK (review_status IN ('auto', 'reviewed', 'rejected')),
  created_at          INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_citations_edge
  ON entity_citations (source_type, source_id, target_type, target_id, coalesce(start_sec, -1), citation_type);

CREATE INDEX IF NOT EXISTS idx_entity_citations_src
  ON entity_citations (source_type, source_id, review_status, confidence DESC);

CREATE INDEX IF NOT EXISTS idx_entity_citations_tgt
  ON entity_citations (target_type, target_id, review_status, confidence DESC);

-- -----------------------------------------------------------------------------
-- 7. Timestamped Media Segments & Transcript Index (Bayans, Naats, Nasheeds)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS media_segments_index (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id            TEXT NOT NULL,
  media_type          TEXT NOT NULL CHECK (media_type IN ('bayan', 'naat', 'nasheed', 'clip', 'quran')),
  track_title         TEXT NOT NULL,
  speaker_name        TEXT,
  speaker_slug        TEXT,
  poet_name           TEXT,
  language_code       TEXT NOT NULL DEFAULT 'ur',
  start_sec           INTEGER NOT NULL DEFAULT 0,
  end_sec             INTEGER NOT NULL DEFAULT 0,
  chapter_title       TEXT,
  segment_text        TEXT NOT NULL,
  segment_text_norm   TEXT NOT NULL,
  rights_verified     INTEGER NOT NULL DEFAULT 1 CHECK (rights_verified IN (0, 1)),
  last_tagged_at      INTEGER,
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (track_id, start_sec)
);

CREATE INDEX IF NOT EXISTS idx_media_segments_track
  ON media_segments_index (track_id, start_sec ASC);

CREATE VIRTUAL TABLE IF NOT EXISTS media_segments_fts USING fts5(
  track_id UNINDEXED,
  media_type UNINDEXED,
  track_title,
  speaker_name,
  chapter_title,
  segment_text_norm,
  content='media_segments_index',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS media_segments_ai AFTER INSERT ON media_segments_index BEGIN
  INSERT INTO media_segments_fts(rowid, track_id, media_type, track_title, speaker_name, chapter_title, segment_text_norm)
  VALUES (new.id, new.track_id, new.media_type, new.track_title, coalesce(new.speaker_name, ''), coalesce(new.chapter_title, ''), new.segment_text_norm);
END;

CREATE TRIGGER IF NOT EXISTS media_segments_ad AFTER DELETE ON media_segments_index BEGIN
  INSERT INTO media_segments_fts(media_segments_fts, rowid, track_id, media_type, track_title, speaker_name, chapter_title, segment_text_norm)
  VALUES ('delete', old.id, old.track_id, old.media_type, old.track_title, coalesce(old.speaker_name, ''), coalesce(old.chapter_title, ''), old.segment_text_norm);
END;

CREATE TRIGGER IF NOT EXISTS media_segments_au AFTER UPDATE ON media_segments_index BEGIN
  INSERT INTO media_segments_fts(media_segments_fts, rowid, track_id, media_type, track_title, speaker_name, chapter_title, segment_text_norm)
  VALUES ('delete', old.id, old.track_id, old.media_type, old.track_title, coalesce(old.speaker_name, ''), coalesce(old.chapter_title, ''), old.segment_text_norm);
  INSERT INTO media_segments_fts(rowid, track_id, media_type, track_title, speaker_name, chapter_title, segment_text_norm)
  VALUES (new.id, new.track_id, new.media_type, new.track_title, coalesce(new.speaker_name, ''), coalesce(new.chapter_title, ''), new.segment_text_norm);
END;

-- -----------------------------------------------------------------------------
-- 8. IndexNow Outbox & Background Job Execution Log
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS indexnow_queue (
  url                 TEXT PRIMARY KEY,
  entity_type         TEXT,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts            INTEGER NOT NULL DEFAULT 0,
  last_http           INTEGER,
  queued_at           INTEGER NOT NULL DEFAULT (unixepoch()),
  sent_at             INTEGER
);

CREATE INDEX IF NOT EXISTS idx_indexnow_queue_pending
  ON indexnow_queue (status, attempts, queued_at ASC);

CREATE TABLE IF NOT EXISTS seo_job_runs (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  job_name            TEXT NOT NULL,
  model_version       TEXT,
  status              TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  items_processed     INTEGER NOT NULL DEFAULT 0,
  items_failed        INTEGER NOT NULL DEFAULT 0,
  checkpoint_json     TEXT NOT NULL DEFAULT '{}',
  error_log           TEXT,
  started_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at         INTEGER
);
