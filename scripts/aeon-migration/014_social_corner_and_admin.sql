-- =============================================================================
-- Taffarus YugabyteDB Aeon — 014 Social Corner, Official Profile & Super Admin
-- Priority store: YugabyteDB Aeon (PostgreSQL 19.0) via Cloudflare Hyperdrive
-- Media storage:  Cloudflare R2 (MAIN_R2 bucket: taffarus)
-- =============================================================================

-- 1. Extend user_profiles with Official Profile & Governance columns
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_official boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS can_upload boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS handle text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_profiles_account_status') THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT chk_user_profiles_account_status
      CHECK (account_status IN ('active', 'shadow_limited', 'suspended'));
  END IF;
END $$;

-- 2. Extend creator_profiles with governance columns
ALTER TABLE public.creator_profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS can_upload boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_creator_profiles_account_status') THEN
    ALTER TABLE public.creator_profiles
      ADD CONSTRAINT chk_creator_profiles_account_status
      CHECK (account_status IN ('active', 'shadow_limited', 'suspended'));
  END IF;
END $$;

-- 3. Extend remote_app_config with System Control toggles & Feature Flags
ALTER TABLE public.remote_app_config
  ADD COLUMN IF NOT EXISTS maintenance_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signups_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4. Social Corner Categories (grouped taxonomy with search aliases)
