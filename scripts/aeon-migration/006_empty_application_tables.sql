-- Supabase public schema snapshot. Apply only to absent, empty application tables.
-- Supabase Auth remains external. Its foreign keys and lifecycle hooks must be enforced at cutover.
-- Preserve both 1024-dimensional arrays as real[] on Aeon. No pgvector dependency.
SET LOCAL search_path=public,pg_catalog;

CREATE TABLE public.user_playlists (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT ''::text,
  "is_public" bool NOT NULL DEFAULT false,
  "artwork_url" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK (((char_length(TRIM(BOTH FROM title)) >= 1) AND (char_length(TRIM(BOTH FROM title)) <= 120)))
);
ALTER TABLE public.user_playlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_playlists FROM PUBLIC;

CREATE TABLE public.experiments (
  "key" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "status" text NOT NULL DEFAULT 'draft'::text,
  "traffic_pct" int4 NOT NULL DEFAULT 10,
  "variants" jsonb NOT NULL DEFAULT '[{"name": "control", "weight": 50}, {"name": "treatment", "weight": 50}]'::jsonb,
  "killswitch_reason" text,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key),
  CHECK ((status = ANY (ARRAY['draft'::text, 'running'::text, 'paused'::text, 'auto_killed'::text, 'completed'::text]))),
  CHECK (((traffic_pct >= 0) AND (traffic_pct <= 100)))
);
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.experiments FROM PUBLIC;

CREATE TABLE public.blend_invites (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invite_token" text NOT NULL,
  "creator_user_id" text NOT NULL,
  "creator_name" text NOT NULL DEFAULT 'A Lawaih Listener'::text,
  "accepted_by_user_id" text,
  "accepted_by_name" text,
  "blend_playlist_id" uuid,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "accepted_at" timestamptz,
  UNIQUE (invite_token),
  PRIMARY KEY (id),
  CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'expired'::text])))
);
ALTER TABLE public.blend_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blend_invites FROM PUBLIC;

CREATE TABLE public.blend_playlists (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invite_token" text,
  "user_a" text NOT NULL,
  "user_b" text NOT NULL,
  "user_a_name" text NOT NULL DEFAULT 'Listener A'::text,
  "user_b_name" text NOT NULL DEFAULT 'Listener B'::text,
  "blended_vector" real[] CHECK (array_ndims("blended_vector")=1 AND cardinality("blended_vector")=1024),
  "harmony_pct" int4 NOT NULL DEFAULT 78,
  "shared_top_reciter_id" uuid,
  "shared_top_reciter_name" text,
  "track_entries" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "refreshed_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK (((harmony_pct >= 0) AND (harmony_pct <= 100))),
  UNIQUE (invite_token),
  PRIMARY KEY (id)
);
ALTER TABLE public.blend_playlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blend_playlists FROM PUBLIC;

CREATE TABLE public.blocked_media_hashes (
  "id" int8 GENERATED ALWAYS AS IDENTITY NOT NULL,
  "sha256" text,
  "audio_fingerprint" text,
  "reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (sha256)
);
ALTER TABLE public.blocked_media_hashes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blocked_media_hashes FROM PUBLIC;

CREATE TABLE public.clips (
  "id" text NOT NULL,
  "source_id" text NOT NULL,
  "source_url" text NOT NULL,
  "content_type" text NOT NULL,
  "media_mode" text NOT NULL DEFAULT 'audio'::text,
  "title" text NOT NULL,
  "part_number" int4 NOT NULL,
  "total_parts" int4 NOT NULL,
  "start_sec" float8 NOT NULL,
  "end_sec" float8 NOT NULL,
  "backdrop_type" text NOT NULL DEFAULT 'image'::text,
  "backdrop_id" text NOT NULL,
  "random_key" float8 NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((backdrop_type = ANY (ARRAY['video'::text, 'image'::text]))),
  CHECK ((end_sec > start_sec)),
  CHECK ((content_type = ANY (ARRAY['quran'::text, 'bayan'::text, 'naat'::text, 'nasheed'::text, 'podcast'::text, 'lecture'::text, 'video'::text, 'audio'::text]))),
  CHECK ((media_mode = ANY (ARRAY['audio'::text, 'video'::text]))),
  CHECK ((part_number >= 1)),
  PRIMARY KEY (id),
  CHECK (((random_key >= (0)::double precision) AND (random_key < (1)::double precision))),
  UNIQUE (source_id, part_number),
  CHECK ((start_sec >= (0)::double precision)),
  CHECK ((total_parts >= 1))
);
ALTER TABLE public.clips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clips FROM PUBLIC;

