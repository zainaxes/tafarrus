/**
 * Taffarus Unified Operations Control Plane API (`/api/ops/*`)
 *
 * Engineered for 1 to 1,000,000+ users:
 *  - Every route passes through the single fail-closed PEP (`enforceOpsPolicy`)
 *  - Zero live COUNT(*) / SUM(*) on hot user/content tables (reads `ops_platform_counters`)
 *  - Keyset pagination (`created_at|id`) everywhere — zero OFFSET scans
 *  - `FOR UPDATE SKIP LOCKED` for moderation queue claiming & durable `ops_jobs` workers
 *  - Soft-delete tombstones (`deleted_at`) + restore + durable asset cleanup jobs
 *  - Append-only `ops_audit_logs` with field-level before/after diffs on every mutation
 */

import { UUID_RE, buildAuthHeaders, getSupabaseConfig, v1Json } from '../authMiddleware.js';
import { withAeonClient } from '../aeonClient.js';
import {
  checkIdempotencyKey,
  decodeKeysetCursor,
  encodeKeysetCursor,
  enforceOpsPolicy,
  enqueueOpsJob,
  recordPlatformEvent,
  saveIdempotencyKey,
  writeOpsAuditLog,
} from '../opsPolicy.js';

const TEXT_ID_RE = /^[A-Za-z0-9_-]{3,80}$/;

const CONTENT_TABLE_META = Object.freeze({
  track: { table: 'tracks', idType: 'uuid', titleExpr: 'title' },
  book: { table: 'books', idType: 'uuid', titleExpr: 'title' },
  clip: {
    table: 'lamhat_clips',
    idType: 'uuid',
    titleExpr: "COALESCE(caption_preview, 'Clip ' || left(id::text, 8)) AS title",
  },
  social_post: { table: 'social_posts', idType: 'text', titleExpr: 'title' },
});

const OPS_ROLE_KEYS = new Set([
  'super_admin',
  'admin',
  'moderator',
  'scholar_reviewer',
  'mufti',
  'publisher',
  'finance_ops',
  'ml_ops',
  'support_agent',
]);

function isValidContentId(meta, id) {
  if (!meta || !id) return false;
  return meta.idType === 'text' ? TEXT_ID_RE.test(String(id)) : UUID_RE.test(String(id));
}

const DEFAULT_SYSTEM_CONFIG = Object.freeze({
  id: 'global',
  maintenance_mode: false,
  maintenance_message: 'Taffarus is undergoing scheduled maintenance. Please check back shortly.',
  signups_enabled: true,
  uploads_enabled: true,
  comments_enabled: true,
  announcement_banner: '100% Free · Zero Ads · Verified Ahl-us-Sunnah & Halal Audio/Video',
  seasonal_theme: 'emerald',
  min_supported_version_web: '1.0.0',
  min_supported_version_android: '1.0.0',
  min_supported_version_tauri: '1.0.0',
  force_update_url: 'https://taffarus.com/download',
  feature_flags: {},
  version: 1,
});

function parseLimit(raw, def = 25, max = 100) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(max, Math.max(1, Math.floor(n)));
}

/**
 * Loads authoritative runtime config (KV 30s cache -> Aeon `ops_system_config` -> safe default).
 */
export async function loadAuthoritativeRuntimeConfig(env) {
  const kvKey = 'ops:system_config:v1';
  if (env?.SEARCH_KV?.get) {
    try {
      const cached = await env.SEARCH_KV.get(kvKey, 'json');
      if (cached && typeof cached === 'object') return { ...DEFAULT_SYSTEM_CONFIG, ...cached };
    } catch {
      // fall through to DB
    }
  }

  try {
    const row = await withAeonClient(env, async (client) => {
      const res = await client.query(
        `SELECT id, maintenance_mode, maintenance_message, signups_enabled, uploads_enabled,
                comments_enabled, announcement_banner, seasonal_theme,
                min_supported_version_web, min_supported_version_android,
                min_supported_version_tauri, force_update_url, feature_flags,
                version, updated_by, updated_at
         FROM public.ops_system_config
         WHERE id = 'global'
         LIMIT 1`
      );
      return res.rows[0] || null;
    });
    const merged = row ? { ...DEFAULT_SYSTEM_CONFIG, ...row } : { ...DEFAULT_SYSTEM_CONFIG };
    if (env?.SEARCH_KV?.put) {
      await env.SEARCH_KV.put(kvKey, JSON.stringify(merged), { expirationTtl: 30 }).catch(() => {});
    }
    return merged;
  } catch {
    return { ...DEFAULT_SYSTEM_CONFIG };
  }
}

/**
 * Evicts a user's live WebSocket sessions in USER_CONNECT_DO and revokes Supabase Auth tokens.
 */
