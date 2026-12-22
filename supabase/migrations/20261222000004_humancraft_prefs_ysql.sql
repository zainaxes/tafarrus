-- Taffarus Human-Craft Core Upgrade — YugabyteDB Aeon PG19 Idempotent Migration
-- Extends public.user_notification_prefs with:
--   - comfort_view BOOLEAN DEFAULT false
--   - auto_pause_on_adhan BOOLEAN DEFAULT true
--   - playback_speed_by_category JSONB DEFAULT '{"sacred_recitation":1.0,"spoken_lecture":1.0}'::jsonb
-- Pure YSQL (ZERO Supabase auth.uid() / Realtime syntax).

ALTER TABLE public.user_notification_prefs
  ADD COLUMN IF NOT EXISTS comfort_view BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_pause_on_adhan BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS playback_speed_by_category JSONB NOT NULL DEFAULT '{"sacred_recitation":1.0,"spoken_lecture":1.0}'::jsonb;
