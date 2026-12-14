-- ============================================================================
-- Tafarrus Phase 5 Migration — Keyset Cursor Pagination & LexoRank Ordering
-- Idempotent migration:
--   1. Replaces OFFSET pagination with deterministic keyset cursor pagination
--      `(created_at, id) < (p_cursor_created_at, p_cursor_id)` with explicit
--      column projections (zero SELECT *, zero OFFSET).
--   2. Enforces `SET search_path = public, pg_temp;` on every SECURITY DEFINER
--      function introduced or hardened here.
--   3. Adds `rank_key TEXT NOT NULL` (LexoRank fractional index) to
--      `public.playlist_items` (and `public.playlist_tracks` if present),
--      backfills existing rows deterministically, adds composite indexes
--      `(playlist_id, rank_key)`, and provides an O(1) single-row reorder RPC.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Keyset Pagination Supporting Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tracks_keyset_created_id
  ON public.tracks (created_at DESC, id DESC)
  WHERE is_verified_sunni = true AND COALESCE(is_quarantined, false) = false;

CREATE INDEX IF NOT EXISTS idx_books_keyset_created_id
  ON public.books (created_at DESC, id DESC)
  WHERE is_verified_sunni = true AND COALESCE(is_quarantined, false) = false;

-- ----------------------------------------------------------------------------
-- 2. Replace OFFSET Search RPCs with Deterministic Keyset Cursor Pagination
-- ----------------------------------------------------------------------------
-- Remove legacy OFFSET-based overloads so no OFFSET pagination RPC remains live.
DROP FUNCTION IF EXISTS public.search_tracks_paginated(text, text, uuid, integer, integer);
DROP FUNCTION IF EXISTS public.search_books_paginated(text, text, text, integer, integer);

