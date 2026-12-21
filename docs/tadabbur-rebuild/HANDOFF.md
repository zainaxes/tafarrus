# Tadabbur rebuild

## Aeon 8 — live cutover complete

**Status** LIVE on `taffarus.com` and `creator.taffarus.com` (`Version ID: f71221d2-fabb-4885-af26-841e36c3952f`, `DATABASE_PRIMARY = "aeon"`, `MAINTENANCE_MODE = "0"`). Previous pre-Aeon rollback version ID: `f6159de0-02ee-4421-b831-6b9ed049caed`. Keep Supabase Auth, old Supabase tables, and D1 intact for 7-day rollback safety. Before publishing any Tadabbur content release, still obtain rights and scholarly review evidence, verify the production Quran source, and reconcile English 1:1.

Keep Supabase Auth and the old Supabase and D1 databases intact for rollback. The pre-migration reset plan is obsolete. Do not run legacy cleanup. Preserve the Worker maintenance setting until cutover checks pass.

Archive `C:/Users/Lasani/projects/Taffarus/backups/tadabbur-archive-20261218-211034`

Phase 0 **Local read-back passed** (`docs/tadabbur-rebuild/BACKUP_VERIFICATION.md`):
- All **8,670** files in `SHA256SUMS.txt` reopened and verified (`SHA-256: 364401a7416cb1b017aabbd94bcf7e5d9e3ac984c610598a8f1d1e56f6d0268a`).
- Credential scan found **0** matches for configured secret values or credential patterns.
- Local files: `484` verified (`local.json` SHA-256 `b7a9c1f27c5c97170b316eaa00990cb66a62daf683b5588371d29f788292e4b4`; code-only literals redacted in `13` archived files).
- R2 (`tadabbur-storage`): **3,852 / 3,852** raw objects, `2,057,451,382` bytes (`0` `.part`, ETags, SHA-256, gzip, JSON, PDF boundaries verified).
- D1 (`taffarus-tadabbur-db`): `58` tables restored in memory (`d1.sql` SHA-256 `4f2c1cf0835f32be0fbd8eef44f7c364630c8eb13d2250adf65cefbdb9ef53f1`, `286,557,932` bytes).
- Supabase: `36` tables, `17,553` rows (`10,793` books, `524` authors, `6,236` verses, `33` empty `tadabbur_*`). Live drift check: **0 drift**.
- Master registry (`SOURCE_REGISTRY.json`): `2,589` source references (`registry_sha256: e4ed53221564e3deeadffc6c0c65ae0a1d9723f32b98db230f9c98dd63a1dd63`).
- Vectorize: `65,984` Hadith IDs, `0` Masail IDs (`1024` dims cosine). Live drift check: **exact match**.

- Shared `MAIN_R2` books retained by key and ETag (`220/220`). Real audio playback passed for 1:1. The context endpoint is implemented locally. Verify additional recitations, Nastaleeq and reviewed multi-Ayah data before release.

## Resume safely

Use branch `rebuild/tadabbur-clean-slate`. Read `state.json` for the command ledger and exact file paths. Preserve pre-existing uncommitted changes. Use Node 24 with `--env-file=.env --env-file=.env.local` for read-only scripts. Never copy credentials into logs or files. Keep private backups out of Git. Never modify `MAIN_R2`, audio, accounts, social data or raw source objects. Check live drift immediately before a reset. Keep the existing UI, full RTL reader and naturally colored media.

## Checkpoints

