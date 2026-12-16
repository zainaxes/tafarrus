-- ============================================================================
-- Taffarus Creator Analytics Engine v2 — Full YouTube Studio + Spotify Parity
-- ============================================================================
-- Idempotent migration extending the Phase 1-7 analytics schema with:
--  - Private Dislike Ratio (NEVER exposed on public endpoints)
--  - Streams/Listener, Completion Rate (>=90%), Early Skip Rate (<30s / <15%)
--  - Latest Upload Benchmark ("1 of 10" + min-max typical band at elapsed age)
--  - Segmented Retention (All / Follower / Non-Follower / New / Returning)
--  - Relative Retention platform median benchmark by duration bucket
--  - Search Terms (<5 privacy threshold -> 'Other'), External Sources,
--    Up-Next Suggested Source Tracks, Playlist Sources, Thumbnail A/B Tests
--  - Clips Analytics (Shown, Viewed, Stayed vs Swiped, Loops, Full-Track Conv, Exports)
--  - Audience Loyalty Segments (Super / Regular / Casual), Followers vs Non-Followers
--    watch-time split, Follower Growth Attribution, Notification Bell CTR
--  - Playback Modes (Audio / Video / Background / Car / Offline), Devices & Dual Langs
--  - Track-vs-Track Comparison (Calendar date OR Day 0 elapsed alignment)
--  - Strict RLS on all tables (creator_id = auth.uid(), zero direct client writes)
-- ============================================================================

-- 1. EXTEND EXISTING TABLES IDEMPOTENTLY
ALTER TABLE IF EXISTS public.tracks
  ADD COLUMN IF NOT EXISTS dislikes_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS playlist_adds_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS offline_downloads_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS content_format TEXT NOT NULL DEFAULT 'audio';

ALTER TABLE IF EXISTS public.playback_sessions
  ADD COLUMN IF NOT EXISTS playback_mode TEXT NOT NULL DEFAULT 'audio',
  ADD COLUMN IF NOT EXISTS is_follower BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_returning BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS early_skip BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS search_query TEXT,
  ADD COLUMN IF NOT EXISTS source_track_id UUID,
  ADD COLUMN IF NOT EXISTS source_playlist_id TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_variant_id TEXT;

ALTER TABLE IF EXISTS public.track_metrics_daily
  ADD COLUMN IF NOT EXISTS completed_views BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_skips BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislikes BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS playlist_adds BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS offline_downloads BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS followers_lost BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_shown BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_viewed BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_stayed BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_swiped BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_loops BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_full_clicks BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clips_exports BIGINT NOT NULL DEFAULT 0;

-- 2. SPECIALIZED ROLLUP & PRIVATE ENGAGEMENT TABLES

CREATE TABLE IF NOT EXISTS public.track_dislikes (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (track_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.track_retention_segment_buckets (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('all', 'follower', 'non_follower', 'new', 'returning')),
  bucket_index SMALLINT NOT NULL CHECK (bucket_index >= 0 AND bucket_index <= 99),
  unique_reached_count BIGINT NOT NULL DEFAULT 0,
  total_hits_count BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (track_id, segment, bucket_index)
);

CREATE TABLE IF NOT EXISTS public.track_search_terms_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  query TEXT NOT NULL,
  impressions BIGINT NOT NULL DEFAULT 0,
  views BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, query)
);

CREATE TABLE IF NOT EXISTS public.track_external_sources_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  source_name TEXT NOT NULL,
  views BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, source_name)
);

CREATE TABLE IF NOT EXISTS public.track_suggested_sources_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  source_track_id UUID NOT NULL,
  views BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, source_track_id)
);

CREATE TABLE IF NOT EXISTS public.track_playlist_sources_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  playlist_id TEXT NOT NULL,
  playlist_name TEXT NOT NULL DEFAULT 'Playlist',
  views BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, playlist_id)
);

CREATE TABLE IF NOT EXISTS public.track_shares_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  channel TEXT NOT NULL,
  shares BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, channel)
);

CREATE TABLE IF NOT EXISTS public.creator_device_mode_lang_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  app_surface TEXT NOT NULL DEFAULT 'web',
  device_type TEXT NOT NULL DEFAULT 'mobile',
  playback_mode TEXT NOT NULL DEFAULT 'audio',
  app_language TEXT NOT NULL DEFAULT 'en',
  content_language TEXT NOT NULL DEFAULT 'ar',
  views BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, app_surface, device_type, playback_mode, app_language, content_language)
);

CREATE TABLE IF NOT EXISTS public.creator_notification_metrics_daily (
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  sent_count BIGINT NOT NULL DEFAULT 0,
  clicked_count BIGINT NOT NULL DEFAULT 0,
  watched_count BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (creator_id, day)
);

CREATE TABLE IF NOT EXISTS public.creator_follower_events_daily (
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'track_page',
  gained BIGINT NOT NULL DEFAULT 0,
  lost BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (creator_id, day, source)
);

CREATE TABLE IF NOT EXISTS public.track_thumbnail_experiments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  variant_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Variant',
  thumbnail_url TEXT,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  watch_seconds BIGINT NOT NULL DEFAULT 0,
  is_winner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (track_id, variant_id)
);

