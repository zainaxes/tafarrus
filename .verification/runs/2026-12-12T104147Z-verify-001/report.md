# Verification Report — Run `2026-12-12T104147Z-verify-001`

## 1. Verdict

- **Run ID:** `2026-12-12T104147Z-verify-001` (Protocol: `VERIFY.md v2.0`)
- **Date (UTC):** `2026-12-12T10:41:47Z`
- **Candidate:** `tafarrus@1.0.32` (workspace content SHA-256 `9632116452ea2cef70996c0ed8a289dd2647971ea481a27716ea159c59c324f3`, `bun.lock` SHA-256 `aaeacdaffca8e06b7ddd33fb488cf4e3847f9ef5091cc11b5375687a20006355`)
- **Audience & Target:** Public listeners, creators, and moderators on Web (Cloudflare Pages/Worker `dist/`), Capacitor Android (`com.zainaxes.lawaih`), and Tauri v2 Desktop (`src-tauri/`)
- **Mode & Review Type:** `VERIFY_ONLY` (`PROFILE = none`, contracts discovered from workspace docs/configs/tests); **Self-review** (resumed from prior Phase 6 session lineage, freshly verified via real CLI, Worker runtime, headless Chromium, and disposable negative controls)
- **Decision:** **`NO_SHIP`**
- **Release Recommendation:** **`NOT ASSESSED`** *(non-release `VERIFY_ONLY` mode; fails mandatory hold criteria and would be **`HOLD`** under `RELEASE` mode)*

**Three Plain Summary Statements:**
1. **Strongest result:** Frozen install, strict TypeScript (`0` errors), Guide AI retirement (`POST /api/guide/chat` → `404`, absent on `/tadabbur` while Shazam `Identify` remains active), Stripe/Paddle fail-closed `401` webhooks, `/api/connect/ws` storm elimination (`0` WS calls), zero horizontal overflow at `1440`/`360`/`320px`, zero BiDi override characters, and `4/4` disposable negative controls all passed.
2. **Biggest problem:** Real runtime execution against `worker/index.js` uncovered a **P0 route-shadowing security bypass (`F-001`)**: `POST /api/reports` hits an unauthenticated handler in `worker/src/explore.ts:1282` (`handleCreateContentReport`) that writes directly with `SUPABASE_SERVICE_ROLE_KEY` and returns fake `202 {"ok":true,"queued":true}` on failure—rendering the hardened Phase 1 `handleContentReportApi` at `worker/index.js:2577` completely unreachable. Five additional P1 defects affect CI execution (`release-gates.yml` crashes on line 37), split-brain domain/brand routing (`taffarus.com` vs `tafarrus.com` + unwired 301 redirect), missing Android `CAMERA` permission & broken App Links/Tauri updater, cold-load bundle bloat (`>2.65 MB` raw JS+duplicate 390 KB `Ionicons.ttf`), real rendered Arabic/Urdu `letter-spacing: 1px` glyph breakage, and PUA Ionicon glyphs leaking into Chromium accessible button names.
3. **Biggest uncertainty:** Physical Android/Windows Urdu Nastaleeq rendering, real microphone Shazam for Quran capture, real camera barcode scanning, live User A → User B Supabase sign-out/sign-in isolation, and an actual staging Supabase-to-R2 restore drill remain unobserved (`BLOCKED` in this sandbox).

---

## 2. Gate Table and Scorecard

