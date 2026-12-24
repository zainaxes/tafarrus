-- ============================================================================
-- TAFFARUS OPS CONTROL PLANE - COMPLETE YUGABYTEDB AEON (YSQL) SCHEMA
-- Dedicated PostgreSQL schema `ops` — zero Cloudflare D1 required.
-- Idempotent: safe to re-run without dropping existing data.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS ops;

-- 1. STAFF & RBAC
CREATE TABLE IF NOT EXISTS ops.admin_staff (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin',
    'content_qa',
    'moderator',
    'creator_ops',
    'engineer',
    'auditor'
  )),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

-- 2. IMMUTABLE AUDIT LEDGER (Append-Only enforced via PL/pgSQL trigger)
CREATE TABLE IF NOT EXISTS ops.audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  reason_note TEXT,
  before_json JSONB,
  after_json JSONB,
  ip_address TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_audit_created ON ops.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ops_audit_target ON ops.audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_ops_audit_actor ON ops.audit_logs(actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION ops.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ops.audit_logs is immutable: % forbidden', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_ops_audit_no_mutation ON ops.audit_logs;
CREATE TRIGGER trg_ops_audit_no_mutation
BEFORE UPDATE OR DELETE ON ops.audit_logs
FOR EACH ROW EXECUTE FUNCTION ops.prevent_audit_log_mutation();

-- 3. MODERATION ACTIONS
CREATE TABLE IF NOT EXISTS ops.moderation_actions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  action_type TEXT NOT NULL CHECK (action_type IN (
    'avatar_reset',
    'bio_cleared',
    'force_rename',
    'profile_locked',
    'feature_locked',
    'content_hidden',
    'content_hard_deleted',
    'strike_issued',
    'badge_revoked',
    'account_suspended',
    'account_banned',
    'account_nuked',
    'shadow_muted'
  )),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  locked_permission TEXT,
  reason_code TEXT NOT NULL,
  public_reason TEXT NOT NULL,
  internal_note TEXT,
  snapshot_json JSONB,
  is_reversible BOOLEAN NOT NULL DEFAULT TRUE,
  soft_delete_purge_at BIGINT,
  expires_at BIGINT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'reversed')),
  actor_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  reversed_at BIGINT,
  reversed_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_ops_mod_actions_user ON ops.moderation_actions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ops_mod_actions_status ON ops.moderation_actions(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_ops_mod_actions_purge
  ON ops.moderation_actions(soft_delete_purge_at)
  WHERE soft_delete_purge_at IS NOT NULL AND status = 'active';

-- 4. GRANULAR USER LOCKS (Mirrored to KV key lock:u:{user_id})
CREATE TABLE IF NOT EXISTS ops.user_locks (
  user_id TEXT PRIMARY KEY,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  banned_until BIGINT,
  is_shadow_muted BOOLEAN NOT NULL DEFAULT FALSE,
  locked_permissions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  force_logout_before BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

-- 5. IN-APP USER NOTICES
CREATE TABLE IF NOT EXISTS ops.user_notices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN (
    'moderation_action',
    'appeal_decision',
    'report_update',
    'system_broadcast'
  )),
  ref_id TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  appeal_url TEXT,
  deep_link TEXT,
  is_blocking BOOLEAN NOT NULL DEFAULT FALSE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  email_status TEXT NOT NULL DEFAULT 'skipped' CHECK (email_status IN (
    'pending', 'sent', 'failed', 'skipped'
  )),
  email_provider TEXT,
  email_error TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_notices_user ON ops.user_notices(user_id, is_read, created_at DESC);

-- 6. APPEALS (1 appeal per moderation_action, usable via signed link while banned)
CREATE TABLE IF NOT EXISTS ops.appeals (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL UNIQUE REFERENCES ops.moderation_actions(id),
  user_id TEXT NOT NULL,
  user_email TEXT,
  user_explanation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'rejected')),
  reviewed_by TEXT,
  decision_note TEXT,
  created_at BIGINT NOT NULL,
  decided_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_ops_appeals_status ON ops.appeals(status, created_at ASC);

-- 7. OMNIPRESENT REPORTING
CREATE TABLE IF NOT EXISTS ops.report_cases (
  id TEXT PRIMARY KEY,
  queue TEXT NOT NULL CHECK (queue IN ('content_qa', 'media_health', 'moderation', 'engineering')),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  category TEXT NOT NULL,
  location_key TEXT NOT NULL DEFAULT 'root',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (
    'open', 'in_review', 'needs_info', 'resolved', 'dismissed'
  )),
  priority_score DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  report_count INT NOT NULL DEFAULT 1,
  content_snapshot_json JSONB,
  assigned_to TEXT,
  resolution_code TEXT,
  resolution_note TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  resolved_at BIGINT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_cases_dedup
  ON ops.report_cases(target_type, target_id, category, location_key)
  WHERE status IN ('open', 'in_review', 'needs_info');
