/**
 * Taffarus Prompt 2 — $0 Automated Moderation Pre-Check, Dispatch & Community Reports
 */

import { UUID_RE, requireAuth, supabaseServiceFetch, v1Json } from '../authMiddleware.js';
import { checkDistributedRateLimit } from '../rateLimit.js';
import { sendTelegramModerationAlert } from './telegramAdmin.js';

const REPORT_REASONS = new Set([
  'music_or_song',
  'inappropriate_visual',
  'wrong_maslak',
  'fake_title_spam',
  'copyright',
  'other',
]);

/**
 * Instant < 50ms SHA-256 hash check against `blocked_media_hashes`.
 */
export async function checkBlockedMediaHash(env, sha256) {
  const cleanHash = String(sha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanHash)) return { blocked: false, reason: null };

  const res = await supabaseServiceFetch(
    env,
    `blocked_media_hashes?sha256=eq.${encodeURIComponent(cleanHash)}&select=id,reason&limit=1`
  );
  if (!res.ok) return { blocked: false, reason: null };
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length > 0) {
    return {
      blocked: true,
      reason: rows[0].reason || 'Blocked duplicate media',
    };
  }
  return { blocked: false, reason: null };
}

/**
 * Enforce upload init rate limits for ALL non-Official / non-Admin accounts:
 *  - Account age < 7 days: max 5 uploads per 24 hours
 *  - Account age >= 7 days: max 30 uploads per 24 hours AND max 10 uploads per 1 hour
 */
export async function checkNewAccountUploadLimit(env, user, creatorProfile) {
  const role = String(creatorProfile?.role || user?.role || '').toLowerCase();
  if (creatorProfile?.is_official || role === 'admin' || role === 'super_admin') {
    return { allowed: true };
  }
  const userId = String(user?.id || '').trim();
  if (!userId) {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }

  const createdMs = Date.parse(creatorProfile?.created_at || user?.created_at || '');
  const ageDays = Number.isFinite(createdMs) ? (Date.now() - createdMs) / 86_400_000 : 999;
  const isNewAccount = ageDays < 7;
  const dailyLimit = isNewAccount ? 5 : 30;
  const hourlyLimit = isNewAccount ? 5 : 10;

  const [hourRl, dayRl] = await Promise.all([
    checkDistributedRateLimit(env, `upload_init_1h:${userId}`, {
      bucket: 'upload_init_1h',
      maxRequests: hourlyLimit,
      windowMs: 3_600_000,
    }),
    checkDistributedRateLimit(env, `upload_init_24h:${userId}`, {
      bucket: 'upload_init_24h',
      maxRequests: dailyLimit,
      windowMs: 86_400_000,
    }),
  ]);
  if (!hourRl.allowed) {
    return {
      allowed: false,
      status: 429,
      error: `Upload limit exceeded. Maximum ${hourlyLimit} uploads per hour.`,
    };
  }
  if (!dayRl.allowed) {
    return {
      allowed: false,
      status: 429,
      error: isNewAccount
        ? 'New accounts are limited to 5 uploads per 24 hours.'
        : 'Upload limit exceeded. Maximum 30 uploads per 24 hours.',
    };
  }

  const sinceDayIso = new Date(Date.now() - 86_400_000).toISOString();
  const res = await supabaseServiceFetch(
    env,
    `tracks?uploaded_by=eq.${encodeURIComponent(userId)}&created_at=gte.${encodeURIComponent(sinceDayIso)}&select=id,created_at&limit=50`,
    { headers: { Prefer: 'count=exact' } }
  );
  if (!res.ok) {
    console.error('[SECURITY] Upload quota DB check failed; failing closed:', res.status);
    return {
      allowed: false,
      status: 503,
      error: 'Upload quota verification temporarily unavailable. Please retry shortly.',
    };
  }
  const rows = await res.json();
  const list = Array.isArray(rows) ? rows : [];
  if (list.length >= dailyLimit) {
    return {
      allowed: false,
      status: 429,
      error: isNewAccount
        ? 'New accounts are limited to 5 uploads per 24 hours.'
        : 'Upload limit exceeded. Maximum 30 uploads per 24 hours.',
    };
  }
  if (!isNewAccount) {
    const oneHourAgoMs = Date.now() - 3_600_000;
    const recentHourCount = list.filter((r) => Date.parse(r?.created_at || '') >= oneHourAgoMs).length;
    if (recentHourCount >= hourlyLimit) {
      return {
        allowed: false,
        status: 429,
        error: 'Upload limit exceeded. Maximum 10 uploads per hour.',
      };
    }
  }
  return { allowed: true };
}

