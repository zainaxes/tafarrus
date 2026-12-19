# Tadabbur backup verification

**Gate closed — incomplete transfers**

Archive `C:/Users/Lasani/projects/Taffarus/backups/tadabbur-archive-20261218-211034`

Local read-back passed for 484 files. SHA-256 of local.json is b7a9c1f27c5c97170b316eaa00990cb66a62daf683b5588371d29f788292e4b4. Code-only credential literals redacted in 13 files. D1 SQL read-back passed. SHA-256 4f2c1cf0835f32be0fbd8eef44f7c364630c8eb13d2250adf65cefbdb9ef53f1 (286,557,932 bytes).

The Wrangler export failed on FTS5. A paginated, read-only SQL export captured the schema, rows, rowids and binary search index tables. SQLite restored it in memory. All 58 application, migration, virtual and shadow table counts matched, with the empty quran_fts checked via docsize because the original content table has id in place of ayah_key. The provider-owned _cf_KV is internal. SQLite structural, foreign key and FTS integrity checks passed.

Inventory includes 3,852 R2 objects totaling 2,057,451,382 bytes, 36 Supabase tables and 1,582 local reference entries. Raw transfers, live reference mapping, complete archive checksum verification and leak scan are pending.