CREATE OR REPLACE FUNCTION public.search_tracks_paginated(
  p_query TEXT DEFAULT '',
  p_category_slug TEXT DEFAULT NULL,
  p_reciter_id UUID DEFAULT NULL,
  p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  title TEXT,
  reciter_id UUID,
  category_id UUID,
  category_slug TEXT,
  surah_number INTEGER,
  quran_com_reciter_id INTEGER,
  ayah_timestamps JSONB,
  is_live_stream BOOLEAN,
  status TEXT,
  genre_tags TEXT[],
  album_or_collection TEXT,
  cover_url TEXT,
  audio_64k_url TEXT,
  audio_320k_url TEXT,
  video_480p_url TEXT,
  video_720p_url TEXT,
  duration_sec INTEGER,
  lyrics_or_translation TEXT,
  is_featured BOOLEAN,
  is_verified_sunni BOOLEAN,
  is_verified_partner BOOLEAN,
  related_book_id UUID,
  created_at TIMESTAMPTZ,
  reciter_name TEXT,
  reciter_slug TEXT,
  reciter_avatar_url TEXT,
  reciter_verified BOOLEAN,
  reciter_listeners TEXT,
  category_name TEXT,
  reciter_role TEXT,
  reciter_creator_role TEXT,
  release_id UUID,
  track_number INTEGER,
  mood_tags TEXT[],
  published_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
  WITH params AS (
    SELECT
      trim(COALESCE(p_query, '')) AS raw_q,
      public.normalize_islamic_text(trim(COALESCE(p_query, ''))) AS norm_q,
      public.islamic_query_alias(public.normalize_islamic_text(trim(COALESCE(p_query, '')))) AS alias_q,
      NULLIF(lower(trim(COALESCE(p_category_slug, ''))), '') AS cat_slug,
      GREATEST(1, LEAST(COALESCE(p_limit, 20), 100)) AS lim
  )
  SELECT
    t.id,
    t.title,
    t.reciter_id,
    t.category_id,
    t.category_slug,
    t.surah_number,
    t.quran_com_reciter_id,
    t.ayah_timestamps,
    t.is_live_stream,
    t.status,
    t.genre_tags,
    t.album_or_collection,
    t.cover_url,
    t.audio_64k_url,
    t.audio_320k_url,
    t.video_480p_url,
    t.video_720p_url,
    t.duration_sec,
    t.lyrics_or_translation,
    t.is_featured,
    t.is_verified_sunni,
    t.is_verified_partner,
    t.related_book_id,
    t.created_at,
    t.reciter_name,
    t.reciter_slug,
    t.reciter_avatar_url,
    t.reciter_verified,
    t.reciter_listeners,
    t.category_name,
    t.reciter_role,
    t.reciter_creator_role,
    t.release_id,
    t.track_number,
    t.mood_tags,
    t.published_at
  FROM public.public_verified_tracks t
  CROSS JOIN params q
  WHERE (q.cat_slug IS NULL OR q.cat_slug = 'all' OR lower(t.category_slug) = q.cat_slug)
    AND (p_reciter_id IS NULL OR t.reciter_id = p_reciter_id)
    AND (
      p_cursor_created_at IS NULL
      OR (
        p_cursor_id IS NULL AND t.created_at < p_cursor_created_at
      )
      OR (
        p_cursor_id IS NOT NULL AND (t.created_at, t.id) < (p_cursor_created_at, p_cursor_id)
      )
    )
    AND (
      q.norm_q = ''
      OR public.normalize_islamic_text(t.title) LIKE '%' || q.norm_q || '%'
      OR public.normalize_islamic_text(COALESCE(t.reciter_name, '')) LIKE '%' || q.norm_q || '%'
      OR public.normalize_islamic_text(COALESCE(t.album_or_collection, '')) LIKE '%' || q.norm_q || '%'
      OR public.normalize_islamic_text(COALESCE(t.category_name, '')) LIKE '%' || q.norm_q || '%'
      OR (
        q.alias_q <> '' AND (
          public.normalize_islamic_text(t.title) LIKE '%' || q.alias_q || '%'
          OR public.normalize_islamic_text(COALESCE(t.album_or_collection, '')) LIKE '%' || q.alias_q || '%'
          OR public.normalize_islamic_text(COALESCE(t.category_name, '')) LIKE '%' || q.alias_q || '%'
        )
      )
      OR to_tsvector('simple', COALESCE(t.title, '') || ' ' || COALESCE(t.reciter_name, '')) @@ plainto_tsquery('simple', q.raw_q)
      OR (
        length(q.norm_q) >= 3 AND (
          similarity(public.normalize_islamic_text(t.title), q.norm_q) >= 0.3
          OR word_similarity(q.norm_q, public.normalize_islamic_text(t.title)) >= 0.35
          OR similarity(public.normalize_islamic_text(COALESCE(t.reciter_name, '')), q.norm_q) >= 0.3
        )
      )
    )
  ORDER BY t.created_at DESC, t.id DESC
  LIMIT (SELECT lim FROM params);
$$;

CREATE OR REPLACE FUNCTION public.search_books_paginated(
  p_query TEXT DEFAULT '',
  p_subject TEXT DEFAULT NULL,
  p_language TEXT DEFAULT NULL,
  p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  external_id TEXT,
  title TEXT,
  author_id UUID,
  language TEXT,
  category TEXT,
  cover_url TEXT,
  pdf_url TEXT,
  epub_or_text_url TEXT,
  page_count INTEGER,
  file_size_mb NUMERIC,
  description TEXT,
  is_featured BOOLEAN,
  is_verified_sunni BOOLEAN,
  is_quarantined BOOLEAN,
  created_at TIMESTAMPTZ,
  related_track_id UUID,
  is_verified_partner BOOLEAN,
  status TEXT,
  http_status INTEGER,
  last_checked_at TIMESTAMPTZ,
  needs_scholarly_review BOOLEAN,
  scholarly_review_note TEXT,
  uploaded_by UUID,
  ia_identifier TEXT,
  ia_filename TEXT,
  native_title TEXT,
  publisher TEXT,
  author_name TEXT,
  author_slug TEXT,
  author_era TEXT,
  author_avatar_url TEXT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
  WITH params AS (
    SELECT
      trim(COALESCE(p_query, '')) AS raw_q,
      public.normalize_islamic_text(trim(COALESCE(p_query, ''))) AS norm_q,
      public.islamic_query_alias(public.normalize_islamic_text(trim(COALESCE(p_query, '')))) AS alias_q,
      NULLIF(public.normalize_islamic_text(COALESCE(p_subject, '')), '') AS norm_sub,
      NULLIF(lower(trim(COALESCE(p_language, ''))), '') AS lang_q,
      GREATEST(1, LEAST(COALESCE(p_limit, 20), 100)) AS lim
  )
  SELECT
    b.id,
    b.external_id,
    b.title,
    b.author_id,
    b.language,
    b.category,
    b.cover_url,
    b.pdf_url,
    b.epub_or_text_url,
    b.page_count,
    b.file_size_mb,
    b.description,
    b.is_featured,
    b.is_verified_sunni,
    b.is_quarantined,
    b.created_at,
    b.related_track_id,
    b.is_verified_partner,
    b.status,
    b.http_status,
    b.last_checked_at,
    b.needs_scholarly_review,
    b.scholarly_review_note,
    b.uploaded_by,
    b.ia_identifier,
    b.ia_filename,
    b.native_title,
    b.publisher,
    b.author_name,
    b.author_slug,
    b.author_era,
    b.author_avatar_url
  FROM public.public_verified_books b
  CROSS JOIN params q
  WHERE (
      q.lang_q IS NULL OR q.lang_q = 'all'
      OR lower(COALESCE(b.language, '')) LIKE '%' || q.lang_q || '%'
    )
    AND (
      q.norm_sub IS NULL OR q.norm_sub = 'all'
      OR public.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.norm_sub || '%'
      OR public.normalize_islamic_text(b.title) LIKE '%' || q.norm_sub || '%'
    )
    AND (
      p_cursor_created_at IS NULL
      OR (
        p_cursor_id IS NULL AND b.created_at < p_cursor_created_at
      )
      OR (
        p_cursor_id IS NOT NULL AND (b.created_at, b.id) < (p_cursor_created_at, p_cursor_id)
      )
    )
    AND (
      q.norm_q = ''
      OR public.normalize_islamic_text(b.title) LIKE '%' || q.norm_q || '%'
      OR public.normalize_islamic_text(COALESCE(b.author_name, '')) LIKE '%' || q.norm_q || '%'
      OR public.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.norm_q || '%'
      OR (
        q.alias_q <> '' AND (
          public.normalize_islamic_text(b.title) LIKE '%' || q.alias_q || '%'
          OR public.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.alias_q || '%'
        )
      )
      OR (
        length(q.norm_q) >= 3 AND (
          similarity(public.normalize_islamic_text(b.title), q.norm_q) >= 0.3
          OR word_similarity(q.norm_q, public.normalize_islamic_text(b.title)) >= 0.35
          OR similarity(public.normalize_islamic_text(COALESCE(b.author_name, '')), q.norm_q) >= 0.3
        )
      )
    )
  ORDER BY b.created_at DESC, b.id DESC
  LIMIT (SELECT lim FROM params);
$$;

GRANT EXECUTE ON FUNCTION public.search_tracks_paginated(TEXT, TEXT, UUID, TIMESTAMPTZ, UUID, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_books_paginated(TEXT, TEXT, TEXT, TIMESTAMPTZ, UUID, INT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. LexoRank Fractional Indexing for Playlists (O(1) Single-Row Reordering)
-- ----------------------------------------------------------------------------

-- Helper: deterministic zero-padded Base-36 encoder for SQL backfill
CREATE OR REPLACE FUNCTION public.tafarrus_base36_pad6(p_val BIGINT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  chars CONSTANT TEXT := '0123456789abcdefghijklmnopqrstuvwxyz';
  n BIGINT := GREATEST(0, COALESCE(p_val, 0));
  out_str TEXT := '';
BEGIN
  IF n = 0 THEN
    RETURN '000000';
  END IF;
  WHILE n > 0 LOOP
    out_str := substr(chars, ((n % 36)::INT) + 1, 1) || out_str;
    n := n / 36;
  END LOOP;
  RETURN lpad(out_str, 6, '0');
END;
$$;

-- 3a. public.playlist_items: add rank_key, backfill deterministically, index
ALTER TABLE public.playlist_items
  ADD COLUMN IF NOT EXISTS rank_key TEXT NOT NULL DEFAULT '0|i00000';

WITH ranked_items AS (
  SELECT
    playlist_id,
    track_id,
    ROW_NUMBER() OVER (
      PARTITION BY playlist_id
      ORDER BY position ASC, added_at ASC, track_id ASC
    ) AS rn
  FROM public.playlist_items
  WHERE rank_key = '0|i00000' OR rank_key = ''
)
UPDATE public.playlist_items pi
SET rank_key = '0|' || public.tafarrus_base36_pad6(ri.rn * 10000)
FROM ranked_items ri
WHERE pi.playlist_id = ri.playlist_id
  AND pi.track_id = ri.track_id;

CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist_rank
  ON public.playlist_items (playlist_id, rank_key COLLATE "C" ASC);

-- 3b. public.playlist_tracks (Phase 0 user_playlists table): add rank_key + index if present
DO $$
BEGIN
  IF to_regclass('public.playlist_tracks') IS NOT NULL THEN
    ALTER TABLE public.playlist_tracks
      ADD COLUMN IF NOT EXISTS rank_key TEXT NOT NULL DEFAULT '0|i00000';

    WITH ranked_tracks AS (
      SELECT
        playlist_id,
        track_id,
        ROW_NUMBER() OVER (
          PARTITION BY playlist_id
          ORDER BY position ASC, added_at ASC, track_id ASC
        ) AS rn
      FROM public.playlist_tracks
      WHERE rank_key = '0|i00000' OR rank_key = ''
    )
    UPDATE public.playlist_tracks pt
    SET rank_key = '0|' || public.tafarrus_base36_pad6(rt.rn * 10000)
    FROM ranked_tracks rt
    WHERE pt.playlist_id = rt.playlist_id
      AND pt.track_id = rt.track_id;

    CREATE INDEX IF NOT EXISTS idx_playlist_tracks_playlist_rank
      ON public.playlist_tracks (playlist_id, rank_key COLLATE "C" ASC);
  END IF;
END $$;

-- 3c. O(1) Single-Row Reorder RPC (SECURITY DEFINER with strict search_path + ownership check)
CREATE OR REPLACE FUNCTION public.reorder_playlist_item(
  p_playlist_id UUID,
  p_track_id UUID,
  p_rank_key TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_rank TEXT := lower(trim(COALESCE(p_rank_key, '')));
  v_updated INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to reorder playlist items';
  END IF;

  IF v_clean_rank = '' OR length(v_clean_rank) > 128 OR v_clean_rank !~ '^[0-9]\|[0-9a-z]+$' THEN
    RAISE EXCEPTION 'Invalid LexoRank key format';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.playlists p
    WHERE p.id = p_playlist_id
      AND p.owner_actor_id IN (v_uid::TEXT, 'user:' || v_uid::TEXT)
  ) THEN
    RAISE EXCEPTION 'Not authorized to reorder this playlist';
  END IF;

  UPDATE public.playlist_items
  SET rank_key = v_clean_rank
  WHERE playlist_id = p_playlist_id
    AND track_id = p_track_id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated > 0 THEN
    UPDATE public.playlists
    SET updated_at = now()
    WHERE id = p_playlist_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reorder_playlist_item(UUID, UUID, TEXT) TO authenticated;
