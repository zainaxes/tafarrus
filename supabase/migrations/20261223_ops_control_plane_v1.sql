-- ============================================================================
-- Taffarus Control Plane v1 — Unified 1-to-1,000,000+ User Ops Schema
-- Compatible with YugabyteDB Aeon (YSQL) and PostgreSQL 15+
-- ============================================================================

-- 1. GRANULAR RBAC & CAPABILITIES
CREATE TABLE IF NOT EXISTS public.ops_roles (
  role_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  hierarchy_rank INTEGER NOT NULL DEFAULT 10,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ops_role_capabilities (
  role_key TEXT NOT NULL REFERENCES public.ops_roles(role_key) ON DELETE CASCADE,
  capability TEXT NOT NULL,
  PRIMARY KEY (role_key, capability)
);

CREATE TABLE IF NOT EXISTS public.ops_user_roles (
  user_id UUID NOT NULL,
  role_key TEXT NOT NULL REFERENCES public.ops_roles(role_key) ON DELETE RESTRICT,
  granted_by UUID,
  grant_reason TEXT NOT NULL DEFAULT 'Initial role assignment',
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_key)
);

CREATE INDEX IF NOT EXISTS idx_ops_user_roles_active
  ON public.ops_user_roles (user_id, revoked_at)
  WHERE revoked_at IS NULL;

INSERT INTO public.ops_roles (role_key, label, description, hierarchy_rank) VALUES
  ('super_admin', 'Super Admin', 'Unrestricted platform control plane owner', 100),
  ('admin', 'Platform Admin', 'Full operational management across users, content, and config', 80),
  ('moderator', 'Trust & Safety Moderator', 'Moderation queue, content takedowns, and user suspensions', 50),
  ('scholar_reviewer', 'Scholar Reviewer', 'Tadabbur text verification and revision review', 45),
  ('mufti', 'Mufti / Senior Scholar', 'Scholarly approval of Fiqh, Hadith, and Tafsir revisions', 55),
  ('publisher', 'Corpus Publisher', 'Publishes verified scholarly revisions and SEO hubs', 50),
  ('finance_ops', 'Finance Operations', 'Creator payout runs, subscriptions, and billing ledger', 60),
  ('ml_ops', 'ML & Search Ops', 'Recommendation models, experiments, and search indices', 60),
  ('support_agent', 'Support Agent', 'Read-only user diagnostics and event timelines', 30)
ON CONFLICT (role_key) DO NOTHING;

INSERT INTO public.ops_role_capabilities (role_key, capability) VALUES
  -- super_admin gets wildcard + explicit capabilities
  ('super_admin', '*'),
  -- admin
  ('admin', 'ops.overview'),
  ('admin', 'users.read'),
  ('admin', 'users.ban'),
  ('admin', 'users.verify'),
  ('admin', 'users.force_logout'),
  ('admin', 'content.read'),
  ('admin', 'content.takedown'),
  ('admin', 'content.restore'),
  ('admin', 'moderation.read'),
  ('admin', 'moderation.claim'),
  ('admin', 'moderation.resolve'),
  ('admin', 'config.read'),
  ('admin', 'config.write'),
  ('admin', 'config.killswitch'),
  ('admin', 'notifications.broadcast'),
  ('admin', 'ml.tune'),
  ('admin', 'audit.read'),
  ('admin', 'jobs.read'),
  ('admin', 'jobs.manage'),
  ('admin', 'realtime.evict'),
  -- moderator
  ('moderator', 'ops.overview'),
  ('moderator', 'users.read'),
  ('moderator', 'users.ban'),
  ('moderator', 'users.force_logout'),
  ('moderator', 'content.read'),
  ('moderator', 'content.takedown'),
  ('moderator', 'content.restore'),
  ('moderator', 'moderation.read'),
  ('moderator', 'moderation.claim'),
  ('moderator', 'moderation.resolve'),
  ('moderator', 'audit.read'),
  -- scholar roles
  ('scholar_reviewer', 'corpus.review'),
  ('mufti', 'corpus.review'),
  ('mufti', 'corpus.approve'),
  ('publisher', 'corpus.publish'),
  -- finance_ops
  ('finance_ops', 'ops.overview'),
  ('finance_ops', 'billing.read'),
  ('finance_ops', 'billing.payout_run'),
  ('finance_ops', 'audit.read'),
  -- ml_ops
  ('ml_ops', 'ops.overview'),
  ('ml_ops', 'ml.tune'),
  ('ml_ops', 'audit.read'),
  -- support_agent
  ('support_agent', 'ops.overview'),
  ('support_agent', 'users.read'),
  ('support_agent', 'content.read'),
  ('support_agent', 'audit.read')
ON CONFLICT (role_key, capability) DO NOTHING;