CREATE TABLE public.creator_blocked_users (
  "creator_id" uuid NOT NULL,
  "blocked_user_id" uuid NOT NULL,
  "reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, blocked_user_id)
);
ALTER TABLE public.creator_blocked_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_blocked_users FROM PUBLIC;

CREATE TABLE public.experiment_metrics_daily (
  "experiment_key" text NOT NULL,
  "variant" text NOT NULL,
  "metric_date" date NOT NULL DEFAULT CURRENT_DATE,
  "sample_size" int4 NOT NULL DEFAULT 0,
  "early_skip_rate" float4 NOT NULL DEFAULT 0,
  "median_session_sec" float4 NOT NULL DEFAULT 0,
  "save_rate" float4 NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (experiment_key) REFERENCES experiments(key) ON DELETE CASCADE,
  PRIMARY KEY (experiment_key, variant, metric_date)
);
ALTER TABLE public.experiment_metrics_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.experiment_metrics_daily FROM PUBLIC;

CREATE TABLE public.halqah_rooms (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "room_code" text NOT NULL,
  "title" text NOT NULL DEFAULT 'Lawaih Halqah'::text,
  "template_type" text NOT NULL DEFAULT 'custom'::text,
  "host_user_id" text NOT NULL,
  "host_name" text NOT NULL DEFAULT 'Host'::text,
  "queue_mode" text NOT NULL DEFAULT 'host_only'::text,
  "current_track_id" uuid,
  "playback_state" text NOT NULL DEFAULT 'paused'::text,
  "position_ms" int4 NOT NULL DEFAULT 0,
  "listener_count" int4 NOT NULL DEFAULT 1,
  "is_active" bool NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((listener_count >= 0)),
  PRIMARY KEY (id),
  CHECK ((playback_state = ANY (ARRAY['playing'::text, 'paused'::text]))),
  CHECK ((position_ms >= 0)),
  CHECK ((queue_mode = ANY (ARRAY['host_only'::text, 'collaborative'::text]))),
  UNIQUE (room_code),
  CHECK ((template_type = ANY (ARRAY['custom'::text, 'friday_kahf'::text, 'tahajjud_mulk'::text, 'seerah_circle'::text, 'naat_mehfil'::text])))
);
ALTER TABLE public.halqah_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.halqah_rooms FROM PUBLIC;

CREATE TABLE public.import_jobs (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "source_platform" text NOT NULL DEFAULT 'text'::text,
  "source_label" text,
  "raw_count" int4 NOT NULL DEFAULT 0,
  "exact_matches" int4 NOT NULL DEFAULT 0,
  "semantic_matches" int4 NOT NULL DEFAULT 0,
  "created_playlist_id" uuid,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((exact_matches >= 0)),
  PRIMARY KEY (id),
  CHECK ((raw_count >= 0)),
  CHECK ((semantic_matches >= 0)),
  CHECK ((source_platform = ANY (ARRAY['spotify'::text, 'youtube'::text, 'youtube_music'::text, 'picker'::text, 'text'::text])))
);
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_jobs FROM PUBLIC;

