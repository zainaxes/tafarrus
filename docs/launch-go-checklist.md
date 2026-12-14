# Tafarrus — Production Launch Go / No-Go Checklist

**Release Readiness Determination:** **CONDITIONAL HOLD** (3 of 4 automated CI gates **PASS**; Gate 4 Performance & Bundle Budget is **HOLD**; Gate 5 Physical Device & Staging Restore Drill awaits Zain's manual sign-off).

> Every verification number below was measured directly from local execution on the current repository state. No CI gate thresholds were weakened and no failing tests were silenced.

---

## 1. Automated Pre-Launch Verification Evidence

| Check | Command | Exit / Result | Notes |
|---|---|---|---|
| Frozen lockfile install | `bun install --frozen-lockfile` | **EXIT 0** | Checked 1,000 installs across 980 packages (no changes) in 61 ms (Bun 1.4.5). |
| TypeScript strict check (`AUD-TS-001`) | `bun run typecheck` | **EXIT 0 — 0 errors** | Root `tsconfig.json` strict over `src/`; split `tsconfig.scripts.json` & `tsconfig.worker.json`. |
| Production web build | `bun run build` | **EXIT 0** | 1,114 modules bundled; 70 web assets emitted to `dist/`. |
| Unit test suites (`scripts/*.test.ts`) | 15 suites (`bun test` / `bun run`) | **101 PASS / 1 FAIL** (102 total) | 14/15 suites 100% green. Only failure: `scripts/tadabbur-identify-phase2.test.ts` test 2 (line 130) asserts legacy 4-key object `['ayah', 'confidence', 'status', 'surah']` after Phase 5 expanded `matchQuranTranscript` with verified Uthmani fields (`surahNumber`, `ayahNumber`, `surahNameAr`, `surahNameEn`, `ayahTextUthmani`, `matchedExcerpt`). |
| Automated CI release gates | `bun run verify:gates` | **3/4 PASS — 1 FAIL (Gate D)** | Gates A (Security), B (Nastaleeq & BiDi), and C (Reliability & Hygiene) all **PASS**. Gate D (Performance & Bundle Budget) **FAILS**: `AppEntry` is **416.31 KB gzipped** (`1,504.01 KB` raw) vs `<= 250 KB` gzipped hard cap; total uncompressed cold-load is **1.687 MiB** (`1,769,022 B`) vs `< 1.5 MiB` cap (wire-transferred compressed cold-load is **483.43 KB** gzipped / `0.472 MiB`). |
| Dependency vulnerability audit | `bun audit` | **0 runtime-reachable High/Critical CVEs** | 28 total advisories reported: 21 High exclusively in `tar@7.5.24` via devDependency `@capacitor/cli` (build-time CLI only, never bundled to Web/Android/Desktop runtime), plus 7 Moderate in dev/build/static-SVG tooling (`css-what`, `glob`, `minimatch`). |

---

## 2. Five Independent Hold Gates — Final Status Table

| # | Independent Hold Gate | Automated / Manual Evidence | Current Status | Release Blocker / Required Action |
|---|---|---|---|---|
| **1** | **Security, Privacy & Isolation** (Phases 1–2: Guide AI removal, Audio/Voice rate-limits, Supabase RLS/RPC `SET search_path`, Native Shell CSP, `allowBackup="false"`, CORS/Vary, Zero `service_role` in `src/`) | `bun run verify:gates` → `[PASS] Security Gate`<br>`scripts/phase1-security.test.ts` (7/7 PASS)<br>`scripts/phase2-security.test.ts` (5/5 PASS)<br>`bun audit` → **0 runtime-reachable High/Critical CVEs** | **PASS (GO)** | None. |
| **2** | **Nastaleeq Typography, BiDi Safety & A11y** (Phase 4: `lineHeight >= 2.2`, `letterSpacing: 0`, `font-synthesis: none`, zero invisible BiDi overrides `U+202A–U+202E` / `U+2066–U+2069`) | `bun run verify:gates` → `[PASS] Nastaleeq & BiDi Gate`<br>`scripts/phase4-nastaleeq-err-a11y.test.ts` (14/14 PASS) | **PASS (GO)** | Complete visual verification on physical Android + Windows devices in Gate 5. |
| **3** | **Reliability, Type Safety & Brand Hygiene** (Phases 2–6: `AUD-TS-001` 0 TS errors, zero silent `catch { return []; }`, zero `dangerouslySetInnerHTML` / `console.log(` / `window.alert(` / `window.confirm(`, zero legacy brand/Unsplash references) | `bun run typecheck` → **0 errors**<br>`bun run verify:gates` → `[PASS] Reliability & Hygiene Gate`<br>`scripts/phase5-architecture-scale.test.ts` (11/11 PASS)<br>`scripts/domains-migration.test.ts` (4/4 PASS)<br>`scripts/seo-indexing.test.ts` (9/9 PASS) | **PASS (GO)** | Follow-up: update legacy 4-key assertion in `scripts/tadabbur-identify-phase2.test.ts:130` to match the Phase 5 verified Uthmani return contract. |
| **4** | **Performance & Bundle Budget** (Phase 3 / Gate D: initial JS `<= 250 KB` gz, cold-load `< 1.5 MiB`) | `bun run verify:gates` → `[FAIL] Performance & Bundle Budget Gate`<br>Entry chunk `_expo/static/js/web/AppEntry-06e236b6fac5b1f2e28bffd64cabff56.js`: **416.31 KB gz** (`1,504.01 KB` raw)<br>Uncompressed cold-load: **1.687 MiB** (compressed wire total: **483.43 KB gz**) | **HOLD** | Either: (a) dynamically split `@supabase/supabase-js`, `localforage`, `Ionicons` glyph map, `verified-portraits.json` / `verified-durations.json`, and `@tauri-apps/api` out of `AppEntry` to drop initial JS `<= 250 KB` gz (~170 KB gz reduction needed), **or** (b) issue an explicit Principal sign-off accepting the `483.43 KB` compressed wire payload for Expo Web v1. |
| **5** | **Physical Device & Staging DB/R2 Restore Verification** | Scripts ready: `scripts/verify-db-r2-consistency.ts` (verified exit 2 on missing env, zero hardcoded secrets); `.github/workflows/release-gates.yml` configured. | **MANUAL SIGN-OFF REQUIRED** | Zain must complete the 5-Minute Physical Device Sign-Off checklist below before flipping production DNS to `tafarrus.com`. |

---

## 3. 5-Minute Physical Device Sign-Off (Zain)

Run each check on real hardware against the staging/pre-production deployment before cutting over `tafarrus.com`:

- [ ] **1. Android + Windows Urdu Nastaleeq Visual Gate**
  - Open **Tafarrus** on a real Android phone (Capacitor build) and Windows Desktop (Tauri v2 build).
  - Inspect Urdu Nastaleeq rendering on `IbadahShell`, `SmartArtwork`, and `EncoreCard`: verify zero vertical clipping of diacritics/ascenders/descenders, zero broken cursive ligature joins, and crisp `font-synthesis: none` weight rendering.
  - Copy-paste a mixed Urdu + English + Arabic string from a verse/card into an external notes app and confirm text order is clean (no mangled BiDi ordering or stray control marks).

- [ ] **2. Real-Device Shazam for Quran (`POST /api/identify/audio`)**
  - Tap `IdentifyTriggerButton` on Android and Web (HTTPS).
  - Grant microphone permission, recite or play 6–10 seconds of a Surah (e.g., Al-Fatihah or Al-Ikhlas).
  - Confirm `IdentifyQuranModal` captures audio, returns the matched Surah/Ayah with verified Uthmani text (`ayahTextUthmani`), and deep-links cleanly into `TadabburQuranReader`.

- [ ] **3. Real-Device Halal / Boycott Barcode Scanner (`camera=(self)`)**
  - Open the Halal / Boycott Barcode Scanner on Android and mobile Web.
  - Confirm the Permissions-Policy header allows `camera=(self)` without CSP/iframe blockage, live camera preview renders smoothly, and scanning a retail barcode resolves a product status cleanly.

- [ ] **4. Real-Device Account Switch Isolation (`AUD-AUTH-001`)**
  - Sign in as **User A**, play a track, queue 2 items, and favorite a track/book.
  - Sign out completely.
  - Sign in as **User B** on the exact same device/browser session.
  - Confirm **zero** leakage of User A's playback queue, recently played history, saved library, or cached profile state.

- [ ] **5. Staging DB-to-R2 Backup Restore Drill**
  - Against a freshly restored staging Supabase database and R2 public bucket, run:
    ```bash
    SUPABASE_URL="https://<staging-project>.supabase.co" \
    SUPABASE_SERVICE_ROLE_KEY="<staging-service-role-key>" \
    R2_PUBLIC_BASE_URL="https://<staging-r2-public-domain>" \
    bun run scripts/verify-db-r2-consistency.ts --sample 200
    ```
  - Confirm exit code **0** and `"orphanPointers": []` in the JSON report.

---

## 4. Sign-Off Record

| Role | Name | Decision (`GO` / `HOLD`) | Date | Notes |
|---|---|---|---|---|
| Engineering Lead / Product Owner | Zain | `PENDING` | — | Confirm Gate 4 budget disposition & complete Section 3 checks 1–5. |
