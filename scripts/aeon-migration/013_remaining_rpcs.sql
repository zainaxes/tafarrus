-- =============================================================================
-- Taffarus YugabyteDB Aeon — 013 Remaining Worker Tables, View & RPCs
-- Keeps public.tracks and public.user_taste_profiles 100% column-identical
-- to Supabase (so audit.mjs stays clean). Uses sidecar tables where needed.
-- =============================================================================

-- 1. Missing Worker-referenced tables (RLS enabled, no public grants)
CREATE TABLE IF NOT EXISTS public.play_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL,
  creator_id uuid NOT NULL,
  user_id uuid NULL,
  session_id text NOT NULL,
  listen_seconds integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  country text,
  city text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_play_events_creator_created ON public.play_events (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_play_events_track_created ON public.play_events (track_id, created_at DESC);
ALTER TABLE public.play_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.telemetry_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  user_id uuid NULL,
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  surface text NOT NULL CHECK (surface IN ('lamhat','home','search','autoplay','full_player','scholar','collection')),
  event_type text NOT NULL CHECK (event_type IN ('impression','play_start','skip_fast','watch_mid','complete','replay','like','dislike','share','download','jump_to_full','seek_to','search_click')),
  position_sec integer DEFAULT 0,
  duration_sec integer DEFAULT 0,
  completion_ratio real DEFAULT 0,
  replay_count integer DEFAULT 0,
  context_bucket text NOT NULL,
  country text,
  city text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_telemetry_actor_created ON public.telemetry_events (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_track_event_created ON public.telemetry_events (track_id, event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_created ON public.telemetry_events (created_at DESC);
ALTER TABLE public.telemetry_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.actor_seen_items (
  actor_id text NOT NULL,
  track_id uuid NOT NULL,
  surface text NOT NULL DEFAULT 'lamhat',
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, track_id, surface)
);
CREATE INDEX IF NOT EXISTS idx_actor_seen_lookup ON public.actor_seen_items (actor_id, surface, seen_at DESC);
ALTER TABLE public.actor_seen_items ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.track_cooccurrence (
  track_a uuid NOT NULL,
  track_b uuid NOT NULL,
  co_score double precision NOT NULL,
  co_count integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (track_a, track_b)
);
CREATE INDEX IF NOT EXISTS idx_track_cooccurrence_score ON public.track_cooccurrence (track_a, co_score DESC);
ALTER TABLE public.track_cooccurrence ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.track_moment_heatmap (
  track_id uuid NOT NULL,
  bucket_idx integer NOT NULL,
  replay_hits integer DEFAULT 0,
  like_hits integer DEFAULT 0,
  seek_hits integer DEFAULT 0,
  share_hits integer DEFAULT 0,
  heat_score double precision DEFAULT 0,
  updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (track_id, bucket_idx)
);
ALTER TABLE public.track_moment_heatmap ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.track_bandit_stats (
  track_id uuid NOT NULL,
  context_bucket text NOT NULL,
  alpha double precision NOT NULL DEFAULT 2.0,
  beta double precision NOT NULL DEFAULT 2.0,
  impressions bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (track_id, context_bucket)
);
ALTER TABLE public.track_bandit_stats ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.search_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  query_raw text NOT NULL,
  query_normalized text NOT NULL,
  results_count integer NOT NULL DEFAULT 0,
  clicked_track_id uuid NULL,
  country text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_search_events_query_created ON public.search_events (query_normalized, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_events_created ON public.search_events (created_at DESC);
ALTER TABLE public.search_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.trending_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term text NOT NULL UNIQUE,
  source text NOT NULL CHECK (source IN ('internal_search','external_web','hijri_calendar','hybrid')),
  velocity_score double precision NOT NULL DEFAULT 0,
  matched_track_ids uuid[] DEFAULT '{}',
  region text DEFAULT 'GLOBAL',
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.trending_topics ENABLE ROW LEVEL SECURITY;

-- Sidecar metadata table for recommender highlights & trend scores (avoids altering public.tracks)
CREATE TABLE IF NOT EXISTS public.track_rec_metadata (
  track_id uuid PRIMARY KEY REFERENCES public.tracks(id) ON DELETE CASCADE,
  highlight_start_sec integer NOT NULL DEFAULT 0,
  highlight_end_sec integer NOT NULL DEFAULT 35,
  trend_score double precision NOT NULL DEFAULT 0,
  quality_score double precision NOT NULL DEFAULT 0.5,
  audio_dna jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.track_rec_metadata ENABLE ROW LEVEL SECURITY;

-- 2. Live item_quality_metrics view (exact schema from lawaih_rec_engine_v2.sql)
CREATE OR REPLACE VIEW public.item_quality_metrics
WITH (security_invoker = true) AS
WITH recent_events AS (
  SELECT
    e.item_id,
    e.item_type,
    e.user_id,
    e.event_type,
    e.listen_sec,
    e.duration_sec,
    e.is_ambient,
    e.entropy_weight,
    e.created_at
  FROM public.user_events e
  WHERE e.created_at >= now() - INTERVAL '14 days'
    AND e.entropy_weight >= 0.2
),
agg AS (
  SELECT
    item_id,
    item_type,
    COUNT(DISTINCT user_id) FILTER (
      WHERE created_at >= now() - INTERVAL '72 hours'
        AND ((coalesce(is_ambient, false) = false AND coalesce(listen_sec, 0) >= 30)
          OR (coalesce(is_ambient, false) = true AND coalesce(listen_sec, 0) >= 120)
          OR event_type IN ('complete', 'heartbeat_30s'))
    ) AS unique_listeners_72h,
    COUNT(*) FILTER (
      WHERE created_at >= now() - INTERVAL '72 hours'
        AND event_type IN ('play_start', 'heartbeat_30s', 'complete')
    ) AS plays_72h,
    COUNT(*) FILTER (
      WHERE event_type IN ('play_start', 'heartbeat_30s', 'complete')
    ) AS global_plays_14d,
    COUNT(DISTINCT user_id) AS unique_listeners_14d,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'complete' AND created_at >= now() - INTERVAL '72 hours'), 0) AS w_complete_72h,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type IN ('play_start', 'heartbeat_30s', 'complete', 'skip_early') AND created_at >= now() - INTERVAL '72 hours'), 0) AS w_starts_72h,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'skip_early' AND coalesce(listen_sec, 0) < 30), 0) AS w_early_skips,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type IN ('play_start', 'heartbeat_30s', 'complete', 'skip_early')), 0) AS w_starts_14d,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'save'), 0) AS w_saves,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'playlist_add'), 0) AS w_playlist_adds,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'share'), 0) AS w_shares,
    COALESCE(SUM(entropy_weight) FILTER (WHERE event_type = 'rewind_10s'), 0) AS w_rewinds
  FROM recent_events
  GROUP BY item_id, item_type
),
stats AS (
  SELECT
    COALESCE(AVG(plays_72h), 1.0) AS mean_plays_72h,
    GREATEST(COALESCE(STDDEV_POP(plays_72h), 1.0), 1.0) AS std_plays_72h
  FROM agg
)
SELECT
  a.item_id,
  a.item_type,
  a.unique_listeners_72h::integer AS unique_listeners_72h,
  a.global_plays_14d::integer AS global_plays,
  LEAST(1.0, a.w_complete_72h / GREATEST(1.0, a.w_starts_72h))::real AS completion_rate_72h,
  LEAST(1.0, a.w_early_skips / GREATEST(1.0, a.w_starts_14d))::real AS early_skip_rate_30s,
  LEAST(1.0, a.w_saves / GREATEST(1.0, a.unique_listeners_14d))::real AS save_rate,
  LEAST(1.0, a.w_playlist_adds / GREATEST(1.0, a.unique_listeners_14d))::real AS playlist_add_rate,
  LEAST(1.0, a.w_shares / GREATEST(1.0, a.unique_listeners_14d))::real AS share_rate,
  LEAST(1.0, a.w_rewinds / GREATEST(1.0, a.unique_listeners_14d))::real AS rewind_rate,
  (a.global_plays_14d::real / GREATEST(1.0, a.unique_listeners_14d::real))::real AS streams_per_listener,
  ((a.plays_72h - s.mean_plays_72h) / s.std_plays_72h)::real AS velocity_zscore_72h,
  now() AS refreshed_at