-- 3. INDEXES FOR FAST ANALYTICS QUERIES
CREATE INDEX IF NOT EXISTS idx_sessions_creator_started
  ON public.playback_sessions (creator_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_creator_visitor_day
  ON public.playback_sessions (creator_id, visitor_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_terms_creator_day
  ON public.track_search_terms_daily (creator_id, day DESC);
CREATE INDEX IF NOT EXISTS idx_external_sources_creator_day
  ON public.track_external_sources_daily (creator_id, day DESC);
CREATE INDEX IF NOT EXISTS idx_suggested_sources_creator_day
  ON public.track_suggested_sources_daily (creator_id, day DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_sources_creator_day
  ON public.track_playlist_sources_daily (creator_id, day DESC);
CREATE INDEX IF NOT EXISTS idx_device_mode_lang_creator_day
  ON public.creator_device_mode_lang_daily (creator_id, day DESC);
CREATE INDEX IF NOT EXISTS idx_retention_seg_track
  ON public.track_retention_segment_buckets (track_id, segment);

-- 4. STRICT ROW LEVEL SECURITY (Creator-only SELECT, zero direct client writes)
ALTER TABLE public.track_dislikes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_retention_segment_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_search_terms_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_external_sources_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_suggested_sources_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_playlist_sources_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_shares_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_device_mode_lang_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_notification_metrics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_follower_events_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_thumbnail_experiments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  -- Dislikes: user may only view their own dislike marker; creators NEVER see disliker identities
  DROP POLICY IF EXISTS track_dislikes_own_select ON public.track_dislikes;
  CREATE POLICY track_dislikes_own_select ON public.track_dislikes
    FOR SELECT USING (user_id = auth.uid());

  FOREACH tbl IN ARRAY ARRAY[
    'track_retention_segment_buckets',
    'track_search_terms_daily',
    'track_external_sources_daily',
    'track_suggested_sources_daily',
    'track_playlist_sources_daily',
    'track_shares_daily',
    'creator_device_mode_lang_daily',
    'creator_notification_metrics_daily',
    'creator_follower_events_daily',
    'track_thumbnail_experiments'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_creator_select ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_creator_select ON public.%I FOR SELECT USING (creator_id = auth.uid())',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- 5. PRIVATE DISLIKE TOGGLE RPC (NEVER RETURNS PUBLIC DISLIKE COUNT)
CREATE OR REPLACE FUNCTION public.rpc_toggle_dislike(
  p_track_id UUID,
  p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_creator_id UUID;
  v_exists BOOLEAN;
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
BEGIN
  SELECT creator_id INTO v_creator_id FROM public.tracks WHERE id = p_track_id;
  IF v_creator_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Track not found');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.track_dislikes WHERE track_id = p_track_id AND user_id = p_user_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.track_dislikes WHERE track_id = p_track_id AND user_id = p_user_id;
    UPDATE public.tracks
      SET dislikes_count = GREATEST(0, COALESCE(dislikes_count, 0) - 1)
      WHERE id = p_track_id;
    RETURN jsonb_build_object('ok', TRUE, 'track_id', p_track_id, 'disliked', FALSE);
  ELSE
    INSERT INTO public.track_dislikes (track_id, user_id) VALUES (p_track_id, p_user_id)
      ON CONFLICT DO NOTHING;
    UPDATE public.tracks
      SET dislikes_count = COALESCE(dislikes_count, 0) + 1
      WHERE id = p_track_id;
    INSERT INTO public.track_metrics_daily (track_id, creator_id, day, dislikes)
      VALUES (p_track_id, v_creator_id, v_today, 1)
      ON CONFLICT (track_id, day) DO UPDATE
      SET dislikes = public.track_metrics_daily.dislikes + 1;
    RETURN jsonb_build_object('ok', TRUE, 'track_id', p_track_id, 'disliked', TRUE);
  END IF;
END;
$$;

-- 6. HELPER: RESOLVE DATE RANGE BOUNDS
CREATE OR REPLACE FUNCTION public.fn_studio_resolve_date_bounds(
  p_range TEXT,
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL,
  p_published_date DATE DEFAULT NULL
)
RETURNS TABLE (start_day DATE, end_day DATE, prev_start_day DATE, prev_end_day DATE)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_span INT;
BEGIN
  IF p_range = 'custom' AND p_start IS NOT NULL AND p_end IS NOT NULL THEN
    start_day := LEAST(p_start, p_end);
    end_day := GREATEST(p_start, p_end);
  ELSIF p_range = '7d' THEN
    end_day := v_today;
    start_day := v_today - 6;
  ELSIF p_range = '90d' THEN
    end_day := v_today;
    start_day := v_today - 89;
  ELSIF p_range = '365d' THEN
    end_day := v_today;
    start_day := v_today - 364;
  ELSIF p_range = 'since_published' AND p_published_date IS NOT NULL THEN
    start_day := p_published_date;
    end_day := v_today;
  ELSIF p_range = 'lifetime' THEN
    start_day := DATE '2020-01-01';
    end_day := v_today;
  ELSE
    end_day := v_today;
    start_day := v_today - 27;
  END IF;

  v_span := GREATEST(1, (end_day - start_day) + 1);
  prev_end_day := start_day - 1;
  prev_start_day := start_day - v_span;
  RETURN NEXT;
END;
$$;

-- 7. EXTENDED TELEMETRY BATCH INGESTION RPC
CREATE OR REPLACE FUNCTION public.rpc_ingest_telemetry_batch(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_evt JSONB;
  v_type TEXT;
  v_track_id UUID;
  v_creator_id UUID;
  v_visitor_id TEXT;
  v_user_id UUID;
  v_session_id TEXT;
  v_source TEXT;
  v_country TEXT;
  v_region TEXT;
  v_city TEXT;
  v_surface TEXT;
  v_device TEXT;
  v_mode TEXT;
  v_app_lang TEXT;
  v_content_lang TEXT;
  v_referrer TEXT;
  v_query TEXT;
  v_source_track UUID;
  v_playlist_id TEXT;
  v_playlist_name TEXT;
  v_thumb_variant TEXT;
  v_watch_delta INT;
  v_duration_sec INT;
  v_position_sec INT;
  v_completed BOOLEAN;
  v_early_skip BOOLEAN;
  v_is_follower BOOLEAN;
  v_is_returning BOOLEAN;
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_minute TIMESTAMPTZ := date_trunc('minute', now());
  v_dow SMALLINT := EXTRACT(DOW FROM now() AT TIME ZONE 'UTC')::SMALLINT;
  v_hour SMALLINT := EXTRACT(HOUR FROM now() AT TIME ZONE 'UTC')::SMALLINT;
  v_bucket JSONB;
  v_b_idx SMALLINT;
  v_b_uniq INT;
  v_b_hits INT;
  v_seg TEXT;
  v_accepted INT := 0;
  v_view_qualified BOOLEAN;
  v_prev_qualified BOOLEAN;
  v_prev_watch INT;
  v_new_watch INT;
  v_threshold INT;
BEGIN
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('ok', TRUE, 'accepted', 0);
  END IF;

  FOR v_evt IN SELECT * FROM jsonb_array_elements(p_events)
  LOOP
    v_type := COALESCE(NULLIF(v_evt->>'type', ''), NULLIF(v_evt->>'event_type', ''), '');
    v_visitor_id := NULLIF(trim(COALESCE(NULLIF(v_evt->>'visitor_hash', ''), NULLIF(v_evt->>'visitor_id', ''), '')), '');
    v_user_id := NULLIF(v_evt->>'user_id', '')::UUID;
    v_session_id := NULLIF(trim(COALESCE(v_evt->>'session_id', '')), '');
    v_source := COALESCE(NULLIF(v_evt->>'traffic_source', ''), 'direct');
    v_country := COALESCE(NULLIF(v_evt->>'country_code', ''), 'XX');
    v_region := COALESCE(NULLIF(v_evt->>'region', ''), NULLIF(v_evt->>'region_name', ''), 'Unknown');
    v_city := COALESCE(NULLIF(v_evt->>'city', ''), NULLIF(v_evt->>'city_name', ''), 'Unknown');
    v_surface := COALESCE(NULLIF(v_evt->>'surface', ''), NULLIF(v_evt->>'app_surface', ''), 'web');
    v_device := COALESCE(NULLIF(v_evt->>'device_type', ''), 'desktop');
    v_mode := COALESCE(NULLIF(v_evt->>'playback_mode', ''), 'audio');
    v_app_lang := COALESCE(NULLIF(v_evt->>'app_language', ''), 'en');
    v_content_lang := COALESCE(NULLIF(v_evt->>'content_language', ''), 'ar');
    v_referrer := NULLIF(trim(COALESCE(v_evt->>'referrer_domain', '')), '');
    v_query := NULLIF(lower(trim(COALESCE(v_evt->>'search_query', ''))), '');
    v_playlist_id := NULLIF(trim(COALESCE(v_evt->>'source_playlist_id', '')), '');
    v_playlist_name := COALESCE(NULLIF(trim(COALESCE(v_evt->>'source_playlist_name', '')), ''), 'Playlist');
    v_thumb_variant := NULLIF(trim(COALESCE(v_evt->>'thumbnail_variant_id', '')), '');

    BEGIN
      v_track_id := NULLIF(v_evt->>'track_id', '')::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_track_id := NULL;
    END;

    BEGIN
      v_source_track := NULLIF(v_evt->>'source_track_id', '')::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_source_track := NULL;
    END;

    -- Notification events can be creator-scoped without a track_id
    IF v_type = 'notification_event' THEN
      BEGIN
        v_creator_id := NULLIF(v_evt->>'creator_id', '')::UUID;
      EXCEPTION WHEN OTHERS THEN
        v_creator_id := NULL;
      END;
      IF v_creator_id IS NULL AND v_track_id IS NOT NULL THEN
        SELECT creator_id INTO v_creator_id FROM public.tracks WHERE id = v_track_id;
      END IF;
      IF v_creator_id IS NOT NULL THEN
        INSERT INTO public.creator_notification_metrics_daily (creator_id, day, sent_count, clicked_count, watched_count)
        VALUES (
          v_creator_id,
          v_today,
          CASE WHEN COALESCE(v_evt->>'action', '') = 'sent' THEN 1 ELSE 0 END,
          CASE WHEN COALESCE(v_evt->>'action', '') = 'clicked' THEN 1 ELSE 0 END,
          CASE WHEN COALESCE(v_evt->>'action', '') = 'watched' THEN 1 ELSE 0 END
        )
        ON CONFLICT (creator_id, day) DO UPDATE SET
          sent_count = public.creator_notification_metrics_daily.sent_count + EXCLUDED.sent_count,
          clicked_count = public.creator_notification_metrics_daily.clicked_count + EXCLUDED.clicked_count,
          watched_count = public.creator_notification_metrics_daily.watched_count + EXCLUDED.watched_count;
        v_accepted := v_accepted + 1;
      END IF;
      CONTINUE;
    END IF;

    IF v_track_id IS NULL THEN
      CONTINUE;
    END IF;

    SELECT creator_id, COALESCE(duration_sec, 0)
      INTO v_creator_id, v_duration_sec
      FROM public.tracks
      WHERE id = v_track_id;

    IF v_creator_id IS NULL THEN
      CONTINUE;
    END IF;

    IF COALESCE((v_evt->>'track_duration_seconds')::INT, 0) > 0 THEN
      v_duration_sec := (v_evt->>'track_duration_seconds')::INT;
    END IF;

    IF v_type = 'impression' THEN
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, impressions)
        VALUES (v_track_id, v_creator_id, v_today, 1)
        ON CONFLICT (track_id, day) DO UPDATE SET impressions = public.track_metrics_daily.impressions + 1;

      INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, impressions)
        VALUES (v_track_id, v_creator_id, v_today, v_source, 1)
        ON CONFLICT (track_id, day, source) DO UPDATE SET impressions = public.track_traffic_daily.impressions + 1;

      IF v_query IS NOT NULL THEN
        INSERT INTO public.track_search_terms_daily (track_id, creator_id, day, query, impressions)
          VALUES (v_track_id, v_creator_id, v_today, left(v_query, 120), 1)
          ON CONFLICT (track_id, day, query) DO UPDATE SET impressions = public.track_search_terms_daily.impressions + 1;
      END IF;

      IF v_thumb_variant IS NOT NULL THEN
        INSERT INTO public.track_thumbnail_experiments (track_id, creator_id, variant_id, impressions)
          VALUES (v_track_id, v_creator_id, left(v_thumb_variant, 64), 1)
          ON CONFLICT (track_id, variant_id) DO UPDATE SET impressions = public.track_thumbnail_experiments.impressions + 1;
      END IF;
      v_accepted := v_accepted + 1;

    ELSIF v_type IN ('click', 'impression_click') THEN
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, clicks)
        VALUES (v_track_id, v_creator_id, v_today, 1)
        ON CONFLICT (track_id, day) DO UPDATE SET clicks = public.track_metrics_daily.clicks + 1;

      INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, clicks)
        VALUES (v_track_id, v_creator_id, v_today, v_source, 1)
        ON CONFLICT (track_id, day, source) DO UPDATE SET clicks = public.track_traffic_daily.clicks + 1;

      IF v_thumb_variant IS NOT NULL THEN
        INSERT INTO public.track_thumbnail_experiments (track_id, creator_id, variant_id, clicks)
          VALUES (v_track_id, v_creator_id, left(v_thumb_variant, 64), 1)
          ON CONFLICT (track_id, variant_id) DO UPDATE SET clicks = public.track_thumbnail_experiments.clicks + 1;
      END IF;
      v_accepted := v_accepted + 1;

    ELSIF v_type = 'playback_start' AND v_session_id IS NOT NULL THEN
      v_is_follower := FALSE;
      IF v_user_id IS NOT NULL THEN
        SELECT EXISTS(
          SELECT 1 FROM public.creator_follows WHERE creator_id = v_creator_id AND follower_id = v_user_id
        ) INTO v_is_follower;
      END IF;

      v_is_returning := EXISTS(
        SELECT 1 FROM public.playback_sessions
        WHERE creator_id = v_creator_id
          AND visitor_id = COALESCE(v_visitor_id, '')
          AND started_at < now() - INTERVAL '1 hour'
      );

      INSERT INTO public.playback_sessions (
        session_id, track_id, creator_id, user_id, visitor_id,
        traffic_source, referrer_domain, country_code, region_name, city_name,
        app_surface, device_type, app_language, content_language,
        playback_mode, is_follower, is_returning,
        search_query, source_track_id, source_playlist_id, thumbnail_variant_id,
        started_at, last_heartbeat_at
      ) VALUES (
        v_session_id, v_track_id, v_creator_id, v_user_id, COALESCE(v_visitor_id, v_session_id),
        v_source, v_referrer, v_country, v_region, v_city,
        v_surface, v_device, v_app_lang, v_content_lang,
        v_mode, v_is_follower, v_is_returning,
        left(v_query, 120), v_source_track, left(v_playlist_id, 80), left(v_thumb_variant, 64),
        now(), now()
      )
      ON CONFLICT (session_id) DO UPDATE SET
        last_heartbeat_at = now(),
        playback_mode = EXCLUDED.playback_mode;

      v_accepted := v_accepted + 1;

    ELSIF v_type = 'playback_heartbeat' AND v_session_id IS NOT NULL THEN
      v_watch_delta := LEAST(30, GREATEST(0, COALESCE((v_evt->>'delta_seconds')::INT, (v_evt->>'watch_delta_seconds')::INT, 0)));
      v_position_sec := GREATEST(0, COALESCE((v_evt->>'position_seconds')::INT, 0));
      v_completed := COALESCE((v_evt->>'is_completed')::BOOLEAN, (v_evt->>'completed')::BOOLEAN, FALSE)
        OR (v_duration_sec > 0 AND v_position_sec >= FLOOR(v_duration_sec * 0.90));
      v_early_skip := COALESCE((v_evt->>'early_skip')::BOOLEAN, FALSE);

      SELECT
        COALESCE(view_qualified, FALSE),
        COALESCE(watch_seconds, 0),
        COALESCE(traffic_source, v_source),
        COALESCE(country_code, v_country),
        COALESCE(city_name, v_city),
        COALESCE(app_surface, v_surface),
        COALESCE(device_type, v_device),
        COALESCE(playback_mode, v_mode),
        COALESCE(app_language, v_app_lang),
        COALESCE(content_language, v_content_lang),
        search_query,
        referrer_domain,
        source_track_id,
        source_playlist_id,
        thumbnail_variant_id
      INTO
        v_prev_qualified, v_prev_watch, v_source, v_country, v_city,
        v_surface, v_device, v_mode, v_app_lang, v_content_lang,
        v_query, v_referrer, v_source_track, v_playlist_id, v_thumb_variant
      FROM public.playback_sessions
      WHERE session_id = v_session_id;

      IF NOT FOUND THEN
        v_prev_qualified := FALSE;
        v_prev_watch := 0;
        INSERT INTO public.playback_sessions (
          session_id, track_id, creator_id, user_id, visitor_id,
          traffic_source, country_code, region_name, city_name,
          app_surface, device_type, app_language, content_language, playback_mode,
          watch_seconds, max_position_seconds, started_at, last_heartbeat_at
        ) VALUES (
          v_session_id, v_track_id, v_creator_id, v_user_id, COALESCE(v_visitor_id, v_session_id),
          v_source, v_country, v_region, v_city,
          v_surface, v_device, v_app_lang, v_content_lang, v_mode,
          0, v_position_sec, now(), now()
        ) ON CONFLICT (session_id) DO NOTHING;
      END IF;

      v_new_watch := v_prev_watch + v_watch_delta;
      v_threshold := CASE
        WHEN v_duration_sec > 0 AND v_duration_sec <= 60 THEN 3
        WHEN v_duration_sec > 0 AND v_duration_sec < 30 THEN GREATEST(3, FLOOR(v_duration_sec * 0.5))
        ELSE 10
      END;
      v_view_qualified := v_prev_qualified OR (v_new_watch >= v_threshold);

      UPDATE public.playback_sessions SET
        watch_seconds = v_new_watch,
        max_position_seconds = GREATEST(COALESCE(max_position_seconds, 0), v_position_sec),
        view_qualified = v_view_qualified,
        completed = COALESCE(completed, FALSE) OR v_completed,
        early_skip = COALESCE(early_skip, FALSE) OR v_early_skip,
        playback_mode = v_mode,
        last_heartbeat_at = now()
      WHERE session_id = v_session_id;

      -- Daily watch seconds + view qualification + completion + early skip
      INSERT INTO public.track_metrics_daily (
        track_id, creator_id, day, views, watch_seconds, completed_views, early_skips
      ) VALUES (
        v_track_id,
        v_creator_id,
        v_today,
        CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END,
        v_watch_delta,
        CASE WHEN v_completed THEN 1 ELSE 0 END,
        CASE WHEN v_early_skip THEN 1 ELSE 0 END
      )
      ON CONFLICT (track_id, day) DO UPDATE SET
        views = public.track_metrics_daily.views + EXCLUDED.views,
        watch_seconds = public.track_metrics_daily.watch_seconds + EXCLUDED.watch_seconds,
        completed_views = public.track_metrics_daily.completed_views + EXCLUDED.completed_views,
        early_skips = public.track_metrics_daily.early_skips + EXCLUDED.early_skips;

      IF NOT v_prev_qualified AND v_view_qualified THEN
        UPDATE public.tracks SET views_count = COALESCE(views_count, 0) + 1 WHERE id = v_track_id;

        INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_minute, 1, v_watch_delta)
          ON CONFLICT (track_id, minute_bucket) DO UPDATE SET
            views = public.track_metrics_minutely.views + 1,
            watch_seconds = public.track_metrics_minutely.watch_seconds + EXCLUDED.watch_seconds;

        INSERT INTO public.creator_audience_hourly_heatmap (creator_id, day_of_week_utc, hour_utc, sessions_count)
          VALUES (v_creator_id, v_dow, v_hour, 1)
          ON CONFLICT (creator_id, day_of_week_utc, hour_utc) DO UPDATE SET
            sessions_count = public.creator_audience_hourly_heatmap.sessions_count + 1;
      ELSIF v_watch_delta > 0 THEN
        INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_minute, 0, v_watch_delta)
          ON CONFLICT (track_id, minute_bucket) DO UPDATE SET
            watch_seconds = public.track_metrics_minutely.watch_seconds + EXCLUDED.watch_seconds;
      END IF;

      -- Traffic, Geo, Device/Mode/Lang, Search, External, Suggested, Playlist, Thumbnail watch time
      INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, views, watch_seconds)
        VALUES (
          v_track_id, v_creator_id, v_today, v_source,
          CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END,
          v_watch_delta
        )
        ON CONFLICT (track_id, day, source) DO UPDATE SET
          views = public.track_traffic_daily.views + EXCLUDED.views,
          watch_seconds = public.track_traffic_daily.watch_seconds + EXCLUDED.watch_seconds;

      INSERT INTO public.track_geo_daily (track_id, creator_id, day, country_code, city_name, views, watch_seconds)
        VALUES (
          v_track_id, v_creator_id, v_today, v_country, v_city,
          CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END,
          v_watch_delta
        )
        ON CONFLICT (track_id, day, country_code, city_name) DO UPDATE SET
          views = public.track_geo_daily.views + EXCLUDED.views,
          watch_seconds = public.track_geo_daily.watch_seconds + EXCLUDED.watch_seconds;

      INSERT INTO public.creator_device_mode_lang_daily (
        track_id, creator_id, day, app_surface, device_type, playback_mode, app_language, content_language, views, watch_seconds
      ) VALUES (
        v_track_id, v_creator_id, v_today, v_surface, v_device, v_mode, v_app_lang, v_content_lang,
        CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END,
        v_watch_delta
      )
      ON CONFLICT (track_id, day, app_surface, device_type, playback_mode, app_language, content_language) DO UPDATE SET
        views = public.creator_device_mode_lang_daily.views + EXCLUDED.views,
        watch_seconds = public.creator_device_mode_lang_daily.watch_seconds + EXCLUDED.watch_seconds;

      IF v_query IS NOT NULL THEN
        INSERT INTO public.track_search_terms_daily (track_id, creator_id, day, query, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_today, left(v_query, 120), CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END, v_watch_delta)
          ON CONFLICT (track_id, day, query) DO UPDATE SET
            views = public.track_search_terms_daily.views + EXCLUDED.views,
            watch_seconds = public.track_search_terms_daily.watch_seconds + EXCLUDED.watch_seconds;
      END IF;

      IF v_referrer IS NOT NULL THEN
        INSERT INTO public.track_external_sources_daily (track_id, creator_id, day, source_name, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_today, left(v_referrer, 120), CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END, v_watch_delta)
          ON CONFLICT (track_id, day, source_name) DO UPDATE SET
            views = public.track_external_sources_daily.views + EXCLUDED.views,
            watch_seconds = public.track_external_sources_daily.watch_seconds + EXCLUDED.watch_seconds;
      END IF;

      IF v_source_track IS NOT NULL AND v_source_track <> v_track_id THEN
        INSERT INTO public.track_suggested_sources_daily (track_id, creator_id, day, source_track_id, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_today, v_source_track, CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END, v_watch_delta)
          ON CONFLICT (track_id, day, source_track_id) DO UPDATE SET
            views = public.track_suggested_sources_daily.views + EXCLUDED.views,
            watch_seconds = public.track_suggested_sources_daily.watch_seconds + EXCLUDED.watch_seconds;
      END IF;

      IF v_playlist_id IS NOT NULL THEN
        INSERT INTO public.track_playlist_sources_daily (track_id, creator_id, day, playlist_id, playlist_name, views, watch_seconds)
          VALUES (v_track_id, v_creator_id, v_today, left(v_playlist_id, 80), left(v_playlist_name, 120), CASE WHEN (NOT v_prev_qualified AND v_view_qualified) THEN 1 ELSE 0 END, v_watch_delta)
          ON CONFLICT (track_id, day, playlist_id) DO UPDATE SET
            views = public.track_playlist_sources_daily.views + EXCLUDED.views,
            watch_seconds = public.track_playlist_sources_daily.watch_seconds + EXCLUDED.watch_seconds;
      END IF;

      IF v_thumb_variant IS NOT NULL AND v_watch_delta > 0 THEN
        UPDATE public.track_thumbnail_experiments
          SET watch_seconds = watch_seconds + v_watch_delta
          WHERE track_id = v_track_id AND variant_id = left(v_thumb_variant, 64);
      END IF;

      v_accepted := v_accepted + 1;

    ELSIF v_type = 'retention_buckets' AND (jsonb_typeof(v_evt->'buckets') = 'array' OR jsonb_typeof(v_evt->'replay_buckets') = 'array') THEN
      -- Determine session segments for segmented retention overlay
      SELECT COALESCE(is_follower, FALSE), COALESCE(is_returning, FALSE)
        INTO v_is_follower, v_is_returning
        FROM public.playback_sessions
        WHERE session_id = v_session_id;

      IF jsonb_typeof(v_evt->'buckets') = 'array' THEN
        FOR v_bucket IN SELECT * FROM jsonb_array_elements(v_evt->'buckets')
        LOOP
          IF jsonb_typeof(v_bucket) = 'object' THEN
            v_b_idx := COALESCE((v_bucket->>'bucket')::SMALLINT, -1);
            v_b_uniq := LEAST(1, GREATEST(0, COALESCE((v_bucket->>'unique_reached')::INT, 0)));
            v_b_hits := LEAST(10, GREATEST(1, COALESCE((v_bucket->>'hits')::INT, 1)));
          ELSE
            v_b_idx := COALESCE((v_bucket #>> '{}')::SMALLINT, -1);
            v_b_uniq := 1;
            v_b_hits := 1;
          END IF;
          IF v_b_idx >= 0 AND v_b_idx <= 99 THEN
            INSERT INTO public.track_retention_buckets (track_id, bucket_index, unique_reached_count, total_hits_count)
              VALUES (v_track_id, v_b_idx, v_b_uniq, v_b_hits)
              ON CONFLICT (track_id, bucket_index) DO UPDATE SET
                unique_reached_count = public.track_retention_buckets.unique_reached_count + EXCLUDED.unique_reached_count,
                total_hits_count = public.track_retention_buckets.total_hits_count + EXCLUDED.total_hits_count;

            FOREACH v_seg IN ARRAY ARRAY[
              'all',
              CASE WHEN COALESCE(v_is_follower, FALSE) THEN 'follower' ELSE 'non_follower' END,
              CASE WHEN COALESCE(v_is_returning, FALSE) THEN 'returning' ELSE 'new' END
            ]
            LOOP
              INSERT INTO public.track_retention_segment_buckets (track_id, creator_id, segment, bucket_index, unique_reached_count, total_hits_count)
                VALUES (v_track_id, v_creator_id, v_seg, v_b_idx, v_b_uniq, v_b_hits)
                ON CONFLICT (track_id, segment, bucket_index) DO UPDATE SET
                  unique_reached_count = public.track_retention_segment_buckets.unique_reached_count + EXCLUDED.unique_reached_count,
                  total_hits_count = public.track_retention_segment_buckets.total_hits_count + EXCLUDED.total_hits_count,
                  updated_at = now();
            END LOOP;
          END IF;
        END LOOP;
      END IF;

      IF jsonb_typeof(v_evt->'replay_buckets') = 'array' THEN
        FOR v_bucket IN SELECT * FROM jsonb_array_elements(v_evt->'replay_buckets')
        LOOP
          v_b_idx := COALESCE((v_bucket #>> '{}')::SMALLINT, -1);
          IF v_b_idx >= 0 AND v_b_idx <= 99 THEN
            INSERT INTO public.track_retention_buckets (track_id, bucket_index, unique_reached_count, total_hits_count)
              VALUES (v_track_id, v_b_idx, 0, 1)
              ON CONFLICT (track_id, bucket_index) DO UPDATE SET
                total_hits_count = public.track_retention_buckets.total_hits_count + 1;
          END IF;
        END LOOP;
      END IF;
      v_accepted := v_accepted + 1;

    ELSIF v_type = 'share' THEN
      UPDATE public.tracks SET shares_count = COALESCE(shares_count, 0) + 1 WHERE id = v_track_id;
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, shares)
        VALUES (v_track_id, v_creator_id, v_today, 1)
        ON CONFLICT (track_id, day) DO UPDATE SET shares = public.track_metrics_daily.shares + 1;
      INSERT INTO public.track_shares_daily (track_id, creator_id, day, channel, shares)
        VALUES (v_track_id, v_creator_id, v_today, COALESCE(NULLIF(v_evt->>'share_channel', ''), 'copy_link'), 1)
        ON CONFLICT (track_id, day, channel) DO UPDATE SET shares = public.track_shares_daily.shares + 1;
      v_accepted := v_accepted + 1;

    ELSIF v_type = 'playlist_add' THEN
      UPDATE public.tracks SET playlist_adds_count = COALESCE(playlist_adds_count, 0) + 1 WHERE id = v_track_id;
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, playlist_adds)
        VALUES (v_track_id, v_creator_id, v_today, 1)
        ON CONFLICT (track_id, day) DO UPDATE SET playlist_adds = public.track_metrics_daily.playlist_adds + 1;
      v_accepted := v_accepted + 1;

    ELSIF v_type = 'offline_download' THEN
      UPDATE public.tracks SET offline_downloads_count = COALESCE(offline_downloads_count, 0) + 1 WHERE id = v_track_id;
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, offline_downloads)
        VALUES (v_track_id, v_creator_id, v_today, 1)
        ON CONFLICT (track_id, day) DO UPDATE SET offline_downloads = public.track_metrics_daily.offline_downloads + 1;
      v_accepted := v_accepted + 1;

    ELSIF v_type IN ('clip_impression', 'clip_view', 'clip_swipe', 'clip_loop', 'clip_full_click', 'clip_export') THEN
      INSERT INTO public.track_metrics_daily (
        track_id, creator_id, day,
        clips_shown, clips_viewed, clips_stayed, clips_swiped, clips_loops, clips_full_clicks, clips_exports
      ) VALUES (
        v_track_id, v_creator_id, v_today,
        CASE WHEN v_type = 'clip_impression' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_view' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_view' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_swipe' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_loop' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_full_click' THEN 1 ELSE 0 END,
        CASE WHEN v_type = 'clip_export' THEN 1 ELSE 0 END
      )
      ON CONFLICT (track_id, day) DO UPDATE SET
        clips_shown = public.track_metrics_daily.clips_shown + EXCLUDED.clips_shown,
        clips_viewed = public.track_metrics_daily.clips_viewed + EXCLUDED.clips_viewed,
        clips_stayed = public.track_metrics_daily.clips_stayed + EXCLUDED.clips_stayed,
        clips_swiped = public.track_metrics_daily.clips_swiped + EXCLUDED.clips_swiped,
        clips_loops = public.track_metrics_daily.clips_loops + EXCLUDED.clips_loops,
        clips_full_clicks = public.track_metrics_daily.clips_full_clicks + EXCLUDED.clips_full_clicks,
        clips_exports = public.track_metrics_daily.clips_exports + EXCLUDED.clips_exports;
      v_accepted := v_accepted + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', TRUE, 'accepted', v_accepted);
END;
$$;

-- 8. LATEST UPLOAD "1 OF 10" BENCHMARK RPC
CREATE OR REPLACE FUNCTION public.rpc_get_latest_track_benchmark(p_creator_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_latest RECORD;
  v_elapsed_days INT;
  v_prev_views BIGINT[];
  v_prev_ctrs NUMERIC[];
  v_prev_durs NUMERIC[];
  v_rank INT := 1;
  v_total_peers INT := 0;
  v_latest_views BIGINT := 0;
  v_latest_impressions BIGINT := 0;
  v_latest_clicks BIGINT := 0;
  v_latest_watch BIGINT := 0;
  v_latest_ctr NUMERIC := 0;
  v_latest_dur NUMERIC := 0;
  v_rec RECORD;
BEGIN
  SELECT id, title, cover_url, created_at, COALESCE(duration_sec, 0) AS duration_sec
    INTO v_latest
    FROM public.tracks
    WHERE creator_id = p_creator_id
    ORDER BY created_at DESC
    LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_elapsed_days := GREATEST(1, LEAST(90, EXTRACT(DAY FROM (now() - v_latest.created_at))::INT + 1));

  SELECT
    COALESCE(SUM(views), 0),
    COALESCE(SUM(impressions), 0),
    COALESCE(SUM(clicks), 0),
    COALESCE(SUM(watch_seconds), 0)
  INTO v_latest_views, v_latest_impressions, v_latest_clicks, v_latest_watch
  FROM public.track_metrics_daily
  WHERE track_id = v_latest.id
    AND day <= (v_latest.created_at AT TIME ZONE 'UTC')::DATE + v_elapsed_days;

  v_latest_ctr := CASE WHEN v_latest_impressions > 0 THEN ROUND((v_latest_clicks::NUMERIC / v_latest_impressions) * 100, 2) ELSE 0 END;
  v_latest_dur := CASE WHEN v_latest_views > 0 THEN ROUND(v_latest_watch::NUMERIC / v_latest_views, 0) ELSE 0 END;

  v_prev_views := ARRAY[]::BIGINT[];
  v_prev_ctrs := ARRAY[]::NUMERIC[];
  v_prev_durs := ARRAY[]::NUMERIC[];

  FOR v_rec IN
    SELECT
      t.id,
      COALESCE(SUM(d.views), 0) AS v,
      COALESCE(SUM(d.impressions), 0) AS imp,
      COALESCE(SUM(d.clicks), 0) AS clk,
      COALESCE(SUM(d.watch_seconds), 0) AS ws
    FROM public.tracks t
    LEFT JOIN public.track_metrics_daily d
      ON d.track_id = t.id
     AND d.day <= (t.created_at AT TIME ZONE 'UTC')::DATE + v_elapsed_days
    WHERE t.creator_id = p_creator_id AND t.id <> v_latest.id
    GROUP BY t.id, t.created_at
    ORDER BY t.created_at DESC
    LIMIT 9
  LOOP
    v_total_peers := v_total_peers + 1;
    v_prev_views := array_append(v_prev_views, v_rec.v);
    v_prev_ctrs := array_append(v_prev_ctrs, CASE WHEN v_rec.imp > 0 THEN ROUND((v_rec.clk::NUMERIC / v_rec.imp) * 100, 2) ELSE 0 END);
    v_prev_durs := array_append(v_prev_durs, CASE WHEN v_rec.v > 0 THEN ROUND(v_rec.ws::NUMERIC / v_rec.v, 0) ELSE 0 END);
    IF v_rec.v > v_latest_views THEN
      v_rank := v_rank + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'track_id', v_latest.id,
    'title', v_latest.title,
    'cover_url', v_latest.cover_url,
    'published_at', v_latest.created_at,
    'elapsed_days', v_elapsed_days,
    'rank_of_10', v_rank,
    'cohort_size', v_total_peers + 1,
    'views', v_latest_views,
    'ctr_pct', v_latest_ctr,
    'avg_duration_sec', v_latest_dur,
    'typical_views_min', COALESCE((SELECT MIN(x) FROM unnest(v_prev_views) x), 0),
    'typical_views_max', COALESCE((SELECT MAX(x) FROM unnest(v_prev_views) x), v_latest_views),
    'typical_ctr_min', COALESCE((SELECT MIN(x) FROM unnest(v_prev_ctrs) x), 0),
    'typical_ctr_max', COALESCE((SELECT MAX(x) FROM unnest(v_prev_ctrs) x), v_latest_ctr),
    'typical_duration_min', COALESCE((SELECT MIN(x) FROM unnest(v_prev_durs) x), 0),
    'typical_duration_max', COALESCE((SELECT MAX(x) FROM unnest(v_prev_durs) x), v_latest_dur)
  );
END;
$$;

-- 9. STUDIO OVERVIEW RPC (Extended with Streams/Listener, Completion, Early Skip, Latest Benchmark, Live Top Source/Countries)
CREATE OR REPLACE FUNCTION public.rpc_get_studio_overview(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_prev_start DATE;
  v_prev_end DATE;
  v_cur RECORD;
  v_prev RECORD;
  v_unique_cur BIGINT := 0;
  v_unique_prev BIGINT := 0;
  v_followers_total BIGINT := 0;
  v_concurrent BIGINT := 0;
  v_daily JSONB;
  v_prev_daily JSONB;
  v_top_tracks JSONB;
  v_last_60m JSONB;
  v_last_48h JSONB;
  v_top_live JSONB;
  v_live_source TEXT;
  v_live_countries JSONB;
  v_format_summary JSONB;
  v_benchmark JSONB;
BEGIN
  SELECT start_day, end_day, prev_start_day, prev_end_day
    INTO v_start, v_end, v_prev_start, v_prev_end
    FROM public.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  SELECT
    COALESCE(SUM(views), 0) AS views,
    COALESCE(SUM(watch_seconds), 0) AS watch_seconds,
    COALESCE(SUM(impressions), 0) AS impressions,
    COALESCE(SUM(clicks), 0) AS clicks,
    COALESCE(SUM(likes), 0) AS likes,
    COALESCE(SUM(dislikes), 0) AS dislikes,
    COALESCE(SUM(saves), 0) AS saves,
    COALESCE(SUM(shares), 0) AS shares,
    COALESCE(SUM(comments), 0) AS comments,
    COALESCE(SUM(followers_gained), 0) AS followers_gained,
    COALESCE(SUM(followers_lost), 0) AS followers_lost,
    COALESCE(SUM(completed_views), 0) AS completed_views,
    COALESCE(SUM(early_skips), 0) AS early_skips,
    COALESCE(SUM(playlist_adds), 0) AS playlist_adds,
    COALESCE(SUM(offline_downloads), 0) AS offline_downloads
  INTO v_cur
  FROM public.track_metrics_daily
  WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end;

  SELECT
    COALESCE(SUM(views), 0) AS views,
    COALESCE(SUM(watch_seconds), 0) AS watch_seconds,
    COALESCE(SUM(impressions), 0) AS impressions,
    COALESCE(SUM(clicks), 0) AS clicks,
    COALESCE(SUM(followers_gained), 0) AS followers_gained,
    COALESCE(SUM(followers_lost), 0) AS followers_lost
  INTO v_prev
  FROM public.track_metrics_daily
  WHERE creator_id = p_creator_id AND day BETWEEN v_prev_start AND v_prev_end;

  SELECT COUNT(DISTINCT visitor_id) INTO v_unique_cur
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end;

  SELECT COUNT(DISTINCT visitor_id) INTO v_unique_prev
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_prev_start AND v_prev_end;

  SELECT COUNT(*) INTO v_followers_total FROM public.creator_follows WHERE creator_id = p_creator_id;
  SELECT COUNT(DISTINCT session_id) INTO v_concurrent
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id AND last_heartbeat_at > now() - INTERVAL '90 seconds';

  SELECT COALESCE(jsonb_agg(row_to_json(q) ORDER BY q.date), '[]'::JSONB) INTO v_daily
  FROM (
    SELECT
      gs::DATE AS date,
      COALESCE(SUM(d.views), 0) AS views,
      COALESCE(SUM(d.watch_seconds), 0) AS watch_seconds,
      COALESCE(SUM(d.impressions), 0) AS impressions,
      COALESCE(SUM(d.clicks), 0) AS clicks,
      COALESCE(SUM(d.likes), 0) AS likes,
      COALESCE(SUM(d.saves), 0) AS saves,
      COALESCE(SUM(d.shares), 0) AS shares,
      COALESCE(SUM(d.followers_gained), 0) AS followers_gained,
      COALESCE(SUM(d.completed_views), 0) AS completed_views
    FROM generate_series(v_start, v_end, INTERVAL '1 day') gs
    LEFT JOIN public.track_metrics_daily d
      ON d.creator_id = p_creator_id AND d.day = gs::DATE
    GROUP BY gs::DATE
  ) q;

  SELECT COALESCE(jsonb_agg(row_to_json(q) ORDER BY q.date), '[]'::JSONB) INTO v_prev_daily
  FROM (
    SELECT
      gs::DATE AS date,
      COALESCE(SUM(d.views), 0) AS views,
      COALESCE(SUM(d.watch_seconds), 0) AS watch_seconds,
      COALESCE(SUM(d.impressions), 0) AS impressions,
      COALESCE(SUM(d.clicks), 0) AS clicks,
      COALESCE(SUM(d.followers_gained), 0) AS followers_gained
    FROM generate_series(v_prev_start, v_prev_end, INTERVAL '1 day') gs
    LEFT JOIN public.track_metrics_daily d
      ON d.creator_id = p_creator_id AND d.day = gs::DATE
    GROUP BY gs::DATE
  ) q;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::JSONB) INTO v_top_tracks
  FROM (
    SELECT
      tr.id,
      tr.title,
      tr.cover_url,
      COALESCE(tr.content_format, 'audio') AS content_format,
      COALESCE(tr.duration_sec, 0) AS duration_sec,
      COALESCE(SUM(d.views), 0) AS views,
      COALESCE(SUM(d.watch_seconds), 0) AS watch_seconds,
      COALESCE(SUM(d.impressions), 0) AS impressions,
      COALESCE(SUM(d.clicks), 0) AS clicks,
      COALESCE(SUM(d.likes), 0) AS likes,
      COALESCE(SUM(d.dislikes), 0) AS dislikes,
      COALESCE(SUM(d.saves), 0) AS saves,
      COALESCE(SUM(d.shares), 0) AS shares,
      COALESCE(SUM(d.playlist_adds), 0) AS playlist_adds,
      COALESCE(SUM(d.offline_downloads), 0) AS offline_downloads,
      COALESCE(SUM(d.followers_gained), 0) AS followers_gained,
      COALESCE(SUM(d.followers_lost), 0) AS followers_lost,
      CASE
        WHEN COALESCE(SUM(d.views), 0) > 0 AND COALESCE(tr.duration_sec, 0) > 0
        THEN LEAST(100, ROUND(((SUM(d.watch_seconds)::NUMERIC / SUM(d.views)) / tr.duration_sec) * 100, 1))
        ELSE 0
      END AS avg_retention_pct,
      CASE
        WHEN COALESCE(SUM(d.views), 0) > 0
        THEN ROUND((SUM(d.completed_views)::NUMERIC / SUM(d.views)) * 100, 1)
        ELSE 0
      END AS completion_rate_pct
    FROM public.tracks tr
    LEFT JOIN public.track_metrics_daily d
      ON d.track_id = tr.id AND d.day BETWEEN v_start AND v_end
    WHERE tr.creator_id = p_creator_id
    GROUP BY tr.id
    ORDER BY COALESCE(SUM(d.views), 0) DESC, tr.created_at DESC
    LIMIT 25
  ) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', b.bucket, 'views', b.views) ORDER BY b.bucket), '[]'::JSONB) INTO v_last_60m
  FROM (
    SELECT gs AS bucket, COALESCE(SUM(m.views), 0) AS views
    FROM generate_series(date_trunc('minute', now()) - INTERVAL '59 minutes', date_trunc('minute', now()), INTERVAL '1 minute') gs
    LEFT JOIN public.track_metrics_minutely m
      ON m.creator_id = p_creator_id AND m.minute_bucket = gs
    GROUP BY gs
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', b.bucket, 'views', b.views) ORDER BY b.bucket), '[]'::JSONB) INTO v_last_48h
  FROM (
    SELECT gs AS bucket, COALESCE(SUM(m.views), 0) AS views
    FROM generate_series(date_trunc('hour', now()) - INTERVAL '47 hours', date_trunc('hour', now()), INTERVAL '1 hour') gs
    LEFT JOIN public.track_metrics_minutely m
      ON m.creator_id = p_creator_id AND date_trunc('hour', m.minute_bucket) = gs
    GROUP BY gs
  ) b;

  SELECT COALESCE(jsonb_agg(row_to_json(lt)), '[]'::JSONB) INTO v_top_live
  FROM (
    SELECT
      tr.id AS track_id,
      tr.title,
      tr.cover_url,
      COALESCE(SUM(m.views) FILTER (WHERE m.minute_bucket >= now() - INTERVAL '60 minutes'), 0) AS views_60m,
      COALESCE(SUM(m.views), 0) AS views_48h
    FROM public.track_metrics_minutely m
    JOIN public.tracks tr ON tr.id = m.track_id
    WHERE m.creator_id = p_creator_id AND m.minute_bucket >= now() - INTERVAL '48 hours'
    GROUP BY tr.id, tr.title, tr.cover_url
    ORDER BY views_48h DESC
    LIMIT 8
  ) lt;

  SELECT traffic_source INTO v_live_source
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id AND last_heartbeat_at >= now() - INTERVAL '60 minutes'
    GROUP BY traffic_source
    ORDER BY COUNT(*) DESC
    LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('country_code', c.country_code, 'listeners', c.cnt)), '[]'::JSONB) INTO v_live_countries
  FROM (
    SELECT COALESCE(country_code, 'XX') AS country_code, COUNT(DISTINCT session_id) AS cnt
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id AND last_heartbeat_at >= now() - INTERVAL '60 minutes'
    GROUP BY country_code
    ORDER BY cnt DESC
    LIMIT 5
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(fs)), '[]'::JSONB) INTO v_format_summary
  FROM (
    SELECT
      COALESCE(tr.content_format, 'audio') AS format,
      COUNT(DISTINCT tr.id) AS items_count,
      COALESCE(SUM(d.views), 0) AS views,
      COALESCE(SUM(d.watch_seconds), 0) AS watch_seconds,
      COALESCE(SUM(d.impressions), 0) AS impressions,
      COALESCE(SUM(d.clicks), 0) AS clicks
    FROM public.tracks tr
    LEFT JOIN public.track_metrics_daily d
      ON d.track_id = tr.id AND d.day BETWEEN v_start AND v_end
    WHERE tr.creator_id = p_creator_id
    GROUP BY COALESCE(tr.content_format, 'audio')
    ORDER BY views DESC
  ) fs;

  v_benchmark := public.rpc_get_latest_track_benchmark(p_creator_id);

  RETURN jsonb_build_object(
    'range', p_range,
    'kpis', jsonb_build_object(
      'views', v_cur.views,
      'prev_views', v_prev.views,
      'unique_listeners', v_unique_cur,
      'prev_unique_listeners', v_unique_prev,
      'streams_per_listener', CASE WHEN v_unique_cur > 0 THEN ROUND(v_cur.views::NUMERIC / v_unique_cur, 2) ELSE 0 END,
      'watch_seconds', v_cur.watch_seconds,
      'prev_watch_seconds', v_prev.watch_seconds,
      'avg_view_duration_sec', CASE WHEN v_cur.views > 0 THEN ROUND(v_cur.watch_seconds::NUMERIC / v_cur.views, 0) ELSE 0 END,
      'completion_rate_pct', CASE WHEN v_cur.views > 0 THEN LEAST(100, ROUND((v_cur.completed_views::NUMERIC / v_cur.views) * 100, 1)) ELSE 0 END,
      'early_skip_rate_pct', CASE WHEN v_cur.views > 0 THEN LEAST(100, ROUND((v_cur.early_skips::NUMERIC / v_cur.views) * 100, 1)) ELSE 0 END,
      'impressions', v_cur.impressions,
      'clicks', v_cur.clicks,
      'ctr_pct', CASE WHEN v_cur.impressions > 0 THEN ROUND((v_cur.clicks::NUMERIC / v_cur.impressions) * 100, 2) ELSE 0 END,
      'followers_net', v_cur.followers_gained - v_cur.followers_lost,
      'prev_followers_net', v_prev.followers_gained - v_prev.followers_lost,
      'followers_gained', v_cur.followers_gained,
      'followers_lost', v_cur.followers_lost,
      'followers_total', v_followers_total,
      'likes', v_cur.likes,
      'dislikes', v_cur.dislikes,
      'like_vs_dislike_pct', CASE WHEN (v_cur.likes + v_cur.dislikes) > 0 THEN ROUND((v_cur.likes::NUMERIC / (v_cur.likes + v_cur.dislikes)) * 100, 1) ELSE 100 END,
      'saves', v_cur.saves,
      'shares', v_cur.shares,
      'comments', v_cur.comments,
      'playlist_adds', v_cur.playlist_adds,
      'offline_downloads', v_cur.offline_downloads
    ),
    'daily_series', v_daily,
    'prev_daily_series', v_prev_daily,
    'top_tracks', v_top_tracks,
    'format_summary', v_format_summary,
    'latest_benchmark', v_benchmark,
    'realtime', jsonb_build_object(
      'concurrent_now', v_concurrent,
      'followers_total', v_followers_total,
      'top_source', COALESCE(v_live_source, 'direct'),
      'top_countries', v_live_countries,
      'last_60m', v_last_60m,
      'last_48h', v_last_48h,
      'top_live_tracks', v_top_live
    )
  );
