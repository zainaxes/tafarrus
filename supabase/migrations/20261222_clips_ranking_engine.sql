-- Taffarus Zero-AI Deterministic Clips Ranking Engine (Phase 1)
-- Idempotent migration compatible with both Supabase PostgreSQL and YugabyteDB Aeon (PG 19.0).
-- Zero AI / zero LLM / zero embeddings — 100% deterministic SQL scoring, 7-day half-life decay,
-- session/server cooldowns, frontier virtual-part eligibility, 70/20/10 composition, and 3-tier fallback.

-- 0. Deterministic UUID helper (maps legacy TEXT clip keys like '<track_uuid>::p1' to stable UUIDs)
CREATE OR REPLACE FUNCTION public.rpc_clip_deterministic_uuid(p_clip_key TEXT)
RETURNS UUID
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT (
    substr(md5(p_clip_key), 1, 8) || '-' ||
    substr(md5(p_clip_key), 9, 4) || '-5' ||
    substr(md5(p_clip_key), 14, 3) || '-a' ||
    substr(md5(p_clip_key), 18, 3) || '-' ||
    substr(md5(p_clip_key), 21, 12)
  )::uuid;
$$;

-- 1. Extend public.clips with deterministic UUID, denormalized creator/category/duration/quality metadata
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS clip_uuid UUID;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS creator_id UUID;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS category_slug TEXT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS language TEXT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS duration_ms INT;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS global_quality_score DOUBLE PRECISION NOT NULL DEFAULT 40.0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS likes_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS comments_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.clips ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

UPDATE public.clips
SET clip_uuid = public.rpc_clip_deterministic_uuid(id)
WHERE clip_uuid IS NULL;

UPDATE public.clips
SET duration_ms = GREATEST(1000, ROUND((end_sec - start_sec) * 1000)::int)
WHERE duration_ms IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_clips_clip_uuid
  ON public.clips (clip_uuid)
  WHERE clip_uuid IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_clips_creator_part
  ON public.clips (creator_id, part_number);

CREATE INDEX IF NOT EXISTS idx_clips_cat_quality
  ON public.clips (category_slug, global_quality_score DESC);

-- 2. User Clip Affinities (7-day half-life decaying scores per creator / category)
CREATE TABLE IF NOT EXISTS public.user_clip_affinities (
  user_id UUID NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('creator', 'category')),
  entity_id TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (score >= -100.0 AND score <= 200.0),
  consecutive_skips INT NOT NULL DEFAULT 0,
  cooldown_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_user_clip_affinities_rank
  ON public.user_clip_affinities (user_id, entity_type, score DESC);

-- 3. User Clip History (exact watch %, loops, suppression flags, track progress)
CREATE TABLE IF NOT EXISTS public.user_clip_history (
  user_id UUID NOT NULL,
  clip_id UUID NOT NULL,
  track_id UUID NOT NULL,
  creator_id UUID NOT NULL,
  part_number INT NOT NULL,
  max_watch_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  watch_ms INT NOT NULL DEFAULT 0,
  skipped_early BOOLEAN NOT NULL DEFAULT false,
  completed BOOLEAN NOT NULL DEFAULT false,
  suppressed_track BOOLEAN NOT NULL DEFAULT false,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, clip_id)
);

CREATE INDEX IF NOT EXISTS idx_user_clip_history_seen
  ON public.user_clip_history (user_id, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_clip_history_track_part
  ON public.user_clip_history (user_id, track_id, part_number DESC);

-- Conditionally attach auth.users FK on Supabase environments where auth.users exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_clip_affinities_auth_user'
    ) THEN
      ALTER TABLE public.user_clip_affinities
        ADD CONSTRAINT fk_user_clip_affinities_auth_user
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_clip_history_auth_user'
    ) THEN
      ALTER TABLE public.user_clip_history
        ADD CONSTRAINT fk_user_clip_history_auth_user
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- 4. Row-Level Security (SELECT own rows only; mutations exclusively via SECURITY DEFINER RPCs)
ALTER TABLE public.user_clip_affinities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_clip_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'user_clip_affinities' AND policyname = 'user_clip_affinities_select_own'
    ) THEN
      EXECUTE $p$
        CREATE POLICY user_clip_affinities_select_own
          ON public.user_clip_affinities
          FOR SELECT
          USING (auth.uid() = user_id)
      $p$;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'user_clip_history' AND policyname = 'user_clip_history_select_own'
    ) THEN
      EXECUTE $p$
        CREATE POLICY user_clip_history_select_own
          ON public.user_clip_history
          FOR SELECT
          USING (auth.uid() = user_id)
      $p$;
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'user_clip_affinities' AND policyname = 'user_clip_affinities_select_own'
    ) THEN
      EXECUTE $p$
        CREATE POLICY user_clip_affinities_select_own
          ON public.user_clip_affinities
          FOR SELECT
          USING (NULLIF(current_setting('app.subject', true), '')::uuid = user_id)
      $p$;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'user_clip_history' AND policyname = 'user_clip_history_select_own'
    ) THEN
      EXECUTE $p$
        CREATE POLICY user_clip_history_select_own
          ON public.user_clip_history
          FOR SELECT
          USING (NULLIF(current_setting('app.subject', true), '')::uuid = user_id)
      $p$;
    END IF;
  END IF;
END $$;

