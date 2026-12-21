# Taffarus database handoff

## Current target

The production Worker is still in maintenance. The live Aeon database contains the migrated catalog and a new private `tadabbur` schema. Retain Supabase Auth and the old databases during the migration and for rollback. Keep all original R2 objects, backups, social activity, account data and audio intact. The local deployment configuration and maintenance UI have pre-existing changes. Do not commit the entire worktree.

Start in the existing checkout on branch `rebuild/tadabbur-clean-slate`. Use the local Aeon operator module identified in the latest `state.json` commands, or set `AEON_DATABASE_URL` and `AEON_CA_PATH` through a private environment. TLS validates the server and the CLI checks a fingerprint of the project connection target. No credentials belong in the checkout, command arguments or screenshots.

## Recheck without changing data

Run from the repository root with Node 24. The Supabase checks use the linked management project with read-only queries. A PostgREST 403 does not prove a table is empty.

```powershell
$env:AEON_CLIENT_MODULE='C:/Users/Lasani/.gemini/antigravity/brain/8740822c-cdc7-4f6d-b13e-af19e5d0ab6f/scratch/aeon_conn.mjs'
node --env-file=.env --env-file=.env.local scripts/aeon-migration/audit.mjs
node --env-file=.env --env-file=.env.local scripts/aeon-migration/audit.mjs --content --fields
node --env-file=.env --env-file=.env.local scripts/aeon-migration/live-sources.mjs
node --env-file=.env --env-file=.env.local scripts/aeon-migration/media-archive.mjs --verify
node --env-file=.env --env-file=.env.local scripts/tadabbur-v2/ingest.mjs verify-all
bun scripts/tadabbur-v2/aeon-reader.test.ts
```

The full digest comparison fails on any difference, including refresh timestamps. The previous comparison found only `chart_snapshots.computed_at`. Check again before switching traffic. No source jobs have been disabled. The 33 empty Supabase Tadabbur tables remain in place. The 20 other initially absent empty schemas have restricted access in Aeon. Two vector columns use 1024-element real arrays. Their vector index and auth lifecycle hooks need application integration. Supabase Auth has three identities without matching source profiles. Never create synthetic profiles or infer roles from them.

## Content and verification

The archive in `state.json` is the recovery source. The SHA-256 of the original audio archive and the ledger of migration commands are recorded there. The command sequence for the current pre-existing Aeon base tables was `sources`, `masail`, `quran`, `ibadah`, `halal`, `catalog`, `passports`, then `verify-all`. Every importing command defaults to rollback. The importer requires an explicit `--apply` to commit. Check the full schema and reference data first on any other instance. Do not rerun the baseline migration on the current target.

| Domain | Source and scope |
| --- | --- |
| Quran | 6,236 Arabic verses from the preserved verse table, 15 translation editions and nine Tafsir editions. Each Tafsir locator uses its own verse key and SHA-256. Missing keys remain empty. |
| Hadith | 84,134 exact text matches across 30 packs and 50,859 identities. Published search joins the original text with its hash. |
| Masail | 40,041 verbatim passages from 12 book editions, with PDF pointers. Presence and file hashes do not establish OCR accuracy, printed-page alignment or approval. |
| Books and names | 10,793 book titles linked by original IDs and 47,805 name records. The full catalog and file locators remain available in the existing tables. |
| Ibadah and Halal | 44 duas, three guides, 22 E codes, three ingredient rules and five guides. The full source packs remain archived. |
| Audio | 7,747 current tracks. The private original-source inventory preserves the older sources separately. Never merge the 28,508 historical rows solely by title or ID. |

The 114 core Quran packs marked `fixture_test` are excluded from the private document set. The archived English translation for 1:1 and the pre-existing verse table differ. Both originals are retained. Compare against the licensed edition and record an attributable correction before publication. No religious interpretation, grading, rights approval or scholarly review was generated.

## Adding a localized edition

The generic importer accepts JSON for existing canonical identities. The top-level fields are `domain`, `edition_id`, `lang`, `direction`, `kind`, `title`, `publisher`, `source_url` and `entries`. Use a new immutable edition ID for each revision. Use a public HTTPS source without credentials or query parameters. Set `kind` to `translation`, `transliteration`, `tafsir` or `commentary`. Each entry supplies `canonical_id`, the exact UTF-8 `body` and its lowercase `sha256`. Commentary must also supply the exact `for_edition_id`. Preserve the original file and independently check the file digest.

```powershell
node --env-file=.env --env-file=.env.local scripts/tadabbur-v2/ingest.mjs test-edition
node --env-file=.env --env-file=.env.local scripts/tadabbur-v2/ingest.mjs edition $file $expectedSha256
```

The first command uses the archived Urdu Al-Fatihah translation and rolls back. The second rehearses an actual import. Add `--apply` only after verification, then run `verify-all`. Imported content stays private. New source collections need canonical identity mappings. A new reader pack also needs its manifest and R2 asset. Publication requires a reviewed release and five independent checks. No release has been activated.

## Before routing users

1. Validate auth lifecycle, per-user access, write policies, empty-table behavior and the analytics partition mapping. The existing Worker still uses older stores for many routes.
2. Resolve the English 1:1 discrepancy, confirm a production Quran source, and gather attributable rights and scholarly evidence. Use approved items only. Verify representative Urdu typography and additional recitations.
3. Test the Hyperdrive binding in a staging Worker. The local bundle and direct Aeon queries passed. Live endpoint traffic has not moved. Validate the review and release process, index updates, search recall, crawlers and cache invalidation before a production switch.
4. Verify a fresh private backup and restore after loading. Reconcile scheduled data drift. Keep the previous stores for rollback and avoid the historical clean-slate deletion steps.
