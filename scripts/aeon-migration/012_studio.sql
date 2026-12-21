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
  ON public.playback_sessions (creator_id, visitor_hash, started_at DESC);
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

CREATE OR REPLACE FUNCTION taffarus_api.rpc_toggle_dislike(
  p_track_id UUID,
  p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_creator_id UUID;
  v_exists BOOLEAN;
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
BEGIN
  IF p_user_id IS DISTINCT FROM taffarus_api.subject() OR p_user_id IS NULL THEN RAISE insufficient_privilege; END IF;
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

CREATE OR REPLACE FUNCTION taffarus_api.fn_studio_resolve_date_bounds(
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

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_latest_track_benchmark(p_creator_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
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
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN RAISE insufficient_privilege; END IF;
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
    COALESCE(SUM(watch_time_seconds), 0)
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
      COALESCE(SUM(d.watch_time_seconds), 0) AS ws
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

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_studio_content_analytics(
  p_creator_id UUID,
  p_format TEXT DEFAULT 'all',
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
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
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN RAISE insufficient_privilege; END IF;
  SELECT start_day, end_day INTO v_start, v_end
    FROM taffarus_api.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  SELECT
    COALESCE(SUM(d.impressions), 0) AS impressions,
    COALESCE(SUM(d.clicks), 0) AS clicks,
    COALESCE(SUM(d.views), 0) AS views,
    COALESCE(SUM(d.watch_time_seconds), 0) AS watch_seconds,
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
      CASE WHEN COALESCE(SUM(tf.views), 0) > 0 THEN ROUND(SUM(tf.watch_time_seconds)::NUMERIC / SUM(tf.views), 0) ELSE 0 END AS avg_duration_sec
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

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_studio_audience_analytics(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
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
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN RAISE insufficient_privilege; END IF;
  SELECT start_day, end_day INTO v_start, v_end
    FROM taffarus_api.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

  WITH listener_stats AS (
    SELECT
      visitor_hash,
      COUNT(*) AS plays,
      COUNT(DISTINCT (started_at AT TIME ZONE 'UTC')::DATE) AS active_days,
      BOOL_OR(is_returning) AS was_returning
    FROM public.playback_sessions
    WHERE creator_id = p_creator_id
      AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end
    GROUP BY visitor_hash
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
    COALESCE(SUM(accumulated_watch_seconds) FILTER (WHERE is_follower), 0),
    COALESCE(SUM(accumulated_watch_seconds) FILTER (WHERE NOT is_follower), 0)
  INTO v_follower_watch, v_non_follower_watch
  FROM public.playback_sessions
  WHERE creator_id = p_creator_id
    AND (started_at AT TIME ZONE 'UTC')::DATE BETWEEN v_start AND v_end;

  SELECT
    COUNT(*),
    COUNT(*)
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
      COUNT(DISTINCT ps.visitor_hash) FILTER (WHERE NOT COALESCE(ps.is_returning, FALSE)) AS new_viewers,
      COUNT(DISTINCT ps.visitor_hash) FILTER (WHERE COALESCE(ps.is_returning, FALSE)) AS returning_viewers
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
        CASE WHEN SUM(views) < 5 THEN 'Other' ELSE COALESCE(NULLIF(city, ''), 'Other') END AS city,
        SUM(views) AS views,
        SUM(watch_time_seconds) AS watch_seconds
      FROM public.track_geo_daily
      WHERE creator_id = p_creator_id AND day BETWEEN v_start AND v_end
      GROUP BY country_code, city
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
      SELECT app_surface AS surface, SUM(views) AS views, ROUND((SUM(views)::NUMERIC / (SELECT tv FROM tot)) * 100, 1) AS share_pct,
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
    'day_of_week_utc', day_of_week,
    'hour_utc', hour_utc,
    'sessions_count', active_listeners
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

CREATE OR REPLACE FUNCTION taffarus_api.rpc_compare_tracks(
  p_creator_id UUID,
  p_track_ids UUID[],
  p_align_day_zero BOOLEAN DEFAULT FALSE,
  p_range TEXT DEFAULT '28d',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_tracks JSONB;
BEGIN
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN RAISE insufficient_privilege; END IF;
  SELECT start_day, end_day INTO v_start, v_end
    FROM taffarus_api.fn_studio_resolve_date_bounds(p_range, p_start, p_end, NULL);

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
            'watch_seconds', d.watch_time_seconds,
            'impressions', d.impressions,
            'clicks', d.clicks,
            'likes', d.likes_delta,
            'saves', d.saves_delta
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

-- Deliverable 2: Unified Category Browse RPC
-- Returns trending, new_releases, most_listened, and creators for any main category
-- using Lawaih's live schema (tracks/public_verified_tracks + reciters/public_verified_reciters).

CREATE OR REPLACE FUNCTION taffarus_api.get_category_browse_feed(
  p_category text,
  p_limit int DEFAULT 24
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_cat text := lower(trim(COALESCE(p_category, 'quran')));
  v_lim int := GREATEST(1, LEAST(COALESCE(p_limit, 24), 48));
  v_trending jsonb := '[]'::jsonb;
  v_new_releases jsonb := '[]'::jsonb;
  v_most_listened jsonb := '[]'::jsonb;
  v_creators jsonb := '[]'::jsonb;
BEGIN
  IF v_cat IN ('bayan', 'bayan-lectures', 'lecture', 'lectures') THEN
    v_cat := 'bayans';
  ELSIF v_cat IN ('naat', 'naat-sharif', 'nasheed', 'nasheeds', 'naats_nasheeds', 'naats-nasheeds', 'vocals-only-nasheed') THEN
    v_cat := 'naats';
  ELSIF v_cat IN ('quran-tilawat', 'tilawat') THEN
    v_cat := 'quran';
  END IF;

  -- Base matched verified tracks
  CREATE TEMP TABLE tmp_cat_tracks ON COMMIT DROP AS
  SELECT * FROM taffarus_api.public_verified_tracks WHERE false;


  INSERT INTO tmp_cat_tracks
  SELECT pvt.*
  FROM taffarus_api.public_verified_tracks pvt
  WHERE COALESCE(pvt.is_live_stream, false) = false
    AND (
      CASE
        WHEN v_cat = 'quran' THEN (
          (
            lower(COALESCE(pvt.category_slug, '')) IN ('quran', 'quran-tilawat', 'tilawat')
            OR 'quran' = ANY(COALESCE(pvt.genre_tags, ARRAY[]::text[]))
            OR (pvt.surah_number IS NOT NULL AND pvt.surah_number BETWEEN 1 AND 114)
          )
          AND COALESCE(pvt.title, '') !~* '\m(tafseer|tafsir|bayan|lecture|dars|khutbah|explanation|sharah)\M'
        )
        WHEN v_cat = 'bayans' THEN (
          lower(COALESCE(pvt.category_slug, '')) IN ('bayan', 'bayans', 'bayan-lectures', 'lecture', 'lectures', 'tafsir-dars')
          AND lower(COALESCE(pvt.category_slug, '')) <> 'quran'
          AND NOT (
            (
              pvt.surah_number BETWEEN 1 AND 114
              OR COALESCE(pvt.title, '') ~* '\m(surah|sura|tilawat|tilawah|qirat|qiraat|juz|para|ayat)\M'
            )
            AND COALESCE(pvt.title, '') !~* '\m(tafseer|tafsir|bayan|lecture|dars|khutbah|explanation|sharah|fazail|saboot|ahmiat|parhne|ikhtitaam)\M'
          )
        )
        WHEN v_cat = 'naats' THEN (
          lower(COALESCE(pvt.category_slug, '')) IN ('naat', 'naats', 'naat-sharif', 'nasheed', 'nasheeds', 'naats_nasheeds', 'naats-nasheeds', 'vocals-only-nasheed', 'hamd', 'manqabat', 'salam')
          OR 'naat' = ANY(COALESCE(pvt.genre_tags, ARRAY[]::text[]))
          OR 'naats' = ANY(COALESCE(pvt.genre_tags, ARRAY[]::text[]))
          OR 'nasheed' = ANY(COALESCE(pvt.genre_tags, ARRAY[]::text[]))
        )
        ELSE lower(COALESCE(pvt.category_slug, '')) = v_cat
      END
    );

  -- 1. Trending Now: recent plays / hot_play_count + recency, capped at max 2 per reciter & 1 per surah in top 12
  WITH ranked_trending AS (
    SELECT
      t.*,
      ROW_NUMBER() OVER (
        PARTITION BY t.reciter_id
        ORDER BY COALESCE(tr.hot_play_count, 0) DESC, t.is_featured DESC, t.created_at DESC, md5(t.id::text || current_date::text)
      ) AS rec_rn,
      CASE
        WHEN v_cat = 'quran' AND t.surah_number IS NOT NULL THEN
          ROW_NUMBER() OVER (
            PARTITION BY t.surah_number
            ORDER BY COALESCE(tr.hot_play_count, 0) DESC, t.is_featured DESC, md5(t.id::text || current_date::text)
          )
        ELSE 1
      END AS surah_rn,
      COALESCE(tr.hot_play_count, 0) AS hot_plays
    FROM tmp_cat_tracks t
    LEFT JOIN public.tracks tr ON tr.id = t.id
  ),
  picked_trending AS (
    SELECT *
    FROM ranked_trending
    WHERE rec_rn <= 2 AND surah_rn <= 1
    ORDER BY hot_plays DESC, rec_rn ASC, is_featured DESC, created_at DESC
    LIMIT v_lim
  )
  SELECT COALESCE(jsonb_agg(row_to_json(picked_trending)), '[]'::jsonb)
  INTO v_trending
  FROM picked_trending;

  -- 2. New Releases: newest uploads, partitioned by reciter_id with daily hash tie-breaker across all 114 Surahs
  WITH ranked_new AS (
    SELECT
      t.*,
      COALESCE(tr.hot_play_count, 0) AS hot_plays,
      ROW_NUMBER() OVER (
        PARTITION BY t.reciter_id
        ORDER BY t.created_at DESC, md5(t.id::text || current_date::text)
      ) AS rec_rn
    FROM tmp_cat_tracks t
    LEFT JOIN public.tracks tr ON tr.id = t.id
  ),
  picked_new AS (
    SELECT *
    FROM ranked_new
    WHERE rec_rn <= 2
    ORDER BY rec_rn ASC, created_at DESC, md5(id::text || current_date::text)
    LIMIT v_lim
  )
  SELECT COALESCE(jsonb_agg(row_to_json(picked_new)), '[]'::jsonb)
  INTO v_new_releases
  FROM picked_new;

  -- 3. Most Listened of All Time: hot_play_count / reciter_listeners DESC, max 2 per reciter in top 12
  WITH ranked_top AS (
    SELECT
      t.*,
      COALESCE(tr.hot_play_count, 0) AS hot_plays,
      COALESCE(r.monthly_listeners, 0) AS rec_monthly_listeners,
      ROW_NUMBER() OVER (
        PARTITION BY t.reciter_id
        ORDER BY COALESCE(tr.hot_play_count, 0) DESC, COALESCE(r.monthly_listeners, 0) DESC, t.is_featured DESC
      ) AS rec_rn
    FROM tmp_cat_tracks t
    LEFT JOIN public.tracks tr ON tr.id = t.id
    LEFT JOIN public.reciters r ON r.id = t.reciter_id
  ),
  picked_top AS (
    SELECT *
    FROM ranked_top
    WHERE rec_rn <= 2
    ORDER BY hot_plays DESC, rec_rn ASC, rec_monthly_listeners DESC
    LIMIT v_lim
  )
  SELECT COALESCE(jsonb_agg(row_to_json(picked_top)), '[]'::jsonb)
  INTO v_most_listened
  FROM picked_top;

  -- 4. Creators in this category ordered by total plays / listeners DESC
  WITH creator_stats AS (
    SELECT
      t.reciter_id,
      COUNT(*)::int AS category_track_count,
      SUM(COALESCE(tr.hot_play_count, 0))::bigint AS total_cat_plays
    FROM tmp_cat_tracks t
    LEFT JOIN public.tracks tr ON tr.id = t.id
    WHERE t.reciter_id IS NOT NULL
    GROUP BY t.reciter_id
  ),
  picked_creators AS (
    SELECT
      r.id,
      r.name,
      r.slug,
      r.avatar_url,
      r.verified_badge,
      r.role,
      r.creator_role,
      r.monthly_listeners,
      cs.category_track_count
    FROM creator_stats cs
    JOIN taffarus_api.public_verified_reciters r ON r.id = cs.reciter_id
    ORDER BY cs.total_cat_plays DESC, COALESCE(r.monthly_listeners, 0) DESC, cs.category_track_count DESC
    LIMIT 20
  )
  SELECT COALESCE(jsonb_agg(row_to_json(picked_creators)), '[]'::jsonb)
  INTO v_creators
  FROM picked_creators;

  RETURN jsonb_build_object(
    'category', v_cat,
    'trending', v_trending,
    'new_releases', v_new_releases,
    'most_listened', v_most_listened,
    'creators', v_creators
  );
END;
$$;


REVOKE ALL ON ALL FUNCTIONS IN SCHEMA taffarus_api FROM PUBLIC;
GRANT EXECUTE ON FUNCTION taffarus_api.subject() TO taffarus_member;
