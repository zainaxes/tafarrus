SET LOCAL search_path=public,pg_catalog;
CREATE SCHEMA IF NOT EXISTS taffarus_api;
REVOKE ALL ON SCHEMA taffarus_api FROM PUBLIC;
CREATE SCHEMA IF NOT EXISTS taffarus_bibliography;
REVOKE ALL ON SCHEMA taffarus_bibliography FROM PUBLIC;
CREATE TABLE IF NOT EXISTS taffarus_bibliography.waqfeya_20261218 (
  id uuid PRIMARY KEY, credit text, fingerprint text, source text, index_sha256 text
);
CREATE OR REPLACE VIEW taffarus_api.public_verified_authors WITH (security_barrier=true) AS
 SELECT id,
    name,
    slug,
    era,
    bio,
    avatar_url,
    is_verified_sunni,
    created_at
   FROM authors a
  WHERE ((is_verified_sunni = true) AND (NOT (EXISTS ( SELECT 1
           FROM moderation_rules mr
          WHERE ((mr.is_active = true) AND (mr.rule_type = ANY (ARRAY['BLOCK_SPEAKER'::text, 'BLOCK_KEYWORD'::text])) AND (lower(a.name) ~~ (('%'::text || mr.pattern) || '%'::text)))))));

CREATE OR REPLACE VIEW taffarus_api.public_verified_books WITH (security_barrier=true) AS
 SELECT b.id,
    b.external_id,
    b.title,
    b.author_id,
    b.language,
    b.category,
    b.cover_url,
    b.pdf_url,
    b.epub_or_text_url,
    b.page_count,
    b.file_size_mb,
    b.description,
    b.is_featured,
    b.is_verified_sunni,
    b.is_quarantined,
    b.created_at,
    b.related_track_id,
    b.is_verified_partner,
    b.status,
    b.http_status,
    b.last_checked_at,
    b.needs_scholarly_review,
    b.scholarly_review_note,
    b.uploaded_by,
    b.ia_identifier,
    b.ia_filename,
    b.native_title,
    b.publisher,
    COALESCE(w.credit, a.name) AS author_name,
        CASE
            WHEN (w.id IS NULL) THEN a.slug
            ELSE NULL::text
        END AS author_slug,
        CASE
            WHEN (w.id IS NULL) THEN a.era
            ELSE NULL::text
        END AS author_era,
        CASE
            WHEN (w.id IS NULL) THEN a.avatar_url
            ELSE NULL::text
        END AS author_avatar_url
   FROM (((books b
     JOIN authors a ON ((a.id = b.author_id)))
     LEFT JOIN creator_profiles cp ON ((cp.id = b.uploaded_by)))
     LEFT JOIN taffarus_bibliography.waqfeya_20261218 w ON (((w.id = b.id) AND (b.author_id = '7eb7b51e-0aee-4e95-8ea5-99f053808356'::uuid) AND (w.fingerprint = md5(((b.title || '|'::text) || b.pdf_url))))))
  WHERE ((COALESCE(b.is_quarantined, false) = false) AND (b.is_verified_sunni = true) AND (b.status = ANY (ARRAY['live'::text, 'active'::text])) AND (a.is_verified_sunni = true) AND (COALESCE(cp.is_banned, false) = false));

CREATE OR REPLACE VIEW taffarus_api.public_verified_live_streams WITH (security_barrier=true) AS
 SELECT id,
    slug,
    title,
    subtitle,
    stream_url,
    cover_url,
    category,
    is_verified_sunni,
    is_active,
    sort_order,
    created_at
   FROM live_streams
  WHERE ((is_active = true) AND (is_verified_sunni = true))
  ORDER BY sort_order;

CREATE OR REPLACE VIEW taffarus_api.public_verified_reciters WITH (security_barrier=true) AS
 SELECT r.id,
    r.name,
    r.slug,
    r.bio,
    r.avatar_url,
    r.banner_url,
    r.verified_badge,
    r.monthly_listeners_display,
    r.created_at,
    r.is_verified_sunni,
    r.is_creator,
    r.badge_tier_id,
    r.is_official,
    bt.slug AS badge_tier_slug,
    bt.name AS badge_tier_name,
    bt.color_hex AS badge_tier_color_hex,
    bt.label_text AS badge_tier_label_text,
    bt.tooltip_text AS badge_tier_tooltip_text,
    r.role,
    r.creator_role,
    r.country_code,
    r.monthly_listeners
   FROM (reciters r
     LEFT JOIN badge_tiers bt ON (((bt.id = r.badge_tier_id) AND (bt.is_active = true))))
  WHERE ((r.is_verified_sunni = true) AND (NOT (EXISTS ( SELECT 1
           FROM creator_profiles cp
          WHERE ((cp.linked_reciter_id = r.id) AND (cp.is_banned = true))))) AND (NOT (EXISTS ( SELECT 1
           FROM moderation_rules mr
          WHERE ((mr.is_active = true) AND (mr.rule_type = ANY (ARRAY['BLOCK_SPEAKER'::text, 'BLOCK_KEYWORD'::text])) AND (lower(r.name) ~~ (('%'::text || mr.pattern) || '%'::text)))))));