| Area / Hold Gate | Required | Status | Evidence | Worst Issue | Prior | Delta |
|---|---|---|---|---|---|---|
| **Hold Gate 1: Security & Privacy** | Mandatory | **FAIL (HOLD)** | `E-007`, `E-008`, `E-009` | **P0** `F-001` (`POST /api/reports` unauth bypass) | Baseline | New P0 |
| **Hold Gate 2: Typography, BiDi & A11y** | Mandatory | **FAIL (HOLD)** | `E-004`, `E-005`, `E-006` | **P1** `F-006` (Arabic `letter-spacing: 1px`), **P1** `F-007` (PUA in a11y names) | Baseline | New P1s |
| **Hold Gate 3: Build, CI & Test Integrity** | Mandatory | **FAIL (HOLD)** | `E-001`, `E-002`, `E-010` | **P1** `F-002` (`release-gates.yml` crashes via `bun run` vs `bun test`; 4/239 test failures) | Baseline | New P1 |
| **Hold Gate 4: Performance & Cold Load** | Mandatory | **FAIL (HOLD)** | `E-003`, `E-004` | **P1** `F-005` (`416.31 KB` gz `AppEntry` + missed `207 KB` `__common` + duplicate `390 KB x 2` `Ionicons.ttf`) | Baseline | Confirmed P1 |
| **Hold Gate 5: Domain, Native & Deploy Parity** | Mandatory | **FAIL (HOLD)** | `E-007`, `E-011` | **P1** `F-003` (`taffarus.com`/`tafarrus.com` split + unwired 301), **P1** `F-004` (no Android `CAMERA`) | Baseline | New P1s |
| **Hold Gate 6: Physical Device & Restore Drill** | Mandatory | **BLOCKED** | — | Missing hardware & staging creds (`T-019`, `T-020`) | Baseline | Unverified |

---

## 3. Findings (Highest Impact First)

### `F-001` · Unauthenticated `POST /api/reports` Bypasses Hardened Moderation & Fakes `202` Success
- **Category:** Security / Backend Routing · **Severity:** `P0` · **Confidence:** `CONFIRMED` · **Status:** `OPEN` · **First/Last Seen:** `2026-12-12T104147Z-verify-001`
- **Affected:** All users & catalog integrity · **Target:** `worker/index.js` (`[LOCAL-RUNTIME]`) · **Journey:** `J-005` · **Requirement:** `AUD-SEC-006` / `worker/routes/moderation.js:97`
- **Preconditions & Shortest Reproduction:** Run `bun run .verification/checks/F-001-reports-auth-bypass.ts` (sends unauthenticated `POST https://tafarrus.com/api/reports` with `{"track_id":"11111111-1111-1111-1111-111111111111","reason":"other"}` to `worker.fetch`).
- **Expected:** `HTTP 401` (`Missing or invalid Bearer token`) from `handleContentReportApi`.
- **Actual:** `HTTP 202 {"ok":true,"queued":true}` (`1/1` deterministic; confirmed by source trace).
- **Evidence:** `E-008` (`.verification/runs/2026-12-12T104147Z-verify-001/evidence/worker-billing-mod-probes.json`), replay `.verification/checks/F-001-reports-auth-bypass.ts`.
- **Location:** `worker/index.js:2294` calls `handleExploreAndMixRoutes` → `worker/src/explore.ts:1282` (`if (pathname === '/api/reports') return handleCreateContentReport(...)`) **283 lines before** `worker/index.js:2577` (`handleContentReportApi`).
- **Impact & Cause:** Demonstrated root cause: duplicate `/api/reports` route registration in `worker/src/explore.ts:1049–1088` shadows the hardened Phase 1 handler, accepts arbitrary unauthenticated `actor_id` (or `'anonymous'`), skips the 5-reports/24h quota and 3-distinct-reporter checks, writes via `SUPABASE_SERVICE_ROLE_KEY`, and returns fake `202 {"ok":true,"queued":true}` when Supabase rejects the insert.
- **Smallest Fix:** Remove the `/api/reports` branch (`lines 1282–1284`) and unused `handleCreateContentReport` from `worker/src/explore.ts` so `worker/index.js:2577` (`handleContentReportApi`) handles `POST /api/reports`.
- **Acceptance & Neighbors:** Replay `.verification/checks/F-001-reports-auth-bypass.ts` (must return `401`); test authenticated valid report (`201`/`200`), invalid reason (`400`), and verify `/api/explore/home`, `/api/explore/charts`, and `/api/mix/start` still work.