- Discovery and media fix. Matched bindings, 33 live Supabase `tadabbur_*` tables, 10,793 books, 524 authors and 6,236 `quran_verses`. Both vectors 1024 cosine. KV listing succeeded at limit 1000. Three worktree-only global filters removed from pre-existing edits, CSS checks passed.
- Local snapshot verified. Captured R2 list of 3,852 objects (2,057,451,382 bytes), D1 schema and counts including 84,134 translations, 47,805 names, and 36 Supabase table counts. Confirmed live `tracks → books ON DELETE SET NULL`.
- D1 logical SQL dump restored from 394 pages. Verified all 58 tables and FTS structures. Extracted 1,582 local source references. Commit `1e44e89` contains backup tooling.
- Vector inventories captured (65,984 Hadith IDs, zero Masail). Independent playback work during backup added mutual exclusion across main, Quran, scoped word and legacy audio. Focus test and `npm run typecheck` passed.
- Supabase export and relational read-back passed. 220 book references point to shared `MAIN_R2 /books/`. Official Tanzil partition metadata saved and transformed for the Quran reader.
- Shared `MAIN_R2 books/` inventory matched 220 out of 220 referenced keys. Implemented first reader pass. Typecheck, web build, 93,540 Quran row mappings, focus test, and 9 Chrome layout combinations passed for Surah 1.
- **Phase 0 sealed & verified.** Fixed multi-page Hadith chapter fetch (`total_pages`, no partial caching) in `hadithDataBridge.ts`, expanded `verify.ts` (all Word 1→2 non-overlap + Hadith alignment checks passed at `390`/`768`/`1280`), passed `10/10` in-memory v2 SQL schema contract tests and `bun run typecheck` (`0` errors). Fixed missing `import hashlib` in `registry.py`, compiled `secret_re` in `verify_backup.py`, built `SOURCE_REGISTRY.json` (`3,852/3,852` objects, `2,589` refs), and sealed `SHA256SUMS.txt` (`8,670` files) + `BACKUP_VERIFICATION.md` (**Local read-back passed**). Read-only drift check confirmed `0` Supabase drift, exact Vectorize match, `7` Tadabbur-only KV keys, and D1 quota code `7500`.

The Quran and Hadith reader addendum is in `C:/Users/Lasani/.codex/attachments/b809e43d-11e6-4bf0-b0fa-a32bf1f01987/Pasted text.txt`. The detailed brief is in `C:/Users/Lasani/.codex/attachments/35750296-34ed-45ce-8da2-117d5e14aafe/Pasted text.txt`. All checkpoints update both this file and `state.json`.

### Aeon 1 — recovered missing live rows

Rehashed 8,670 sealed files with zero mismatches. Used read-only Supabase management queries after the REST 403s. A rollback rehearsal and committed import matched all 995 rows in course_waitlist (1), lamhat_clips (500), rec_model_configs (1), user_profiles (488) and user_recap_snapshots (5). RLS enabled, no public grants. Supabase Auth stays authoritative. Matched counts for 40,171 rows across 34 populated tables of 112 and all 22 D1 application table counts. Compared complete source rows with normalized numeric scales. 33 tables matched exactly. Only chart_snapshots.computed_at differed on 204 rows due to a more recent source refresh. All source data retained.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 2 — private registry and publication gate

Rolled back the schema rehearsal then committed a private tadabbur schema and 6,664 sources. Read-back counts are 3,852 SHA-256 checked objects (114 Quran core fixtures quarantined), 220 shared references, 2,589 catalog references and three database locators. All 30 Hadith edition checksums match R2. No published documents. Archived English en.ahmedraza differs from quran_verses on 1:1. Retain both sources for review.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 3 — seven corpus domains loaded and checked

Committed and re-read 336,022 private documents across 71 editions. Quran 153,172 (6,236 Arabic, 93,540 translations, 53,396 exact Tafsir references). Hadith 84,134 texts in 30 editions with 50,859 distinct IDs. Masail 40,041 indexed passages in 12 editions with verbatim SHA-256 and PDF links. Ibadah 44 duas plus 3 guides. Halal 30 rules and guides. Books 10,793 and names 47,805. Read-only comparison returned zero orphan identities, fixture links, missing PDF references, Arabic or Hadith mismatches, or published conflicts. Published count is zero. No rights or scholar approvals assumed. English 1:1 requires review.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 4 — original audio inventory and storage checks

Private media_archive.original_sources stores 29,258 sanitized source locators from backups/audio_sources_backup.json.gz (SHA-256 b36cf147ef54e0ae24af1a76a9161a94bab546c2384db019ee3a96aa6f53671f). Exact read-back passed on 28,508 historic tracks, 371 code-defined tracks, 309 reciters, 13 reciter entries, 53 categories and 4 streams. URLs containing parameters stay in the original. Only 2,063 old track records match current audio URLs. Never bulk merge, recover by attribution and rights review. All 470 active R2 media keys exist in LAWAIH_R2. The 3,852 corpus and 220 MAIN_R2 book keys match original size and ETag. All 22 live D1 content counts matched the seal. Zero missing media/book locators and broken track-book links. External file availability remains separate from source inventory.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 5 — release checks and reader integration