-- 2. IMMUTABLE TWO-LAYER ACTIVITY ARCHITECTURE
-- Layer A: Append-Only Admin / System Audit Ledger
CREATE TABLE IF NOT EXISTS public.ops_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'system', 'automation')),
  actor_email TEXT,
  actor_role TEXT,
  capability TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  diff_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  reason TEXT NOT NULL DEFAULT '',
  step_up_verified BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT,
  ip_address TEXT,
  user_agent TEXT,
  auth_method TEXT NOT NULL DEFAULT 'jwt',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ops_audit_logs_keyset
  ON public.ops_audit_logs (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_ops_audit_logs_target
  ON public.ops_audit_logs (target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_audit_logs_actor
  ON public.ops_audit_logs (actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_audit_logs_action
  ON public.ops_audit_logs (action, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_ops_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ops_audit_logs is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_ops_audit_logs_immutable ON public.ops_audit_logs;
CREATE TRIGGER trg_ops_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.ops_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ops_audit_mutation();

-- Layer B: High-Volume User Action & Security Event Ledger
CREATE TABLE IF NOT EXISTS public.platform_user_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'critical')),
  target_type TEXT,
  target_id TEXT,
  platform TEXT NOT NULL DEFAULT 'web',
  app_version TEXT,
  country TEXT,
  ip_hash TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_user_events_user_keyset
  ON public.platform_user_events (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_platform_user_events_type_created
  ON public.platform_user_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_user_events_severity_created
  ON public.platform_user_events (severity, created_at DESC)
  WHERE severity IN ('warn', 'critical');

-- 3. PRECOMPUTED 1M-SCALE PLATFORM COUNTERS (Replaces live COUNT(*)/SUM(*))
CREATE TABLE IF NOT EXISTS public.ops_platform_counters (
  counter_key TEXT PRIMARY KEY,
  counter_value BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.ops_platform_counters (counter_key, counter_value) VALUES
  ('users_total', 0),
  ('creators_total', 0),
  ('creators_verified', 0),
  ('users_banned', 0),
  ('tracks_live', 0),
  ('books_live', 0),
  ('clips_live', 0),
  ('social_posts_live', 0),
  ('moderation_pending', 0),
  ('jobs_pending', 0),
  ('jobs_failed', 0),
  ('soft_deleted_items', 0)
ON CONFLICT (counter_key) DO NOTHING;

-- 4. UNIFIED MODERATION QUEUE (FOR UPDATE SKIP LOCKED + Optimistic Version Token)
CREATE TABLE IF NOT EXISTS public.ops_moderation_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('track', 'book', 'clip', 'social_post', 'comment', 'user', 'lyrics')),
  target_id TEXT NOT NULL,
  target_title TEXT,
  uploader_id UUID,
  source TEXT NOT NULL DEFAULT 'user_report' CHECK (source IN ('user_report', 'auto_scanner', 'threshold_quarantine', 'admin_flag', 'appeal')),
  reason TEXT NOT NULL,
  details TEXT,
  report_count INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'resolved_approved', 'resolved_takedown', 'resolved_banned', 'escalated')),
  claimed_by UUID,
  claimed_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  resolved_by UUID,
  resolved_at TIMESTAMPTZ,
  resolution_reason TEXT,
  version_token INTEGER NOT NULL DEFAULT 1,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ops_mod_queue_claimable
  ON public.ops_moderation_queue (status, priority DESC, created_at ASC)
  WHERE status IN ('pending', 'claimed');

CREATE INDEX IF NOT EXISTS idx_ops_mod_queue_keyset
  ON public.ops_moderation_queue (created_at DESC, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_mod_queue_open_target
  ON public.ops_moderation_queue (target_type, target_id)
  WHERE status IN ('pending', 'claimed', 'escalated');

-- 5. AUTHORITATIVE RUNTIME CONFIG, KILL SWITCHES & FLEET VERSION POLICY
CREATE TABLE IF NOT EXISTS public.ops_system_config (
  id TEXT PRIMARY KEY DEFAULT 'global',
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Taffarus is undergoing scheduled maintenance. Please check back shortly.',
  signups_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  uploads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  comments_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  announcement_banner TEXT NOT NULL DEFAULT '',
  seasonal_theme TEXT NOT NULL DEFAULT 'emerald',
  min_supported_version_web TEXT NOT NULL DEFAULT '1.0.0',
  min_supported_version_android TEXT NOT NULL DEFAULT '1.0.0',
  min_supported_version_tauri TEXT NOT NULL DEFAULT '1.0.0',
  force_update_url TEXT NOT NULL DEFAULT 'https://taffarus.com/download',
  feature_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.ops_system_config (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

-- 6. DURABLE CONTROL-PLANE JOB QUEUE & IDEMPOTENCY STORE
CREATE TABLE IF NOT EXISTS public.ops_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'dead_letter')),
  priority INTEGER NOT NULL DEFAULT 50,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_by TEXT,
  locked_at TIMESTAMPTZ,
  last_error TEXT,
  idempotency_key TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ops_jobs_runnable
  ON public.ops_jobs (status, priority DESC, run_after ASC)
  WHERE status IN ('pending', 'failed');

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_jobs_idempotency
  ON public.ops_jobs (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.ops_idempotency_keys (
  key TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  route TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_ops_idempotency_expires
  ON public.ops_idempotency_keys (expires_at);

-- 7. SAFE ALTERS FOR SOFT DELETE, SESSION REVOCATION & KEYSET INDEXES ON EXISTING TABLES
DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    ALTER TABLE public.user_profiles
      ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS ban_reason TEXT,
      ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS session_revoked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS can_upload BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS strike_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_role_check
      CHECK (role IN (
        'user', 'listener', 'creator', 'scholar',
        'scholar_reviewer', 'mufti', 'publisher',
        'support_agent', 'moderator', 'ml_ops', 'finance_ops',
        'admin', 'super_admin'
      ));
    CREATE INDEX IF NOT EXISTS idx_user_profiles_keyset
      ON public.user_profiles (created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_user_profiles_status
      ON public.user_profiles (account_status, is_banned);
  END IF;

  IF to_regclass('public.creator_profiles') IS NOT NULL THEN
    ALTER TABLE public.creator_profiles
      ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS ban_reason TEXT,
      ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS session_revoked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS can_upload BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS strike_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_creator_profiles_keyset
      ON public.creator_profiles (created_at DESC, id DESC);
  END IF;

  IF to_regclass('public.tracks') IS NOT NULL THEN
    ALTER TABLE public.tracks
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_by TEXT,
      ADD COLUMN IF NOT EXISTS delete_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_tracks_deleted_keyset
      ON public.tracks (deleted_at, created_at DESC, id DESC);
  END IF;

  IF to_regclass('public.books') IS NOT NULL THEN
    ALTER TABLE public.books
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_by TEXT,
      ADD COLUMN IF NOT EXISTS delete_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_books_deleted_keyset
      ON public.books (deleted_at, created_at DESC, id DESC);
  END IF;

  IF to_regclass('public.lamhat_clips') IS NOT NULL THEN
    ALTER TABLE public.lamhat_clips
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_by TEXT,
      ADD COLUMN IF NOT EXISTS delete_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_lamhat_clips_deleted_keyset
      ON public.lamhat_clips (deleted_at, created_at DESC, id DESC);
  END IF;

  IF to_regclass('public.social_posts') IS NOT NULL THEN
    ALTER TABLE public.social_posts
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_by TEXT,
      ADD COLUMN IF NOT EXISTS delete_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_social_posts_deleted_keyset
      ON public.social_posts (deleted_at, created_at DESC, id DESC);
  END IF;
END $$;

-- 8. HELPER FUNCTION TO REFRESH PRECOMPUTED COUNTERS (Run via cron, NOT on HTTP requests)
CREATE OR REPLACE FUNCTION public.refresh_ops_platform_counters()
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_val BIGINT;
BEGIN
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.user_profiles WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('users_total', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();

    SELECT COUNT(*) INTO v_val FROM public.user_profiles WHERE is_banned = TRUE OR account_status IN ('suspended', 'banned');
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('users_banned', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  IF to_regclass('public.creator_profiles') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.creator_profiles WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('creators_total', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();

    SELECT COUNT(*) INTO v_val FROM public.creator_profiles WHERE is_verified = TRUE AND deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('creators_verified', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  IF to_regclass('public.tracks') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.tracks WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('tracks_live', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  IF to_regclass('public.books') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.books WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('books_live', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  IF to_regclass('public.lamhat_clips') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.lamhat_clips WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('clips_live', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  IF to_regclass('public.social_posts') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_val FROM public.social_posts WHERE deleted_at IS NULL;
    INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
    VALUES ('social_posts_live', COALESCE(v_val, 0), NOW())
    ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
  END IF;

  SELECT COUNT(*) INTO v_val FROM public.ops_moderation_queue WHERE status IN ('pending', 'claimed', 'escalated');
  INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
  VALUES ('moderation_pending', COALESCE(v_val, 0), NOW())
  ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();

  SELECT COUNT(*) INTO v_val FROM public.ops_jobs WHERE status IN ('pending', 'running');
  INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
  VALUES ('jobs_pending', COALESCE(v_val, 0), NOW())
  ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();

  SELECT COUNT(*) INTO v_val FROM public.ops_jobs WHERE status IN ('failed', 'dead_letter');
  INSERT INTO public.ops_platform_counters (counter_key, counter_value, updated_at)
  VALUES ('jobs_failed', COALESCE(v_val, 0), NOW())
  ON CONFLICT (counter_key) DO UPDATE SET counter_value = EXCLUDED.counter_value, updated_at = NOW();
END;
$$;