END;
$$;

-- 10. STUDIO CONTENT & REACH ANALYTICS RPC (Format-Filtered + Privacy <5 Search Grouping + Clips + Thumbnails)
CREATE OR REPLACE FUNCTION public.rpc_get_studio_content_analytics(
  p_creator_id UUID,
  p_format TEXT DEFAULT 'all',
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_funnel RECORD;
  v_clips RECORD;
  v_traffic JSONB;
  v_search_terms JSONB;
  v_external JSONB;
  v_suggested JSONB;
  v_playlists JSONB;
  v_thumbs JSONB;
  v_total_traffic BIGINT := 1;
BEGIN
  SELECT start_day, end_day INTO v_start, v_end
    FROM public.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  SELECT
    COALESCE(SUM(d.impressions), 0) AS impressions,
    COALESCE(SUM(d.clicks), 0) AS clicks,
    COALESCE(SUM(d.views), 0) AS views,
    COALESCE(SUM(d.watch_seconds), 0) AS watch_seconds,
    COALESCE(SUM(d.clips_shown), 0) AS clips_shown,
    COALESCE(SUM(d.clips_viewed), 0) AS clips_viewed,
    COALESCE(SUM(d.clips_stayed), 0) AS clips_stayed,
    COALESCE(SUM(d.clips_swiped), 0) AS clips_swiped,
    COALESCE(SUM(d.clips_loops), 0) AS clips_loops,
    COALESCE(SUM(d.clips_full_clicks), 0) AS clips_full_clicks,
    COALESCE(SUM(d.clips_exports), 0) AS clips_exports
  INTO v_funnel
  FROM public.track_metrics_daily d
  JOIN public.tracks tr ON tr.id = d.track_id
  WHERE d.creator_id = p_creator_id
    AND d.day BETWEEN v_start AND v_end
    AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format);

  SELECT GREATEST(1, COALESCE(SUM(tf.views), 0)) INTO v_total_traffic
  FROM public.track_traffic_daily tf
  JOIN public.tracks tr ON tr.id = tf.track_id
  WHERE tf.creator_id = p_creator_id
    AND tf.day BETWEEN v_start AND v_end
    AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format);

  SELECT COALESCE(jsonb_agg(row_to_json(q)), '[]'::JSONB) INTO v_traffic
  FROM (
    SELECT
      tf.source,
      COALESCE(SUM(tf.views), 0) AS views,
      ROUND((COALESCE(SUM(tf.views), 0)::NUMERIC / v_total_traffic) * 100, 1) AS share_pct,
      COALESCE(SUM(tf.impressions), 0) AS impressions,
      CASE WHEN COALESCE(SUM(tf.impressions), 0) > 0 THEN ROUND((SUM(tf.clicks)::NUMERIC / SUM(tf.impressions)) * 100, 2) ELSE 0 END AS ctr_pct,
      CASE WHEN COALESCE(SUM(tf.views), 0) > 0 THEN ROUND(SUM(tf.watch_seconds)::NUMERIC / SUM(tf.views), 0) ELSE 0 END AS avg_duration_sec
    FROM public.track_traffic_daily tf
    JOIN public.tracks tr ON tr.id = tf.track_id
    WHERE tf.creator_id = p_creator_id
      AND tf.day BETWEEN v_start AND v_end
      AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format)
    GROUP BY tf.source
    ORDER BY views DESC
  ) q;

  -- Search terms with strict privacy threshold (<5 sessions grouped into 'Other')
  SELECT COALESCE(jsonb_agg(row_to_json(st)), '[]'::JSONB) INTO v_search_terms
  FROM (
    WITH raw_terms AS (
      SELECT
        s.query,
        COALESCE(SUM(s.views), 0) AS views,
        COALESCE(SUM(s.impressions), 0) AS impressions,
        COALESCE(SUM(s.watch_seconds), 0) AS watch_seconds
      FROM public.track_search_terms_daily s
      JOIN public.tracks tr ON tr.id = s.track_id
      WHERE s.creator_id = p_creator_id
        AND s.day BETWEEN v_start AND v_end
        AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format)
      GROUP BY s.query
    ),
    grouped AS (
      SELECT
        CASE WHEN views < 5 THEN 'Other' ELSE query END AS query,
        SUM(views) AS views,
        SUM(impressions) AS impressions,
        SUM(watch_seconds) AS watch_seconds
      FROM raw_terms
      GROUP BY CASE WHEN views < 5 THEN 'Other' ELSE query END
    )
    SELECT query, views, impressions, watch_seconds
    FROM grouped
    ORDER BY (query = 'Other') ASC, views DESC
    LIMIT 25
  ) st;

  SELECT COALESCE(jsonb_agg(row_to_json(ex)), '[]'::JSONB) INTO v_external
  FROM (
    SELECT e.source_name, SUM(e.views) AS views, SUM(e.watch_seconds) AS watch_seconds
    FROM public.track_external_sources_daily e
    JOIN public.tracks tr ON tr.id = e.track_id
    WHERE e.creator_id = p_creator_id
      AND e.day BETWEEN v_start AND v_end
      AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format)
    GROUP BY e.source_name
    ORDER BY views DESC
    LIMIT 15
  ) ex;

  SELECT COALESCE(jsonb_agg(row_to_json(sg)), '[]'::JSONB) INTO v_suggested
  FROM (
    SELECT
      s.source_track_id,
      COALESCE(src.title, 'Track') AS source_title,
      SUM(s.views) AS views,
      SUM(s.watch_seconds) AS watch_seconds
    FROM public.track_suggested_sources_daily s
    JOIN public.tracks tr ON tr.id = s.track_id
    LEFT JOIN public.tracks src ON src.id = s.source_track_id
    WHERE s.creator_id = p_creator_id
      AND s.day BETWEEN v_start AND v_end
      AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format)
    GROUP BY s.source_track_id, src.title
    ORDER BY views DESC
    LIMIT 15
  ) sg;

  SELECT COALESCE(jsonb_agg(row_to_json(pl)), '[]'::JSONB) INTO v_playlists
  FROM (
    SELECT
      p.playlist_id,
      MAX(p.playlist_name) AS playlist_name,
      SUM(p.views) AS views,
      SUM(p.watch_seconds) AS watch_seconds
    FROM public.track_playlist_sources_daily p
    JOIN public.tracks tr ON tr.id = p.track_id
    WHERE p.creator_id = p_creator_id
      AND p.day BETWEEN v_start AND v_end
      AND (p_format = 'all' OR COALESCE(tr.content_format, 'audio') = p_format)
    GROUP BY p.playlist_id
    ORDER BY views DESC
    LIMIT 15
  ) pl;

  SELECT COALESCE(jsonb_agg(row_to_json(th)), '[]'::JSONB) INTO v_thumbs
  FROM (
    SELECT
      te.track_id,
      tr.title AS track_title,
      te.variant_id,
      te.label,
      te.thumbnail_url,
      te.impressions,
      te.clicks,
      CASE WHEN te.impressions > 0 THEN ROUND((te.clicks::NUMERIC / te.impressions) * 100, 2) ELSE 0 END AS ctr_pct,
      te.watch_seconds,
      te.is_winner
    FROM public.track_thumbnail_experiments te
    JOIN public.tracks tr ON tr.id = te.track_id
    WHERE te.creator_id = p_creator_id
    ORDER BY te.created_at DESC, te.watch_seconds DESC
    LIMIT 12
  ) th;

  RETURN jsonb_build_object(
    'range', p_range,
    'format', p_format,
    'funnel', jsonb_build_object(
      'impressions', v_funnel.impressions,
      'clicks', v_funnel.clicks,
      'ctr_pct', CASE WHEN v_funnel.impressions > 0 THEN ROUND((v_funnel.clicks::NUMERIC / v_funnel.impressions) * 100, 2) ELSE 0 END,
      'views_from_impressions', v_funnel.views,
      'watch_seconds_from_impressions', v_funnel.watch_seconds
    ),
    'traffic_sources', v_traffic,
    'search_terms', v_search_terms,
    'external_sources', v_external,
    'suggested_tracks', v_suggested,
    'playlist_sources', v_playlists,
    'clips', jsonb_build_object(
      'shown_in_feed', v_funnel.clips_shown,
      'viewed', v_funnel.clips_viewed,
      'stayed', v_funnel.clips_stayed,
      'swiped_away', v_funnel.clips_swiped,
      'stayed_pct', CASE WHEN (v_funnel.clips_stayed + v_funnel.clips_swiped) > 0 THEN ROUND((v_funnel.clips_stayed::NUMERIC / (v_funnel.clips_stayed + v_funnel.clips_swiped)) * 100, 1) ELSE 0 END,
      'swiped_pct', CASE WHEN (v_funnel.clips_stayed + v_funnel.clips_swiped) > 0 THEN ROUND((v_funnel.clips_swiped::NUMERIC / (v_funnel.clips_stayed + v_funnel.clips_swiped)) * 100, 1) ELSE 0 END,
      'loops', v_funnel.clips_loops,
      'loop_rate_pct', CASE WHEN v_funnel.clips_viewed > 0 THEN ROUND((v_funnel.clips_loops::NUMERIC / v_funnel.clips_viewed) * 100, 1) ELSE 0 END,
      'full_track_clicks', v_funnel.clips_full_clicks,
      'full_track_conversion_pct', CASE WHEN v_funnel.clips_viewed > 0 THEN ROUND((v_funnel.clips_full_clicks::NUMERIC / v_funnel.clips_viewed) * 100, 2) ELSE 0 END,
      'exports_9_16', v_funnel.clips_exports
    ),
    'thumbnail_experiments', v_thumbs
  );
