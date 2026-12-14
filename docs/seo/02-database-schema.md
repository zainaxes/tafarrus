# Phase 1 — Database Schema & Migration Documentation

**Migration:** [0003_seo_hadith_families_and_hubs.sql](../../migrations/0003_seo_hadith_families_and_hubs.sql)
**Rollback:** [0003_seo_hadith_families_and_hubs_rollback.sql](./rollbacks/0003_seo_hadith_families_and_hubs_rollback.sql)
**Target Database:** Cloudflare D1 (`TADABBUR_DB` / `taffarus-tadabbur-db`)

---

## Design Decisions

1. **Additive & Reversible over Existing Schema:**
   - Reuses `hadith_books`, `hadith_chapters`, `hadith_topics`, `hadith_entries`, `hadith_fts`, `hadith_editions`, `hadith_translations`, `masail_entries`, and `corpus_meta` from `0001_tadabbur_d1.sql` and `d1_hadith_i18n_migration.sql`.
   - Leaves Supabase Postgres (`tracks`, `track_lyrics`, `reciters`, `authors`, `books`) untouched and links Supabase `track_id` / `book_id` cleanly into `topic_hub_links`, `entity_citations`, and `media_segments_index`.
2. **Per-Narration Authenticity Preservation:**
   - `hadith_families` stores `primary_hadith_id` and `seo_tier`, intentionally omitting a single forced consensus grade so individual member narrations retain their own documented `classical_grade` and `classical_grader` (`sunni_grading_lock.py` allowlist only).
3. **Three Distinct Arabic Representations:**
   - `text_arabic` / `text_uthmani` — Untouched verbatim display script.
   - `matn_ar_norm` / `text_imlai_norm` — Diacritic-stripped, character-unified searchable text.
   - `matn_dedup_norm` — Boilerplate-stripped normalized Matn used strictly for MinHash/LSH deduplication.
4. **Zero Runtime Vector Scans on SSR:**
   - `topic_hub_links` and `entity_citations` precompute relationships offline so live SSR pages hit indexed B-tree foreign keys in `<5 ms`.

## Rollback Verification

The rollback script drops all FTS5 triggers, virtual tables, newly added tables, indexes, and `ALTER TABLE hadith_entries DROP COLUMN ...` columns in reverse dependency order without touching `0001` or `0002` data. Automated test verification runs both forward migration and rollback in `node:sqlite`.
