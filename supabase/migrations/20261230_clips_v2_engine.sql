-- Taffarus Clips v2 Streaming Engine Migration (2026-12-30)
-- Compatible with Supabase PostgreSQL and YugabyteDB Aeon (PG 19+).
-- Idempotent: safe to re-run.

-- 1. Smart audio slicing & direct R2 pre-cached asset metadata on public.clips
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS likes_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS category_slug TEXT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS global_quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS start_byte BIGINT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS end_byte BIGINT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS peak_energy_score DOUBLE PRECISION NOT NULL DEFAULT 0.0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS mp4_r2_key TEXT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS captions_r2_key TEXT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS rank_score DOUBLE PRECISION NOT NULL DEFAULT 0.0;

CREATE INDEX IF NOT EXISTS idx_clips_cursor_rank
  ON public.clips (is_active, rank_score DESC, id DESC);

-- 2. Atomic Idempotent Likes Table (supports auth user_id AND persistent hashed guest device_id)
CREATE TABLE IF NOT EXISTS public.clip_likes (
  actor_id TEXT NOT NULL,
  clip_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, clip_id)
);

CREATE INDEX IF NOT EXISTS idx_clip_likes_clip
  ON public.clip_likes (clip_id);

-- 3. Persistent Seen-Clip Views Table for Deterministic NOT EXISTS Cursor Exclusion
CREATE TABLE IF NOT EXISTS public.user_clip_views (
  actor_id TEXT NOT NULL,
  clip_id TEXT NOT NULL,
  watched_ms INT NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT false,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, clip_id)
);

CREATE INDEX IF NOT EXISTS idx_user_clip_views_actor_seen
  ON public.user_clip_views (actor_id, seen_at DESC);

ALTER TABLE public.clip_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_clip_views ENABLE ROW LEVEL SECURITY;

-- 4. Atomic Idempotent Like Toggle RPC (fixes infinite like-counter bug + double-tap safe)
CREATE OR REPLACE FUNCTION public.rpc_toggle_clip_like(
  p_actor_id TEXT,
  p_clip_id TEXT,
  p_force_like BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor TEXT := NULLIF(btrim(p_actor_id), '');
  v_clip TEXT := NULLIF(btrim(p_clip_id), '');
  v_inserted INT := 0;
  v_deleted INT := 0;
  v_count INT := 0;
  v_liked BOOLEAN := false;
BEGIN
  IF v_actor IS NULL OR v_clip IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'actor_id and clip_id are required');
  END IF;

  INSERT INTO public.clip_likes (actor_id, clip_id)
  VALUES (v_actor, v_clip)
  ON CONFLICT (actor_id, clip_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted > 0 THEN
    v_liked := true;
    UPDATE public.clips
    SET likes_count = COALESCE(likes_count, 0) + 1
    WHERE id = v_clip
    RETURNING likes_count INTO v_count;
  ELSIF COALESCE(p_force_like, false) THEN
    -- Double-tap is strictly idempotent like-only: never decrements or increments past +1.
    v_liked := true;
    SELECT COALESCE(likes_count, 0) INTO v_count FROM public.clips WHERE id = v_clip;
  ELSE
    DELETE FROM public.clip_likes
    WHERE actor_id = v_actor AND clip_id = v_clip;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    v_liked := false;
    IF v_deleted > 0 THEN
      UPDATE public.clips
      SET likes_count = GREATEST(0, COALESCE(likes_count, 0) - 1)
      WHERE id = v_clip
      RETURNING likes_count INTO v_count;
    ELSE
      SELECT COALESCE(likes_count, 0) INTO v_count FROM public.clips WHERE id = v_clip;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'clip_id', v_clip,
    'liked', v_liked,
    'likesCount', COALESCE(v_count, 0)
  );
END;
$$;

-- 5. Batch Seen-Clip Views Sync RPC (records clips watched >= 2500ms)
CREATE OR REPLACE FUNCTION public.rpc_record_clip_views_batch(
  p_actor_id TEXT,
  p_views JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor TEXT := NULLIF(btrim(p_actor_id), '');
  v_item JSONB;
  v_clip_id TEXT;
  v_watched_ms INT;
  v_completed BOOLEAN;
  v_processed INT := 0;
BEGIN
  IF v_actor IS NULL OR p_views IS NULL OR jsonb_typeof(p_views) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'processed', 0, 'error', 'Invalid arguments');
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_views) LIMIT 100
  LOOP
    v_clip_id := NULLIF(btrim(v_item->>'clip_id'), '');
    v_watched_ms := GREATEST(0, LEAST(3600000, COALESCE((v_item->>'watched_ms')::int, 0)));
    v_completed := COALESCE((v_item->>'completed')::boolean, false);
    IF v_clip_id IS NULL OR v_watched_ms < 2500 THEN
      CONTINUE;
    END IF;

    INSERT INTO public.user_clip_views (actor_id, clip_id, watched_ms, completed, seen_at)
    VALUES (v_actor, v_clip_id, v_watched_ms, v_completed, now())
    ON CONFLICT (actor_id, clip_id) DO UPDATE SET
      watched_ms = GREATEST(public.user_clip_views.watched_ms, EXCLUDED.watched_ms),
      completed = public.user_clip_views.completed OR EXCLUDED.completed,
      seen_at = now();
    v_processed := v_processed + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'processed', v_processed);
