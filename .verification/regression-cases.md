# Regression Cases & Deterministic Replay Recipes

## Stable Cases (Replay Exactly on Every Regression Run)

1. **`T-009` / `F-001` (`POST /api/reports` auth & shadowing guard):**
   - Command: `bun run .verification/checks/F-001-reports-auth-bypass.ts`
   - Pass criteria: HTTP `401` (`Missing or invalid Bearer token`), never `202 {"ok":true,"queued":true}`.
2. **`T-010` / `F-002` (CI workflow literal execution):**
   - Execute every test command listed in `.github/workflows/release-gates.yml` literally; all must exit `0` and execute `>= 37` test files.
3. **`T-011` / `F-003` (Typo 301 & canonical sitemap):**
   - Probe `worker.fetch` with `GET https://taffarus.com/track/abc?t=10` (`ENABLE_TYPO_DOMAIN_REDIRECT="1"`) → expect `301` with `Location: https://tafarrus.com/track/abc?t=10` (or canonical equivalent); probe `/sitemap.xml` → expect `<loc>` matching `env.SITE_ORIGIN`.
4. **`T-013` / `F-005` (Cold-load JS & duplicate font budget):**
   - Run `bun run verify:gates` + Playwright `performance.getEntriesByType('resource')` on served `dist/`; assert `<= 1` `Ionicons.ttf` transfer and total initial JS `<= 250 KB` gz.
5. **`T-014` & `T-015` / `F-006`, `F-007`, `F-009` (Real Chromium typography & a11y):**
   - Assert zero PUA codepoints (`/[\uE000-\uF8FF]/`) in Chromium accessibility names, `letter-spacing: 0` on all Arabic/Urdu DOM nodes, and zero interactive mobile controls `< 24px` at `360x800`.
6. **`T-007` (Negative control sensitivity):**
   - In a disposable `/tmp` copy, re-run the 4 mutations (Stripe verify bypass, LexoRank constant, `sessionPurge` no-op, client `service_role` leak) and confirm `4/4` fail their assertions.
