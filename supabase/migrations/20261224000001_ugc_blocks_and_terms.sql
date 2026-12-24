-- ============================================================================
-- Taffarus Batch 2 — Play Store Compliance:
--   1. Listener-Side Creator/User Blocking (`public.user_blocks`)
--   2. Mandatory UGC Upload Terms-of-Use Columns & Immutable Audit Log
--
-- Idempotent & compatible with both Supabase PostgreSQL and YugabyteDB YSQL.
-- ============================================================================

-- 1. Listener-Side Creator/User Blocking
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_user_id UUID NOT NULL,
  blocked_creator_id TEXT NOT NULL CHECK (char_length(blocked_creator_id) >= 1 AND char_length(blocked_creator_id) <= 160),
  blocked_display_name TEXT CHECK (blocked_display_name IS NULL OR char_length(blocked_display_name) <= 160),
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_user_id, blocked_creator_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker
  ON public.user_blocks (blocker_user_id, created_at DESC);

-- Conditional RLS + auth.users FK (present on Supabase, absent on standalone YugabyteDB Aeon)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_blocks_blocker_auth_user'
    ) THEN
      ALTER TABLE public.user_blocks
        ADD CONSTRAINT fk_user_blocks_blocker_auth_user
        FOREIGN KEY (blocker_user_id) REFERENCES auth.users (id) ON DELETE CASCADE;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS user_blocks_select_own ON public.user_blocks;
    CREATE POLICY user_blocks_select_own
      ON public.user_blocks
      FOR SELECT
      TO authenticated
      USING (blocker_user_id = auth.uid());

    DROP POLICY IF EXISTS user_blocks_insert_own ON public.user_blocks;
    CREATE POLICY user_blocks_insert_own
      ON public.user_blocks
      FOR INSERT
      TO authenticated
      WITH CHECK (blocker_user_id = auth.uid());

    DROP POLICY IF EXISTS user_blocks_delete_own ON public.user_blocks;
    CREATE POLICY user_blocks_delete_own
      ON public.user_blocks
      FOR DELETE
      TO authenticated
      USING (blocker_user_id = auth.uid());
  END IF;
END $$;

-- 2. Terms-of-Use Columns on `public.tracks` and `public.books`
DO $$
BEGIN
  IF to_regclass('public.tracks') IS NOT NULL THEN
    ALTER TABLE public.tracks
      ADD COLUMN IF NOT EXISTS terms_accepted_version TEXT,
      ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
  END IF;

  IF to_regclass('public.books') IS NOT NULL THEN
    ALTER TABLE public.books
      ADD COLUMN IF NOT EXISTS terms_accepted_version TEXT,
      ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
  END IF;
END $$;

-- 3. Immutable UGC Terms Acceptance Audit Log
CREATE TABLE IF NOT EXISTS public.ugc_terms_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  upload_id TEXT CHECK (upload_id IS NULL OR char_length(upload_id) <= 160),
  target_type TEXT CHECK (target_type IS NULL OR target_type IN ('track', 'book', 'clip', 'init', 'multipart_init')),
  target_id TEXT CHECK (target_id IS NULL OR char_length(target_id) <= 160),
  terms_version TEXT NOT NULL CHECK (char_length(terms_version) >= 1 AND char_length(terms_version) <= 64),
  rights_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ip_hash TEXT CHECK (ip_hash IS NULL OR char_length(ip_hash) <= 128),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ugc_terms_acceptances_user_time
  ON public.ugc_terms_acceptances (user_id, accepted_at DESC);

CREATE INDEX IF NOT EXISTS idx_ugc_terms_acceptances_target
  ON public.ugc_terms_acceptances (target_type, target_id)
  WHERE target_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    ALTER TABLE public.ugc_terms_acceptances ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS ugc_terms_acceptances_select_own ON public.ugc_terms_acceptances;
    CREATE POLICY ugc_terms_acceptances_select_own
      ON public.ugc_terms_acceptances
      FOR SELECT
      TO authenticated
      USING (user_id = auth.uid());

    DROP POLICY IF EXISTS ugc_terms_acceptances_insert_own ON public.ugc_terms_acceptances;
    CREATE POLICY ugc_terms_acceptances_insert_own
      ON public.ugc_terms_acceptances
      FOR INSERT
      TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;
