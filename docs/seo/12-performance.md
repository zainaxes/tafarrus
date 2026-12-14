# 12 — Performance and Scalability Report

## Architecture Measures

1. **Zero Vector Scans in SSR/Page Render**:
   - All topic hub relationships (`topic_hub_links`) and cross-citations (`entity_citations`) are precomputed offline in Python (`scripts/seo/tag_worker.py`) and read via indexed D1 SQL lookups in Edge SSR (`seoKnowledgeSsr.js`).
   - Precomputing `CompiledHubIndex` regex patterns reduced 6,236-ayah + 113-hub tagging time to ~5–6s in SQLite unit execution.
2. **FTS5 & Index Coverage**:
   - Dedicated FTS5 tables (`hadith_fts`, `quran_fts`, `topic_hubs_fts`, `media_segments_fts`) + covering composite indexes (`idx_hadith_entries_seo_tier`, `idx_topic_hub_links_hub`, `idx_entity_citations_source`).
3. **Code-Split Route Lazy Loading & Bundle Preservation**:
   - `VerifyScreen.tsx` (8.5 KB built chunk) and `TopicHubScreen.tsx` (6.8 KB built chunk) load asynchronously via `React.lazy` in `AppShell.tsx`.
   - Font assets, persistent player HTML5 audio element, and layout geometry remain untouched to avoid CLS regressions.

## Measured Local Benchmark Comparison

| Metric | Phase 0 Baseline | Post-Implementation | Delta |
|---|---|---|---|
| `dist/` total export directory | `72M` | `72M` | `0` regression |
| `dist/_expo/static/js/web/` | `7.3M` | `7.3M` | `0` regression (`+15.3 KB` across two lazy chunks) |
| `public/tadabbur-data/` | `4.0M` | `4.0M` | `0` regression |
| `expo export --platform web` build | `tsc` exit 0 | `3216 modules` in `5149ms`, exit 0 | Clean pass |

*Note*: Production p75 Core Web Vitals (`LCP <= 2.5s`, `INP <= 200ms`, `CLS <= 0.1`) depend on Cloudflare edge traffic and D1/Workers live deployment telemetry (Chrome User Experience Report / Cloudflare Web Analytics) after staged rollout.
