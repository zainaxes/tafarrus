-- ============================================================================
-- TAFFARUS PRODUCTION REAL-TIME PLATFORM & CREATOR STUDIO — PHASE 1 MIGRATION
-- File: supabase/migrations/20261215_realtime_analytics_and_social.sql
--
-- Scope:
--   1. Idempotent counter & attribution extensions to existing tracks/profile tables
--   2. Real-time social graph tables (likes, saves, shares, follows, comments, notifications)
--   3. Telemetry & analytics tables (sessions, 100-bucket retention, minutely/daily/geo/traffic/heatmap/device-lang)
--   4. Composite B-tree indexes optimized for Studio & edge ingestion paths
--   5. Strict Row-Level Security (RLS) on every table
--   6. Atomic SECURITY DEFINER (SET search_path = public, pg_temp) RPCs
--   7. Narrow Supabase Realtime publication & guarded pg_cron pruning job
--
-- 100% idempotent & safe to re-run via `supabase db push` or SQL Editor.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. EXTEND EXISTING TABLES (ZERO DUPLICATION, ZERO REGRESSION)
-- ============================================================================

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS uploaded_by UUID,
  ADD COLUMN IF NOT EXISTS creator_id UUID,
  ADD COLUMN IF NOT EXISTS language TEXT,
  ADD COLUMN IF NOT EXISTS views_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_viewers_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS impressions_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS likes_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS saves_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shares_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS avg_retention_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ctr_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ;

-- Backfill tracks.creator_id from uploaded_by / reciter_id without touching existing non-null values
UPDATE public.tracks
SET creator_id = COALESCE(uploaded_by, reciter_id)
WHERE creator_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_creator_created
  ON public.tracks (creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tracks_uploaded_by_created
  ON public.tracks (uploaded_by, created_at DESC)
  WHERE uploaded_by IS NOT NULL;

-- Safely extend existing creator / user profile tables (whichever exist in this project)
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['creator_profiles', 'user_profiles', 'profiles'] LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I
           ADD COLUMN IF NOT EXISTS followers_count BIGINT NOT NULL DEFAULT 0,
           ADD COLUMN IF NOT EXISTS following_count BIGINT NOT NULL DEFAULT 0,
           ADD COLUMN IF NOT EXISTS total_views_count BIGINT NOT NULL DEFAULT 0,
           ADD COLUMN IF NOT EXISTS total_watch_time_seconds BIGINT NOT NULL DEFAULT 0',
        v_tbl
      );
    END IF;
  END LOOP;
END;
$$;

-- ============================================================================
-- 2. SOCIAL GRAPH TABLES
-- ============================================================================

-- 2a. Track Likes
CREATE TABLE IF NOT EXISTS public.track_likes (
  user_id UUID NOT NULL,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, track_id)
);

ALTER TABLE public.track_likes
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_track_likes_user_track_uniq
  ON public.track_likes (user_id, track_id);

CREATE INDEX IF NOT EXISTS idx_track_likes_track_created
  ON public.track_likes (track_id, created_at DESC);

-- Remove any legacy trigger that would double-increment tracks.likes_count alongside rpc_toggle_like
DROP TRIGGER IF EXISTS trg_sync_track_like_count ON public.track_likes;