FROM agg a
CROSS JOIN stats s;

-- 3. Port remaining 6 Worker RPCs into taffarus_api

-- 3a. Safe self-healing duration RPC (PATCH /api/tracks/:id/duration)
CREATE OR REPLACE FUNCTION taffarus_api.heal_track_duration(
  p_track_id uuid,
  p_duration_sec integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_current integer;
BEGIN
  IF p_duration_sec IS NULL OR p_duration_sec < 1 OR p_duration_sec > 86400 THEN
    RETURN false;
  END IF;
  SELECT duration_sec INTO v_current FROM public.tracks WHERE id = p_track_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_current IS NULL OR v_current <= 0 OR v_current IN (260, 360, 420) OR ABS(v_current - p_duration_sec) > 2 THEN
    UPDATE public.tracks SET duration_sec = p_duration_sec WHERE id = p_track_id;
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

-- 3b. Monthly user-centric scholar payout computation (POST /api/v1/admin/payouts/run)
CREATE OR REPLACE FUNCTION taffarus_api.compute_monthly_scholar_payouts(
  p_period_month date DEFAULT date_trunc('month', now())::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_month_start timestamptz := date_trunc('month', p_period_month)::timestamptz;
  v_month_end   timestamptz := (date_trunc('month', p_period_month) + interval '1 month')::timestamptz;
  v_period_date date        := date_trunc('month', p_period_month)::date;
  v_rows_upserted integer   := 0;
BEGIN
  WITH active_subs AS (
    SELECT
      us.user_id,
      ROUND(us.monthly_amount_cents * 0.70)::integer AS creator_pool_cents
    FROM public.user_subscriptions us
    WHERE us.tier IN ('plus', 'patron')
      AND us.status = 'active'
      AND us.monthly_amount_cents > 0
  ),
  organic_listens AS (
    SELECT
      ue.user_id::uuid AS subscriber_id,
      t.reciter_id AS scholar_id,
      SUM(GREATEST(0, COALESCE(ue.listen_sec, 0)))::bigint AS listen_sec
    FROM public.user_events ue
    JOIN public.tracks t ON t.id = ue.item_id
    JOIN active_subs s ON s.user_id = ue.user_id::uuid
    WHERE ue.created_at >= v_month_start
      AND ue.created_at < v_month_end
      AND t.reciter_id IS NOT NULL
      AND COALESCE(ue.listen_sec, 0) >= 30
      AND ue.event_type IN ('play_complete', 'complete', 'play_30s', 'heartbeat_30s', 'rewind', 'rewind_10s', 'save')
      AND ue.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    GROUP BY ue.user_id::uuid, t.reciter_id
  ),
  subscriber_totals AS (
    SELECT subscriber_id, SUM(listen_sec)::numeric AS total_sec
    FROM organic_listens
    GROUP BY subscriber_id
    HAVING SUM(listen_sec) > 0
  ),
  sub_shares AS (
    SELECT
      ol.scholar_id,
      SUM(ol.listen_sec)::bigint AS verified_organic_sec,
      COUNT(DISTINCT ol.subscriber_id)::integer AS unique_plus_listeners,
      SUM(ROUND(s.creator_pool_cents * (ol.listen_sec::numeric / st.total_sec)))::integer AS subscription_share_cents
    FROM organic_listens ol
    JOIN subscriber_totals st ON st.subscriber_id = ol.subscriber_id
    JOIN active_subs s ON s.user_id = ol.subscriber_id
    GROUP BY ol.scholar_id
  ),
  patronage_totals AS (
    SELECT
      scholar_id,
      SUM(amount_cents)::integer AS patronage_cents
    FROM public.scholar_patronage_txns
    WHERE status = 'completed'
      AND created_at >= v_month_start
      AND created_at < v_month_end
    GROUP BY scholar_id
  ),
  combined AS (
    SELECT
      COALESCE(ss.scholar_id, pt.scholar_id) AS scholar_id,
      COALESCE(ss.verified_organic_sec, 0)::bigint AS verified_organic_sec,
      COALESCE(ss.unique_plus_listeners, 0)::integer AS unique_plus_listeners,
      COALESCE(ss.subscription_share_cents, 0)::integer AS subscription_share_cents,
      COALESCE(pt.patronage_cents, 0)::integer AS patronage_cents
    FROM sub_shares ss
    FULL OUTER JOIN patronage_totals pt ON pt.scholar_id = ss.scholar_id
  )
  INSERT INTO public.scholar_payout_ledger (
    period_month, scholar_id, verified_organic_sec, unique_plus_listeners,
    subscription_share_cents, patronage_cents, total_payout_cents, computed_at
  )
  SELECT
    v_period_date, c.scholar_id, c.verified_organic_sec, c.unique_plus_listeners,
    c.subscription_share_cents, c.patronage_cents,
    (c.subscription_share_cents + c.patronage_cents), now()
  FROM combined c
  ON CONFLICT (period_month, scholar_id) DO UPDATE SET
    verified_organic_sec     = EXCLUDED.verified_organic_sec,
    unique_plus_listeners    = EXCLUDED.unique_plus_listeners,
    subscription_share_cents = EXCLUDED.subscription_share_cents,
    patronage_cents          = EXCLUDED.patronage_cents,
    total_payout_cents       = EXCLUDED.total_payout_cents,
    computed_at              = now();

  GET DIAGNOSTICS v_rows_upserted = ROW_COUNT;
  RETURN jsonb_build_object(
    'ok', true,
    'period_month', v_period_date,
    'scholars_computed', v_rows_upserted
  );
END;
$$;

-- 3c. Creator diagnostics RPC (GET /api/studio/diagnostics?scholarId=...)
CREATE OR REPLACE FUNCTION taffarus_api.get_creator_diagnostics(p_scholar_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_scholar RECORD;
  v_tracks jsonb := '[]'::jsonb;
  v_heatmap jsonb := '[]'::jsonb;
  v_avg_save real := 0.0;
  v_avg_comp real := 0.0;
  v_avg_skip real := 0.0;
  v_avg_lamhat_conv real := 0.0;
  v_total_plays integer := 0;
  v_tier smallint := 1;
  v_tier_label text := 'Stage 1 · Seed Cohort Exploration';
BEGIN
  IF NOT taffarus_api.is_creator_owner(p_scholar_id) THEN
    RAISE EXCEPTION 'Insufficient privilege: caller does not own requested scholar diagnostics'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, name, slug, avatar_url, verified_badge, monthly_listeners_display
  INTO v_scholar
  FROM public.reciters
  WHERE id = p_scholar_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Scholar not found');
  END IF;

  WITH scholar_tracks AS (
    SELECT
      t.id AS track_id,
      t.title,
      t.category_slug,
      GREATEST(30, COALESCE(NULLIF(t.duration_sec, 0), 180)) AS duration_sec,
      COALESCE(t.cover_url, t.reciter_avatar_url) AS artwork_url,
      COALESCE(iqm.global_plays, 0) AS total_plays,
      COALESCE(iqm.completion_rate_72h, 0.62) AS completion_rate,
      COALESCE(iqm.save_rate, 0.06) AS save_rate,
      COALESCE(iqm.early_skip_rate_30s, 0.12) AS early_skip_rate,
      COALESCE(iqm.rewind_rate, 0.04) AS rewind_rate,
      COALESCE(iqm.velocity_zscore_72h, 0.0) AS velocity_zscore,
      COALESCE(ie.cold_start_stage, 1) AS cold_start_stage,
      COALESCE(lc.clip_start_sec, 0) AS clip_start_sec,
      COALESCE(lc.clip_end_sec, 30) AS clip_end_sec,
      COALESCE(lc.hook_source, 'auto_verse_boundary') AS hook_source,
      COALESCE(lc.replay_rate, 0.0) AS lamhat_replay_rate,
      COALESCE(lc.conversion_to_full_rate, 0.0) AS lamhat_to_full_rate
    FROM taffarus_api.public_verified_tracks t
    LEFT JOIN public.item_quality_metrics iqm ON iqm.item_id = t.id
    LEFT JOIN public.item_embeddings ie ON ie.item_id = t.id
    LEFT JOIN public.lamhat_clips lc ON lc.track_id = t.id
    WHERE t.reciter_id = p_scholar_id
    ORDER BY COALESCE(iqm.global_plays, 0) DESC, t.created_at DESC NULLS LAST
    LIMIT 30
  )
  SELECT
    COALESCE(SUM(total_plays)::integer, 0),
    COALESCE(AVG(save_rate)::real, 0.0),
    COALESCE(AVG(completion_rate)::real, 0.0),
    COALESCE(AVG(early_skip_rate)::real, 0.0),
    COALESCE(AVG(lamhat_to_full_rate)::real, 0.0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'track_id', track_id,
          'title', title,
          'category_slug', category_slug,
          'duration_sec', duration_sec,
          'artwork_url', artwork_url,
          'total_plays', total_plays,
          'completion_rate', ROUND(completion_rate::numeric, 3),
          'save_rate', ROUND(save_rate::numeric, 3),
          'early_skip_rate', ROUND(early_skip_rate::numeric, 3),
          'rewind_rate', ROUND(rewind_rate::numeric, 3),
          'velocity_zscore', ROUND(velocity_zscore::numeric, 2),
          'cold_start_stage', cold_start_stage,
          'clip_start_sec', clip_start_sec,
          'clip_end_sec', clip_end_sec,
          'hook_source', hook_source,
          'lamhat_replay_rate', ROUND(lamhat_replay_rate::numeric, 3),
          'lamhat_to_full_rate', ROUND(lamhat_to_full_rate::numeric, 3)
        )
      ),
      '[]'::jsonb
    )
  INTO v_total_plays, v_avg_save, v_avg_comp, v_avg_skip, v_avg_lamhat_conv, v_tracks
  FROM scholar_tracks;

  IF v_total_plays >= 500 AND v_avg_comp >= 0.65 AND v_avg_skip < 0.22 THEN
    v_tier := 4; v_tier_label := 'Stage 4 · Trending & Featured';
  ELSIF v_total_plays >= 150 AND v_avg_comp >= 0.55 AND v_avg_skip < 0.28 THEN
    v_tier := 3; v_tier_label := 'Stage 3 · Weekly Noor Discovery';
  ELSIF v_total_plays >= 25 AND v_avg_skip < 0.32 THEN
    v_tier := 2; v_tier_label := 'Stage 2 · Radio & Autoplay Rotation';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'track_id', h.item_id,
        'track_title', t.title,
        'second', h.bucket_5s * 5,
        'rewind_count', h.rewind_count
      ) ORDER BY h.rewind_count DESC
    ),
    '[]'::jsonb
  )
  INTO v_heatmap
  FROM (
    SELECT tr.item_id, tr.bucket_5s, tr.rewind_count
    FROM public.track_rewind_heatmaps tr
    JOIN taffarus_api.public_verified_tracks pt ON pt.id = tr.item_id
    WHERE pt.reciter_id = p_scholar_id
    ORDER BY tr.rewind_count DESC
    LIMIT 24
  ) h
  JOIN taffarus_api.public_verified_tracks t ON t.id = h.item_id;

  RETURN jsonb_build_object(
    'ok', true,
    'scholar', jsonb_build_object(
      'id', v_scholar.id,
      'name', v_scholar.name,
      'slug', v_scholar.slug,
      'avatar_url', v_scholar.avatar_url,
      'verified_badge', v_scholar.verified_badge,
      'monthly_listeners_display', v_scholar.monthly_listeners_display
    ),
    'algorithmic_tier', v_tier,
    'algorithmic_tier_label', v_tier_label,
    'summary', jsonb_build_object(
      'total_plays', v_total_plays,
      'save_rate', ROUND(v_avg_save::numeric, 3),
      'completion_rate', ROUND(v_avg_comp::numeric, 3),
      'early_skip_rate', ROUND(v_avg_skip::numeric, 3),
      'lamhat_to_full_rate', ROUND(v_avg_lamhat_conv::numeric, 3)
    ),
    'tracks', v_tracks,
    'rewind_heatmap', v_heatmap
  );