CREATE TABLE public.playlist_tracks (
  "playlist_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "position" int4 NOT NULL DEFAULT 0,
  "added_at" timestamptz NOT NULL DEFAULT now(),
  "rank_key" text NOT NULL DEFAULT '0|i00000'::text,
  PRIMARY KEY (playlist_id, track_id),
  FOREIGN KEY (playlist_id) REFERENCES user_playlists(id) ON DELETE CASCADE
);
ALTER TABLE public.playlist_tracks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.playlist_tracks FROM PUBLIC;

CREATE TABLE public.public_playlists (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "creator_user_id" text NOT NULL,
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT ''::text,
  "track_ids" uuid[] NOT NULL DEFAULT '{}'::uuid[],
  "title_embedding" real[] CHECK (array_ndims("title_embedding")=1 AND cardinality("title_embedding")=1024),
  "centroid_cohesion_score" float4 NOT NULL DEFAULT 0.0,
  "session_retention_score" float4 NOT NULL DEFAULT 0.0,
  "save_count" int4 NOT NULL DEFAULT 0,
  "is_public" bool NOT NULL DEFAULT true,
  "is_verified_sunni" bool NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);
ALTER TABLE public.public_playlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_playlists FROM PUBLIC;

CREATE TABLE public.scholar_patronage_txns (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "donor_user_id" uuid,
  "scholar_id" uuid NOT NULL,
  "amount_cents" int4 NOT NULL,
  "currency" text NOT NULL DEFAULT 'USD'::text,
  "provider" text NOT NULL DEFAULT 'web_stripe'::text,
  "provider_payment_id" text,
  "status" text NOT NULL DEFAULT 'completed'::text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((amount_cents >= 100)),
  PRIMARY KEY (id),
  UNIQUE (provider_payment_id),
  CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'refunded'::text])))
);
ALTER TABLE public.scholar_patronage_txns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scholar_patronage_txns FROM PUBLIC;

CREATE TABLE public.scholar_payout_ledger (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "period_month" date NOT NULL,
  "scholar_id" uuid NOT NULL,
  "scholar_name" text,
  "verified_organic_sec" int8 NOT NULL DEFAULT 0,
  "unique_plus_listeners" int4 NOT NULL DEFAULT 0,
  "subscription_share_cents" int4 NOT NULL DEFAULT 0,
  "patronage_cents" int4 NOT NULL DEFAULT 0,
  "total_payout_cents" int4 NOT NULL DEFAULT 0,
  "currency" text NOT NULL DEFAULT 'USD'::text,
  "payout_status" text NOT NULL DEFAULT 'pending'::text,
  "computed_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((payout_status = ANY (ARRAY['pending'::text, 'approved'::text, 'paid'::text]))),
  UNIQUE (period_month, scholar_id),
  PRIMARY KEY (id)
);
ALTER TABLE public.scholar_payout_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scholar_payout_ledger FROM PUBLIC;

CREATE TABLE public.system_alerts (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "severity" text NOT NULL DEFAULT 'warning'::text,
  "category" text NOT NULL,
  "title" text NOT NULL,
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "resolved" bool NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text])))
);
ALTER TABLE public.system_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_alerts FROM PUBLIC;

CREATE TABLE public.user_followed_scholars (
  "user_id" uuid NOT NULL,
  "scholar_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scholar_id)
);
ALTER TABLE public.user_followed_scholars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_followed_scholars FROM PUBLIC;

CREATE TABLE public.user_playback_state (
  "user_id" uuid NOT NULL,
  "active_device_id" text,
  "track_id" uuid,
  "position_ms" int8 NOT NULL DEFAULT 0,
  "ayah_key" text,
  "is_playing" bool NOT NULL DEFAULT false,
  "playback_rate" float4 NOT NULL DEFAULT 1.0,
  "queue_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id)
);
ALTER TABLE public.user_playback_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_playback_state FROM PUBLIC;