CREATE TABLE IF NOT EXISTS public.social_categories (
  id text PRIMARY KEY,
  group_name text NOT NULL CHECK (
    group_name IN (
      'Daily & Knowledge',
      'Festivals & Months',
      'Sacred Nights & Days',
      'Gatherings & Mehfils'
    )
  ),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  aliases text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_social_categories_group_order
  ON public.social_categories (group_name, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_social_categories_search_trgm
  ON public.social_categories USING GIN (public.taffarus_norm_text(name || ' ' || coalesce(aliases, '')) gin_trgm_ops);

ALTER TABLE public.social_categories ENABLE ROW LEVEL SECURITY;

-- 5. Social Corner Posts (Official Tafarrus curated read/share-only gallery)
CREATE TABLE IF NOT EXISTS public.social_posts (
  id text PRIMARY KEY,
  title text NOT NULL,
  category_id text NOT NULL REFERENCES public.social_categories(id) ON DELETE RESTRICT,
  image_url text NOT NULL,
  r2_key text,
  author_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  downloads_count bigint NOT NULL DEFAULT 0,
  shares_count bigint NOT NULL DEFAULT 0,
  is_featured boolean NOT NULL DEFAULT false,
  is_unlisted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_social_posts_category_created
  ON public.social_posts (category_id, created_at DESC)
  WHERE is_unlisted = false;

CREATE INDEX IF NOT EXISTS idx_social_posts_created
  ON public.social_posts (created_at DESC)
  WHERE is_unlisted = false;

CREATE INDEX IF NOT EXISTS idx_social_posts_title_trgm
  ON public.social_posts USING GIN (public.taffarus_norm_text(title) gin_trgm_ops);

ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;

-- 6. Official Profile: "Taffarus" (linked to primary owner account)
ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_role_check
  CHECK (role IN ('user', 'listener', 'creator', 'scholar', 'moderator', 'admin', 'super_admin'));

INSERT INTO public.user_profiles (
  id, display_name, email, handle, role, is_official, account_status, can_upload, avatar_url, updated_at
) VALUES (
  '0d2cbde6-a314-4440-8a3e-3636d17f6609'::uuid,
  'Taffarus',
  'info.zainaxes@gmail.com',
  'taffarus',
  'super_admin',
  true,
  'active',
  true,
  'https://taffarus.com/logo-mark.png',
  now()
)
ON CONFLICT (id) DO UPDATE SET
  display_name = 'Taffarus',
  email = 'info.zainaxes@gmail.com',
  handle = 'taffarus',
  is_official = true,
  account_status = 'active',
  can_upload = true,
  avatar_url = 'https://taffarus.com/logo-mark.png',
  updated_at = now();

UPDATE public.creator_profiles
SET display_name = 'Taffarus',
    slug = 'taffarus',
    is_official = true,
    is_verified = true,
    role = 'super_admin',
    account_status = 'active',
    can_upload = true,
    avatar_url = 'https://taffarus.com/logo-mark.png',
    updated_at = now()
WHERE id = '0d2cbde6-a314-4440-8a3e-3636d17f6609'::uuid;

-- Ensure whitelisted super_admin creator profile carries super_admin role where already present
UPDATE public.creator_profiles
SET role = 'super_admin', email = lower(email), updated_at = now()
WHERE lower(coalesce(email, '')) IN ('info.zainaxes@gmail.com', 'help.zyd@gmail.com');

UPDATE public.user_profiles up
SET role = 'super_admin', email = lower(cp.email), updated_at = now()
FROM public.creator_profiles cp
WHERE cp.id = up.id
  AND lower(coalesce(cp.email, '')) IN ('info.zainaxes@gmail.com', 'help.zyd@gmail.com');

-- 7. Pre-seed ALL 32 Social Corner Categories (4 groups)
INSERT INTO public.social_categories (id, group_name, name, slug, aliases, sort_order) VALUES
  -- Daily & Knowledge (6)
  ('cat-ahadeeth',            'Daily & Knowledge',    'Ahadeeth',              'ahadeeth',              'Hadith, Hadees, Sunnah',                   10),
  ('cat-ayahs',               'Daily & Knowledge',    'Ayahs',                 'ayahs',                 'Quran, Ayat, Verse, Tilawat',              20),
  ('cat-fiqh-masail',         'Daily & Knowledge',    'Fiqh Masail',           'fiqh-masail',           'Fiqh, Fatwa, Ruling, Hanafi, Masla',       30),
  ('cat-duas-azkar',          'Daily & Knowledge',    'Duas & Azkar',          'duas-azkar',            'Dua, Dhikr, Zikr, Wird, Supplication',     40),
  ('cat-seerah-history',      'Daily & Knowledge',    'Seerah & History',      'seerah-history',        'Seerat, Sirah, Islamic History, Sahaba',   50),
  ('cat-daily-reminders',     'Daily & Knowledge',    'Daily Reminders',       'daily-reminders',       'Reminder, Naseehat, Quotes, Reflection',   60),

  -- Festivals & Months (6)
  ('cat-ramadan',             'Festivals & Months',   'Ramadan',               'ramadan',               'Ramzan, Roza, Fasting, Sehri, Iftar',      110),
  ('cat-eid-ul-fitr',         'Festivals & Months',   'Eid-ul-Fitr',           'eid-ul-fitr',           'Choti Eid, Eidain, Meethi Eid',            120),
  ('cat-eid-ul-adha',         'Festivals & Months',   'Eid-ul-Adha',           'eid-ul-adha',           'Bari Eid, Eid-ul-Azha, Eidain, Qurbani',   130),
  ('cat-muharram',            'Festivals & Months',   'Muharram',              'muharram',              'Islamic New Year, Ashura, Hijri',          140),
  ('cat-rabi-ul-awwal',       'Festivals & Months',   'Rabi-ul-Awwal',         'rabi-ul-awwal',         'Mawlid, Milad, Rabi ul Awal',              150),
  ('cat-hajj-dhul-hijjah',    'Festivals & Months',   'Hajj (Dhul Hijjah)',    'hajj-dhul-hijjah',      'Hajj, Dhul Hijjah, Zil Hajj, Umrah',       160),

  -- Sacred Nights & Days (10)
  ('cat-jumuah',              'Sacred Nights & Days', 'Jumu''ah',              'jumuah',                'Friday, Jumma, Jummah, Jumuah Mubarak',    210),
  ('cat-jumuat-ul-wida',      'Sacred Nights & Days', 'Jumu''at-ul-Wida',      'jumuat-ul-wida',        'Alvida Jumma, Last Friday, Jamat ul Wida', 220),
  ('cat-shab-e-qadr',         'Sacred Nights & Days', 'Shab-e-Qadr',           'shab-e-qadr',           'Laylat-ul-Qadr, Lailatul Qadr, 27th Night',230),
  ('cat-shab-e-barat',        'Sacred Nights & Days', 'Shab-e-Barat',          'shab-e-barat',          'Laylat-ul-Bara''ah, Mid Shaban, 15 Shaban',240),
  ('cat-shab-e-meraj',        'Sacred Nights & Days', 'Shab-e-Meraj',          'shab-e-meraj',          'Isra and Miraj, Shab e Miraj, 27 Rajab',   250),
  ('cat-youm-e-ashura',       'Sacred Nights & Days', 'Youm-e-Ashura',         'youm-e-ashura',         '10 Muharram, Ashura, Karbala',             260),
  ('cat-youm-e-arafah',       'Sacred Nights & Days', 'Youm-e-Arafah',         'youm-e-arafah',         '9 Dhul Hijjah, Arafat, Arafah',            270),
  ('cat-eid-milad-un-nabi',   'Sacred Nights & Days', 'Eid Milad-un-Nabi',     'eid-milad-un-nabi',     '12 Rabi-ul-Awwal, Mawlid, Milad Mubarak',  280),
  ('cat-gyarvi-sharif',       'Sacred Nights & Days', 'Gyarvi Sharif',         'gyarvi-sharif',         '11 Rabi-us-Sani, Giyarween, Ghous e Azam', 290),
  ('cat-urs',                 'Sacred Nights & Days', 'Urs',                   'urs',                   'Urs Mubarak, Awliya, Anniversary',         300),

  -- Gatherings & Mehfils (10)
  ('cat-mehfil-e-milad',      'Gatherings & Mehfils', 'Mehfil-e-Milad / Naat', 'mehfil-e-milad-naat',   'Milad, Naat Khawani, Mehfil, Durood',      310),
  ('cat-khatm-ul-quran',      'Gatherings & Mehfils', 'Khatm-ul-Quran',        'khatm-ul-quran',        'Khatam Quran, Taraweeh, Completion',       320),
  ('cat-dawat-e-iftar',       'Gatherings & Mehfils', 'Dawat-e-Iftar',         'dawat-e-iftar',         'Iftar Party, Iftari, Roza Kushai',         330),
  ('cat-majlis',              'Gatherings & Mehfils', 'Majlis',                'majlis',                'Gathering, Zikr Majlis, Mahfil',           340),
  ('cat-juloos',              'Gatherings & Mehfils', 'Juloos',                'juloos',                'Procession, Milad Juloos, Rally',          350),
  ('cat-ijtema',              'Gatherings & Mehfils', 'Ijtema',                'ijtema',                'Annual Gathering, Bayan Ijtema',           360),
  ('cat-dars-e-quran',        'Gatherings & Mehfils', 'Dars-e-Quran',          'dars-e-quran',          'Dars, Tafseer, Tafsir Class, Quran Class', 370),
  ('cat-shabina',             'Gatherings & Mehfils', 'Shabina',               'shabina',               'Shabina Night, Night Quran Recitation',    380),
  ('cat-niyaz-langar',        'Gatherings & Mehfils', 'Niyaz / Langar',        'niyaz-langar',          'Niyaz, Langar, Tabarruk, Charity Meal',    390),
  ('cat-khatam-fateha',       'Gatherings & Mehfils', 'Khatam / Fateha',       'khatam-fateha',         'Khatam, Fateha, Esal-e-Sawab, Soyem',      400)
ON CONFLICT (id) DO UPDATE SET
  group_name = EXCLUDED.group_name,
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  aliases = EXCLUDED.aliases,
  sort_order = EXCLUDED.sort_order;
