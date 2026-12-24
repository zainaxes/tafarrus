# Taffarus Operations & Platform Control-Plane Audit Report (Phase 0)

- **Platform:** Taffarus (`taffarus.com` + `creator.taffarus.com` across Web, Android Capacitor, and Tauri Desktop)
- **Primary Database Mode (`wrangler.toml:58`):** `DATABASE_PRIMARY = "aeon"` (YugabyteDB Aeon via Cloudflare Hyperdrive `AEON_DB`), coexisting with Supabase Auth, Supabase Postgres, Supabase Storage, Supabase Edge Functions, Cloudflare D1, 3 Cloudflare R2 buckets, Cloudflare KV, Cloudflare Vectorize, 2 Durable Objects, Internet Archive (IAS3), and GitHub Actions workers.
- **Audit Scope:** Strictly control-plane, admin/ops UIs, privileged APIs, auth/RBAC/ban enforcement, DB schemas/indexes/migrations, background jobs/side effects, and client enforcement hooks. Zero application code modified.

---

## 1. Scoped File Map

### 1.1 Ops & Admin Frontend Views, Routes & Services
| File | Role | Backend Target |
|---|---|---|
| `src/screens/SuperAdminScreen.tsx` | Primary Super Admin dashboard (Overview, Users, Content, Social Corner, System Config) | Cloudflare Worker `/api/admin/*` (`socialCorner.js`) -> YugabyteDB Aeon |
| `src/screens/creators/CreatorAdminScreen.tsx` | Creator Portal admin panel (Creators, Uploads, Lyrics, Audit Logs) | Direct browser Supabase client (`creatorService.ts`) + Supabase Edge Function `admin-ops` -> **Supabase Postgres** |
| `src/components/AdminMLOpsDashboard.tsx` | Recommendation & A/B experiments console | Worker `/api/v1/admin/experiments/*` & `/api/v1/admin/ml/*` (`experiments.js`, `mlTunerCron.js`) |
| `src/modules/tadabbur/AdminVerifyConsole.tsx` | Scholarly text revision diff, Surah 1 checklist, Hadith SEO edge & topic hub verifier | Pages Function `/api/tadabbur/admin/review` & Worker `/api/tadabbur/admin/*` |
| `src/services/creatorService.ts` (lines 792–976) | Browser-side admin queries/mutations (`adminFetchAllCreators`, `adminUpdateCreatorFlags`, `adminFetchCommunityUploads`, `adminFetchPendingLyrics`, `adminApproveLyrics`, `adminRejectLyrics`) | Direct `creatorSupabase.from(...)` -> **Supabase Postgres** (bypasses Worker & Aeon) |
| `src/screens/creators/CreatorPortalApp.tsx` (lines 173–220, 413) | Creator portal routing, auth hydration, and `is_banned` UI gate | `creatorSupabase` (`creator_profiles`) |

### 1.2 Admin & Privileged Backend APIs
| File | Route Surface | Auth Mechanism |
|---|---|---|
| `worker/index.js` | Main Cloudflare Worker router, cron dispatcher, `/api/remote-config`, `/api/v1/config` (duplicated), `/api/connect/*` | Mixed (delegates to route handlers; `/api/connect/*` unauthenticated) |
| `worker/routes/socialCorner.js` (lines 385–1234) | `handleSuperAdminRoute`: `/api/admin/overview`, `/search`, `/users`, `/users/:id`, `/content`, `/content/:type/:id`, `/categories*`, `/posts*`, `/system`, `/impersonate/:id` | `SUPER_ADMIN_EMAILS` env var CSV whitelist |
| `worker/routes/moderation.js` | `POST /api/reports`, `POST /api/moderation/check`, auto-quarantine threshold logic | Supabase JWT (non-unified) + `databaseFetch` |
| `worker/creatorUpload.js` (lines 280–876) | `/api/v1/creator/upload`, `POST /api/v1/reports`, `POST /api/v1/admin/moderate/:trackId` | `requireAuth` (`roles: ['admin']`) |
| `worker/routes/studioUploads.js` | `POST /api/uploads/init`, `PUT /api/uploads/part`, `POST /api/uploads/commit`, `DELETE /api/uploads/abort` | Supabase JWT; `is_banned` checked on `/init` only |
| `worker/routes/telegramAdmin.js` | Telegram Bot webhook for one-tap track deletion & creator suspension | Optional `TELEGRAM_WEBHOOK_SECRET` (**fail-open** when unset) |
| `worker/experiments.js` | `/api/v1/admin/experiments*` CRUD, pause/killswitch, metrics | `requireAuth` (`roles: ['admin']`) |
| `worker/mlTunerCron.js` | `/api/v1/admin/ml/*` weight tuning, model config updates, nightly tuner trigger | `requireAuth` (`roles: ['admin']`) |
| `worker/billingRoutes.js` | Stripe/Paddle webhooks, checkout, `POST /api/v1/admin/payouts/run` | `requireAuth` (`roles: ['admin']`) + provider signatures |
| `worker/notificationRoutes.js` | User inbox, push device registration, `POST /api/notifications/internal/publish` | Static `ADMIN_API_KEY` header on internal publish |
| `worker/recEngine.js` (lines 1005–1080) | `authorizeEmbedRequest` (embedding trigger/admin backfill) | Static `REC_ADMIN_SECRET` OR `SUPABASE_SERVICE_ROLE_KEY` OR any `is_verified` creator |
| `worker/libraryRoutes.js` (lines 175–245) | `/api/v1/me/*` and `DELETE /api/v1/account` (hard-blocked 503 under `aeon`) | `requireAuth` |
| `src/worker/tadabbur/adminRoutes.ts` | `/api/tadabbur/admin/*` (corpus publish, Hadith edge & topic hub approval) | Static `TADABBUR_ADMIN_TOKEN` (`!==`) |
| `functions/api/admin/[[path]].js` | Cloudflare Pages Function proxy forwarding `/api/admin/*` to Worker | Pass-through proxy |
| `functions/api/tadabbur/admin/review.js` | Pages Function revision approval/publish/withdraw with `expected_version_token` | `tadabbur_role_grants` (`reviewer`/`mufti`/`publisher`) |
| `functions/api/broadcast.js` | Public broadcast/announcement endpoint | Reads R2 `remote-config.json` |
| `supabase/functions/admin-ops/index.ts` | Supabase Edge Function for Creator Admin actions & `GET /audit-logs` | Checks `creator_profiles.role IN ('admin', 'super_admin')` in Supabase Postgres |
| `supabase/functions/delete-account/index.ts` | Account deletion + IA/Storage purge in Supabase | Bearer JWT -> Supabase Postgres + IA + Supabase Storage |
| `supabase/functions/delete-media/index.ts` | Track/book deletion across Supabase Postgres, Storage, and IA | Bearer JWT (owner or Supabase `admin`) |