-- 2b. Track Saves / Bookmarks
CREATE TABLE IF NOT EXISTS public.track_saves (
  user_id UUID NOT NULL,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  collection_name TEXT NOT NULL DEFAULT 'Saved',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_track_saves_user_created
  ON public.track_saves (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_track_saves_track
  ON public.track_saves (track_id);

-- 2c. Track Shares
CREATE TABLE IF NOT EXISTS public.track_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id UUID,
  visitor_hash TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (
    channel IN ('copy_link', 'whatsapp', 'telegram', 'x', 'instagram', 'native_share', 'embed', 'other')
  ),
  country_code CHAR(2) NOT NULL DEFAULT 'XX',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_track_shares_track_created
  ON public.track_shares (track_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_track_shares_track_channel
  ON public.track_shares (track_id, channel);

-- 2d. Creator Follows
CREATE TABLE IF NOT EXISTS public.creator_follows (
  follower_id UUID NOT NULL,
  creator_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, creator_id),
  CONSTRAINT chk_creator_follows_no_self CHECK (follower_id <> creator_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_follows_creator_created
  ON public.creator_follows (creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_creator_follows_follower_created
  ON public.creator_follows (follower_id, created_at DESC);

-- 2e. Track Comments (threaded, timestamped, creator-pinned/hearted)
CREATE TABLE IF NOT EXISTS public.track_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  parent_id UUID REFERENCES public.track_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  timestamp_seconds INTEGER CHECK (timestamp_seconds IS NULL OR timestamp_seconds >= 0),
  likes_count INTEGER NOT NULL DEFAULT 0,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_creator_hearted BOOLEAN NOT NULL DEFAULT false,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_track_comments_track_created
  ON public.track_comments (track_id, created_at DESC)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_track_comments_parent
  ON public.track_comments (parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_track_comments_user
  ON public.track_comments (user_id, created_at DESC);

-- 2f. User Notifications (safely extends existing table used by moderation alerts)
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  recipient_id UUID,
  actor_id UUID,
  kind TEXT,
  type TEXT,
  title TEXT,
  message TEXT,
  entity_type TEXT,
  entity_id UUID,
  related_item_id UUID,
  related_item_title TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_notifications
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS recipient_id UUID,
  ADD COLUMN IF NOT EXISTS actor_id UUID,
  ADD COLUMN IF NOT EXISTS kind TEXT,
  ADD COLUMN IF NOT EXISTS type TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS entity_type TEXT,
  ADD COLUMN IF NOT EXISTS entity_id UUID,
  ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.user_notifications
SET recipient_id = user_id
WHERE recipient_id IS NULL AND user_id IS NOT NULL;

UPDATE public.user_notifications
SET user_id = recipient_id
WHERE user_id IS NULL AND recipient_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_notifications_recipient_created
  ON public.user_notifications (recipient_id, created_at DESC)
  WHERE recipient_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON public.user_notifications (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

-- ============================================================================
-- 3. REAL-TIME TELEMETRY & CREATOR ANALYTICS TABLES
-- ============================================================================

-- 3a. Playback Sessions (active listener tracking + 30m anti-bot view deduplication)
CREATE TABLE IF NOT EXISTS public.playback_sessions (
  session_id UUID PRIMARY KEY,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  user_id UUID,
  visitor_hash TEXT NOT NULL,
  traffic_source TEXT NOT NULL DEFAULT 'direct',
  surface TEXT NOT NULL DEFAULT 'web',
  device_type TEXT NOT NULL DEFAULT 'unknown',
  os_family TEXT NOT NULL DEFAULT 'unknown',
  country_code CHAR(2) NOT NULL DEFAULT 'XX',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  app_language TEXT NOT NULL DEFAULT 'en',
  content_language TEXT NOT NULL DEFAULT 'unknown',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accumulated_watch_seconds INTEGER NOT NULL DEFAULT 0,
  max_position_seconds INTEGER NOT NULL DEFAULT 0,
  view_counted BOOLEAN NOT NULL DEFAULT false,
  is_returning_visitor BOOLEAN NOT NULL DEFAULT false,
  is_completed BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_active_creator
  ON public.playback_sessions (creator_id, last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_active_track
  ON public.playback_sessions (track_id, last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_dedupe
  ON public.playback_sessions (visitor_hash, track_id, last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_creator_visitor
  ON public.playback_sessions (creator_id, visitor_hash, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_prune
  ON public.playback_sessions (last_heartbeat_at);

-- 3b. 100-Bucket Retention Curves & Replay Spikes (0..99%)
CREATE TABLE IF NOT EXISTS public.track_retention_buckets (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  bucket_pct SMALLINT NOT NULL CHECK (bucket_pct BETWEEN 0 AND 99),
  active_sessions BIGINT NOT NULL DEFAULT 0,
  replay_hits BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (track_id, bucket_pct)
);

-- 3c. Minutely Rollups (powers live 60-minute & 48-hour Creator Studio charts)
CREATE TABLE IF NOT EXISTS public.track_metrics_minutely (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  minute_bucket TIMESTAMPTZ NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  watch_time_seconds INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  likes_delta INTEGER NOT NULL DEFAULT 0,
  saves_delta INTEGER NOT NULL DEFAULT 0,
  shares_delta INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, minute_bucket)
);

CREATE INDEX IF NOT EXISTS idx_track_metrics_minutely_creator_bucket
  ON public.track_metrics_minutely (creator_id, minute_bucket DESC);

CREATE INDEX IF NOT EXISTS idx_track_metrics_minutely_bucket
  ON public.track_metrics_minutely (minute_bucket DESC);

-- 3d. Daily Track Rollups (powers 7d / 28d / 90d / 365d / Lifetime)
CREATE TABLE IF NOT EXISTS public.track_metrics_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  views BIGINT NOT NULL DEFAULT 0,
  unique_viewers BIGINT NOT NULL DEFAULT 0,
  new_viewers BIGINT NOT NULL DEFAULT 0,
  returning_viewers BIGINT NOT NULL DEFAULT 0,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  likes_delta INTEGER NOT NULL DEFAULT 0,
  saves_delta INTEGER NOT NULL DEFAULT 0,
  shares_delta INTEGER NOT NULL DEFAULT 0,
  comments_delta INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day)
);

CREATE INDEX IF NOT EXISTS idx_track_metrics_daily_creator_day
  ON public.track_metrics_daily (creator_id, day DESC);

CREATE INDEX IF NOT EXISTS idx_track_metrics_daily_track_day
  ON public.track_metrics_daily (track_id, day DESC);

-- 3e. Daily Geo Rollups (Country -> Region -> City from Cloudflare request.cf)
CREATE TABLE IF NOT EXISTS public.track_geo_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  country_code CHAR(2) NOT NULL DEFAULT 'XX',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  views BIGINT NOT NULL DEFAULT 0,
  unique_viewers BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, country_code, region, city)
);

CREATE INDEX IF NOT EXISTS idx_track_geo_daily_creator_day_country
  ON public.track_geo_daily (creator_id, day DESC, country_code);

CREATE INDEX IF NOT EXISTS idx_track_geo_daily_track_day_country
  ON public.track_geo_daily (track_id, day DESC, country_code);

-- 3f. Daily Traffic Source & CTR Rollups
CREATE TABLE IF NOT EXISTS public.track_traffic_daily (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL,
  day DATE NOT NULL,
  source TEXT NOT NULL,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  views BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, day, source)
);

CREATE INDEX IF NOT EXISTS idx_track_traffic_daily_creator_day_source
  ON public.track_traffic_daily (creator_id, day DESC, source);

CREATE INDEX IF NOT EXISTS idx_track_traffic_daily_track_day
  ON public.track_traffic_daily (track_id, day DESC);

-- 3g. Creator Audience Active Hours 7x24 Matrix (UTC)
CREATE TABLE IF NOT EXISTS public.creator_audience_hourly_heatmap (
  creator_id UUID NOT NULL,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  hour_utc SMALLINT NOT NULL CHECK (hour_utc BETWEEN 0 AND 23),
  active_listeners BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, day_of_week, hour_utc)
);

-- 3h. Daily Device, Surface & Language Rollups (supports creator-level & per-track drill-down)
CREATE TABLE IF NOT EXISTS public.creator_device_lang_daily (
  creator_id UUID NOT NULL,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'unknown',
  surface TEXT NOT NULL DEFAULT 'web',
  app_language TEXT NOT NULL DEFAULT 'en',
  content_language TEXT NOT NULL DEFAULT 'unknown',
  views BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (creator_id, track_id, day, device_type, surface, app_language, content_language)
);

CREATE INDEX IF NOT EXISTS idx_creator_device_lang_daily_creator_day
  ON public.creator_device_lang_daily (creator_id, day DESC);

CREATE INDEX IF NOT EXISTS idx_creator_device_lang_daily_track_day
  ON public.creator_device_lang_daily (track_id, day DESC);

-- ============================================================================
-- 4. OWNERSHIP & AUTHORIZATION HELPER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.resolve_track_creator_id(p_track_id UUID)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_creator_id UUID;
  v_reciter_id UUID;
BEGIN
  SELECT COALESCE(t.creator_id, t.uploaded_by), t.reciter_id
  INTO v_creator_id, v_reciter_id
  FROM public.tracks t
  WHERE t.id = p_track_id;

  IF v_creator_id IS NOT NULL THEN
    RETURN v_creator_id;
  END IF;

  IF v_reciter_id IS NOT NULL AND to_regclass('public.creator_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT id FROM public.creator_profiles WHERE linked_reciter_id = $1 LIMIT 1'
      INTO v_creator_id
      USING v_reciter_id;
  END IF;

  RETURN COALESCE(v_creator_id, v_reciter_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.is_creator_owner(p_creator_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_ok BOOLEAN := false;
BEGIN
  IF v_jwt_role = 'service_role' OR current_user = 'service_role' THEN
    RETURN true;
  END IF;

  IF v_uid IS NULL OR p_creator_id IS NULL THEN
    RETURN false;
  END IF;

  IF v_uid = p_creator_id THEN
    RETURN true;
  END IF;

  IF to_regclass('public.creator_profiles') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1 FROM public.creator_profiles cp
         WHERE cp.id = $1
           AND COALESCE(cp.is_banned, false) = false
           AND (cp.role = ''admin'' OR cp.linked_reciter_id = $2)
       )'
      INTO v_ok
      USING v_uid, p_creator_id;
    IF COALESCE(v_ok, false) THEN
      RETURN true;
    END IF;
  END IF;

  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1 FROM public.user_profiles up
         WHERE up.id = $1
           AND (up.role = ''admin'' OR up.verified_scholar_id = $2)
       )'
      INTO v_ok
      USING v_uid, p_creator_id;
    IF COALESCE(v_ok, false) THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$$;

-- ============================================================================
-- 5. STRICT ROW-LEVEL SECURITY (RLS) ON EVERY NEW & EXTENDED TABLE
-- ============================================================================

ALTER TABLE public.track_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playback_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_retention_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_metrics_minutely ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_metrics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_geo_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_traffic_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_audience_hourly_heatmap ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_device_lang_daily ENABLE ROW LEVEL SECURITY;

-- Social Graph RLS Policies
DROP POLICY IF EXISTS "track_likes_public_read" ON public.track_likes;
CREATE POLICY "track_likes_public_read" ON public.track_likes
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "track_likes_own_insert" ON public.track_likes;
CREATE POLICY "track_likes_own_insert" ON public.track_likes
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "track_likes_own_delete" ON public.track_likes;
CREATE POLICY "track_likes_own_delete" ON public.track_likes
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "track_saves_own_all" ON public.track_saves;
CREATE POLICY "track_saves_own_all" ON public.track_saves
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "track_shares_creator_read" ON public.track_shares;
CREATE POLICY "track_shares_creator_read" ON public.track_shares
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(public.resolve_track_creator_id(track_id)));

DROP POLICY IF EXISTS "creator_follows_public_read" ON public.creator_follows;
CREATE POLICY "creator_follows_public_read" ON public.creator_follows
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "creator_follows_own_insert" ON public.creator_follows;
CREATE POLICY "creator_follows_own_insert" ON public.creator_follows
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = follower_id AND follower_id <> creator_id);

DROP POLICY IF EXISTS "creator_follows_own_delete" ON public.creator_follows;
CREATE POLICY "creator_follows_own_delete" ON public.creator_follows
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = follower_id);

DROP POLICY IF EXISTS "track_comments_public_read" ON public.track_comments;
CREATE POLICY "track_comments_public_read" ON public.track_comments
  FOR SELECT USING (is_deleted = false);

DROP POLICY IF EXISTS "track_comments_own_insert" ON public.track_comments;
CREATE POLICY "track_comments_own_insert" ON public.track_comments
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "track_comments_own_or_creator_update" ON public.track_comments;
CREATE POLICY "track_comments_own_or_creator_update" ON public.track_comments
  FOR UPDATE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_creator_owner(public.resolve_track_creator_id(track_id))
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR public.is_creator_owner(public.resolve_track_creator_id(track_id))
  );

DROP POLICY IF EXISTS "track_comments_own_or_creator_delete" ON public.track_comments;
CREATE POLICY "track_comments_own_or_creator_delete" ON public.track_comments
  FOR DELETE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_creator_owner(public.resolve_track_creator_id(track_id))
  );

DROP POLICY IF EXISTS "user_notifications_own_select" ON public.user_notifications;
CREATE POLICY "user_notifications_own_select" ON public.user_notifications
  FOR SELECT TO authenticated
  USING (COALESCE(recipient_id, user_id) = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_notifications_own_update" ON public.user_notifications;
CREATE POLICY "user_notifications_own_update" ON public.user_notifications
  FOR UPDATE TO authenticated
  USING (COALESCE(recipient_id, user_id) = (SELECT auth.uid()))
  WITH CHECK (COALESCE(recipient_id, user_id) = (SELECT auth.uid()));

-- Analytics Tables RLS Policies: Creator-owner SELECT ONLY, ZERO direct client writes
DROP POLICY IF EXISTS "playback_sessions_creator_select" ON public.playback_sessions;
CREATE POLICY "playback_sessions_creator_select" ON public.playback_sessions
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "track_retention_buckets_creator_select" ON public.track_retention_buckets;
CREATE POLICY "track_retention_buckets_creator_select" ON public.track_retention_buckets
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(public.resolve_track_creator_id(track_id)));

DROP POLICY IF EXISTS "track_metrics_minutely_creator_select" ON public.track_metrics_minutely;
CREATE POLICY "track_metrics_minutely_creator_select" ON public.track_metrics_minutely
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "track_metrics_daily_creator_select" ON public.track_metrics_daily;
CREATE POLICY "track_metrics_daily_creator_select" ON public.track_metrics_daily
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "track_geo_daily_creator_select" ON public.track_geo_daily;
CREATE POLICY "track_geo_daily_creator_select" ON public.track_geo_daily
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "track_traffic_daily_creator_select" ON public.track_traffic_daily;
CREATE POLICY "track_traffic_daily_creator_select" ON public.track_traffic_daily
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "creator_audience_hourly_heatmap_creator_select" ON public.creator_audience_hourly_heatmap;
CREATE POLICY "creator_audience_hourly_heatmap_creator_select" ON public.creator_audience_hourly_heatmap
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

DROP POLICY IF EXISTS "creator_device_lang_daily_creator_select" ON public.creator_device_lang_daily;
CREATE POLICY "creator_device_lang_daily_creator_select" ON public.creator_device_lang_daily
  FOR SELECT TO authenticated
  USING (public.is_creator_owner(creator_id));

-- Explicit Table Grants (lock down analytics writes strictly to service_role)
REVOKE INSERT, UPDATE, DELETE ON
  public.track_shares,
  public.playback_sessions,
  public.track_retention_buckets,
  public.track_metrics_minutely,
  public.track_metrics_daily,
  public.track_geo_daily,
  public.track_traffic_daily,
  public.creator_audience_hourly_heatmap,
  public.creator_device_lang_daily
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.track_likes, public.creator_follows, public.track_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.track_likes, public.creator_follows TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.track_saves, public.track_comments TO authenticated;
GRANT SELECT, UPDATE ON public.user_notifications TO authenticated;
GRANT SELECT ON
  public.track_shares,
  public.playback_sessions,
  public.track_retention_buckets,
  public.track_metrics_minutely,
  public.track_metrics_daily,
  public.track_geo_daily,
  public.track_traffic_daily,
  public.creator_audience_hourly_heatmap,
  public.creator_device_lang_daily
TO authenticated;

GRANT ALL ON
  public.track_likes,
  public.track_saves,
  public.track_shares,
  public.creator_follows,
  public.track_comments,
  public.user_notifications,
  public.playback_sessions,
  public.track_retention_buckets,
  public.track_metrics_minutely,
  public.track_metrics_daily,
  public.track_geo_daily,
  public.track_traffic_daily,
  public.creator_audience_hourly_heatmap,
  public.creator_device_lang_daily
TO service_role;

-- ============================================================================
-- 6. ATOMIC COMMENT COUNTER TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_track_comments_counter()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_delta INTEGER := 0;
  v_track_id UUID;
  v_creator_id UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT NEW.is_deleted THEN
      v_delta := 1;
      v_track_id := NEW.track_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF NOT OLD.is_deleted THEN
      v_delta := -1;
      v_track_id := OLD.track_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.is_deleted = false AND NEW.is_deleted = true THEN
      v_delta := -1;
      v_track_id := NEW.track_id;
    ELSIF OLD.is_deleted = true AND NEW.is_deleted = false THEN
      v_delta := 1;
      v_track_id := NEW.track_id;
    END IF;
  END IF;

  IF v_delta <> 0 AND v_track_id IS NOT NULL THEN
    UPDATE public.tracks
    SET comments_count = GREATEST(0, comments_count + v_delta),
        last_activity_at = now()
    WHERE id = v_track_id;

    v_creator_id := public.resolve_track_creator_id(v_track_id);
    IF v_creator_id IS NOT NULL THEN
      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, comments_delta)
      VALUES (v_track_id, v_creator_id, (now() AT TIME ZONE 'UTC')::date, v_delta)
      ON CONFLICT (track_id, day) DO UPDATE
      SET comments_delta = public.track_metrics_daily.comments_delta + EXCLUDED.comments_delta;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_track_comments_counter ON public.track_comments;