END;
$$;

-- 11. STUDIO AUDIENCE ANALYTICS RPC (Loyalty Segments, Followers Watch Split, Bell CTR, <5 City Privacy, Modes & Devices)
CREATE OR REPLACE FUNCTION public.rpc_get_studio_audience_analytics(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_unique BIGINT := 0;
  v_returning BIGINT := 0;
  v_new BIGINT := 0;
  v_super BIGINT := 0;
  v_regular BIGINT := 0;
  v_casual BIGINT := 0;
  v_follower_watch BIGINT := 0;
  v_non_follower_watch BIGINT := 0;
  v_followers_total BIGINT := 0;
  v_bell_enabled BIGINT := 0;
  v_notif RECORD;
  v_daily_loyalty JSONB;
  v_follower_growth JSONB;
  v_countries JSONB;
  v_surfaces JSONB;
  v_devices JSONB;
  v_modes JSONB;
  v_content_langs JSONB;
  v_app_langs JSONB;
  v_heatmap JSONB;
BEGIN
  SELECT start_day, end_day INTO v_start, v_end
    FROM public.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  WITH listener_stats AS (
    SELECT
      visitor_id,
      COUNT(*) AS plays,
      COUNT(DISTINCT (started_at AT TIME ZONE 'UTC')::DATE) AS active_days,
      BOOL_OR(is_returning) AS was_returning
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id
      AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end
    GROUP BY visitor_id
  )
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE was_returning OR plays >= 2),
    COUNT(*) FILTER (WHERE NOT was_returning AND plays = 1),
    COUNT(*) FILTER (WHERE plays >= 5 OR active_days >= 3),
    COUNT(*) FILTER (WHERE NOT (plays >= 5 OR active_days >= 3) AND plays BETWEEN 2 AND 4),
    COUNT(*) FILTER (WHERE plays = 1)
  INTO v_unique, v_returning, v_new, v_super, v_regular, v_casual
  FROM listener_stats;

  SELECT
    COALESCE(SUM(watch_seconds) FILTER (WHERE is_follower), 0),
    COALESCE(SUM(watch_seconds) FILTER (WHERE NOT is_follower), 0)
  INTO v_follower_watch, v_non_follower_watch
  FROM public.playback_sessions
  WHERE creator_id = p_creator_id
    AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE COALESCE(notifications_enabled, TRUE))
  INTO v_followers_total, v_bell_enabled
  FROM public.creator_follows
  WHERE creator_id = p_creator_id;

  SELECT
    COALESCE(SUM(sent_count), 0) AS sent,
    COALESCE(SUM(clicked_count), 0) AS clicked,
    COALESCE(SUM(watched_count), 0) AS watched
  INTO v_notif
  FROM public.creator_notification_metrics_daily
  WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end;

  SELECT COALESCE(jsonb_agg(row_to_json(dl) ORDER BY dl.date), '[]'::JSONB) INTO v_daily_loyalty
  FROM (
    SELECT
      gs::DATE AS date,
      COUNT(DISTINCT ps.visitor_id) FILTER (WHERE NOT COALESCE(ps.is_returning, FALSE)) AS new_viewers,
      COUNT(DISTINCT ps.visitor_id) FILTER (WHERE COALESCE(ps.is_returning, FALSE)) AS returning_viewers
    FROM generate_series(v_start, v_end, INTERVAL '1 day') gs
    LEFT JOIN public.playback_sessions ps
      ON ps.creator_id = p_creator_id AND (ps.started_at AT TIME ZONE 'UTC')::DATE = gs::DATE
    GROUP BY gs::DATE
  ) dl;

  SELECT COALESCE(jsonb_agg(row_to_json(fg)), '[]'::JSONB) INTO v_follower_growth
  FROM (
    SELECT source, SUM(gained) AS gained, SUM(lost) AS lost, SUM(gained - lost) AS net
    FROM public.creator_follower_events_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end
    GROUP BY source
    ORDER BY gained DESC
  ) fg;

  -- Countries -> Cities with strict <5 privacy grouping into 'Other'
  SELECT COALESCE(jsonb_agg(row_to_json(geo)), '[]'::JSONB) INTO v_countries
  FROM (
    WITH totals AS (
      SELECT GREATEST(1, COALESCE(SUM(views), 0)) AS total_views
      FROM public.track_geo_daily
      WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end
    ),
    city_agg AS (
      SELECT
        country_code,
        CASE WHEN SUM(views) < 5 THEN 'Other' ELSE COALESCE(NULLIF(city_name, ''), 'Other') END AS city,
        SUM(views) AS views,
        SUM(watch_seconds) AS watch_seconds
      FROM public.track_geo_daily
      WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end
      GROUP BY country_code, city_name
    ),
    city_rolled AS (
      SELECT country_code, city, SUM(views) AS views, SUM(watch_seconds) AS watch_seconds
      FROM city_agg
      GROUP BY country_code, city
    )
    SELECT
      c.country_code,
      c.country_code AS country_name,
      SUM(c.views) AS views,
      ROUND((SUM(c.views)::NUMERIC / t.total_views) * 100, 1) AS share_pct,
      SUM(c.watch_seconds) AS watch_seconds,
      CASE WHEN SUM(c.views) > 0 THEN ROUND(SUM(c.watch_seconds)::NUMERIC / SUM(c.views), 0) ELSE 0 END AS avg_duration_sec,
      COALESCE(
        jsonb_agg(
          jsonb_build_object('city', c.city, 'views', c.views, 'watch_seconds', c.watch_seconds)
          ORDER BY (c.city = 'Other') ASC, c.views DESC
        ),
        '[]'::JSONB
      ) AS cities
    FROM city_rolled c, totals t
    GROUP BY c.country_code, t.total_views
    ORDER BY views DESC
    LIMIT 30
  ) geo;

  WITH base_dml AS (
    SELECT * FROM public.creator_device_mode_lang_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end
  ),
  tot AS (SELECT GREATEST(1, COALESCE(SUM(views), 0)) AS tv FROM base_dml)
  SELECT
    (SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::JSONB) FROM (
      SELECT app_surface, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct,
             CASE WHEN SUM(views) > 0 THEN ROUND(SUM(watch_seconds)::NUMERIC / SUM(views), 0) ELSE 0 END AS avg_duration_sec
      FROM base_dml GROUP BY app_surface ORDER BY views DESC
    ) x),
    (SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::JSONB) FROM (
      SELECT device_type, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct
      FROM base_dml GROUP BY device_type ORDER BY views DESC
    ) x),
    (SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::JSONB) FROM (
      SELECT playback_mode, SUM(views) AS views, SUM(watch_seconds) AS watch_seconds,
             ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct
      FROM base_dml GROUP BY playback_mode ORDER BY views DESC
    ) x),
    (SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::JSONB) FROM (
      SELECT content_language AS language, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct
      FROM base_dml GROUP BY content_language ORDER BY views DESC
    ) x),
    (SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::JSONB) FROM (
      SELECT app_language AS language, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct
      FROM base_dml GROUP BY app_language ORDER BY views DESC
    ) x)
  INTO v_surfaces, v_devices, v_modes, v_content_langs, v_app_langs;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day_of_week_utc', day_of_week_utc,
    'hour_utc', hour_utc,
    'sessions_count', sessions_count
  )), '[]'::JSONB) INTO v_heatmap
  FROM public.creator_audience_hourly_heatmap
  WHERE creator_id = p_creator_id;

  RETURN jsonb_build_object(
    'range', p_range,
    'summary', jsonb_build_object(
      'unique_viewers', v_unique,
      'returning_viewers', v_returning,
      'new_viewers', v_new,
      'returning_ratio_pct', CASE WHEN v_unique > 0 THEN ROUND((v_returning::NUMERIC / v_unique) * 100, 1) ELSE 0 END,
      'followers_total', v_followers_total,
      'followers_bell_enabled', v_bell_enabled,
      'notification_bell_rate_pct', CASE WHEN v_followers_total > 0 THEN ROUND((v_bell_enabled::NUMERIC / v_followers_total) * 100, 1) ELSE 0 END,
      'follower_watch_pct', CASE WHEN (v_follower_watch + v_non_follower_watch) > 0 THEN ROUND((v_follower_watch::NUMERIC / (v_follower_watch + v_non_follower_watch)) * 100, 1) ELSE 0 END,
      'non_follower_watch_pct', CASE WHEN (v_follower_watch + v_non_follower_watch) > 0 THEN ROUND((v_non_follower_watch::NUMERIC / (v_follower_watch + v_non_follower_watch)) * 100, 1) ELSE 0 END
    ),
    'loyalty_segments', jsonb_build_object(
      'super_listeners', v_super,
      'regular_listeners', v_regular,
      'casual_listeners', v_casual
    ),
    'notification_health', jsonb_build_object(
      'bell_opt_in_pct', CASE WHEN v_followers_total > 0 THEN ROUND((v_bell_enabled::NUMERIC / v_followers_total) * 100, 1) ELSE 0 END,
      'sent', v_notif.sent,
      'clicked', v_notif.clicked,
      'watched', v_notif.watched,
      'ctr_pct', CASE WHEN v_notif.sent > 0 THEN ROUND((v_notif.clicked::NUMERIC / v_notif.sent) * 100, 2) ELSE 0 END
    ),
    'follower_growth_sources', v_follower_growth,
    'daily_loyalty', v_daily_loyalty,
    'countries', v_countries,
    'active_hours_utc', v_heatmap,
    'surfaces', v_surfaces,
    'devices', v_devices,
    'playback_modes', v_modes,
    'content_languages', v_content_langs,
    'app_languages', v_app_langs
  );
