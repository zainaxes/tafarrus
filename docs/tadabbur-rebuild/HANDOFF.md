# Tadabbur rebuild

0 — Backup and verification

**Next** Monitor private R2 objects and Supabase pages. Complete registry.py full and seal.py after both finish. During downloads, apply the reader addendum to the existing Quran and Hadith readers and test exact edition alignment.

Archive `C:/Users/Lasani/projects/Taffarus/backups/tadabbur-archive-20261218-211034`

Local read-back passed for 484 files. SHA-256 of local.json is b7a9c1f27c5c97170b316eaa00990cb66a62daf683b5588371d29f788292e4b4. Code-only credential literals redacted in 13 files. D1 SQL read-back passed. SHA-256 4f2c1cf0835f32be0fbd8eef44f7c364630c8eb13d2250adf65cefbdb9ef53f1 (286,557,932 bytes).

- Phase 0 gate closed. No remote mutations. Reader addendum requires full-width localized bands and exact verified context, preserving existing features. Check physical device behavior separately.

## Resume safely

Use branch `rebuild/tadabbur-clean-slate`. Read state.json for the command ledger and exact file paths. Preserve pre-existing uncommitted changes. Use Node 24 with --env-file=.env --env-file=.env.local for read-only scripts. Never copy credentials into logs or files. Keep private backups out of Git. Never modify MAIN_R2, audio, accounts, social data or raw source objects. Gate all destructive actions on BACKUP_VERIFICATION.md and an independent clean read-back. Check live drift immediately before a reset. Keep the existing UI, full RTL reader and naturally colored media.

## Checkpoints

- Discovery and media fix. Matched bindings, 33 live Supabase tadabbur_* tables, 10,793 books, 524 authors and 6,236 quran_verses. Both vectors 1024 cosine. KV listing succeeded at limit 1000. Three worktree-only global filters removed from pre-existing edits, CSS checks passed.
- Local snapshot verified. Captured R2 list of 3,852 objects (2,057,451,382 bytes), D1 schema and counts including 84,134 translations, 47,805 names, and 36 Supabase table counts. Confirmed live tracks → books ON DELETE SET NULL.
- D1 logical SQL dump restored from 394 pages. Verified all 58 tables and FTS structures. Extracted 1,582 local source references. Commit 1e44e89 contains backup tooling.
- Vector inventories captured (65,984 Hadith IDs, zero Masail). Independent playback work during backup added mutual exclusion across main, Quran, scoped word and legacy audio. Focus test and npm run typecheck passed.

The Quran and Hadith reader addendum is in C:/Users/Lasani/.codex/attachments/b809e43d-11e6-4bf0-b0fa-a32bf1f01987/Pasted text.txt. The detailed brief is in C:/Users/Lasani/.codex/attachments/35750296-34ed-45ce-8da2-117d5e14aafe/Pasted text.txt. All checkpoints update both this file and state.json.
