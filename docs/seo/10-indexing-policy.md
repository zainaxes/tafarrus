# 10 — Indexing Eligibility & Three-Tier Quality Policy

## Three-Tier Exposure Model

All public content remains accessible in-app at HTTP 200, while public search exposure is governed by explicit database tiers rather than silent deletion:

| Tier | Policy (`seo_tier` / `editorial_status`) | HTTP / Meta Behavior | Examples |
|---|---|---|---|
| **Tier 1 — Eligible for Indexing** | `seo_tier = 1` (Hadith/Quran) or `editorial_status = 'approved' AND is_indexable = 1` (Topic Hubs) | HTTP 200, `index, follow`, included in partitioned sitemaps | Reviewed `primary`/`standalone` Hadiths with full translation & grading, complete Surahs/Ayahs, editorially approved Topic Hubs, verified media & clean scholar profiles, clean `/verify` |
| **Tier 2 — Awaiting Enrichment** | `seo_tier = 2` or `editorial_status IN ('draft', 'reviewed')` | HTTP 200, `noindex, follow`, excluded from XML sitemaps | Topics awaiting editorial `aeo_answer_en` sign-off, duplicate/incomplete records awaiting enrichment, `/verify?q=...` dynamic queries |
| **Tier 3 — Duplicate Chain / Internal / Restricted** | `canonical_role = 'duplicate_chain'` (canonicals -> lead) or `canonical_role = 'stub_parent'` / `seo_tier = 3` (`noindex`) | Duplicate chains point `<link rel="canonical">` to family lead; stubs, search results (`/search*`), `/admin*`, `/settings*` emit `noindex, nofollow` or `noindex, follow` and are excluded from sitemaps | Abbreviated chain stubs (`بمثله`), internal search results, admin moderation consoles |

## Manual Editorial Protection

- Records with `is_manual_lock = 1` are skipped by automated updates in `tag_worker.py` and `cluster_hadiths.py`.
- Administrators promote/hold hubs, approve/reject similarity edges, and inspect canonical selections through `/api/tadabbur/admin/seo/...` and `AdminVerifyConsole.tsx`, with audit logging recorded in `seo_job_runs` / admin endpoints.