CREATE INDEX IF NOT EXISTS idx_ops_cases_queue ON ops.report_cases(queue, status, priority_score DESC);

CREATE TABLE IF NOT EXISTS ops.reports (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES ops.report_cases(id),
  tracking_code TEXT NOT NULL UNIQUE,
  reporter_id TEXT,
  guest_email TEXT,
  surface TEXT NOT NULL,
  user_note TEXT,
  context_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  screenshot_r2_key TEXT,
  voice_r2_key TEXT,
  user_reply_text TEXT,
  reply_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_reports_case ON ops.reports(case_id);
CREATE INDEX IF NOT EXISTS idx_ops_reports_reporter ON ops.reports(reporter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ops.reporter_trust (
  reporter_id TEXT PRIMARY KEY,
  trust_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  valid_reports INT NOT NULL DEFAULT 0,
  false_reports INT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

-- 8. ANTI-ABUSE VAULTS
CREATE TABLE IF NOT EXISTS ops.banned_hashes (
  sha256 TEXT PRIMARY KEY,
  media_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ops.reserved_terms (
  term TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('reserved_handle', 'blocked_slur', 'blocked_domain')),
  added_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ops.blocked_identities (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('ip', 'device_hash', 'asn')),
  value TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  expires_at BIGINT,
  added_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

-- 9. REMOTE CONFIG VERSIONS
CREATE TABLE IF NOT EXISTS ops.remote_config_versions (
  version BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  config_json JSONB NOT NULL,
  changed_by TEXT NOT NULL,
  change_summary TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

-- 10. STORAGE REGISTRY (Strictly separated providers: 'r2' vs 'ia')
CREATE TABLE IF NOT EXISTS ops.storage_registry (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('r2', 'ia')),
  bucket_or_identifier TEXT NOT NULL,
  object_key TEXT NOT NULL,
  content_type TEXT,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  sha256 TEXT,
  linked_entity_type TEXT,
  linked_entity_id TEXT,
  mirror_status TEXT NOT NULL DEFAULT 'primary' CHECK (mirror_status IN (
    'primary', 'queued', 'mirrored', 'failed'
  )),
  mirror_ref_id TEXT,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_storage_unique
  ON ops.storage_registry(provider, bucket_or_identifier, object_key);
CREATE INDEX IF NOT EXISTS idx_ops_storage_provider ON ops.storage_registry(provider, linked_entity_type);

-- 11. PERMANENT DAILY ANALYTICS ROLLUPS
CREATE TABLE IF NOT EXISTS ops.analytics_daily_rollups (
  day TEXT NOT NULL,
  dimension_type TEXT NOT NULL,
  dimension_key TEXT NOT NULL,
  events_count BIGINT NOT NULL DEFAULT 0,
  unique_users BIGINT NOT NULL DEFAULT 0,
  duration_seconds BIGINT NOT NULL DEFAULT 0,
  registrations BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, dimension_type, dimension_key)
);

-- 12. CONTENT CATALOG OVERRIDES & LIVE RADIO
CREATE TABLE IF NOT EXISTS ops.content_catalog_index (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('audio', 'video', 'clip', 'book')),
  title TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  creator_email TEXT,
  storage_provider TEXT NOT NULL DEFAULT 'r2' CHECK (storage_provider IN ('r2', 'ia')),
  primary_url TEXT NOT NULL,
  mirror_url TEXT,
  active_url TEXT NOT NULL,
  r2_object_key TEXT,
  file_sha256 TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN (
    'public', 'unlisted', 'hidden', 'hard_deleted'
  )),
  metadata_locked BOOLEAN NOT NULL DEFAULT FALSE,
  offline_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  car_mode_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  hide_from_discovery BOOLEAN NOT NULL DEFAULT FALSE,
  soft_delete_purge_at BIGINT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_content_type_vis ON ops.content_catalog_index(entity_type, visibility);
CREATE INDEX IF NOT EXISTS idx_ops_content_creator ON ops.content_catalog_index(creator_id);
CREATE INDEX IF NOT EXISTS idx_ops_content_hash ON ops.content_catalog_index(file_sha256);

CREATE TABLE IF NOT EXISTS ops.live_radio_channels (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  stream_url TEXT NOT NULL,
  backup_stream_url TEXT,
  playlist_id TEXT,
  now_playing_label TEXT,
  is_live BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

-- 13. TADABBUR REFERENCE CMS, REVISIONS & WORD-LEVEL AUDIO SYNC
CREATE TABLE IF NOT EXISTS ops.tadabbur_entries (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL CHECK (module IN (
    'quran_ayah', 'hadith', 'book_page', 'name_entry', 'transcript'
  )),
  ref_key TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  title TEXT NOT NULL,
  arabic_text TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  source_citation TEXT NOT NULL,
  public_path TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  revision INT NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_tadabbur_module ON ops.tadabbur_entries(module, locale, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ops_tadabbur_rev ON ops.tadabbur_entries(revision DESC);

CREATE TABLE IF NOT EXISTS ops.tadabbur_revisions (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES ops.tadabbur_entries(id),
  revision INT NOT NULL,
  arabic_text TEXT NOT NULL,
  body_text TEXT NOT NULL,
  source_citation TEXT NOT NULL,
  is_published BOOLEAN NOT NULL,
  is_verified BOOLEAN NOT NULL,
  change_summary TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_tadabbur_rev_unique
  ON ops.tadabbur_revisions(entry_id, revision);

CREATE TABLE IF NOT EXISTS ops.word_sync_manifests (
  id TEXT PRIMARY KEY,
  reciter_id TEXT NOT NULL,
  reciter_name TEXT NOT NULL,
  surah_number INT NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
  r2_key TEXT NOT NULL UNIQUE,
  public_url TEXT NOT NULL,
  word_count INT NOT NULL DEFAULT 0,
  revision INT NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_sync_reciter ON ops.word_sync_manifests(reciter_id, surah_number);

-- 14. CREATOR STUDIO GOVERNANCE
CREATE TABLE IF NOT EXISTS ops.creator_profiles_ops (
  creator_id TEXT PRIMARY KEY,
  email TEXT,
  channel_name TEXT NOT NULL,
  handle TEXT NOT NULL DEFAULT '',
  badge_tier TEXT NOT NULL DEFAULT 'none' CHECK (badge_tier IN (
    'none', 'creator', 'scholar', 'institution', 'official'
  )),
  badge_verified_at BIGINT,
  badge_verified_by TEXT,
  r2_quota_mb INT NOT NULL DEFAULT 5120,
  r2_used_mb INT NOT NULL DEFAULT 0,
  max_file_mb INT NOT NULL DEFAULT 250,
  daily_upload_cap INT NOT NULL DEFAULT 10,
  uploads_paused BOOLEAN NOT NULL DEFAULT FALSE,
  clips_paused BOOLEAN NOT NULL DEFAULT FALSE,
  active_strikes INT NOT NULL DEFAULT 0,
  total_uploads INT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_creators_tier ON ops.creator_profiles_ops(badge_tier, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ops_creators_paused ON ops.creator_profiles_ops(uploads_paused, clips_paused);

CREATE TABLE IF NOT EXISTS ops.creator_verification_apps (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  email TEXT,
  channel_name TEXT NOT NULL,
  requested_tier TEXT NOT NULL CHECK (requested_tier IN (
    'creator', 'scholar', 'institution', 'official'
  )),
  credentials_note TEXT NOT NULL,
  evidence_urls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  decision_note TEXT,
  created_at BIGINT NOT NULL,
  decided_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_ops_ver_apps_status ON ops.creator_verification_apps(status, created_at ASC);

CREATE TABLE IF NOT EXISTS ops.creator_strikes (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  action_id TEXT NOT NULL REFERENCES ops.moderation_actions(id),
  severity TEXT NOT NULL CHECK (severity IN (
    'warning', 'strike_1', 'strike_2', 'final_strike'
  )),
  reason_code TEXT NOT NULL,
  public_reason TEXT NOT NULL,
  expires_at BIGINT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'reversed')),
  issued_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_strikes_creator ON ops.creator_strikes(creator_id, status, created_at DESC);

-- 15. DISCOVERY, HOME SHELVES, CLIPS & SEARCH
CREATE TABLE IF NOT EXISTS ops.discovery_shelves (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT,
  shelf_type TEXT NOT NULL CHECK (shelf_type IN (
    'pinned_items', 'collection', 'seasonal', 'category_auto', 'verified_creators'
  )),
  item_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  locales_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  countries_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INT NOT NULL DEFAULT 0,
  starts_at BIGINT,
  ends_at BIGINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_shelves_order ON ops.discovery_shelves(is_active, sort_order ASC);

CREATE TABLE IF NOT EXISTS ops.clips_ranking_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  completion_weight DOUBLE PRECISION NOT NULL DEFAULT 0.40,
  recency_weight DOUBLE PRECISION NOT NULL DEFAULT 0.25,
  verified_boost DOUBLE PRECISION NOT NULL DEFAULT 0.20,
  language_match_weight DOUBLE PRECISION NOT NULL DEFAULT 0.15,
  diversity_decay DOUBLE PRECISION NOT NULL DEFAULT 0.30,
  max_consecutive_same_creator INT NOT NULL DEFAULT 2,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ops.clips_feed_overrides (
  clip_id TEXT PRIMARY KEY,
  title_note TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('pin', 'boost', 'suppress')),
  boost_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1.5,
  pin_position INT,
  expires_at BIGINT,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_clips_overrides_mode ON ops.clips_feed_overrides(mode, updated_at DESC);

CREATE TABLE IF NOT EXISTS ops.search_overrides (
  id TEXT PRIMARY KEY,
  query_normalized TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'all',
  action TEXT NOT NULL CHECK (action IN ('pin_top', 'suppress')),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  position INT NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_search_override_q ON ops.search_overrides(query_normalized, action);

CREATE TABLE IF NOT EXISTS ops.search_synonyms (
  id TEXT PRIMARY KEY,
  canonical_term TEXT NOT NULL UNIQUE,
  variants_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  locale TEXT NOT NULL DEFAULT 'all',
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

-- 16. BROADCASTS, RUNTIME SETTINGS & SEO
CREATE TABLE IF NOT EXISTS ops.system_broadcasts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_url TEXT,
  platforms_json JSONB NOT NULL DEFAULT '["web","android","desktop"]'::jsonb,
  locales_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  countries_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_blocking BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at BIGINT NOT NULL,
  ends_at BIGINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_broadcasts_active ON ops.system_broadcasts(is_active, starts_at DESC);

CREATE TABLE IF NOT EXISTS ops.ecosystem_runtime_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  calc_method TEXT NOT NULL DEFAULT 'karachi',
  asr_juristic TEXT NOT NULL DEFAULT 'hanafi',
  location_alerts_paused BOOLEAN NOT NULL DEFAULT FALSE,
  supporter_heading TEXT NOT NULL DEFAULT 'Keep Taffarus ad-free',
  supporter_body TEXT NOT NULL DEFAULT 'Taffarus is independent and ad-free. Voluntary support helps cover servers and archiving.',
  supporter_cta_url TEXT NOT NULL DEFAULT 'https://taffarus.com/support',
  sitemap_last_rebuilt_at BIGINT,
  sitemap_url_count INT NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ops.seo_url_rules (
  id TEXT PRIMARY KEY,
  path_pattern TEXT NOT NULL UNIQUE,
  directive TEXT NOT NULL CHECK (directive IN ('410_gone', 'noindex', 'canonical_override')),
  canonical_target TEXT,
  reason TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ops.seo_indexnow_logs (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  urls_count INT NOT NULL,
  sample_urls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  http_status INT NOT NULL,
  endpoint TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_indexnow_created ON ops.seo_indexnow_logs(created_at DESC);

-- 17. INTERNET ARCHIVE ITEM INDEX & CROSS-STORAGE MIRROR JOBS
CREATE TABLE IF NOT EXISTS ops.ia_items_index (
  identifier TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  mediatype TEXT NOT NULL DEFAULT 'audio',
  collection TEXT NOT NULL DEFAULT 'opensource_audio',
  creator TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  files_count INT NOT NULL DEFAULT 0,
  total_size_bytes BIGINT NOT NULL DEFAULT 0,
  task_status TEXT NOT NULL DEFAULT 'unknown' CHECK (task_status IN (
    'live', 'queued', 'deriving', 'error', 'unknown'
  )),
  public_url TEXT NOT NULL,
  metadata_json JSONB,
  last_synced_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_ia_items_status ON ops.ia_items_index(task_status, last_synced_at DESC);

CREATE TABLE IF NOT EXISTS ops.storage_mirror_jobs (
  id TEXT PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('ia_to_r2', 'r2_to_ia')),
  source_bucket_or_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  target_bucket_or_id TEXT NOT NULL,
  target_key TEXT NOT NULL,
  content_item_id TEXT,
  flip_active_url BOOLEAN NOT NULL DEFAULT FALSE,
  delete_source_after BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN (
    'queued', 'running', 'completed', 'failed'
  )),
  bytes_transferred BIGINT NOT NULL DEFAULT 0,
  error_message TEXT,
  workflow_instance_id TEXT,
  requested_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_mirror_jobs_created ON ops.storage_mirror_jobs(created_at DESC);