CREATE TRIGGER trg_sync_track_comments_counter
  AFTER INSERT OR UPDATE OF is_deleted OR DELETE ON public.track_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_track_comments_counter();

-- Helper: atomically update creator/user profile counters across existing profile tables
CREATE OR REPLACE FUNCTION public._bump_profile_counters(
  p_profile_id UUID,
  p_followers_delta BIGINT DEFAULT 0,
  p_following_delta BIGINT DEFAULT 0,
  p_views_delta BIGINT DEFAULT 0,
  p_watch_time_delta BIGINT DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tbl TEXT;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN;
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY['creator_profiles', 'user_profiles', 'profiles'] LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format(
        'UPDATE public.%I
         SET followers_count = GREATEST(0, followers_count + $2),
             following_count = GREATEST(0, following_count + $3),
             total_views_count = GREATEST(0, total_views_count + $4),
             total_watch_time_seconds = GREATEST(0, total_watch_time_seconds + $5)
         WHERE id = $1',
        v_tbl
      )
      USING p_profile_id, p_followers_delta, p_following_delta, p_views_delta, p_watch_time_delta;
    END IF;
  END LOOP;
END;
$$;

-- ============================================================================
-- 7. ATOMIC SECURITY DEFINER RPCs
-- ============================================================================

-- 7a. Batch Telemetry Ingestion RPC (Service-Role ONLY; single round-trip)
CREATE OR REPLACE FUNCTION public.rpc_ingest_telemetry_batch(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_day DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_minute TIMESTAMPTZ := date_trunc('minute', v_now);
  v_dow SMALLINT := EXTRACT(DOW FROM (v_now AT TIME ZONE 'UTC'))::SMALLINT;
  v_hour SMALLINT := EXTRACT(HOUR FROM (v_now AT TIME ZONE 'UTC'))::SMALLINT;
  v_ev JSONB;
  v_type TEXT;
  v_track_id UUID;
  v_creator_id UUID;
  v_duration_sec INTEGER;
  v_track_lang TEXT;
  v_session_id UUID;
  v_user_id UUID;
  v_visitor_hash TEXT;
  v_source TEXT;
  v_surface TEXT;
  v_device TEXT;
  v_os TEXT;
  v_country CHAR(2);
  v_region TEXT;
  v_city TEXT;
  v_tz TEXT;
  v_app_lang TEXT;
  v_content_lang TEXT;
  v_delta_sec INTEGER;
  v_pos_sec INTEGER;
  v_is_completed BOOLEAN;
  v_channel TEXT;
  v_threshold INTEGER;
  v_prev_counted BOOLEAN;
  v_new_acc INTEGER;
  v_is_returning BOOLEAN;
  v_recent_dup BOOLEAN;
  v_bucket_val INTEGER;
  v_avg_ret NUMERIC(5,2);
  v_processed INTEGER := 0;
  v_skipped INTEGER := 0;
  v_views_awarded INTEGER := 0;
BEGIN
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'p_events must be a JSON array');
  END IF;

  IF jsonb_array_length(p_events) > 50 THEN
    RAISE EXCEPTION 'Telemetry batch exceeds max size of 50 events'
      USING ERRCODE = '22023';
  END IF;

  FOR v_ev IN SELECT * FROM jsonb_array_elements(p_events) LOOP
    BEGIN
      v_type := lower(COALESCE(v_ev->>'type', ''));
      v_track_id := (v_ev->>'track_id')::UUID;
      v_visitor_hash := left(COALESCE(NULLIF(trim(v_ev->>'visitor_hash'), ''), 'anon'), 128);
    EXCEPTION WHEN OTHERS THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END;

    -- Resolve canonical track metadata & creator_id
    SELECT
      COALESCE(t.creator_id, t.uploaded_by, t.reciter_id),
      GREATEST(0, COALESCE(t.duration_sec, 0)),
      COALESCE(NULLIF(trim(t.language), ''), 'unknown')
    INTO v_creator_id, v_duration_sec, v_track_lang
    FROM public.tracks t
    WHERE t.id = v_track_id;

    IF v_creator_id IS NULL THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_creator_id := COALESCE(public.resolve_track_creator_id(v_track_id), v_creator_id);

    -- Optional UUIDs
    v_user_id := NULL;
    IF COALESCE(v_ev->>'user_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      v_user_id := (v_ev->>'user_id')::UUID;
    END IF;

    v_session_id := NULL;
    IF COALESCE(v_ev->>'session_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      v_session_id := (v_ev->>'session_id')::UUID;
    END IF;

    -- Edge-enriched attributes (sanitized bounds)
    v_source := CASE
      WHEN (v_ev->>'traffic_source') IN (
        'home_browse','explore','search','clips_feed','creator_profile',
        'playlist','up_next','external','direct','notification'
      ) THEN (v_ev->>'traffic_source')
      ELSE 'direct'
    END;

    v_surface := CASE
      WHEN (v_ev->>'surface') IN ('web','android','desktop_tauri','embed') THEN (v_ev->>'surface')
      ELSE 'web'
    END;

    v_device := CASE
      WHEN (v_ev->>'device_type') IN ('mobile','tablet','desktop','tv','car','unknown') THEN (v_ev->>'device_type')
      ELSE 'unknown'
    END;

    v_os := left(COALESCE(NULLIF(trim(v_ev->>'os_family'), ''), 'unknown'), 32);
    v_country := upper(left(COALESCE(NULLIF(trim(v_ev->>'country_code'), ''), 'XX'), 2))::CHAR(2);
    v_region := left(COALESCE(trim(v_ev->>'region'), ''), 64);
    v_city := left(COALESCE(trim(v_ev->>'city'), ''), 64);
    v_tz := left(COALESCE(NULLIF(trim(v_ev->>'timezone'), ''), 'UTC'), 64);
    v_app_lang := lower(left(COALESCE(NULLIF(trim(v_ev->>'app_language'), ''), 'en'), 12));
    v_content_lang := lower(left(COALESCE(NULLIF(trim(v_ev->>'content_language'), ''), v_track_lang, 'unknown'), 16));

    -- ----------------------------------------------------------------------
    -- EVENT: impression
    -- ----------------------------------------------------------------------
    IF v_type = 'impression' THEN
      INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, impressions)
      VALUES (v_track_id, v_creator_id, v_minute, 1)
      ON CONFLICT (track_id, minute_bucket) DO UPDATE
      SET impressions = public.track_metrics_minutely.impressions + 1;

      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, impressions)
      VALUES (v_track_id, v_creator_id, v_day, 1)
      ON CONFLICT (track_id, day) DO UPDATE
      SET impressions = public.track_metrics_daily.impressions + 1;

      INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, impressions)
      VALUES (v_track_id, v_creator_id, v_day, v_source, 1)
      ON CONFLICT (track_id, day, source) DO UPDATE
      SET impressions = public.track_traffic_daily.impressions + 1;

      UPDATE public.tracks
      SET impressions_count = impressions_count + 1,
          ctr_pct = ROUND(
            LEAST(100.0, CASE WHEN (impressions_count + 1) > 0
              THEN (views_count::NUMERIC / (impressions_count + 1)::NUMERIC) * 100.0
              ELSE 0 END),
            2
          ),
          last_activity_at = v_now
      WHERE id = v_track_id;

      v_processed := v_processed + 1;

    -- ----------------------------------------------------------------------
    -- EVENT: click
    -- ----------------------------------------------------------------------
    ELSIF v_type = 'click' THEN
      INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, clicks)
      VALUES (v_track_id, v_creator_id, v_minute, 1)
      ON CONFLICT (track_id, minute_bucket) DO UPDATE
      SET clicks = public.track_metrics_minutely.clicks + 1;

      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, clicks)
      VALUES (v_track_id, v_creator_id, v_day, 1)
      ON CONFLICT (track_id, day) DO UPDATE
      SET clicks = public.track_metrics_daily.clicks + 1;

      INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, clicks)
      VALUES (v_track_id, v_creator_id, v_day, v_source, 1)
      ON CONFLICT (track_id, day, source) DO UPDATE
      SET clicks = public.track_traffic_daily.clicks + 1;

      v_processed := v_processed + 1;

    -- ----------------------------------------------------------------------
    -- EVENT: playback_start
    -- ----------------------------------------------------------------------
    ELSIF v_type = 'playback_start' THEN
      IF v_session_id IS NULL THEN
        v_session_id := gen_random_uuid();
      END IF;
      v_pos_sec := GREATEST(0, COALESCE((v_ev->>'position_seconds')::INTEGER, 0));

      SELECT EXISTS (
        SELECT 1
        FROM public.playback_sessions ps
        WHERE ps.creator_id = v_creator_id
          AND ps.visitor_hash = v_visitor_hash
          AND ps.started_at < date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
        LIMIT 1
      ) INTO v_is_returning;

      INSERT INTO public.playback_sessions (
        session_id, track_id, creator_id, user_id, visitor_hash,
        traffic_source, surface, device_type, os_family,
        country_code, region, city, timezone, app_language, content_language,
        started_at, last_heartbeat_at, max_position_seconds, is_returning_visitor
      )
      VALUES (
        v_session_id, v_track_id, v_creator_id, v_user_id, v_visitor_hash,
        v_source, v_surface, v_device, v_os,
        v_country, v_region, v_city, v_tz, v_app_lang, v_content_lang,
        v_now, v_now, v_pos_sec, COALESCE(v_is_returning, false)
      )
      ON CONFLICT (session_id) DO UPDATE
      SET last_heartbeat_at = v_now,
          user_id = COALESCE(EXCLUDED.user_id, public.playback_sessions.user_id),
          max_position_seconds = GREATEST(public.playback_sessions.max_position_seconds, EXCLUDED.max_position_seconds);

      v_processed := v_processed + 1;

    -- ----------------------------------------------------------------------
    -- EVENT: playback_heartbeat (anti-bot view qualification + watch time)
    -- ----------------------------------------------------------------------
    ELSIF v_type = 'playback_heartbeat' THEN
      IF v_session_id IS NULL THEN
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;

      -- Clamp delta strictly to [0, 30] seconds per heartbeat to block watch-time spoofing
      v_delta_sec := LEAST(30, GREATEST(0, COALESCE((v_ev->>'delta_seconds')::INTEGER, 0)));
      v_pos_sec := GREATEST(0, COALESCE((v_ev->>'position_seconds')::INTEGER, 0));
      v_is_completed := COALESCE((v_ev->>'is_completed')::BOOLEAN, false);

      SELECT ps.view_counted, ps.is_returning_visitor
      INTO v_prev_counted, v_is_returning
      FROM public.playback_sessions ps
      WHERE ps.session_id = v_session_id;

      IF NOT FOUND THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.playback_sessions ps
          WHERE ps.creator_id = v_creator_id
            AND ps.visitor_hash = v_visitor_hash
            AND ps.started_at < date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
          LIMIT 1
        ) INTO v_is_returning;

        INSERT INTO public.playback_sessions (
          session_id, track_id, creator_id, user_id, visitor_hash,
          traffic_source, surface, device_type, os_family,
          country_code, region, city, timezone, app_language, content_language,
          started_at, last_heartbeat_at, accumulated_watch_seconds, max_position_seconds,
          view_counted, is_returning_visitor, is_completed
        )
        VALUES (
          v_session_id, v_track_id, v_creator_id, v_user_id, v_visitor_hash,
          v_source, v_surface, v_device, v_os,
          v_country, v_region, v_city, v_tz, v_app_lang, v_content_lang,
          v_now, v_now, v_delta_sec, v_pos_sec,
          false, COALESCE(v_is_returning, false), v_is_completed
        );
        v_prev_counted := false;
        v_new_acc := v_delta_sec;
      ELSE
        UPDATE public.playback_sessions
        SET last_heartbeat_at = v_now,
            user_id = COALESCE(v_user_id, user_id),
            accumulated_watch_seconds = accumulated_watch_seconds + v_delta_sec,
            max_position_seconds = GREATEST(max_position_seconds, v_pos_sec),
            is_completed = is_completed OR v_is_completed
        WHERE session_id = v_session_id
        RETURNING accumulated_watch_seconds, is_returning_visitor
        INTO v_new_acc, v_is_returning;
      END IF;

      -- Persist watch time rollups when delta > 0
      IF v_delta_sec > 0 THEN
        INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, watch_time_seconds)
        VALUES (v_track_id, v_creator_id, v_minute, v_delta_sec)
        ON CONFLICT (track_id, minute_bucket) DO UPDATE
        SET watch_time_seconds = public.track_metrics_minutely.watch_time_seconds + EXCLUDED.watch_time_seconds;

        INSERT INTO public.track_metrics_daily (track_id, creator_id, day, watch_time_seconds)
        VALUES (v_track_id, v_creator_id, v_day, v_delta_sec)
        ON CONFLICT (track_id, day) DO UPDATE
        SET watch_time_seconds = public.track_metrics_daily.watch_time_seconds + EXCLUDED.watch_time_seconds;

        INSERT INTO public.track_geo_daily (track_id, creator_id, day, country_code, region, city, watch_time_seconds)
        VALUES (v_track_id, v_creator_id, v_day, v_country, v_region, v_city, v_delta_sec)
        ON CONFLICT (track_id, day, country_code, region, city) DO UPDATE
        SET watch_time_seconds = public.track_geo_daily.watch_time_seconds + EXCLUDED.watch_time_seconds;

        INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, watch_time_seconds)
        VALUES (v_track_id, v_creator_id, v_day, v_source, v_delta_sec)
        ON CONFLICT (track_id, day, source) DO UPDATE
        SET watch_time_seconds = public.track_traffic_daily.watch_time_seconds + EXCLUDED.watch_time_seconds;

        INSERT INTO public.creator_audience_hourly_heatmap (
          creator_id, day_of_week, hour_utc, active_listeners, watch_time_seconds, updated_at
        )
        VALUES (v_creator_id, v_dow, v_hour, 0, v_delta_sec, v_now)
        ON CONFLICT (creator_id, day_of_week, hour_utc) DO UPDATE
        SET watch_time_seconds = public.creator_audience_hourly_heatmap.watch_time_seconds + EXCLUDED.watch_time_seconds,
            updated_at = v_now;

        INSERT INTO public.creator_device_lang_daily (
          creator_id, track_id, day, device_type, surface, app_language, content_language, watch_time_seconds
        )
        VALUES (v_creator_id, v_track_id, v_day, v_device, v_surface, v_app_lang, v_content_lang, v_delta_sec)
        ON CONFLICT (creator_id, track_id, day, device_type, surface, app_language, content_language) DO UPDATE
        SET watch_time_seconds = public.creator_device_lang_daily.watch_time_seconds + EXCLUDED.watch_time_seconds;

        UPDATE public.tracks
        SET watch_time_seconds = watch_time_seconds + v_delta_sec,
            last_activity_at = v_now
        WHERE id = v_track_id;

        PERFORM public._bump_profile_counters(v_creator_id, 0, 0, 0, v_delta_sec);
      END IF;

      -- Authoritative View Qualification:
      --   threshold = LEAST(10, GREATEST(3, floor(duration_sec * 0.25)))
      --   deduplicated per (visitor_hash, track_id) within a 30-minute window
      v_threshold := LEAST(10, GREATEST(3, FLOOR(v_duration_sec * 0.25)::INTEGER));
      IF NOT COALESCE(v_prev_counted, false) AND v_new_acc >= v_threshold THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.playback_sessions ps
          WHERE ps.visitor_hash = v_visitor_hash
            AND ps.track_id = v_track_id
            AND ps.session_id <> v_session_id
            AND ps.view_counted = true
            AND ps.last_heartbeat_at >= (v_now - INTERVAL '30 minutes')
          LIMIT 1
        ) INTO v_recent_dup;

        IF NOT COALESCE(v_recent_dup, false) THEN
          UPDATE public.playback_sessions
          SET view_counted = true
          WHERE session_id = v_session_id;

          INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, views)
          VALUES (v_track_id, v_creator_id, v_minute, 1)
          ON CONFLICT (track_id, minute_bucket) DO UPDATE
          SET views = public.track_metrics_minutely.views + 1;

          INSERT INTO public.track_metrics_daily (
            track_id, creator_id, day, views, unique_viewers, new_viewers, returning_viewers
          )
          VALUES (
            v_track_id, v_creator_id, v_day, 1, 1,
            CASE WHEN COALESCE(v_is_returning, false) THEN 0 ELSE 1 END,
            CASE WHEN COALESCE(v_is_returning, false) THEN 1 ELSE 0 END
          )
          ON CONFLICT (track_id, day) DO UPDATE
          SET views = public.track_metrics_daily.views + 1,
              unique_viewers = public.track_metrics_daily.unique_viewers + 1,
              new_viewers = public.track_metrics_daily.new_viewers + EXCLUDED.new_viewers,
              returning_viewers = public.track_metrics_daily.returning_viewers + EXCLUDED.returning_viewers;

          INSERT INTO public.track_geo_daily (
            track_id, creator_id, day, country_code, region, city, views, unique_viewers
          )
          VALUES (v_track_id, v_creator_id, v_day, v_country, v_region, v_city, 1, 1)
          ON CONFLICT (track_id, day, country_code, region, city) DO UPDATE
          SET views = public.track_geo_daily.views + 1,
              unique_viewers = public.track_geo_daily.unique_viewers + 1;

          INSERT INTO public.track_traffic_daily (track_id, creator_id, day, source, views)
          VALUES (v_track_id, v_creator_id, v_day, v_source, 1)
          ON CONFLICT (track_id, day, source) DO UPDATE
          SET views = public.track_traffic_daily.views + 1;

          INSERT INTO public.creator_audience_hourly_heatmap (
            creator_id, day_of_week, hour_utc, active_listeners, watch_time_seconds, updated_at
          )
          VALUES (v_creator_id, v_dow, v_hour, 1, 0, v_now)
          ON CONFLICT (creator_id, day_of_week, hour_utc) DO UPDATE
          SET active_listeners = public.creator_audience_hourly_heatmap.active_listeners + 1,
              updated_at = v_now;

          INSERT INTO public.creator_device_lang_daily (
            creator_id, track_id, day, device_type, surface, app_language, content_language, views
          )
          VALUES (v_creator_id, v_track_id, v_day, v_device, v_surface, v_app_lang, v_content_lang, 1)
          ON CONFLICT (creator_id, track_id, day, device_type, surface, app_language, content_language) DO UPDATE
          SET views = public.creator_device_lang_daily.views + 1;

          UPDATE public.tracks
          SET views_count = views_count + 1,
              unique_viewers_count = unique_viewers_count + 1,
              ctr_pct = ROUND(
                LEAST(100.0, CASE WHEN impressions_count > 0
                  THEN ((views_count + 1)::NUMERIC / impressions_count::NUMERIC) * 100.0
                  ELSE 0 END),
                2
              ),
              last_activity_at = v_now
          WHERE id = v_track_id;

          PERFORM public._bump_profile_counters(v_creator_id, 0, 0, 1, 0);
          v_views_awarded := v_views_awarded + 1;
        END IF;
      END IF;

      v_processed := v_processed + 1;

    -- ----------------------------------------------------------------------
    -- EVENT: retention_buckets (0..99% curve + replay spikes)
    -- ----------------------------------------------------------------------
    ELSIF v_type = 'retention_buckets' THEN
      IF jsonb_typeof(v_ev->'buckets') = 'array' THEN
        FOR v_bucket_val IN
          SELECT DISTINCT (val)::INTEGER
          FROM jsonb_array_elements_text(v_ev->'buckets') AS val
          WHERE val ~ '^[0-9]{1,2}$'
          LIMIT 20
        LOOP
          IF v_bucket_val BETWEEN 0 AND 99 THEN
            INSERT INTO public.track_retention_buckets (track_id, bucket_pct, active_sessions, updated_at)
            VALUES (v_track_id, v_bucket_val::SMALLINT, 1, v_now)
            ON CONFLICT (track_id, bucket_pct) DO UPDATE
            SET active_sessions = public.track_retention_buckets.active_sessions + 1,
                updated_at = v_now;
          END IF;
        END LOOP;
      END IF;

      IF jsonb_typeof(v_ev->'replay_buckets') = 'array' THEN
        FOR v_bucket_val IN
          SELECT DISTINCT (val)::INTEGER
          FROM jsonb_array_elements_text(v_ev->'replay_buckets') AS val
          WHERE val ~ '^[0-9]{1,2}$'
          LIMIT 20
        LOOP
          IF v_bucket_val BETWEEN 0 AND 99 THEN
            INSERT INTO public.track_retention_buckets (track_id, bucket_pct, replay_hits, updated_at)
            VALUES (v_track_id, v_bucket_val::SMALLINT, 1, v_now)
            ON CONFLICT (track_id, bucket_pct) DO UPDATE
            SET replay_hits = public.track_retention_buckets.replay_hits + 1,
                updated_at = v_now;
          END IF;
        END LOOP;
      END IF;

      -- Refresh track avg_retention_pct based on bucket 0 baseline
      SELECT COALESCE(
        ROUND(
          LEAST(100.0,
            AVG(
              CASE WHEN max_b > 0
                THEN LEAST(100.0, (active_sessions::NUMERIC / max_b::NUMERIC) * 100.0)
                ELSE 0 END
            )
          ),
          2
        ),
        0
      )
      INTO v_avg_ret
      FROM (
        SELECT
          active_sessions,
          MAX(active_sessions) OVER () AS max_b
        FROM public.track_retention_buckets
        WHERE track_id = v_track_id
      ) s;

      UPDATE public.tracks
      SET avg_retention_pct = COALESCE(v_avg_ret, 0),
          last_activity_at = v_now
      WHERE id = v_track_id;

      v_processed := v_processed + 1;

    -- ----------------------------------------------------------------------
    -- EVENT: share
    -- ----------------------------------------------------------------------
    ELSIF v_type = 'share' THEN
      v_channel := CASE
        WHEN (v_ev->>'share_channel') IN ('copy_link','whatsapp','telegram','x','instagram','native_share','embed','other')
          THEN (v_ev->>'share_channel')
        WHEN (v_ev->>'channel') IN ('copy_link','whatsapp','telegram','x','instagram','native_share','embed','other')
          THEN (v_ev->>'channel')
        ELSE 'other'
      END;

      INSERT INTO public.track_shares (track_id, user_id, visitor_hash, channel, country_code, created_at)
      VALUES (v_track_id, v_user_id, v_visitor_hash, v_channel, v_country, v_now);

      INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, shares_delta)
      VALUES (v_track_id, v_creator_id, v_minute, 1)
      ON CONFLICT (track_id, minute_bucket) DO UPDATE
      SET shares_delta = public.track_metrics_minutely.shares_delta + 1;

      INSERT INTO public.track_metrics_daily (track_id, creator_id, day, shares_delta)
      VALUES (v_track_id, v_creator_id, v_day, 1)
      ON CONFLICT (track_id, day) DO UPDATE
      SET shares_delta = public.track_metrics_daily.shares_delta + 1;

      UPDATE public.tracks
      SET shares_count = shares_count + 1,
          last_activity_at = v_now
      WHERE id = v_track_id;

      v_processed := v_processed + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'processed', v_processed,
    'skipped', v_skipped,
    'views_awarded', v_views_awarded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_ingest_telemetry_batch(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_ingest_telemetry_batch(JSONB) TO service_role;

-- 7b. Atomic Toggle Like RPC (race-safe under concurrent double-taps)
CREATE OR REPLACE FUNCTION public.rpc_toggle_like(
  p_track_id UUID,
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE auth.uid() END;
  v_creator_id UUID;
  v_liked BOOLEAN := false;
  v_delta INTEGER := 0;
  v_count BIGINT := 0;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_creator_id := public.resolve_track_creator_id(p_track_id);
  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'Track not found' USING ERRCODE = 'P0002';
  END IF;

  -- Serialize concurrent double-taps for the same (user, track) pair
  PERFORM pg_advisory_xact_lock(hashtext('like:' || v_uid::text || ':' || p_track_id::text));

  DELETE FROM public.track_likes
  WHERE user_id = v_uid AND track_id = p_track_id;

  IF FOUND THEN
    v_liked := false;
    v_delta := -1;
  ELSE
    INSERT INTO public.track_likes (user_id, track_id, created_at)
    VALUES (v_uid, p_track_id, v_now)
    ON CONFLICT (user_id, track_id) DO NOTHING;

    IF FOUND THEN
      v_liked := true;
      v_delta := 1;
    ELSE
      v_liked := true;
      v_delta := 0;
    END IF;
  END IF;

  UPDATE public.tracks
  SET likes_count = GREATEST(0, likes_count + v_delta),
      last_activity_at = v_now
  WHERE id = p_track_id
  RETURNING likes_count INTO v_count;

  IF v_delta <> 0 THEN
    INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, likes_delta)
    VALUES (p_track_id, v_creator_id, date_trunc('minute', v_now), v_delta)
    ON CONFLICT (track_id, minute_bucket) DO UPDATE
    SET likes_delta = public.track_metrics_minutely.likes_delta + EXCLUDED.likes_delta;

    INSERT INTO public.track_metrics_daily (track_id, creator_id, day, likes_delta)
    VALUES (p_track_id, v_creator_id, (v_now AT TIME ZONE 'UTC')::date, v_delta)
    ON CONFLICT (track_id, day) DO UPDATE
    SET likes_delta = public.track_metrics_daily.likes_delta + EXCLUDED.likes_delta;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'track_id', p_track_id,
    'liked', v_liked,
    'likes_count', COALESCE(v_count, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_toggle_like(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_toggle_like(UUID, UUID) TO authenticated, service_role;

-- 7c. Atomic Toggle Save RPC (race-safe)
CREATE OR REPLACE FUNCTION public.rpc_toggle_save(
  p_track_id UUID,
  p_collection TEXT DEFAULT 'Saved',
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE auth.uid() END;
  v_collection TEXT := left(COALESCE(NULLIF(trim(p_collection), ''), 'Saved'), 64);
  v_creator_id UUID;
  v_saved BOOLEAN := false;
  v_delta INTEGER := 0;
  v_count BIGINT := 0;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_creator_id := public.resolve_track_creator_id(p_track_id);
  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'Track not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('save:' || v_uid::text || ':' || p_track_id::text));

  DELETE FROM public.track_saves
  WHERE user_id = v_uid AND track_id = p_track_id;

  IF FOUND THEN
    v_saved := false;
    v_delta := -1;
  ELSE
    INSERT INTO public.track_saves (user_id, track_id, collection_name, created_at)
    VALUES (v_uid, p_track_id, v_collection, v_now)
    ON CONFLICT (user_id, track_id) DO NOTHING;

    IF FOUND THEN
      v_saved := true;
      v_delta := 1;
    ELSE
      v_saved := true;
      v_delta := 0;
    END IF;
  END IF;

  UPDATE public.tracks
  SET saves_count = GREATEST(0, saves_count + v_delta),
      last_activity_at = v_now
  WHERE id = p_track_id
  RETURNING saves_count INTO v_count;

  IF v_delta <> 0 THEN
    INSERT INTO public.track_metrics_minutely (track_id, creator_id, minute_bucket, saves_delta)
    VALUES (p_track_id, v_creator_id, date_trunc('minute', v_now), v_delta)
    ON CONFLICT (track_id, minute_bucket) DO UPDATE
    SET saves_delta = public.track_metrics_minutely.saves_delta + EXCLUDED.saves_delta;

    INSERT INTO public.track_metrics_daily (track_id, creator_id, day, saves_delta)
    VALUES (p_track_id, v_creator_id, (v_now AT TIME ZONE 'UTC')::date, v_delta)
    ON CONFLICT (track_id, day) DO UPDATE
    SET saves_delta = public.track_metrics_daily.saves_delta + EXCLUDED.saves_delta;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'track_id', p_track_id,
    'saved', v_saved,
    'saves_count', COALESCE(v_count, 0),
    'collection_name', v_collection
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_toggle_save(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_toggle_save(UUID, TEXT, UUID) TO authenticated, service_role;

-- 7d. Atomic Toggle Follow RPC (race-safe + live follow notification)
CREATE OR REPLACE FUNCTION public.rpc_toggle_follow(
  p_creator_id UUID,
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE auth.uid() END;
  v_following BOOLEAN := false;
  v_delta INTEGER := 0;
  v_followers BIGINT := 0;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_creator_id IS NULL OR v_uid = p_creator_id THEN
    RAISE EXCEPTION 'Cannot follow yourself' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('follow:' || v_uid::text || ':' || p_creator_id::text));

  DELETE FROM public.creator_follows
  WHERE follower_id = v_uid AND creator_id = p_creator_id;

  IF FOUND THEN
    v_following := false;
    v_delta := -1;
  ELSE
    INSERT INTO public.creator_follows (follower_id, creator_id, created_at)
    VALUES (v_uid, p_creator_id, v_now)
    ON CONFLICT (follower_id, creator_id) DO NOTHING;

    IF FOUND THEN
      v_following := true;
      v_delta := 1;

      INSERT INTO public.user_notifications (
        user_id, recipient_id, actor_id, kind, type,
        title, message, entity_type, entity_id, payload, is_read, created_at
      )
      VALUES (
        p_creator_id, p_creator_id, v_uid, 'follow', 'follow',
        'New Follower', 'Started following your channel', 'creator', p_creator_id,
        jsonb_build_object('follower_id', v_uid), false, v_now
      );
    ELSE
      v_following := true;
      v_delta := 0;
    END IF;
  END IF;

  IF v_delta <> 0 THEN
    PERFORM public._bump_profile_counters(p_creator_id, v_delta, 0, 0, 0);
    PERFORM public._bump_profile_counters(v_uid, 0, v_delta, 0, 0);
  END IF;

  SELECT COUNT(*)::BIGINT
  INTO v_followers
  FROM public.creator_follows
  WHERE creator_id = p_creator_id;

  RETURN jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'following', v_following,
    'followers_count', COALESCE(v_followers, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_toggle_follow(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_toggle_follow(UUID, UUID) TO authenticated, service_role;

-- 7e. Creator Studio Overview RPC (KPIs + Period Deltas + 60m/48h Realtime + Top 10 Tracks)
CREATE OR REPLACE FUNCTION public.rpc_get_studio_overview(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_today DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_range TEXT := CASE
    WHEN lower(COALESCE(p_range, '28d')) IN ('7d','28d','90d','365d','lifetime')
      THEN lower(p_range)
    ELSE '28d'
  END;
  v_days INTEGER := CASE v_range
    WHEN '7d' THEN 7
    WHEN '28d' THEN 28
    WHEN '90d' THEN 90
    WHEN '365d' THEN 365
    ELSE NULL
  END;
  v_start_day DATE;
  v_prev_start DATE;
  v_prev_end DATE;
  v_concurrent BIGINT := 0;
  v_views_60m BIGINT := 0;
  v_views_48h BIGINT := 0;
  v_followers_total BIGINT := 0;
  v_followers_curr BIGINT := 0;
  v_followers_prev BIGINT := 0;
  v_curr RECORD;
  v_prev RECORD;
  v_curr_ctr NUMERIC(6,2) := 0;
  v_prev_ctr NUMERIC(6,2) := 0;
  v_minutely JSONB := '[]'::jsonb;
  v_hourly JSONB := '[]'::jsonb;
  v_daily JSONB := '[]'::jsonb;
  v_top_tracks JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_creator_owner(p_creator_id) THEN
    RAISE EXCEPTION 'Forbidden: caller does not own requested creator studio'
      USING ERRCODE = '42501';
  END IF;

  IF v_days IS NOT NULL THEN
    v_start_day := v_today - (v_days - 1);
    v_prev_end := v_start_day - 1;
    v_prev_start := v_prev_end - (v_days - 1);
  ELSE
    SELECT COALESCE(MIN(day), v_today)
    INTO v_start_day
    FROM public.track_metrics_daily
    WHERE creator_id = p_creator_id;
    v_prev_start := NULL;
    v_prev_end := NULL;
  END IF;

  -- Concurrent active listeners (heartbeat within 90s)
  SELECT COUNT(DISTINCT session_id)::BIGINT
  INTO v_concurrent
  FROM public.playback_sessions
  WHERE creator_id = p_creator_id
    AND last_heartbeat_at >= (v_now - INTERVAL '90 seconds');

  -- Last 60m minutely series
  SELECT
    COALESCE(SUM(views), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'minute_bucket', minute_bucket,
          'views', views,
          'watch_time_seconds', watch_time_seconds,
          'impressions', impressions,
          'clicks', clicks,
          'likes_delta', likes_delta,
          'saves_delta', saves_delta,
          'shares_delta', shares_delta
        ) ORDER BY minute_bucket ASC
      ),
      '[]'::jsonb
    )
  INTO v_views_60m, v_minutely
  FROM (
    SELECT
      minute_bucket,
      SUM(views)::INTEGER AS views,
      SUM(watch_time_seconds)::INTEGER AS watch_time_seconds,
      SUM(impressions)::INTEGER AS impressions,
      SUM(clicks)::INTEGER AS clicks,
      SUM(likes_delta)::INTEGER AS likes_delta,
      SUM(saves_delta)::INTEGER AS saves_delta,
      SUM(shares_delta)::INTEGER AS shares_delta
    FROM public.track_metrics_minutely
    WHERE creator_id = p_creator_id
      AND minute_bucket >= date_trunc('minute', v_now - INTERVAL '60 minutes')
    GROUP BY minute_bucket
  ) m;

  -- Last 48h hourly series
  SELECT
    COALESCE(SUM(views), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'hour_bucket', hour_bucket,
          'views', views,
          'watch_time_seconds', watch_time_seconds,
          'impressions', impressions,
          'clicks', clicks
        ) ORDER BY hour_bucket ASC
      ),
      '[]'::jsonb
    )
  INTO v_views_48h, v_hourly
  FROM (
    SELECT
      date_trunc('hour', minute_bucket) AS hour_bucket,
      SUM(views)::BIGINT AS views,
      SUM(watch_time_seconds)::BIGINT AS watch_time_seconds,
      SUM(impressions)::BIGINT AS impressions,
      SUM(clicks)::BIGINT AS clicks
    FROM public.track_metrics_minutely
    WHERE creator_id = p_creator_id
      AND minute_bucket >= date_trunc('hour', v_now - INTERVAL '48 hours')
    GROUP BY date_trunc('hour', minute_bucket)
  ) h;

  -- Current period KPIs
  SELECT
    COALESCE(SUM(views), 0)::BIGINT AS views,
    COALESCE(SUM(watch_time_seconds), 0)::BIGINT AS watch_time_seconds,
    COALESCE(SUM(impressions), 0)::BIGINT AS impressions,
    COALESCE(SUM(clicks), 0)::BIGINT AS clicks,
    COALESCE(SUM(unique_viewers), 0)::BIGINT AS unique_viewers,
    COALESCE(SUM(likes_delta), 0)::BIGINT AS likes_delta,
    COALESCE(SUM(saves_delta), 0)::BIGINT AS saves_delta,
    COALESCE(SUM(shares_delta), 0)::BIGINT AS shares_delta
  INTO v_curr
  FROM public.track_metrics_daily
  WHERE creator_id = p_creator_id
    AND day BETWEEN v_start_day AND v_today;

  -- Previous period KPIs
  IF v_prev_start IS NOT NULL THEN
    SELECT
      COALESCE(SUM(views), 0)::BIGINT AS views,
      COALESCE(SUM(watch_time_seconds), 0)::BIGINT AS watch_time_seconds,
      COALESCE(SUM(impressions), 0)::BIGINT AS impressions,
      COALESCE(SUM(clicks), 0)::BIGINT AS clicks,
      COALESCE(SUM(unique_viewers), 0)::BIGINT AS unique_viewers,
      COALESCE(SUM(likes_delta), 0)::BIGINT AS likes_delta,
      COALESCE(SUM(saves_delta), 0)::BIGINT AS saves_delta,
      COALESCE(SUM(shares_delta), 0)::BIGINT AS shares_delta
    INTO v_prev
    FROM public.track_metrics_daily
    WHERE creator_id = p_creator_id
      AND day BETWEEN v_prev_start AND v_prev_end;
  ELSE
    SELECT 0::BIGINT AS views, 0::BIGINT AS watch_time_seconds, 0::BIGINT AS impressions,
           0::BIGINT AS clicks, 0::BIGINT AS unique_viewers, 0::BIGINT AS likes_delta,
           0::BIGINT AS saves_delta, 0::BIGINT AS shares_delta
    INTO v_prev;
  END IF;

  v_curr_ctr := CASE WHEN v_curr.impressions > 0 THEN ROUND((v_curr.clicks::NUMERIC / v_curr.impressions::NUMERIC) * 100.0, 2) ELSE 0 END;
  v_prev_ctr := CASE WHEN v_prev.impressions > 0 THEN ROUND((v_prev.clicks::NUMERIC / v_prev.impressions::NUMERIC) * 100.0, 2) ELSE 0 END;

  -- Follower totals & deltas
  SELECT COUNT(*)::BIGINT INTO v_followers_total
  FROM public.creator_follows WHERE creator_id = p_creator_id;

  SELECT COUNT(*)::BIGINT INTO v_followers_curr
  FROM public.creator_follows
  WHERE creator_id = p_creator_id
    AND (created_at AT TIME ZONE 'UTC')::date BETWEEN v_start_day AND v_today;

  IF v_prev_start IS NOT NULL THEN
    SELECT COUNT(*)::BIGINT INTO v_followers_prev
    FROM public.creator_follows
    WHERE creator_id = p_creator_id
      AND (created_at AT TIME ZONE 'UTC')::date BETWEEN v_prev_start AND v_prev_end;
  END IF;

  -- Daily series
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', day,
        'views', views,
        'unique_viewers', unique_viewers,
        'impressions', impressions,
        'clicks', clicks,
        'ctr_pct', CASE WHEN impressions > 0 THEN ROUND((clicks::NUMERIC / impressions::NUMERIC) * 100.0, 2) ELSE 0 END,
        'watch_time_seconds', watch_time_seconds,
        'avg_view_duration_seconds', CASE WHEN views > 0 THEN ROUND(watch_time_seconds::NUMERIC / views::NUMERIC, 1) ELSE 0 END,
        'likes_delta', likes_delta,
        'saves_delta', saves_delta,
        'shares_delta', shares_delta,
        'comments_delta', comments_delta
      ) ORDER BY day ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily
  FROM (
    SELECT
      day,
      SUM(views)::BIGINT AS views,
      SUM(unique_viewers)::BIGINT AS unique_viewers,
      SUM(impressions)::BIGINT AS impressions,
      SUM(clicks)::BIGINT AS clicks,
      SUM(watch_time_seconds)::BIGINT AS watch_time_seconds,
      SUM(likes_delta)::INTEGER AS likes_delta,
      SUM(saves_delta)::INTEGER AS saves_delta,
      SUM(shares_delta)::INTEGER AS shares_delta,
      SUM(comments_delta)::INTEGER AS comments_delta
    FROM public.track_metrics_daily
    WHERE creator_id = p_creator_id
      AND day BETWEEN v_start_day AND v_today
    GROUP BY day
  ) d;

  -- Top 10 tracks in range
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'track_id', track_id,
        'title', title,
        'cover_url', cover_url,
        'duration_sec', duration_sec,
        'published_at', created_at,
        'views', period_views,
        'impressions', period_impressions,
        'ctr_pct', CASE WHEN period_impressions > 0 THEN ROUND((period_clicks::NUMERIC / period_impressions::NUMERIC) * 100.0, 2) ELSE ctr_pct END,
        'watch_time_seconds', period_watch_time,
        'avg_view_duration_seconds', CASE WHEN period_views > 0 THEN ROUND(period_watch_time::NUMERIC / period_views::NUMERIC, 1) ELSE 0 END,
        'avg_retention_pct', avg_retention_pct,
        'likes_count', likes_count,
        'saves_count', saves_count,
        'shares_count', shares_count,
        'comments_count', comments_count
      ) ORDER BY period_views DESC, period_watch_time DESC
    ),
    '[]'::jsonb
  )
  INTO v_top_tracks
  FROM (
    SELECT
      t.id AS track_id,
      t.title,
      t.cover_url,
      COALESCE(t.duration_sec, 0) AS duration_sec,
      t.created_at,
      COALESCE(SUM(m.views), 0)::BIGINT AS period_views,
      COALESCE(SUM(m.impressions), 0)::BIGINT AS period_impressions,
      COALESCE(SUM(m.clicks), 0)::BIGINT AS period_clicks,
      COALESCE(SUM(m.watch_time_seconds), 0)::BIGINT AS period_watch_time,
      t.avg_retention_pct,
      t.ctr_pct,
      t.likes_count,
      t.saves_count,
      t.shares_count,
      t.comments_count
    FROM public.tracks t
    LEFT JOIN public.track_metrics_daily m
      ON m.track_id = t.id AND m.day BETWEEN v_start_day AND v_today
    WHERE COALESCE(t.creator_id, t.uploaded_by, t.reciter_id) = p_creator_id
    GROUP BY t.id
    ORDER BY COALESCE(SUM(m.views), 0) DESC, t.views_count DESC, t.created_at DESC
    LIMIT 10
  ) top_t;

  RETURN jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'range', v_range,
    'generated_at', v_now,
    'period', jsonb_build_object(
      'start_day', v_start_day,
      'end_day', v_today,
      'previous_start_day', v_prev_start,
      'previous_end_day', v_prev_end
    ),
    'realtime', jsonb_build_object(
      'concurrent_listeners', v_concurrent,
      'views_last_60m', v_views_60m,
      'views_last_48h', v_views_48h,
      'last_60m_minutely', v_minutely,
      'last_48h_hourly', v_hourly
    ),
    'kpis', jsonb_build_object(
      'views', jsonb_build_object(
        'current', v_curr.views,
        'previous', v_prev.views,
        'delta_pct', CASE WHEN v_prev.views > 0 THEN ROUND(((v_curr.views - v_prev.views)::NUMERIC / v_prev.views::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'watch_time_seconds', jsonb_build_object(
        'current', v_curr.watch_time_seconds,
        'previous', v_prev.watch_time_seconds,
        'delta_pct', CASE WHEN v_prev.watch_time_seconds > 0 THEN ROUND(((v_curr.watch_time_seconds - v_prev.watch_time_seconds)::NUMERIC / v_prev.watch_time_seconds::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'impressions', jsonb_build_object(
        'current', v_curr.impressions,
        'previous', v_prev.impressions,
        'delta_pct', CASE WHEN v_prev.impressions > 0 THEN ROUND(((v_curr.impressions - v_prev.impressions)::NUMERIC / v_prev.impressions::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'ctr_pct', jsonb_build_object(
        'current', v_curr_ctr,
        'previous', v_prev_ctr,
        'delta_pct', CASE WHEN v_prev_ctr > 0 THEN ROUND(((v_curr_ctr - v_prev_ctr) / v_prev_ctr) * 100.0, 2) ELSE NULL END
      ),
      'unique_viewers', jsonb_build_object(
        'current', v_curr.unique_viewers,
        'previous', v_prev.unique_viewers,
        'delta_pct', CASE WHEN v_prev.unique_viewers > 0 THEN ROUND(((v_curr.unique_viewers - v_prev.unique_viewers)::NUMERIC / v_prev.unique_viewers::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'followers_total', v_followers_total,
      'followers_delta', jsonb_build_object(
        'current', v_followers_curr,
        'previous', v_followers_prev,
        'delta_pct', CASE WHEN v_followers_prev > 0 THEN ROUND(((v_followers_curr - v_followers_prev)::NUMERIC / v_followers_prev::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'likes_delta', jsonb_build_object(
        'current', v_curr.likes_delta,
        'previous', v_prev.likes_delta,
        'delta_pct', CASE WHEN v_prev.likes_delta > 0 THEN ROUND(((v_curr.likes_delta - v_prev.likes_delta)::NUMERIC / v_prev.likes_delta::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'saves_delta', jsonb_build_object(
        'current', v_curr.saves_delta,
        'previous', v_prev.saves_delta,
        'delta_pct', CASE WHEN v_prev.saves_delta > 0 THEN ROUND(((v_curr.saves_delta - v_prev.saves_delta)::NUMERIC / v_prev.saves_delta::NUMERIC) * 100.0, 2) ELSE NULL END
      ),
      'shares_delta', jsonb_build_object(
        'current', v_curr.shares_delta,
        'previous', v_prev.shares_delta,
        'delta_pct', CASE WHEN v_prev.shares_delta > 0 THEN ROUND(((v_curr.shares_delta - v_prev.shares_delta)::NUMERIC / v_prev.shares_delta::NUMERIC) * 100.0, 2) ELSE NULL END
      )
    ),
    'daily_series', v_daily,
    'top_tracks', v_top_tracks
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_studio_overview(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_get_studio_overview(UUID, TEXT) TO authenticated, service_role;

-- 7f. Per-Track Deep Analytics RPC (Overview, Reach/CTR/Traffic, Engagement/Retention, Audience)
CREATE OR REPLACE FUNCTION public.rpc_get_track_analytics(
  p_track_id UUID,
  p_range TEXT DEFAULT '28d'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_today DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_range TEXT := CASE
    WHEN lower(COALESCE(p_range, '28d')) IN ('7d','28d','90d','365d','lifetime')
      THEN lower(p_range)
    ELSE '28d'
  END;
  v_start_day DATE := CASE v_range
    WHEN '7d' THEN v_today - 6
    WHEN '28d' THEN v_today - 27
    WHEN '90d' THEN v_today - 89
    WHEN '365d' THEN v_today - 364
    ELSE DATE '2020-01-01'
  END;
  v_track RECORD;
  v_creator_id UUID;
  v_concurrent BIGINT := 0;
  v_views_60m BIGINT := 0;
  v_views_48h BIGINT := 0;
  v_minutely JSONB := '[]'::jsonb;
  v_hourly JSONB := '[]'::jsonb;
  v_daily JSONB := '[]'::jsonb;
  v_sum RECORD;
  v_traffic JSONB := '[]'::jsonb;
  v_retention JSONB := '[]'::jsonb;
  v_share_channels JSONB := '[]'::jsonb;
  v_countries JSONB := '[]'::jsonb;
  v_cities JSONB := '[]'::jsonb;
  v_devices JSONB := '[]'::jsonb;
  v_surfaces JSONB := '[]'::jsonb;
  v_langs JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_track FROM public.tracks WHERE id = p_track_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Track not found' USING ERRCODE = 'P0002';
  END IF;

  v_creator_id := public.resolve_track_creator_id(p_track_id);
  IF NOT public.is_creator_owner(v_creator_id) THEN
    RAISE EXCEPTION 'Forbidden: caller does not own requested track'
      USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(DISTINCT session_id)::BIGINT INTO v_concurrent
  FROM public.playback_sessions
  WHERE track_id = p_track_id
    AND last_heartbeat_at >= (v_now - INTERVAL '90 seconds');

  SELECT
    COALESCE(SUM(views), 0),
    COALESCE(jsonb_agg(jsonb_build_object(
      'minute_bucket', minute_bucket, 'views', views, 'watch_time_seconds', watch_time_seconds,
      'impressions', impressions, 'clicks', clicks, 'likes_delta', likes_delta,
      'saves_delta', saves_delta, 'shares_delta', shares_delta
    ) ORDER BY minute_bucket ASC), '[]'::jsonb)
  INTO v_views_60m, v_minutely
  FROM public.track_metrics_minutely
  WHERE track_id = p_track_id
    AND minute_bucket >= date_trunc('minute', v_now - INTERVAL '60 minutes');

  SELECT
    COALESCE(SUM(views), 0),
    COALESCE(jsonb_agg(jsonb_build_object(
      'hour_bucket', hour_bucket, 'views', views, 'watch_time_seconds', watch_time_seconds,
      'impressions', impressions, 'clicks', clicks
    ) ORDER BY hour_bucket ASC), '[]'::jsonb)
  INTO v_views_48h, v_hourly
  FROM (
    SELECT
      date_trunc('hour', minute_bucket) AS hour_bucket,
      SUM(views)::BIGINT AS views,
      SUM(watch_time_seconds)::BIGINT AS watch_time_seconds,
      SUM(impressions)::BIGINT AS impressions,
      SUM(clicks)::BIGINT AS clicks
    FROM public.track_metrics_minutely
    WHERE track_id = p_track_id
      AND minute_bucket >= date_trunc('hour', v_now - INTERVAL '48 hours')
    GROUP BY date_trunc('hour', minute_bucket)
  ) h;

  SELECT
    COALESCE(SUM(views), 0)::BIGINT AS views,
    COALESCE(SUM(unique_viewers), 0)::BIGINT AS unique_viewers,
    COALESCE(SUM(new_viewers), 0)::BIGINT AS new_viewers,
    COALESCE(SUM(returning_viewers), 0)::BIGINT AS returning_viewers,
    COALESCE(SUM(impressions), 0)::BIGINT AS impressions,
    COALESCE(SUM(clicks), 0)::BIGINT AS clicks,
    COALESCE(SUM(watch_time_seconds), 0)::BIGINT AS watch_time_seconds
  INTO v_sum
  FROM public.track_metrics_daily
  WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day', day,
    'views', views,
    'unique_viewers', unique_viewers,
    'impressions', impressions,
    'clicks', clicks,
    'ctr_pct', CASE WHEN impressions > 0 THEN ROUND((clicks::NUMERIC / impressions::NUMERIC) * 100.0, 2) ELSE 0 END,
    'watch_time_seconds', watch_time_seconds,
    'avg_view_duration_seconds', CASE WHEN views > 0 THEN ROUND(watch_time_seconds::NUMERIC / views::NUMERIC, 1) ELSE 0 END,
    'likes_delta', likes_delta,
    'saves_delta', saves_delta,
    'shares_delta', shares_delta,
    'comments_delta', comments_delta
  ) ORDER BY day ASC), '[]'::jsonb)
  INTO v_daily
  FROM public.track_metrics_daily
  WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'source', source,
    'impressions', impressions,
    'clicks', clicks,
    'ctr_pct', CASE WHEN impressions > 0 THEN ROUND((clicks::NUMERIC / impressions::NUMERIC) * 100.0, 2) ELSE 0 END,
    'views', views,
    'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_sum.views > 0 THEN ROUND((views::NUMERIC / v_sum.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC, impressions DESC), '[]'::jsonb)
  INTO v_traffic
  FROM (
    SELECT
      source,
      SUM(impressions)::BIGINT AS impressions,
      SUM(clicks)::BIGINT AS clicks,
      SUM(views)::BIGINT AS views,
      SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.track_traffic_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today
    GROUP BY source
  ) tr;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'bucket_pct', b.bucket_pct,
    'active_sessions', COALESCE(r.active_sessions, 0),
    'retention_pct', CASE WHEN base_max > 0 THEN ROUND(LEAST(100.0, (COALESCE(r.active_sessions, 0)::NUMERIC / base_max::NUMERIC) * 100.0), 2) ELSE 0 END,
    'replay_hits', COALESCE(r.replay_hits, 0)
  ) ORDER BY b.bucket_pct ASC), '[]'::jsonb)
  INTO v_retention
  FROM generate_series(0, 99) AS b(bucket_pct)
  LEFT JOIN public.track_retention_buckets r
    ON r.track_id = p_track_id AND r.bucket_pct = b.bucket_pct
  CROSS JOIN (
    SELECT COALESCE(MAX(active_sessions), 0)::BIGINT AS base_max
    FROM public.track_retention_buckets
    WHERE track_id = p_track_id
  ) mx;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', channel, 'count', cnt) ORDER BY cnt DESC), '[]'::jsonb)
  INTO v_share_channels
  FROM (
    SELECT channel, COUNT(*)::BIGINT AS cnt
    FROM public.track_shares
    WHERE track_id = p_track_id AND (created_at AT TIME ZONE 'UTC')::date BETWEEN v_start_day AND v_today
    GROUP BY channel
  ) sc;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'country_code', country_code,
    'views', views,
    'unique_viewers', unique_viewers,
    'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_sum.views > 0 THEN ROUND((views::NUMERIC / v_sum.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_countries
  FROM (
    SELECT country_code, SUM(views)::BIGINT AS views, SUM(unique_viewers)::BIGINT AS unique_viewers, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.track_geo_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today
    GROUP BY country_code
    ORDER BY SUM(views) DESC
    LIMIT 50
  ) cg;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'country_code', country_code,
    'region', region,
    'city', city,
    'views', views,
    'unique_viewers', unique_viewers,
    'watch_time_seconds', watch_time_seconds
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_cities
  FROM (
    SELECT country_code, region, city, SUM(views)::BIGINT AS views, SUM(unique_viewers)::BIGINT AS unique_viewers, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.track_geo_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today AND city <> ''
    GROUP BY country_code, region, city
    ORDER BY SUM(views) DESC
    LIMIT 50
  ) ctg;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', device_type, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_sum.views > 0 THEN ROUND((views::NUMERIC / v_sum.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_devices
  FROM (
    SELECT device_type, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today
    GROUP BY device_type
  ) dv;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', surface, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_sum.views > 0 THEN ROUND((views::NUMERIC / v_sum.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_surfaces
  FROM (
    SELECT surface, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today
    GROUP BY surface
  ) sf;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', app_language, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_sum.views > 0 THEN ROUND((views::NUMERIC / v_sum.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_langs
  FROM (
    SELECT app_language, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE track_id = p_track_id AND day BETWEEN v_start_day AND v_today
    GROUP BY app_language
  ) lg;

  RETURN jsonb_build_object(
    'ok', true,
    'track', jsonb_build_object(
      'id', v_track.id,
      'creator_id', v_creator_id,
      'title', v_track.title,
      'cover_url', v_track.cover_url,
      'duration_sec', COALESCE(v_track.duration_sec, 0),
      'created_at', v_track.created_at,
      'lifetime_views', v_track.views_count,
      'lifetime_impressions', v_track.impressions_count,
      'lifetime_watch_time_seconds', v_track.watch_time_seconds,
      'lifetime_likes', v_track.likes_count,
      'lifetime_saves', v_track.saves_count,
      'lifetime_shares', v_track.shares_count,
      'lifetime_comments', v_track.comments_count,
      'avg_retention_pct', v_track.avg_retention_pct,
      'ctr_pct', v_track.ctr_pct
    ),
    'range', v_range,
    'generated_at', v_now,
    'realtime', jsonb_build_object(
      'concurrent_listeners', v_concurrent,
      'views_last_60m', v_views_60m,
      'views_last_48h', v_views_48h,
      'last_60m_minutely', v_minutely,
      'last_48h_hourly', v_hourly
    ),
    'overview', jsonb_build_object(
      'views', v_sum.views,
      'unique_viewers', v_sum.unique_viewers,
      'watch_time_seconds', v_sum.watch_time_seconds,
      'avg_view_duration_seconds', CASE WHEN v_sum.views > 0 THEN ROUND(v_sum.watch_time_seconds::NUMERIC / v_sum.views::NUMERIC, 1) ELSE 0 END,
      'avg_retention_pct', v_track.avg_retention_pct,
      'daily_series', v_daily
    ),
    'reach', jsonb_build_object(
      'impressions', v_sum.impressions,
      'clicks', v_sum.clicks,
      'ctr_pct', CASE WHEN v_sum.impressions > 0 THEN ROUND((v_sum.clicks::NUMERIC / v_sum.impressions::NUMERIC) * 100.0, 2) ELSE 0 END,
      'traffic_sources', v_traffic
    ),
    'engagement', jsonb_build_object(
      'likes_count', v_track.likes_count,
      'saves_count', v_track.saves_count,
      'shares_count', v_track.shares_count,
      'comments_count', v_track.comments_count,
      'share_channels', v_share_channels,
      'retention_curve', v_retention
    ),
    'audience', jsonb_build_object(
      'new_viewers', v_sum.new_viewers,
      'returning_viewers', v_sum.returning_viewers,
      'countries', v_countries,
      'cities', v_cities,
      'devices', v_devices,
      'surfaces', v_surfaces,
      'languages', v_langs
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_track_analytics(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_get_track_analytics(UUID, TEXT) TO authenticated, service_role;

-- 7g. Creator Audience & Regions RPC (Country -> City Drilldown, New vs Returning, 7x24 Heatmap, Device/Lang)
CREATE OR REPLACE FUNCTION public.rpc_get_creator_audience(
  p_creator_id UUID,
  p_range TEXT DEFAULT '28d'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_today DATE := (v_now AT TIME ZONE 'UTC')::date;
  v_range TEXT := CASE
    WHEN lower(COALESCE(p_range, '28d')) IN ('7d','28d','90d','365d','lifetime')
      THEN lower(p_range)
    ELSE '28d'
  END;
  v_start_day DATE := CASE v_range
    WHEN '7d' THEN v_today - 6
    WHEN '28d' THEN v_today - 27
    WHEN '90d' THEN v_today - 89
    WHEN '365d' THEN v_today - 364
    ELSE DATE '2020-01-01'
  END;
  v_totals RECORD;
  v_countries JSONB := '[]'::jsonb;
  v_new_ret JSONB := '[]'::jsonb;
  v_heatmap JSONB := '[]'::jsonb;
  v_devices JSONB := '[]'::jsonb;
  v_surfaces JSONB := '[]'::jsonb;
  v_app_langs JSONB := '[]'::jsonb;
  v_content_langs JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_creator_owner(p_creator_id) THEN
    RAISE EXCEPTION 'Forbidden: caller does not own requested creator audience'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(SUM(views), 0)::BIGINT AS views,
    COALESCE(SUM(unique_viewers), 0)::BIGINT AS unique_viewers,
    COALESCE(SUM(new_viewers), 0)::BIGINT AS new_viewers,
    COALESCE(SUM(returning_viewers), 0)::BIGINT AS returning_viewers,
    COALESCE(SUM(watch_time_seconds), 0)::BIGINT AS watch_time_seconds
  INTO v_totals
  FROM public.track_metrics_daily
  WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today;

  -- Country -> nested top 15 Cities drill-down
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'country_code', c.country_code,
    'views', c.views,
    'unique_viewers', c.unique_viewers,
    'watch_time_seconds', c.watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_totals.views > 0 THEN ROUND((c.views::NUMERIC / v_totals.views::NUMERIC) * 100.0, 2) ELSE 0 END,
    'cities', COALESCE(ct.cities, '[]'::jsonb)
  ) ORDER BY c.views DESC), '[]'::jsonb)
  INTO v_countries
  FROM (
    SELECT
      country_code,
      SUM(views)::BIGINT AS views,
      SUM(unique_viewers)::BIGINT AS unique_viewers,
      SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.track_geo_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY country_code
    ORDER BY SUM(views) DESC
    LIMIT 100
  ) c
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'country_code', g.country_code,
      'region', g.region,
      'city', g.city,
      'views', g.views,
      'unique_viewers', g.unique_viewers,
      'watch_time_seconds', g.watch_time_seconds
    ) ORDER BY g.views DESC) AS cities
    FROM (
      SELECT
        country_code, region, city,
        SUM(views)::BIGINT AS views,
        SUM(unique_viewers)::BIGINT AS unique_viewers,
        SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
      FROM public.track_geo_daily
      WHERE creator_id = p_creator_id
        AND day BETWEEN v_start_day AND v_today
        AND country_code = c.country_code
        AND city <> ''
      GROUP BY country_code, region, city
      ORDER BY SUM(views) DESC
      LIMIT 15
    ) g
  ) ct ON true;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day', day,
    'new_viewers', new_viewers,
    'returning_viewers', returning_viewers,
    'total_viewers', new_viewers + returning_viewers
  ) ORDER BY day ASC), '[]'::jsonb)
  INTO v_new_ret
  FROM (
    SELECT day, SUM(new_viewers)::BIGINT AS new_viewers, SUM(returning_viewers)::BIGINT AS returning_viewers
    FROM public.track_metrics_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY day
  ) nr;

  -- Complete 7x24 active-hours matrix
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day_of_week', d.dow,
    'hour_utc', hr.h,
    'active_listeners', COALESCE(hm.active_listeners, 0),
    'watch_time_seconds', COALESCE(hm.watch_time_seconds, 0)
  ) ORDER BY d.dow ASC, hr.h ASC), '[]'::jsonb)
  INTO v_heatmap
  FROM generate_series(0, 6) AS d(dow)
  CROSS JOIN generate_series(0, 23) AS hr(h)
  LEFT JOIN public.creator_audience_hourly_heatmap hm
    ON hm.creator_id = p_creator_id AND hm.day_of_week = d.dow AND hm.hour_utc = hr.h;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', device_type, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_totals.views > 0 THEN ROUND((views::NUMERIC / v_totals.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_devices
  FROM (
    SELECT device_type, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY device_type
  ) dv;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', surface, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_totals.views > 0 THEN ROUND((views::NUMERIC / v_totals.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_surfaces
  FROM (
    SELECT surface, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY surface
  ) sf;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', app_language, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_totals.views > 0 THEN ROUND((views::NUMERIC / v_totals.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_app_langs
  FROM (
    SELECT app_language, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY app_language
  ) al;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', content_language, 'views', views, 'watch_time_seconds', watch_time_seconds,
    'share_of_views_pct', CASE WHEN v_totals.views > 0 THEN ROUND((views::NUMERIC / v_totals.views::NUMERIC) * 100.0, 2) ELSE 0 END
  ) ORDER BY views DESC), '[]'::jsonb)
  INTO v_content_langs
  FROM (
    SELECT content_language, SUM(views)::BIGINT AS views, SUM(watch_time_seconds)::BIGINT AS watch_time_seconds
    FROM public.creator_device_lang_daily
    WHERE creator_id = p_creator_id AND day BETWEEN v_start_day AND v_today
    GROUP BY content_language
  ) cl;

  RETURN jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'range', v_range,
    'generated_at', v_now,
    'totals', jsonb_build_object(
      'views', v_totals.views,
      'unique_viewers', v_totals.unique_viewers,
      'new_viewers', v_totals.new_viewers,
      'returning_viewers', v_totals.returning_viewers,
      'watch_time_seconds', v_totals.watch_time_seconds
    ),
    'countries', v_countries,
    'new_vs_returning_daily', v_new_ret,
    'active_hours_heatmap', v_heatmap,
    'devices', v_devices,
    'surfaces', v_surfaces,
    'app_languages', v_app_langs,
    'content_languages', v_content_langs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_creator_audience(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_get_creator_audience(UUID, TEXT) TO authenticated, service_role;

-- 7h. Scheduled Telemetry Maintenance & Pruning RPC (Service-Role / pg_cron ONLY)
CREATE OR REPLACE FUNCTION public.rpc_prune_telemetry_maintenance()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pruned_minutely INTEGER := 0;
  v_pruned_sessions INTEGER := 0;
BEGIN
  DELETE FROM public.track_metrics_minutely
  WHERE minute_bucket < (now() - INTERVAL '72 hours');
  GET DIAGNOSTICS v_pruned_minutely = ROW_COUNT;

  DELETE FROM public.playback_sessions
  WHERE last_heartbeat_at < (now() - INTERVAL '30 days');
  GET DIAGNOSTICS v_pruned_sessions = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'pruned_minutely', v_pruned_minutely,
    'pruned_sessions', v_pruned_sessions,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_prune_telemetry_maintenance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_prune_telemetry_maintenance() TO service_role;

-- ============================================================================
-- 8. SUPABASE REALTIME PUBLICATION (NARROW, IDEMPOTENT)
-- ============================================================================

DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY[
      'tracks',
      'track_metrics_minutely',
      'track_comments',
      'user_notifications'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- ============================================================================
-- 9. GUARDED PG_CRON SCHEDULE (PRUNE >72H MINUTELY & >30D SESSIONS HOURLY)
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'taffarus_prune_telemetry_maintenance'
    ) THEN
      PERFORM cron.schedule(
        'taffarus_prune_telemetry_maintenance',
        '15 * * * *',
        'SELECT public.rpc_prune_telemetry_maintenance();'
      );
    END IF;
  END IF;
END;
$$;

COMMIT;
