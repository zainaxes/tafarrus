# Tadabbur rebuild

0 — Backup and verification

**Next** Check active downloads. Resume missing pages using node --env-file=.env --env-file=.env.local scripts/tadabbur-v2/backup.mjs backups/tadabbur-archive-20261218-211034 with subcommands objects, exportSql, postgres. Run verify_backup.py with archive and restore, postgres. No reset.

Archive `C:/Users/Lasani/projects/Taffarus/backups/tadabbur-archive-20261218-211034`

Local read-back passed for 484 files. SHA-256 of local.json is b7a9c1f27c5c97170b316eaa00990cb66a62daf683b5588371d29f788292e4b4. Code-only credential literals redacted in 13 files.

- Gate closed. D1 FTS5 rejects Wrangler dump. quran_fts has a mismatched external column, count via docsize and quran_ayahs_index, both zero.
- Supabase REST timeout, switching to management API read-only SELECT. Keep shared authors/books and quran_verses in place when retiring access from Tadabbur.

## Resume safely

Use branch `rebuild/tadabbur-clean-slate`. Read state.json for the command ledger and exact file paths. Preserve pre-existing uncommitted changes. Use Node 24 with --env-file=.env --env-file=.env.local for read-only scripts. Never copy credentials into logs or files. Keep private backups out of Git. Never modify MAIN_R2, audio, accounts, social data or raw source objects. Gate all destructive actions on BACKUP_VERIFICATION.md and an independent clean read-back. Check live drift immediately before a reset. Keep the existing UI, full RTL reader and naturally colored media.

## Checkpoints

- Discovery and media fix. Matched bindings, 33 live Supabase tadabbur_* tables, 10,793 books, 524 authors and 6,236 quran_verses. Both vectors 1024 cosine. KV listing succeeded at limit 1000. Three worktree-only global filters removed from pre-existing edits, CSS checks passed.
- Local snapshot verified. Captured R2 list of 3,852 objects (2,057,451,382 bytes), D1 schema and counts including 84,134 translations, 47,805 names, and 36 Supabase table counts. Confirmed live tracks → books ON DELETE SET NULL.

The detailed brief is in C:/Users/Lasani/.codex/attachments/35750296-34ed-45ce-8da2-117d5e14aafe/Pasted text.txt. All checkpoints update both this file and state.json.
