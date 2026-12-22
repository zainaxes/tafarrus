-- Additive, non-destructive migration (2026-12-22):
-- 1. Two-tick verification columns (Blue = Verified Ahle Sunnah, Green = Achievement/Supporter).
--    Strictly defaults to false on ALL existing and new records (owner-only manual control).
-- 2. tadabbur.reader_documents view for serving released, non-quarantined documents in the
--    Aeon reader WITHOUT ever forging scholarly_reviewed or rights_verified flags.
--    tadabbur.published_documents stays strictly untouched.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_green_tick boolean NOT NULL DEFAULT false;

ALTER TABLE public.creator_profiles
  ADD COLUMN IF NOT EXISTS is_green_tick boolean NOT NULL DEFAULT false;

ALTER TABLE public.reciters
  ADD COLUMN IF NOT EXISTS is_green_tick boolean NOT NULL DEFAULT false;

ALTER TABLE public.authors
  ADD COLUMN IF NOT EXISTS verified_badge boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_green_tick boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW tadabbur.reader_documents WITH (security_barrier=true) AS
  SELECT
    d.*,
    r.version,
    p.source_verified,
    p.identity_verified,
    p.integrity_verified,
    p.rights_verified,
    p.scholarly_reviewed
  FROM tadabbur.documents d
  JOIN tadabbur.sources s USING (source_id)
  JOIN tadabbur.verification_passports p USING (canonical_id, edition_id, content_sha256)
  JOIN tadabbur.release_items i USING (canonical_id, edition_id, content_sha256)
  JOIN tadabbur.corpus_releases r USING (version)
  WHERE NOT s.quarantined
    AND d.edition_id <> 'tt.nugman'
    AND d.metadata->>'source_disagreement' IS DISTINCT FROM 'true'
    AND r.published_at IS NOT NULL
    AND r.version = (
      SELECT version
      FROM tadabbur.corpus_releases
      WHERE published_at IS NOT NULL
      ORDER BY published_at DESC, version DESC
      LIMIT 1
    );

REVOKE ALL ON tadabbur.reader_documents FROM PUBLIC;