CREATE OR REPLACE VIEW taffarus_api.public_verified_tracks WITH (security_barrier=true) AS
 SELECT t.id,
    t.title,
    t.reciter_id,
    t.category_id,
    t.category_slug,
    t.surah_number,
    t.quran_com_reciter_id,
    t.ayah_timestamps,
    t.is_live_stream,
    t.status,
    t.genre_tags,
    t.album_or_collection,
    t.cover_url,
    t.audio_64k_url,
    t.audio_320k_url,
    t.video_480p_url,
    t.video_720p_url,
    t.duration_sec,
    t.lyrics_or_translation,
    t.is_featured,
    t.is_verified_sunni,
    t.is_verified_partner,
    t.related_book_id,
    t.created_at,
    r.name AS reciter_name,
    r.slug AS reciter_slug,
    r.avatar_url AS reciter_avatar_url,
    r.verified_badge AS reciter_verified,
    r.monthly_listeners_display AS reciter_listeners,
    c.name AS category_name,
    r.role AS reciter_role,
    r.creator_role AS reciter_creator_role,
    t.release_id,
    t.track_number,
    t.mood_tags,
    t.published_at,
    t.media_type,
    t.clip_source,
    t.source_track_id,
    t.video_url,
    t.video_poster_url
   FROM (((tracks t
     JOIN reciters r ON ((r.id = t.reciter_id)))
     JOIN categories c ON ((c.id = t.category_id)))
     LEFT JOIN creator_profiles cp ON ((cp.id = t.uploaded_by)))
  WHERE ((t.is_quarantined = false) AND (t.is_verified_sunni = true) AND (t.status = 'live'::text) AND (t.moderation_status = 'published'::text) AND (r.is_verified_sunni = true) AND (c.is_active = true) AND (COALESCE(cp.is_banned, false) = false) AND (NOT (EXISTS ( SELECT 1
           FROM moderation_rules mr
          WHERE ((mr.is_active = true) AND (((mr.rule_type = 'BLOCK_SPEAKER'::text) AND (lower(r.name) ~~ (('%'::text || mr.pattern) || '%'::text))) OR ((t.category_slug <> 'quran'::text) AND (mr.rule_type = ANY (ARRAY['BLOCK_SPEAKER'::text, 'BLOCK_KEYWORD'::text, 'BLOCK_SOURCE_TAG'::text])) AND ((lower(t.title) ~~ (('%'::text || mr.pattern) || '%'::text)) OR (lower(r.name) ~~ (('%'::text || mr.pattern) || '%'::text)) OR (lower(t.album_or_collection) ~~ (('%'::text || mr.pattern) || '%'::text))))))))));