-- 5. Atomic Signal Ingestion RPC: rpc_record_clip_signals_batch
CREATE OR REPLACE FUNCTION public.rpc_record_clip_signals_batch(
  p_user_id UUID,
  p_events JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event JSONB;
  v_processed INT := 0;
  v_skipped INT := 0;
  v_clip_id UUID;
  v_track_id UUID;
  v_creator_id UUID;
  v_category TEXT;
  v_part_number INT;
  v_duration_ms INT;
  v_watch_ms INT;
  v_watch_pct DOUBLE PRECISION;
  v_loop_count INT;
  v_liked BOOLEAN;
  v_saved BOOLEAN;
  v_shared BOOLEAN;
  v_clicked_full BOOLEAN;
  v_followed BOOLEAN;
  v_not_interested BOOLEAN;
  v_creator_delta DOUBLE PRECISION;
  v_category_delta DOUBLE PRECISION;
  v_is_instant_skip BOOLEAN;
  v_is_completed BOOLEAN;
  v_should_suppress_track BOOLEAN;
  v_clear_cooldown BOOLEAN;
  v_prev_score DOUBLE PRECISION;
  v_prev_skips INT;
  v_prev_cooldown TIMESTAMPTZ;
  v_prev_updated TIMESTAMPTZ;
  v_decayed_score DOUBLE PRECISION;
  v_new_score DOUBLE PRECISION;
  v_new_skips INT;
  v_new_cooldown TIMESTAMPTZ;
  v_half_life_sec CONSTANT DOUBLE PRECISION := 86400.0 * 7.0;
BEGIN
  IF p_user_id IS NULL OR p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'processed', 0, 'error', 'Invalid arguments');
  END IF;

  FOR v_event IN SELECT value FROM jsonb_array_elements(p_events) LIMIT 100
  LOOP
    BEGIN
      v_clip_id := NULLIF(btrim(v_event->>'clip_id'), '')::uuid;
      v_track_id := NULLIF(btrim(v_event->>'track_id'), '')::uuid;
      v_creator_id := NULLIF(btrim(v_event->>'creator_id'), '')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END;

    IF v_clip_id IS NULL OR v_track_id IS NULL OR v_creator_id IS NULL THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_category := COALESCE(NULLIF(lower(btrim(v_event->>'category')), ''), 'audio');
    v_part_number := GREATEST(1, COALESCE((v_event->>'part_number')::int, 1));
    v_duration_ms := GREATEST(1000, LEAST(600000, COALESCE((v_event->>'duration_ms')::int, 45000)));
    v_watch_ms := GREATEST(0, LEAST(3600000, COALESCE((v_event->>'watch_ms')::int, 0)));
    v_watch_pct := GREATEST(
      0.0,
      LEAST(
        1000.0,
        COALESCE(
          NULLIF(v_event->>'watch_pct', '')::double precision,
          (v_watch_ms::double precision / v_duration_ms::double precision) * 100.0
        )
      )
    );
    v_loop_count := GREATEST(0, LEAST(20, COALESCE((v_event->>'loop_count')::int, 0)));
    v_liked := COALESCE((v_event->>'liked')::boolean, false);
    v_saved := COALESCE((v_event->>'saved')::boolean, false);
    v_shared := COALESCE((v_event->>'shared')::boolean, false);
    v_clicked_full := COALESCE((v_event->>'clicked_full')::boolean, false);
    v_followed := COALESCE((v_event->>'followed_creator')::boolean, false);
    v_not_interested := COALESCE((v_event->>'not_interested')::boolean, false);

    v_creator_delta := 0.0;
    v_category_delta := 0.0;
    v_is_instant_skip := false;
    v_is_completed := false;
    v_should_suppress_track := false;
    v_clear_cooldown := false;

    -- Watch band deterministic scoring
    IF v_watch_ms < 3000 OR v_watch_pct < 10.0 THEN
      v_is_instant_skip := true;
      v_creator_delta := v_creator_delta - 15.0;
      v_category_delta := v_category_delta - 4.0;
      v_should_suppress_track := true;
    ELSIF v_watch_pct >= 10.0 AND v_watch_pct < 45.0 AND v_watch_ms >= 3000 THEN
      v_creator_delta := v_creator_delta - 3.0;
    ELSIF v_watch_pct >= 45.0 AND v_watch_pct < 85.0 THEN
      v_creator_delta := v_creator_delta + 6.0;
      v_category_delta := v_category_delta + 3.0;
      v_clear_cooldown := true;
    ELSIF v_watch_pct >= 85.0 THEN
      v_is_completed := true;
      v_creator_delta := v_creator_delta + 18.0;
      v_category_delta := v_category_delta + 8.0;
      v_clear_cooldown := true;
    END IF;

    -- Loop / Rewatch bonus
    IF v_loop_count >= 1 THEN
      v_creator_delta := v_creator_delta + (6.0 * LEAST(v_loop_count, 3));
      v_category_delta := v_category_delta + 3.0;
    END IF;

    -- High-intent additive bonuses
    IF v_liked THEN
      v_creator_delta := v_creator_delta + 12.0;
      v_category_delta := v_category_delta + 5.0;
    END IF;
    IF v_saved THEN
      v_creator_delta := v_creator_delta + 18.0;
      v_category_delta := v_category_delta + 7.0;
    END IF;
    IF v_shared THEN
      v_creator_delta := v_creator_delta + 25.0;
      v_category_delta := v_category_delta + 10.0;
    END IF;
    IF v_clicked_full THEN
      v_creator_delta := v_creator_delta + 30.0;
      v_category_delta := v_category_delta + 12.0;
    END IF;
    IF v_followed THEN
      v_creator_delta := v_creator_delta + 40.0;
      v_category_delta := v_category_delta + 10.0;
    END IF;
    IF v_not_interested THEN
      v_creator_delta := v_creator_delta - 45.0;
      v_category_delta := v_category_delta - 10.0;
      v_should_suppress_track := true;
      v_clear_cooldown := false;
    END IF;

    -- Upsert creator affinity with 7-day half-life decay + consecutive-skip cooldown escalation
    SELECT score, consecutive_skips, cooldown_until, updated_at
      INTO v_prev_score, v_prev_skips, v_prev_cooldown, v_prev_updated
    FROM public.user_clip_affinities
    WHERE user_id = p_user_id AND entity_type = 'creator' AND entity_id = v_creator_id::text;

    IF FOUND THEN
      v_decayed_score := v_prev_score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - v_prev_updated))) / v_half_life_sec);
      v_new_score := GREATEST(-100.0, LEAST(200.0, v_decayed_score + v_creator_delta));
      IF v_is_instant_skip THEN
        v_new_skips := v_prev_skips + 1;
      ELSE
        v_new_skips := 0;
      END IF;
      v_new_cooldown := v_prev_cooldown;
      IF v_not_interested THEN
        v_new_cooldown := GREATEST(COALESCE(v_prev_cooldown, now()), now() + interval '30 days');
      ELSIF v_is_instant_skip THEN
        IF v_new_skips >= 4 THEN
          v_new_cooldown := GREATEST(COALESCE(v_prev_cooldown, now()), now() + interval '14 days');
        ELSIF v_new_skips >= 2 THEN
          v_new_cooldown := GREATEST(COALESCE(v_prev_cooldown, now()), now() + interval '72 hours');
        END IF;
      ELSIF v_clear_cooldown THEN
        v_new_cooldown := NULL;
      END IF;

      UPDATE public.user_clip_affinities
      SET score = v_new_score,
          consecutive_skips = v_new_skips,
          cooldown_until = v_new_cooldown,
          updated_at = now()
      WHERE user_id = p_user_id AND entity_type = 'creator' AND entity_id = v_creator_id::text;
    ELSE
      v_new_score := GREATEST(-100.0, LEAST(200.0, v_creator_delta));
      v_new_skips := CASE WHEN v_is_instant_skip THEN 1 ELSE 0 END;
      v_new_cooldown := CASE WHEN v_not_interested THEN now() + interval '30 days' ELSE NULL END;

      INSERT INTO public.user_clip_affinities (
        user_id, entity_type, entity_id, score, consecutive_skips, cooldown_until, updated_at
      ) VALUES (
        p_user_id, 'creator', v_creator_id::text, v_new_score, v_new_skips, v_new_cooldown, now()
      );
    END IF;

    -- Upsert category affinity with 7-day half-life decay
    SELECT score, updated_at
      INTO v_prev_score, v_prev_updated
    FROM public.user_clip_affinities
    WHERE user_id = p_user_id AND entity_type = 'category' AND entity_id = v_category;

    IF FOUND THEN
      v_decayed_score := v_prev_score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - v_prev_updated))) / v_half_life_sec);
      v_new_score := GREATEST(-100.0, LEAST(200.0, v_decayed_score + v_category_delta));
      UPDATE public.user_clip_affinities
      SET score = v_new_score,
          consecutive_skips = 0,
          updated_at = now()
      WHERE user_id = p_user_id AND entity_type = 'category' AND entity_id = v_category;
    ELSE
      INSERT INTO public.user_clip_affinities (
        user_id, entity_type, entity_id, score, consecutive_skips, cooldown_until, updated_at
      ) VALUES (
        p_user_id, 'category', v_category, GREATEST(-100.0, LEAST(200.0, v_category_delta)), 0, NULL, now()
      );
    END IF;

    -- Upsert clip history
    INSERT INTO public.user_clip_history (
      user_id, clip_id, track_id, creator_id, part_number,
      max_watch_pct, watch_ms, skipped_early, completed, suppressed_track, last_seen_at
    ) VALUES (
      p_user_id, v_clip_id, v_track_id, v_creator_id, v_part_number,
      v_watch_pct, v_watch_ms, v_is_instant_skip, v_is_completed, v_should_suppress_track, now()
    )
    ON CONFLICT (user_id, clip_id) DO UPDATE SET
      max_watch_pct = GREATEST(public.user_clip_history.max_watch_pct, EXCLUDED.max_watch_pct),
      watch_ms = GREATEST(public.user_clip_history.watch_ms, EXCLUDED.watch_ms),
      skipped_early = public.user_clip_history.skipped_early OR EXCLUDED.skipped_early,
      completed = public.user_clip_history.completed OR EXCLUDED.completed,
      suppressed_track = CASE
        WHEN EXCLUDED.suppressed_track THEN true
        WHEN EXCLUDED.completed THEN false
        ELSE public.user_clip_history.suppressed_track
      END,
      last_seen_at = now();

    -- Track-wide suppression on instant skip / not_interested so remaining parts wait 14 days
    IF v_should_suppress_track THEN
      UPDATE public.user_clip_history
      SET suppressed_track = true
      WHERE user_id = p_user_id AND track_id = v_track_id;
    END IF;

    v_processed := v_processed + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'processed', v_processed, 'skipped', v_skipped);
