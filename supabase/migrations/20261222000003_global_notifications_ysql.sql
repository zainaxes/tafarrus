-- Taffarus Global Notification Centre & Tadabbur Companion — Phase 1
-- Idempotent YugabyteDB Aeon / PostgreSQL 19 compatible distributed schema.
-- ZERO Supabase-specific syntax: no auth.uid(), no Supabase Realtime publications.
-- Note: On classic YSQL clusters you may replace `PRIMARY KEY (user_id)` with `PRIMARY KEY ((user_id) HASH)`;
-- YugabyteDB Aeon PG19 rejects `((col) HASH)` syntax, so standard PKs on `user_id` lead every table & index.

-- 1. User Notification Preferences & Location Profile (Single-Row per User)
CREATE TABLE IF NOT EXISTS public.user_notification_prefs (
  user_id UUID NOT NULL,
  -- Global Location & Prayer Settings
  country_code TEXT NOT NULL DEFAULT 'PK',
  city TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  calc_method TEXT NOT NULL DEFAULT 'Karachi' CHECK (
    calc_method IN (
      'Karachi', 'UmmAlQura', 'MoonsightingCommittee',
      'MuslimWorldLeague', 'NorthAmerica', 'Turkey', 'Singapore', 'Egyptian'
    )
  ),
  madhab TEXT NOT NULL DEFAULT 'Hanafi' CHECK (madhab IN ('Hanafi', 'Shafi')),
  hijri_manual_offset SMALLINT NOT NULL DEFAULT 0 CHECK (hijri_manual_offset BETWEEN -2 AND 2),
  jamaat_offsets_json JSONB NOT NULL DEFAULT '{"fajr":25,"dhuhr":15,"asr":15,"maghrib":5,"isha":15}'::jsonb,
  post_jamaat_delay_min SMALLINT NOT NULL DEFAULT 5 CHECK (post_jamaat_delay_min BETWEEN 0 AND 45),

  -- Tadabbur Companion Controls (Independent from Social)
  tadabbur_enabled BOOLEAN NOT NULL DEFAULT true,
  tadabbur_tone TEXT NOT NULL DEFAULT 'warm' CHECK (tadabbur_tone IN ('quiet', 'warm', 'virtue')),
  tadabbur_prayers_enabled JSONB NOT NULL DEFAULT '{"fajr":true,"dhuhr":false,"asr":false,"maghrib":true,"isha":false}'::jsonb,
  jummah_kahf_enabled BOOLEAN NOT NULL DEFAULT true,
  nightly_mulk_enabled BOOLEAN NOT NULL DEFAULT true,
  bedtime_local TEXT NOT NULL DEFAULT '22:30',
  drift_nudge_enabled BOOLEAN NOT NULL DEFAULT true,
  sacred_nights_enabled BOOLEAN NOT NULL DEFAULT true,

  -- Creators & Community Controls (Independent from Tadabbur)
  creators_enabled BOOLEAN NOT NULL DEFAULT true,
  community_enabled BOOLEAN NOT NULL DEFAULT true,
  quiet_hours_start TEXT NOT NULL DEFAULT '23:00',
  quiet_hours_end TEXT NOT NULL DEFAULT '05:00',
  daily_push_cap SMALLINT NOT NULL DEFAULT 3 CHECK (daily_push_cap BETWEEN 1 AND 10),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id)
);

-- 2. Per-Creator 3-State Bell Subscriptions
CREATE TABLE IF NOT EXISTS public.user_creator_bells (
  user_id UUID NOT NULL,
  creator_id UUID NOT NULL,
  bell_mode TEXT NOT NULL DEFAULT 'important' CHECK (bell_mode IN ('all', 'important', 'off')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, creator_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_bells_by_creator
  ON public.user_creator_bells (creator_id, bell_mode)
  INCLUDE (user_id)
  WHERE bell_mode <> 'off';

-- 3. Unified Server Notification Inbox (Extend existing public.user_notifications non-destructively)
CREATE TABLE IF NOT EXISTS public.user_notifications (
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  world TEXT NOT NULL DEFAULT 'creators',
  event_type TEXT NOT NULL DEFAULT 'creator_upload',
  group_key TEXT,
  grouped_count INT NOT NULL DEFAULT 1,
  actor_id UUID,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT,
  deep_link TEXT NOT NULL DEFAULT '/',
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  pushed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, created_at, id)
);

ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS world TEXT NOT NULL DEFAULT 'creators';
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'creator_upload';
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS group_key TEXT;
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS grouped_count INT NOT NULL DEFAULT 1;
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS body TEXT NOT NULL DEFAULT '';
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS deep_link TEXT NOT NULL DEFAULT '/';
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS pushed_at TIMESTAMPTZ;
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_user_notifications_world_created
  ON public.user_notifications (user_id, world ASC, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_notifications_group_key
  ON public.user_notifications (user_id, group_key)
  WHERE group_key IS NOT NULL AND is_read = false;

-- 4. Multi-Device Push Tokens (Android FCM, Web Push VAPID, Tauri Desktop)
CREATE TABLE IF NOT EXISTS public.user_push_devices (
  user_id UUID NOT NULL,
  device_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'web', 'desktop_tauri')),
  push_token TEXT,
  app_language TEXT NOT NULL DEFAULT 'ur',
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);

-- 5. Daily Push Cap Counter (Enforces <= daily_push_cap OS Pushes/Day)
CREATE TABLE IF NOT EXISTS public.user_daily_push_counts (
  user_id UUID NOT NULL,
  local_date DATE NOT NULL,
  push_count SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, local_date)
);
