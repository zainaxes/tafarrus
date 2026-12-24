/**
 * Taffarus Unified Control-Plane Policy Enforcement Point (PEP) & Immutable Audit Engine
 *
 * Enforces all 7 control-plane pillars on the server:
 *  1. Fail-closed authentication & RBAC with granular capabilities (never trusts UI or client headers)
 *  2. Role hierarchy normalization (super_admin satisfies admin; checks admin's own ban/revocation)
 *  3. Step-up re-authentication & mandatory reason strings on destructive actions
 *  4. Append-only immutable audit logs with field-level before/after diffs
 *  5. Platform user action stream (`platform_user_events`)
 *  6. Keyset cursor encoding/decoding (zero OFFSET pagination)
 *  7. Constant-time secret comparisons & idempotency key guards
 */

import {
  UUID_RE,
  buildAuthHeaders,
  extractBearerToken,
  getSupabaseConfig,
  v1Json,
} from './authMiddleware.js';
import { withAeonClient } from './aeonClient.js';
import { getClientIp } from './rateLimit.js';

export const ROLE_CAPABILITIES = Object.freeze({
  super_admin: ['*'],
  admin: [
    'ops.overview',
    'users.read',
    'users.ban',
    'users.verify',
    'users.force_logout',
    'content.read',
    'content.takedown',
    'content.restore',
    'moderation.read',
    'moderation.claim',
    'moderation.resolve',
    'config.read',
    'config.write',
    'config.killswitch',
    'notifications.broadcast',
    'ml.tune',
    'audit.read',
    'jobs.read',
    'jobs.manage',
    'realtime.evict',
  ],
  moderator: [
    'ops.overview',
    'users.read',
    'users.ban',
    'users.force_logout',
    'content.read',
    'content.takedown',
    'content.restore',
    'moderation.read',
    'moderation.claim',
    'moderation.resolve',
    'audit.read',
  ],
  scholar_reviewer: ['corpus.review'],
  mufti: ['corpus.review', 'corpus.approve'],
  publisher: ['corpus.publish'],
  finance_ops: ['ops.overview', 'billing.read', 'billing.payout_run', 'audit.read'],
  ml_ops: ['ops.overview', 'ml.tune', 'audit.read'],
  support_agent: ['ops.overview', 'users.read', 'content.read', 'audit.read'],
});

export const DESTRUCTIVE_CAPABILITIES = new Set([
  'users.ban',
  'users.role_grant',
  'users.impersonate',
  'content.takedown',
  'config.killswitch',
  'billing.payout_run',
  'realtime.evict',
]);

export const MIN_REASON_LENGTH = 8;
export const STEP_UP_MAX_AGE_SECONDS = 30 * 60; // 30 minutes

/**
 * Constant-time string comparison (prevents timing leaks on webhook/service secrets).
 */
export function timingSafeEqualStr(a, b) {
  const s1 = String(a ?? '');
  const s2 = String(b ?? '');
  const len = Math.max(s1.length, s2.length);
  let diff = s1.length ^ s2.length;
  for (let i = 0; i < len; i++) {
    diff |= (s1.charCodeAt(i) || 0) ^ (s2.charCodeAt(i) || 0);
  }
  return diff === 0 && s1.length > 0;
}

/**
 * Normalizes role checks so `super_admin` satisfies `admin` requirements.
 */
export function roleSatisfies(actualRole, allowedRoles) {
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  const r = String(actualRole || '').trim().toLowerCase();
  if (!r) return false;
  if (r === 'super_admin') return true;
  return allowedRoles.map((x) => String(x).toLowerCase()).includes(r);
}

/**
 * Resolves full capability set from primary role + assigned ops_user_roles.
 */
export function resolveCapabilities(primaryRole, extraRoles = [], extraCaps = []) {
  const caps = new Set();
  const allRoles = [primaryRole, ...(Array.isArray(extraRoles) ? extraRoles : [])]
    .map((r) => String(r || '').trim().toLowerCase())
    .filter(Boolean);

  for (const role of allRoles) {
    const list = ROLE_CAPABILITIES[role];
    if (Array.isArray(list)) {
      for (const c of list) caps.add(c);
    }
  }
  for (const c of Array.isArray(extraCaps) ? extraCaps : []) {
    if (typeof c === 'string' && c.trim()) caps.add(c.trim());
  }
  return caps;
}

export function hasCapability(capabilities, requiredCapability) {
  if (!requiredCapability) return true;
  if (!capabilities) return false;
  if (capabilities instanceof Set) {
    return capabilities.has('*') || capabilities.has(requiredCapability);
  }
  if (Array.isArray(capabilities)) {
    return capabilities.includes('*') || capabilities.includes(requiredCapability);
  }
  return false;
}

