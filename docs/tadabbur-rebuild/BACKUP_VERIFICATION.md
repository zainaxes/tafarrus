# Tadabbur backup verification

**Local read-back passed**

Archive C:\Users\Lasani\projects\Taffarus\backups\tadabbur-archive-20261218-211034

All 8,670 files in SHA256SUMS.txt were reopened and matched. The manifest excludes itself.
SHA-256 of SHA256SUMS.txt is 364401a7416cb1b017aabbd94bcf7e5d9e3ac984c610598a8f1d1e56f6d0268a.

The credential scan found zero matches for configured secret values and supported credential patterns. Private and attribution rows are isolated under private/.

- Local files verified against their captured hashes — 484. Credential literals were removed from archived code copies.
- R2 — 3,852 raw objects, 2,057,451,382 bytes. Rechecked ETags, metadata pointers, gzip integrity, JSON parsing and PDF boundaries.
- Supabase — 36 tables, 17,553 records including 10,793 books, 524 authors, 6,236 verses. Checked unique identities, author links and attribution ordering.
- Master registry — 2,589 source references plus individual book and object mappings. External links are references. Rights and scholarly acceptance require explicit evidence.
- Vectorize ID inventory — 65,984 Hadith and 0 Masail. Embeddings are derived indexes.
- D1 — 58 tables including virtual and shadow tables. SHA-256 4f2c1cf0835f32be0fbd8eef44f7c364630c8eb13d2250adf65cefbdb9ef53f1.

Wrangler rejected FTS5. A read-only, paginated SQL dump preserves application schema, rowids, triggers and FTS5 shadow data. The provider-owned _cf_KV is internal. SQLite restored the dump in memory. Counts, sequences, structural checks, foreign keys and FTS5 integrity checks passed. The legacy quran_fts column ayah_key mismatches id, so its count uses docsize with zero external rows.

Check live drift and protected dependencies immediately before any production mutation.
