-- Taffarus Forgiving Global Search — YugabyteDB Aeon PG19 Idempotent Migration
-- Pure YSQL (ZERO Supabase auth.uid() / Realtime / AI dependencies).
-- Enables pg_trgm, deterministic Arabic/Urdu/Latin text normalization,
-- unified search_index_documents projection, and GIN trigram index.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION public.normalize_taffarus_text(input TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT trim(
    regexp_replace(
      translate(
        regexp_replace(
          lower(coalesce(input, '')),
          E'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]',
          '',
          'g'
        ),
        'أإآٱةىیئؤکگۀہ',
        'ااااهيييوکگه'
      ),
      E'[«»"''`ʻʼ()\\[\\]{}،؛:,.!؟?\\-–—_/\\\\|*<>~#@$%^&+=]+',
      ' ',
      'g'
    )
  );
$$;

-- Note: PG19 / Aeon uses standard PRIMARY KEY (entity_type, entity_id) and USING gin.
CREATE TABLE IF NOT EXISTS public.search_index_documents (
  entity_type TEXT NOT NULL CHECK (
    entity_type IN ('track', 'clip', 'creator', 'book', 'hadith', 'fiqh', 'dua', 'poster')
  ),
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT,
  search_text_norm TEXT NOT NULL,
  content_language TEXT,
  thumbnail_url TEXT,
  deep_link TEXT NOT NULL,
  popularity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_search_docs_trgm
  ON public.search_index_documents USING gin (search_text_norm gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_search_docs_type_pop
  ON public.search_index_documents (entity_type, popularity_score DESC);

-- Also ensure user_creator_bells exists for Phase 4 Creator Archive 3-state Bell
CREATE TABLE IF NOT EXISTS public.user_creator_bells (
  user_id UUID NOT NULL,
  creator_id UUID NOT NULL,
  bell_mode TEXT NOT NULL DEFAULT 'important' CHECK (bell_mode IN ('all', 'important', 'off')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, creator_id)
);

-- Projection 1: Creators / Reciters
INSERT INTO public.search_index_documents (
  entity_type, entity_id, title, subtitle, search_text_norm,
  content_language, thumbnail_url, deep_link, popularity_score, updated_at
)
SELECT
  'creator',
  r.id::text,
  r.name,
  COALESCE(NULLIF(r.creator_role, ''), NULLIF(r.role, ''), 'Scholar / Reciter'),
  public.normalize_taffarus_text(
    concat_ws(' ', r.name, r.slug, r.bio, r.creator_role, r.role)
  ),
  NULL,
  r.avatar_url,
  '/creator/' || COALESCE(NULLIF(r.slug, ''), r.id::text),
  LEAST(GREATEST(COALESCE(r.monthly_listeners, 0)::double precision / 100.0, 0), 150),
  now()
FROM public.reciters r
WHERE r.name IS NOT NULL AND trim(r.name) <> ''
ON CONFLICT (entity_type, entity_id) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  search_text_norm = EXCLUDED.search_text_norm,
  thumbnail_url = EXCLUDED.thumbnail_url,
  deep_link = EXCLUDED.deep_link,
  popularity_score = EXCLUDED.popularity_score,
  updated_at = now();

-- Projection 2: Tracks (Audio/Recitations/Bayans/Naats)
INSERT INTO public.search_index_documents (
  entity_type, entity_id, title, subtitle, search_text_norm,
  content_language, thumbnail_url, deep_link, popularity_score, updated_at
)
SELECT
  'track',
  t.id::text,
  t.title,
  COALESCE(r.name, NULLIF(t.album_or_collection, ''), NULLIF(t.category_slug, ''), 'Audio'),
  public.normalize_taffarus_text(
    concat_ws(
      ' ',
      t.title,
      t.native_title,
      t.album_or_collection,
      t.category_slug,
      t.poet_name,
      r.name,
      array_to_string(t.genre_tags, ' '),
      CASE WHEN t.surah_number IS NOT NULL THEN 'surah ' || t.surah_number::text ELSE '' END
    )
  ),
  LOWER(NULLIF(t.language, '')),
  COALESCE(t.cover_url, r.avatar_url),
  '/track/' || t.id::text,
  LEAST(
    COALESCE(t.views_count, 0)::double precision * 0.05
    + COALESCE(t.likes_count, 0)::double precision * 1.5
    + CASE WHEN t.is_featured THEN 40 ELSE 0 END,
    150
  ),
  now()
FROM public.tracks t
LEFT JOIN public.reciters r ON r.id = t.reciter_id
WHERE COALESCE(t.is_quarantined, false) = false
  AND COALESCE(t.moderation_status, 'approved') NOT IN ('rejected', 'removed', 'banned')
  AND t.title IS NOT NULL AND trim(t.title) <> ''
ON CONFLICT (entity_type, entity_id) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  search_text_norm = EXCLUDED.search_text_norm,
  content_language = EXCLUDED.content_language,
  thumbnail_url = EXCLUDED.thumbnail_url,
  deep_link = EXCLUDED.deep_link,
  popularity_score = EXCLUDED.popularity_score,
  updated_at = now();

-- Projection 3: Books
INSERT INTO public.search_index_documents (
  entity_type, entity_id, title, subtitle, search_text_norm,
  content_language, thumbnail_url, deep_link, popularity_score, updated_at
)
SELECT
  'book',
  b.id::text,
  b.title,
  COALESCE(r.name, NULLIF(b.publisher, ''), NULLIF(b.category, ''), 'Book'),
  public.normalize_taffarus_text(
    concat_ws(' ', b.title, b.native_title, b.category, b.publisher, b.description, r.name)
  ),
  LOWER(NULLIF(b.language, '')),
  b.cover_url,
  '/book/' || b.id::text,
  CASE WHEN b.is_featured THEN 80 ELSE 20 END,
  now()
FROM public.books b
LEFT JOIN public.reciters r ON r.id = b.author_id
WHERE COALESCE(b.is_quarantined, false) = false
  AND COALESCE(b.moderation_status, 'approved') NOT IN ('rejected', 'removed', 'banned')
  AND b.title IS NOT NULL AND trim(b.title) <> ''
ON CONFLICT (entity_type, entity_id) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  search_text_norm = EXCLUDED.search_text_norm,
  content_language = EXCLUDED.content_language,
  thumbnail_url = EXCLUDED.thumbnail_url,
  deep_link = EXCLUDED.deep_link,
  popularity_score = EXCLUDED.popularity_score,
  updated_at = now();

-- Projection 4: Clips (Part 1 frontier clip per source_id to keep search crisp & duplicate-free)
INSERT INTO public.search_index_documents (
  entity_type, entity_id, title, subtitle, search_text_norm,
  content_language, thumbnail_url, deep_link, popularity_score, updated_at
)
SELECT DISTINCT ON (c.id)
  'clip',
  c.id,
  c.title,
  COALESCE(r.name, NULLIF(c.category_slug, ''), 'Clip'),
  public.normalize_taffarus_text(concat_ws(' ', c.title, c.category_slug, c.content_type, r.name)),
  LOWER(NULLIF(c.language, '')),
  r.avatar_url,
  '/clips/' || c.id,
  LEAST(COALESCE(c.global_quality_score, 0) + COALESCE(c.likes_count, 0) * 1.2, 150),
  now()
FROM public.clips c
LEFT JOIN public.reciters r ON r.id = c.creator_id
WHERE COALESCE(c.is_active, true) = true
  AND COALESCE(c.part_number, 1) = 1
  AND c.title IS NOT NULL AND trim(c.title) <> ''
ON CONFLICT (entity_type, entity_id) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  search_text_norm = EXCLUDED.search_text_norm,
  content_language = EXCLUDED.content_language,
  thumbnail_url = EXCLUDED.thumbnail_url,
  deep_link = EXCLUDED.deep_link,
  popularity_score = EXCLUDED.popularity_score,
  updated_at = now();

-- Projection 5: Curated Canonical Hadith, Fiqh & Dua Entries (works even while full hadith corpus imports)
INSERT INTO public.search_index_documents (
  entity_type, entity_id, title, subtitle, search_text_norm,
  content_language, thumbnail_url, deep_link, popularity_score, updated_at
)
VALUES
  ('hadith', 'bukhari:anger:6116', 'Sahih al-Bukhari 6116 — Do Not Get Angry (La Taghdab)', 'Hadith · Anger / Ghussa · Patience / Sabr', public.normalize_taffarus_text('sahih bukhari bukari 6116 anger ghussa gussa ghazab patience sabr لا تغضب غصہ صبر'), 'en', NULL, '/tadabbur/hadith/bukhari?hadith=6116', 140, now()),
  ('hadith', 'muslim:anger:2609', 'Sahih Muslim 2609 — Controlling Anger', 'Hadith · Anger / Ghussa · Strength', public.normalize_taffarus_text('sahih muslim 2609 anger ghussa gussa control strong man غصہ صبر'), 'en', NULL, '/tadabbur/hadith/muslim?hadith=2609', 130, now()),
  ('hadith', 'bukhari:intentions:1', 'Sahih al-Bukhari 1 — Actions Are By Intentions', 'Hadith · Niyat · Sincerity', public.normalize_taffarus_text('sahih bukhari bukari 1 intentions niyat niyyah انما الاعمال بالنیات نیت'), 'en', NULL, '/tadabbur/hadith/bukhari?hadith=1', 150, now()),
  ('hadith', 'bukhari:parents:5971', 'Sahih al-Bukhari 5971 — Honouring Parents (Walidain)', 'Hadith · Parents / Maa Baap', public.normalize_taffarus_text('sahih bukhari bukari 5971 parents walidain maa baap mother father والدین ماں باپ'), 'en', NULL, '/tadabbur/hadith/bukhari?hadith=5971', 125, now()),
  ('hadith', 'tirmidhi:patience:2398', 'Jami at-Tirmidhi 2398 — Patience & Trials', 'Hadith · Sabr / Patience · Tirmizi', public.normalize_taffarus_text('tirmidhi tirmizi 2398 patience sabr sabar trial صبر مصیبت'), 'en', NULL, '/tadabbur/hadith/tirmidhi?hadith=2398', 110, now()),
  ('hadith', 'bukhari:rizq:2067', 'Sahih al-Bukhari 2067 — Blessing in Sustenance (Rizq)', 'Hadith · Rizq / Sustenance', public.normalize_taffarus_text('sahih bukhari bukari 2067 rizq rizak rozi sustenance blessing رزق روزی'), 'en', NULL, '/tadabbur/hadith/bukhari?hadith=2067', 115, now()),
  ('dua', 'dua:morning-azkar', 'Morning Azkar (Subah ke Azkar)', 'Daily Remembrance · Protection & Gratitude', public.normalize_taffarus_text('morning azkar adhkar subah sham azkar subah ki dua اذکار صبح'), 'en', NULL, '/tadabbur/ibadah?tab=morning', 145, now()),
  ('dua', 'dua:evening-azkar', 'Evening Azkar (Sham ke Azkar)', 'Daily Remembrance · Evening Protection', public.normalize_taffarus_text('evening azkar adhkar sham ke azkar subah sham اذکار شام'), 'en', NULL, '/tadabbur/ibadah?tab=evening', 140, now()),
  ('dua', 'dua:sleeping', 'Sleeping Duas (Sone ki Dua)', 'Before Sleep · Bedtime Protection', public.normalize_taffarus_text('sleeping dua sone ki dua bedtime night dua سونے کی دعا'), 'en', NULL, '/tadabbur/ibadah?tab=sleeping', 135, now()),
  ('dua', 'dua:qunoot', 'Dua al-Qunoot (دعاء القنوت)', 'Witr Prayer Supplication', public.normalize_taffarus_text('dua qunoot qunut witr namaz dua قنوت وتر دعاء القنوت'), 'ar', NULL, '/tadabbur/ibadah?tab=duas', 130, now()),
  ('dua', 'dua:travel', 'Travel Dua (Safar ki Dua)', 'Journey & Travel Supplication', public.normalize_taffarus_text('travel dua safar ki dua journey سفر کی دعا'), 'en', NULL, '/tadabbur/ibadah?tab=duas', 120, now()),
  ('dua', 'dua:durood', 'Durood & Salawat (درود شریف)', 'Blessings upon the Prophet ﷺ', public.normalize_taffarus_text('durood darood salawat sharif ibrahimi jummah درود شریف صلوات'), 'ur', NULL, '/tadabbur/ibadah?tab=durood', 140, now()),
  ('dua', 'dua:istighfar', 'Istighfar & Sayyid al-Istighfar', 'Forgiveness & Repentance (Tawbah)', public.normalize_taffarus_text('istighfar astaghfar tawbah tauba forgiveness استغفار توبہ'), 'en', NULL, '/tadabbur/ibadah?tab=duas', 125, now()),
  ('fiqh', 'fiqh:wudu', 'Wudu (Ablution) — Complete Guide', 'Fiqh · Purification / Taharah / Wuzu', public.normalize_taffarus_text('wudu wuzu ablution taharah purification ghusl وضو غسل طہارت'), 'en', NULL, '/tadabbur/fiqh', 120, now()),
  ('fiqh', 'fiqh:salah', 'Salah (Namaz) — Pillars & Conditions', 'Fiqh · Prayer / Namaz Guide', public.normalize_taffarus_text('salah salat namaz prayer guide rakat fajr dhuhr asr maghrib isha نماز'), 'en', NULL, '/tadabbur/fiqh', 125, now())
ON CONFLICT (entity_type, entity_id) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  search_text_norm = EXCLUDED.search_text_norm,
  deep_link = EXCLUDED.deep_link,
  popularity_score = EXCLUDED.popularity_score,
  updated_at = now();