### 1.3 Auth, Session, RBAC, Ban & Edge Security
| File | Role |
|---|---|
| `worker/authMiddleware.js` | `requireAuth`, JWT verification via Supabase `/auth/v1/user`, role lookup from `user_profiles.role` |
| `worker/middleware/edgeSecurity.js` | CORS, security headers, request sanitization, edge guardrails |
| `worker/aeonRest.js` | PostgREST-compatible HTTP-to-SQL shim over Hyperdrive `AEON_DB` |
| `shared/maintenancePage.js` | Static HTML maintenance response (triggered solely by static `env.MAINTENANCE_MODE`) |
| `functions/_rateLimit.js` | Re-exports `../worker/rateLimit.js` (**broken: target file missing from repo**) |

### 1.4 Database Schemas, Migrations & Infra Config
| File | Role |
|---|---|
| `wrangler.toml` | Worker bindings: `AEON_DB` (Hyperdrive), `TADABBUR_DB` (D1), `LAWAIH_R2`, `BOOKS_R2`, `MAIN_R2`, `SEARCH_KV`, `MASAIL_VEC`, `HADITH_VEC`, `HALQAH_ROOMS`, `USER_CONNECT_DO`, 4 cron schedules |
| `supabase/schema.sql` | Baseline catalog tables, `moderation_rules`, `remote_app_config`, `content_reports` |
| `supabase/migrations/20261212_phase1_security_hardening.sql` | `content_reports` RLS hardening, unique `(track_id, reporter_user_id)` index, report rate-limit & auto-hide triggers |
| `supabase/migrations/20261212_phase5_keyset_lexorank.sql` | Keyset indexes on `tracks`, `books`, `playlist_tracks` |
| `supabase/migrations/20261215_phase7_community_moderation.sql` | `creator_blocked_users` table, RLS, pinned comment unique index |
| `supabase/migrations/20261215_realtime_analytics_and_social.sql` | Analytics/social tables & `pg_cron` rollup schedule (`line 2463`) |
| `supabase/migrations/20261216_creator_analytics_engine_v2.sql` | `track_thumbnail_experiments`, creator analytics v2 rollups |
| `supabase/migrations/20261222000003_global_notifications_ysql.sql` | `user_notifications`, `user_push_devices` for YugabyteDB YSQL |
| `supabase/migrations/20261223_darood_counter.sql` | Sharded Darood counters + daily rollup schema |
| `migrations/20261222_ticks_and_reader_view.sql` | `ALTER TABLE user_profiles`, `ALTER TABLE creator_profiles` (verification ticks) |
| `migrations/0001_tadabbur_d1.sql` .. `0003_seo_hadith_families_and_hubs.sql` | D1/Aeon Tadabbur corpus & SEO tables |