export const checkUploadRateLimit = checkNewAccountUploadLimit;

/**
 * Immediate inline policy + moderation_rules screen so valid uploads go live without
 * getting stranded in `'scanning'` when background AI dispatch is unavailable.
 */
export async function screenUploadInline(env, { title, categorySlug, reciterName } = {}) {
  const cleanTitle = String(title || '').trim().toLowerCase();
  const cleanCat = String(categorySlug || '').trim().toLowerCase();
  const cleanReciter = String(reciterName || '').trim().toLowerCase();

  try {
    const rulesRes = await supabaseServiceFetch(
      env,
      'moderation_rules?is_active=eq.true&select=rule_type,pattern&limit=200'
    );
    if (rulesRes.ok) {
      const rules = await rulesRes.json();
      if (Array.isArray(rules)) {
        for (const rule of rules) {
          const pattern = String(rule?.pattern || '').trim().toLowerCase();
          if (!pattern) continue;
          const ruleType = String(rule?.rule_type || '').toUpperCase();
          if (ruleType === 'BLOCK_SPEAKER' && cleanReciter.includes(pattern)) {
            return {
              moderation_status: 'under_review',
              reason: 'Held for editorial speaker verification.',
            };
          }
          if (
            cleanCat !== 'quran' &&
            (ruleType === 'BLOCK_KEYWORD' ||
              ruleType === 'BLOCK_SPEAKER' ||
              ruleType === 'BLOCK_SOURCE_TAG') &&
            (cleanTitle.includes(pattern) || cleanReciter.includes(pattern))
          ) {
            return {
              moderation_status: 'under_review',
              reason: 'Held for policy keyword review.',
            };
          }
        }
      }
    }
  } catch {
    // Do not block valid creator uploads on transient rule query failures
  }

  return { moderation_status: 'published', reason: null };
}

/**
 * Fires GitHub `repository_dispatch` (`event_type: "moderate-upload"`) for free-tier AI scanning.
 */
export async function dispatchAutoModeration(env, trackId) {
  const token = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!token || !trackId) return { dispatched: false, reason: 'missing_token' };

  const repo = String(env?.GITHUB_REPO || 'zainaxes/lawaih').trim();
  const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TaffarusWorkerModeration/1.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      event_type: 'moderate-upload',
      client_payload: { track_id: trackId },
    }),
  });
  return { dispatched: res.ok, status: res.status };
}

/**
 * POST /api/reports — Community report with automatic 3-distinct-reporter hide + optional Telegram alert.
 */
