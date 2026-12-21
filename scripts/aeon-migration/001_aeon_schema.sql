-- =============================================================================
-- Taffarus YugabyteDB Aeon Serverless Postgres 19 Migration Schema
-- Extensions: pg_trgm, unaccent, pgcrypto (pgvector NOT available -> Vectorize)
-- Generated from live Supabase OpenAPI + verified D1 backup schema
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Immutable Arabic + Urdu + English search normalization function
CREATE OR REPLACE FUNCTION public.taffarus_norm_text(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT trim(
    regexp_replace(
      translate(
        regexp_replace(
          lower(coalesce(input, '')),
          E'[\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u200C-\u200F]',
          '',
          'g'
        ),
        E'أإآٱىیےةؤئکھہ',
        E'اااايييهويكهه'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

-- -----------------------------------------------------------------------------
-- PART 1: Supabase Accessible Base Tables (53 tables)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."admin_audit_logs" (
  "id" uuid NOT NULL,
  "admin_id" uuid,
  "action" text,
  "target_user_id" uuid,
  "metadata_json" jsonb,
  "ip_address" text,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."article_categories" (
  "id" bigint NOT NULL,
  "source_id" integer,
  "name" text,
  "slug" text,
  "parent_slug" text,
  "article_count" integer,
  "sort_order" integer,
  "is_active" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."articles" (
  "id" uuid NOT NULL,
  "source_id" integer,
  "title" text,
  "slug" text,
  "url" text,
  "category_slugs" text[],
  "category_names" text[],
  "excerpt" text,
  "content_html" text,
  "published_at" timestamptz,
  "is_featured" boolean,
  "is_verified_sunni" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."auth_rate_limits" (
  "key" text NOT NULL,
  "attempts" integer,
  "window_start" timestamptz,
  PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS public."authors" (
  "id" uuid NOT NULL,
  "name" text,
  "slug" text,
  "era" text,
  "bio" text,
  "avatar_url" text,
  "is_verified_sunni" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."badge_tiers" (
  "id" uuid NOT NULL,
  "slug" text,
  "name" text,
  "color_hex" text,
  "label_text" text,
  "tooltip_text" text,
  "is_admin_only" boolean,
  "is_active" boolean,
  "sort_priority" integer,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."books" (
  "id" uuid NOT NULL,
  "external_id" text,
  "title" text,
  "author_id" uuid,
  "language" text,
  "category" text,
  "cover_url" text,
  "pdf_url" text,
  "epub_or_text_url" text,
  "page_count" integer,
  "file_size_mb" numeric,
  "description" text,
  "is_featured" boolean,
  "is_verified_sunni" boolean,
  "is_quarantined" boolean,
  "created_at" timestamptz,
  "related_track_id" uuid,
  "is_verified_partner" boolean,
  "status" text,
  "http_status" integer,
  "last_checked_at" timestamptz,
  "needs_scholarly_review" boolean,
  "scholarly_review_note" text,
  "uploaded_by" uuid,
  "ia_identifier" text,
  "ia_filename" text,
  "native_title" text,
  "publisher" text,
  "storage_provider" text,
  "ia_file_master" text,
  "ia_file_low" text,
  "r2_hot_key" text,
  "r2_hot_expires_at" timestamptz,
  "audio_sha256" text,
  "moderation_status" text,
  "uploader_user_id" uuid,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."categories" (
  "id" uuid NOT NULL,
  "name" text,
  "slug" text,
  "gradient_colors" jsonb,
  "cover_icon_url" text,
  "sort_order" integer,
  "is_active" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."chart_snapshots" (
  "chart_key" text NOT NULL,
  "period" text,
  "country_code" text,
  "entity_type" text,
  "entity_id" uuid NOT NULL,
  "rank" integer,
  "prev_rank" integer,
  "rank_delta" integer,
  "score" double precision,
  "plays_count" integer,
  "computed_at" timestamptz,
  PRIMARY KEY ("chart_key", "entity_id")
);

CREATE TABLE IF NOT EXISTS public."content_reports" (
  "id" uuid NOT NULL,
  "track_id" uuid,
  "track_title" text,
  "reason" text,
  "details" text,
  "reporter_email" text,
  "status" text,
  "created_at" timestamptz,
  "reporter_user_id" uuid,
  "actor_id" text,
  "entity_type" text,
  "entity_id" text,
  "notes" text,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."creator_audience_hourly_heatmap" (
  "creator_id" uuid NOT NULL,
  "day_of_week" integer NOT NULL,
  "hour_utc" integer NOT NULL,
  "active_listeners" bigint,
  "watch_time_seconds" bigint,
  "updated_at" timestamptz,
  PRIMARY KEY ("creator_id", "day_of_week", "hour_utc")
);

CREATE TABLE IF NOT EXISTS public."creator_auth_secrets" (
  "user_id" uuid NOT NULL,
  "password_hash" text,
  "password_updated_at" timestamptz,
  "google_sub" text,
  "updated_at" timestamptz,
  PRIMARY KEY ("user_id")
);

CREATE TABLE IF NOT EXISTS public."creator_device_lang_daily" (
  "creator_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "day" date NOT NULL,
  "device_type" text NOT NULL,
  "surface" text NOT NULL,
  "app_language" text NOT NULL,
  "content_language" text NOT NULL,
  "views" bigint,
  "watch_time_seconds" bigint,
  PRIMARY KEY ("creator_id", "track_id", "day", "device_type", "surface", "app_language", "content_language")
);

CREATE TABLE IF NOT EXISTS public."creator_follows" (
  "follower_id" uuid NOT NULL,
  "creator_id" uuid NOT NULL,
  "created_at" timestamptz,
  PRIMARY KEY ("follower_id", "creator_id")
);

CREATE TABLE IF NOT EXISTS public."creator_profiles" (
  "id" uuid NOT NULL,
  "email" text,
  "display_name" text,
  "slug" text,
  "creator_type" text,
  "bio" text,
  "avatar_url" text,
  "banner_url" text,
  "is_verified" boolean,
  "is_banned" boolean,
  "role" text,
  "daily_upload_limit" integer,
  "onboarding_completed" boolean,
  "linked_reciter_id" uuid,
  "linked_author_id" uuid,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  "account_origin" text,
  "created_by_admin_id" uuid,
  "is_official" boolean,
  "email_verified" boolean,
  "badge_tier_id" uuid,
  "has_password" boolean,
  "password_updated_at" timestamptz,
  "oauth_hijack_locked" boolean,
  "ban_reason" text,
  "banned_at" timestamptz,
  "followers_count" bigint,
  "following_count" bigint,
  "total_views_count" bigint,
  "total_watch_time_seconds" bigint,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."creator_submitted_lyrics" (
  "id" uuid NOT NULL,
  "track_id" uuid,
  "submitted_by" uuid,
  "language" text,
  "script" text,
  "is_rtl" boolean,
  "raw_text" text,
  "poet_name" text,
  "review_status" text,
  "r2_original_key" text,
  "notes" text,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."explore_tags" (
  "slug" text NOT NULL,
  "label" text,
  "group_type" text,
  "accent_hex" text,
  "sort_order" integer,
  PRIMARY KEY ("slug")
);

CREATE TABLE IF NOT EXISTS public."home_sections" (
  "id" uuid NOT NULL,
  "title" text,
  "subtitle" text,
  "section_type" text,
  "filter_query" jsonb,
  "sort_order" integer,
  "is_active" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."impression_logs" (
  "id" bigint NOT NULL,
  "user_id" text,
  "item_id" uuid,
  "item_type" text,
  "surface" text,
  "shelf_id" text,
  "position" integer,
  "logging_propensity" real,
  "is_exploration" boolean,
  "clicked" boolean,
  "created_at" timestamptz NOT NULL,
  "completed_60s" boolean,
  "counterfactual_reward" real,
  PRIMARY KEY ("id", "created_at")
) PARTITION BY RANGE ("created_at");
CREATE TABLE IF NOT EXISTS public."impression_logs_2026_11" PARTITION OF public."impression_logs" FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2026_12" PARTITION OF public."impression_logs" FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_01" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_02" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_03" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_04" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-04-01 00:00:00+00') TO ('2027-05-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_05" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-05-01 00:00:00+00') TO ('2027-06-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_06" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-06-01 00:00:00+00') TO ('2027-07-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_07" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-07-01 00:00:00+00') TO ('2027-08-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_08" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-08-01 00:00:00+00') TO ('2027-09-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_09" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-09-01 00:00:00+00') TO ('2027-10-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_10" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-10-01 00:00:00+00') TO ('2027-11-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_11" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-11-01 00:00:00+00') TO ('2027-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_2027_12" PARTITION OF public."impression_logs" FOR VALUES FROM ('2027-12-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."impression_logs_default" PARTITION OF public."impression_logs" DEFAULT;

CREATE TABLE IF NOT EXISTS public."item_cooccurrence" (
  "source_item_id" uuid NOT NULL,
  "source_item_type" text NOT NULL,
  "target_item_id" uuid NOT NULL,
  "target_item_type" text NOT NULL,
  "weight" real,
  "co_listen_count" integer,
  "playlist_co_count" integer,
  "cross_format" boolean,
  "updated_at" timestamptz,
  "edge_type" text,
  "transition_count" integer,
  PRIMARY KEY ("source_item_id", "source_item_type", "target_item_id", "target_item_type")
);

CREATE TABLE IF NOT EXISTS public."item_embeddings" (
  "item_id" uuid NOT NULL,
  "item_type" text NOT NULL,
  "embedding" real[],
  "category_slug" text,
  "reciter_id" uuid,
  "language" text,
  "surah_number" integer,
  "mood_tags" text[],
  "semantic_tokens" text[],
  "acoustic_profile" jsonb,
  "transcript_excerpt" text,
  "audio_fingerprint" text,
  "is_ambient" boolean,
  "cold_start_stage" integer,
  "upload_quality_flag" text,
  "embedded_at" timestamptz,
  "updated_at" timestamptz,
  "lufs" real,
  "true_peak_db" real,
  "hook_start_sec" integer,
  "acoustic_energy" real,
  "acoustic_calmness" real,
  "acoustic_cadence" real,
  PRIMARY KEY ("item_id", "item_type")
);

CREATE TABLE IF NOT EXISTS public."listener_profiles" (
  "actor_id" text NOT NULL,
  "user_id" uuid,
  "handle" text,
  "display_name" text,
  "bio" text,
  "avatar_url" text,
  "is_public" boolean,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  PRIMARY KEY ("actor_id")
);

CREATE TABLE IF NOT EXISTS public."live_streams" (
  "id" uuid NOT NULL,
  "slug" text,
  "title" text,
  "subtitle" text,
  "stream_url" text,
  "cover_url" text,
  "category" text,
  "is_verified_sunni" boolean,
  "is_active" boolean,
  "sort_order" integer,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."moderation_rules" (
  "id" uuid NOT NULL,
  "rule_type" text,
  "pattern" text,
  "notes" text,
  "is_active" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."password_reset_tokens" (
  "id" uuid NOT NULL,
  "user_id" uuid,
  "token_hash" text,
  "expires_at" timestamptz,
  "used_at" timestamptz,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."playback_sessions" (
  "session_id" uuid NOT NULL,
  "track_id" uuid,
  "creator_id" uuid,
  "user_id" uuid,
  "visitor_hash" text,
  "traffic_source" text,
  "surface" text,
  "device_type" text,
  "os_family" text,
  "country_code" character(2),
  "region" text,
  "city" text,
  "timezone" text,
  "app_language" text,
  "content_language" text,
  "started_at" timestamptz NOT NULL,
  "last_heartbeat_at" timestamptz,
  "accumulated_watch_seconds" integer,
  "max_position_seconds" integer,
  "view_counted" boolean,
  "is_returning_visitor" boolean,
  "is_completed" boolean,
  PRIMARY KEY ("session_id", "started_at")
) PARTITION BY RANGE ("started_at");
CREATE TABLE IF NOT EXISTS public."playback_sessions_2026_11" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2026_12" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_01" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_02" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_03" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_04" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-04-01 00:00:00+00') TO ('2027-05-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_05" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-05-01 00:00:00+00') TO ('2027-06-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_06" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-06-01 00:00:00+00') TO ('2027-07-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_07" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-07-01 00:00:00+00') TO ('2027-08-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_08" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-08-01 00:00:00+00') TO ('2027-09-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_09" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-09-01 00:00:00+00') TO ('2027-10-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_10" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-10-01 00:00:00+00') TO ('2027-11-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_11" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-11-01 00:00:00+00') TO ('2027-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_2027_12" PARTITION OF public."playback_sessions" FOR VALUES FROM ('2027-12-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."playback_sessions_default" PARTITION OF public."playback_sessions" DEFAULT;

CREATE TABLE IF NOT EXISTS public."playlist_items" (
  "playlist_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "position" integer,
  "added_at" timestamptz,
  "rank_key" text,
  PRIMARY KEY ("playlist_id", "track_id")
);

CREATE TABLE IF NOT EXISTS public."playlists" (
  "id" uuid NOT NULL,
  "owner_actor_id" text,
  "user_id" uuid,
  "title" text,
  "description" text,
  "visibility" text,
  "is_editorial" boolean,
  "cover_url" text,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."profile_follows" (
  "follower_actor_id" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "created_at" timestamptz,
  PRIMARY KEY ("follower_actor_id", "target_type", "target_id")
);

CREATE TABLE IF NOT EXISTS public."quran_verses" (
  "surah_number" integer NOT NULL,
  "ayah_number" integer NOT NULL,
  "verse_key" text,
  "text_uthmani" text,
  "translation_ur_kanzuliman" text,
  "translation_en_kanzuliman" text,
  "source_verified" text,
  "created_at" timestamptz,
  PRIMARY KEY ("surah_number", "ayah_number")
);

CREATE TABLE IF NOT EXISTS public."reciters" (
  "id" uuid NOT NULL,
  "name" text,
  "slug" text,
  "bio" text,
  "avatar_url" text,
  "banner_url" text,
  "verified_badge" boolean,
  "monthly_listeners_display" text,
  "created_at" timestamptz,
  "is_verified_sunni" boolean,
  "is_creator" boolean,
  "badge_tier_id" uuid,
  "is_official" boolean,
  "role" text,
  "creator_role" text,
  "country_code" text,
  "monthly_listeners" integer,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."reengagement_bandit_logs" (
  "id" bigint NOT NULL,
  "user_id" text,
  "trigger_type" text,
  "item_id" uuid,
  "payload" jsonb,
  "opened" boolean,
  "ignored_streak" integer,
  "next_eligible_at" timestamptz,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."releases" (
  "id" uuid NOT NULL,
  "slug" text,
  "creator_id" uuid,
  "release_type" text,
  "title" text,
  "description" text,
  "cover_url" text,
  "release_year" integer,
  "language" text,
  "is_verified" boolean,
  "published_at" timestamptz,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."remote_app_config" (
  "id" text NOT NULL,
  "announcement_banner" text,
  "seasonal_theme" text,
  "featured_collection_id" text,
  "contact_email" text,
  "r2_manifest_url" text,
  "store_update_url" text,
  "updated_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."remote_rss_feeds" (
  "id" uuid NOT NULL,
  "name" text,
  "feed_url" text,
  "default_category_id" uuid,
  "is_verified_sunni" boolean,
  "is_active" boolean,
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."shelf_bandit_stats" (
  "user_segment" text NOT NULL,
  "time_bucket" text NOT NULL,
  "day_type" text NOT NULL,
  "device_type" text NOT NULL,
  "shelf_id" text NOT NULL,
  "alpha" real,
  "beta" real,
  "impressions" integer,
  "reward_sum" real,
  "updated_at" timestamptz,
  PRIMARY KEY ("user_segment", "time_bucket", "day_type", "device_type", "shelf_id")
);

CREATE TABLE IF NOT EXISTS public."track_comments" (
  "id" uuid NOT NULL,
  "track_id" uuid,
  "user_id" uuid,
  "parent_id" uuid,
  "body" text,
  "timestamp_seconds" integer,
  "likes_count" integer,
  "is_pinned" boolean,
  "is_creator_hearted" boolean,
  "is_deleted" boolean,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."track_geo_daily" (
  "track_id" uuid NOT NULL,
  "creator_id" uuid,
  "day" date NOT NULL,
  "country_code" character(2) NOT NULL,
  "region" text NOT NULL,
  "city" text NOT NULL,
  "views" bigint,
  "unique_viewers" bigint,
  "watch_time_seconds" bigint,
  PRIMARY KEY ("track_id", "day", "country_code", "region", "city")
);

CREATE TABLE IF NOT EXISTS public."track_likes" (
  "user_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "created_at" timestamptz,
  PRIMARY KEY ("user_id", "track_id")
);

CREATE TABLE IF NOT EXISTS public."track_lyrics" (
  "id" uuid NOT NULL,
  "track_id" uuid,
  "title" text,
  "normalized_title" text,
  "poet_name" text,
  "language" text,
  "is_rtl" boolean,
  "has_timestamps" boolean,
  "stanzas" jsonb,
  "lrc_raw" text,
  "plain_text" text,
  "source" text,
  "is_verified_sunni" boolean,
  "needs_scholarly_review" boolean,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  "primary_lang" text,
  "is_verified" boolean,
  "sync_type" text,
  "lines_json" jsonb,
  "created_by" uuid,
  "approved_by" uuid,
  "approved_at" timestamptz,
  "lrc_content" text,
  "status" text,
  "locked_at" timestamptz,
  "r2_original_key" text,
  "schema_version" integer,
  "script" text,
  "error_message" text,
  "duration_ms" integer,
  "line_count" integer,
  "word_count" integer,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."track_metrics_daily" (
  "track_id" uuid NOT NULL,
  "creator_id" uuid,
  "day" date NOT NULL,
  "views" bigint,
  "unique_viewers" bigint,
  "new_viewers" bigint,
  "returning_viewers" bigint,
  "impressions" bigint,
  "clicks" bigint,
  "watch_time_seconds" bigint,
  "likes_delta" integer,
  "saves_delta" integer,
  "shares_delta" integer,
  "comments_delta" integer,
  PRIMARY KEY ("track_id", "day")
) PARTITION BY RANGE ("day");
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2026_11" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2026_12" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_01" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_02" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-02-01') TO ('2027-03-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_03" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-03-01') TO ('2027-04-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_04" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-04-01') TO ('2027-05-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_05" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-05-01') TO ('2027-06-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_06" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-06-01') TO ('2027-07-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_07" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-07-01') TO ('2027-08-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_08" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-08-01') TO ('2027-09-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_09" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-09-01') TO ('2027-10-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_10" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-10-01') TO ('2027-11-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_11" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-11-01') TO ('2027-12-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_2027_12" PARTITION OF public."track_metrics_daily" FOR VALUES FROM ('2027-12-01') TO ('2028-01-01');
CREATE TABLE IF NOT EXISTS public."track_metrics_daily_default" PARTITION OF public."track_metrics_daily" DEFAULT;

CREATE TABLE IF NOT EXISTS public."track_metrics_minutely" (
  "track_id" uuid NOT NULL,
  "creator_id" uuid,
  "minute_bucket" timestamptz NOT NULL,
  "views" integer,
  "watch_time_seconds" integer,
  "impressions" integer,
  "clicks" integer,
  "likes_delta" integer,
  "saves_delta" integer,
  "shares_delta" integer,
  PRIMARY KEY ("track_id", "minute_bucket")
) PARTITION BY RANGE ("minute_bucket");
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2026_11" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2026_12" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_01" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_02" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_03" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_04" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-04-01 00:00:00+00') TO ('2027-05-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_05" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-05-01 00:00:00+00') TO ('2027-06-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_06" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-06-01 00:00:00+00') TO ('2027-07-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_07" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-07-01 00:00:00+00') TO ('2027-08-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_08" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-08-01 00:00:00+00') TO ('2027-09-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_09" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-09-01 00:00:00+00') TO ('2027-10-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_10" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-10-01 00:00:00+00') TO ('2027-11-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_11" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-11-01 00:00:00+00') TO ('2027-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_2027_12" PARTITION OF public."track_metrics_minutely" FOR VALUES FROM ('2027-12-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."track_metrics_minutely_default" PARTITION OF public."track_metrics_minutely" DEFAULT;

CREATE TABLE IF NOT EXISTS public."track_retention_buckets" (
  "track_id" uuid NOT NULL,
  "bucket_pct" integer NOT NULL,
  "active_sessions" bigint,
  "replay_hits" bigint,
  "updated_at" timestamptz,
  PRIMARY KEY ("track_id", "bucket_pct")
);

CREATE TABLE IF NOT EXISTS public."track_rewind_heatmaps" (
  "item_id" uuid NOT NULL,
  "bucket_5s" integer NOT NULL,
  "rewind_count" integer,
  "updated_at" timestamptz,
  PRIMARY KEY ("item_id", "bucket_5s")
);

CREATE TABLE IF NOT EXISTS public."track_saves" (
  "user_id" uuid NOT NULL,
  "track_id" uuid NOT NULL,
  "collection_name" text,
  "created_at" timestamptz,
  PRIMARY KEY ("user_id", "track_id")
);

CREATE TABLE IF NOT EXISTS public."track_shares" (
  "id" uuid NOT NULL,
  "track_id" uuid,
  "user_id" uuid,
  "visitor_hash" text,
  "channel" text,
  "country_code" character(2),
  "created_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."track_traffic_daily" (
  "track_id" uuid NOT NULL,
  "creator_id" uuid,
  "day" date NOT NULL,
  "source" text NOT NULL,
  "impressions" bigint,
  "clicks" bigint,
  "views" bigint,
  "watch_time_seconds" bigint,
  PRIMARY KEY ("track_id", "day", "source")
);

CREATE TABLE IF NOT EXISTS public."tracks" (
  "id" uuid NOT NULL,
  "external_id" text,
  "title" text,
  "reciter_id" uuid,
  "category_id" uuid,
  "genre_tags" text[],
  "album_or_collection" text,
  "cover_url" text,
  "audio_64k_url" text,
  "audio_320k_url" text,
  "video_480p_url" text,
  "video_720p_url" text,
  "duration_sec" integer,
  "lyrics_or_translation" text,
  "is_featured" boolean,
  "created_at" timestamptz,
  "is_verified_sunni" boolean,
  "is_quarantined" boolean,
  "related_book_id" uuid,
  "is_verified_partner" boolean,
  "status" text,
  "http_status" integer,
  "last_checked_at" timestamptz,
  "needs_scholarly_review" boolean,
  "scholarly_review_note" text,
  "category_slug" text,
  "surah_number" integer,
  "quran_com_reciter_id" integer,
  "ayah_timestamps" jsonb,
  "is_live_stream" boolean,
  "uploaded_by" uuid,
  "created_by" uuid,
  "ia_identifier" text,
  "ia_filename" text,
  "native_title" text,
  "poet_name" text,
  "language" text,
  "storage_provider" text,
  "ia_file_master" text,
  "ia_file_low" text,
  "r2_hot_key" text,
  "r2_hot_expires_at" timestamptz,
  "audio_sha256" text,
  "lufs_integrated" real,
  "true_peak_db" real,
  "moderation_status" text,
  "moderation_reason" text,
  "uploader_user_id" uuid,
  "hot_play_count" integer,
  "release_id" uuid,
  "track_number" integer,
  "mood_tags" text[],
  "published_at" timestamptz,
  "raw_title" text,
  "media_type" text,
  "clip_source" text,
  "source_track_id" uuid,
  "video_url" text,
  "video_poster_url" text,
  "moderation_scores" jsonb,
  "media_sha256" text,
  "audio_fingerprint" text,
  "like_count" integer,
  "creator_id" uuid,
  "views_count" bigint,
  "unique_viewers_count" bigint,
  "impressions_count" bigint,
  "watch_time_seconds" bigint,
  "likes_count" bigint,
  "saves_count" bigint,
  "shares_count" bigint,
  "comments_count" bigint,
  "avg_retention_pct" numeric,
  "ctr_pct" numeric,
  "last_activity_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."user_collection_items" (
  "actor_id" text NOT NULL,
  "bucket" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "metadata" jsonb,
  "created_at" timestamptz,
  PRIMARY KEY ("actor_id", "bucket", "entity_type", "entity_id")
);

CREATE TABLE IF NOT EXISTS public."user_events" (
  "id" bigint NOT NULL,
  "user_id" text,
  "session_id" text,
  "item_id" uuid,
  "item_type" text,
  "event_type" text,
  "listen_sec" integer,
  "duration_sec" integer,
  "volume_level" real,
  "is_ambient" boolean,
  "playlist_title" text,
  "local_hour" integer,
  "day_of_week" integer,
  "entropy_weight" real,
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL,
  "volume_delta" real,
  "rewind_timestamp_sec" integer,
  "mushaf_dwell_sec" integer,
  "is_background" boolean,
  "is_taste_isolated" boolean,
  "event_uuid" text,
  PRIMARY KEY ("id", "created_at")
) PARTITION BY RANGE ("created_at");
CREATE TABLE IF NOT EXISTS public."user_events_2026_11" PARTITION OF public."user_events" FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2026_12" PARTITION OF public."user_events" FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_01" PARTITION OF public."user_events" FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_02" PARTITION OF public."user_events" FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_03" PARTITION OF public."user_events" FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_04" PARTITION OF public."user_events" FOR VALUES FROM ('2027-04-01 00:00:00+00') TO ('2027-05-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_05" PARTITION OF public."user_events" FOR VALUES FROM ('2027-05-01 00:00:00+00') TO ('2027-06-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_06" PARTITION OF public."user_events" FOR VALUES FROM ('2027-06-01 00:00:00+00') TO ('2027-07-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_07" PARTITION OF public."user_events" FOR VALUES FROM ('2027-07-01 00:00:00+00') TO ('2027-08-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_08" PARTITION OF public."user_events" FOR VALUES FROM ('2027-08-01 00:00:00+00') TO ('2027-09-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_09" PARTITION OF public."user_events" FOR VALUES FROM ('2027-09-01 00:00:00+00') TO ('2027-10-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_10" PARTITION OF public."user_events" FOR VALUES FROM ('2027-10-01 00:00:00+00') TO ('2027-11-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_11" PARTITION OF public."user_events" FOR VALUES FROM ('2027-11-01 00:00:00+00') TO ('2027-12-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_2027_12" PARTITION OF public."user_events" FOR VALUES FROM ('2027-12-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS public."user_events_default" PARTITION OF public."user_events" DEFAULT;

CREATE TABLE IF NOT EXISTS public."user_notifications" (
  "id" uuid NOT NULL,
  "user_id" uuid,
  "kind" text,
  "title" text,
  "message" text,
  "related_item_id" text,
  "related_item_title" text,
  "is_read" boolean,
  "created_at" timestamptz,
  "recipient_id" uuid,
  "actor_id" uuid,
  "type" text,
  "entity_type" text,
  "entity_id" uuid,
  "payload" jsonb,
  "read_at" timestamptz,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS public."user_taste_profiles" (
  "user_id" text NOT NULL,
  "long_term_vector" real[],
  "session_vector" real[],
  "temporal_prefs" jsonb,
  "favorite_reciter_ids" uuid[],
  "preferred_languages" text[],
  "preferred_intents" text[],
  "active_mood" text,
  "skip_guard_remaining" integer,
  "session_event_count" integer,
  "last_event_at" timestamptz,
  "created_at" timestamptz,
  "updated_at" timestamptz,
  "session_neg_vector" real[],
  "format_calibration_ratios" jsonb,
  "blocked_reciter_ids" uuid[],
  "blocked_item_ids" uuid[],
  "rapid_skip_streak" integer,
  "last_skip_at" timestamptz,
  "avg_exit_minutes" real,
  "taste_isolated_session" boolean,
  "pinned_quick_pick_ids" uuid[],
  PRIMARY KEY ("user_id")
);

CREATE TABLE IF NOT EXISTS public."user_track_memory" (
  "user_id" text NOT NULL,
  "item_id" uuid NOT NULL,
  "item_type" text,
  "repeat_count" integer,
  "total_listen_sec" integer,
  "last_position_sec" integer,
  "last_ayah_number" integer,
  "last_played_at" timestamptz,
  "first_played_at" timestamptz,
  "saved" boolean,
  PRIMARY KEY ("user_id", "item_id")
);

-- Placeholder partitioned table for creator_analytics_daily (HTTP 403 in Supabase REST; schema only)
CREATE TABLE IF NOT EXISTS public.creator_analytics_daily (
  day date NOT NULL,
  creator_id uuid NOT NULL,
  plays bigint NOT NULL DEFAULT 0,
  unique_listeners bigint NOT NULL DEFAULT 0,
  saves bigint NOT NULL DEFAULT 0,
  shares bigint NOT NULL DEFAULT 0,
  listen_minutes numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, day)
) PARTITION BY RANGE (day);
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2026_11" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2026_12" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_01" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_02" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-02-01') TO ('2027-03-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_03" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-03-01') TO ('2027-04-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_04" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-04-01') TO ('2027-05-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_05" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-05-01') TO ('2027-06-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_06" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-06-01') TO ('2027-07-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_07" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-07-01') TO ('2027-08-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_08" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-08-01') TO ('2027-09-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_09" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-09-01') TO ('2027-10-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_10" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-10-01') TO ('2027-11-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_11" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-11-01') TO ('2027-12-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_2027_12" PARTITION OF public."creator_analytics_daily" FOR VALUES FROM ('2027-12-01') TO ('2028-01-01');
CREATE TABLE IF NOT EXISTS public."creator_analytics_daily_default" PARTITION OF public."creator_analytics_daily" DEFAULT;

-- -----------------------------------------------------------------------------
-- PART 2: Cloudflare D1 Tadabbur Corpus Tables (Postgres + GIN FTS + pg_trgm)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.corpus_meta (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.masail_books (
  slug text PRIMARY KEY,
  title_en text NOT NULL,
  title_ur text,
  author_en text,
  author_ur text,
  language text NOT NULL CHECK (language IN ('en', 'ur')),
  madhab text NOT NULL DEFAULT 'hanafi' CHECK (madhab = 'hanafi'),
  book_priority integer NOT NULL DEFAULT 100,
  archive_identifier text,
  total_volumes integer NOT NULL DEFAULT 1,
  volumes_manifest_json text NOT NULL DEFAULT '[]',
  is_verified integer NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  created_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.masail_categories (
  slug text PRIMARY KEY,
  parent_slug text,
  label_en text NOT NULL,
  label_ur text NOT NULL,
  accent_color text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  is_essential_topic integer NOT NULL DEFAULT 0 CHECK (is_essential_topic IN (0, 1))
);

CREATE TABLE IF NOT EXISTS public.masail_entries (
  id text PRIMARY KEY,
  book_slug text NOT NULL REFERENCES public.masail_books(slug) ON DELETE RESTRICT,
  language text NOT NULL CHECK (language IN ('en', 'ur')),
  category_slug text NOT NULL REFERENCES public.masail_categories(slug) ON DELETE RESTRICT,
  subcategory_slug text NOT NULL REFERENCES public.masail_categories(slug) ON DELETE RESTRICT,
  title_en text NOT NULL,
  title_ur text,
  ruling_tag text,
  short_answer_en text NOT NULL,
  short_answer_ur text,
  verbatim_text text NOT NULL,
  conditions_json text NOT NULL DEFAULT '[]',
  user_questions_text text NOT NULL DEFAULT '',
  is_essential integer NOT NULL DEFAULT 0 CHECK (is_essential IN (0, 1)),
  pdf_ref_json text NOT NULL DEFAULT '{}',
  ocr_confidence double precision,
  verification_status text NOT NULL DEFAULT 'draft' CHECK (verification_status IN ('draft', 'verified', 'published')),
  content_sha256 text,
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint),
  search_text_norm text GENERATED ALWAYS AS (
    public.taffarus_norm_text(
      coalesce(title_en, '') || ' ' || coalesce(title_ur, '') || ' ' ||
      coalesce(short_answer_en, '') || ' ' || coalesce(short_answer_ur, '') || ' ' ||
      coalesce(user_questions_text, '') || ' ' || coalesce(verbatim_text, '')
    )
  ) STORED,
  search_tsv tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title_en, '') || ' ' || coalesce(short_answer_en, '')), 'A') ||
    setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(title_ur, '') || ' ' || coalesce(short_answer_ur, '') || ' ' || coalesce(user_questions_text, ''))), 'B') ||
    setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(verbatim_text, ''))), 'C')
  ) STORED
);

CREATE TABLE IF NOT EXISTS public.hadith_books (
  slug text PRIMARY KEY,
  title_en text NOT NULL,
  title_ur text NOT NULL,
  title_ar text NOT NULL,
  compiler_en text NOT NULL,
  compiler_ur text NOT NULL,
  collection_tier integer NOT NULL CHECK (collection_tier IN (1, 2)),
  total_hadiths integer NOT NULL DEFAULT 0,
  cover_accent_color text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  is_published integer NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1))
);

CREATE TABLE IF NOT EXISTS public.hadith_chapters (
  id text PRIMARY KEY,
  book_slug text NOT NULL REFERENCES public.hadith_books(slug) ON DELETE CASCADE,
  chapter_number integer NOT NULL,
  title_en text NOT NULL,
  title_ur text,
  title_ar text,
  hadith_count integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.hadith_topics (
  slug text PRIMARY KEY,
  portion text NOT NULL CHECK (portion IN ('aqeedah_foundations', 'everyday_sunnah')),
  label_en text NOT NULL,
  label_ur text NOT NULL,
  subtitle_en text NOT NULL,
  accent_color text NOT NULL,
  display_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.hadith_entries (
  id text PRIMARY KEY,
  book_slug text NOT NULL REFERENCES public.hadith_books(slug) ON DELETE RESTRICT,
  chapter_id text REFERENCES public.hadith_chapters(id) ON DELETE SET NULL,
  hadith_number text NOT NULL,
  hadith_number_int integer NOT NULL,
  narrator_en text,
  narrator_ur text,
  text_arabic text NOT NULL,
  text_urdu text,
  text_english text,
  classical_grade text CHECK (classical_grade IS NULL OR classical_grade IN ('Sahih', 'Hasan', 'Daif')),
  classical_grader text,
  portion_tag text CHECK (portion_tag IS NULL OR portion_tag IN ('aqeedah_foundations', 'everyday_sunnah')),
  topic_slug text REFERENCES public.hadith_topics(slug) ON DELETE SET NULL,
  is_featured integer NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  user_queries_text text NOT NULL DEFAULT '',
  arabic_sha256 text,
  verification_status text NOT NULL DEFAULT 'draft' CHECK (verification_status IN ('draft', 'verified', 'published')),
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint),
  search_text_norm text GENERATED ALWAYS AS (
    public.taffarus_norm_text(
      coalesce(narrator_en, '') || ' ' || coalesce(narrator_ur, '') || ' ' ||
      coalesce(text_english, '') || ' ' || coalesce(text_urdu, '') || ' ' ||
      coalesce(text_arabic, '') || ' ' || coalesce(user_queries_text, '')
    )
  ) STORED,
  search_tsv tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(narrator_en, '') || ' ' || coalesce(text_english, '')), 'A') ||
    setweight(to_tsvector('arabic', coalesce(text_arabic, '')), 'A') ||
    setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(text_arabic, '') || ' ' || coalesce(text_urdu, '') || ' ' || coalesce(narrator_ur, '') || ' ' || coalesce(user_queries_text, ''))), 'B')
  ) STORED
);

CREATE TABLE IF NOT EXISTS public.hadith_editions (
  edition_id text PRIMARY KEY,
  book_slug text NOT NULL,
  lang text NOT NULL,
  title_native text NOT NULL,
  title_en text NOT NULL,
  translator text NOT NULL,
  publisher text NOT NULL,
  aqeedah_school text NOT NULL,
  r2_pack_key text NOT NULL UNIQUE,
  r2_audit_key text NOT NULL,
  total_records integer NOT NULL DEFAULT 0,
  non_empty_records integer NOT NULL DEFAULT 0,
  audit_pass text NOT NULL CHECK (audit_pass = '2/2'),
  sha256 text NOT NULL,
  verified_at text NOT NULL,
  created_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE TABLE IF NOT EXISTS public.hadith_translations (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  canonical_id text NOT NULL,
  book_slug text NOT NULL,
  hadith_number text NOT NULL,
  edition_id text NOT NULL REFERENCES public.hadith_editions(edition_id) ON DELETE CASCADE,
  lang text NOT NULL,
  chapter_id text,
  chapter_title text,
  narrator text,
  text_display text NOT NULL,
  text_search text NOT NULL,
  sunni_grades_json text NOT NULL DEFAULT '[]',
  edition_local_num text,
  pdf_r2_key text,
  pdf_page_index integer,
  created_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  search_tsv tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(narrator, '') || ' ' || coalesce(chapter_title, '') || ' ' || coalesce(text_search, ''))), 'A') ||
    setweight(to_tsvector('english', CASE WHEN lang = 'en' THEN coalesce(text_search, '') ELSE '' END), 'A') ||
    setweight(to_tsvector('arabic', CASE WHEN lang = 'ar' THEN coalesce(text_display, '') ELSE '' END), 'A')
  ) STORED,
  UNIQUE (canonical_id, edition_id)
);

CREATE TABLE IF NOT EXISTS public.hadith_audit_log (
  audit_id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  edition_id text NOT NULL,
  pass_stage text NOT NULL CHECK (pass_stage IN ('PASS_1_PRE_STAGE', 'PASS_2_PRE_LIVE')),
  status text NOT NULL CHECK (status IN ('PASSED', 'REJECTED')),
  banned_graders_found integer NOT NULL DEFAULT 0,
  banned_graders_wiped integer NOT NULL DEFAULT 0,
  sentinel_check_json text NOT NULL,
  sha256 text NOT NULL,
  notes text,
  audited_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE TABLE IF NOT EXISTS public.names_entries (
  id text PRIMARY KEY,
  gender text NOT NULL CHECK (gender IN ('boy', 'girl')),
  arabic text NOT NULL,
  arabic_norm text NOT NULL,
  urdu text NOT NULL,
  english text NOT NULL,
  phonetic text NOT NULL,
  meaning_en text NOT NULL,
  meaning_ur text NOT NULL,
  first_letter_en text NOT NULL,
  first_letter_ur text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('anbiya', 'righteous_pre_islam', 'ashab', 'awliya', 'general_dictionary')),
  role_tag text NOT NULL DEFAULT 'none' CHECK (role_tag IN ('scholar_muhaddith', 'commander_leader', 'pious_trader', 'none')),
  origin text NOT NULL CHECK (origin IN ('arabic', 'turkish', 'persian_urdu', 'kurdish_central_asian', 'malay_bosnian_other')),
  is_quranic integer NOT NULL DEFAULT 0 CHECK (is_quranic IN (0, 1)),
  quran_reference text,
  historical_note_en text,
  historical_note_ur text,
  darul_ifta_verified integer NOT NULL DEFAULT 0 CHECK (darul_ifta_verified IN (0, 1)),
  citation_label text,
  english_length integer NOT NULL DEFAULT 0,
  order_rank integer NOT NULL DEFAULT 1000,
  created_at text NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  search_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', public.taffarus_norm_text(
      coalesce(english, '') || ' ' || coalesce(urdu, '') || ' ' ||
      coalesce(arabic_norm, '') || ' ' || coalesce(phonetic, '') || ' ' ||
      coalesce(meaning_en, '') || ' ' || coalesce(meaning_ur, '')
    ))
  ) STORED
);

CREATE TABLE IF NOT EXISTS public.quran_surahs_index (
  surah_number integer PRIMARY KEY CHECK (surah_number BETWEEN 1 AND 114),
  slug text UNIQUE NOT NULL,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  name_ur text,
  meaning_en text NOT NULL,
  revelation_place text CHECK (revelation_place IN ('Makkah', 'Madinah')),
  ayah_count integer NOT NULL,
  display_order integer NOT NULL
);

CREATE TABLE IF NOT EXISTS public.quran_ayahs_index (
  id text PRIMARY KEY,
  surah_number integer NOT NULL REFERENCES public.quran_surahs_index(surah_number) ON DELETE CASCADE,
  ayah_number integer NOT NULL,
  juz_number integer,
  sajdah_type text,
  text_uthmani text,
  text_simple_ar text,
  translation_en text,
  translation_ur text,
  translation_en_norm text,
  translation_ur_norm text,
  tafsir_summary_en text,
  topics_json text NOT NULL DEFAULT '[]',
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint),
  search_tsv tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('arabic', coalesce(text_uthmani, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(translation_en, '') || ' ' || coalesce(tafsir_summary_en, '')), 'A') ||
    setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(text_simple_ar, '') || ' ' || coalesce(text_uthmani, '') || ' ' || coalesce(translation_ur, ''))), 'B')
  ) STORED
);

CREATE TABLE IF NOT EXISTS public.hadith_families (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  narrative_title_en text NOT NULL,
  narrative_title_ur text,
  primary_hadith_id text REFERENCES public.hadith_entries(id) ON DELETE SET NULL,
  member_count integer NOT NULL DEFAULT 1,
  classical_grade_summary text,
  topics_json text NOT NULL DEFAULT '[]',
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.hadith_similarity_edges (
  hadith_a_id text NOT NULL REFERENCES public.hadith_entries(id) ON DELETE CASCADE,
  hadith_b_id text NOT NULL REFERENCES public.hadith_entries(id) ON DELETE CASCADE,
  jaccard_score double precision NOT NULL DEFAULT 0,
  similarity_source text NOT NULL DEFAULT 'lexical',
  PRIMARY KEY (hadith_a_id, hadith_b_id)
);

CREATE TABLE IF NOT EXISTS public.entity_citations (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  source_type text NOT NULL CHECK (source_type IN ('ayah', 'hadith_family', 'track', 'media_segment', 'book', 'masail')),
  source_id text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('ayah', 'hadith_family', 'track', 'media_segment', 'book', 'masail')),
  target_id text NOT NULL,
  start_sec integer,
  citation_type text NOT NULL CHECK (citation_type IN ('quotes', 'explains', 'tafsir_link', 'thematic')),
  confidence double precision NOT NULL DEFAULT 1.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
  is_manual_lock integer NOT NULL DEFAULT 0 CHECK (is_manual_lock IN (0, 1)),
  review_status text NOT NULL DEFAULT 'auto' CHECK (review_status IN ('auto', 'reviewed', 'rejected')),
  created_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.media_segments_index (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  track_id text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('bayan', 'naat', 'nasheed', 'clip', 'quran')),
  track_title text NOT NULL,
  speaker_name text,
  start_sec integer NOT NULL DEFAULT 0,
  end_sec integer,
  transcript_text text NOT NULL DEFAULT '',
  language text NOT NULL DEFAULT 'ur',
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.topic_hubs (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  parent_hub_id bigint,
  slug text UNIQUE NOT NULL,
  category_group text NOT NULL,
  title_en text NOT NULL,
  title_ur text,
  summary_en text NOT NULL DEFAULT '',
  summary_ur text,
  is_published integer NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  updated_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.topic_hub_links (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  hub_id bigint NOT NULL REFERENCES public.topic_hubs(id) ON DELETE CASCADE,
  hadith_family_id bigint REFERENCES public.hadith_families(id) ON DELETE CASCADE,
  ayah_key text,
  masail_id text REFERENCES public.masail_entries(id) ON DELETE CASCADE,
  track_id text,
  relevance_score double precision NOT NULL DEFAULT 1.0
);

CREATE TABLE IF NOT EXISTS public.indexnow_queue (
  url text PRIMARY KEY,
  entity_type text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_http integer,
  queued_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint)
);

CREATE TABLE IF NOT EXISTS public.seo_job_runs (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  job_name text NOT NULL,
  model_version text,
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  items_processed integer NOT NULL DEFAULT 0,
  notes text,
  started_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now())::bigint),
  finished_at bigint
);