CREATE TABLE public.user_push_tokens (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "platform" text NOT NULL,
  "token" text NOT NULL,
  "device_name" text,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK ((platform = ANY (ARRAY['android_fcm'::text, 'ios_apns'::text, 'web_push'::text]))),
  UNIQUE (user_id, token)
);
ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_push_tokens FROM PUBLIC;

CREATE TABLE public.user_saved_tracks (
  "user_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, track_id)
);
ALTER TABLE public.user_saved_tracks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_saved_tracks FROM PUBLIC;

CREATE TABLE public.user_subscriptions (
  "user_id" uuid NOT NULL,
  "tier" text NOT NULL DEFAULT 'free'::text,
  "provider" text,
  "provider_customer_id" text,
  "provider_subscription_id" text,
  "status" text NOT NULL DEFAULT 'active'::text,
  "monthly_amount_cents" int4 NOT NULL DEFAULT 0,
  "currency" text NOT NULL DEFAULT 'USD'::text,
  "current_period_end" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ((monthly_amount_cents >= 0)),
  PRIMARY KEY (user_id),
  CHECK ((provider = ANY (ARRAY['web_stripe'::text, 'web_paddle'::text, 'google_play'::text, 'apple_iap'::text, 'manual'::text]))),
  CHECK ((status = ANY (ARRAY['active'::text, 'past_due'::text, 'canceled'::text, 'expired'::text]))),
  CHECK ((tier = ANY (ARRAY['free'::text, 'plus'::text, 'patron'::text])))
);
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_subscriptions FROM PUBLIC;

CREATE INDEX idx_blend_invites_token ON public.blend_invites USING btree (invite_token);
CREATE INDEX idx_blend_playlists_users ON public.blend_playlists USING btree (user_a, user_b, refreshed_at DESC);
CREATE INDEX idx_blocked_media_audio_fp ON public.blocked_media_hashes USING btree (audio_fingerprint) WHERE (audio_fingerprint IS NOT NULL);
CREATE INDEX idx_clips_content_type_random_key ON public.clips USING btree (content_type, random_key);
CREATE INDEX idx_clips_random_key ON public.clips USING btree (random_key);
CREATE INDEX idx_clips_source_id_part ON public.clips USING btree (source_id, part_number);
CREATE INDEX idx_creator_blocked_users_blocked ON public.creator_blocked_users USING btree (blocked_user_id);
CREATE INDEX idx_halqah_rooms_active ON public.halqah_rooms USING btree (is_active, updated_at DESC);
CREATE INDEX idx_import_jobs_user_recent ON public.import_jobs USING btree (user_id, created_at DESC);
CREATE INDEX idx_playlist_tracks_order ON public.playlist_tracks USING btree (playlist_id, "position", added_at);
CREATE INDEX idx_playlist_tracks_playlist_rank ON public.playlist_tracks USING btree (playlist_id, rank_key COLLATE "C");
CREATE INDEX idx_public_playlists_title_trgm ON public.public_playlists USING gin (title public.gin_trgm_ops);
CREATE INDEX idx_scholar_patronage_scholar ON public.scholar_patronage_txns USING btree (scholar_id, created_at DESC);
CREATE INDEX idx_scholar_payout_ledger_scholar ON public.scholar_payout_ledger USING btree (scholar_id, period_month DESC);
CREATE INDEX idx_system_alerts_unresolved ON public.system_alerts USING btree (resolved, created_at DESC);
CREATE INDEX idx_user_followed_scholars_user ON public.user_followed_scholars USING btree (user_id, created_at DESC);
CREATE INDEX idx_user_playback_state_updated_at ON public.user_playback_state USING btree (updated_at DESC);
CREATE INDEX idx_user_playlists_user ON public.user_playlists USING btree (user_id, updated_at DESC);
CREATE INDEX idx_user_push_tokens_user ON public.user_push_tokens USING btree (user_id);
CREATE INDEX idx_user_saved_tracks_cursor ON public.user_saved_tracks USING btree (user_id, created_at DESC, track_id DESC);