export async function handleContentReportApi(request, env, ctx) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return v1Json(request, { ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const trackId = String(body?.track_id || '').trim();
  const reason = String(body?.reason || '').trim();
  const details = typeof body?.details === 'string' ? body.details.trim().slice(0, 600) : null;

  if (!UUID_RE.test(trackId)) {
    return v1Json(request, { ok: false, error: 'Valid track_id UUID is required' }, 400);
  }
  if (!REPORT_REASONS.has(reason)) {
    return v1Json(request, { ok: false, error: 'Invalid report reason' }, 400);
  }

  const insertRes = await supabaseServiceFetch(env, 'content_reports', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      track_id: trackId,
      reporter_user_id: auth.user.id,
      reason,
      details,
    }),
  });

  if (!insertRes.ok) {
    const errText = await insertRes.text().catch(() => '');
    if (errText.includes('REPORT_RATE_LIMIT_EXCEEDED')) {
      return v1Json(
        request,
        { ok: false, error: 'Daily report limit reached (maximum 5 reports per 24 hours).' },
        429
      );
    }
    return v1Json(
      request,
      { ok: false, error: 'Could not submit report' },
      400
    );
  }

  // Fetch track + official/verified status to determine manual-review alert vs auto-hide
  const checkRes = await supabaseServiceFetch(
    env,
    `tracks?id=eq.${encodeURIComponent(trackId)}&select=id,title,category_slug,moderation_status,uploaded_by,reciter_id,is_verified_partner&limit=1`
  );
  const tracks = checkRes.ok ? await checkRes.json() : [];
  const track = Array.isArray(tracks) ? tracks[0] : null;

  let isOfficialProtected = Boolean(track?.is_verified_partner);
  if (!isOfficialProtected && track?.reciter_id) {
    const recRes = await supabaseServiceFetch(
      env,
      `reciters?id=eq.${encodeURIComponent(track.reciter_id)}&select=is_official,verified_badge&limit=1`
    );
    const recs = recRes.ok ? await recRes.json() : [];
    if (Array.isArray(recs) && recs[0] && (recs[0].is_official || recs[0].verified_badge)) {
      isOfficialProtected = true;
    }
  }
  if (!isOfficialProtected && track?.uploaded_by) {
    const cpRes = await supabaseServiceFetch(
      env,
      `creator_profiles?id=eq.${encodeURIComponent(track.uploaded_by)}&select=is_official&limit=1`
    );
    const cps = cpRes.ok ? await cpRes.json() : [];
    if (Array.isArray(cps) && cps[0]?.is_official) {
      isOfficialProtected = true;
    }
  }

  // Notify moderators on auto-hide OR when an official/verified track accumulates >= 3 reports (manual review only — never auto-hidden)
  let shouldNotify = track?.moderation_status === 'under_review';
  if (!shouldNotify && isOfficialProtected && track) {
    const repRes = await supabaseServiceFetch(
      env,
      `content_reports?track_id=eq.${encodeURIComponent(trackId)}&select=reporter_user_id&limit=25`
    );
    const reps = repRes.ok ? await repRes.json() : [];
    const distinctReporters = new Set(
      Array.isArray(reps) ? reps.map((r) => r?.reporter_user_id).filter(Boolean) : []
    );
    if (distinctReporters.size >= 3) {
      shouldNotify = true;
    }
  }

  if (shouldNotify && track) {
    const alertReason = isOfficialProtected
      ? `${reason} (OFFICIAL TRACK — manual review only; auto-hide disabled)`
      : reason;
    const notifyPromise = sendTelegramModerationAlert(env, track, alertReason).catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(notifyPromise);
    else await notifyPromise;
  }

  return v1Json(
    request,
    {
      ok: true,
      data: {
        track_id: trackId,
        moderation_status: isOfficialProtected ? 'published' : track?.moderation_status || 'published',
        official_protected: isOfficialProtected,
      },
    },
    201
  );
}

const BLOCK_TARGET_RE = /^[A-Za-z0-9._:@-]{1,160}$/;

/**
 * Listener-Side Creator / User Blocking API:
 *  - GET    /api/v1/blocks
 *  - POST   /api/v1/blocks                 { blocked_creator_id, display_name?, reason? }
 *  - DELETE /api/v1/blocks/:targetId
 */
