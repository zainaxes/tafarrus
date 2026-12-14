# 08 — Unified Multilingual Search & WhatsApp Reference Verifier

## 1. Unified Search (`POST /api/tadabbur/search/unified`)

Implemented in `src/worker/tadabbur/verifyRoutes.ts` (`handleUnifiedSearch`) backed by `src/worker/tadabbur/searchUtils.ts`:

1. **Exact Citation Fast-Paths (Highest Priority)**:
   - `detectQuranCitation(query)` resolves `2:255`, `Quran 2:255`, `Surah Al-Baqara 2:255` directly against `quran_ayahs_index`.
   - `detectHadithCitation(query)` resolves `Bukhari 6116`, `Sahih Muslim 2609`, `Abu Dawud`, `Tirmidhi`, `Nasai`, `Ibn Majah` directly against `hadith_entries`.
2. **Multilingual Synonym & Normalization Expansion**:
   - `normalizeArabicSearchWorker` strips harakat/tatweel and folds hamza/alef/ya/ta-marbuta forms identically to `arabic_normalizer.py`.
   - `buildSafeFts5Query` sanitizes FTS5 operators and expands Roman-Urdu/transliteration variants (`hadees`/`hadith`, `namaz`/`salah`/`prayer`, `sabar`/`sabr`/`patience`, `gussa`/`ghussa`/`anger`, `rizk`/`rizq`, `duaa`/`dua`, `tawbah`/`tauba`, `walidain`/`parents`, `roza`/`fasting`/`ramadan`).
3. **Parallel Multi-Corpus D1 Queries**:
   - `topic_hubs_fts` (ordered by `is_indexable DESC, bm25`), `quran_fts`, `hadith_fts` (preferring `canonical_role = 'primary'`), and `media_segments_fts` (filtered by `rights_verified = 1`, returning timestamped `start_sec` snippets).

## 2. WhatsApp Hadith & Quran Verifier (`/verify` & `POST /api/tadabbur/verify`)

- **Privacy & SEO**: Queries execute via `POST /api/tadabbur/verify` with `Cache-Control: no-store`. Clean `/verify` is indexable; any `?q=` query parameter forces `noindex, follow` and is disallowed in `robots.txt`.
- **Noise Stripping**: `stripWhatsAppForwardNoise` removes URLs, `[10:15 PM]` timestamps, emoji ranges, and `"Forward this to N people"` chains while preserving Arabic quotations, Urdu script, Roman Urdu, and citation numbers.
- **Matching Pipeline**:
  - Fast-path exact Quran & Hadith citation lookup.
  - Parallel normalized Arabic token matching (`matn_ar_norm LIKE`), D1 FTS5 (`quran_fts`, `hadith_fts`), and optional Cloudflare Workers AI `@cf/baai/bge-m3` Vectorize similarity fused via Reciprocal Rank Fusion (`RRF_K = 60`).
- **Editorial Safety Guarantees**:
  - Separates textual `similarity_score` from classical Muhaddith authenticity (`classical_grade`, `classical_grader`).
  - Explicitly classifies uncertain or unfound submissions into `possible_paraphrase`, `related_narration`, or `no_reliable_match_found`—**never** declaring unfound text "fabricated" and **never** mislabeling paraphrases as exact authentic quotes.