/**
 * Parses JWT payload without trusting signature (signature is verified via Supabase Auth).
 * Used strictly for checking `iat` freshness & session revocation timestamps.
 */
export function parseJwtClaims(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Evaluates whether a user profile is suspended/banned or its session has been revoked.
 */
export function evaluateAccountAccess(profile, jwtClaims = null) {
  if (!profile || typeof profile !== 'object') {
    return { allowed: true };
  }
  const status = String(profile.account_status || 'active').toLowerCase();
  if (profile.is_banned === true || status === 'banned' || status === 'suspended') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      status: 403,
      message: profile.ban_reason
        ? `Account suspended: ${profile.ban_reason}`
        : 'Account has been suspended by Taffarus operations.',
    };
  }
  if (profile.deleted_at) {
    return {
      allowed: false,
      code: 'ACCOUNT_DELETED',
      status: 403,
      message: 'Account has been deleted.',
    };
  }
  if (profile.session_revoked_at && jwtClaims?.iat) {
    const revokedMs = Date.parse(String(profile.session_revoked_at));
    const issuedMs = Number(jwtClaims.iat) * 1000;
    if (Number.isFinite(revokedMs) && Number.isFinite(issuedMs) && issuedMs < revokedMs) {
      return {
        allowed: false,
        code: 'SESSION_REVOKED',
        status: 401,
        message: 'Session was revoked. Please sign in again.',
      };
    }
  }
  return { allowed: true };
}

/**
 * Validates step-up re-authentication & mandatory reason string for destructive mutations.
 */
export function validateDestructiveGuard({
  capability,
  requireStepUp = false,
  requireReason = false,
  reason = '',
  stepUpHeader = '',
  jwtClaims = null,
  nowSec = Math.floor(Date.now() / 1000),
}) {
  const isDestructive = requireStepUp || DESTRUCTIVE_CAPABILITIES.has(capability);
  const mustHaveReason = requireReason || isDestructive;

  const cleanReason = String(reason || '').trim();
  if (mustHaveReason && cleanReason.length < MIN_REASON_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: 'REASON_REQUIRED',
      error: `A descriptive reason (at least ${MIN_REASON_LENGTH} characters) is required for this action.`,
    };
  }

  if (isDestructive) {
    const confirmed = String(stepUpHeader || '').trim().toLowerCase() === 'confirmed';
    const authTime = Number(jwtClaims?.auth_time || jwtClaims?.iat || 0);
    const sessionAge = authTime > 0 ? nowSec - authTime : Number.POSITIVE_INFINITY;
    const freshSession = Number.isFinite(sessionAge) && sessionAge <= STEP_UP_MAX_AGE_SECONDS;
    if (!confirmed && !freshSession) {
      return {
        ok: false,
        status: 428,
        code: 'STEP_UP_REQUIRED',
        error: 'Step-up re-authentication or explicit confirmation is required for destructive operations.',
      };
    }
    return { ok: true, reason: cleanReason, stepUpVerified: true };
  }

  return { ok: true, reason: cleanReason, stepUpVerified: false };
}

/**
 * Computes deterministic field-level before/after diff for immutable audit logs.
 */
export function computeFieldDiff(beforeObj, afterObj) {
  const before = beforeObj && typeof beforeObj === 'object' ? beforeObj : {};
  const after = afterObj && typeof afterObj === 'object' ? afterObj : {};
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  const changes = [];
  for (const key of keys) {
    const prev = before[key] === undefined ? null : before[key];
    const next = after[key] === undefined ? null : after[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      changes.push({ field: key, before: prev, after: next });
    }
  }
  return changes;
}

/**
 * Keyset pagination cursor helpers (`created_at|id`), replacing OFFSET everywhere.
 */
