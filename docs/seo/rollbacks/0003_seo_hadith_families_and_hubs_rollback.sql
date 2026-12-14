-- =============================================================================
-- Rollback for `migrations/0003_seo_hadith_families_and_hubs.sql`
-- Restores D1 `TADABBUR_DB` to its exact `0001_tadabbur_d1.sql` + `0002_tadabbur_seeds.sql` state.
-- Stored outside `migrations/` so `wrangler d1 migrations apply` never auto-executes it.
-- =============================================================================

PRAGMA foreign_keys = OFF;

-- 1. Drop triggers & virtual FTS5 tables first
DROP TRIGGER IF EXISTS media_segments_au;
DROP TRIGGER IF EXISTS media_segments_ad;
DROP TRIGGER IF EXISTS media_segments_ai;
DROP TABLE IF EXISTS media_segments_fts;

DROP TRIGGER IF EXISTS topic_hubs_au;
DROP TRIGGER IF EXISTS topic_hubs_ad;
DROP TRIGGER IF EXISTS topic_hubs_ai;
DROP TABLE IF EXISTS topic_hubs_fts;

DROP TRIGGER IF EXISTS quran_ayahs_au;
DROP TRIGGER IF EXISTS quran_ayahs_ad;
DROP TRIGGER IF EXISTS quran_ayahs_ai;
DROP TABLE IF EXISTS quran_fts;

-- 2. Drop new SEO & knowledge-graph tables
DROP TABLE IF EXISTS seo_job_runs;
DROP TABLE IF EXISTS indexnow_queue;
DROP TABLE IF EXISTS media_segments_index;
DROP TABLE IF EXISTS entity_citations;
DROP TABLE IF EXISTS topic_hub_links;
DROP TABLE IF EXISTS topic_hubs;
DROP TABLE IF EXISTS quran_ayahs_index;
DROP TABLE IF EXISTS quran_surahs_index;
DROP TABLE IF EXISTS hadith_similarity_edges;

-- 3. Drop indexes added to `hadith_entries`
DROP INDEX IF EXISTS idx_hadith_entries_matn_norm;
DROP INDEX IF EXISTS idx_hadith_entries_stub_parent;
DROP INDEX IF EXISTS idx_hadith_entries_seo_tier;
DROP INDEX IF EXISTS idx_hadith_entries_family_role;

-- 4. Drop columns added to `hadith_entries` (SQLite 3.35+ / Cloudflare D1 supported)
ALTER TABLE hadith_entries DROP COLUMN last_tagged_at;
ALTER TABLE hadith_entries DROP COLUMN is_manual_lock;
ALTER TABLE hadith_entries DROP COLUMN seo_tier;
ALTER TABLE hadith_entries DROP COLUMN split_confidence;
ALTER TABLE hadith_entries DROP COLUMN similarity_to_lead;
ALTER TABLE hadith_entries DROP COLUMN canonical_role;
ALTER TABLE hadith_entries DROP COLUMN family_id;
ALTER TABLE hadith_entries DROP COLUMN stub_parent_id;
ALTER TABLE hadith_entries DROP COLUMN is_stub_narration;
ALTER TABLE hadith_entries DROP COLUMN alt_refs_json;
ALTER TABLE hadith_entries DROP COLUMN narrative_title_ur;
ALTER TABLE hadith_entries DROP COLUMN narrative_title_en;
ALTER TABLE hadith_entries DROP COLUMN matn_word_count;
ALTER TABLE hadith_entries DROP COLUMN tail_commentary_ar;
ALTER TABLE hadith_entries DROP COLUMN matn_dedup_norm;
ALTER TABLE hadith_entries DROP COLUMN matn_ar_norm;
ALTER TABLE hadith_entries DROP COLUMN matn_ar;
ALTER TABLE hadith_entries DROP COLUMN isnad_ar;

-- 5. Drop `hadith_families`
DROP TABLE IF EXISTS hadith_families;

PRAGMA foreign_keys = ON;