### 1.5 Background Jobs, Crons & External Side Effects
| File | Schedule / Trigger | Side Effects |
|---|---|---|
| `worker/index.js` (lines 283–305) | `0 * * * *`, `0 */6 * * *`, `0 3 * * *`, `0 19 * * *` | Dispatches experiment killswitch, trends, telemetry maintenance, charts, embedding backfill, IndexNow flush, ML tuner, Darood rollup |
| `worker/routes/indexnowWorker.js` | Every 6h cron | Flushes D1 `indexnow_queue` to IndexNow API |
| `worker/src/recommender/trendCron.ts` | Every 6h cron | Computes trending terms & upserts track boosts |
| `worker/daroodRoutes.js` | `0 19 * * *` cron | Aggregates sharded Darood counters into daily totals |
| `.github/workflows/aeon-r2-backup.yml` | Daily `0 3 * * *` UTC | `pg_dump -Fc` of YugabyteDB Aeon -> private R2 bucket + SHA-256 read-back + 14-day prune |
| `.github/workflows/auto-moderate-upload.yml` | `repository_dispatch` (`moderate-upload`) | Runs Python YAMNet/NudeNet (`ml/moderate_upload.py`), writes back to `SUPABASE_URL` |

### 1.6 Client Enforcement Hooks (Web, Android, Tauri)
| File | Platform | Enforcement Surface |
|---|---|---|
| `src/components/AppShell.tsx` (lines 534–625) | Web / All | Hydrates `vaultStore`, `notificationEngine`, fetches `user_notifications` moderation alerts via Supabase |
| `src/services/catalogService.ts` (lines 824–832) | Web / All | Reads `moderation_rules` and `remote_app_config` (`announcement_banner`, `seasonal_theme`, `store_update_url`) — ignores `maintenance_mode`, `signups_enabled`, `feature_flags` |
| `src/hooks/useSilentAutoUpdate.ts` & `src/platform/otaUpdater.ts` | Web / Android / Tauri | Client OTA/update polling against `/api/check-update`, `/api/ota/manifest`, `/releases/latest.json` |
| `android/app/src/main/java/com/zainaxes/tafarrus/LawaihNativePlugins.java` (lines 104–221) | Android | `LawaihUpdaterPlugin.checkAndInstallApk`: downloads APK from `/releases/latest.json` (no min-version gate, no APK signature/SHA-256 verification) |
| `src-tauri/tauri.conf.json` | Tauri Desktop | Static updater endpoint & app metadata |
| `functions/api/check-update.js`, `functions/api/ota/manifest.js`, `functions/releases/latest.json.js` | Edge | Serves release metadata from GitHub Releases / R2 manifest (zero DB override or force-update killswitch) |

---

## 2. Current Ops Capability Matrix

