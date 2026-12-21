CREATE OR REPLACE FUNCTION taffarus_api._bump_profile_counters(p_profile_id uuid, p_followers_delta bigint DEFAULT 0, p_following_delta bigint DEFAULT 0, p_views_delta bigint DEFAULT 0, p_watch_time_delta bigint DEFAULT 0)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.resolve_track_creator_id(p_track_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.is_creator_owner(p_creator_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_uid UUID := taffarus_api.subject();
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.normalize_islamic_query(p_raw text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT trim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    lower(coalesce(p_raw, '')),
                    '[''`’"''\-_.,!?()\[\]:;/\\|]+', ' ', 'g'
                  ),
                  '\b(surah|surat|sura|al|ar|as|ash|at|az|ad|an|el|sheikh|shaikh|shaykh|qari|maulana|molana|mufti|allama|hazrat|peer|pir|syed|sayyid|hafiz|dr|ustadh|imam|official|hd|full|audio|video|tilawat|recitation|emotional|beautiful|heart\s*touching)\b',
                  ' ', 'g'
                ),
                '\bminshavi\b', 'minshawi', 'g'
              ),
              '\bsudays\b', 'sudais', 'g'
            ),
            '\brehman\b', 'rahman', 'g'
          ),
          '\byaseen\b', 'yasin', 'g'
        ),
        '\b(bayan|bayans|taqreer|waaz|speech|lecture|lectures)\b', 'bayan', 'g'
      ),
      '\s+', ' ', 'g'
    )
  );
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.compute_track_hook_start(p_item_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_best_bucket INTEGER;
BEGIN
  SELECT bucket_5s
  INTO v_best_bucket
  FROM public.track_rewind_heatmaps
  WHERE item_id = p_item_id
  ORDER BY rewind_count DESC, bucket_5s ASC
  LIMIT 1;

  IF v_best_bucket IS NOT NULL THEN
    UPDATE public.item_embeddings
    SET hook_start_sec = GREATEST(0, v_best_bucket * 5),
        updated_at = now()
    WHERE item_id = p_item_id;
    RETURN GREATEST(0, v_best_bucket * 5);
  END IF;

  RETURN 0;
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.acquire_lyrics_lock(p_track_id uuid, p_stale_after_seconds integer DEFAULT 90)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_row public.track_lyrics%ROWTYPE;
  v_now timestamptz := now();
  v_track_title text;
  v_norm_title text;
  v_stale_secs integer := GREATEST(15, COALESCE(p_stale_after_seconds, 90));
BEGIN
  IF p_track_id IS NULL THEN
    RETURN jsonb_build_object('acquired', false, 'error', 'invalid_track_id');
  END IF;

  SELECT COALESCE(NULLIF(trim(t.title), ''), 'Untitled Track')
  INTO v_track_title
  FROM public.tracks t
  WHERE t.id = p_track_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('acquired', false, 'error', 'track_not_found');
  END IF;

  v_norm_title := lower(regexp_replace(v_track_title, '\s+', ' ', 'g'));

  INSERT INTO public.track_lyrics (
    track_id,
    title,
    normalized_title,
    status,
    locked_at,
    schema_version,
    source,
    sync_type,
    updated_at
  )
  VALUES (
    p_track_id,
    v_track_title,
    v_norm_title,
    'processing',
    v_now,
    2,
    'processing',
    'word',
    v_now
  )
  ON CONFLICT (track_id) WHERE track_id IS NOT NULL DO UPDATE
    SET status = 'processing',
        locked_at = v_now,
        error_message = NULL,
        schema_version = 2,
        updated_at = v_now
    WHERE public.track_lyrics.status IN ('pending', 'failed')
       OR (
         public.track_lyrics.status = 'processing'
         AND (
           public.track_lyrics.locked_at IS NULL
           OR public.track_lyrics.locked_at <= v_now - make_interval(secs => v_stale_secs)
         )
       )
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'acquired', true,
      'status', v_row.status,
      'locked_at', v_row.locked_at,
      'r2_original_key', v_row.r2_original_key,
      'source', v_row.source
    );
  END IF;

  SELECT *
  INTO v_row
  FROM public.track_lyrics
  WHERE track_id = p_track_id;

  RETURN jsonb_build_object(
    'acquired', false,
    'status', COALESCE(v_row.status, 'pending'),
    'locked_at', v_row.locked_at,
    'r2_original_key', v_row.r2_original_key,
    'language', v_row.language,
    'script', v_row.script,
    'source', v_row.source,
    'error_message', v_row.error_message
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.release_lyrics_lock(p_track_id uuid, p_status text, p_r2_original_key text DEFAULT NULL::text, p_language text DEFAULT NULL::text, p_script text DEFAULT NULL::text, p_source text DEFAULT NULL::text, p_sync_type text DEFAULT 'word'::text, p_is_rtl boolean DEFAULT NULL::boolean, p_plain_text text DEFAULT NULL::text, p_duration_ms integer DEFAULT NULL::integer, p_line_count integer DEFAULT NULL::integer, p_word_count integer DEFAULT NULL::integer, p_error_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_row public.track_lyrics%ROWTYPE;
BEGIN
  IF p_track_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_track_id');
  END IF;

  IF p_status NOT IN ('ready', 'failed', 'blocked', 'pending') THEN
    RAISE EXCEPTION 'Invalid lyrics release status: %', p_status;
  END IF;

  UPDATE public.track_lyrics
  SET status = p_status,
      locked_at = NULL,
      schema_version = 2,
      r2_original_key = COALESCE(p_r2_original_key, r2_original_key),
      language = COALESCE(NULLIF(p_language, ''), language),
      primary_lang = COALESCE(NULLIF(p_language, ''), primary_lang),
      script = COALESCE(NULLIF(p_script, ''), script),
      source = COALESCE(NULLIF(p_source, ''), source),
      sync_type = CASE
        WHEN p_sync_type IN ('word', 'line', 'static') THEN p_sync_type
        ELSE sync_type
      END,
      is_rtl = COALESCE(p_is_rtl, is_rtl),
      has_timestamps = CASE
        WHEN p_status = 'ready' THEN (COALESCE(p_sync_type, sync_type) <> 'static')
        ELSE has_timestamps
      END,
      plain_text = COALESCE(p_plain_text, plain_text),
      duration_ms = COALESCE(p_duration_ms, duration_ms),
      line_count = COALESCE(p_line_count, line_count),
      word_count = COALESCE(p_word_count, word_count),
      error_message = CASE WHEN p_status = 'ready' THEN NULL ELSE p_error_message END,
      updated_at = now()
  WHERE track_id = p_track_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'row_not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_row.status,
    'r2_original_key', v_row.r2_original_key,
    'language', v_row.language,
    'script', v_row.script
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.get_unembedded_tracks(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, title text, reciter_id uuid, reciter_name text, category_slug text, album_or_collection text, surah_number integer, genre_tags text[], duration_sec integer)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
  SELECT
    pvt.id,
    pvt.title,
    pvt.reciter_id,
    pvt.reciter_name,
    pvt.category_slug,
    pvt.album_or_collection,
    pvt.surah_number,
    pvt.genre_tags,
    pvt.duration_sec
  FROM taffarus_api.public_verified_tracks pvt
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.item_embeddings ie
    WHERE ie.item_id = pvt.id
  )
  ORDER BY
    COALESCE(pvt.is_featured, false) DESC,
    CASE WHEN pvt.category_slug = 'quran' THEN 0 ELSE 1 END ASC,
    pvt.surah_number ASC NULLS LAST,
    pvt.created_at DESC
  LIMIT LEAST(200, GREATEST(1, COALESCE(p_limit, 50)));
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.record_lamhat_clip_metric(p_user_id text, p_track_id uuid, p_event_type text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
BEGIN
  UPDATE public.lamhat_clips
  SET
    impressions_count = impressions_count + 1,
    replay_count = replay_count + CASE WHEN p_event_type = 'clip_replay' THEN 1 ELSE 0 END,
    fast_skip_count = fast_skip_count + CASE WHEN p_event_type = 'clip_skip_fast' THEN 1 ELSE 0 END,
    complete_count = complete_count + CASE WHEN p_event_type = 'clip_complete' THEN 1 ELSE 0 END,
    convert_full_count = convert_full_count + CASE WHEN p_event_type = 'clip_convert_full' THEN 1 ELSE 0 END,
    replay_rate = LEAST(1.0, (replay_count + CASE WHEN p_event_type = 'clip_replay' THEN 1 ELSE 0 END)::REAL / GREATEST(1, impressions_count + 1)),
    fast_skip_rate = LEAST(1.0, (fast_skip_count + CASE WHEN p_event_type = 'clip_skip_fast' THEN 1 ELSE 0 END)::REAL / GREATEST(1, impressions_count + 1)),
    conversion_to_full_rate = LEAST(1.0, (convert_full_count + CASE WHEN p_event_type = 'clip_convert_full' THEN 1 ELSE 0 END)::REAL / GREATEST(1, impressions_count + 1)),
    updated_at = now()
  WHERE track_id = p_track_id;

  IF p_event_type = 'clip_replay' AND p_user_id IS NOT NULL AND length(trim(p_user_id)) >= 4 THEN
    INSERT INTO public.user_taste_profiles (user_id, pinned_quick_pick_ids, updated_at)
    VALUES (p_user_id, ARRAY[p_track_id], now())
    ON CONFLICT (user_id) DO UPDATE SET
      pinned_quick_pick_ids = (
        SELECT ARRAY(
          SELECT DISTINCT x
          FROM unnest(ARRAY[p_track_id] || coalesce(public.user_taste_profiles.pinned_quick_pick_ids, '{}')) AS x
          LIMIT 12
        )
      ),
      updated_at = now();
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.compute_user_recap(p_user_id text, p_period_key text DEFAULT 'monthly'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_since TIMESTAMPTZ := CASE
    WHEN lower(coalesce(p_period_key, 'monthly')) LIKE 'annual%' THEN now() - INTERVAL '365 days'
    WHEN lower(coalesce(p_period_key, 'monthly')) LIKE 'ramadan%' THEN now() - INTERVAL '90 days'
    ELSE now() - INTERVAL '30 days'
  END;
  v_total_min INTEGER := 0;
  v_quran_min INTEGER := 0;
  v_lecture_min INTEGER := 0;
  v_naat_min INTEGER := 0;
  v_book_min INTEGER := 0;
  v_top_qari_id UUID;
  v_top_qari_name TEXT;
  v_top_scholar_id UUID;
  v_top_scholar_name TEXT;
  v_top_surah_id UUID;
  v_top_surah_title TEXT;
  v_rewound_id UUID;
  v_rewound_title TEXT;
  v_rewound_sec INTEGER := 0;
  v_fajr_cnt INTEGER := 0;
  v_night_cnt INTEGER := 0;
  v_friday_cnt INTEGER := 0;
  v_badge TEXT := 'Consistent Heart';
  v_badge_sub TEXT := 'Turning everyday moments into remembrance';
  v_streak_days INTEGER := 1;
  v_disc_id UUID;
  v_disc_title TEXT;
  v_result JSONB;
BEGIN
  -- Total & per-format listening minutes
  SELECT
    coalesce(ROUND(SUM(GREATEST(0, listen_sec)) / 60.0)::INTEGER, 0),
    coalesce(ROUND(SUM(CASE WHEN item_type = 'quran' THEN GREATEST(0, listen_sec) ELSE 0 END) / 60.0)::INTEGER, 0),
    coalesce(ROUND(SUM(CASE WHEN item_type = 'lecture' THEN GREATEST(0, listen_sec) ELSE 0 END) / 60.0)::INTEGER, 0),
    coalesce(ROUND(SUM(CASE WHEN item_type = 'naat' THEN GREATEST(0, listen_sec) ELSE 0 END) / 60.0)::INTEGER, 0),
    coalesce(ROUND(SUM(CASE WHEN item_type = 'book' THEN GREATEST(0, listen_sec) ELSE 0 END) / 60.0)::INTEGER, 0),
    COUNT(*) FILTER (WHERE local_hour BETWEEN 4 AND 6),
    COUNT(*) FILTER (WHERE local_hour >= 22 OR local_hour <= 3),
    COUNT(*) FILTER (WHERE day_of_week = 5)
  INTO
    v_total_min, v_quran_min, v_lecture_min, v_naat_min, v_book_min,
    v_fajr_cnt, v_night_cnt, v_friday_cnt
  FROM public.user_events
  WHERE user_id = p_user_id
    AND created_at >= v_since
    AND event_type IN ('heartbeat_30s', 'complete', 'clip_complete', 'clip_replay', 'background_survival');

  -- Temporal Identity Badge
  IF v_fajr_cnt >= GREATEST(3, v_night_cnt) THEN
    v_badge := 'Fajr Listener';
    v_badge_sub := 'You open your mornings with serene Tilawat & Adhkar';
  ELSIF v_night_cnt >= 3 THEN
    v_badge := 'Late-Night Reflector';
    v_badge_sub := 'Your deepest moments of peace happen in the quiet night';
  ELSIF v_friday_cnt >= 2 THEN
    v_badge := 'Jumu''ah Consistent';
    v_badge_sub := 'Anchored every Friday with Surah Al-Kahf & Durood';
  ELSE
    v_badge := 'Daily Seeker of Light';
    v_badge_sub := 'Weaving Quran and authentic Sunni knowledge into your day';
  END IF;

  -- Active days streak approximation in window
  SELECT GREATEST(1, COUNT(DISTINCT date_trunc('day', created_at)))::INTEGER
  INTO v_streak_days
  FROM public.user_events
  WHERE user_id = p_user_id
    AND created_at >= v_since;

  -- Top Qari
  SELECT t.reciter_id, t.reciter_name
  INTO v_top_qari_id, v_top_qari_name
  FROM public.user_events ue
  JOIN taffarus_api.public_verified_tracks t ON t.id = ue.item_id
  WHERE ue.user_id = p_user_id
    AND ue.created_at >= v_since
    AND t.category_slug = 'quran'
  GROUP BY t.reciter_id, t.reciter_name
  ORDER BY SUM(GREATEST(30, ue.listen_sec)) DESC
  LIMIT 1;

  -- Top Scholar (Non-Quran)
  SELECT t.reciter_id, t.reciter_name
  INTO v_top_scholar_id, v_top_scholar_name
  FROM public.user_events ue
  JOIN taffarus_api.public_verified_tracks t ON t.id = ue.item_id
  WHERE ue.user_id = p_user_id
    AND ue.created_at >= v_since
    AND t.category_slug <> 'quran'
  GROUP BY t.reciter_id, t.reciter_name
  ORDER BY SUM(GREATEST(30, ue.listen_sec)) DESC
  LIMIT 1;

  -- Top Replayed Surah
  SELECT t.id, t.title
  INTO v_top_surah_id, v_top_surah_title
  FROM public.user_events ue
  JOIN taffarus_api.public_verified_tracks t ON t.id = ue.item_id
  WHERE ue.user_id = p_user_id
    AND ue.created_at >= v_since
    AND t.category_slug = 'quran'
  GROUP BY t.id, t.title
  ORDER BY COUNT(*) DESC, SUM(ue.listen_sec) DESC
  LIMIT 1;

  -- Most Rewound Ayah/Quote moment
  SELECT t.id, t.title, coalesce(ue.rewind_timestamp_sec, 0)
  INTO v_rewound_id, v_rewound_title, v_rewound_sec
  FROM public.user_events ue
  JOIN taffarus_api.public_verified_tracks t ON t.id = ue.item_id
  WHERE ue.user_id = p_user_id
    AND ue.created_at >= v_since
    AND ue.event_type IN ('rewind_10s', 'clip_replay')
  ORDER BY ue.created_at DESC
  LIMIT 1;

  -- Top Discovery from Lamhat / Autoplay
  SELECT t.id, t.title
  INTO v_disc_id, v_disc_title
  FROM public.user_events ue
  JOIN taffarus_api.public_verified_tracks t ON t.id = ue.item_id
  WHERE ue.user_id = p_user_id
    AND ue.created_at >= v_since
    AND ue.event_type IN ('clip_convert_full', 'clip_replay', 'save')
  ORDER BY ue.created_at DESC
  LIMIT 1;

  INSERT INTO public.user_recap_snapshots (
    user_id, period_key, total_minutes, format_minutes,
    top_qari_id, top_qari_name, top_scholar_id, top_scholar_name,
    top_surah_track_id, top_surah_title,
    most_rewound_track_id, most_rewound_title, most_rewound_sec,
    temporal_badge, temporal_badge_subtitle, longest_streak_days,
    top_discovery_track_id, top_discovery_title, computed_at
  )
  VALUES (
    p_user_id, p_period_key, v_total_min,
    jsonb_build_object('quran', v_quran_min, 'lecture', v_lecture_min, 'naat', v_naat_min, 'book', v_book_min),
    v_top_qari_id, v_top_qari_name, v_top_scholar_id, v_top_scholar_name,
    v_top_surah_id, v_top_surah_title,
    v_rewound_id, v_rewound_title, v_rewound_sec,
    v_badge, v_badge_sub, v_streak_days,
    v_disc_id, v_disc_title, now()
  )
  ON CONFLICT (user_id, period_key) DO UPDATE SET
    total_minutes = EXCLUDED.total_minutes,
    format_minutes = EXCLUDED.format_minutes,
    top_qari_id = EXCLUDED.top_qari_id,
    top_qari_name = EXCLUDED.top_qari_name,
    top_scholar_id = EXCLUDED.top_scholar_id,
    top_scholar_name = EXCLUDED.top_scholar_name,
    top_surah_track_id = EXCLUDED.top_surah_track_id,
    top_surah_title = EXCLUDED.top_surah_title,
    most_rewound_track_id = EXCLUDED.most_rewound_track_id,
    most_rewound_title = EXCLUDED.most_rewound_title,
    most_rewound_sec = EXCLUDED.most_rewound_sec,
    temporal_badge = EXCLUDED.temporal_badge,
    temporal_badge_subtitle = EXCLUDED.temporal_badge_subtitle,
    longest_streak_days = EXCLUDED.longest_streak_days,
    top_discovery_track_id = EXCLUDED.top_discovery_track_id,
    top_discovery_title = EXCLUDED.top_discovery_title,
    computed_at = now();

  v_result := jsonb_build_object(
    'user_id', p_user_id,
    'period_key', p_period_key,
    'total_minutes', v_total_min,
    'format_minutes', jsonb_build_object('quran', v_quran_min, 'lecture', v_lecture_min, 'naat', v_naat_min, 'book', v_book_min),
    'top_qari_id', v_top_qari_id,
    'top_qari_name', v_top_qari_name,
    'top_scholar_id', v_top_scholar_id,
    'top_scholar_name', v_top_scholar_name,
    'top_surah_track_id', v_top_surah_id,
    'top_surah_title', v_top_surah_title,
    'most_rewound_track_id', v_rewound_id,
    'most_rewound_title', v_rewound_title,
    'most_rewound_sec', v_rewound_sec,
    'temporal_badge', v_badge,
    'temporal_badge_subtitle', v_badge_sub,
    'longest_streak_days', v_streak_days,
    'top_discovery_track_id', v_disc_id,
    'top_discovery_title', v_disc_title,
    'computed_at', now()
  );

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_ingest_telemetry_batch(p_events jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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

    v_creator_id := COALESCE(taffarus_api.resolve_track_creator_id(v_track_id), v_creator_id);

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

      PERFORM pg_advisory_xact_lock(hashtext(v_session_id::text));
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
        coalesce((SELECT min(started_at) FROM public.playback_sessions WHERE session_id=v_session_id),v_now), v_now, v_pos_sec, COALESCE(v_is_returning, false)
      )
      ON CONFLICT (session_id,started_at) DO UPDATE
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

        PERFORM pg_advisory_xact_lock(hashtext(v_session_id::text));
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

        PERFORM taffarus_api._bump_profile_counters(v_creator_id, 0, 0, 0, v_delta_sec);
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

          PERFORM taffarus_api._bump_profile_counters(v_creator_id, 0, 0, 1, 0);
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_creator_audience(p_creator_id uuid, p_range text DEFAULT '28d'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_studio_overview(p_creator_id uuid, p_range text DEFAULT '28d'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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
  IF NOT taffarus_api.is_creator_owner(p_creator_id) THEN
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_get_track_analytics(p_track_id uuid, p_range text DEFAULT '28d'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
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

  v_creator_id := taffarus_api.resolve_track_creator_id(p_track_id);
  IF NOT taffarus_api.is_creator_owner(v_creator_id) THEN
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_toggle_like(p_track_id uuid, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE taffarus_api.subject() END;
  v_creator_id UUID;
  v_liked BOOLEAN := false;
  v_delta INTEGER := 0;
  v_count BIGINT := 0;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_creator_id := taffarus_api.resolve_track_creator_id(p_track_id);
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_toggle_save(p_track_id uuid, p_collection text DEFAULT 'Saved'::text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE taffarus_api.subject() END;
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

  v_creator_id := taffarus_api.resolve_track_creator_id(p_track_id);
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.rpc_toggle_follow(p_creator_id uuid, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_service BOOLEAN := (v_jwt_role = 'service_role' OR current_user = 'service_role');
  v_uid UUID := CASE WHEN v_is_service AND p_user_id IS NOT NULL THEN p_user_id ELSE taffarus_api.subject() END;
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
    PERFORM taffarus_api._bump_profile_counters(p_creator_id, v_delta, 0, 0, 0);
    PERFORM taffarus_api._bump_profile_counters(v_uid, 0, v_delta, 0, 0);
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
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.update_shelf_bandit_reward(p_segment text, p_time_bucket text, p_day_type text, p_device text, p_shelf_id text, p_reward real)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_clamped REAL := LEAST(1.0, GREATEST(0.0, COALESCE(p_reward, 0.0)));
BEGIN
  INSERT INTO public.shelf_bandit_stats (
    user_segment, time_bucket, day_type, device_type, shelf_id,
    alpha, beta, impressions, reward_sum, updated_at
  )
  VALUES (
    COALESCE(p_segment, 'general'),
    COALESCE(p_time_bucket, 'daytime'),
    COALESCE(p_day_type, 'weekday'),
    COALESCE(p_device, 'web'),
    p_shelf_id,
    2.0 + v_clamped,
    2.0 + (1.0 - v_clamped),
    1,
    v_clamped,
    now()
  )
  ON CONFLICT (user_segment, time_bucket, day_type, device_type, shelf_id)
  DO UPDATE SET
    alpha = public.shelf_bandit_stats.alpha + v_clamped,
    beta = public.shelf_bandit_stats.beta + (1.0 - v_clamped),
    impressions = public.shelf_bandit_stats.impressions + 1,
    reward_sum = public.shelf_bandit_stats.reward_sum + v_clamped,
    updated_at = now();
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.hybrid_search_personalized(p_query text, p_query_embedding real[] DEFAULT NULL::real[], p_user_id text DEFAULT NULL::text, p_limit integer DEFAULT 25)
 RETURNS TABLE(item_id uuid, title text, reciter_name text, category_slug text, lexical_score real, semantic_score real, personal_score real, combined_score real)
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
#variable_conflict use_column
DECLARE
  v_user_vec real[];
  v_q TEXT := LOWER(TRIM(COALESCE(p_query, '')));
  v_q_esc TEXT;
  v_word_re TEXT;
BEGIN
  IF p_user_id IS NOT NULL THEN
    SELECT utp.long_term_vector INTO v_user_vec
    FROM public.user_taste_profiles utp
    WHERE utp.user_id = p_user_id;
  END IF;

  v_q_esc := regexp_replace(v_q, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g');
  v_word_re := '\m' || v_q_esc;

  RETURN QUERY
  WITH lexical AS (
    SELECT
      pvt.id AS match_item_id,
      GREATEST(
        CASE WHEN LOWER(COALESCE(pvt.title, '')) = v_q THEN 1.0 ELSE 0.0 END,
        CASE WHEN v_q <> '' AND COALESCE(pvt.title, '') ~* v_word_re THEN 0.94 ELSE 0.0 END,
        CASE WHEN v_q <> '' AND COALESCE(pvt.reciter_name, '') ~* v_word_re THEN 0.88 ELSE 0.0 END,
        CASE WHEN LOWER(COALESCE(pvt.title, '')) LIKE '%' || v_q || '%' THEN 0.65 ELSE 0.0 END,
        CASE WHEN LOWER(COALESCE(pvt.reciter_name, '')) LIKE '%' || v_q || '%' THEN 0.62 ELSE 0.0 END,
        similarity(LOWER(COALESCE(pvt.title, '')), v_q),
        similarity(LOWER(COALESCE(pvt.reciter_name, '')), v_q) * 0.95
      )::REAL AS lex_score
    FROM taffarus_api.public_verified_tracks pvt
    WHERE v_q <> ''
      AND (
        LOWER(COALESCE(pvt.title, '')) % v_q
        OR LOWER(COALESCE(pvt.reciter_name, '')) % v_q
        OR LOWER(COALESCE(pvt.title, '')) LIKE '%' || v_q || '%'
        OR LOWER(COALESCE(pvt.reciter_name, '')) LIKE '%' || v_q || '%'
      )
    ORDER BY lex_score DESC, pvt.is_featured DESC
    LIMIT 60
  ),
  semantic AS (
    SELECT
      emb.item_id AS match_item_id,
      (1.0 - (taffarus_api.cosine_distance(emb.embedding,p_query_embedding)))::REAL AS sem_score
    FROM public.item_embeddings emb
    WHERE p_query_embedding IS NOT NULL
    ORDER BY taffarus_api.cosine_distance(emb.embedding,p_query_embedding)
    LIMIT 60
  ),
  combined_ids AS (
    SELECT l0.match_item_id AS cid FROM lexical l0
    UNION
    SELECT s0.match_item_id AS cid FROM semantic s0
  )
  SELECT
    t.id AS item_id,
    t.title,
    COALESCE(t.reciter_name, '') AS reciter_name,
    COALESCE(t.category_slug, 'lecture') AS category_slug,
    COALESCE(l.lex_score, 0.0)::REAL AS lexical_score,
    COALESCE(s.sem_score, 0.0)::REAL AS semantic_score,
    CASE
      WHEN v_user_vec IS NOT NULL AND ie.embedding IS NOT NULL
      THEN GREATEST(0.0, (1.0 - (taffarus_api.cosine_distance(ie.embedding,v_user_vec))))::REAL
      ELSE 0.0::REAL
    END AS personal_score,
    (
      0.52 * COALESCE(l.lex_score, 0.0) +
      0.35 * COALESCE(s.sem_score, 0.0) +
      0.13 * CASE
        WHEN v_user_vec IS NOT NULL AND ie.embedding IS NOT NULL
        THEN GREATEST(0.0, (1.0 - (taffarus_api.cosine_distance(ie.embedding,v_user_vec))))
        ELSE 0.0
      END
    )::REAL AS combined_score
  FROM combined_ids ci
  JOIN taffarus_api.public_verified_tracks t ON t.id = ci.cid
  LEFT JOIN lexical l ON l.match_item_id = ci.cid
  LEFT JOIN semantic s ON s.match_item_id = ci.cid
  LEFT JOIN public.item_embeddings ie ON ie.item_id = ci.cid
  ORDER BY combined_score DESC, t.is_featured DESC
  LIMIT LEAST(60, GREATEST(5, p_limit));
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.match_imported_items(p_items jsonb)
 RETURNS TABLE(item_idx integer, raw_title text, raw_creator text, matched_track_id uuid, matched_title text, matched_reciter_id uuid, matched_reciter_name text, matched_category_slug text, matched_artwork_url text, matched_audio_url text, matched_duration_sec integer, match_tier text, confidence real, match_label text)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
BEGIN
  RETURN QUERY
  WITH parsed_inputs AS (
    SELECT
      coalesce((elem->>'idx')::INTEGER, row_number() OVER () - 1)::INTEGER AS idx,
      trim(coalesce(elem->>'raw_title', '')) AS raw_title,
      trim(coalesce(elem->>'raw_creator', '')) AS raw_creator,
      NULLIF(lower(trim(coalesce(elem->>'inferred_category', ''))), '') AS inferred_category,
      taffarus_api.normalize_islamic_query(coalesce(elem->>'raw_title', '')) AS norm_title,
      taffarus_api.normalize_islamic_query(coalesce(elem->>'raw_creator', '')) AS norm_creator,
      CASE
        WHEN elem->>'query_embedding' IS NOT NULL AND left(elem->>'query_embedding', 1) = '['
          THEN translate(elem->>'query_embedding','[]','{}')::real[]
        ELSE NULL
      END AS q_vec
    FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) WITH ORDINALITY AS t(elem, ord)
    LIMIT 60
  ),
  trgm_matches AS (
    SELECT
      pi.idx,
      pi.raw_title,
      pi.raw_creator,
      best_t.id AS track_id,
      best_t.title AS track_title,
      best_t.reciter_id,
      best_t.reciter_name,
      best_t.category_slug,
      best_t.artwork_url,
      best_t.audio_url,
      best_t.duration_sec,
      best_t.sim_score
    FROM parsed_inputs pi
    LEFT JOIN LATERAL (
      SELECT
        t.id,
        t.title,
        t.reciter_id,
        coalesce(t.reciter_name, 'Verified Sunni Scholar') AS reciter_name,
        coalesce(t.category_slug, 'quran') AS category_slug,
        coalesce(t.cover_url, t.reciter_avatar_url) AS artwork_url,
        coalesce(t.audio_320k_url, t.audio_64k_url) AS audio_url,
        GREATEST(30, coalesce(NULLIF(t.duration_sec, 0), 180)) AS duration_sec,
        (
          GREATEST(
            similarity(taffarus_api.normalize_islamic_query(t.title), pi.norm_title),
            similarity(lower(t.title), lower(pi.raw_title))
          ) * 0.65
          + CASE
              WHEN length(pi.norm_creator) >= 2 THEN
                GREATEST(
                  similarity(taffarus_api.normalize_islamic_query(coalesce(t.reciter_name, '')), pi.norm_creator),
                  similarity(lower(coalesce(t.reciter_name, '')), lower(pi.raw_creator))
                ) * 0.35
              ELSE 0.20
            END
          + CASE
              WHEN pi.inferred_category IS NOT NULL AND lower(coalesce(t.category_slug, '')) = pi.inferred_category
                THEN 0.08
              ELSE 0.0
            END
        )::REAL AS sim_score
      FROM taffarus_api.public_verified_tracks t
      WHERE coalesce(t.is_live_stream, false) = false
        AND coalesce(t.audio_320k_url, t.audio_64k_url) IS NOT NULL
        AND (
          (length(pi.norm_title) >= 2 AND (
            taffarus_api.normalize_islamic_query(t.title) % pi.norm_title
            OR lower(t.title) % lower(pi.raw_title)
            OR lower(t.title) ILIKE '%' || pi.norm_title || '%'
          ))
          OR (length(pi.norm_creator) >= 3 AND (
            taffarus_api.normalize_islamic_query(coalesce(t.reciter_name, '')) % pi.norm_creator
            OR lower(coalesce(t.reciter_name, '')) ILIKE '%' || pi.norm_creator || '%'
          ))
        )
      ORDER BY sim_score DESC
      LIMIT 1
    ) best_t ON true
  ),
  vec_fallback AS (
    SELECT
      pi.idx,
      best_v.id AS track_id,
      best_v.title AS track_title,
      best_v.reciter_id,
      best_v.reciter_name,
      best_v.category_slug,
      best_v.artwork_url,
      best_v.audio_url,
      best_v.duration_sec,
      best_v.cos_sim
    FROM parsed_inputs pi
    JOIN trgm_matches tm ON tm.idx = pi.idx
    LEFT JOIN LATERAL (
      SELECT
        t.id,
        t.title,
        t.reciter_id,
        coalesce(t.reciter_name, 'Verified Sunni Scholar') AS reciter_name,
        coalesce(t.category_slug, 'quran') AS category_slug,
        coalesce(t.cover_url, t.reciter_avatar_url) AS artwork_url,
        coalesce(t.audio_320k_url, t.audio_64k_url) AS audio_url,
        GREATEST(30, coalesce(NULLIF(t.duration_sec, 0), 180)) AS duration_sec,
        GREATEST(0.0, LEAST(1.0, (1.0 - (taffarus_api.cosine_distance(ie.embedding,pi.q_vec)))))::REAL AS cos_sim
      FROM public.item_embeddings ie
      JOIN taffarus_api.public_verified_tracks t ON t.id = ie.item_id
      WHERE pi.q_vec IS NOT NULL
        AND coalesce(t.is_live_stream, false) = false
        AND coalesce(t.audio_320k_url, t.audio_64k_url) IS NOT NULL
      ORDER BY taffarus_api.cosine_distance(ie.embedding,pi.q_vec) ASC
      LIMIT 1
    ) best_v ON (tm.track_id IS NULL OR coalesce(tm.sim_score, 0) < 0.58)
  )
  SELECT
    tm.idx AS item_idx,
    tm.raw_title,
    tm.raw_creator,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.track_id
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.track_id
      ELSE NULL
    END AS matched_track_id,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.track_title
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.track_title
      ELSE NULL
    END AS matched_title,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.reciter_id
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.reciter_id
      ELSE NULL
    END AS matched_reciter_id,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.reciter_name
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.reciter_name
      ELSE NULL
    END AS matched_reciter_name,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.category_slug
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.category_slug
      ELSE NULL
    END AS matched_category_slug,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.artwork_url
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.artwork_url
      ELSE NULL
    END AS matched_artwork_url,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.audio_url
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.audio_url
      ELSE NULL
    END AS matched_audio_url,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN tm.duration_sec
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.duration_sec
      ELSE NULL
    END AS matched_duration_sec,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.85 THEN 'exact'
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN 'fuzzy'
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN 'semantic'
      ELSE 'unmatched'
    END AS match_tier,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN LEAST(1.0, tm.sim_score)::REAL
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN vf.cos_sim::REAL
      ELSE 0.0::REAL
    END AS confidence,
    CASE
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.85 THEN 'Exact Match'
      WHEN tm.track_id IS NOT NULL AND coalesce(tm.sim_score, 0) >= 0.58 THEN 'Verified Catalog Match'
      WHEN vf.track_id IS NOT NULL AND coalesce(vf.cos_sim, 0) >= 0.72 THEN 'Best Spiritual Match'
      ELSE 'Not Found'
    END AS match_label
  FROM trgm_matches tm
  LEFT JOIN vec_fallback vf ON vf.idx = tm.idx
  ORDER BY tm.idx ASC;
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.generate_blend_playlist(p_user_a text, p_user_b text, p_user_a_name text DEFAULT 'Listener A'::text, p_user_b_name text DEFAULT 'Listener B'::text, p_invite_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_vec_a real[];
  v_vec_b real[];
  v_blend real[];
  v_favs_a UUID[] := '{}';
  v_favs_b UUID[] := '{}';
  v_harmony_pct INTEGER := 78;
  v_shared_reciter_id UUID;
  v_shared_reciter_name TEXT;
  v_entries JSONB := '[]'::jsonb;
  v_playlist_id UUID;
BEGIN
  SELECT coalesce(long_term_vector, session_vector), coalesce(favorite_reciter_ids, '{}')
  INTO v_vec_a, v_favs_a
  FROM public.user_taste_profiles
  WHERE user_id = p_user_a;

  SELECT coalesce(long_term_vector, session_vector), coalesce(favorite_reciter_ids, '{}')
  INTO v_vec_b, v_favs_b
  FROM public.user_taste_profiles
  WHERE user_id = p_user_b;

  -- Compute Spiritual Harmony % from cosine similarity (mapped into a warm 55-99% range when vectors exist)
  IF v_vec_a IS NOT NULL AND v_vec_b IS NOT NULL THEN
    v_harmony_pct := GREATEST(52, LEAST(99, ROUND(((1.0 - (taffarus_api.cosine_distance(v_vec_a,v_vec_b))) * 0.65 + 0.35) * 100)::INTEGER));
    -- Average the two unit vectors; cosine distance on pgvector is scale-invariant
    SELECT avg(v) INTO v_blend
    FROM (VALUES (v_vec_a), (v_vec_b)) AS t(v);
  ELSE
    v_blend := coalesce(v_vec_a, v_vec_b);
    v_harmony_pct := 81;
  END IF;

  -- Find shared top reciter/scholar if any overlap exists
  SELECT r.id, r.name
  INTO v_shared_reciter_id, v_shared_reciter_name
  FROM public.reciters r
  WHERE r.id = ANY(v_favs_a)
    AND r.id = ANY(v_favs_b)
  LIMIT 1;

  IF v_shared_reciter_id IS NULL THEN
    SELECT r.id, r.name
    INTO v_shared_reciter_id, v_shared_reciter_name
    FROM public.reciters r
    WHERE r.id = ANY(v_favs_a || v_favs_b)
    LIMIT 1;
  END IF;

  -- 50/50 fair contribution: 15 tracks anchored to A, 15 anchored to B, interleaved A/B
  WITH pool_a AS (
    SELECT
      t.id AS track_id,
      t.title,
      t.reciter_id,
      coalesce(t.reciter_name, 'Verified Sunni Scholar') AS reciter_name,
      coalesce(t.category_slug, 'quran') AS category_slug,
      coalesce(t.cover_url, t.reciter_avatar_url) AS artwork_url,
      coalesce(t.audio_320k_url, t.audio_64k_url) AS audio_url,
      GREATEST(30, coalesce(NULLIF(t.duration_sec, 0), 180)) AS duration_sec,
      'A'::TEXT AS contributor,
      row_number() OVER (
        ORDER BY
          CASE WHEN v_vec_a IS NOT NULL AND ie.embedding IS NOT NULL THEN (taffarus_api.cosine_distance(ie.embedding,v_vec_a)) ELSE 0.5 END ASC,
          CASE WHEN t.reciter_id = ANY(v_favs_a) THEN 0 ELSE 1 END ASC,
          t.created_at DESC NULLS LAST
      ) AS rn
    FROM taffarus_api.public_verified_tracks t
    LEFT JOIN public.item_embeddings ie ON ie.item_id = t.id
    WHERE coalesce(t.is_live_stream, false) = false
      AND coalesce(t.audio_320k_url, t.audio_64k_url) IS NOT NULL
    LIMIT 25
  ),
  top_a AS (
    SELECT * FROM pool_a WHERE rn <= 15
  ),
  pool_b AS (
    SELECT
      t.id AS track_id,
      t.title,
      t.reciter_id,
      coalesce(t.reciter_name, 'Verified Sunni Scholar') AS reciter_name,
      coalesce(t.category_slug, 'quran') AS category_slug,
      coalesce(t.cover_url, t.reciter_avatar_url) AS artwork_url,
      coalesce(t.audio_320k_url, t.audio_64k_url) AS audio_url,
      GREATEST(30, coalesce(NULLIF(t.duration_sec, 0), 180)) AS duration_sec,
      'B'::TEXT AS contributor,
      row_number() OVER (
        ORDER BY
          CASE WHEN v_vec_b IS NOT NULL AND ie.embedding IS NOT NULL THEN (taffarus_api.cosine_distance(ie.embedding,v_vec_b)) ELSE 0.5 END ASC,
          CASE WHEN t.reciter_id = ANY(v_favs_b) THEN 0 ELSE 1 END ASC,
          t.created_at DESC NULLS LAST
      ) AS rn
    FROM taffarus_api.public_verified_tracks t
    LEFT JOIN public.item_embeddings ie ON ie.item_id = t.id
    WHERE coalesce(t.is_live_stream, false) = false
      AND coalesce(t.audio_320k_url, t.audio_64k_url) IS NOT NULL
      AND t.id NOT IN (SELECT track_id FROM top_a)
    LIMIT 25
  ),
  top_b AS (
    SELECT * FROM pool_b WHERE rn <= 15
  ),
  interleaved AS (
    SELECT *, (rn * 2 - 1) AS sort_pos FROM top_a
    UNION ALL
    SELECT *, (rn * 2) AS sort_pos FROM top_b
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'track_id', i.track_id,
        'title', i.title,
        'reciter_id', i.reciter_id,
        'reciter_name', i.reciter_name,
        'category_slug', i.category_slug,
        'artwork_url', i.artwork_url,
        'audio_url', i.audio_url,
        'duration_sec', i.duration_sec,
        'contributor', i.contributor,
        'contributor_label', CASE WHEN i.contributor = 'A' THEN p_user_a_name ELSE p_user_b_name END
      ) ORDER BY i.sort_pos ASC
    ),
    '[]'::jsonb
  )
  INTO v_entries
  FROM interleaved i;

  IF p_invite_token IS NOT NULL AND length(trim(p_invite_token)) >= 4 THEN
    INSERT INTO public.blend_playlists (
      invite_token, user_a, user_b, user_a_name, user_b_name,
      blended_vector, harmony_pct, shared_top_reciter_id, shared_top_reciter_name,
      track_entries, refreshed_at
    )
    VALUES (
      p_invite_token, p_user_a, p_user_b, p_user_a_name, p_user_b_name,
      v_blend, v_harmony_pct, v_shared_reciter_id, v_shared_reciter_name,
      v_entries, now()
    )
    ON CONFLICT (invite_token) DO UPDATE SET
      user_b = EXCLUDED.user_b,
      user_b_name = EXCLUDED.user_b_name,
      blended_vector = EXCLUDED.blended_vector,
      harmony_pct = EXCLUDED.harmony_pct,
      shared_top_reciter_id = EXCLUDED.shared_top_reciter_id,
      shared_top_reciter_name = EXCLUDED.shared_top_reciter_name,
      track_entries = EXCLUDED.track_entries,
      refreshed_at = now()
    RETURNING id INTO v_playlist_id;
  ELSE
    INSERT INTO public.blend_playlists (
      user_a, user_b, user_a_name, user_b_name,
      blended_vector, harmony_pct, shared_top_reciter_id, shared_top_reciter_name,
      track_entries, refreshed_at
    )
    VALUES (
      p_user_a, p_user_b, p_user_a_name, p_user_b_name,
      v_blend, v_harmony_pct, v_shared_reciter_id, v_shared_reciter_name,
      v_entries, now()
    )
    RETURNING id INTO v_playlist_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_playlist_id,
    'invite_token', p_invite_token,
    'user_a', p_user_a,
    'user_b', p_user_b,
    'user_a_name', p_user_a_name,
    'user_b_name', p_user_b_name,
    'harmony_pct', v_harmony_pct,
    'shared_top_reciter_id', v_shared_reciter_id,
    'shared_top_reciter_name', coalesce(v_shared_reciter_name, 'Verified Sunni Voices'),
    'track_count', jsonb_array_length(v_entries),
    'tracks', v_entries
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.accept_blend_invite(p_invite_token text, p_user_b text, p_user_b_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  invitation public.blend_invites%ROWTYPE;
  playlist jsonb;
BEGIN
  SELECT * INTO invitation FROM public.blend_invites
    WHERE invite_token = p_invite_token FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'missing');
  ELSIF invitation.status <> 'pending' THEN
    RETURN jsonb_build_object('status', invitation.status);
  END IF;

  playlist := taffarus_api.generate_blend_playlist(
    invitation.creator_user_id, p_user_b, invitation.creator_name, p_user_b_name, p_invite_token
  );
  IF playlist->>'id' IS NULL THEN
    RAISE EXCEPTION 'Blend generation returned no playlist';
  END IF;

  UPDATE public.blend_invites SET
    accepted_by_user_id = p_user_b, accepted_by_name = p_user_b_name,
    blend_playlist_id = (playlist->>'id')::uuid,
    status = 'accepted', accepted_at = now()
  WHERE id = invitation.id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Blend invitation update failed';
  END IF;
  RETURN jsonb_build_object('status', 'created', 'blend', playlist);
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.seed_user_taste_from_onboarding(p_user_id text, p_scholar_ids uuid[] DEFAULT '{}'::uuid[], p_languages text[] DEFAULT '{}'::text[], p_intents text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_seed_vec real[];
BEGIN
  IF p_user_id IS NULL OR length(btrim(p_user_id)) < 3 THEN
    RETURN false;
  END IF;

  WITH matched_items AS (
    SELECT ie.embedding
    FROM public.item_embeddings ie
    WHERE
      (cardinality(p_scholar_ids) > 0 AND ie.reciter_id = ANY(p_scholar_ids))
      OR (cardinality(p_languages) > 0 AND lower(COALESCE(ie.language, '')) = ANY(
        SELECT lower(x) FROM unnest(p_languages) x
      ))
      OR (cardinality(p_intents) > 0 AND ie.mood_tags && (
        SELECT array_agg(lower(x)) FROM unnest(p_intents) x
      ))
    ORDER BY ie.cold_start_stage DESC, ie.embedded_at DESC
    LIMIT 60
  ),
  expanded AS (
    SELECT idx, AVG(val) AS avg_val
    FROM matched_items,
      LATERAL unnest(embedding::real[]) WITH ORDINALITY AS u(val, idx)
    GROUP BY idx
  )
  SELECT array_agg(avg_val ORDER BY idx)::real[]
  INTO v_seed_vec
  FROM expanded;

  INSERT INTO public.user_taste_profiles (
    user_id,
    long_term_vector,
    session_vector,
    favorite_reciter_ids,
    preferred_languages,
    preferred_intents,
    updated_at
  )
  VALUES (
    p_user_id,
    v_seed_vec,
    v_seed_vec,
    COALESCE(p_scholar_ids, '{}'),
    COALESCE(p_languages, '{}'),
    COALESCE(p_intents, '{}'),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    long_term_vector = COALESCE(EXCLUDED.long_term_vector, public.user_taste_profiles.long_term_vector),
    session_vector = COALESCE(EXCLUDED.session_vector, public.user_taste_profiles.session_vector),
    favorite_reciter_ids = EXCLUDED.favorite_reciter_ids,
    preferred_languages = EXCLUDED.preferred_languages,
    preferred_intents = EXCLUDED.preferred_intents,
    updated_at = now();

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.synthesize_imported_taste_vector(p_user_id text, p_track_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_centroid real[];
  v_ratios JSONB;
  v_reciters UUID[];
  v_langs TEXT[];
  v_matched_emb_count INTEGER := 0;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) < 4 OR coalesce(array_length(p_track_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'empty_input');
  END IF;

  SELECT taffarus_api.mean_vec(ie.embedding), count(*)
  INTO v_centroid, v_matched_emb_count
  FROM public.item_embeddings ie
  WHERE ie.item_id = ANY(p_track_ids);

  WITH matched_meta AS (
    SELECT
      t.reciter_id,
      coalesce(ie.language, 'Arabic') AS lang,
      CASE
        WHEN t.category_slug = 'quran' THEN 'quran'
        WHEN t.category_slug IN ('naats', 'nasheeds') THEN 'naat'
        WHEN t.category_slug = 'books' THEN 'book'
        ELSE 'lecture'
      END AS fmt
    FROM taffarus_api.public_verified_tracks t
    LEFT JOIN public.item_embeddings ie ON ie.item_id = t.id
    WHERE t.id = ANY(p_track_ids)
  ),
  fmt_counts AS (
    SELECT fmt, count(*)::REAL AS cnt
    FROM matched_meta
    GROUP BY fmt
  ),
  total_cnt AS (
    SELECT GREATEST(1.0, sum(cnt)) AS tot FROM fmt_counts
  )
  SELECT
    jsonb_build_object(
      'quran', ROUND((coalesce((SELECT cnt FROM fmt_counts WHERE fmt = 'quran'), 0) / (SELECT tot FROM total_cnt))::numeric, 3),
      'lecture', ROUND((coalesce((SELECT cnt FROM fmt_counts WHERE fmt = 'lecture'), 0) / (SELECT tot FROM total_cnt))::numeric, 3),
      'naat', ROUND((coalesce((SELECT cnt FROM fmt_counts WHERE fmt = 'naat'), 0) / (SELECT tot FROM total_cnt))::numeric, 3),
      'book', ROUND((coalesce((SELECT cnt FROM fmt_counts WHERE fmt = 'book'), 0) / (SELECT tot FROM total_cnt))::numeric, 3)
    ),
    ARRAY(SELECT DISTINCT reciter_id FROM matched_meta WHERE reciter_id IS NOT NULL LIMIT 24),
    ARRAY(SELECT DISTINCT lang FROM matched_meta WHERE lang IS NOT NULL LIMIT 6)
  INTO v_ratios, v_reciters, v_langs;

  INSERT INTO public.user_taste_profiles (
    user_id,
    long_term_vector,
    session_vector,
    format_calibration_ratios,
    favorite_reciter_ids,
    preferred_languages,
    updated_at
  )
  VALUES (
    p_user_id,
    v_centroid,
    v_centroid,
    coalesce(v_ratios, '{"quran":0.45,"lecture":0.30,"naat":0.20,"book":0.05}'::jsonb),
    coalesce(v_reciters, '{}'),
    coalesce(v_langs, '{}'),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    long_term_vector = coalesce(EXCLUDED.long_term_vector, public.user_taste_profiles.long_term_vector),
    session_vector = coalesce(EXCLUDED.session_vector, public.user_taste_profiles.session_vector),
    format_calibration_ratios = coalesce(EXCLUDED.format_calibration_ratios, public.user_taste_profiles.format_calibration_ratios),
    favorite_reciter_ids = (
      SELECT ARRAY(
        SELECT DISTINCT x
        FROM unnest(coalesce(EXCLUDED.favorite_reciter_ids, '{}') || coalesce(public.user_taste_profiles.favorite_reciter_ids, '{}')) AS x
        LIMIT 30
      )
    ),
    preferred_languages = CASE
      WHEN coalesce(array_length(EXCLUDED.preferred_languages, 1), 0) > 0 THEN EXCLUDED.preferred_languages
      ELSE public.user_taste_profiles.preferred_languages
    END,
    updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'embedded_items_used', v_matched_emb_count,
    'format_calibration_ratios', v_ratios,
    'favorite_reciters_seeded', coalesce(array_length(v_reciters, 1), 0)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.update_user_vectors_v2(p_user_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO pg_catalog, taffarus_api, public, pg_temp
AS $function$
DECLARE
  v_long_vec real[];
  v_sess_vec real[];
  v_neg_vec real[];
  v_skip_streak INTEGER := 0;
  v_skip_guard INTEGER := 0;
  v_cal_ratios JSONB;
  v_fav_reciters UUID[];
BEGIN
  -- 1. Long-term real[]: ONLY non-isolated, non-ambient organic positive interactions
  SELECT taffarus_api.mean_vec(ie.embedding)::real[]
  INTO v_long_vec
  FROM (
    SELECT e.item_id, e.item_type
    FROM public.user_events e
    WHERE e.user_id = p_user_id
      AND e.is_taste_isolated = false
      AND e.is_ambient = false
      AND e.entropy_weight >= 0.3
      AND e.event_type IN ('complete', 'save', 'playlist_add', 'share', 'rewind_10s', 'clip_replay', 'mushaf_dwell', 'search_click')
    ORDER BY e.created_at DESC
    LIMIT 120
  ) pos
  JOIN public.item_embeddings ie
    ON ie.item_id = pos.item_id AND ie.item_type = pos.item_type;

  -- 2. Session real[]: real-time last 15 positive session actions (includes sleep/mood pivots!)
  SELECT taffarus_api.mean_vec(ie.embedding)::real[]
  INTO v_sess_vec
  FROM (
    SELECT e.item_id, e.item_type
    FROM public.user_events e
    WHERE e.user_id = p_user_id
      AND e.created_at >= now() - INTERVAL '4 hours'
      AND e.event_type IN ('play_start', 'heartbeat_30s', 'complete', 'save', 'rewind_10s', 'clip_replay', 'volume_up', 'mushaf_dwell')
    ORDER BY e.created_at DESC
    LIMIT 15
  ) sess
  JOIN public.item_embeddings ie
    ON ie.item_id = sess.item_id AND ie.item_type = sess.item_type;

  -- 3. Rocchio Negative Repulsion real[]: not_interested or rapid early skips (< 30s) in current session
  SELECT taffarus_api.mean_vec(ie.embedding)::real[]
  INTO v_neg_vec
  FROM (
    SELECT e.item_id, e.item_type
    FROM public.user_events e
    WHERE e.user_id = p_user_id
      AND e.created_at >= now() - INTERVAL '2 hours'
      AND (e.event_type = 'not_interested' OR (e.event_type = 'skip_early' AND e.listen_sec < 30))
    ORDER BY e.created_at DESC
    LIMIT 8
  ) neg
  JOIN public.item_embeddings ie
    ON ie.item_id = neg.item_id AND ie.item_type = neg.item_type;

  -- 4. Compute rapid skip streak in last 5 minutes for Dynamic Skip Guard & Exit-Rescue
  SELECT COUNT(*)
  INTO v_skip_streak
  FROM (
    SELECT event_type, listen_sec
    FROM public.user_events
    WHERE user_id = p_user_id
      AND created_at >= now() - INTERVAL '5 minutes'
    ORDER BY created_at DESC
    LIMIT 4
  ) recent
  WHERE recent.event_type IN ('skip_early', 'not_interested') AND recent.listen_sec < 30;

  IF v_skip_streak >= 1 THEN
    v_skip_guard := 3;
  END IF;

  -- 5. Steck Format Calibration Ratios (user's natural Quran/Lecture/Naat/Book mix)
  WITH fmt AS (
    SELECT item_type, COUNT(*)::REAL AS cnt
    FROM public.user_events
    WHERE user_id = p_user_id
      AND is_taste_isolated = false
      AND event_type IN ('heartbeat_30s', 'complete', 'save')
      AND created_at >= now() - INTERVAL '60 days'
    GROUP BY item_type
  ),
  tot AS (
    SELECT GREATEST(1.0, COALESCE(SUM(cnt), 0)) AS total_cnt FROM fmt
  )
  SELECT COALESCE(
    jsonb_object_agg(f.item_type, ROUND((f.cnt / t.total_cnt)::numeric, 3)),
    '{"quran":0.45,"lecture":0.30,"naat":0.20,"book":0.05}'::jsonb
  )
  INTO v_cal_ratios
  FROM fmt f CROSS JOIN tot t;

  -- 6. Top Favorite Reciters
  SELECT COALESCE(ARRAY_AGG(reciter_id), '{}')
  INTO v_fav_reciters
  FROM (
    SELECT ie.reciter_id
    FROM public.user_events e
    JOIN public.item_embeddings ie ON ie.item_id = e.item_id
    WHERE e.user_id = p_user_id
      AND ie.reciter_id IS NOT NULL
      AND e.is_taste_isolated = false
      AND e.event_type IN ('complete', 'save', 'rewind_10s', 'heartbeat_30s')
    GROUP BY ie.reciter_id
    ORDER BY SUM(e.entropy_weight) DESC
    LIMIT 12
  ) favs;

  INSERT INTO public.user_taste_profiles (
    user_id,
    long_term_vector,
    session_vector,
    session_neg_vector,
    format_calibration_ratios,
    favorite_reciter_ids,
    skip_guard_remaining,
    rapid_skip_streak,
    last_skip_at,
    updated_at
  )
  VALUES (
    p_user_id,
    v_long_vec,
    v_sess_vec,
    v_neg_vec,
    v_cal_ratios,
    v_fav_reciters,
    v_skip_guard,
    v_skip_streak,
    CASE WHEN v_skip_streak > 0 THEN now() ELSE NULL END,
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    long_term_vector = COALESCE(EXCLUDED.long_term_vector, public.user_taste_profiles.long_term_vector),
    session_vector = COALESCE(EXCLUDED.session_vector, public.user_taste_profiles.session_vector),
    session_neg_vector = EXCLUDED.session_neg_vector,
    format_calibration_ratios = EXCLUDED.format_calibration_ratios,
    favorite_reciter_ids = CASE
      WHEN array_length(EXCLUDED.favorite_reciter_ids, 1) > 0 THEN EXCLUDED.favorite_reciter_ids
      ELSE public.user_taste_profiles.favorite_reciter_ids
    END,
    skip_guard_remaining = GREATEST(EXCLUDED.skip_guard_remaining, GREATEST(0, public.user_taste_profiles.skip_guard_remaining - CASE WHEN v_skip_streak = 0 THEN 1 ELSE 0 END)),
    rapid_skip_streak = EXCLUDED.rapid_skip_streak,
    last_skip_at = COALESCE(EXCLUDED.last_skip_at, public.user_taste_profiles.last_skip_at),
    updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'has_long_term', (v_long_vec IS NOT NULL),
    'has_session', (v_sess_vec IS NOT NULL),
    'has_neg_repulsion', (v_neg_vec IS NOT NULL),
    'skip_guard_remaining', v_skip_guard,
    'rapid_skip_streak', v_skip_streak
  );
END;
$function$
;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA taffarus_api FROM PUBLIC;
GRANT EXECUTE ON FUNCTION taffarus_api.subject() TO taffarus_member;
