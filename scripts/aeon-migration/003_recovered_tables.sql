-- Add the five populated public tables hidden from PostgREST. Supabase Auth
-- remains the account authority. No credentials, auth.users or grants are copied.
CREATE TABLE IF NOT EXISTS public.course_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.lamhat_clips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), track_id uuid NOT NULL UNIQUE REFERENCES public.tracks(id),
  clip_start_sec int NOT NULL DEFAULT 0 CHECK (clip_start_sec >= 0),
  clip_end_sec int NOT NULL DEFAULT 30 CHECK (clip_end_sec - clip_start_sec BETWEEN 15 AND 45),
  hook_source text NOT NULL DEFAULT 'auto_verse_boundary' CHECK (hook_source IN
    ('rewind_heatmap','hook_start_sec','verse_boundary','whisper_boundary','auto_verse_boundary','editorial')),
  caption_preview text, mood_tags text[] NOT NULL DEFAULT '{}',
  impressions_count int NOT NULL DEFAULT 0, replay_count int NOT NULL DEFAULT 0,
  fast_skip_count int NOT NULL DEFAULT 0, complete_count int NOT NULL DEFAULT 0,
  convert_full_count int NOT NULL DEFAULT 0,
  replay_rate real NOT NULL DEFAULT 0 CHECK (replay_rate BETWEEN 0 AND 1),
  fast_skip_rate real NOT NULL DEFAULT 0 CHECK (fast_skip_rate BETWEEN 0 AND 1),
  conversion_to_full_rate real NOT NULL DEFAULT 0 CHECK (conversion_to_full_rate BETWEEN 0 AND 1),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lamhat_clips_active_quality ON public.lamhat_clips
  (is_active, replay_rate DESC, conversion_to_full_rate DESC, fast_skip_rate);
CREATE TABLE IF NOT EXISTS public.rec_model_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version text NOT NULL UNIQUE, weights jsonb NOT NULL,
  snips_score real, crm_lcb_95 real, sample_size int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false, notes text, created_by text NOT NULL DEFAULT 'ml_tuner_cron',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rec_model_configs_active ON public.rec_model_configs (is_active, created_at DESC);
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY, display_name text,
  role text NOT NULL DEFAULT 'listener' CHECK (role IN ('listener','creator','admin')),
  verified_scholar_id uuid, preferred_languages text[] NOT NULL DEFAULT ARRAY['ur','ar','en'],
  default_qari_id uuid, audio_quality_pref text NOT NULL DEFAULT 'auto'
    CHECK (audio_quality_pref IN ('auto','low','medium','high')),
  sleep_exclude_taste boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  followers_count bigint NOT NULL DEFAULT 0, following_count bigint NOT NULL DEFAULT 0,
  total_views_count bigint NOT NULL DEFAULT 0, total_watch_time_seconds bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.user_recap_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL, period_key text NOT NULL,
  total_minutes int NOT NULL DEFAULT 0,
  format_minutes jsonb NOT NULL DEFAULT '{"book":0,"naat":0,"quran":0,"lecture":0}',
  top_qari_id uuid, top_qari_name text, top_scholar_id uuid, top_scholar_name text,
  top_surah_track_id uuid, top_surah_title text, most_rewound_track_id uuid, most_rewound_title text,
  most_rewound_sec int DEFAULT 0, temporal_badge text NOT NULL DEFAULT 'Heart-Centered Listener',
  temporal_badge_subtitle text NOT NULL DEFAULT 'Building consistent daily spiritual moments',
  longest_streak_days int NOT NULL DEFAULT 1, top_discovery_track_id uuid, top_discovery_title text,
  story_cards jsonb NOT NULL DEFAULT '[]', computed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id,period_key)
);
REVOKE ALL ON public.course_waitlist, public.lamhat_clips, public.rec_model_configs,
  public.user_profiles, public.user_recap_snapshots FROM PUBLIC;
ALTER TABLE public.course_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lamhat_clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rec_model_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_recap_snapshots ENABLE ROW LEVEL SECURITY;