export function encodeKeysetCursor(createdAt, id) {
  if (!createdAt || !id) return null;
  const raw = `${String(createdAt)}|${String(id)}`;
  if (typeof btoa === 'function') {
    return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return Buffer.from(raw, 'utf8').toString('base64url');
}

export function decodeKeysetCursor(cursor) {
  if (!cursor || typeof cursor !== 'string') return null;
  try {
    const norm = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const raw =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const sep = raw.lastIndexOf('|');
    if (sep <= 0) return null;
    const createdAt = raw.slice(0, sep);
    const id = raw.slice(sep + 1);
    if (!Number.isFinite(Date.parse(createdAt)) || !id || id.length > 128) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function getSuperAdminEmails(env) {
  return String(env?.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Single Server-Side Policy Enforcement Point (PEP) for all Control Plane routes.
 * Fails closed on any auth, DB, ban, capability, or step-up violation.
 */
export async function enforceOpsPolicy(
  request,
  env,
  {
    capability = 'ops.overview',
    requireStepUp = false,
    requireReason = false,
    reason = '',
  } = {}
) {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: v1Json(request, { ok: false, error: 'Missing Bearer token' }, 401),
    };
  }

  const { url, serviceKey, anonKey } = getSupabaseConfig(env);
  const apiKey = serviceKey || anonKey;
  if (!apiKey) {
    return {
      ok: false,
      response: v1Json(request, { ok: false, error: 'Control plane auth unavailable (fail-closed)' }, 503),
    };
  }

  let authUser = null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: { apikey: apiKey, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return {
        ok: false,
        response: v1Json(request, { ok: false, error: 'Invalid or expired admin session' }, 401),
      };
    }
    authUser = await res.json();
  } catch {
    return {
      ok: false,
      response: v1Json(request, { ok: false, error: 'Identity provider unreachable (fail-closed)' }, 503),
    };
  }

  if (!authUser?.id || !UUID_RE.test(authUser.id)) {
    return {
      ok: false,
      response: v1Json(request, { ok: false, error: 'Invalid authenticated identity' }, 401),
    };
  }

  const email = String(authUser.email || '').trim().toLowerCase();
  const jwtClaims = parseJwtClaims(token);

  // Authoritative policy lookup from YugabyteDB Aeon — fail closed on DB failure!
  let profile = null;
  let assignedRoles = [];
  let dbCapabilities = [];
  try {
    const policyData = await withAeonClient(env, async (client) => {
      const pRes = await client.query(
        `SELECT id, display_name, role, account_status, is_banned, ban_reason, session_revoked_at, deleted_at
         FROM public.user_profiles
         WHERE id = $1
         LIMIT 1`,
        [authUser.id]
      );
      let roles = [];
      let caps = [];
      try {
        const rRes = await client.query(
          `SELECT ur.role_key, rc.capability
           FROM public.ops_user_roles ur
           LEFT JOIN public.ops_role_capabilities rc ON rc.role_key = ur.role_key
           WHERE ur.user_id = $1
             AND ur.revoked_at IS NULL
             AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
          [authUser.id]
        );
        roles = Array.from(new Set(rRes.rows.map((r) => r.role_key).filter(Boolean)));
        caps = Array.from(new Set(rRes.rows.map((r) => r.capability).filter(Boolean)));
      } catch {
        // ops_user_roles may not be migrated yet; fall back strictly to user_profiles.role
      }
      return { profile: pRes.rows[0] || null, roles, caps };
    });
    profile = policyData.profile;
    assignedRoles = policyData.roles;
    dbCapabilities = policyData.caps;
  } catch {
    return {
      ok: false,
      response: v1Json(
        request,
        { ok: false, error: 'Policy store unavailable — failing closed' },
        503
      ),
    };
  }

  // Always check admin's own suspension / revocation status
  const accessCheck = evaluateAccountAccess(profile, jwtClaims);
  if (!accessCheck.allowed) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ ok: false, code: accessCheck.code, error: accessCheck.message }),
        { status: accessCheck.status, headers: buildAuthHeaders(request) }
      ),
    };
  }

  // Resolve primary role: DB role + optional SUPER_ADMIN_EMAILS bootstrap
  const envSuperAdmins = getSuperAdminEmails(env);
  let primaryRole = String(profile?.role || 'listener').toLowerCase();
  if (email && envSuperAdmins.includes(email)) {
    primaryRole = 'super_admin';
  }

  const capabilities = resolveCapabilities(primaryRole, assignedRoles, dbCapabilities);
  if (!hasCapability(capabilities, capability)) {
    return {
      ok: false,
      response: v1Json(
        request,
        { ok: false, error: `Forbidden: missing capability "${capability}"` },
        403
      ),
    };
  }

  const guard = validateDestructiveGuard({
    capability,
    requireStepUp,
    requireReason,
    reason,
    stepUpHeader: request.headers.get('X-Ops-Step-Up') || '',
    jwtClaims,
  });
  if (!guard.ok) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ ok: false, code: guard.code, error: guard.error }),
        { status: guard.status, headers: buildAuthHeaders(request) }
      ),
    };
  }

  return {
    ok: true,
    actor: {
      id: authUser.id,
      email,
      displayName: profile?.display_name || authUser.user_metadata?.display_name || email,
      role: primaryRole,
      roles: Array.from(new Set([primaryRole, ...assignedRoles])),
      capabilities: Array.from(capabilities),
      stepUpVerified: guard.stepUpVerified,
      ip: getClientIp(request),
      userAgent: String(request.headers.get('User-Agent') || '').slice(0, 240),
      authMethod: 'supabase_jwt',
    },
    reason: guard.reason,
    idempotencyKey: String(request.headers.get('Idempotency-Key') || '').trim().slice(0, 128) || null,
  };
}

/**
 * Writes an append-only immutable record to `ops_audit_logs`.
 */
export async function writeOpsAuditLog(
  env,
  {
    actor,
    actorType = 'admin',
    capability,
    action,
    targetType,
    targetId,
    beforeState = null,
    afterState = null,
    reason = '',
    idempotencyKey = null,
  }
) {
  const diffFields = computeFieldDiff(beforeState, afterState);
  try {
    await withAeonClient(env, async (client) => {
      await client.query(
        `INSERT INTO public.ops_audit_logs
          (actor_id, actor_type, actor_email, actor_role, capability, action,
           target_type, target_id, before_state, after_state, diff_fields,
           reason, step_up_verified, idempotency_key, ip_address, user_agent, auth_method)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb,
           $12, $13, $14, $15, $16, $17)`,
        [
          String(actor?.id || 'system'),
          actorType,
          actor?.email || null,
          actor?.role || actorType,
          String(capability || action),
          String(action),
          String(targetType),
          String(targetId),
          beforeState ? JSON.stringify(beforeState) : null,
          afterState ? JSON.stringify(afterState) : null,
          JSON.stringify(diffFields),
          String(reason || ''),
          Boolean(actor?.stepUpVerified),
          idempotencyKey || null,
          actor?.ip || null,
          actor?.userAgent || null,
          actor?.authMethod || 'jwt',
        ]
      );
    });
    return { ok: true, diffFields };
  } catch (err) {
    return { ok: false, error: err?.message || 'Audit log write failed', diffFields };
  }
}

/**
 * Records a user-plane action into `platform_user_events` (non-blocking, best-effort).
 */
export async function recordPlatformEvent(
  env,
  {
    userId,
    eventType,
    severity = 'info',
    targetType = null,
    targetId = null,
    platform = 'web',
    appVersion = null,
    country = null,
    ipHash = null,
    metadata = {},
  }
) {
  if (!userId || !UUID_RE.test(String(userId))) return;
  try {
    await withAeonClient(env, async (client) => {
      await client.query(
        `INSERT INTO public.platform_user_events
          (user_id, event_type, severity, target_type, target_id, platform, app_version, country, ip_hash, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
        [
          String(userId),
          String(eventType),
          ['info', 'warn', 'critical'].includes(severity) ? severity : 'info',
          targetType ? String(targetType) : null,
          targetId ? String(targetId) : null,
          String(platform || 'web').slice(0, 32),
          appVersion ? String(appVersion).slice(0, 32) : null,
          country ? String(country).slice(0, 8) : null,
          ipHash ? String(ipHash).slice(0, 64) : null,
          JSON.stringify(metadata || {}),
        ]
      );
    });
  } catch {
    // Never break data-plane latency if event table is migrating
  }
}

/**
 * Enqueues a durable asynchronous control-plane job in `ops_jobs`.
 */
export async function enqueueOpsJob(
  env,
  { jobType, payload = {}, priority = 50, idempotencyKey = null, createdBy = 'system', runAfterIso = null }
) {
  return withAeonClient(env, async (client) => {
    const res = await client.query(
      `INSERT INTO public.ops_jobs (job_type, payload, priority, idempotency_key, created_by, run_after)
       VALUES ($1, $2::jsonb, $3, $4, $5, COALESCE($6::timestamptz, NOW()))
       ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
       DO UPDATE SET payload = public.ops_jobs.payload
       RETURNING id, job_type, status, created_at`,
      [
        String(jobType),
        JSON.stringify(payload || {}),
        Math.max(1, Math.min(100, Number(priority) || 50)),
        idempotencyKey || null,
        String(createdBy || 'system'),
        runAfterIso,
      ]
    );
    return res.rows[0] || null;
  });
}

/**
 * Checks or stores an idempotent response in `ops_idempotency_keys`.
 */
export async function checkIdempotencyKey(env, key, actorId, route) {
  if (!key) return null;
  try {
    return await withAeonClient(env, async (client) => {
      const res = await client.query(
        `SELECT response_status, response_body
         FROM public.ops_idempotency_keys
         WHERE key = $1 AND actor_id = $2 AND route = $3 AND expires_at > NOW()
         LIMIT 1`,
        [key, String(actorId), String(route)]
      );
      return res.rows[0] || null;
    });
  } catch {
    return null;
  }
}

export async function saveIdempotencyKey(env, key, actorId, route, status, body) {
  if (!key) return;
  try {
    await withAeonClient(env, async (client) => {
      await client.query(
        `INSERT INTO public.ops_idempotency_keys (key, actor_id, route, response_status, response_body)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [key, String(actorId), String(route), Number(status) || 200, JSON.stringify(body ?? {})]
      );
    });
  } catch {
    // Non-fatal
  }
}
