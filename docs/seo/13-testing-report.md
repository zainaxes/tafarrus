# 13 — Automated Validation & Search Acceptance Testing Report

## Test Suite Summary (Post-Final-Edit Verification)

| Runner / Command | Scope Covered | Result | Duration |
|---|---|---|---|
| `npm run lint` (`tsc --noEmit`) | Type safety across Worker routes, RN Web screens, SearchScreen, shared utils | **Exit 0 (0 errors)** | — |
| `npm run web-build` (`expo export --platform web`) | Full Expo Web production bundle (`3,216` modules) | **Exit 0 (`dist/` 72M, JS 7.3M)** | `4.135s` |
| `node --experimental-strip-types --test scripts/seo-indexing.test.ts scripts/production-audit-gate.test.ts` | Edge SSR routing, single canonical deduplication, noindex protections, security headers, creator manifest isolation | **15 pass / 0 fail** | `5.37s` |
| `/home/zain/.bun/bin/bun test scripts/phase10.test.ts scripts/tadabbur-phase3.test.ts scripts/seo-search-acceptance.test.ts` | Search normalization, FTS5 safety, D1 migrations, Scenarios 1–10 (`/verify` & `/search/unified`), Knowledge SSR, Sitemaps, Robots, IndexNow safety gate, Admin auth | **9 pass / 0 fail** | `318ms` |
| `python3 -m unittest scripts/hadith_pipeline/test_hadith_gatekeeper.py scripts/hadith_pipeline/test_hadith_pipeline.py scripts/hadith_pipeline/test_hadith_splitter.py scripts/seo/test_seo_pipeline.py -v` | Sunni grading denylist, Aqeedah sentinel, Arabic normalization, classical Isnad/Matn splitting, LSH guarded clustering, 113-hub seeding, 6,236-Ayah ingestion & FTS5 sync | **17 pass / 0 errors** | `11.921s` |

## Search Acceptance Scenarios Verified (`scripts/seo-search-acceptance.test.ts`)

1. `Bukhari 6116` -> resolves directly to canonical `sahih-bukhari:6116` with `Sahih` documented grade.
2. `Quran 2:255` -> resolves directly to canonical `/quran/2/255`.
3. `Hadith about controlling anger` -> surfaces reviewed `sahih-bukhari:6116` and `controlling-anger` topic hub.
4. `Gussa control karne ki hadees` -> Roman-Urdu synonym expansion resolves `sahih-bukhari:6116` and `controlling-anger`.
5. `إنما الأعمال بالنيات وإنما لكل امرئ ما نوى` (diacritics removed) -> normalizes & matches `sahih-bukhari:1`.
6. `غصہ مت کرو` (partial Urdu translation) -> surfaces `sahih-bukhari:6116`.
7. Unknown forwarded WhatsApp chain (`Forward this message...`) -> returns `no_reliable_match_found`, never asserts fabrication.
8. Partial Naat lyrics (`Mustafa Jaan-e-Rehmat pe lakhon salam`) -> matches `naat` media segment.
9. Spoken Bayan phrase (`advised not to become angry during disputes`) -> returns `bayan` segment with exact `start_sec = 320`.
10. Guarded clustering (`test_hadith_splitter.py`) -> groups duplicate chains of the same Matn while preventing transitive consolidation across distinct legal rulings (`Niyyah` vs `Wudu`).

## Live Local Wrangler Dev & Browser Responsive Verification

Executed against live local Cloudflare Worker (`http://127.0.0.1:8787`) backed by local D1 seeded with 114 Surahs, 6,236 Ayahs, 113 Topic Hubs (`68` indexable after `tag_worker.py` wrote `3,669` hub links), and sample Hadiths:

- **`/robots.txt` & `/sitemap.xml`**: Fixed a live Worker `ReferenceError` on `/robots.txt` inside `worker/index.js`; re-verified HTTP `200 OK` serving `Disallow: /verify?*` and `<sitemapindex>` containing `sitemaps/topics.xml`, `sitemaps/quran-surahs.xml`, `sitemaps/quran-ayahs.xml`, `sitemaps/hadith-sahih-bukhari-1.xml`.
- **`/verify` across all target widths (`320px`, `360px`, `390px`, `412px`, `768px`, `1280px`)**: `overflows = []` (`scrollWidth === innerWidth`), zero console errors, single canonical tag, interactive sample `Bukhari 6116` renders documented `Sahih` grade, explicit `[dir="rtl"]` Arabic & Urdu blocks, and working Copy WhatsApp Reply.
- **`/topics/patience-sabr`, `/quran/2/255`, `/hadith/bukhari/6116`**: HTTP `200 OK`, zero console errors, single `<link rel="canonical">` per page, and explicit `[dir="rtl"]` rendering (`13` RTL elements on `/topics/patience-sabr`, `[dir="rtl"]` on Quran & Hadith AR+UR cards).
- **`/search` (`Gussa control karne ki hadees`)**: Confirmed "Quran, Hadith & Topics (18)" cards render cleanly with word-boundary ellipsis truncation and zero horizontal overflow on desktop (`1280px`) and mobile (`390px`).

## Minor Existing App Polish Notes Observed (Non-Blocking)

- `/quran/2/255` mounts inside `AppShell.tsx` showing an initial Mushaf loading overlay and bottom Arabic-word tooltip hint that overlaps the lowest line until dismissed.
- One `/api/book-cover` image returned 404 from local dev without upstream R2 book-cover bindings; CrUX p75 telemetry remains post-deploy.
