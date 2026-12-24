/**
 * Pure Logic & State Models for the Taffarus Operations Control Plane Console
 *
 * Decoupled from React UI components for fast unit testing (`node:test`).
 */

import { AuthoritativeRuntimeConfig, DEFAULT_RUNTIME_CONFIG } from '../../services/opsRuntimeGuard';

export type OpsSection =
  | 'overview'
  | 'users'
  | 'moderation'
  | 'content'
  | 'config'
  | 'audit'
  | 'jobs';

export interface OpsActor {
  id: string;
  email: string;
  display_name: string;
  role: string;
  roles: string[];
  capabilities: string[];
}

export interface OpsUserRow {
  id: string;
  display_name: string;
  role: string;
  account_status: 'active' | 'suspended' | 'banned' | 'deleted' | string;
  is_banned: boolean;
  ban_reason?: string | null;
  session_revoked_at?: string | null;
  can_upload: boolean;
  strike_count: number;
  created_at: string;
  creator_slug?: string | null;
  is_verified?: boolean;
  is_green_tick?: boolean;
}

export interface OpsModerationItem {
  id: string;
  target_type: 'track' | 'book' | 'clip' | 'social_post' | 'comment' | 'user' | 'lyrics';
  target_id: string;
  target_title: string | null;
  uploader_id?: string | null;
  source: string;
  reason: string;
  details?: string | null;
  report_count: number;
  priority: number;
  status: 'pending' | 'claimed' | 'resolved_approved' | 'resolved_takedown' | 'resolved_banned' | 'escalated';
  claimed_by?: string | null;
  lease_expires_at?: string | null;
  resolution_reason?: string | null;
  version_token: number;
  created_at: string;
}

export interface OpsContentRow {
  id: string;
  title: string;
  content_type: 'track' | 'book' | 'clip' | 'social_post';
  created_at: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
  delete_reason?: string | null;
}

export interface OpsDiffField {
  field: string;
  before: unknown;
  after: unknown;
}

export interface OpsAuditRow {
  id: string;
  actor_id: string;
  actor_type: string;
  actor_email?: string | null;
  actor_role?: string | null;
  capability: string;
  action: string;
  target_type: string;
  target_id: string;
  diff_fields: OpsDiffField[];
  reason: string;
  step_up_verified: boolean;
  ip_address?: string | null;
  created_at: string;
}

export interface OpsJobRow {
  id: string;
  job_type: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'dead_letter';
  priority: number;
  attempts: number;
  max_attempts: number;
  last_error?: string | null;
  created_by?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface OpsUserEventRow {
  id: string;
  event_type: string;
  severity: 'info' | 'warn' | 'critical';
  platform: string;
  app_version?: string | null;
  country?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export const MIN_OPS_REASON_LENGTH = 8;

export function validateDestructiveActionForm(input: {
  reason: string;
  requireStepUp: boolean;
  stepUpConfirmed: boolean;
}): { ok: true; cleanReason: string } | { ok: false; error: string } {
  const cleanReason = String(input.reason || '').trim();
  if (cleanReason.length < MIN_OPS_REASON_LENGTH) {
    return {
      ok: false,
      error: `Enter an audit reason of at least ${MIN_OPS_REASON_LENGTH} characters.`,
    };
  }
  if (input.requireStepUp && !input.stepUpConfirmed) {
    return {
      ok: false,
      error: 'Confirm step-up verification before executing this destructive action.',
    };
  }
  return { ok: true, cleanReason };
}

export function computeClientFieldDiff(
  beforeObj: Record<string, unknown>,
  afterObj: Record<string, unknown>
): OpsDiffField[] {
  const keys = Array.from(new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)])).sort();
  const out: OpsDiffField[] = [];
  for (const k of keys) {
    const prev = beforeObj[k] === undefined ? null : beforeObj[k];
    const next = afterObj[k] === undefined ? null : afterObj[k];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      out.push({ field: k, before: prev, after: next });
    }
  }
  return out;
}

export function formatDiffValue(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.length > 72 ? `${val.slice(0, 69)}...` : val;
  try {
    const s = JSON.stringify(val);
    return s.length > 72 ? `${s.slice(0, 69)}...` : s;
  } catch {
    return String(val);
  }
}

export function formatCompactNumber(n: number | undefined | null): string {
  const val = Number(n ?? 0);
  if (!Number.isFinite(val)) return '0';
  return new Intl.NumberFormat('en-US').format(val);
}

/**
 * Localhost-only preview fixture enabled strictly via `?opsPreview=1` on localhost/127.0.0.1
 * for deterministic UI verification without exposing production bypasses.
 */
export function isLocalOpsPreviewRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (!isLocal) return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('opsPreview') === '1';
}