### `F-002` · Broken CI Workflow (`release-gates.yml`) Crashes on Bun Test Runner & Deploy Workflow Bypasses Gates
- **Category:** CI / Release Engineering · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Affected:** All releases / engineering · **Target:** `.github/workflows/release-gates.yml:35–42`, `.github/workflows/deploy-web-app.yml:34–72` (`[LOCAL-RUNTIME]`, `[SOURCE]`)
- **Reproduction:** Run `bun run scripts/phase4-nastaleeq-err-a11y.test.ts` (line 37 of `release-gates.yml`).
- **Expected:** All test suites execute cleanly in CI, and production deployment cannot bypass release gates.
- **Actual:** `EXIT 1`: `error: Cannot use test outside of the test runner. Run "bun test" to run tests.` on **5 of 6** lines in `release-gates.yml` (all except `phase5-architecture-scale.test.ts`). Moreover, `release-gates.yml` omits 31 of 37 test files (including `phase1-security.test.ts` and all 22 `src/modules/` specs), and `deploy-web-app.yml` runs `wrangler deploy` on `push: main` without running `typecheck`, unit tests, or `verify:gates`.
- **Smallest Fix:** Invoke `bun test` for all `node:test` suites (`scripts/` + `src/modules/`) plus `bun run scripts/phase5-architecture-scale.test.ts`, and gate `deploy-web-app.yml` on `typecheck`, tests, and `verify:gates`.

### `F-003` · Split-Brain Brand & Domain (`taffarus.com` vs `tafarrus.com`), Unwired 301 Redirect, and Legacy `lawaih.zainaxes.com` References
- **Category:** Routing / SEO / Brand Integrity · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Location:** 1,752 occurrences of `taffarus` across `src/`, `public/index.html`, `package.json`, `README.md`, `worker/routes/sitemaps.js`, `android/`, `src-tauri/` vs `tafarrus.com` in `wrangler.toml:44–45`, `.env.example:12–13`, `shared/domains.js`, `public/index.html:13–14,30`; 9 active legacy `lawaih.zainaxes.com` / `lawaihmedia.zainaxes.com` refs (`src/services/clipBackdropService.ts:59`, `src/modules/tadabbur/quran/services/quranR2Loader.ts:35`, etc.).
- **Observed Runtime Failures (`E-007`):**
  1. `GET https://taffarus.com/track/abc?t=10` with `ENABLE_TYPO_DOMAIN_REDIRECT="1"` returned **HTTP 404** (`Location: null`) — `buildTypoRedirectResponse` in `shared/domains.js` is never called by `worker/index.js`.
  2. `GET https://tafarrus.com/sitemap.xml` with `SITE_ORIGIN="https://tafarrus.com"` emitted `<loc>https://taffarus.com/sitemaps/static.xml</loc>`.
  3. Live rendered UI displays `Taffarus`, links footer to `https://creator.taffarus.com/dashboard`, and checks `window.location.hostname === 'taffarus.com'` (`SettingsModal.tsx:335`, `GlobalTopBar.tsx:155`, `LeftLibrarySidebar.tsx:802`, `AppShell.tsx:295`).
- **Smallest Fix:** Lock one canonical spelling/domain with the owner (note historical brief indicated `taffarus.com` vs migration config `tafarrus.com`), unify every client/worker/manifest/sitemap/HTML/SEO reference, wire `buildTypoRedirectResponse` at the top of `worker/index.js` `fetch()`, and eliminate remaining `lawaihmedia.zainaxes.com` / `tadabbur-storage.lawaih.zainaxes.com` defaults.

### `F-004` · Missing Android `CAMERA` Permission, Mismatched App Links Host, and Tauri Updater CSP Mismatch
- **Category:** Native Packaging (Android & Desktop) · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Location:** `android/app/src/main/AndroidManifest.xml:4–13,53–55`; `src-tauri/tauri.conf.json:3,27,68,76`.
- **Actual:** `AndroidManifest.xml` declares `RECORD_AUDIO` but omits `<uses-permission android:name="android.permission.CAMERA" />` (breaking the Halal/Boycott Barcode Scanner on Android) and sets App Links strictly to `android:host="taffarus.com"`. `src-tauri/tauri.conf.json` sets updater endpoint to `https://taffarus.com/releases/latest.json` and schemes `["taffarus", "lawaih"]`, while its own CSP `connect-src` only lists `https://tafarrus.com` (not `https://taffarus.com`).
- **Smallest Fix:** Add `<uses-permission android:name="android.permission.CAMERA" />` (with `android:required="false"` feature tag), align App Links / deep-link schemes / Tauri updater URL with the single canonical domain, and ensure updater host is permitted in Tauri CSP.