END;
$$;

-- 3d. Nightly collaborative co-occurrence refresh
CREATE OR REPLACE FUNCTION taffarus_api.recompute_track_cooccurrence(
  p_lookback_days integer DEFAULT 45
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_upserted integer := 0;
BEGIN
  WITH positive_events AS (
    SELECT
      actor_id,
      track_id,
      date_trunc('day', created_at) AS session_day,
      MAX(exp(-EXTRACT(EPOCH FROM (now() - created_at)) / (86400.0 * 21.0))) AS decay_weight
    FROM public.telemetry_events
    WHERE created_at >= now() - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_lookback_days, 45))))
      AND event_type IN ('complete', 'replay', 'like', 'share', 'download', 'jump_to_full')
    GROUP BY actor_id, track_id, date_trunc('day', created_at)
  ),
  item_counts AS (
    SELECT track_id, SUM(decay_weight) AS weighted_cnt
    FROM positive_events
    GROUP BY track_id
  ),
  pairs AS (
    SELECT
      a.track_id AS track_a,
      b.track_id AS track_b,
      COUNT(*)::integer AS co_count,
      SUM(LEAST(a.decay_weight, b.decay_weight)) AS weighted_pair_count
    FROM positive_events a
    JOIN positive_events b
      ON a.actor_id = b.actor_id
     AND a.session_day = b.session_day
     AND a.track_id <> b.track_id
    GROUP BY a.track_id, b.track_id
  ),
  scored AS (
    SELECT
      p.track_a,
      p.track_b,
      p.co_count,
      (p.weighted_pair_count / GREATEST(sqrt(ia.weighted_cnt * ib.weighted_cnt), 1e-6)) AS co_score,
      ROW_NUMBER() OVER (PARTITION BY p.track_a ORDER BY (p.weighted_pair_count / GREATEST(sqrt(ia.weighted_cnt * ib.weighted_cnt), 1e-6)) DESC) AS rn
    FROM pairs p
    JOIN item_counts ia ON ia.track_id = p.track_a
    JOIN item_counts ib ON ib.track_id = p.track_b
  )
  INSERT INTO public.track_cooccurrence (track_a, track_b, co_score, co_count, updated_at)
  SELECT track_a, track_b, co_score, co_count, now()
  FROM scored
  WHERE rn <= 30
  ON CONFLICT (track_a, track_b) DO UPDATE SET
    co_score = EXCLUDED.co_score,
    co_count = EXCLUDED.co_count,
    updated_at = now();

  GET DIAGNOSTICS v_upserted = ROW_COUNT;
  RETURN v_upserted;
