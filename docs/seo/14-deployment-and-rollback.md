# 14 — Deployment, Staged Rollout & Rollback Plan

## Prerequisites Before Production Apply

1. Obtain explicit operator authorization before executing D1 migrations or deploys against remote Cloudflare resources.
2. Confirm environment bindings / secrets in Cloudflare Worker & Pages settings (`wrangler.toml`):
   - `TADABBUR_DB` (D1 binding)
   - `SEARCH_KV`, `HADITH_VEC`, `MASAIL_VEC`, `AI`, `BOOKS_R2`, `MAIN_R2`
   - `TADABBUR_ADMIN_TOKEN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - Optional Crawler Outbox: `INDEXNOW_KEY` (32+ char hex key) and `ENABLE_INDEXNOW` (`"0"` during pilot; set `"1"` only after live domain verification).
3. Complete editorial review of `topic_hubs` (`editorial_status = 'approved', is_indexable = 1` for pilot batch).

## Staged Deployment & Rollout Checklist

1. **Pre-Flight Local Gate**:
   - `npm run lint` (`tsc --noEmit`)
   - `npm run web-build`
   - Automated Node, Bun, and Python test suites passing cleanly.
2. **D1 Additive Migration**:
   - `npx wrangler d1 migrations apply taffarus-tadabbur-db --remote` (applies `migrations/0003_seo_hadith_families_and_hubs.sql`; forward-only additive extension).
3. **Offline Data Population (Local -> D1)**:
   - Run `arabic_normalizer.py`, `cluster_hadiths.py`, `seed_topic_hubs.py`, and `tag_worker.py` against staging/exported SQLite snapshot before importing rows to D1.
4. **Worker & Pages Deploy + Smoke Check**:
   - Verify `/robots.txt`, `/sitemap.xml`, `/quran/2/255`, `/hadith/bukhari/6116`, `/verify`, and `/topics/<pilot-slug>` return HTTP 200 with single canonical tags and valid JSON-LD.
5. **Wave Rollout**:
   - **Pilot**: Selected Surahs, 10–20 approved topic hubs, ~500 enriched primary Hadiths, `/verify`.
   - **Wave 1–3**: Progressively flip `seo_tier = 1` / `is_indexable = 1` per editorial verification and monitor Google Search Console / Bing Webmaster Tools.

## Rollback Procedure

1. **Application / Worker Rollback**:
   - Roll back Cloudflare Worker & Pages deployment via `npx wrangler rollback` / Cloudflare dashboard instant deployment revert.
2. **Crawler Suppression (Emergency)**:
   - Set `ENABLE_INDEXNOW="0"` and disable SEO knowledge SSR or revert `functions/middleware/seoSsr.js` if unexpected crawl issues occur.
3. **Database Rollback (Reversible Schema Script)**:
   - Execute `docs/seo/rollbacks/0003_seo_hadith_families_and_hubs_rollback.sql` against D1 (`npx wrangler d1 execute taffarus-tadabbur-db --remote --file=docs/seo/rollbacks/0003_seo_hadith_families_and_hubs_rollback.sql`). Note: kept outside `migrations/` intentionally so `wrangler d1 migrations apply` does not execute it automatically. Drops only Phase 1 tables, triggers, FTS indexes, and added columns added in `0003`.