END;
$$;

-- 6. Deterministic Keyset Cursor Feed RPC: (rank_score, clip_id) + NOT EXISTS seen exclusion
CREATE OR REPLACE FUNCTION public.rpc_get_clips_cursor_feed(
  p_actor_id TEXT,
  p_category TEXT DEFAULT NULL,
  p_cursor_score DOUBLE PRECISION DEFAULT NULL,
  p_cursor_id TEXT DEFAULT NULL,
  p_limit INT DEFAULT 20
)
RETURNS TABLE (
  clip_id TEXT,
  track_id TEXT,
  title TEXT,
  category_slug TEXT,
  start_sec DOUBLE PRECISION,
  end_sec DOUBLE PRECISION,
  start_byte BIGINT,
  end_byte BIGINT,
  peak_energy_score DOUBLE PRECISION,
  media_url TEXT,
  mp4_r2_key TEXT,
  captions_r2_key TEXT,
  likes_count INT,
  is_liked BOOLEAN,
  rank_score DOUBLE PRECISION,
  is_recycled BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor TEXT := COALESCE(NULLIF(btrim(p_actor_id), ''), 'anon_guest');
  v_cat TEXT := NULLIF(lower(btrim(COALESCE(p_category, ''))), '');
  v_limit INT := GREATEST(1, LEAST(50, COALESCE(p_limit, 20)));
  v_found INT := 0;
BEGIN
  IF v_cat IN ('all', 'for_you', 'auto') THEN
    v_cat := NULL;
  END IF;

  RETURN QUERY
  SELECT
    c.id::text AS clip_id,
    c.source_id::text AS track_id,
    c.title::text,
    COALESCE(c.category_slug, c.content_type)::text AS category_slug,
    c.start_sec::double precision,
    c.end_sec::double precision,
    c.start_byte,
    c.end_byte,
    COALESCE(c.peak_energy_score, 0.0)::double precision,
    c.source_url::text AS media_url,
    c.mp4_r2_key::text,
    c.captions_r2_key::text,
    COALESCE(c.likes_count, 0)::int,
    EXISTS (
      SELECT 1 FROM public.clip_likes cl
      WHERE cl.actor_id = v_actor AND cl.clip_id = c.id::text
    ) AS is_liked,
    COALESCE(c.rank_score, c.global_quality_score, 0.0)::double precision AS rank_score,
    false AS is_recycled
  FROM public.clips c
  WHERE COALESCE(c.is_active, true) = true
    AND (v_cat IS NULL OR lower(COALESCE(c.category_slug, c.content_type)) = v_cat)
    AND NOT EXISTS (
      SELECT 1 FROM public.user_clip_views v
      WHERE v.actor_id = v_actor AND v.clip_id = c.id::text
    )
    AND (
      p_cursor_score IS NULL
      OR p_cursor_id IS NULL
      OR COALESCE(c.rank_score, c.global_quality_score, 0.0) < p_cursor_score
      OR (
        COALESCE(c.rank_score, c.global_quality_score, 0.0) = p_cursor_score
        AND c.id::text < p_cursor_id
      )
    )
  ORDER BY COALESCE(c.rank_score, c.global_quality_score, 0.0) DESC, c.id DESC
  LIMIT v_limit;

  GET DIAGNOSTICS v_found = ROW_COUNT;

  -- Wrap-around fallback once user exhausts unseen clips in this category
  IF v_found < v_limit THEN
    RETURN QUERY
    SELECT
      c.id::text AS clip_id,
      c.source_id::text AS track_id,
      c.title::text,
      COALESCE(c.category_slug, c.content_type)::text AS category_slug,
      c.start_sec::double precision,
      c.end_sec::double precision,
      c.start_byte,
      c.end_byte,
      COALESCE(c.peak_energy_score, 0.0)::double precision,
      c.source_url::text AS media_url,
      c.mp4_r2_key::text,
      c.captions_r2_key::text,
      COALESCE(c.likes_count, 0)::int,
      EXISTS (
        SELECT 1 FROM public.clip_likes cl
        WHERE cl.actor_id = v_actor AND cl.clip_id = c.id::text
      ) AS is_liked,
      COALESCE(c.rank_score, c.global_quality_score, 0.0)::double precision AS rank_score,
      true AS is_recycled
    FROM public.clips c
    WHERE COALESCE(c.is_active, true) = true
      AND (v_cat IS NULL OR lower(COALESCE(c.category_slug, c.content_type)) = v_cat)
    ORDER BY COALESCE(c.peak_energy_score, 0.0) DESC, COALESCE(c.rank_score, c.global_quality_score, 0.0) DESC, c.id DESC
    LIMIT GREATEST(1, v_limit - v_found);
  END IF;
END;
$$;
