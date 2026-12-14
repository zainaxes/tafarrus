# 01 — Architecture Overview

## Hybrid Stack Adapted to Taffarus

Taffarus runs on a Cloudflare-native + Supabase hybrid architecture without adding paid external search SaaS or replacing the existing Expo React Native Web SPA or persistent HTML5/AppShell media player:

1. **Edge SSR & Crawler Routing (`worker/index.js` + `functions/middleware/seoSsr.js` + `functions/middleware/seoKnowledgeSsr.js`)**
   - Intercepts crawler and initial browser GET requests to public knowledge and media routes.
   - Injects full semantic HTML (`<h1>`, breadcrumbs, canonical tags, robots directives, JSON-LD, bilingual Arabic/English/Urdu text, cross-reference anchors) into the built Expo `index.html` shell.
   - Zero client hydration mismatch: client navigation reads initial mount state without overwriting persistent audio playback.

2. **Knowledge Graph & Full-Text Corpus Store (`Cloudflare D1: TADABBUR_DB`)**
   - Schema extended additively via `migrations/0003_seo_hadith_families_and_hubs.sql` (reversible via `docs/seo/rollbacks/0003_seo_hadith_families_and_hubs_rollback.sql`).
   - Holds canonical `hadith_families`, Isnad/Matn splits on `hadith_entries`, `hadith_similarity_edges`, `quran_surahs_index`, `quran_ayahs_index`, `quran_fts`, `topic_hubs`, `topic_hubs_fts`, `topic_hub_links`, `entity_citations`, `media_segments_index`, `media_segments_fts`, `indexnow_queue`, and `seo_job_runs`.

3. **Worker APIs (`src/worker/tadabbur/`)**
   - `POST /api/tadabbur/verify`: Responsible WhatsApp Hadith & Quran quotation verifier (`verifyRoutes.ts`).
   - `POST /api/tadabbur/search/unified`: Hybrid multilingual retrieval across Topic Hubs, Quran, Canonical Hadith Families, and Media Segments (`verifyRoutes.ts`).
   - `GET /api/tadabbur/topics` & `GET /api/tadabbur/topics/:slug`: Curated topic hub endpoints.
   - `GET /api/tadabbur/hadith/canonical/:book/:number`: Canonical narration detail with alternate chains, Quran citations, Bayan timestamps, and topic links.
   - `GET/POST /api/tadabbur/admin/seo/...`: Protected editorial review console for topic hubs, duplicate family overrides, and IndexNow queue inspection (`adminRoutes.ts`).

4. **Offline Enrichment & Invariant Enforcement (`scripts/`)**
   - `scripts/hadith_pipeline/`: Pure Python stdlib Arabic normalizer (`arabic_normalizer.py`), classical Isnad/Matn splitter (`hadith_splitter.py`), MinHash + LSH + Lead-Guarded Union-Find clusterer (`cluster_hadiths.py`), and `sunni_grading_lock.py`.
   - `scripts/seo/`: 113-topic taxonomy seed (`topic_hubs_seed.json`, `seed_topic_hubs.py`) and incremental offline tagger & citation extractor (`tag_worker.py`).

5. **Client Screens (`src/modules/tadabbur/` + `src/components/AppShell.tsx`)**
   - Lazy-loaded React Native Web screens for `/verify` (`VerifyScreen.tsx`), `/topics/:slug` (`TopicHubScreen.tsx`), and Matn-first NavBoost Hadith reader (`HadithCard.tsx`, `HadithBookReaderScreen.tsx`).
