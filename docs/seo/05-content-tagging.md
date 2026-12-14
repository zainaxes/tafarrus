# Phases 5 & 6 — Automated Content Tagging & Bidirectional Cross-References

**Worker Script:** [tag_worker.py](../../scripts/seo/tag_worker.py)

---

## Processing Pipeline

1. **Deterministic Explicit Citation Extraction (`extract_citations_from_text`)**:
   - Extracts `Surah:Ayah` patterns (`2:153`, `2:255`), Hadith citations (`Bukhari 6116`, `Muslim 2564`), and Arabic quote substrings (`U+0600..U+06FF`), matching against `quran_ayahs_index` and `hadith_entries` and writing verified edges into `entity_citations`.
2. **Multilingual Hybrid Candidate Scoring**:
   - Evaluates `hadith_families`, `quran_ayahs_index`, and `media_segments_index` against `topic_hubs` aliases (`normalize_arabic_search` + transliteration expansion) plus citation-graph propagation boosts.
   - Enforces hard caps (`3` hubs per Hadith Family/Ayah, `2` hubs per Media Segment) and minimum relevance threshold (`>= 0.78`).
3. **Incremental Checkpointing & Override Protection**:
   - Uses `last_tagged_at` so zero-match items are never infinitely re-scanned.
   - Never overwrites `tagging_method = 'manual'` or `is_manual_lock = 1` records.
   - Logs runs in `seo_job_runs` with `model_version` tracking.
4. **Quality Gate & IndexNow Outbox**:
   - Flips `topic_hubs.is_indexable = 1` only when `editorial_status IN ('reviewed', 'approved')`, `length(aeo_answer_en) >= 100`, and `>= 2` verified links exist—without forcing irrelevant links onto narrow topics.
   - Enqueues newly indexable canonical URLs into `indexnow_queue`.