| # | Platform Domain | Status | Evidence & Gap Summary |
|---|---|---|---|
| 1 | **Identity, Users & RBAC** (Search, view, ban/suspend, force logout, role management, impersonation, GDPR/Store deletion) | **PARTIAL** | `SuperAdminScreen` + `socialCorner.js:788–948` can search/patch `account_status`/`is_banned`/`role` in Aeon, and `CreatorAdminScreen` + `admin-ops` can ban/verify in Supabase Postgres (split-brain). **Missing:** unified RBAC/capabilities, session revocation (`auth.admin.signOut`), ban enforcement in `requireAuth`, working account deletion under Aeon (`libraryRoutes.js:176` returns 503). |
| 2 | **Creator Studio & Verification** (Badges, green ticks, quotas, creator strikes, studio uploads) | **PARTIAL** | Ticks/verification/quotas exist across both `SuperAdminScreen` (Aeon) and `CreatorAdminScreen` (Supabase). **Missing:** single source of truth, creator strike ledger, upload-session revocation (`studioUploads.js` skips ban check on `/part` and `/commit`). |
| 3 | **Content Lifecycle & Catalog** (Tracks, Books, Lamhat Clips, Social Posts, Categories, Soft-delete/Restore) | **PARTIAL** | `socialCorner.js:1046–1181` lists/edits/hard-deletes items in Aeon; `CreatorAdminScreen` edits/deletes in Supabase. **Missing:** soft-delete & recovery bin, R2/IA/Vectorize/KV orphan cleanup on Worker deletes, cursor pagination on content lists. |
| 4 | **Trust, Safety & Moderation Queues** (User reports, auto-quarantine, appeals, claim/lock queues, SLA) | **PARTIAL** | 3 incompatible moderation paths (`moderation.js`, `creatorUpload.js`, `telegramAdmin.js`) + GitHub Actions scanner (`auto-moderate-upload.yml`). **Missing:** unified moderation queue UI, `FOR UPDATE SKIP LOCKED` work claiming, appeal workflow backend, unified report schema. |
| 5 | **Tadabbur Corpus & Scholarly Review** (Quran/Hadith/Fiqh revisions, mufti sign-off, SEO hubs) | **PARTIAL** | `AdminVerifyConsole.tsx` + `functions/api/tadabbur/admin/review.js` have optimistic locking (`expected_version_token`) and `tadabbur_role_grants`. **Gap:** Worker `/api/tadabbur/admin/*` uses static bearer token with no actor tracking; disconnected from main Ops RBAC and audit trail. |
| 6 | **Live & Real-Time Surfaces** (Halqah rooms, `UserConnectDO`, live radio streams, active sockets) | **MISSING** | Zero Ops visibility or kill/kick controls for `HALQAH_ROOMS` or `USER_CONNECT_DO`. `/api/connect/ws` & `/api/connect/state` (`worker/index.js:821–850`) have no auth at all. Live streams have no Ops moderation/takedown view. |
| 7 | **Notifications & Messaging** (Broadcasts, targeted alerts, push delivery, email, bounce/failure tracking) | **DB-ONLY (No Ops UI)** | `notificationRoutes.js:356` exposes `POST /api/notifications/internal/publish` (static API key, no Ops UI) and stores `user_push_devices`. **Missing:** actual FCM/APNs/WebPush/email delivery worker (`pushed_at` is stamped without sending!), broadcast campaign UI, delivery metrics. |
| 8 | **Runtime Config, Feature Flags & Kill Switches** (Maintenance mode, signup freeze, force update, per-platform flags) | **PARTIAL** | `SuperAdminScreen` writes `remote_app_config` in Aeon (`socialCorner.js:1195`), **but enforcement is completely disconnected**: edge maintenance reads static `env.MAINTENANCE_MODE`, `/api/remote-config` reads R2 JSON, `/api/v1/config` is hardcoded, `signups_enabled` is never checked, and Android/Tauri have no `min_supported_version` force-update gate. |
| 9 | **Billing, Subscriptions & Creator Payouts** (Webhooks, ledger, refunds, payout runs, reconciliation) | **DB-ONLY (No Ops UI)** | `billingRoutes.js:526` has `POST /api/v1/admin/payouts/run` and Stripe/Paddle webhooks, but **zero Ops UI**, no idempotency key on payout runs, no refund/dispute tooling, no ledger reconciliation view. |
| 10 | **Search, Recommendations & ML Ops** (Experiments, model weights, trends, embeddings, IndexNow) | **PARTIAL** | `AdminMLOpsDashboard.tsx` + `experiments.js` + `mlTunerCron.js` provide experiment/weight controls. **Missing:** Vectorize index inspection/purge (`MASAIL_VEC`, `HADITH_VEC`), `SEARCH_KV` cache invalidation UI, IndexNow DLQ/status visibility. |
| 11 | **Observability, Audit Trail & Platform Health** (Immutable audit logs, user event ledger, cron health, backup status, alerts) | **MISSING** | Only 6 Supabase Edge Function routes write to `admin_audit_logs` (no diffs, no reason, capped at 60 rows). Zero audit logs for Worker admin routes, zero user-action ledger, zero cron/job failure dashboard, zero backup verification visibility (`aeon-r2-backup.yml` runs silently in GitHub Actions). |

---

## 3. 1M-User Scale Killers

Every defect below will cause timeouts, Worker CPU exhaustion, database lock contention, or silent data truncation well before 100k–1M users:

1. **9 Live `COUNT(*)` + 2 Live `SUM(*)` Full-Table Scans on Dashboard Load**
   - **Location:** `worker/routes/socialCorner.js:413–426` (`GET /api/admin/overview`)
   - **Defect:** Runs synchronous `COUNT(*)` across `user_profiles`, `creator_profiles`, `reciters`, `authors`, `social_posts`, `social_categories`, `tracks`, `books`, `lamhat_clips` and live `SUM()` aggregations on every Ops page load. At 1M+ rows on distributed YugabyteDB Aeon, this triggers distributed tablet scans and multi-second/timeout failures.
2. **Unindexed `FULL OUTER JOIN` + 3-Way `UNION ALL` + `OFFSET` Pagination + Leading-Wildcard `ILIKE`**
   - **Location:** `worker/routes/socialCorner.js:788–882` (`GET /api/admin/users`)
   - **Defect:** Constructs CTE `all_profiles` combining `user_profiles FULL OUTER JOIN creator_profiles UNION ALL reciters UNION ALL authors`, filters with `ILIKE '%q%'`, globally sorts (`ORDER BY is_green_tick DESC, is_verified DESC, created_at DESC NULLS LAST`), and paginates with `LIMIT $n OFFSET $m` (`line 877`). At 1M users, deep pages scan and sort the entire identity universe on every request.
3. **4x Concurrent Leading-Wildcard `ILIKE '%q%'` Full Scans & Unpaginated Content Lists**
   - **Location:** `worker/routes/socialCorner.js:453–509` (`GET /api/admin/search`) and `worker/routes/socialCorner.js:1046–1120` (`GET /api/admin/content`)
   - **Defect:** Runs unindexed `%q%` scans across 4 tables simultaneously; `/api/admin/content` has **no cursor or offset pagination at all**—just hardcoded `LIMIT 40..80`, making older catalog items unreachable from Ops.