export async function handleUserBlocksApi(request, env, pathname) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  const useAeon = env?.DATABASE_PRIMARY === 'aeon';

  if (pathname === '/api/v1/blocks' && request.method === 'GET') {
    if (useAeon) {
      try {
        const { withAeonClient } = await import('../aeonClient.js');
        const rows = await withAeonClient(env, async (client) => {
          const r = await client.query(
            `SELECT blocked_creator_id, blocked_display_name, reason, created_at
             FROM public.user_blocks
             WHERE blocker_user_id = $1
             ORDER BY created_at DESC
             LIMIT 500`,
            [userId]
          );
          return r.rows || [];
        });
        return v1Json(request, { ok: true, data: { items: rows }, next_cursor: null, error: null });
      } catch {
        return v1Json(request, { ok: true, data: { items: [] }, next_cursor: null, error: null });
      }
    }

    const res = await supabaseServiceFetch(
      env,
      `user_blocks?blocker_user_id=eq.${encodeURIComponent(userId)}&select=blocked_creator_id,blocked_display_name,reason,created_at&order=created_at.desc&limit=500`
    ).catch(() => null);
    const rows = res && res.ok ? await res.json().catch(() => []) : [];
    return v1Json(request, {
      ok: true,
      data: { items: Array.isArray(rows) ? rows : [] },
      next_cursor: null,
      error: null,
    });
  }

  if (pathname === '/api/v1/blocks' && request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
    }
    const targetId = String(body?.blocked_creator_id || body?.creator_id || body?.target_id || '').trim();
    const displayName = body?.display_name ? String(body.display_name).trim().slice(0, 160) : null;
    const reason = body?.reason ? String(body.reason).trim().slice(0, 400) : null;

    if (!targetId || !BLOCK_TARGET_RE.test(targetId)) {
      return v1Json(request, { ok: false, error: 'Valid blocked_creator_id is required' }, 400);
    }
    if (targetId === userId) {
      return v1Json(request, { ok: false, error: 'You cannot block your own account' }, 400);
    }

    if (useAeon) {
      try {
        const { withAeonClient } = await import('../aeonClient.js');
        await withAeonClient(env, async (client) => {
          await client.query(
            `INSERT INTO public.user_blocks (blocker_user_id, blocked_creator_id, blocked_display_name, reason)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (blocker_user_id, blocked_creator_id)
             DO UPDATE SET
               blocked_display_name = COALESCE(EXCLUDED.blocked_display_name, public.user_blocks.blocked_display_name),
               reason = COALESCE(EXCLUDED.reason, public.user_blocks.reason)`,
            [userId, targetId, displayName, reason]
          );
        });
        return v1Json(
          request,
          { ok: true, data: { blocked_creator_id: targetId, blocked_display_name: displayName, blocked: true }, next_cursor: null, error: null },
          201
        );
      } catch {
        return v1Json(request, { ok: false, error: 'Unable to save block right now' }, 502);
      }
    }

    const res = await supabaseServiceFetch(env, 'user_blocks?on_conflict=blocker_user_id,blocked_creator_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        blocker_user_id: userId,
        blocked_creator_id: targetId,
        blocked_display_name: displayName,
        reason,
      }),
    }).catch(() => null);
    if (!res || !res.ok) {
      return v1Json(request, { ok: false, error: 'Unable to save block right now' }, 502);
    }
    return v1Json(
      request,
      { ok: true, data: { blocked_creator_id: targetId, blocked_display_name: displayName, blocked: true }, next_cursor: null, error: null },
      201
    );
  }

  if (pathname.startsWith('/api/v1/blocks/') && request.method === 'DELETE') {
    const targetId = decodeURIComponent(pathname.slice('/api/v1/blocks/'.length)).trim();
    if (!targetId || !BLOCK_TARGET_RE.test(targetId)) {
      return v1Json(request, { ok: false, error: 'Valid targetId is required' }, 400);
    }

    if (useAeon) {
      try {
        const { withAeonClient } = await import('../aeonClient.js');
        await withAeonClient(env, async (client) => {
          await client.query(
            'DELETE FROM public.user_blocks WHERE blocker_user_id = $1 AND blocked_creator_id = $2',
            [userId, targetId]
          );
        });
        return v1Json(request, { ok: true, data: { blocked_creator_id: targetId, blocked: false }, next_cursor: null, error: null });
      } catch {
        return v1Json(request, { ok: false, error: 'Unable to unblock creator right now' }, 502);
      }
    }

    const res = await supabaseServiceFetch(
      env,
      `user_blocks?blocker_user_id=eq.${encodeURIComponent(userId)}&blocked_creator_id=eq.${encodeURIComponent(targetId)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
    ).catch(() => null);
    if (!res || !res.ok) {
      return v1Json(request, { ok: false, error: 'Unable to unblock creator right now' }, 502);
    }
    return v1Json(request, { ok: true, data: { blocked_creator_id: targetId, blocked: false }, next_cursor: null, error: null });
  }

  return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
}