END;
$$;

-- 3e. Nightly track highlights refresh (writes sidecar public.track_rec_metadata)
CREATE OR REPLACE FUNCTION taffarus_api.recompute_track_highlights()
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  WITH window_scores AS (
    SELECT
      h.track_id,
      h.bucket_idx AS start_bucket,
      SUM(h2.heat_score) AS window_heat
    FROM public.track_moment_heatmap h
    JOIN public.track_moment_heatmap h2
      ON h2.track_id = h.track_id
     AND h2.bucket_idx BETWEEN h.bucket_idx AND h.bucket_idx + 6
    GROUP BY h.track_id, h.bucket_idx
  ),
  best_window AS (
    SELECT DISTINCT ON (track_id)
      track_id,
      start_bucket * 5 AS best_start_sec
    FROM window_scores
    ORDER BY track_id, window_heat DESC, start_bucket ASC
  ),
  computed AS (
    SELECT
      t.id AS track_id,
      GREATEST(0, COALESCE(bw.best_start_sec, ROUND(COALESCE(t.duration_sec, 0) * 0.2)::integer)) AS h_start,
      LEAST(
        GREATEST(COALESCE(t.duration_sec, 40), 40),
        GREATEST(0, COALESCE(bw.best_start_sec, ROUND(COALESCE(t.duration_sec, 0) * 0.2)::integer)) + 35
      ) AS h_end
    FROM public.tracks t
    LEFT JOIN best_window bw ON bw.track_id = t.id
    WHERE COALESCE(t.duration_sec, 0) >= 45
  )
  INSERT INTO public.track_rec_metadata (track_id, highlight_start_sec, highlight_end_sec, updated_at)
  SELECT track_id, h_start, h_end, now()
  FROM computed
  ON CONFLICT (track_id) DO UPDATE SET
    highlight_start_sec = EXCLUDED.highlight_start_sec,
    highlight_end_sec = EXCLUDED.highlight_end_sec,
    updated_at = now();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

