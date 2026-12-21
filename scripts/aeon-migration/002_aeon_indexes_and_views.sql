-- =============================================================================
-- Taffarus YugabyteDB Aeon — Indexes (GIN tsvector + pg_trgm + B-tree),
-- Views (public_verified_*), and Foreign Key Validation
-- Run AFTER bulk data load completes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Hadith Translations (84,134 rows — Arabic, Urdu, English, Turkish, Bengali)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_hadith_translations_canonical
  ON public.hadith_translations (canonical_id, lang);

CREATE INDEX IF NOT EXISTS idx_hadith_translations_book_chapter
  ON public.hadith_translations (book_slug, lang, chapter_id);

CREATE INDEX IF NOT EXISTS idx_hadith_translations_tsv
  ON public.hadith_translations USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_hadith_translations_trgm
  ON public.hadith_translations USING GIN (public.taffarus_norm_text(text_search) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_hadith_editions_book_lang
  ON public.hadith_editions (book_slug, lang);

-- -----------------------------------------------------------------------------
-- 2. Hadith Entries (schema ready for 30k+ Ahadith)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_hadith_browse
  ON public.hadith_entries (verification_status, book_slug, chapter_id, hadith_number_int);

CREATE INDEX IF NOT EXISTS idx_hadith_portions
  ON public.hadith_entries (verification_status, portion_tag, topic_slug, is_featured);

CREATE INDEX IF NOT EXISTS idx_hadith_citation
  ON public.hadith_entries (verification_status, book_slug, hadith_number_int);

CREATE INDEX IF NOT EXISTS idx_hadith_entries_tsv
  ON public.hadith_entries USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_hadith_entries_trgm
  ON public.hadith_entries USING GIN (search_text_norm gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_hadith_chapters_book
  ON public.hadith_chapters (book_slug, chapter_number);

-- -----------------------------------------------------------------------------
-- 3. Fiqh Masail (schema ready for 50k+ Masail)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_masail_categories_parent
  ON public.masail_categories (parent_slug, display_order);

CREATE INDEX IF NOT EXISTS idx_masail_filter
  ON public.masail_entries (verification_status, category_slug, subcategory_slug, is_essential);

CREATE INDEX IF NOT EXISTS idx_masail_book
  ON public.masail_entries (book_slug, verification_status);

CREATE INDEX IF NOT EXISTS idx_masail_entries_tsv
  ON public.masail_entries USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_masail_entries_trgm
  ON public.masail_entries USING GIN (search_text_norm gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- 4. Baby Names Library (47,805 rows — Arabic, Urdu, English)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_names_gender_letter_en
  ON public.names_entries (gender, first_letter_en, english, id);

CREATE INDEX IF NOT EXISTS idx_names_gender_letter_ur
  ON public.names_entries (gender, first_letter_ur, urdu, id);

CREATE INDEX IF NOT EXISTS idx_names_tier
  ON public.names_entries (tier, gender, order_rank, id);

CREATE INDEX IF NOT EXISTS idx_names_role_tag
  ON public.names_entries (role_tag, gender, order_rank, id);

CREATE INDEX IF NOT EXISTS idx_names_origin
  ON public.names_entries (origin, gender, order_rank, id);

CREATE INDEX IF NOT EXISTS idx_names_quranic_verified
  ON public.names_entries (gender, is_quranic, darul_ifta_verified, id);

CREATE INDEX IF NOT EXISTS idx_names_entries_tsv
  ON public.names_entries USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_names_entries_trgm_ar
  ON public.names_entries USING GIN (public.taffarus_norm_text(arabic_norm) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_names_entries_trgm_en
  ON public.names_entries USING GIN (lower(english) gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- 5. Quran Index (6,236 rows in quran_verses + quran_ayahs_index schema)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_quran_ayahs_index_tsv
  ON public.quran_ayahs_index USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_quran_ayahs_index_trgm_en
  ON public.quran_ayahs_index USING GIN (coalesce(translation_en_norm, '') gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_quran_ayahs_index_trgm_ur
  ON public.quran_ayahs_index USING GIN (coalesce(translation_ur_norm, '') gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_quran_verses_key
  ON public.quran_verses (verse_key);

CREATE INDEX IF NOT EXISTS idx_quran_verses_tsv
  ON public.quran_verses USING GIN (
    (
      setweight(to_tsvector('arabic', coalesce(text_uthmani, '')), 'A') ||
      setweight(to_tsvector('english', coalesce(translation_en_kanzuliman, '')), 'A') ||
      setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(text_uthmani, '') || ' ' || coalesce(translation_ur_kanzuliman, ''))), 'B')
    )
  );

CREATE INDEX IF NOT EXISTS idx_quran_verses_trgm_ur
  ON public.quran_verses USING GIN (public.taffarus_norm_text(coalesce(translation_ur_kanzuliman, '')) gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- 6. Tracks, Books, Authors, Reciters (Catalog & Recommendations)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tracks_catalog_browse
  ON public.tracks (status, is_quarantined, is_verified_sunni, category_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tracks_catalog_recent_verified
  ON public.tracks (created_at DESC)
  WHERE status IN ('active', 'live') AND is_quarantined = false AND is_verified_sunni = true;

CREATE INDEX IF NOT EXISTS idx_tracks_reciter
  ON public.tracks (reciter_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tracks_featured
  ON public.tracks (is_featured, status) WHERE is_featured = true;

CREATE INDEX IF NOT EXISTS idx_tracks_title_trgm
  ON public.tracks USING GIN (public.taffarus_norm_text(coalesce(title, '')) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_tracks_search_tsv
  ON public.tracks USING GIN (
    (
      setweight(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(album_or_collection, '')), 'A') ||
      setweight(to_tsvector('simple', public.taffarus_norm_text(coalesce(title, '') || ' ' || coalesce(lyrics_or_translation, ''))), 'B')
    )
  );

CREATE INDEX IF NOT EXISTS idx_books_catalog_browse
  ON public.books (status, is_quarantined, is_verified_sunni, language, author_id);

CREATE INDEX IF NOT EXISTS idx_books_title_trgm
  ON public.books USING GIN (public.taffarus_norm_text(coalesce(title, '')) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_authors_name_trgm
  ON public.authors USING GIN (public.taffarus_norm_text(coalesce(name, '')) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_reciters_name_trgm
  ON public.reciters USING GIN (public.taffarus_norm_text(coalesce(name, '')) gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- 7. Partitioned Telemetry Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_impression_logs_item_created
  ON public.impression_logs (item_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_impression_logs_user_created
  ON public.impression_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_events_user_created
  ON public.user_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_events_item_event
  ON public.user_events (item_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_track_lyrics_track
  ON public.track_lyrics (track_id);

-- -----------------------------------------------------------------------------
-- 8. Public Verified Views (matching Supabase security_invoker views)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_verified_authors
WITH (security_invoker = true) AS
SELECT
  a.id, a.name, a.slug, a.era, a.bio, a.avatar_url, a.is_verified_sunni, a.created_at
FROM public.authors a
WHERE coalesce(a.is_verified_sunni, false) = true
  AND NOT EXISTS (
    SELECT 1 FROM public.creator_profiles cp
    WHERE cp.id = a.id AND coalesce(cp.is_banned, false) = true
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.moderation_rules mr
    WHERE coalesce(mr.is_active, true) = true
      AND mr.rule_type IN ('BLOCK_SPEAKER', 'BLOCK_KEYWORD')
      AND lower(a.name) LIKE '%' || lower(mr.pattern) || '%'
  );

CREATE OR REPLACE VIEW public.public_verified_tracks
WITH (security_invoker = true) AS
SELECT
  t.id, t.title, t.reciter_id, t.category_id, t.category_slug,
  t.surah_number, t.quran_com_reciter_id, t.ayah_timestamps, t.is_live_stream,
  t.status, t.genre_tags, t.album_or_collection, t.cover_url,
  t.audio_64k_url, t.audio_320k_url, t.video_480p_url, t.video_720p_url,
  t.duration_sec, t.lyrics_or_translation, t.is_featured,
  t.is_verified_sunni, t.is_verified_partner, t.related_book_id, t.created_at,
  r.name AS reciter_name, r.slug AS reciter_slug, r.avatar_url AS reciter_avatar_url,
  r.verified_badge AS reciter_verified, r.monthly_listeners_display AS reciter_listeners,
  c.name AS category_name,
  r.role AS reciter_role, r.creator_role AS reciter_creator_role,
  t.release_id, t.track_number, t.mood_tags, t.published_at,
  t.media_type, t.clip_source, t.source_track_id, t.video_url, t.video_poster_url
FROM public.tracks t
JOIN public.reciters r ON r.id = t.reciter_id
JOIN public.categories c ON c.id = t.category_id
WHERE t.status IN ('active', 'live')
  AND coalesce(t.is_quarantined, false) = false
  AND coalesce(t.is_verified_sunni, false) = true
  AND coalesce(r.is_verified_sunni, false) = true
  AND coalesce(c.is_active, true) = true
  AND (
    t.uploaded_by IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM public.creator_profiles cp
      WHERE cp.id = t.uploaded_by AND coalesce(cp.is_banned, false) = true
    )
  );

CREATE OR REPLACE VIEW public.public_verified_books
WITH (security_invoker = true) AS
SELECT
  b.id, b.external_id, b.title, b.author_id, b.language, b.category,
  b.cover_url, b.pdf_url, b.epub_or_text_url, b.page_count, b.file_size_mb,
  b.description, b.is_featured, b.is_verified_sunni, b.is_quarantined,
  b.created_at, b.related_track_id, b.is_verified_partner,
  b.status, b.http_status, b.last_checked_at, b.needs_scholarly_review,
  b.scholarly_review_note, b.uploaded_by, b.ia_identifier, b.ia_filename,
  b.native_title, b.publisher,
  a.name AS author_name, a.slug AS author_slug, a.era AS author_era, a.avatar_url AS author_avatar_url
FROM public.books b
JOIN public.authors a ON a.id = b.author_id
WHERE b.status IN ('active', 'live')
  AND coalesce(b.is_quarantined, false) = false
  AND coalesce(b.is_verified_sunni, false) = true
  AND coalesce(a.is_verified_sunni, false) = true
  AND (
    b.uploaded_by IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM public.creator_profiles cp
      WHERE cp.id = b.uploaded_by AND coalesce(cp.is_banned, false) = true
    )
  );

CREATE OR REPLACE VIEW public.public_verified_live_streams
WITH (security_invoker = true) AS
SELECT
  id, slug, title, subtitle, stream_url, cover_url,
  category, is_verified_sunni, is_active, sort_order, created_at
FROM public.live_streams
WHERE is_active = true AND is_verified_sunni = true
ORDER BY sort_order;