Applied integrity-only evidence for 224,028 stored texts. All 336,022 documents have separate verification passports. Rights and scholarly approval remain unassigned. Excluded unresolved source disagreements from the release view. Added typed v2 context, Tafsir approval and exact-reference plus full-text search routes using the existing Aeon helper. The Quran reader checks each exact verse, edition and SHA-256 before displaying commentary. Confirmed the live context query for hadith:bukhari:1, ar_bukhari has integrity evidence and no release. Search and Tafsir return zero unapproved entries. Typecheck, web build, Worker dry run (312.94 KiB compressed), route safety tests, real 1:1 audio for words 1 and 2 and recitation highlights, plus both reader layouts at 390/768/1280 passed. Tested re-ingesting Ibadah in a rollback rehearsal with no additional rows. No deployment.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 6 — remaining application schemas

Rehearsed then created and reopened all 20 missing empty non-Tadabbur tables. All 173 columns matched after mapping vector(1024) to constrained real arrays. RLS is enabled and no anonymous grants were added. Account lifecycle stays with Supabase Auth. Three Auth identities did not have a matching profile at source. All 34 populated Supabase tables (40,171 rows) matched counts in the final audit. The only absent public tables are the 33 empty legacy Tadabbur tables superseded by the private schema. The original Aeon 001 and 002 schema files are included for continuity. They were previously applied by Antigravity, and were not reapplied to the live target.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 7 — edition replay and final source audit

Added a generic localized edition importer with file, per-row SHA-256, existing identity and edition checks. Imported seven archived Urdu Al-Fatihah verses twice in one temporary transaction. The replay matched all seven and inserted zero extra documents. Bad file and entry hashes, unknown Ayahs and duplicate IDs were rejected. Confirmed no release and zero test editions after rollback. Final verify-all passed for all 336,022 documents and 336,022 passports. The final full comparison on 40,171 live source rows again found only the chart refresh timestamp mismatch. See AEON.md for the operating procedure and residual risks.

Files and exact commands with exit codes are recorded in the matching state.json history entry.

### Aeon 8 — RPC parity, allowlists, Hyperdrive staging & fresh backup

Fixed all 6 failing procedures in `scripts/aeon-migration/011_functions.sql` (`ROUND(...::numeric, 3)`) and `scripts/aeon-migration/012_studio.sql` (aligned `watch_time_seconds` / `watch_seconds` / `city` / `app_surface` / `day_of_week` / `active_listeners` / `likes_delta` / `saves_delta` / `reciters.monthly_listeners` / `creator_follows`). Audited all 54 Worker-referenced tables and all `rpc/` calls against Aeon and `worker/aeonRest.js`. Added `scripts/aeon-migration/013_remaining_rpcs.sql` (8 missing tables, `track_rec_metadata` sidecar preserving `public.tracks` parity, live `public.item_quality_metrics` view, and 6 missing RPCs: `heal_track_duration`, `compute_monthly_scholar_payouts`, `get_creator_diagnostics`, `recompute_track_cooccurrence`, `recompute_track_highlights`, `get_recommendation_candidates`). Updated `worker/aeonRest.js` (allowlists + exact `Prefer: count=exact` `Content-Range` support), `worker/socialRoutes.js` (`AEON_RPC_USER`), `worker/src/recommender/routes.ts` (`user_id`), and `worker/src/recommender/trendCron.ts` (`track_rec_metadata`). Passed `procedures-test.mjs` (30/30), `integration.mjs` (18/18), `verify_aeonrest_extras.mjs` (10/10), `aeon-reader.test.ts`, `npm run typecheck`, `npm run build`, `wrangler deploy --dry-run`, live Cloudflare Hyperdrive staging probe (`taffarus-aeon-probe`, deleted), and fresh R2 backup run `50735132600` (`114,126,046` bytes, `1404` TOC entries, SHA-256 read-back OK). `bun test src/__tests__` passed `107/109` (2 pre-existing unrelated failures: Paper Theme palette and missing `migrations/0003_virtual_clips_engine.sql`). `DELETE /api/v1/account` remains guarded (`503`) under Aeon until cross-store Supabase Auth deletion is verified. Production Worker not deployed; `DATABASE_PRIMARY` not yet set; `MAINTENANCE_MODE = "1"` intact.