-- 3f. High-speed candidate retrieval RPC (real[] cosine similarity via taffarus_api.cosine_distance)
CREATE OR REPLACE FUNCTION taffarus_api.get_recommendation_candidates(
  p_actor_id text,
  p_surface text,
  p_context_bucket text,
  p_limit integer DEFAULT 160
)
RETURNS TABLE (
  track_id uuid,
  title text,
  cover_url text,
  audio_url text,
  video_url text,
  media_type text,
  category text,
  scholar_id uuid,
  duration_seconds integer,
  is_lamhat boolean,
  highlight_start_sec integer,
  highlight_end_sec integer,
  trend_score double precision,
  quality_score double precision,
  bandit_alpha double precision,
  bandit_beta double precision,
  collab_score double precision,
  long_term_sim double precision,
  session_sim double precision,
  is_virtual_highlight boolean
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, taffarus_api, public, pg_temp
AS $$
DECLARE
  v_session_vec real[];
  v_long_vec real[];
  v_recent_ids uuid[] := '{}';
  v_skip_ids uuid[] := '{}';
  v_seen_interval interval := interval '14 days';
  v_unseen_count integer := 0;
  v_lim integer := GREATEST(1, LEAST(COALESCE(p_limit, 160), 250));
BEGIN
  SELECT utp.session_vector, utp.long_term_vector, COALESCE(utp.blocked_item_ids, '{}')
  INTO v_session_vec, v_long_vec, v_skip_ids
  FROM public.user_taste_profiles utp
  WHERE utp.user_id = p_actor_id;

  SELECT COALESCE(array_agg(DISTINCT te.track_id), '{}')
  INTO v_recent_ids
  FROM (
    SELECT t2.track_id FROM public.telemetry_events t2
    WHERE t2.actor_id = p_actor_id
      AND t2.event_type IN ('complete', 'replay', 'like', 'share', 'download')
    ORDER BY t2.created_at DESC LIMIT 10
  ) te;

  SELECT COUNT(*) INTO v_unseen_count
  FROM (
    SELECT 1
    FROM taffarus_api.public_verified_tracks t
    WHERE NOT EXISTS (
      SELECT 1 FROM public.actor_seen_items s
      WHERE s.actor_id = p_actor_id
        AND s.surface = p_surface
        AND s.track_id = t.id
        AND s.seen_at >= now() - interval '14 days'
    )
    LIMIT 25
  ) chk;

  IF v_unseen_count < 20 THEN
    v_seen_interval := interval '24 hours';
  END IF;

  RETURN QUERY
  WITH excluded AS (
    SELECT s.track_id FROM public.actor_seen_items s
    WHERE s.actor_id = p_actor_id
      AND s.surface = p_surface
      AND s.seen_at >= now() - v_seen_interval
    UNION
    SELECT unnest(v_skip_ids) AS track_id
  ),
  leg_collab AS (
    SELECT c.track_b AS tid, MAX(c.co_score) AS collab_s
    FROM public.track_cooccurrence c
    WHERE cardinality(v_recent_ids) > 0
      AND c.track_a = ANY(v_recent_ids)
      AND NOT EXISTS (SELECT 1 FROM excluded e WHERE e.track_id = c.track_b)
    GROUP BY c.track_b
    ORDER BY MAX(c.co_score) DESC
    LIMIT 30
  ),
  leg_trend AS (
    SELECT t.id AS tid, 0::double precision AS collab_s
    FROM taffarus_api.public_verified_tracks t
    LEFT JOIN public.track_rec_metadata rm ON rm.track_id = t.id
    WHERE NOT EXISTS (SELECT 1 FROM excluded e WHERE e.track_id = t.id)
    ORDER BY COALESCE(rm.trend_score, 0) DESC, t.is_featured DESC, t.created_at DESC
    LIMIT v_lim
  ),
  pool AS (
    SELECT tid, MAX(collab_s) AS collab_s
    FROM (
      SELECT tid, collab_s FROM leg_collab
      UNION ALL
      SELECT tid, collab_s FROM leg_trend
    ) u
    GROUP BY tid
    LIMIT v_lim
  )
  SELECT
    t.id AS track_id,
    t.title,
    t.cover_url,
    COALESCE(t.audio_64k_url, t.audio_320k_url) AS audio_url,
    t.video_url,
    COALESCE(t.media_type, 'audio') AS media_type,
    COALESCE(t.category_slug, 'general') AS category,
    t.reciter_id AS scholar_id,
    COALESCE(t.duration_sec, 0) AS duration_seconds,
    (t.media_type = 'clip' OR t.clip_source IS NOT NULL) AS is_lamhat,
    COALESCE(rm.highlight_start_sec, 0) AS highlight_start_sec,
    COALESCE(rm.highlight_end_sec, 35) AS highlight_end_sec,
    COALESCE(rm.trend_score, 0)::double precision AS trend_score,
    COALESCE(rm.quality_score, 0.5 + LEAST(0.4, COALESCE(iqm.completion_rate_72h, 0) * 0.4))::double precision AS quality_score,
    COALESCE(bs.alpha, 2.0)::double precision AS bandit_alpha,
    COALESCE(bs.beta, 2.0)::double precision AS bandit_beta,
    COALESCE(p.collab_s, 0.0)::double precision AS collab_score,
    CASE
      WHEN v_long_vec IS NOT NULL AND ie.embedding IS NOT NULL
        THEN GREATEST(0.0, 1.0 - taffarus_api.cosine_distance(ie.embedding, v_long_vec))::double precision
      ELSE 0.0::double precision
    END AS long_term_sim,
    CASE
      WHEN v_session_vec IS NOT NULL AND ie.embedding IS NOT NULL
        THEN GREATEST(0.0, 1.0 - taffarus_api.cosine_distance(ie.embedding, v_session_vec))::double precision
      ELSE 0.0::double precision
    END AS session_sim,
    (COALESCE(rm.highlight_start_sec, 0) > 0) AS is_virtual_highlight
  FROM pool p
  JOIN taffarus_api.public_verified_tracks t ON t.id = p.tid
  LEFT JOIN public.track_rec_metadata rm ON rm.track_id = t.id
  LEFT JOIN public.item_embeddings ie ON ie.item_id = t.id
  LEFT JOIN public.item_quality_metrics iqm ON iqm.item_id = t.id
  LEFT JOIN public.track_bandit_stats bs ON bs.track_id = t.id AND bs.context_bucket = p_context_bucket
  LIMIT v_lim;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA taffarus_api FROM PUBLIC;
GRANT EXECUTE ON FUNCTION taffarus_api.subject() TO taffarus_member;