export function createOpsPreviewState() {
  const now = new Date().toISOString();
  const actor: OpsActor = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'ops@taffarus.com',
    display_name: 'Platform Operations',
    role: 'super_admin',
    roles: ['super_admin'],
    capabilities: ['*'],
  };
  const counters: Record<string, number> = {
    users_total: 142810,
    creators_total: 1842,
    creators_verified: 416,
    users_banned: 29,
    tracks_live: 38914,
    books_live: 2410,
    clips_live: 11205,
    social_posts_live: 942,
    moderation_pending: 3,
    jobs_pending: 2,
    jobs_failed: 1,
    soft_deleted_items: 2,
  };
  const users: OpsUserRow[] = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      display_name: 'Qari Abdul Rahman Al-Sudais Archive',
      role: 'creator',
      account_status: 'active',
      is_banned: false,
      can_upload: true,
      strike_count: 0,
      created_at: '2026-12-20T09:15:00Z',
      creator_slug: 'qari-sudais-archive',
      is_verified: true,
      is_green_tick: true,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      display_name: 'Tariq Mahmood',
      role: 'creator',
      account_status: 'active',
      is_banned: false,
      can_upload: true,
      strike_count: 1,
      created_at: '2026-12-21T14:40:00Z',
      creator_slug: 'tariq-mahmood',
      is_verified: false,
      is_green_tick: false,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      display_name: 'Spam Bot Account 402',
      role: 'listener',
      account_status: 'suspended',
      is_banned: true,
      ban_reason: 'Automated spam comments across Surah Al-Kahf tracks',
      session_revoked_at: '2026-12-22T18:22:00Z',
      can_upload: false,
      strike_count: 3,
      created_at: '2026-12-22T12:00:00Z',
      creator_slug: null,
      is_verified: false,
      is_green_tick: false,
    },
  ];
  const moderation: OpsModerationItem[] = [
    {
      id: '44444444-4444-4444-8444-444444444441',
      target_type: 'track',
      target_id: '55555555-5555-4555-8555-555555555501',
      target_title: 'Unverified Lecture Clip — Audio Quality & Attribution',
      source: 'threshold_quarantine',
      reason: 'Incorrect scholar attribution reported by 4 listeners',
      report_count: 4,
      priority: 90,
      status: 'pending',
      version_token: 1,
      created_at: '2026-12-23T07:10:00Z',
    },
    {
      id: '44444444-4444-4444-8444-444444444442',
      target_type: 'clip',
      target_id: '55555555-5555-4555-8555-555555555502',
      target_title: 'Lamhat Short #8812 — Background Music Detected',
      source: 'auto_scanner',
      reason: 'Audio classifier flagged background instrumentation',
      report_count: 1,
      priority: 75,
      status: 'pending',
      version_token: 1,
      created_at: '2026-12-23T06:45:00Z',
    },
  ];
  const content: OpsContentRow[] = [
    {
      id: '55555555-5555-4555-8555-555555555501',
      title: 'Surah Al-Mulk — Complete Tilawah (Hafs)',
      content_type: 'track',
      created_at: '2026-12-22T11:30:00Z',
      deleted_at: null,
    },
    {
      id: '55555555-5555-4555-8555-555555555503',
      title: 'Riyad-us-Saliheen — Chapter 1 Commentary',
      content_type: 'track',
      created_at: '2026-12-21T08:15:00Z',
      deleted_at: null,
    },
    {
      id: '55555555-5555-4555-8555-555555555504',
      title: 'Duplicate Upload — Naat Shareef (Soft-Deleted)',
      content_type: 'track',
      created_at: '2026-12-19T16:20:00Z',
      deleted_at: '2026-12-22T19:00:00Z',
      deleted_by: 'ops@taffarus.com',
      delete_reason: 'Duplicate audio hash already published under official reciter',
    },
  ];
  const config: AuthoritativeRuntimeConfig = {
    ...DEFAULT_RUNTIME_CONFIG,
    announcement_banner: '100% Free · Zero Ads · Verified Ahl-us-Sunnah Audio, Quran & Books',
    min_supported_version_web: '1.0.20',
    min_supported_version_android: '1.0.25',
    min_supported_version_tauri: '1.0.25',
    version: 14,
    updated_at: now,
  };
  const auditLogs: OpsAuditRow[] = [
    {
      id: '66666666-6666-4666-8666-666666666601',
      actor_id: actor.id,
      actor_type: 'admin',
      actor_email: actor.email,
      actor_role: 'super_admin',
      capability: 'users.ban',
      action: 'users.suspend',
      target_type: 'user',
      target_id: '33333333-3333-4333-8333-333333333333',
      diff_fields: [
        { field: 'account_status', before: 'active', after: 'suspended' },
        { field: 'is_banned', before: false, after: true },
        { field: 'can_upload', before: true, after: false },
      ],
      reason: 'Automated spam comments across Surah Al-Kahf tracks',
      step_up_verified: true,
      ip_address: '198.51.100.42',
      created_at: '2026-12-22T18:22:00Z',
    },
  ];
  const jobs: OpsJobRow[] = [
    {
      id: '77777777-7777-4777-8777-777777777701',
      job_type: 'revoke_user_sessions',
      payload: { user_id: '33333333-3333-4333-8333-333333333333' },
      status: 'completed',
      priority: 95,
      attempts: 1,
      max_attempts: 5,
      created_by: actor.id,
      created_at: '2026-12-22T18:22:01Z',
      completed_at: '2026-12-22T18:22:03Z',
    },
    {
      id: '77777777-7777-4777-8777-777777777702',
      job_type: 'asset_cleanup',
      payload: { target_type: 'track', target_id: '55555555-5555-4555-8555-555555555504' },
      status: 'failed',
      priority: 75,
      attempts: 2,
      max_attempts: 5,
      last_error: 'Transient R2 timeout during edge cache invalidation',
      created_by: actor.id,
      created_at: '2026-12-22T19:00:02Z',
      completed_at: null,
    },
  ];
  const userEvents: Record<string, OpsUserEventRow[]> = {
    '22222222-2222-4222-8222-222222222222': [
      {
        id: '88888888-8888-4888-8888-888888888801',
        event_type: 'upload.committed',
        severity: 'info',
        platform: 'web',
        app_version: '1.0.32',
        country: 'PK',
        created_at: '2026-12-23T05:12:00Z',
      },
      {
        id: '88888888-8888-4888-8888-888888888802',
        event_type: 'moderation.warning_issued',
        severity: 'warn',
        platform: 'web',
        app_version: '1.0.32',
        country: 'PK',
        created_at: '2026-12-21T19:04:00Z',
      },
    ],
  };

  return { actor, counters, users, moderation, content, config, auditLogs, jobs, userEvents };
}