CREATE OR REPLACE FUNCTION taffarus_api.islamic_query_alias(norm_q text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN norm_q ~ '(فاتحه|fatiha|fateha|fatihah)' THEN 'fatiha'
    WHEN norm_q ~ '(قران|quran|qoran|kuran|koran)' THEN 'quran'
    WHEN norm_q ~ '(^|\s)(يس|ياسين|yasin|yaseen)(\s|$)' THEN 'yasin'
    WHEN norm_q ~ '(كهف|kahf|kahaf)' THEN 'kahf'
    WHEN norm_q ~ '(رحمن|rahman|rehman)' THEN 'rahman'
    WHEN norm_q ~ '(ملك|mulk)' THEN 'mulk'
    WHEN norm_q ~ '(بقره|baqara|baqarah)' THEN 'baqarah'
    WHEN norm_q ~ '(اخلاص|ikhlas)' THEN 'ikhlas'
    WHEN norm_q ~ '(نعت|naat|nat)' THEN 'naat'
    WHEN norm_q ~ '(بيان|bayan|byan)' THEN 'bayan'
    WHEN norm_q ~ '(تفسير|tafsir|tafseer)' THEN 'tafsir'
    WHEN norm_q ~ '(حديث|hadith|hadis|hadees)' THEN 'hadith'
    ELSE ''
  END;
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.normalize_islamic_text(input_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
  SELECT trim(
    regexp_replace(
      regexp_replace(
        replace(
          replace(
            replace(
              replace(
                regexp_replace(
                  translate(
                    regexp_replace(
                      lower(input_text),
                      '[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]',
                      '',
                      'g'
                    ),
                    'أإآٱةہھۀییىئک',
                    'ااااههههييييك'
                  ),
                  '(^|\s)ال(?=[\u0600-\u06FF]{2,})',
                  '\1',
                  'g'
                ),
                'aa', 'a'
              ),
              'ee', 'i'
            ),
            'oo', 'u'
          ),
          'uu', 'u'
        ),
        '[^a-z0-9\u0600-\u06FF]+',
        ' ',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.search_books_paginated(p_query text DEFAULT ''::text, p_subject text DEFAULT NULL::text, p_language text DEFAULT NULL::text, p_cursor_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, external_id text, title text, author_id uuid, language text, category text, cover_url text, pdf_url text, epub_or_text_url text, page_count integer, file_size_mb numeric, description text, is_featured boolean, is_verified_sunni boolean, is_quarantined boolean, created_at timestamp with time zone, related_track_id uuid, is_verified_partner boolean, status text, http_status integer, last_checked_at timestamp with time zone, needs_scholarly_review boolean, scholarly_review_note text, uploaded_by uuid, ia_identifier text, ia_filename text, native_title text, publisher text, author_name text, author_slug text, author_era text, author_avatar_url text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH params AS (
    SELECT
      trim(COALESCE(p_query, '')) AS raw_q,
      taffarus_api.normalize_islamic_text(trim(COALESCE(p_query, ''))) AS norm_q,
      taffarus_api.islamic_query_alias(taffarus_api.normalize_islamic_text(trim(COALESCE(p_query, '')))) AS alias_q,
      NULLIF(taffarus_api.normalize_islamic_text(COALESCE(p_subject, '')), '') AS norm_sub,
      NULLIF(lower(trim(COALESCE(p_language, ''))), '') AS lang_q,
      GREATEST(1, LEAST(COALESCE(p_limit, 20), 100)) AS lim
  )
  SELECT
    b.id,
    b.external_id,
    b.title,
    b.author_id,
    b.language,
    b.category,
    b.cover_url,
    b.pdf_url,
    b.epub_or_text_url,
    b.page_count,
    b.file_size_mb,
    b.description,
    b.is_featured,
    b.is_verified_sunni,
    b.is_quarantined,
    b.created_at,
    b.related_track_id,
    b.is_verified_partner,
    b.status,
    b.http_status,
    b.last_checked_at,
    b.needs_scholarly_review,
    b.scholarly_review_note,
    b.uploaded_by,
    b.ia_identifier,
    b.ia_filename,
    b.native_title,
    b.publisher,
    b.author_name,
    b.author_slug,
    b.author_era,
    b.author_avatar_url
  FROM taffarus_api.public_verified_books b
  CROSS JOIN params q
  WHERE (
      q.lang_q IS NULL OR q.lang_q = 'all'
      OR lower(COALESCE(b.language, '')) LIKE '%' || q.lang_q || '%'
    )
    AND (
      q.norm_sub IS NULL OR q.norm_sub = 'all'
      OR taffarus_api.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.norm_sub || '%'
      OR taffarus_api.normalize_islamic_text(b.title) LIKE '%' || q.norm_sub || '%'
    )
    AND (
      p_cursor_created_at IS NULL
      OR (
        p_cursor_id IS NULL AND b.created_at < p_cursor_created_at
      )
      OR (
        p_cursor_id IS NOT NULL AND (b.created_at, b.id) < (p_cursor_created_at, p_cursor_id)
      )
    )
    AND (
      q.norm_q = ''
      OR taffarus_api.normalize_islamic_text(b.title) LIKE '%' || q.norm_q || '%'
      OR taffarus_api.normalize_islamic_text(COALESCE(b.author_name, '')) LIKE '%' || q.norm_q || '%'
      OR taffarus_api.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.norm_q || '%'
      OR (
        q.alias_q <> '' AND (
          taffarus_api.normalize_islamic_text(b.title) LIKE '%' || q.alias_q || '%'
          OR taffarus_api.normalize_islamic_text(COALESCE(b.category, '')) LIKE '%' || q.alias_q || '%'
        )
      )
      OR (
        length(q.norm_q) >= 3 AND (
          similarity(taffarus_api.normalize_islamic_text(b.title), q.norm_q) >= 0.3
          OR word_similarity(q.norm_q, taffarus_api.normalize_islamic_text(b.title)) >= 0.35
          OR similarity(taffarus_api.normalize_islamic_text(COALESCE(b.author_name, '')), q.norm_q) >= 0.3
        )
      )
    )
  ORDER BY b.created_at DESC, b.id DESC
  LIMIT (SELECT lim FROM params);
$function$
;

CREATE OR REPLACE FUNCTION taffarus_api.search_tracks_paginated(p_query text DEFAULT ''::text, p_category_slug text DEFAULT NULL::text, p_reciter_id uuid DEFAULT NULL::uuid, p_cursor_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, title text, reciter_id uuid, category_id uuid, category_slug text, surah_number integer, quran_com_reciter_id integer, ayah_timestamps jsonb, is_live_stream boolean, status text, genre_tags text[], album_or_collection text, cover_url text, audio_64k_url text, audio_320k_url text, video_480p_url text, video_720p_url text, duration_sec integer, lyrics_or_translation text, is_featured boolean, is_verified_sunni boolean, is_verified_partner boolean, related_book_id uuid, created_at timestamp with time zone, reciter_name text, reciter_slug text, reciter_avatar_url text, reciter_verified boolean, reciter_listeners text, category_name text, reciter_role text, reciter_creator_role text, release_id uuid, track_number integer, mood_tags text[], published_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH params AS (
    SELECT
      trim(COALESCE(p_query, '')) AS raw_q,
      taffarus_api.normalize_islamic_text(trim(COALESCE(p_query, ''))) AS norm_q,
      taffarus_api.islamic_query_alias(taffarus_api.normalize_islamic_text(trim(COALESCE(p_query, '')))) AS alias_q,
      NULLIF(lower(trim(COALESCE(p_category_slug, ''))), '') AS cat_slug,
      GREATEST(1, LEAST(COALESCE(p_limit, 20), 100)) AS lim
  )
  SELECT
    t.id,
    t.title,
    t.reciter_id,
    t.category_id,
    t.category_slug,
    t.surah_number,
    t.quran_com_reciter_id,
    t.ayah_timestamps,
    t.is_live_stream,
    t.status,
    t.genre_tags,
    t.album_or_collection,
    t.cover_url,
    t.audio_64k_url,
    t.audio_320k_url,
    t.video_480p_url,
    t.video_720p_url,
    t.duration_sec,
    t.lyrics_or_translation,
    t.is_featured,
    t.is_verified_sunni,
    t.is_verified_partner,
    t.related_book_id,
    t.created_at,
    t.reciter_name,
    t.reciter_slug,
    t.reciter_avatar_url,
    t.reciter_verified,
    t.reciter_listeners,
    t.category_name,
    t.reciter_role,
    t.reciter_creator_role,
    t.release_id,
    t.track_number,
    t.mood_tags,
    t.published_at
  FROM taffarus_api.public_verified_tracks t
  CROSS JOIN params q
  WHERE (q.cat_slug IS NULL OR q.cat_slug = 'all' OR lower(t.category_slug) = q.cat_slug)
    AND (p_reciter_id IS NULL OR t.reciter_id = p_reciter_id)
    AND (
      p_cursor_created_at IS NULL
      OR (
        p_cursor_id IS NULL AND t.created_at < p_cursor_created_at
      )
      OR (
        p_cursor_id IS NOT NULL AND (t.created_at, t.id) < (p_cursor_created_at, p_cursor_id)
      )
    )
    AND (
      q.norm_q = ''
      OR taffarus_api.normalize_islamic_text(t.title) LIKE '%' || q.norm_q || '%'
      OR taffarus_api.normalize_islamic_text(COALESCE(t.reciter_name, '')) LIKE '%' || q.norm_q || '%'
      OR taffarus_api.normalize_islamic_text(COALESCE(t.album_or_collection, '')) LIKE '%' || q.norm_q || '%'
      OR taffarus_api.normalize_islamic_text(COALESCE(t.category_name, '')) LIKE '%' || q.norm_q || '%'
      OR (
        q.alias_q <> '' AND (
          taffarus_api.normalize_islamic_text(t.title) LIKE '%' || q.alias_q || '%'
          OR taffarus_api.normalize_islamic_text(COALESCE(t.album_or_collection, '')) LIKE '%' || q.alias_q || '%'
          OR taffarus_api.normalize_islamic_text(COALESCE(t.category_name, '')) LIKE '%' || q.alias_q || '%'
        )
      )
      OR to_tsvector('simple', COALESCE(t.title, '') || ' ' || COALESCE(t.reciter_name, '')) @@ plainto_tsquery('simple', q.raw_q)
      OR (
        length(q.norm_q) >= 3 AND (
          similarity(taffarus_api.normalize_islamic_text(t.title), q.norm_q) >= 0.3
          OR word_similarity(q.norm_q, taffarus_api.normalize_islamic_text(t.title)) >= 0.35
          OR similarity(taffarus_api.normalize_islamic_text(COALESCE(t.reciter_name, '')), q.norm_q) >= 0.3
        )
      )
    )
  ORDER BY t.created_at DESC, t.id DESC
  LIMIT (SELECT lim FROM params);
$function$
;