### `F-005` · Cold-Load Bundle Budget Exceeded (`416.31 KB` gz `AppEntry`) + Duplicate `390 KB` `Ionicons.ttf` & Uncounted `207 KB` `__common` Chunk
- **Category:** Performance · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Evidence:** `E-003` (`bun run verify:gates` Gate D FAIL: `AppEntry` = `416.31 KB` gz / `1,504.01 KB` raw; raw cold load `1.687 MiB`), `E-004` (`browser-desktop-1440.txt` lines 65–95).
- **Actual in Real Chromium:** Browser actually downloaded:
  - `/_expo/static/js/web/AppEntry-*.js`: `1,540,405 B`
  - `/_expo/static/js/web/__common-*.js`: `207,535 B` *(omitted by `scripts/ci-release-gates.ts`!)*
  - `/fonts/Ionicons.ttf`: `390,024 B` **AND** `/assets/vendor/@expo/vector-icons/.../Ionicons.*.ttf`: `390,024 B` (**780 KB duplicate font download!**)
  - Total raw static JS + fonts downloaded on cold load exceeds **2.65 MB** before catalog images (plus `782.8 KB` & `243.9 KB` Wikimedia fallback portraits when `/api/img` is unavailable).
- **Smallest Fix:** Deduplicate `Ionicons.ttf` (remove redundant `@font-face` or alias Expo's bundled font), update `scripts/ci-release-gates.ts` to sum ALL entry `<script>` tags (`__common` + `AppEntry` + runtime), and code-split heavy non-initial modules (`@supabase/supabase-js` non-auth features, `localforage`, `@tauri-apps/api`, `verified-portraits.json`, Tadabbur/Studio/Clips) to hit `<= 250 KB` gz.

### `F-006` · Real Rendered Arabic/Urdu Category Badges Break Cursive Joining (`letter-spacing: 1px`, `line-height: normal`, `dir: ltr`)
- **Category:** Typography / RTL & BiDi · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Evidence:** `E-005` (`.verification/runs/2026-12-12T104147Z-verify-001/evidence/browser-urdu-1440.txt`).
- **Actual:** Live book cards rendering `"الفنون"` and `"التربية والتعليم"` compute `font-size: 9.5px`, `line-height: normal`, `letter-spacing: 1px`, `dir: ltr`, `font-synthesis: weight style small-caps`, and Latin primary font stack (`Plus Jakarta Sans`). Positive letter-spacing visually disconnects cursive Arabic/Urdu glyphs. Additionally, setting `lawaih_app_language='ur'` / `lawaih_language_prefs_v1` in `localStorage` did not update `<html lang>` / `dir` / `data-app-lang` on the main Home shell.
- **Smallest Fix:** Wrap Arabic/Urdu book/category badges in script-aware Nastaleeq/Arabic typography (`letterSpacing: 0`, `lineHeight >= 2.2`, `fontSynthesis: 'none'`, `dir="auto"`/`<bdi>`) and wire root `LanguageProvider` DOM sync (`lang`, `dir`, `data-app-lang`) across the main app shell.

### `F-007` · PUA Ionicon Glyphs Leak Into Screen-Reader Accessible Names (False-Positive Unit Test)
- **Category:** Accessibility · **Severity:** `P1` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Evidence:** `E-004` (Playwright accessibility snapshot `.playwright-cli/page-2026-12-12T10-45-49-193Z.yml`).
- **Actual:** Real Chromium exposes Private-Use-Area codepoints directly in accessible button names: `button " Home"`, `button " Clips"`, `button " Explore"`, `button " Tadabbur"`, `button " Collection "`, `button " Upload"`, `button " Liked"`. `scripts/phase4-nastaleeq-err-a11y.test.ts` passed because it only regex-checked selected files and missed `LeftLibrarySidebar.tsx` and child `<generic>` icon nodes.
- **Smallest Fix:** Apply `aria-hidden="true"` (`importantForAccessibility="no"`) to every decorative `<Ionicons>` / icon wrapper in `LeftLibrarySidebar.tsx`, `GlobalTopBar.tsx`, and `BottomPlayerBar.tsx`, and add a DOM accessibility-name check banning `/[\uE000-\uF8FF]/`.

### `F-008` · 4 Failing Tests Across the Full 37-File Test Corpus (`235 pass / 4 fail`)
- **Category:** Test Suite Maintenance · **Severity:** `P2` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Locations:**
  1. `scripts/tadabbur-identify-phase2.test.ts:130` — asserts old 4-key array `['ayah','confidence','status','surah']` after Phase 5 added verified Uthmani fields.
  2. `src/modules/language/__tests__/phase1.language.spec.ts:141` — asserts old `minHeight === 40` after Phase 4 hardened control touch target to `44`.
  3. `src/modules/language/__tests__/phase2.fonts-and-css.spec.ts:134` — asserts old regex `/--lawaih-control-lh\s*:\s*2\.1/` after Phase 4 raised it to `2.25`.
  4. `src/modules/tadabbur/quran/__tests__/phase4.quran-r2-release.spec.ts:580` — fails with `Master manifest not found: /app/applet/dist/r2/quran/manifest.json` because `bun run build` does not emit R2 Quran pack manifests.
- **Smallest Fix:** Update the 3 stale Phase 1/2 expectations to match the ratified Phase 4/5 contracts, and gate or generate the R2 manifest fixture cleanly in the Quran Phase 4 test.

### `F-009` · WCAG 2.2 Target Size `< 24px` on Mobile `360×800`
- **Category:** Accessibility / Mobile UX · **Severity:** `P2` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Evidence:** `E-006` (`browser-mobile-360.txt`): `11` visible interactive controls measure `< 24px` tall (`Show all` buttons `53×23px`; footer links `Taffarus for Creators`, `About`, `Privacy`, `Terms`, `Copyright`, `Contact` at `16px` height).
- **Smallest Fix:** Add `min-height: 24px` (ideally `44px` on mobile) and vertical padding to `Show all` buttons and footer links.

### `F-010` · Unsolicited Background Audio/Lyrics/Home Prefetching on Non-Home Routes & Legacy Media URLs in Catalog
- **Category:** Performance / Bandwidth · **Severity:** `P2` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Evidence:** `E-004`, `E-006`: Landing directly on `/tadabbur` or `/courses` triggers 3 `/api/lyrics/*` fetches (carrying `lawaihmedia.zainaxes.com` MP3 URLs) and 3 `/api/feed/home` requests; live Supabase catalog returns `lawaihmedia.zainaxes.com` and `images.unsplash.com` URLs.
- **Smallest Fix:** Gate home-feed and lyrics prefetching to active Home/playback views only, and migrate DB `tracks`/`books` media URLs from `lawaihmedia.zainaxes.com` / `images.unsplash.com` to canonical R2 storage.

### `F-011` · Legacy Cloudflare Bindings in `wrangler.toml` & Stale Setup Instructions in `README.md`
- **Category:** Infrastructure / Documentation · **Severity:** `P2` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Location:** `wrangler.toml:22,27,29–35,47–48` (retains legacy `database_id`, `SEARCH_KV.id`, `MASAIL_VEC`, `HADITH_VEC`, `pub-*.r2.dev`, `lawaih.help-zyd.workers.dev`); `README.md:7,30,52,77,100` (lists absent `ios/` directory, wrong `SYNC_CAPACITOR_OTA=1` vs `SYNC_ANDROID_OTA=1` in `package.json:21`, and `creators.taffarus.com`).

### `F-012` · Heavy `801 KB` Uncompressed `public/og-image.png` & Missing Static CSP/HSTS in `public/_headers`
- **Category:** Assets / Security Headers · **Severity:** `P3` · **Confidence:** `CONFIRMED` · **Status:** `OPEN`
- **Location:** `public/og-image.png` (`801,314 bytes`); `public/_headers:49–53` (sets `Permissions-Policy`, `X-Content-Type-Options`, `Referrer-Policy` but relies solely on edge worker middleware for `Content-Security-Policy` and `Strict-Transport-Security`).

---

## 4. Claims and Journeys Matrix

| Claim / Journey | Case | Target | Normal | Boundary / Edge | Interruption / Retry | Permission / Auth | Evidence | Finding |
|---|---|---|---|---|---|---|---|---|
| `C-001..003` / `J-001` Clean build & types | `T-001..003`, `T-007` | Local Bun/TS/dist | `PASS` | 4/4 negative controls `PASS` | Repeated 7-suite pass `52/52` `PASS` | N/A | `E-001..003`, `E-010` | — |
| `C-010,016` / `J-001` CI & full tests | `T-010`, `T-016` | Workflows + 37 test files | `FAIL` (CI crashes; `235/239`) | 31/37 omitted in CI | N/A | Deploy skips gates | `E-002` | `F-002`, `F-008` |
| `C-006,013,015` / `J-002` Listener cold load & UI | `T-006`, `T-013`, `T-015`, `T-018` | Chromium `dist/` | `FAIL` (bundle + PUA) | `1440`/`360`/`320` overflow `PASS`; targets `FAIL` | `/api/connect/ws` = `0` `PASS` | Guest browsing `PASS` | `E-003`, `E-004`, `E-006` | `F-005`, `F-007`, `F-009`, `F-010` |
| `C-014` / `J-003` Urdu/Arabic typography | `T-014` | Chromium `dist/` | `FAIL` (badges `1px` tracking) | `<bdi>` titles `2.3` lh `PASS` | Reload lang sync `FAIL` | N/A | `E-005` | `F-006` |
| `C-004` / `J-004` Guide AI removed, Shazam kept | `T-004` | Worker + Chromium | `PASS` (`404` + UI clean) | Bad MIME `415` `PASS` | — | Unauth voice `401` `PASS` | `E-006`, `E-007` | — |
| `C-005,008,009` / `J-005` Edge API & Moderation | `T-005`, `T-008`, `T-009` | Worker runtime + SQL | `FAIL` (`/api/reports` `202`) | Webhooks no-secret `401` `PASS` | Fake `202` on DB error `FAIL` | Unauth `/api/reports` bypass `FAIL` | `E-007`, `E-008`, `E-009` | `F-001` |
| `C-011,017,020` / `J-006` Domains, SEO & Restore | `T-011`, `T-017`, `T-020` | Worker + CLI + Staging | `FAIL` (split domains, 301 404) | Missing env exit `2` `PASS` | Staging restore `BLOCKED` | — | `E-007`, `E-009`, `E-011` | `F-003`, `F-011`, `F-012` |
| `C-012,019` / `J-007` Android & Desktop native | `T-012`, `T-019` | Manifests + Hardware | `FAIL` (no `CAMERA`, wrong host) | Tauri CSP vs updater `FAIL` | Physical device `BLOCKED` | — | `E-011` | `F-004` |

### Data & Security Rules Enforcement Table
| Rule | Enforcement Point | Verification | Residual Risk |
|---|---|---|---|
| `SECURITY DEFINER` fixed `search_path` | `supabase/migrations/20261212_phase1_security_hardening.sql:376–420` (`pg_proc` sweep) | `[SOURCE]` verified catalog loop | Pending live staging migration apply (`T-020`) |
| Billing webhooks fail closed `401` | `worker/billingRoutes.js:188–220` | `[LOCAL-RUNTIME]` + Negative Control 1 (`PASS`) | Live Stripe/Paddle sandbox delivery untested |
| Moderation `POST /api/reports` auth & 5/24h quota | `worker/routes/moderation.js:97` (**SHADOWED**) | `[LOCAL-RUNTIME]` **`FAIL`** (`F-001` returned `202`) | **P0 active bypass** until `explore.ts:1282` removed |
| Voice search `401` / Identify audio `415` & `413` | `worker/routes/voiceSearch.js`, `worker/routes/identifyAudio.js` | `[LOCAL-RUNTIME]` + `phase1-security.test.ts` (`PASS`) | Real Groq/Workers AI quota latency on staging |
| Zero BiDi override chars & `0` runtime High CVEs | `src/`, `worker/`, `functions/`, `bun.lock` | `[SOURCE]` + `bun audit` (`PASS`) | 21 dev-only `tar@7.5.24` High CVEs via `@capacitor/cli` |

---

## 5. Coverage and Execution Summary

- **Case Totals (20 total):** `PASS: 8` · `FAIL: 8` · `FLAKY: 0` · `PARTIAL: 2` · `BLOCKED: 2` · `NOT_TESTED: 0` · `N/A: 0`
- **Verified Fraction:** `8 / (20 - 0) = 8/20 (40%)`
- **Unresolved Defects by Severity:** `P0: 1` · `P1: 6` · `P2: 4` · `P3: 1` · `Improvement: 0` (**12 total**)
- **Automated Test Execution:** `235 pass / 4 fail` across all **37** discovered test files (`scripts/`: `101 pass / 1 fail`; `src/modules/`: `134 pass / 3 fail`). Determinism repeat across 7 core suites: `52/52 pass` (`0` flaky).
- **Negative Controls (Disposable `/tmp` Copy):** `4/4` caught:
  1. Mutating `verifyStripeWebhookSignature` to `return true` → `phase1-security.test.ts` failed (`2` failures).
  2. Mutating `rankBetween` to `return "a0"` → `phase5-architecture-scale.test.ts` failed (`3` failures).
  3. Mutating `sessionPurge` `removeItem` to `getItem` → `phase2-security.test.ts` failed (`3` failures).
  4. Injecting `"service_role"` in `src/__neg_ctrl_tmp.ts` → `ci-release-gates.ts` Security Gate failed.
- **Workspace Integrity:** Pre-run and post-run SHA-256 over all eligible product files matched identically (`9632116452ea2cef70996c0ed8a289dd2647971ea481a27716ea159c59c324f3`).

---

## 6. Changes Since Baseline

- First `VERIFY.md v2.0` baseline run in `.verification/` (no prior `.verification/` directory existed).
- Compared against `docs/launch-go-checklist.md` (which reported Gates 1–3 as `GO` and Gate 4 as `HOLD`): this deeper runtime + browser + full-corpus audit exposed **7 previously undetected issues** (`F-001` P0 auth bypass on `/api/reports`, `F-002` broken CI `bun run` test runner, `F-003` `taffarus.com`/`tafarrus.com` split + unwired 301 redirect, `F-004` missing Android `CAMERA` permission, `F-005` duplicate 390 KB `Ionicons.ttf` & uncounted `207 KB` `__common`, `F-006` Arabic `letter-spacing: 1px` on badges, `F-007` PUA glyphs in Chromium accessible names).

---

## 7. Unverified Register

| Gap ID | Missing Observation | Consequence | Obstacle | Prerequisite / Next Safe Step |
|---|---|---|---|---|
| `T-019a` | Real Android & Windows Urdu Nastaleeq rendering (`IbadahShell`, `SmartArtwork`, `EncoreCard`) + mixed-script copy-paste | Platform font shaping bugs (DirectWrite / Android WebView / HarfBuzz) could still clip diacritics | No physical Android/Windows devices in Linux sandbox | Install signed APK + Windows Tauri build on real devices and inspect per `docs/launch-go-checklist.md` §3.1 |
| `T-019b` | Real microphone Shazam for Quran (`POST /api/identify/audio`) & real camera Barcode Scanner on Android/Web | Hardware capture, permissions, and live Groq transcription latency untested end-to-end | No mic/camera hardware or live staging worker in sandbox | Run after fixing `F-004` (`CAMERA` permission) against staging HTTPS origin |
| `T-019c` | Real User A → Sign Out → User B account switch with live Supabase JWTs & IndexedDB | Real auth session transitions could still leak cached state | No synthetic staging test accounts in sandbox | Execute with two synthetic staging accounts and verify zero queue/library carryover |
| `T-020` | Staging DB-to-R2 backup restore consistency drill | Backup restore completeness & orphan R2 media pointers unproven | No staging `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_PUBLIC_BASE_URL` | Run `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... R2_PUBLIC_BASE_URL=... bun run scripts/verify-db-r2-consistency.ts --sample 200` |

---

## 8. Fixer Handoff

### Top 5 Priority Actions (Must Fix First)
1. **`F-001` (P0):** Delete `/api/reports` route shadowing in `worker/src/explore.ts:1282–1284` (and unused `handleCreateContentReport`) so `worker/index.js:2577` (`handleContentReportApi`) enforces auth, rate limits, and real error responses. Verify with `bun run .verification/checks/F-001-reports-auth-bypass.ts` (must exit 0 with `401`) while keeping `/api/explore/*` green.
2. **`F-002` (P1):** Fix `.github/workflows/release-gates.yml` to run `bun test` across all `scripts/*.test.ts` and `src/modules/**/*.spec.ts(x)` plus `bun run scripts/phase5-architecture-scale.test.ts`; wire `typecheck`, tests, and `verify:gates` as a required gate before `wrangler deploy` in `.github/workflows/deploy-web-app.yml`.
3. **`F-003` + `F-004` (P1):** Confirm canonical domain (`taffarus.com` vs `tafarrus.com`), align all 1,752 client/worker/manifest/sitemap/HTML/Tauri updater references, wire `buildTypoRedirectResponse` at the top of `worker/index.js` `fetch()`, add `<uses-permission android:name="android.permission.CAMERA" />` to `AndroidManifest.xml`, and align Tauri CSP `connect-src` with its updater URL.
4. **`F-005` (P1):** Deduplicate `Ionicons.ttf` (`-390 KB` immediate savings), fix `scripts/ci-release-gates.ts` to sum all entry JS chunks (`__common` + `AppEntry` + runtime), and dynamically split heavy non-initial chunks to bring initial JS `<= 250 KB` gz.
5. **`F-006` + `F-007` (P1):** Fix Arabic/Urdu category badges (`letter-spacing: 0`, `line-height >= 2.2`, `font-synthesis: none`, `dir="auto"`), sync `LanguageProvider` root DOM attributes on Home, and add `aria-hidden="true"` to all decorative `<Ionicons>` icons in `LeftLibrarySidebar.tsx`, `GlobalTopBar.tsx`, and `BottomPlayerBar.tsx`.

### Should Fix / Later
- **Should Fix:** `F-008` (update 3 stale Phase 1/2 test assertions + R2 manifest test fixture), `F-009` (raise mobile touch targets `>= 24px`/`44px`), `F-010` (stop unsolicited lyrics/home prefetch on `/tadabbur` & `/courses` and migrate legacy `lawaihmedia.zainaxes.com` DB rows), `F-011` (strip retired Vectorize/legacy IDs from `wrangler.toml` and fix `README.md`).
- **Later:** `F-012` (compress `public/og-image.png` from `801 KB` to `< 120 KB`, add static security headers to `public/_headers`).

**Next-Run Invocation:**
```text
Run VERIFY.md in REGRESSION mode. Replay F-001 through F-012 and .verification/checks/F-001-reports-auth-bypass.ts, then check for new failures.
```

---

## 9. Trust Statement

- **Listeners (Web):** Core browsing, Tadabbur hub, Courses waitlist, Guide AI removal, and zero-WS-storm behavior can be trusted in local runtime. Arabic/Urdu category badge legibility (`F-006`), screen-reader icon hygiene (`F-007`), mobile tap targets (`F-009`), cold-load transfer weight (`F-005`), and canonical link consistency (`F-003`) **cannot** yet be trusted.
- **Listeners (Android & Desktop):** **Cannot be trusted** until `F-004` (missing `CAMERA` permission, App Links host, Tauri updater/CSP mismatch) is fixed and physical device checks (`T-019`) pass.
- **Creators & Moderators:** Billing webhooks fail closed cleanly (`401`), but community reporting (`POST /api/reports`) **cannot be trusted** due to `F-001` (unauthenticated bypass & silent `202` fake success).
- **Operators / Release Engineers:** Automated CI (`release-gates.yml`) **cannot be trusted** until `F-002` is fixed (`bun run` crashes immediately and `deploy-web-app.yml` bypasses gates), and staging DB-to-R2 restoration (`T-020`) remains unverified.
- **Single Most Consequential Ordinary Failure Observed:** An unauthenticated caller sending `POST /api/reports` bypasses all authentication, rate limits, and moderation rules and receives `HTTP 202 {"ok":true,"queued":true}` even when the write fails (`F-001`), while Android users opening the Halal Barcode Scanner have no `CAMERA` permission declared in `AndroidManifest.xml` (`F-004`).
- **Critical Unknown:** Real-hardware Urdu Nastaleeq rendering, live Shazam mic / Barcode camera flows, live User A → User B auth switch, and staging DB-to-R2 restore consistency (`T-019`, `T-020`).