END;
$$;

-- Keep legacy RPC name wired cleanly to the upgraded engine
CREATE OR REPLACE FUNCTION public.rpc_get_creator_audience(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d'
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.rpc_get_studio_audience_analytics(p_creator_id, p_range, NULL, NULL);
$$;

-- 12. PER-TRACK ANALYTICS RPC (Segmented Retention + Relative Benchmark + Private Dislike Ratio)
CREATE OR REPLACE FUNCTION public.rpc_get_track_analytics(
  p_track_id UUID,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tr RECORD;
  v_start DATE;
  v_end DATE;
  v_prev_start DATE;
  v_prev_end DATE;
  v_cur RECORD;
  v_prev RECORD;
  v_concurrent BIGINT := 0;
  v_daily JSONB;
  v_prev_daily JSONB;
  v_retention JSONB;
  v_seg_retention JSONB;
  v_rel_benchmark JSONB;
  v_traffic JSONB;
  v_shares JSONB;
  v_countries JSONB;
  v_search_terms JSONB;
  v_external JSONB;
  v_playlists JSONB;
  v_thumbs JSONB;
  v_last_60m JSONB;
  v_last_48h JSONB;
  v_new_v BIGINT := 0;
  v_ret_v BIGINT := 0;
BEGIN
  SELECT id, creator_id, title, cover_url, audio_url, COALESCE(duration_sec, 0) AS duration_sec,
         COALESCE(content_format, 'audio') AS content_format,
         COALESCE(status, 'live') AS visibility, created_at
    INTO v_tr
    FROM public.tracks
    WHERE id = p_track_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT start_day, end_day, prev_start_day, prev_end_day
    INTO v_start, v_end, v_prev_start, v_prev_end
    FROM public.fn_studio_resolve_date_bounds(p_range, p_start, p_end, (v_tr.created_at AT TIME ZONE 'UTC')::DATE);

  SELECT
    COALESCE(SUM(views), 0) AS views,
    COALESCE(SUM(watch_seconds), 0) AS watch_seconds,
    COALESCE(SUM(impressions), 0) AS impressions,
    COALESCE(SUM(clicks), 0) AS clicks,
    COALESCE(SUM(likes), 0) AS likes,
    COALESCE(SUM(dislikes), 0) AS dislikes,
    COALESCE(SUM(saves), 0) AS saves,
    COALESCE(SUM(shares), 0) AS shares,
    COALESCE(SUM(comments), 0) AS comments,
    COALESCE(SUM(followers_gained), 0) AS followers_gained,
    COALESCE(SUM(followers_lost), 0) AS followers_lost,
    COALESCE(SUM(completed_views), 0) AS completed_views,
    COALESCE(SUM(early_skips), 0) AS early_skips,
    COALESCE(SUM(playlist_adds), 0) AS playlist_adds,
    COALESCE(SUM(offline_downloads), 0) AS offline_downloads
  INTO v_cur
  FROM public.track_metrics_daily
  WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end;

  SELECT COALESCE(SUM(views), 0) AS views, COALESCE(SUM(watch_seconds), 0) AS watch_seconds
  INTO v_prev
  FROM public.track_metrics_daily
  WHERE track_id = p_track_id AND day BETWEEN v_prev_start AND v_prev_end;

  SELECT COUNT(DISTINCT session_id) INTO v_concurrent
    FROM public.playback_sessions
    WHERE track_id = p_track_id AND last_heartbeat_at > now() - INTERVAL '90 seconds';

  SELECT
    COUNT(DISTINCT visitor_id) FILTER (WHERE NOT COALESCE(is_returning, FALSE)),
    COUNT(DISTINCT visitor_id) FILTER (WHERE COALESCE(is_returning, FALSE))
  INTO v_new_v, v_ret_v
  FROM public.playback_sessions
  WHERE track_id = p_track_id AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end;

  SELECT COALESCE(jsonb_agg(row_to_json(q) ORDER BY q.date), '[]'::JSONB) INTO v_daily
  FROM (
    SELECT gs::DATE AS date, COALESCE(d.views, 0) AS views, COALESCE(d.watch_seconds, 0) AS watch_seconds,
           COALESCE(d.impressions, 0) AS impressions, COALESCE(d.clicks, 0) AS clicks,
           COALESCE(d.followers_gained, 0) AS followers_gained
    FROM generate_series(v_start, v_end, INTERVAL '1 day') gs
    LEFT JOIN public.track_metrics_daily d ON d.track_id = p_track_id AND d.day = gs::DATE
  ) q;

  SELECT COALESCE(jsonb_agg(row_to_json(q) ORDER BY q.date), '[]'::JSONB) INTO v_prev_daily
  FROM (
    SELECT gs::DATE AS date, COALESCE(d.views, 0) AS views, COALESCE(d.watch_seconds, 0) AS watch_seconds,
           COALESCE(d.followers_gained, 0) AS followers_gained
    FROM generate_series(v_prev_start, v_prev_end, INTERVAL '1 day') gs
    LEFT JOIN public.track_metrics_daily d ON d.track_id = p_track_id AND d.day = gs::DATE
  ) q;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'bucket_index', bucket_index,
    'unique_reached_count', unique_reached_count,
    'total_hits_count', total_hits_count
  ) ORDER BY bucket_index), '[]'::JSONB) INTO v_retention
  FROM public.track_retention_buckets
  WHERE track_id = p_track_id;

  SELECT COALESCE(jsonb_object_agg(seg, rows), '{}'::JSONB) INTO v_seg_retention
  FROM (
    SELECT segment AS seg,
      jsonb_agg(jsonb_build_object(
        'bucket_index', bucket_index,
        'unique_reached_count', unique_reached_count,
        'total_hits_count', total_hits_count
      ) ORDER BY bucket_index) AS rows
    FROM public.track_retention_segment_buckets
    WHERE track_id = p_track_id
    GROUP BY segment
  ) s;

  -- Platform median relative retention for tracks in similar duration bucket (+/- 40%)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket_index', b.bucket_index, 'median_pct', b.med) ORDER BY b.bucket_index), '[]'::JSONB) INTO v_rel_benchmark
  FROM (
    WITH peer_tracks AS (
      SELECT id FROM public.tracks
      WHERE duration_sec BETWEEN GREATEST(1, FLOOR(v_tr.duration_sec * 0.6)) AND GREATEST(60, CEIL(v_tr.duration_sec * 1.4))
      LIMIT 200
    ),
    peer_norm AS (
      SELECT
        rb.bucket_index,
        CASE WHEN b0.unique_reached_count > 0
          THEN LEAST(100, (rb.unique_reached_count::NUMERIC / b0.unique_reached_count) * 100)
          ELSE 0 END AS pct
      FROM public.track_retention_buckets rb
      JOIN peer_tracks pt ON pt.id = rb.track_id
      JOIN public.track_retention_buckets b0 ON b0.track_id = rb.track_id AND b0.bucket_index = 0
      WHERE b0.unique_reached_count > 0
    )
    SELECT bucket_index, ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY pct)::NUMERIC, 1) AS med
    FROM peer_norm
    GROUP BY bucket_index
  ) b;

  SELECT COALESCE(jsonb_agg(row_to_json(q)), '[]'::JSONB) INTO v_traffic
  FROM (
    WITH tot AS (SELECT GREATEST(1, COALESCE(SUM(views), 0)) AS tv FROM public.track_traffic_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end)
    SELECT source, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct,
           CASE WHEN SUM(impressions) > 0 THEN ROUND((SUM(clicks)::NUMERIC / SUM(impressions)) * 100, 2) ELSE 0 END AS ctr_pct,
           CASE WHEN SUM(views) > 0 THEN ROUND(SUM(watch_seconds)::NUMERIC / SUM(views), 0) ELSE 0 END AS avg_duration_sec
    FROM public.track_traffic_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
    GROUP BY source ORDER BY views DESC
  ) q;

  SELECT COALESCE(jsonb_agg(row_to_json(q)), '[]'::JSONB) INTO v_shares
  FROM (
    WITH tot AS (SELECT GREATEST(1, COALESCE(SUM(shares), 0)) AS ts FROM public.track_shares_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end)
    SELECT channel, SUM(shares) AS count, ROUND((SUM(shares)::NUMERIC / (SELECT ts FROM tot)) * 100, 1) AS share_pct
    FROM public.track_shares_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
    GROUP BY channel ORDER BY count DESC
  ) q;

  SELECT COALESCE(jsonb_agg(row_to_json(st)), '[]'::JSONB) INTO v_search_terms
  FROM (
    WITH raw_t AS (
      SELECT query, SUM(views) AS views, SUM(impressions) AS impressions, SUM(watch_seconds) AS watch_seconds
      FROM public.track_search_terms_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
      GROUP BY query
    )
    SELECT CASE WHEN views < 5 THEN 'Other' ELSE query END AS query,
           SUM(views) AS views, SUM(impressions) AS impressions, SUM(watch_seconds) AS watch_seconds
    FROM raw_t
    GROUP BY CASE WHEN views < 5 THEN 'Other' ELSE query END
    ORDER BY (CASE WHEN views < 5 THEN 'Other' ELSE query END = 'Other') ASC, views DESC
    LIMIT 20
  ) st;

  SELECT COALESCE(jsonb_agg(row_to_json(ex)), '[]'::JSONB) INTO v_external
  FROM (
    SELECT source_name, SUM(views) AS views, SUM(watch_seconds) AS watch_seconds
    FROM public.track_external_sources_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
    GROUP BY source_name ORDER BY views DESC LIMIT 12
  ) ex;

  SELECT COALESCE(jsonb_agg(row_to_json(pl)), '[]'::JSONB) INTO v_playlists
  FROM (
    SELECT playlist_id, MAX(playlist_name) AS playlist_name, SUM(views) AS views, SUM(watch_seconds) AS watch_seconds
    FROM public.track_playlist_sources_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
    GROUP BY playlist_id ORDER BY views DESC LIMIT 12
  ) pl;

  SELECT COALESCE(jsonb_agg(row_to_json(th)), '[]'::JSONB) INTO v_thumbs
  FROM (
    SELECT variant_id, label, thumbnail_url, impressions, clicks,
           CASE WHEN impressions > 0 THEN ROUND((clicks::NUMERIC / impressions) * 100, 2) ELSE 0 END AS ctr_pct,
           watch_seconds, is_winner
    FROM public.track_thumbnail_experiments WHERE track_id = p_track_id ORDER BY watch_seconds DESC
  ) th;

  SELECT COALESCE(jsonb_agg(row_to_json(geo)), '[]'::JSONB) INTO v_countries
  FROM (
    WITH tot AS (SELECT GREATEST(1, COALESCE(SUM(views), 0)) AS tv FROM public.track_geo_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end),
    city_agg AS (
      SELECT country_code,
             CASE WHEN SUM(views) < 5 THEN 'Other' ELSE COALESCE(NULLIF(city_name, ''), 'Other') END AS city,
             SUM(views) AS views, SUM(watch_seconds) AS watch_seconds
      FROM public.track_geo_daily WHERE track_id = p_track_id AND day BETWEEN v_start AND v_end
      GROUP BY country_code, city_name
    ),
    rolled AS (
      SELECT country_code, city, SUM(views) AS views, SUM(watch_seconds) AS watch_seconds FROM city_agg GROUP BY country_code, city
    )
    SELECT r.country_code, r.country_code AS country_name, SUM(r.views) AS views,
           ROUND((SUM(r.views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct,
           jsonb_agg(jsonb_build_object('city', r.city, 'views', r.views, 'watch_seconds', r.watch_seconds) ORDER BY (r.city = 'Other') ASC, r.views DESC) AS cities
    FROM rolled r GROUP BY r.country_code ORDER BY views DESC LIMIT 20
  ) geo;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', gs, 'views', COALESCE(m.views, 0)) ORDER BY gs), '[]'::JSONB) INTO v_last_60m
  FROM generate_series(date_trunc('minute', now()) - INTERVAL '59 minutes', date_trunc('minute', now()), INTERVAL '1 minute') gs
  LEFT JOIN public.track_metrics_minutely m ON m.track_id = p_track_id AND m.minute_bucket = gs;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', b.bucket, 'views', b.views) ORDER BY b.bucket), '[]'::JSONB) INTO v_last_48h
  FROM (
    SELECT gs AS bucket, COALESCE(SUM(m.views), 0) AS views
    FROM generate_series(date_trunc('hour', now()) - INTERVAL '47 hours', date_trunc('hour', now()), INTERVAL '1 hour') gs
    LEFT JOIN public.track_metrics_minutely m ON m.track_id = p_track_id AND date_trunc('hour', m.minute_bucket) = gs
    GROUP BY gs
  ) b;

  RETURN jsonb_build_object(
    'track', jsonb_build_object(
      'id', v_tr.id,
      'title', v_tr.title,
      'cover_url', v_tr.cover_url,
      'audio_url', v_tr.audio_url,
      'duration_sec', v_tr.duration_sec,
      'content_format', v_tr.content_format,
      'visibility', v_tr.visibility,
      'created_at', v_tr.created_at
    ),
    'kpis', jsonb_build_object(
      'views', v_cur.views,
      'prev_views', v_prev.views,
      'watch_seconds', v_cur.watch_seconds,
      'prev_watch_seconds', v_prev.watch_seconds,
      'avg_view_duration_sec', CASE WHEN v_cur.views > 0 THEN ROUND(v_cur.watch_seconds::NUMERIC / v_cur.views, 0) ELSE 0 END,
      'avg_percent_viewed', CASE WHEN v_cur.views > 0 AND v_tr.duration_sec > 0 THEN LEAST(100, ROUND(((v_cur.watch_seconds::NUMERIC / v_cur.views) / v_tr.duration_sec) * 100, 1)) ELSE 0 END,
      'completion_rate_pct', CASE WHEN v_cur.views > 0 THEN LEAST(100, ROUND((v_cur.completed_views::NUMERIC / v_cur.views) * 100, 1)) ELSE 0 END,
      'early_skip_rate_pct', CASE WHEN v_cur.views > 0 THEN LEAST(100, ROUND((v_cur.early_skips::NUMERIC / v_cur.views) * 100, 1)) ELSE 0 END,
      'impressions', v_cur.impressions,
      'clicks', v_cur.clicks,
      'views_from_impressions', v_cur.views,
      'watch_seconds_from_impressions', v_cur.watch_seconds,
      'likes', v_cur.likes,
      'dislikes', v_cur.dislikes,
      'like_rate_pct', CASE WHEN v_cur.views > 0 THEN ROUND((v_cur.likes::NUMERIC / v_cur.views) * 100, 2) ELSE 0 END,
      'like_vs_dislike_pct', CASE WHEN (v_cur.likes + v_cur.dislikes) > 0 THEN ROUND((v_cur.likes::NUMERIC / (v_cur.likes + v_cur.dislikes)) * 100, 1) ELSE 100 END,
      'saves', v_cur.saves,
      'shares', v_cur.shares,
      'comments', v_cur.comments,
      'playlist_adds', v_cur.playlist_adds,
      'offline_downloads', v_cur.offline_downloads,
      'followers_gained', v_cur.followers_gained,
      'followers_lost', v_cur.followers_lost
    ),
    'daily_series', v_daily,
    'prev_daily_series', v_prev_daily,
    'retention_buckets', v_retention,
    'segmented_retention', v_seg_retention,
    'relative_retention_median', v_rel_benchmark,
    'traffic_sources', v_traffic,
    'search_terms', v_search_terms,
    'external_sources', v_external,
    'playlist_sources', v_playlists,
    'thumbnail_experiments', v_thumbs,
    'shares_by_channel', v_shares,
    'countries', v_countries,
    'new_vs_returning', jsonb_build_object('new_viewers', v_new_v, 'returning_viewers', v_ret_v),
    'realtime', jsonb_build_object('concurrent_now', v_concurrent, 'last_60m', v_last_60m, 'last_48h', v_last_48h)
  );
END;
$$;

-- 13. TRACK-VS-TRACK COMPARISON RPC (Calendar Date OR Day-0 Elapsed Alignment, IDOR-safe)
CREATE OR REPLACE FUNCTION public.rpc_compare_tracks(
  p_creator_id UUID,
  p_track_ids UUID[],
  p_align_day_zero BOOLEAN DEFAULT FALSE,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_tracks JSONB;
BEGIN
  SELECT start_day, end_day INTO v_start, v_end
    FROM public.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  SELECT COALESCE(jsonb_agg(row_to_json(tr_data)), '[]'::JSONB) INTO v_tracks
  FROM (
    SELECT
      t.id,
      t.title,
      t.cover_url,
      t.created_at,
      COALESCE(t.content_format, 'audio') AS content_format,
      (
        SELECT COALESCE(jsonb_agg(
          jsonb_build_object(
            'label', CASE WHEN p_align_day_zero THEN 'Day ' || ((d.day - (t.created_at AT TIME ZONE 'UTC')::DATE))::TEXT ELSE d.day::TEXT END,
            'day_offset', GREATEST(0, (d.day - (t.created_at AT TIME ZONE 'UTC')::DATE)),
            'date', d.day,
            'views', d.views,
            'watch_seconds', d.watch_seconds,
            'impressions', d.impressions,
            'clicks', d.clicks,
            'likes', d.likes,
            'saves', d.saves
          ) ORDER BY d.day
        ), '[]'::JSONB)
        FROM public.track_metrics_daily d
        WHERE d.track_id = t.id
          AND (
            (p_align_day_zero AND d.day BETWEEN (t.created_at AT TIME ZONE 'UTC')::DATE AND (t.created_at AT TIME ZONE 'UTC')::DATE + 29)
            OR (NOT p_align_day_zero AND d.day BETWEEN v_start AND v_end)
          )
      ) AS series
    FROM public.tracks t
    WHERE t.creator_id = p_creator_id
      AND t.id = ANY(p_track_ids[1:3])
  ) tr_data;

  RETURN jsonb_build_object(
    'align_day_zero', p_align_day_zero,
    'range', p_range,
    'tracks', v_tracks
  );
END;
$$;

-- 14. ENSURE SUPABASE REALTIME PUBLICATION MEMBERSHIP (Idempotent)
DO $$
DECLARE
  pub_tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH pub_tbl IN ARRAY ARRAY['track_metrics_minutely', 'tracks', 'creator_profiles']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = pub_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', pub_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
