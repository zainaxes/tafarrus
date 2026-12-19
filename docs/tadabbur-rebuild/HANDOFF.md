# Tadabbur rebuild

0 — Backup and verification

**Next** Continue Hadith and exact word playback tests. R2 backup.mjs objects still running. When all 3,852 verified copies exist, run python scripts/tadabbur-v2/registry.py backups/tadabbur-archive-20261218-211034 full then python scripts/tadabbur-v2/seal.py backups/tadabbur-archive-20261218-211034. Review all gate results before reset.

Archive `C:/Users/Lasani/projects/Taffarus/backups/tadabbur-archive-20261218-211034`

Local read-back passed for 484 files. SHA-256 of local.json is b7a9c1f27c5c97170b316eaa00990cb66a62daf683b5588371d29f788292e4b4. Code-only credential literals redacted in 13 files. D1 SQL read-back passed. SHA-256 4f2c1cf0835f32be0fbd8eef44f7c364630c8eb13d2250adf65cefbdb9ef53f1 (286,557,932 bytes). Supabase 36 tables and 17,553 rows passed identity and author checks. Books 10,793, authors 524, verses 6,236, 33 empty tadabbur_*.

- Production changes gated on raw object read-back. Shared MAIN_R2 books retained by key and ETag. Reader follow-up needs real browser playback, Hadith, Nastaleeq, and verified multi-Ayah data. Sharh requires the v2 context endpoint.

## Resume safely

Use branch `rebuild/tadabbur-clean-slate`. Read state.json for the command ledger and exact file paths. Preserve pre-existing uncommitted changes. Use Node 24 with --env-file=.env --env-file=.env.local for read-only scripts. Never copy credentials into logs or files. Keep private backups out of Git. Never modify MAIN_R2, audio, accounts, social data or raw source objects. Gate all destructive actions on BACKUP_VERIFICATION.md and an independent clean read-back. Check live drift immediately before a reset. Keep the existing UI, full RTL reader and naturally colored media.

## Checkpoints

- Discovery and media fix. Matched bindings, 33 live Supabase tadabbur_* tables, 10,793 books, 524 authors and 6,236 quran_verses. Both vectors 1024 cosine. KV listing succeeded at limit 1000. Three worktree-only global filters removed from pre-existing edits, CSS checks passed.
- Local snapshot verified. Captured R2 list of 3,852 objects (2,057,451,382 bytes), D1 schema and counts including 84,134 translations, 47,805 names, and 36 Supabase table counts. Confirmed live tracks → books ON DELETE SET NULL.
- D1 logical SQL dump restored from 394 pages. Verified all 58 tables and FTS structures. Extracted 1,582 local source references. Commit 1e44e89 contains backup tooling.
- Vector inventories captured (65,984 Hadith IDs, zero Masail). Independent playback work during backup added mutual exclusion across main, Quran, scoped word and legacy audio. Focus test and npm run typecheck passed.
- Supabase export and relational read-back passed. 220 book references point to shared MAIN_R2 /books/. Official Tanzil partition metadata saved and transformed for the Quran reader.
- Shared MAIN_R2 books/ inventory matched 220 out of 220 referenced keys. Implemented first reader pass. Typecheck, web build, 93,540 Quran row mappings, focus test, and 9 Chrome layout combinations passed for Surah 1.

The Quran and Hadith reader addendum is in C:/Users/Lasani/.codex/attachments/b809e43d-11e6-4bf0-b0fa-a32bf1f01987/Pasted text.txt. The detailed brief is in C:/Users/Lasani/.codex/attachments/35750296-34ed-45ce-8da2-117d5e14aafe/Pasted text.txt. All checkpoints update both this file and state.json.