4. **Global `OFFSET` + Unconditional Exact `COUNT(*)` in PostgREST Shim**
   - **Location:** `worker/aeonRest.js:136, 144–146`
   - **Defect:** Translates every paginated REST query to SQL `OFFSET` and executes a separate full `SELECT count(*)::bigint` whenever `Prefer: count=exact` is sent.
5. **Unbounded Browser Admin Fetches (Hard-Capped & Non-Paginated)**
   - **Location:** `src/services/creatorService.ts:830–895` (`adminFetchAllCreators` `limit(500)`, `adminFetchCommunityUploads` `limit(300)` x2, `adminFetchPendingLyrics` `limit(100)`) and `supabase/functions/admin-ops/index.ts:544–549` (`audit-logs` `limit(60)`).
   - **Defect:** Pulls `SELECT *` blobs directly into browser RAM with zero cursor pagination; past 500 creators or 300 uploads, all older records vanish from Creator Admin.
6. **In-Memory Unbounded Report Aggregation & Live Notification `COUNT(*)`**
   - **Location:** `worker/routes/moderation.js:230` (fetches ALL `content_reports` rows for a track into Worker memory just to compute `new Set(rows).size`), `worker/routes/moderation.js:55` (fetches user's 24h uploads with `count=exact`), and `worker/notificationRoutes.js:437, 708` (runs live `SELECT count(*)` on `user_notifications` on every inbox load and delta poll).
7. **Synchronous Per-Item Loops Inside HTTP Requests & Crons (Zero Queues)**
   - **Location:**
     - `worker/routes/indexnowWorker.js:92–112`: Up to **10,000 sequential D1 `UPDATE` statements** inside one cron loop.
     - `worker/src/recommender/trendCron.ts:95–140`: Nested per-term + per-track sequential upserts (up to 150 HTTP/DB round-trips) + leading-wildcard `ilike.*term*` scan on `tracks` (`line 98`).
     - `worker/routes/socialCorner.js:556–569`: Sequential per-row `UPDATE` loop for category reorder.
     - `worker/experiments.js:119–171`: Sequential per-experiment evaluation fetches inside hourly cron.
     - `supabase/functions/delete-account/index.ts:144–155`: Unbounded synchronous `Promise.all` of Internet Archive `DELETE` calls inside one Edge Function invocation, plus `storage.list(..., { limit: 100 })` which silently leaks files beyond 100 objects.
8. **GitHub Actions Used as Upload Moderation Queue**
   - **Location:** `.github/workflows/auto-moderate-upload.yml` (`repository_dispatch: moderate-upload`)
   - **Defect:** GitHub Actions enforces strict concurrency limits (~20 concurrent jobs), suffers 30–60s cold starts, has no dead-letter queue or backpressure, and will drop/stall uploads under moderate creator volume.
9. **Zero Concurrency Controls (`SKIP LOCKED` / Idempotency Keys)**
   - **Location:** All moderation & admin mutation routes (`socialCorner.js`, `creatorUpload.js`, `moderation.js`, `billingRoutes.js:526` `/api/v1/admin/payouts/run`).
   - **Defect:** Two moderators can simultaneously mutate the same report/track; duplicate retries on `/api/v1/admin/payouts/run` risk double-executing creator payouts. Only `functions/api/tadabbur/admin/review.js:187` implements optimistic concurrency (`expected_version_token`).
10. **Missing Rate-Limiter Module (`worker/rateLimit.js`)**
    - **Location:** Imported by `worker/index.js:91`, `worker/routes/socialCorner.js:17`, `worker/daroodRoutes.js:11`, `worker/routes/voiceSearch.js:26`, `worker/src/identify/route.ts:23`, and `functions/_rateLimit.js:1`.
    - **Defect:** `worker/rateLimit.js` **does not exist in the repository** (only an inline in-memory map exists in `worker/lamhatAndImport.js:138`, which resets per isolate and provides zero distributed rate limiting across Cloudflare PoPs).

---

## 4. Security, RBAC & Audit Gaps

### 4.1 Seven Fragmented, Contradictory Admin Auth Mechanisms (No Unified PEP)
There is no single Policy Enforcement Point (PEP) or capability model. Instead, 7 incompatible checks are scattered across the codebase:
1. **Env Email CSV Whitelist:** `worker/routes/socialCorner.js:98–142` (`SUPER_ADMIN_EMAILS`) — bypasses DB roles entirely and never checks if the admin account itself is suspended or rotated.
2. **Aeon `user_profiles.role` Strict Match:** `worker/authMiddleware.js:123–252` (`requireAuth`) called with `roles: ['admin']` in `experiments.js:216`, `mlTunerCron.js:315`, `billingRoutes.js:527`, `creatorUpload.js:801` — **inadvertently locks out `'super_admin'` users** because it checks exact inclusion in `['admin']`.
3. **Supabase `creator_profiles.role`:** `supabase/functions/admin-ops/index.ts:113–125` checks `role IN ('admin', 'super_admin')` in Supabase Postgres (ignoring Aeon).
4. **Static Shared Bearer/Header Keys:** `src/worker/tadabbur/adminRoutes.ts:14` (`TADABBUR_ADMIN_TOKEN`) and `worker/notificationRoutes.js:360` (`ADMIN_API_KEY`) — non-constant-time `!==`, zero individual actor identity, cannot be audited per human admin.
5. **Over-Broad Embedding Auth:** `worker/recEngine.js:1016–1042` accepts `REC_ADMIN_SECRET` OR `SUPABASE_SERVICE_ROLE_KEY` OR **any `is_verified` creator** to trigger privileged embedding operations.
6. **Fail-Open Telegram Admin Webhook:** `worker/routes/telegramAdmin.js:56–64` only validates `X-Telegram-Bot-Api-Secret-Token` **if `env.TELEGRAM_WEBHOOK_SECRET` is configured** (`if (expectedSecret)`). If unset, any attacker can spoof `cb.message.chat.id` in a POST body to delete tracks or suspend creators.
7. **Isolated Scholarly Role Table:** `functions/api/tadabbur/admin/review.js:79–97` checks `tadabbur_role_grants` (`reviewer`/`mufti`/`publisher`), unused by Worker `/api/tadabbur/admin/*`.

### 4.2 Broken & Bypassable Ban / Suspension Enforcement
- **`requireAuth` Never Checks Ban Status:** `worker/authMiddleware.js:123–252` verifies the Supabase JWT and reads `user_profiles.role`, but **never checks `is_banned`, `account_status`, or a session-revocation timestamp**. Suspended users keep full write access to `/api/v1/*`, `/api/notifications/*`, `/api/reports`, and studio endpoints until JWT expiry (and can refresh indefinitely).
- **Banning Doesn't Revoke Sessions or Sockets:** `worker/routes/socialCorner.js:886–948` (`PATCH /api/admin/users/:id`) updates `account_status` / `is_banned` in Aeon only. It never calls Supabase Auth `admin.signOut` / `updateUserById({ ban_duration })`, never evicts active `UserConnectDO` / `HalqahRoomDO` WebSockets, and never syncs to Supabase Postgres.
- **Upload Ban-Check Bypass:** `worker/routes/studioUploads.js:276, 317, 343` checks `is_banned` on `/api/uploads/init` only — **not on `PUT /api/uploads/part` or `POST /api/uploads/commit`**, and never checks `account_status` or `can_upload`. `worker/creatorUpload.js:284` (`/api/v1/creator/upload`) performs **zero ban or upload-permission checks**.
- **Client-Only UI Ban Gate:** `src/screens/creators/CreatorPortalApp.tsx:187, 413` only checks `profile.is_banned` in the Creator Portal UI (reading Supabase Postgres, not Aeon). The main listener app (`src/components/AppShell.tsx:618`) only shows a dismissible notification toast from Supabase `user_notifications` — it does not force sign-out or block playback/posting.

### 4.3 Critical Unauthenticated Endpoint & Privilege Issues
- **Unauthenticated Durable Object & Playback State IDOR:** `worker/index.js:821–850` (`/api/connect/ws` and `/api/connect/state`) reads arbitrary `userId` from query params/headers with **zero authentication**, exposing live Durable Object WebSockets and `user_playback_state` for any user ID.
- **Unverified Android APK Download:** `android/app/src/main/java/com/zainaxes/tafarrus/LawaihNativePlugins.java:183–209` downloads and launches the package installer for whatever `apk_url` is returned by `/releases/latest.json` without verifying a SHA-256 digest or pinning hostnames beyond HTTPS.
- **Browser-Direct Admin Mutations:** `src/services/creatorService.ts:839–929` executes `UPDATE`/`DELETE` directly from the browser on `creator_profiles`, `tracks`, `books`, and `track_lyrics` against Supabase Postgres, relying solely on Supabase RLS (which is completely bypassed/divergent from Aeon).

### 4.4 Disconnected Runtime Kill Switches
- `PATCH /api/admin/system` (`worker/routes/socialCorner.js:1195–1224`) writes `maintenance_mode`, `signups_enabled`, `announcement_banner`, and `feature_flags` to Aeon `remote_app_config`.
- **None of those kill switches are actually enforced:**
  - `shared/maintenancePage.js:14–26` only reads static `env.MAINTENANCE_MODE` (requires Worker redeploy).
  - `worker/index.js:1179–1186` (`/api/remote-config`) and `functions/api/broadcast.js:20` read `LAWAIH_R2` `remote-config.json` instead of `remote_app_config`.
  - `worker/index.js:751` and `worker/index.js:1070` (duplicate route definitions for `/api/v1/config`) return hardcoded `{ ok: true, courses_enabled: false }`.
  - `src/services/catalogService.ts:829–832` reads only cosmetic fields (`announcement_banner`, `seasonal_theme`, `store_update_url`) from `remote_app_config` and completely ignores `maintenance_mode`, `signups_enabled`, and `feature_flags`.
  - `signups_enabled` is **never referenced anywhere** in signup or OAuth flows.

### 4.5 Severe Audit Trail & Governance Gaps
- **Zero Audit Logging on All Worker Admin Routes:** `worker/routes/socialCorner.js`, `worker/creatorUpload.js`, `worker/routes/telegramAdmin.js`, `worker/experiments.js`, `worker/mlTunerCron.js`, `worker/billingRoutes.js`, `src/worker/tadabbur/adminRoutes.ts`, `worker/notificationRoutes.js`, and `supabase/functions/delete-media/index.ts` write **zero audit records**.
- **Incomplete Audit Schema in Edge Function:** `supabase/functions/admin-ops/index.ts` writes to `admin_audit_logs` (Supabase Postgres only), with **no `before_state`/`after_state` diff**, **no mandatory `reason`**, **no IP/UA/auth-method context**, and **no append-only immutability enforcement** (and the table DDL itself is missing from migrations).
- **Zero Step-Up Re-Authentication & Zero Required Reasons:** Destructive endpoints (`DELETE /api/admin/content/:type/:id`, `PATCH /api/admin/system`, `POST /api/admin/impersonate/:id`, role escalation via `PATCH /api/admin/users/:id`, `POST /api/v1/admin/payouts/run`) require neither recent re-authentication nor a mandatory non-empty reason string.

---

## 5. Platform Blind Spots

1. **No User Action / Security Event Ledger:** Signups, logins, failed auth spikes, password resets, email changes, profile edits, report filings, upload starts/aborts, playback abuse, and ban evasions are not written to any queryable per-user timeline or anomaly ledger.
2. **Irreversible Hard Deletes With Orphaned Assets:** `worker/routes/socialCorner.js:1161–1181` runs raw `DELETE FROM tracks / books / lamhat_clips / social_posts`. There is no `deleted_at` tombstone, no undo/restore window, and **zero cleanup** of corresponding objects in `LAWAIH_R2`, `MAIN_R2`, `BOOKS_R2`, Internet Archive, `SEARCH_KV`, `MASAIL_VEC`, or `HADITH_VEC`.
3. **Broken App Store / Play Store Account Deletion Compliance:** `worker/libraryRoutes.js:176–178` hard-fails `DELETE /api/v1/account` with HTTP `503` whenever `DATABASE_PRIMARY === 'aeon'` (which is currently active in `wrangler.toml:58`). Meanwhile, `supabase/functions/delete-account/index.ts` only deletes from Supabase Postgres/Storage/IA and leaves all Aeon records intact.
4. **Silent Push Notification Black Hole:** `worker/notificationRoutes.js:278` stamps `pushed_at` on notifications and stores tokens in `user_push_devices`, yet **no outbound FCM, APNs, WebPush, or transactional email worker exists** in the codebase. Operators have zero visibility into delivery failures or bounce rates.
5. **Invisible Live Real-Time Rooms & Connections:** `HALQAH_ROOMS` and `USER_CONNECT_DO` Durable Objects have no admin telemetry, no active-room roster, and no emergency room shutdown or user kick mechanism.
6. **Three Conflicting Moderation State Machines & Two Report Schemas:**
   - `POST /api/reports` (`worker/routes/moderation.js:171`) inserts `{ track_id, reporter_user_id, reason, details }` vs `POST /api/v1/reports` (`worker/creatorUpload.js:753`) inserts `{ target_type, target_id, reporter_user_id, reason, details, status }`.
   - Tracks are simultaneously governed by 4 overlapping fields (`moderation_status`, `status`, `is_quarantined`, `is_verified_sunni`) mutated inconsistently across `socialCorner.js`, `moderation.js`, `creatorUpload.js`, `telegramAdmin.js`, `admin-ops`, and `auto-moderate-upload.yml`.
7. **Zero Client Force-Update / Version Fleet Visibility:** Neither `/api/check-update`, `/api/ota/manifest`, `/releases/latest.json`, nor `LawaihUpdaterPlugin.java` reports client version telemetry or honors a server-controlled `min_supported_version` / blocking update flag for Android or Tauri.
8. **Silent Cron, Backup & Background Job Failures:** Worker crons (`worker/index.js:283–305`), Supabase `pg_cron` (`20261215_realtime_analytics_and_social.sql:2463`), `auto-moderate-upload.yml`, and `aeon-r2-backup.yml` emit no job-run heartbeat table or Ops alerting on failure.

---

## 6. Data & Infrastructure Coupling

### 6.1 Active Data Stores & Bindings (`wrangler.toml` + Edge Functions + CI)
| Store / Service | Binding / Access | Current Ownership | Control-Plane Risk |
|---|---|---|---|
| **YugabyteDB Aeon** | Hyperdrive `AEON_DB` (`withAeonClient` + `aeonRest.js`) | Primary runtime DB (`DATABASE_PRIMARY = "aeon"`): `SuperAdminScreen`, Worker routes, notifications, Darood, Tadabbur corpus override | Missing migration DDL for core admin/identity tables; no read-replica/rollup isolation for Ops analytics |
| **Supabase Auth** | REST `/auth/v1/*` | Source of truth for JWTs, identities, OAuth sessions | Never notified when Aeon bans/suspends a user; `DELETE /api/v1/account` blocked under Aeon |
| **Supabase Postgres** | Direct JS SDK (`creatorSupabase`) + Edge Functions (`admin-ops`, `delete-account`, `delete-media`) + `auto-moderate-upload.yml` | **Split-brain second write store** for Creator Admin, lyrics moderation, `admin_audit_logs`, `user_notifications` realtime channel, `pg_cron` analytics rollups | Diverges silently from YugabyteDB Aeon on bans, roles, ticks, track statuses, and deletions |
| **Supabase Storage** | `creator-avatars`, `creator-banners`, `creator-covers` | Creator media uploaded via Supabase SDK | Never cleaned up when Worker/Aeon deletes a user or track; `list({ limit: 100 })` truncates deletion |
| **Cloudflare R2 (3 Buckets)** | `LAWAIH_R2` (`lawaih-updates`), `BOOKS_R2` (`tadabbur-storage`), `MAIN_R2` (`taffarus`) | Studio uploads, Whisper jobs, `remote-config.json`, OTA manifests, Quran/book assets, social corner media, Aeon backups | Zero transactional cleanup on content/user deletion; `remote-config.json` conflicts with DB `remote_app_config` |
| **Cloudflare D1** | `TADABBUR_DB` (`taffarus-tadabbur-db`) | Overridden at runtime by `aeonCorpus(env)` in `worker/index.js:165`, **except** `indexnowWorker.js:39` still reads/writes D1 `indexnow_queue` directly | Split corpus/queue state between D1 and Aeon |
| **Cloudflare KV** | `SEARCH_KV` | Search result caches + Darood daily IP rate buckets | Never invalidated when Ops deletes or quarantines content |
| **Cloudflare Vectorize** | `MASAIL_VEC`, `HADITH_VEC` | Semantic search embeddings for Fiqh & Hadith | Never updated/purged when Ops withdraws or edits Tadabbur corpus items |
| **Cloudflare Durable Objects** | `HALQAH_ROOMS`, `USER_CONNECT_DO` | Live rooms & cross-device playback presence | No auth on `USER_CONNECT_DO`; no Ops eviction on user ban |
| **Internet Archive (IAS3)** | `s3.us.archive.org` | Legacy/community audio & book storage | Only purged by Supabase Edge Functions (`delete-media`/`delete-account`), **orphaned** on Worker `DELETE /api/admin/content/*` |
| **Cloudflare Queues** | **None provisioned** | — | All async fanout runs synchronously in HTTP handlers, crons, or GitHub Actions |
| **Third-Party Providers** | Stripe, Paddle, Telegram Bot API, IndexNow, GitHub Releases/Actions | Billing webhooks, Telegram admin bot, SEO pings, OTA releases, AI moderation scanner | Telegram webhook fail-open; GitHub Actions moderation writes to Supabase instead of Aeon |

### 6.2 Cross-Store Split-Brain & Schema Drift Leaks
1. **Dual-Write / Split-Brain Between Aeon and Supabase Postgres:**
   - Banning a user in `SuperAdminScreen` updates **Aeon** `user_profiles` / `creator_profiles`, leaving them unbanned in **Supabase Postgres** (where `CreatorPortalApp`, `CreatorAdminScreen`, `admin-ops`, and `AppShell` moderation alerts still read!).
   - Conversely, banning or verifying a creator in `CreatorAdminScreen` updates **Supabase Postgres** via `creatorService.ts` / `admin-ops`, leaving **Aeon** (`SuperAdminScreen` + Worker APIs) stale.
   - `auto-moderate-upload.yml` writes moderation decisions to `SUPABASE_URL`, desyncing from Aeon track visibility.
2. **Severe Version-Controlled Schema Drift:**
   - Tables actively queried and mutated in production (`admin_audit_logs`, `user_profiles`, `creator_profiles`, `experiments`, `experiment_assignments`, `rec_model_configs`, `system_alerts`, `tadabbur_role_grants`, `social_posts`, `social_categories`, `creator_payouts`, `subscriptions`, `track_lyrics`) have **no `CREATE TABLE` definition** in `supabase/schema.sql`, `supabase/migrations/`, or `migrations/` (only downstream `ALTER TABLE` patches such as `migrations/20261222_ticks_and_reader_view.sql`). Rebuilding or migrating environments from repo DDL alone is currently impossible without live introspection.
3. **Config Source-of-Truth Split (4 Places):**
   - Runtime configuration is split across (a) static Worker env `MAINTENANCE_MODE`, (b) R2 `LAWAIH_R2/remote-config.json`, (c) Aeon `remote_app_config`, and (d) hardcoded `/api/v1/config` responses—guaranteeing that Ops toggles do not behave as operators expect.