async function executeRevokeUserSessions(env, userId) {
  if (!UUID_RE.test(String(userId || ''))) return { skipped: true };
  const results = { supabase_signout: false, do_evicted: false };

  // 1. Revoke Supabase Auth refresh tokens & set ban/unban state via Admin API
  const { url, serviceKey } = getSupabaseConfig(env);
  if (serviceKey) {
    try {
      const r = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}/logout`, {
        method: 'POST',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      });
      results.supabase_signout = r.ok;
    } catch {
      // non-fatal; session_revoked_at in Aeon already blocks JWTs at requireAuth
    }
  }

  // 2. Evict active Durable Object sockets if bound
  if (env?.USER_CONNECT_DO) {
    try {
      const doId = env.USER_CONNECT_DO.idFromName(userId);
      const stub = env.USER_CONNECT_DO.get(doId);
      const evictRes = await stub.fetch(new Request('https://connect.internal/evict', { method: 'POST' }));
      results.do_evicted = evictRes.ok || evictRes.status === 404;
    } catch {
      results.do_evicted = false;
    }
  }
  return results;
}

/**
 * Durable async job drainer using `FOR UPDATE SKIP LOCKED` (called by cron & Ops drain endpoint).
 */
export async function drainOpsJobs(env, maxJobs = 20) {
  const workerId = `worker:${crypto.randomUUID().slice(0, 8)}`;
  const limit = Math.max(1, Math.min(50, Number(maxJobs) || 20));
  let claimed = [];

  try {
    claimed = await withAeonClient(env, async (client) => {
      await client.query('BEGIN');
      try {
        const res = await client.query(
          `SELECT id, job_type, payload, attempts, max_attempts
           FROM public.ops_jobs
           WHERE status IN ('pending', 'failed')
             AND attempts < max_attempts
             AND run_after <= NOW()
           ORDER BY priority DESC, run_after ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED`,
          [limit]
        );
        const ids = res.rows.map((r) => r.id);
        if (ids.length > 0) {
          await client.query(
            `UPDATE public.ops_jobs
             SET status = 'running', attempts = attempts + 1, locked_by = $1, locked_at = NOW()
             WHERE id = ANY($2::uuid[])`,
            [workerId, ids]
          );
        }
        await client.query('COMMIT');
        return res.rows;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    });
  } catch (err) {
    return { ok: false, processed: 0, error: err?.message || 'Unable to claim ops_jobs' };
  }

  let completed = 0;
  let failed = 0;

  for (const job of claimed) {
    try {
      const payload = job.payload && typeof job.payload === 'object' ? job.payload : {};
      if (job.job_type === 'revoke_user_sessions') {
        await executeRevokeUserSessions(env, payload.user_id);
      } else if (job.job_type === 'asset_cleanup') {
        if (payload.r2_hot_key && env?.LAWAIH_R2?.delete) {
          await env.LAWAIH_R2.delete(String(payload.r2_hot_key)).catch(() => {});
        }
        if (payload.main_r2_key && env?.MAIN_R2?.delete) {
          await env.MAIN_R2.delete(String(payload.main_r2_key)).catch(() => {});
        }
        if (env?.SEARCH_KV?.delete && payload.target_id) {
          await env.SEARCH_KV.delete(`item:${payload.target_type || 'track'}:${payload.target_id}`).catch(() => {});
        }
      } else if (job.job_type === 'account_asset_purge') {
        await executeRevokeUserSessions(env, payload.user_id);
        if (payload.user_id && UUID_RE.test(String(payload.user_id))) {
          const { collectAndDeleteUserR2Objects, purgeUserAeonRows } = await import('../libraryRoutes.js');
          await collectAndDeleteUserR2Objects(
            env,
            String(payload.user_id),
            Array.isArray(payload.extra_r2_keys) ? payload.extra_r2_keys : []
          ).catch(() => {});
          await purgeUserAeonRows(env, String(payload.user_id)).catch(() => {});
        }
      } else if (job.job_type === 'refresh_counters') {
        await withAeonClient(env, async (client) => {
          await client.query('SELECT public.refresh_ops_platform_counters()');
        });
      }

      await withAeonClient(env, async (client) => {
        await client.query(
          `UPDATE public.ops_jobs
           SET status = 'completed', completed_at = NOW(), last_error = NULL
           WHERE id = $1`,
          [job.id]
        );
      });
      completed += 1;
    } catch (err) {
      const nextAttempt = Number(job.attempts || 0) + 1;
      const isDead = nextAttempt >= Number(job.max_attempts || 5);
      const backoffSec = Math.min(3600, 30 * Math.pow(2, nextAttempt));
      await withAeonClient(env, async (client) => {
        await client.query(
          `UPDATE public.ops_jobs
           SET status = $2,
               last_error = $3,
               run_after = NOW() + ($4 || ' seconds')::interval
           WHERE id = $1`,
          [job.id, isDead ? 'dead_letter' : 'failed', String(err?.message || 'Job failed').slice(0, 500), String(backoffSec)]
        );
      }).catch(() => {});
      failed += 1;
    }
  }

  return { ok: true, workerId, claimed: claimed.length, completed, failed };
}

/**
 * Main dispatcher for `/api/ops/*` routes.
 */
export async function handleOpsControlPlaneRoute(request, env, pathname, url) {
  if (!pathname.startsWith('/api/ops')) return null;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildAuthHeaders(request) });
  }

  // 1. GET /api/ops/verify — Fail-closed admin session + capability check
  if (pathname === '/api/ops/verify' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'ops.overview' });
    if (!policy.ok) return policy.response;
    return v1Json(request, {
      ok: true,
      data: {
        actor: {
          id: policy.actor.id,
          email: policy.actor.email,
          display_name: policy.actor.displayName,
          role: policy.actor.role,
          roles: policy.actor.roles,
          capabilities: policy.actor.capabilities,
        },
      },
    });
  }

  // 2. GET /api/ops/overview — Precomputed counters + system config + recent audit trail
  if (pathname === '/api/ops/overview' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'ops.overview' });
    if (!policy.ok) return policy.response;

    const [config, snapshot] = await Promise.all([
      loadAuthoritativeRuntimeConfig(env),
      withAeonClient(env, async (client) => {
        const [countersRes, auditsRes] = await Promise.all([
          client.query(`SELECT counter_key, counter_value, updated_at FROM public.ops_platform_counters`),
          client.query(
            `SELECT id, actor_email, actor_role, action, target_type, target_id, reason, created_at
             FROM public.ops_audit_logs
             ORDER BY created_at DESC, id DESC
             LIMIT 10`
          ),
        ]);
        const counters = {};
        let countersUpdatedAt = null;
        for (const r of countersRes.rows) {
          counters[r.counter_key] = Number(r.counter_value || 0);
          if (!countersUpdatedAt || r.updated_at > countersUpdatedAt) countersUpdatedAt = r.updated_at;
        }
        return { counters, countersUpdatedAt, recentAudits: auditsRes.rows };
      }),
    ]);

    return v1Json(request, {
      ok: true,
      data: {
        counters: snapshot.counters,
        counters_updated_at: snapshot.countersUpdatedAt,
        system_config: config,
        recent_audits: snapshot.recentAudits,
      },
    });
  }

  // 3. GET /api/ops/users — Keyset-paginated user directory (zero OFFSET, zero FULL OUTER JOIN)
  if (pathname === '/api/ops/users' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'users.read' });
    if (!policy.ok) return policy.response;

    const limit = parseLimit(url.searchParams.get('limit'), 25, 100);
    const q = String(url.searchParams.get('q') || '').trim();
    const statusFilter = String(url.searchParams.get('status') || '').trim().toLowerCase();
    const cursor = decodeKeysetCursor(url.searchParams.get('cursor'));

    const rows = await withAeonClient(env, async (client) => {
      const conds = [];
      const params = [];

      if (q) {
        if (UUID_RE.test(q)) {
          params.push(q);
          conds.push(`u.id = $${params.length}`);
        } else {
          // Prefix search (index-friendly) instead of leading-wildcard full scans
          params.push(`${q.toLowerCase()}%`);
          conds.push(`(LOWER(COALESCE(u.display_name, '')) LIKE $${params.length} OR LOWER(COALESCE(c.slug, '')) LIKE $${params.length})`);
        }
      }
      if (statusFilter === 'suspended' || statusFilter === 'banned') {
        conds.push(`(u.is_banned = TRUE OR u.account_status IN ('suspended', 'banned'))`);
      } else if (statusFilter === 'active') {
        conds.push(`(COALESCE(u.is_banned, FALSE) = FALSE AND COALESCE(u.account_status, 'active') = 'active')`);
      } else if (statusFilter === 'deleted') {
        conds.push(`u.deleted_at IS NOT NULL`);
      }
      if (cursor) {
        params.push(cursor.createdAt, cursor.id);
        conds.push(`(u.created_at, u.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
      }

      const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      params.push(limit + 1);
      const res = await client.query(
        `SELECT u.id, u.display_name, u.role,
                COALESCE(u.account_status, 'active') AS account_status,
                COALESCE(u.is_banned, FALSE) AS is_banned,
                u.ban_reason, u.session_revoked_at,
                COALESCE(u.can_upload, TRUE) AS can_upload,
                COALESCE(u.strike_count, 0) AS strike_count,
                u.created_at,
                c.slug AS creator_slug,
                COALESCE(c.is_verified, FALSE) AS is_verified,
                COALESCE(c.is_green_tick, FALSE) AS is_green_tick
         FROM public.user_profiles u
         LEFT JOIN public.creator_profiles c ON c.id = u.id
         ${whereSql}
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT $${params.length}`,
        params
      );
      return res.rows;
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? encodeKeysetCursor(last.created_at, last.id) : null;

    return v1Json(request, { ok: true, data: page, next_cursor: nextCursor });
  }

  // 4. POST /api/ops/users/:id/action — Ban, suspend, restore, force_logout, role_grant, verify
  const userActionMatch = pathname.match(/^\/api\/ops\/users\/([^/]+)\/action$/);
  if (userActionMatch && request.method === 'POST') {
    const targetId = decodeURIComponent(userActionMatch[1]);
    if (!UUID_RE.test(targetId)) {
      return v1Json(request, { ok: false, error: 'Valid user UUID required' }, 400);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const action = String(body?.action || '').trim().toLowerCase();
    const capMap = {
      ban: 'users.ban',
      suspend: 'users.ban',
      restore: 'users.ban',
      force_logout: 'users.force_logout',
      set_role: 'users.role_grant',
      verify: 'users.verify',
      toggle_upload: 'users.ban',
    };
    const capability = capMap[action];
    if (!capability) {
      return v1Json(request, { ok: false, error: `Unsupported user action: ${action}` }, 400);
    }

    const isDestructive = ['ban', 'suspend', 'set_role', 'force_logout'].includes(action);
    const policy = await enforceOpsPolicy(request, env, {
      capability,
      requireStepUp: isDestructive,
      requireReason: true,
      reason: body?.reason || '',
    });
    if (!policy.ok) return policy.response;

    const cached = await checkIdempotencyKey(env, policy.idempotencyKey, policy.actor.id, pathname);
    if (cached) {
      return v1Json(request, { ok: true, data: cached.response_body }, cached.response_status);
    }

    const nowIso = new Date().toISOString();
    const actionOutcome = await withAeonClient(env, async (client) => {
      const bRes = await client.query(
        `SELECT id, role, account_status, is_banned, ban_reason, can_upload, session_revoked_at
         FROM public.user_profiles WHERE id = $1 LIMIT 1`,
        [targetId]
      );
      const prev = bRes.rows[0] || null;
      if (!prev) return { before: null, after: null };

      let nextPatch = {};
      if (action === 'ban' || action === 'suspend') {
        const nextStatus = action === 'ban' ? 'banned' : 'suspended';
        nextPatch = {
          account_status: nextStatus,
          is_banned: true,
          can_upload: false,
          ban_reason: policy.reason,
          session_revoked_at: nowIso,
        };
        await client.query(
          `UPDATE public.user_profiles
           SET account_status = $2, is_banned = TRUE, can_upload = FALSE,
               ban_reason = $3, banned_at = NOW(), session_revoked_at = NOW()
           WHERE id = $1`,
          [targetId, nextStatus, policy.reason]
        );
        await client.query(
          `UPDATE public.creator_profiles
           SET account_status = $2, is_banned = TRUE, can_upload = FALSE,
               ban_reason = $3, banned_at = NOW(), session_revoked_at = NOW()
           WHERE id = $1`,
          [targetId, nextStatus, policy.reason]
        ).catch(() => {});
      } else if (action === 'restore') {
        nextPatch = { account_status: 'active', is_banned: false, can_upload: true, ban_reason: null };
        await client.query(
          `UPDATE public.user_profiles
           SET account_status = 'active', is_banned = FALSE, can_upload = TRUE, ban_reason = NULL
           WHERE id = $1`,
          [targetId]
        );
        await client.query(
          `UPDATE public.creator_profiles
           SET account_status = 'active', is_banned = FALSE, can_upload = TRUE, ban_reason = NULL
           WHERE id = $1`,
          [targetId]
        ).catch(() => {});
      } else if (action === 'force_logout') {
        nextPatch = { session_revoked_at: nowIso };
        await client.query(
          `UPDATE public.user_profiles SET session_revoked_at = NOW() WHERE id = $1`,
          [targetId]
        );
      } else if (action === 'set_role') {
        const nextRole = String(body?.role || '').trim().toLowerCase();
        const allowed = ['listener', 'creator', 'support_agent', 'moderator', 'ml_ops', 'finance_ops', 'admin', 'super_admin'];
        if (!allowed.includes(nextRole)) {
          throw new Error('INVALID_ROLE');
        }
        nextPatch = { role: nextRole };
        await client.query(`UPDATE public.user_profiles SET role = $2 WHERE id = $1`, [targetId, nextRole]);
        await client.query(`UPDATE public.creator_profiles SET role = $2 WHERE id = $1`, [targetId, nextRole]).catch(() => {});
        // Sync granular ops_user_roles table so RBAC remains consistent
        await client
          .query(`UPDATE public.ops_user_roles SET revoked_at = NOW() WHERE user_id = $1 AND role_key <> $2 AND revoked_at IS NULL`, [
            targetId,
            nextRole,
          ])
          .catch(() => {});
        if (OPS_ROLE_KEYS.has(nextRole)) {
          await client
            .query(
              `INSERT INTO public.ops_user_roles (user_id, role_key, granted_by, grant_reason, revoked_at)
               VALUES ($1::uuid, $2, $3::uuid, $4, NULL)
               ON CONFLICT (user_id, role_key) DO UPDATE SET
                 granted_by = EXCLUDED.granted_by,
                 grant_reason = EXCLUDED.grant_reason,
                 revoked_at = NULL`,
              [targetId, nextRole, policy.actor.id, policy.reason]
            )
            .catch(() => {});
        }
      } else if (action === 'verify') {
        const verified = Boolean(body?.is_verified ?? true);
        nextPatch = { is_verified: verified };
        await client.query(`UPDATE public.creator_profiles SET is_verified = $2 WHERE id = $1`, [targetId, verified]).catch(() => {});
      } else if (action === 'toggle_upload') {
        const canUpload = Boolean(body?.can_upload);
        nextPatch = { can_upload: canUpload };
        await client.query(`UPDATE public.user_profiles SET can_upload = $2 WHERE id = $1`, [targetId, canUpload]);
        await client.query(`UPDATE public.creator_profiles SET can_upload = $2 WHERE id = $1`, [targetId, canUpload]).catch(() => {});
      }

      return { before: prev, after: { ...prev, ...nextPatch } };
    }).catch((err) => {
      if (err?.message === 'INVALID_ROLE') return { invalidRole: true };
      throw err;
    });

    if (actionOutcome.invalidRole) {
      return v1Json(request, { ok: false, error: 'Unsupported role specified' }, 400);
    }
    const { before, after } = actionOutcome;
    if (!before || !after) {
      return v1Json(request, { ok: false, error: 'Target user not found' }, 404);
    }

    if (['ban', 'suspend', 'force_logout'].includes(action)) {
      await enqueueOpsJob(env, {
        jobType: 'revoke_user_sessions',
        payload: { user_id: targetId, action, reason: policy.reason },
        priority: 95,
        idempotencyKey: `revoke:${targetId}:${nowIso.slice(0, 16)}`,
        createdBy: policy.actor.id,
      }).catch(() => {});
    }

    const audit = await writeOpsAuditLog(env, {
      actor: policy.actor,
      capability,
      action: `users.${action}`,
      targetType: 'user',
      targetId,
      beforeState: before,
      afterState: after,
      reason: policy.reason,
      idempotencyKey: policy.idempotencyKey,
    });

    await recordPlatformEvent(env, {
      userId: targetId,
      eventType: `ops.user.${action}`,
      severity: isDestructive ? 'critical' : 'info',
      targetType: 'user',
      targetId,
      metadata: { actor_email: policy.actor.email, reason: policy.reason },
    });

    const resultPayload = { user: after, diff: audit.diffFields };
    await saveIdempotencyKey(env, policy.idempotencyKey, policy.actor.id, pathname, 200, resultPayload);
    return v1Json(request, { ok: true, data: resultPayload });
  }

  // 5. GET /api/ops/users/:id/timeline — Keyset-paginated user events + admin actions
  const timelineMatch = pathname.match(/^\/api\/ops\/users\/([^/]+)\/timeline$/);
  if (timelineMatch && request.method === 'GET') {
    const targetId = decodeURIComponent(timelineMatch[1]);
    if (!UUID_RE.test(targetId)) {
      return v1Json(request, { ok: false, error: 'Valid user UUID required' }, 400);
    }
    const policy = await enforceOpsPolicy(request, env, { capability: 'users.read' });
    if (!policy.ok) return policy.response;

    const limit = parseLimit(url.searchParams.get('limit'), 30, 100);
    const data = await withAeonClient(env, async (client) => {
      const [eventsRes, auditsRes] = await Promise.all([
        client.query(
          `SELECT id, event_type, severity, target_type, target_id, platform, app_version, country, metadata, created_at
           FROM public.platform_user_events
           WHERE user_id = $1
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [targetId, limit]
        ),
        client.query(
          `SELECT id, actor_email, actor_role, action, reason, diff_fields, created_at
           FROM public.ops_audit_logs
           WHERE target_type = 'user' AND target_id = $1
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [targetId, limit]
        ),
      ]);
      return { events: eventsRes.rows, audits: auditsRes.rows };
    });

    return v1Json(request, { ok: true, data });
  }

  // 6. Moderation Queue (GET list, POST claim via FOR UPDATE SKIP LOCKED, POST resolve with version_token)
  if (pathname === '/api/ops/moderation' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'moderation.read' });
    if (!policy.ok) return policy.response;

    const limit = parseLimit(url.searchParams.get('limit'), 25, 100);
    const status = String(url.searchParams.get('status') || 'open').toLowerCase();
    const cursor = decodeKeysetCursor(url.searchParams.get('cursor'));

    const rows = await withAeonClient(env, async (client) => {
      const conds = [];
      const params = [];
      if (status === 'open') {
        conds.push(`status IN ('pending', 'claimed', 'escalated')`);
      } else if (status !== 'all') {
        params.push(status);
        conds.push(`status = $${params.length}`);
      }
      if (cursor) {
        params.push(cursor.createdAt, cursor.id);
        conds.push(`(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
      }
      const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      params.push(limit + 1);
      const res = await client.query(
        `SELECT id, target_type, target_id, target_title, uploader_id, source, reason, details,
                report_count, priority, status, claimed_by, claimed_at, lease_expires_at,
                resolved_by, resolved_at, resolution_reason, version_token, created_at
         FROM public.ops_moderation_queue
         ${whereSql}
         ORDER BY priority DESC, created_at DESC, id DESC
         LIMIT $${params.length}`,
        params
      );
      return res.rows;
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return v1Json(request, {
      ok: true,
      data: page,
      next_cursor: hasMore && last ? encodeKeysetCursor(last.created_at, last.id) : null,
    });
  }

  if (pathname === '/api/ops/moderation/claim' && request.method === 'POST') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'moderation.claim' });
    if (!policy.ok) return policy.response;

    const claimedItem = await withAeonClient(env, async (client) => {
      await client.query('BEGIN');
      try {
        const res = await client.query(
          `SELECT id, version_token
           FROM public.ops_moderation_queue
           WHERE status = 'pending'
              OR (status = 'claimed' AND lease_expires_at < NOW())
           ORDER BY priority DESC, created_at ASC
           LIMIT 1
           FOR UPDATE SKIP LOCKED`
        );
        const row = res.rows[0];
        if (!row) {
          await client.query('COMMIT');
          return null;
        }
        const upd = await client.query(
          `UPDATE public.ops_moderation_queue
           SET status = 'claimed',
               claimed_by = $2::uuid,
               claimed_at = NOW(),
               lease_expires_at = NOW() + INTERVAL '15 minutes',
               version_token = version_token + 1,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [row.id, policy.actor.id]
        );
        await client.query('COMMIT');
        return upd.rows[0] || null;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    });

    return v1Json(request, { ok: true, data: claimedItem });
  }

  const modResolveMatch = pathname.match(/^\/api\/ops\/moderation\/([^/]+)\/resolve$/);
  if (modResolveMatch && request.method === 'POST') {
    const queueId = decodeURIComponent(modResolveMatch[1]);
    if (!UUID_RE.test(queueId)) {
      return v1Json(request, { ok: false, error: 'Valid moderation item UUID required' }, 400);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const decision = String(body?.decision || '').trim().toLowerCase();
    const expectedVersion = Number(body?.expected_version_token || 0);
    if (!['approve', 'takedown', 'escalate'].includes(decision)) {
      return v1Json(request, { ok: false, error: 'decision must be approve, takedown, or escalate' }, 400);
    }

    const policy = await enforceOpsPolicy(request, env, {
      capability: decision === 'takedown' ? 'content.takedown' : 'moderation.resolve',
      requireStepUp: decision === 'takedown',
      requireReason: true,
      reason: body?.reason || '',
    });
    if (!policy.ok) return policy.response;

    const nextStatus =
      decision === 'approve'
        ? 'resolved_approved'
        : decision === 'takedown'
          ? 'resolved_takedown'
          : 'escalated';

    const outcome = await withAeonClient(env, async (client) => {
      const prevRes = await client.query(`SELECT * FROM public.ops_moderation_queue WHERE id = $1 LIMIT 1`, [queueId]);
      const prev = prevRes.rows[0];
      if (!prev) return { notFound: true };
      if (expectedVersion > 0 && Number(prev.version_token) !== expectedVersion) {
        return { conflict: true, currentVersion: prev.version_token };
      }

      const updRes = await client.query(
        `UPDATE public.ops_moderation_queue
         SET status = $2,
             resolved_by = $3::uuid,
             resolved_at = NOW(),
             resolution_reason = $4,
             version_token = version_token + 1,
             updated_at = NOW()
         WHERE id = $1 AND ($5 = 0 OR version_token = $5)
         RETURNING *`,
        [queueId, nextStatus, policy.actor.id, policy.reason, expectedVersion]
      );
      const updated = updRes.rows[0];
      if (!updated) return { conflict: true };

      const meta = CONTENT_TABLE_META[prev.target_type];
      if (meta && isValidContentId(meta, prev.target_id)) {
        if (decision === 'takedown') {
          await client.query(
            `UPDATE public.${meta.table}
             SET deleted_at = NOW(), deleted_by = $2, delete_reason = $3
             WHERE id = $1`,
            [prev.target_id, policy.actor.id, policy.reason]
          ).catch(() => {});
        } else if (decision === 'approve') {
          await client.query(
            `UPDATE public.${meta.table} SET deleted_at = NULL WHERE id = $1`,
            [prev.target_id]
          ).catch(() => {});
        }
      }
      return { prev, updated };
    });

    if (outcome.notFound) return v1Json(request, { ok: false, error: 'Moderation item not found' }, 404);
    if (outcome.conflict) {
      return v1Json(request, { ok: false, error: 'Version conflict: item was updated by another moderator. Reload and retry.' }, 409);
    }

    if (decision === 'takedown') {
      await enqueueOpsJob(env, {
        jobType: 'asset_cleanup',
        payload: { target_type: outcome.prev.target_type, target_id: outcome.prev.target_id },
        priority: 80,
        createdBy: policy.actor.id,
      }).catch(() => {});
    }

    await writeOpsAuditLog(env, {
      actor: policy.actor,
      capability: decision === 'takedown' ? 'content.takedown' : 'moderation.resolve',
      action: `moderation.${decision}`,
      targetType: outcome.prev.target_type,
      targetId: outcome.prev.target_id,
      beforeState: { status: outcome.prev.status, version_token: outcome.prev.version_token },
      afterState: { status: outcome.updated.status, version_token: outcome.updated.version_token },
      reason: policy.reason,
      idempotencyKey: policy.idempotencyKey,
    });

    return v1Json(request, { ok: true, data: outcome.updated });
  }

  // 7. Catalog & Soft-Delete Recovery Bin (GET keyset list, POST takedown, POST restore)
  if (pathname === '/api/ops/content' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'content.read' });
    if (!policy.ok) return policy.response;

    const kind = String(url.searchParams.get('type') || 'track').toLowerCase();
    const meta = CONTENT_TABLE_META[kind];
    if (!meta) {
      return v1Json(request, { ok: false, error: 'type must be track, book, clip, or social_post' }, 400);
    }
    const deletedMode = String(url.searchParams.get('deleted') || 'active').toLowerCase();
    const limit = parseLimit(url.searchParams.get('limit'), 25, 100);
    const cursor = decodeKeysetCursor(url.searchParams.get('cursor'));

    const rows = await withAeonClient(env, async (client) => {
      const conds = [];
      const params = [];
      if (deletedMode === 'deleted') {
        conds.push('deleted_at IS NOT NULL');
      } else if (deletedMode === 'active') {
        conds.push('deleted_at IS NULL');
      }
      if (cursor && isValidContentId(meta, cursor.id)) {
        params.push(cursor.createdAt, cursor.id);
        const idCast = meta.idType === 'text' ? 'text' : 'uuid';
        conds.push(`(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::${idCast})`);
      }
      const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      params.push(limit + 1);
      const res = await client.query(
        `SELECT id, ${meta.titleExpr}, created_at, deleted_at, deleted_by, delete_reason
         FROM public.${meta.table}
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params
      );
      return res.rows.map((r) => ({ ...r, content_type: kind }));
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return v1Json(request, {
      ok: true,
      data: page,
      next_cursor: hasMore && last ? encodeKeysetCursor(last.created_at, last.id) : null,
    });
  }

  const contentActionMatch = pathname.match(/^\/api\/ops\/content\/([^/]+)\/([^/]+)\/(takedown|restore)$/);
  if (contentActionMatch && request.method === 'POST') {
    const kind = decodeURIComponent(contentActionMatch[1]).toLowerCase();
    const itemId = decodeURIComponent(contentActionMatch[2]);
    const op = contentActionMatch[3];
    const meta = CONTENT_TABLE_META[kind];
    if (!meta || !isValidContentId(meta, itemId)) {
      return v1Json(request, { ok: false, error: 'Valid content type and identifier required' }, 400);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const capability = op === 'takedown' ? 'content.takedown' : 'content.restore';
    const policy = await enforceOpsPolicy(request, env, {
      capability,
      requireStepUp: op === 'takedown',
      requireReason: true,
      reason: body?.reason || '',
    });
    if (!policy.ok) return policy.response;

    const nowIso = new Date().toISOString();
    const { before, after } = await withAeonClient(env, async (client) => {
      const prevRes = await client.query(
        `SELECT id, ${meta.titleExpr}, deleted_at, delete_reason FROM public.${meta.table} WHERE id = $1 LIMIT 1`,
        [itemId]
      );
      const prev = prevRes.rows[0] || null;
      if (!prev) return { before: null, after: null };

      if (op === 'takedown') {
        await client.query(
          `UPDATE public.${meta.table}
           SET deleted_at = NOW(), deleted_by = $2, delete_reason = $3
           WHERE id = $1`,
          [itemId, policy.actor.id, policy.reason]
        );
        return {
          before: prev,
          after: { ...prev, deleted_at: nowIso, deleted_by: policy.actor.id, delete_reason: policy.reason },
        };
      }
      await client.query(
        `UPDATE public.${meta.table}
         SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
         WHERE id = $1`,
        [itemId]
      );
      return {
        before: prev,
        after: { ...prev, deleted_at: null, deleted_by: null, delete_reason: null },
      };
    });

    if (!before) return v1Json(request, { ok: false, error: 'Content item not found' }, 404);

    if (op === 'takedown') {
      await enqueueOpsJob(env, {
        jobType: 'asset_cleanup',
        payload: { target_type: kind, target_id: itemId },
        priority: 75,
        createdBy: policy.actor.id,
      }).catch(() => {});
    }

    const audit = await writeOpsAuditLog(env, {
      actor: policy.actor,
      capability,
      action: `content.${op}`,
      targetType: kind,
      targetId: itemId,
      beforeState: before,
      afterState: after,
      reason: policy.reason,
      idempotencyKey: policy.idempotencyKey,
    });

    return v1Json(request, { ok: true, data: { item: after, diff: audit.diffFields } });
  }

  // 8. Authoritative Runtime Config, Kill Switches & Fleet Min Versions
  if (pathname === '/api/ops/config' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'config.read' });
    if (!policy.ok) return policy.response;
    const cfg = await loadAuthoritativeRuntimeConfig(env);
    return v1Json(request, { ok: true, data: cfg });
  }

  if (pathname === '/api/ops/config' && (request.method === 'PATCH' || request.method === 'PUT')) {
    let body = {};
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const touchesKillSwitch =
      body.maintenance_mode !== undefined ||
      body.signups_enabled !== undefined ||
      body.uploads_enabled !== undefined ||
      body.min_supported_version_web !== undefined ||
      body.min_supported_version_android !== undefined ||
      body.min_supported_version_tauri !== undefined;

    const policy = await enforceOpsPolicy(request, env, {
      capability: touchesKillSwitch ? 'config.killswitch' : 'config.write',
      requireStepUp: touchesKillSwitch,
      requireReason: true,
      reason: body?.reason || '',
    });
    if (!policy.ok) return policy.response;

    const before = await loadAuthoritativeRuntimeConfig(env);
    const next = {
      ...before,
      ...(typeof body.maintenance_mode === 'boolean' ? { maintenance_mode: body.maintenance_mode } : {}),
      ...(typeof body.maintenance_message === 'string'
        ? { maintenance_message: body.maintenance_message.trim().slice(0, 300) }
        : {}),
      ...(typeof body.signups_enabled === 'boolean' ? { signups_enabled: body.signups_enabled } : {}),
      ...(typeof body.uploads_enabled === 'boolean' ? { uploads_enabled: body.uploads_enabled } : {}),
      ...(typeof body.comments_enabled === 'boolean' ? { comments_enabled: body.comments_enabled } : {}),
      ...(typeof body.announcement_banner === 'string'
        ? { announcement_banner: body.announcement_banner.trim().slice(0, 280) }
        : {}),
      ...(typeof body.min_supported_version_web === 'string'
        ? { min_supported_version_web: body.min_supported_version_web.trim().slice(0, 24) }
        : {}),
      ...(typeof body.min_supported_version_android === 'string'
        ? { min_supported_version_android: body.min_supported_version_android.trim().slice(0, 24) }
        : {}),
      ...(typeof body.min_supported_version_tauri === 'string'
        ? { min_supported_version_tauri: body.min_supported_version_tauri.trim().slice(0, 24) }
        : {}),
      ...(typeof body.force_update_url === 'string'
        ? { force_update_url: body.force_update_url.trim().slice(0, 240) }
        : {}),
      ...(body.feature_flags && typeof body.feature_flags === 'object' && !Array.isArray(body.feature_flags)
        ? { feature_flags: body.feature_flags }
        : {}),
      version: Number(before.version || 1) + 1,
      updated_by: policy.actor.email || policy.actor.id,
      updated_at: new Date().toISOString(),
    };

    await withAeonClient(env, async (client) => {
      await client.query(
        `INSERT INTO public.ops_system_config
          (id, maintenance_mode, maintenance_message, signups_enabled, uploads_enabled,
           comments_enabled, announcement_banner, seasonal_theme,
           min_supported_version_web, min_supported_version_android,
           min_supported_version_tauri, force_update_url, feature_flags,
           version, updated_by, updated_at)
         VALUES ('global', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, NOW())
         ON CONFLICT (id) DO UPDATE SET
           maintenance_mode = EXCLUDED.maintenance_mode,
           maintenance_message = EXCLUDED.maintenance_message,
           signups_enabled = EXCLUDED.signups_enabled,
           uploads_enabled = EXCLUDED.uploads_enabled,
           comments_enabled = EXCLUDED.comments_enabled,
           announcement_banner = EXCLUDED.announcement_banner,
           seasonal_theme = EXCLUDED.seasonal_theme,
           min_supported_version_web = EXCLUDED.min_supported_version_web,
           min_supported_version_android = EXCLUDED.min_supported_version_android,
           min_supported_version_tauri = EXCLUDED.min_supported_version_tauri,
           force_update_url = EXCLUDED.force_update_url,
           feature_flags = EXCLUDED.feature_flags,
           version = EXCLUDED.version,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          next.maintenance_mode,
          next.maintenance_message,
          next.signups_enabled,
          next.uploads_enabled,
          next.comments_enabled,
          next.announcement_banner,
          next.seasonal_theme,
          next.min_supported_version_web,
          next.min_supported_version_android,
          next.min_supported_version_tauri,
          next.force_update_url,
          JSON.stringify(next.feature_flags || {}),
          next.version,
          next.updated_by,
        ]
      );
    });

    // Propagate immediately to Edge KV + legacy R2 mirror so all surfaces stay in sync
    if (env?.SEARCH_KV?.put) {
      await env.SEARCH_KV.put('ops:system_config:v1', JSON.stringify(next), { expirationTtl: 30 }).catch(() => {});
    }
    if (env?.LAWAIH_R2?.put) {
      await env.LAWAIH_R2.put('remote-config.json', JSON.stringify(next), {
        httpMetadata: { contentType: 'application/json' },
      }).catch(() => {});
    }

    const audit = await writeOpsAuditLog(env, {
      actor: policy.actor,
      capability: touchesKillSwitch ? 'config.killswitch' : 'config.write',
      action: 'config.update',
      targetType: 'system_config',
      targetId: 'global',
      beforeState: before,
      afterState: next,
      reason: policy.reason,
      idempotencyKey: policy.idempotencyKey,
    });

    return v1Json(request, { ok: true, data: { config: next, diff: audit.diffFields } });
  }

  // 9. GET /api/ops/audit-logs — Keyset-paginated immutable audit log explorer
  if (pathname === '/api/ops/audit-logs' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'audit.read' });
    if (!policy.ok) return policy.response;

    const limit = parseLimit(url.searchParams.get('limit'), 30, 100);
    const actionFilter = String(url.searchParams.get('action') || '').trim();
    const targetTypeFilter = String(url.searchParams.get('target_type') || '').trim();
    const cursor = decodeKeysetCursor(url.searchParams.get('cursor'));

    const rows = await withAeonClient(env, async (client) => {
      const conds = [];
      const params = [];
      if (actionFilter) {
        params.push(actionFilter);
        conds.push(`action = $${params.length}`);
      }
      if (targetTypeFilter) {
        params.push(targetTypeFilter);
        conds.push(`target_type = $${params.length}`);
      }
      if (cursor) {
        params.push(cursor.createdAt, cursor.id);
        conds.push(`(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
      }
      const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      params.push(limit + 1);
      const res = await client.query(
        `SELECT id, actor_id, actor_type, actor_email, actor_role, capability, action,
                target_type, target_id, before_state, after_state, diff_fields,
                reason, step_up_verified, idempotency_key, ip_address, auth_method, created_at
         FROM public.ops_audit_logs
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params
      );
      return res.rows;
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return v1Json(request, {
      ok: true,
      data: page,
      next_cursor: hasMore && last ? encodeKeysetCursor(last.created_at, last.id) : null,
    });
  }

  // 10. Durable Jobs Queue (GET list, POST retry, POST drain)
  if (pathname === '/api/ops/jobs' && request.method === 'GET') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'jobs.read' });
    if (!policy.ok) return policy.response;

    const limit = parseLimit(url.searchParams.get('limit'), 30, 100);
    const status = String(url.searchParams.get('status') || '').trim().toLowerCase();
    const rows = await withAeonClient(env, async (client) => {
      const params = [];
      let whereSql = '';
      if (status && ['pending', 'running', 'completed', 'failed', 'dead_letter'].includes(status)) {
        params.push(status);
        whereSql = `WHERE status = $1`;
      }
      params.push(limit);
      const res = await client.query(
        `SELECT id, job_type, payload, status, priority, attempts, max_attempts,
                run_after, locked_by, last_error, idempotency_key, created_by, created_at, completed_at
         FROM public.ops_jobs
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params
      );
      return res.rows;
    });
    return v1Json(request, { ok: true, data: rows });
  }

  if (pathname === '/api/ops/jobs/drain' && request.method === 'POST') {
    const policy = await enforceOpsPolicy(request, env, { capability: 'jobs.manage' });
    if (!policy.ok) return policy.response;
    const result = await drainOpsJobs(env, 25);
    return v1Json(request, { ok: true, data: result });
  }

  const jobRetryMatch = pathname.match(/^\/api\/ops\/jobs\/([^/]+)\/retry$/);
  if (jobRetryMatch && request.method === 'POST') {
    const jobId = decodeURIComponent(jobRetryMatch[1]);
    if (!UUID_RE.test(jobId)) {
      return v1Json(request, { ok: false, error: 'Valid job UUID required' }, 400);
    }
    const policy = await enforceOpsPolicy(request, env, { capability: 'jobs.manage' });
    if (!policy.ok) return policy.response;

    await withAeonClient(env, async (client) => {
      await client.query(
        `UPDATE public.ops_jobs
         SET status = 'pending', attempts = 0, run_after = NOW(), last_error = NULL
         WHERE id = $1`,
        [jobId]
      );
    });
    await writeOpsAuditLog(env, {
      actor: policy.actor,
      capability: 'jobs.manage',
      action: 'jobs.retry',
      targetType: 'ops_job',
      targetId: jobId,
      reason: 'Manually re-queued failed job from Ops Control Plane',
    });
    return v1Json(request, { ok: true, data: { job_id: jobId, status: 'pending' } });
  }

  return v1Json(request, { ok: false, error: 'Unknown /api/ops endpoint' }, 404);
}