END;
$$;

-- 6. Infinite Deterministic Candidate Generator RPC: rpc_get_ranked_clips_feed
CREATE OR REPLACE FUNCTION public.rpc_get_ranked_clips_feed(
  p_user_id UUID DEFAULT NULL,
  p_tab TEXT DEFAULT 'for_you',
  p_category TEXT DEFAULT NULL,
  p_content_language TEXT DEFAULT NULL,
  p_exclude_clip_ids UUID[] DEFAULT '{}',
  p_cooldown_creator_ids UUID[] DEFAULT '{}',
  p_limit INT DEFAULT 25
)
RETURNS TABLE (
  clip_id UUID,
  clip_key TEXT,
  track_id UUID,
  creator_id UUID,
  creator_name TEXT,
  creator_avatar TEXT,
  creator_slug TEXT,
  is_following BOOLEAN,
  title TEXT,
  category TEXT,
  part_number INT,
  total_parts INT,
  start_sec DOUBLE PRECISION,
  end_sec DOUBLE PRECISION,
  duration_ms INT,
  media_url TEXT,
  media_mode TEXT,
  backdrop_url TEXT,
  backdrop_type TEXT,
  backdrop_id TEXT,
  lyrics_url TEXT,
  has_next_part BOOLEAN,
  next_part_clip_id UUID,
  likes_count INT,
  comments_count INT,
  is_liked BOOLEAN,
  is_saved BOOLEAN,
  rank_bucket TEXT,
  is_recycled BOOLEAN,
  rank_score DOUBLE PRECISION,
  track_duration_sec INT,
  surah_number INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_limit INT := GREATEST(1, LEAST(50, COALESCE(p_limit, 25)));
  v_tab TEXT := lower(btrim(COALESCE(p_tab, 'for_you')));
  v_cat TEXT := NULLIF(lower(btrim(COALESCE(p_category, ''))), '');
  v_lang TEXT := NULLIF(lower(btrim(COALESCE(p_content_language, ''))), '');
  v_exclude UUID[] := COALESCE(p_exclude_clip_ids, '{}'::uuid[]);
  v_cooldown_creators UUID[] := COALESCE(p_cooldown_creator_ids, '{}'::uuid[]);
  v_exclude_tail UUID[];
  v_lang_matches INT := 0;
  v_use_lang_filter BOOLEAN := false;
  v_exploit_quota INT := GREATEST(1, ROUND(v_limit * 0.70)::int);
  v_explore_quota INT := GREATEST(1, ROUND(v_limit * 0.20)::int);
  v_diverse_quota INT := GREATEST(0, v_limit - GREATEST(1, ROUND(v_limit * 0.70)::int) - GREATEST(1, ROUND(v_limit * 0.20)::int));
  v_top_cat TEXT := NULL;
  v_seed_bucket TEXT := to_char(date_trunc('hour', now()), 'YYYYMMDDHH24');
  v_half_life_sec CONSTANT DOUBLE PRECISION := 86400.0 * 7.0;
BEGIN
  IF v_tab NOT IN ('for_you', 'following') THEN
    v_tab := 'for_you';
  END IF;

  IF v_cat IN ('all', 'for_you', 'auto') THEN
    v_cat := NULL;
  END IF;

  IF v_lang IN ('all', 'any', 'auto') THEN
    v_lang := NULL;
  END IF;

  -- Last 30 excluded IDs used for Tier C recycle guard
  IF array_length(v_exclude, 1) IS NOT NULL AND array_length(v_exclude, 1) > 30 THEN
    v_exclude_tail := v_exclude[(array_length(v_exclude, 1) - 29):array_length(v_exclude, 1)];
  ELSE
    v_exclude_tail := v_exclude;
  END IF;

  -- Only enforce strict language filter if enough catalog tracks exist in that language
  IF v_lang IS NOT NULL THEN
    SELECT COUNT(*)::int INTO v_lang_matches
    FROM public.public_verified_tracks p
    JOIN public.tracks tr ON tr.id = p.id
    WHERE p.is_live_stream = false
      AND lower(tr.language) = v_lang;
    v_use_lang_filter := (v_lang_matches >= v_limit);
  END IF;

  -- User's top-1 decayed category for 10% diversity/serendipity pool
  IF p_user_id IS NOT NULL THEN
    SELECT a.entity_id INTO v_top_cat
    FROM public.user_clip_affinities a
    WHERE a.user_id = p_user_id AND a.entity_type = 'category'
    ORDER BY (a.score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - a.updated_at))) / v_half_life_sec)) DESC
    LIMIT 1;
  END IF;

  -- Materialize single-request temp table to prevent duplicate rows across Tier A -> B -> C
  CREATE TEMP TABLE IF NOT EXISTS _clips_rpc_out (
    clip_id UUID PRIMARY KEY,
    clip_key TEXT,
    track_id UUID,
    creator_id UUID,
    creator_name TEXT,
    creator_avatar TEXT,
    creator_slug TEXT,
    is_following BOOLEAN,
    title TEXT,
    category TEXT,
    part_number INT,
    total_parts INT,
    start_sec DOUBLE PRECISION,
    end_sec DOUBLE PRECISION,
    duration_ms INT,
    media_url TEXT,
    media_mode TEXT,
    backdrop_url TEXT,
    backdrop_type TEXT,
    backdrop_id TEXT,
    lyrics_url TEXT,
    has_next_part BOOLEAN,
    next_part_clip_id UUID,
    likes_count INT,
    comments_count INT,
    is_liked BOOLEAN,
    is_saved BOOLEAN,
    rank_bucket TEXT,
    is_recycled BOOLEAN,
    rank_score DOUBLE PRECISION,
    track_duration_sec INT,
    surah_number INT,
    seq_order BIGINT
  ) ON COMMIT DROP;
  TRUNCATE _clips_rpc_out;

  -- ========================= FOLLOWING TAB =========================
  IF v_tab = 'following' THEN
    IF p_user_id IS NULL THEN
      RETURN;
    END IF;

    INSERT INTO _clips_rpc_out
    WITH followed AS (
      SELECT cf.creator_id AS cid FROM public.creator_follows cf WHERE cf.follower_id = p_user_id
      UNION
      SELECT ufs.scholar_id AS cid FROM public.user_followed_scholars ufs WHERE ufs.user_id = p_user_id
      UNION
      SELECT pf.target_id::uuid AS cid
      FROM public.profile_follows pf
      WHERE pf.follower_actor_id = p_user_id::text
        AND pf.target_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ),
    track_progress AS (
      SELECT
        h.track_id,
        MAX(h.part_number) FILTER (WHERE h.max_watch_pct >= 45.0) AS max_progressed_part,
        COUNT(*) FILTER (WHERE h.last_seen_at > now() - interval '30 days')::int AS seen_recent_cnt,
        bool_or(h.suppressed_track AND h.last_seen_at > now() - interval '14 days') AS suppressed,
        MAX(h.last_seen_at) AS last_seen_at
      FROM public.user_clip_history h
      WHERE h.user_id = p_user_id
      GROUP BY h.track_id
    ),
    frontier AS (
      SELECT
        c.*,
        p.reciter_id AS tr_creator_id,
        COALESCE(p.reciter_name, 'Taffarus Scholar') AS tr_creator_name,
        p.reciter_avatar_url AS tr_creator_avatar,
        p.reciter_slug AS tr_creator_slug,
        p.duration_sec AS tr_duration_sec,
        p.surah_number AS tr_surah_number,
        p.cover_url AS tr_cover_url,
        p.category_slug AS tr_cat_slug,
        p.created_at AS tr_created_at,
        COALESCE(tp.last_seen_at, NULL) AS hist_last_seen
      FROM public.public_verified_tracks p
      JOIN followed f ON f.cid = p.reciter_id
      LEFT JOIN track_progress tp ON tp.track_id = p.id
      JOIN public.clips c
        ON c.source_id = p.id::text
       AND c.part_number = GREATEST(1, COALESCE(tp.max_progressed_part, 0) + 1)
       AND c.is_active = true
      WHERE p.is_live_stream = false
        AND COALESCE(tp.suppressed, false) = false
        AND (
          v_cat IS NULL OR
          (v_cat = 'quran' AND p.category_slug = 'quran') OR
          (v_cat IN ('naat', 'naats') AND p.category_slug IN ('naats', 'nasheeds')) OR
          (v_cat IN ('bayan', 'bayans', 'hadith', 'tafsir') AND p.category_slug IN ('bayans', 'tafsir-dars')) OR
          (v_cat IN ('calm', 'serene', 'azkar') AND p.category_slug IN ('azkar', 'quran')) OR
          p.category_slug = v_cat
        )
        AND NOT (c.clip_uuid = ANY(v_exclude))
      ORDER BY (tp.last_seen_at IS NULL) DESC, p.created_at DESC, c.global_quality_score DESC
      LIMIT v_limit
    )
    SELECT
      fr.clip_uuid,
      fr.id,
      fr.source_id::uuid,
      fr.tr_creator_id,
      fr.tr_creator_name,
      fr.tr_creator_avatar,
      fr.tr_creator_slug,
      true,
      fr.title,
      fr.content_type,
      fr.part_number,
      fr.total_parts,
      fr.start_sec,
      fr.end_sec,
      COALESCE(fr.duration_ms, GREATEST(1000, ROUND((fr.end_sec - fr.start_sec) * 1000)::int)),
      fr.source_url,
      fr.media_mode,
      fr.tr_cover_url,
      fr.backdrop_type,
      fr.backdrop_id,
      NULL::text,
      (fr.part_number < fr.total_parts),
      CASE WHEN fr.part_number < fr.total_parts THEN public.rpc_clip_deterministic_uuid(fr.source_id || '::p' || (fr.part_number + 1)::text) ELSE NULL END,
      COALESCE(tr.like_count, fr.likes_count, 0)::int,
      COALESCE(tr.comments_count, fr.comments_count, 0)::int,
      EXISTS(SELECT 1 FROM public.track_likes tl WHERE tl.user_id = p_user_id AND tl.track_id = fr.source_id::uuid),
      EXISTS(SELECT 1 FROM public.user_saved_tracks ust WHERE ust.user_id = p_user_id AND ust.track_id = fr.source_id::uuid),
      'following',
      false,
      fr.global_quality_score,
      COALESCE(fr.tr_duration_sec, 180)::int,
      fr.tr_surah_number,
      ROW_NUMBER() OVER ()
    FROM frontier fr
    LEFT JOIN public.tracks tr ON tr.id = fr.source_id::uuid;

    RETURN QUERY
    SELECT
      o.clip_id, o.clip_key, o.track_id, o.creator_id, o.creator_name, o.creator_avatar, o.creator_slug,
      o.is_following, o.title, o.category, o.part_number, o.total_parts, o.start_sec, o.end_sec,
      o.duration_ms, o.media_url, o.media_mode, o.backdrop_url, o.backdrop_type, o.backdrop_id,
      o.lyrics_url, o.has_next_part, o.next_part_clip_id, o.likes_count, o.comments_count,
      o.is_liked, o.is_saved, o.rank_bucket, o.is_recycled, o.rank_score, o.track_duration_sec, o.surah_number
    FROM _clips_rpc_out o
    ORDER BY o.seq_order;
    RETURN;
  END IF;

  -- ========================= FOR YOU: TIER A (Unseen Frontier + 70/20/10) =========================
  INSERT INTO _clips_rpc_out
  WITH track_progress AS (
    SELECT
      h.track_id,
      MAX(h.part_number) FILTER (WHERE h.max_watch_pct >= 45.0) AS max_progressed_part,
      (ARRAY_AGG(h.completed ORDER BY h.part_number DESC) FILTER (WHERE h.max_watch_pct >= 45.0))[1] AS prev_part_completed,
      COUNT(*) FILTER (WHERE h.last_seen_at > now() - interval '30 days')::int AS seen_recent_cnt,
      bool_or(h.suppressed_track AND h.last_seen_at > now() - interval '14 days') AS suppressed
    FROM public.user_clip_history h
    WHERE p_user_id IS NOT NULL AND h.user_id = p_user_id
    GROUP BY h.track_id
  ),
  aff_creator AS (
    SELECT
      a.entity_id::uuid AS cid,
      a.score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - a.updated_at))) / v_half_life_sec) AS eff_score,
      a.cooldown_until
    FROM public.user_clip_affinities a
    WHERE p_user_id IS NOT NULL AND a.user_id = p_user_id AND a.entity_type = 'creator'
  ),
  aff_category AS (
    SELECT
      a.entity_id AS cat,
      a.score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - a.updated_at))) / v_half_life_sec) AS eff_score
    FROM public.user_clip_affinities a
    WHERE p_user_id IS NOT NULL AND a.user_id = p_user_id AND a.entity_type = 'category'
  ),
  candidates AS (
    SELECT
      c.clip_uuid,
      c.id AS clip_key,
      p.id AS track_id,
      p.reciter_id AS creator_id,
      COALESCE(p.reciter_name, 'Taffarus Scholar') AS creator_name,
      p.reciter_avatar_url AS creator_avatar,
      p.reciter_slug AS creator_slug,
      p.category_slug AS cat_slug,
      c.content_type AS cat_type,
      c.title,
      c.part_number,
      c.total_parts,
      c.start_sec,
      c.end_sec,
      COALESCE(c.duration_ms, GREATEST(1000, ROUND((c.end_sec - c.start_sec) * 1000)::int)) AS dur_ms,
      c.source_url,
      c.media_mode,
      p.cover_url,
      c.backdrop_type,
      c.backdrop_id,
      p.duration_sec AS tr_dur_sec,
      p.surah_number,
      p.created_at AS tr_created_at,
      COALESCE(ac.eff_score, 0.0) AS creator_aff,
      (ac.cid IS NULL) AS is_unseen_creator,
      COALESCE(acat.eff_score, 0.0) AS cat_aff,
      COALESCE(c.global_quality_score, 40.0) AS q_score,
      (EXTRACT(EPOCH FROM (now() - COALESCE(p.created_at, now()))) / 86400.0) AS age_days,
      COALESCE(tp.prev_part_completed, false) AS prev_completed,
      (
        (((abs(hashtext(c.clip_uuid::text || ':' || COALESCE(p_user_id::text, 'guest') || ':' || v_seed_bucket)) % 8001)::double precision / 1000.0) - 4.0)
      ) AS jitter
    FROM public.public_verified_tracks p
    LEFT JOIN public.tracks tr ON tr.id = p.id
    LEFT JOIN track_progress tp ON tp.track_id = p.id
    LEFT JOIN aff_creator ac ON ac.cid = p.reciter_id
    LEFT JOIN aff_category acat ON acat.cat = lower(p.category_slug)
    JOIN public.clips c
      ON c.source_id = p.id::text
     AND c.part_number = LEAST(
           GREATEST(1, COALESCE(tp.max_progressed_part, 0) + 1),
           GREATEST(1, c.total_parts)
         )
     AND c.is_active = true
    WHERE p.is_live_stream = false
      AND COALESCE(tp.suppressed, false) = false
      AND COALESCE(tp.seen_recent_cnt, 0) < c.total_parts
      AND (ac.cooldown_until IS NULL OR ac.cooldown_until <= now())
      AND NOT (p.reciter_id = ANY(v_cooldown_creators))
      AND NOT (c.clip_uuid = ANY(v_exclude))
      AND (
        NOT v_use_lang_filter OR lower(tr.language) = v_lang
      )
      AND (
        v_cat IS NULL OR
        (v_cat = 'quran' AND p.category_slug = 'quran') OR
        (v_cat IN ('naat', 'naats') AND p.category_slug IN ('naats', 'nasheeds')) OR
        (v_cat IN ('bayan', 'bayans', 'hadith', 'tafsir') AND p.category_slug IN ('bayans', 'tafsir-dars')) OR
        (v_cat IN ('calm', 'serene', 'azkar') AND p.category_slug IN ('azkar', 'quran')) OR
        p.category_slug = v_cat
      )
  ),
  scored AS (
    SELECT
      cand.*,
      (
        (0.42 * cand.creator_aff)
        + (0.20 * cand.cat_aff)
        + (0.18 * cand.q_score)
        + (0.12 * (20.0 * EXP(-GREATEST(0.0, cand.age_days) / 14.0)))
        + (0.08 * cand.jitter)
        + (CASE WHEN cand.part_number > 1 AND cand.prev_completed THEN 25.0 ELSE 0.0 END)
      ) AS r_score
    FROM candidates cand
  ),
  exploit_ranked AS (
    SELECT s.*,
      ROW_NUMBER() OVER (PARTITION BY s.creator_id ORDER BY s.r_score DESC, s.clip_uuid) AS c_rn
    FROM scored s
  ),
  exploit_pick AS (
    SELECT s.*,
      CASE WHEN s.part_number > 1 AND s.prev_completed THEN 'continuation' ELSE 'exploit' END AS r_bucket,
      ROW_NUMBER() OVER (ORDER BY s.c_rn ASC, s.r_score DESC, s.clip_uuid) AS rn
    FROM exploit_ranked s
    ORDER BY s.c_rn ASC, s.r_score DESC, s.clip_uuid
    LIMIT v_exploit_quota
  ),
  explore_ranked AS (
    SELECT s.*,
      ROW_NUMBER() OVER (PARTITION BY s.creator_id ORDER BY (s.is_unseen_creator) DESC, (s.age_days <= 14.0) DESC, s.jitter DESC, s.r_score DESC) AS c_rn
    FROM scored s
    WHERE NOT EXISTS (SELECT 1 FROM exploit_pick e WHERE e.clip_uuid = s.clip_uuid)
      AND (s.is_unseen_creator OR s.age_days <= 14.0)
  ),
  explore_pick AS (
    SELECT s.*, 'explore'::text AS r_bucket,
      ROW_NUMBER() OVER (ORDER BY s.c_rn ASC, (s.is_unseen_creator) DESC, (s.age_days <= 14.0) DESC, s.jitter DESC, s.r_score DESC) AS rn
    FROM explore_ranked s
    ORDER BY s.c_rn ASC, (s.is_unseen_creator) DESC, (s.age_days <= 14.0) DESC, s.jitter DESC, s.r_score DESC
    LIMIT v_explore_quota
  ),
  diverse_ranked AS (
    SELECT s.*,
      ROW_NUMBER() OVER (PARTITION BY s.creator_id ORDER BY s.q_score DESC, s.jitter DESC, s.r_score DESC) AS c_rn
    FROM scored s
    WHERE NOT EXISTS (SELECT 1 FROM exploit_pick e WHERE e.clip_uuid = s.clip_uuid)
      AND NOT EXISTS (SELECT 1 FROM explore_pick x WHERE x.clip_uuid = s.clip_uuid)
      AND (v_top_cat IS NULL OR lower(s.cat_slug) <> lower(v_top_cat))
  ),
  diverse_pick AS (
    SELECT s.*, 'diverse'::text AS r_bucket,
      ROW_NUMBER() OVER (ORDER BY s.c_rn ASC, s.q_score DESC, s.jitter DESC, s.r_score DESC) AS rn
    FROM diverse_ranked s
    ORDER BY s.c_rn ASC, s.q_score DESC, s.jitter DESC, s.r_score DESC
    LIMIT v_diverse_quota
  ),
  combined AS (
    SELECT clip_uuid, clip_key, track_id, creator_id, creator_name, creator_avatar, creator_slug,
           title, cat_type, part_number, total_parts, start_sec, end_sec, dur_ms, source_url,
           media_mode, cover_url, backdrop_type, backdrop_id, tr_dur_sec, surah_number, r_bucket, r_score,
           (rn * 10) AS sort_k
    FROM exploit_pick
    UNION ALL
    SELECT clip_uuid, clip_key, track_id, creator_id, creator_name, creator_avatar, creator_slug,
           title, cat_type, part_number, total_parts, start_sec, end_sec, dur_ms, source_url,
           media_mode, cover_url, backdrop_type, backdrop_id, tr_dur_sec, surah_number, r_bucket, r_score,
           (rn * 25) AS sort_k
    FROM explore_pick
    UNION ALL
    SELECT clip_uuid, clip_key, track_id, creator_id, creator_name, creator_avatar, creator_slug,
           title, cat_type, part_number, total_parts, start_sec, end_sec, dur_ms, source_url,
           media_mode, cover_url, backdrop_type, backdrop_id, tr_dur_sec, surah_number, r_bucket, r_score,
           (rn * 45) AS sort_k
    FROM diverse_pick
    UNION ALL
    SELECT s.clip_uuid, s.clip_key, s.track_id, s.creator_id, s.creator_name, s.creator_avatar, s.creator_slug,
           s.title, s.cat_type, s.part_number, s.total_parts, s.start_sec, s.end_sec, s.dur_ms, s.source_url,
           s.media_mode, s.cover_url, s.backdrop_type, s.backdrop_id, s.tr_dur_sec, s.surah_number,
           CASE WHEN s.part_number > 1 AND s.prev_completed THEN 'continuation' ELSE 'exploit' END,
           s.r_score,
           10000 + ROW_NUMBER() OVER (ORDER BY s.r_score DESC)
    FROM scored s
    WHERE NOT EXISTS (SELECT 1 FROM exploit_pick e WHERE e.clip_uuid = s.clip_uuid)
      AND NOT EXISTS (SELECT 1 FROM explore_pick x WHERE x.clip_uuid = s.clip_uuid)
      AND NOT EXISTS (SELECT 1 FROM diverse_pick d WHERE d.clip_uuid = s.clip_uuid)
  )
  SELECT
    cb.clip_uuid,
    cb.clip_key,
    cb.track_id,
    cb.creator_id,
    cb.creator_name,
    cb.creator_avatar,
    cb.creator_slug,
    CASE WHEN p_user_id IS NULL THEN false ELSE (
      EXISTS(SELECT 1 FROM public.creator_follows cf WHERE cf.follower_id = p_user_id AND cf.creator_id = cb.creator_id)
      OR EXISTS(SELECT 1 FROM public.user_followed_scholars ufs WHERE ufs.user_id = p_user_id AND ufs.scholar_id = cb.creator_id)
    ) END,
    cb.title,
    cb.cat_type,
    cb.part_number,
    cb.total_parts,
    cb.start_sec,
    cb.end_sec,
    cb.dur_ms,
    cb.source_url,
    cb.media_mode,
    cb.cover_url,
    cb.backdrop_type,
    cb.backdrop_id,
    NULL::text,
    (cb.part_number < cb.total_parts),
    CASE WHEN cb.part_number < cb.total_parts THEN public.rpc_clip_deterministic_uuid(cb.track_id::text || '::p' || (cb.part_number + 1)::text) ELSE NULL END,
    COALESCE(tr.like_count, 0)::int,
    COALESCE(tr.comments_count, 0)::int,
    CASE WHEN p_user_id IS NULL THEN false ELSE EXISTS(SELECT 1 FROM public.track_likes tl WHERE tl.user_id = p_user_id AND tl.track_id = cb.track_id) END,
    CASE WHEN p_user_id IS NULL THEN false ELSE EXISTS(SELECT 1 FROM public.user_saved_tracks ust WHERE ust.user_id = p_user_id AND ust.track_id = cb.track_id) END,
    cb.r_bucket,
    false,
    cb.r_score,
    COALESCE(cb.tr_dur_sec, 180)::int,
    cb.surah_number,
    ROW_NUMBER() OVER (ORDER BY cb.sort_k, cb.r_score DESC)
  FROM combined cb
  LEFT JOIN public.tracks tr ON tr.id = cb.track_id
  ORDER BY cb.sort_k, cb.r_score DESC
  LIMIT v_limit;

  -- ========================= TIER B (Relax session p_cooldown_creator_ids) =========================
  IF (SELECT COUNT(*) FROM _clips_rpc_out) < v_limit THEN
    INSERT INTO _clips_rpc_out
    WITH aff_creator AS (
      SELECT a.entity_id::uuid AS cid, a.cooldown_until,
             a.score * EXP(-LN(2.0) * GREATEST(0.0, EXTRACT(EPOCH FROM (now() - a.updated_at))) / v_half_life_sec) AS eff_score
      FROM public.user_clip_affinities a
      WHERE p_user_id IS NOT NULL AND a.user_id = p_user_id AND a.entity_type = 'creator'
    ),
    track_progress AS (
      SELECT
        h.track_id,
        MAX(h.part_number) FILTER (WHERE h.max_watch_pct >= 45.0) AS max_progressed_part,
        bool_or(h.suppressed_track AND h.last_seen_at > now() - interval '14 days') AS suppressed
      FROM public.user_clip_history h
      WHERE p_user_id IS NOT NULL AND h.user_id = p_user_id
      GROUP BY h.track_id
    )
    SELECT
      c.clip_uuid,
      c.id,
      p.id,
      p.reciter_id,
      COALESCE(p.reciter_name, 'Taffarus Scholar'),
      p.reciter_avatar_url,
      p.reciter_slug,
      false,
      c.title,
      c.content_type,
      c.part_number,
      c.total_parts,
      c.start_sec,
      c.end_sec,
      COALESCE(c.duration_ms, GREATEST(1000, ROUND((c.end_sec - c.start_sec) * 1000)::int)),
      c.source_url,
      c.media_mode,
      p.cover_url,
      c.backdrop_type,
      c.backdrop_id,
      NULL::text,
      (c.part_number < c.total_parts),
      CASE WHEN c.part_number < c.total_parts THEN public.rpc_clip_deterministic_uuid(p.id::text || '::p' || (c.part_number + 1)::text) ELSE NULL END,
      COALESCE(tr.like_count, 0)::int,
      COALESCE(tr.comments_count, 0)::int,
      false,
      false,
      'exploit',
      false,
      COALESCE(ac.eff_score, 0.0) * 0.42 + COALESCE(c.global_quality_score, 40.0) * 0.18,
      COALESCE(p.duration_sec, 180)::int,
      p.surah_number,
      1000 + ROW_NUMBER() OVER (ORDER BY COALESCE(c.global_quality_score, 40.0) DESC, c.random_key ASC)
    FROM public.public_verified_tracks p
    LEFT JOIN public.tracks tr ON tr.id = p.id
    LEFT JOIN track_progress tp ON tp.track_id = p.id
    LEFT JOIN aff_creator ac ON ac.cid = p.reciter_id
    JOIN public.clips c
      ON c.source_id = p.id::text
     AND c.part_number = LEAST(GREATEST(1, COALESCE(tp.max_progressed_part, 0) + 1), GREATEST(1, c.total_parts))
     AND c.is_active = true
    WHERE p.is_live_stream = false
      AND COALESCE(tp.suppressed, false) = false
      AND (ac.cooldown_until IS NULL OR ac.cooldown_until <= now())
      AND NOT (c.clip_uuid = ANY(v_exclude))
      AND NOT EXISTS (SELECT 1 FROM _clips_rpc_out ex WHERE ex.clip_id = c.clip_uuid)
      AND (
        v_cat IS NULL OR
        (v_cat = 'quran' AND p.category_slug = 'quran') OR
        (v_cat IN ('naat', 'naats') AND p.category_slug IN ('naats', 'nasheeds')) OR
        (v_cat IN ('bayan', 'bayans', 'hadith', 'tafsir') AND p.category_slug IN ('bayans', 'tafsir-dars')) OR
        (v_cat IN ('calm', 'serene', 'azkar') AND p.category_slug IN ('azkar', 'quran')) OR
        p.category_slug = v_cat
      )
    ORDER BY COALESCE(c.global_quality_score, 40.0) DESC, c.random_key ASC
    LIMIT GREATEST(0, v_limit - (SELECT COUNT(*)::int FROM _clips_rpc_out))
    ON CONFLICT DO NOTHING;
  END IF;

  -- ========================= TIER C (Graceful Aged-Clip Recycling — Zero Dead-End) =========================
  IF (SELECT COUNT(*) FROM _clips_rpc_out) < v_limit THEN
    INSERT INTO _clips_rpc_out
    SELECT
      c.clip_uuid,
      c.id,
      p.id,
      p.reciter_id,
      COALESCE(p.reciter_name, 'Taffarus Scholar'),
      p.reciter_avatar_url,
      p.reciter_slug,
      false,
      c.title,
      c.content_type,
      c.part_number,
      c.total_parts,
      c.start_sec,
      c.end_sec,
      COALESCE(c.duration_ms, GREATEST(1000, ROUND((c.end_sec - c.start_sec) * 1000)::int)),
      c.source_url,
      c.media_mode,
      p.cover_url,
      c.backdrop_type,
      c.backdrop_id,
      NULL::text,
      (c.part_number < c.total_parts),
      CASE WHEN c.part_number < c.total_parts THEN public.rpc_clip_deterministic_uuid(p.id::text || '::p' || (c.part_number + 1)::text) ELSE NULL END,
      COALESCE(tr.like_count, 0)::int,
      COALESCE(tr.comments_count, 0)::int,
      false,
      false,
      'recycle',
      true,
      COALESCE(c.global_quality_score, 40.0) * 0.18,
      COALESCE(p.duration_sec, 180)::int,
      p.surah_number,
      2000 + ROW_NUMBER() OVER (ORDER BY h.last_seen_at ASC NULLS FIRST, COALESCE(c.global_quality_score, 40.0) DESC, c.random_key ASC)
    FROM public.clips c
    JOIN public.public_verified_tracks p ON p.id::text = c.source_id
    LEFT JOIN public.tracks tr ON tr.id = p.id
    LEFT JOIN public.user_clip_history h
      ON p_user_id IS NOT NULL AND h.user_id = p_user_id AND h.clip_id = c.clip_uuid
    WHERE c.is_active = true
      AND p.is_live_stream = false
      AND NOT (c.clip_uuid = ANY(v_exclude_tail))
      AND NOT EXISTS (SELECT 1 FROM _clips_rpc_out ex WHERE ex.clip_id = c.clip_uuid)
    ORDER BY h.last_seen_at ASC NULLS FIRST, COALESCE(c.global_quality_score, 40.0) DESC, c.random_key ASC
    LIMIT GREATEST(0, v_limit - (SELECT COUNT(*)::int FROM _clips_rpc_out))
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN QUERY
  SELECT
    o.clip_id, o.clip_key, o.track_id, o.creator_id, o.creator_name, o.creator_avatar, o.creator_slug,
    o.is_following, o.title, o.category, o.part_number, o.total_parts, o.start_sec, o.end_sec,
    o.duration_ms, o.media_url, o.media_mode, o.backdrop_url, o.backdrop_type, o.backdrop_id,
    o.lyrics_url, o.has_next_part, o.next_part_clip_id, o.likes_count, o.comments_count,
    o.is_liked, o.is_saved, o.rank_bucket, o.is_recycled, o.rank_score, o.track_duration_sec, o.surah_number
  FROM _clips_rpc_out o
  ORDER BY o.seq_order
  LIMIT v_limit;
END;
$$;
