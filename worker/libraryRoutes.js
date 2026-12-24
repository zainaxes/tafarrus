/**
 * Taffarus Phase 0 — Module 4: Authenticated /api/v1/* User Library,
 * Preferences, Playback State, & Account Deletion Compliance Routes
 *
 * Routes handled:
 *  - GET    /api/v1/me/profile
 *  - PATCH  /api/v1/me/preferences
 *  - GET    /api/v1/me/saved
 *  - POST   /api/v1/me/saved/:trackId
 *  - DELETE /api/v1/me/saved/:trackId
 *  - GET    /api/v1/me/playlists
 *  - POST   /api/v1/me/playlists
 *  - POST   /api/v1/me/playlists/:id/tracks
 *  - DELETE /api/v1/me/playlists/:id/tracks/:trackId
 *  - GET    /api/v1/me/playback-state
 *  - PUT    /api/v1/me/playback-state
 *  - DELETE /api/v1/account
 *
 * Security Invariants:
 *  - Every route requires server-side verified Supabase JWT (`requireAuth`)
 *  - Every query/mutation is bound strictly to `auth.user.id` (never trusts client user_id)
 *  - Preferences PATCH allowlists only safe user columns (blocks role/verified_scholar_id escalation)
 *  - Consistent `/api/v1/*` envelope: `{ ok, data, next_cursor, error }`
 */

import {
  UUID_RE,
  getSupabaseConfig,
  requireAuth,
  supabaseServiceFetch,
  v1Json,
} from './authMiddleware.js';
import { withAeonClient } from './aeonClient.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function extractOwnedR2KeyFromUrl(rawUrl, uid) {
  const s = String(rawUrl || '').trim();
  if (!s || !uid) return null;
  const prefixes = [`uploads/${uid}/`, `avatars/${uid}/`];
  for (const prefix of prefixes) {
    const idx = s.indexOf(prefix);
    if (idx >= 0) {
      const candidate = s.slice(idx).split(/[?#]/)[0];
      if (!candidate.includes('..')) return candidate;
    }
  }
  return null;
}

/**
 * Deletes ONLY R2 objects strictly owned by `uid` (`uploads/${uid}/`, `avatars/${uid}/`,
 * and validated explicit keys returned from that user's own uploaded tracks/books).
 * Never touches shared catalog objects.
 */
export async function collectAndDeleteUserR2Objects(env, uid, extraKeys = []) {
  if (!uid || !UUID_RE.test(String(uid))) return { deleted: 0, errors: 0 };
  const ownedPrefixes = [`uploads/${uid}/`, `avatars/${uid}/`];
  const keysToDelete = new Set();

  for (const rawKey of extraKeys) {
    const clean = String(rawKey || '').trim().replace(/^\/+/, '');
    if (
      clean &&
      !clean.includes('..') &&
      ownedPrefixes.some((p) => clean.startsWith(p))
    ) {
      keysToDelete.add(clean);
    }
  }

  let deleted = 0;
  let errors = 0;
  const buckets = [env?.LAWAIH_R2, env?.MAIN_R2].filter(Boolean);

  for (const bucket of buckets) {
    for (const prefix of ownedPrefixes) {
      if (typeof bucket.list !== 'function') continue;
      let cursor = undefined;
      for (let page = 0; page < 20; page++) {
        try {
          const listed = await bucket.list({ prefix, limit: 500, cursor });
          const objs = Array.isArray(listed?.objects) ? listed.objects : [];
          for (const obj of objs) {
            if (obj?.key && ownedPrefixes.some((p) => obj.key.startsWith(p))) {
              keysToDelete.add(obj.key);
            }
          }
          if (!listed?.truncated || !listed?.cursor) break;
          cursor = listed.cursor;
        } catch {
          errors += 1;
          break;
        }
      }
    }
  }

  const allKeys = Array.from(keysToDelete);
  for (let i = 0; i < allKeys.length; i += 25) {
    const batch = allKeys.slice(i, i + 25);
    await Promise.allSettled(
      batch.map(async (key) => {
        for (const bucket of buckets) {
          if (typeof bucket.delete !== 'function') continue;
          try {
            await bucket.delete(key);
            deleted += 1;
          } catch {
            errors += 1;
          }
        }
      })
    );
  }

  return { deleted, errors, scanned_keys: allKeys.length };
}

/**
 * Purges all user-scoped rows in YugabyteDB Aeon idempotently (safe if an optional table
 * does not exist yet — individual queries never poison an outer transaction).
 */
export async function purgeUserAeonRows(env, uid) {
  const nowIso = new Date().toISOString();
  const collectedR2Keys = [];
  const summary = await withAeonClient(env, async (client) => {
    const out = { engine: 'aeon', deleted_at: nowIso };
    const safeExec = async (label, sql, params) => {
      try {
        const r = await client.query(sql, params);
        out[label] = r.rowCount ?? 0;
        return r;
      } catch {
        out[label] = 0;
        return null;
      }
    };

    // Gather user-owned tracks/books R2 keys before deleting metadata rows
    let ownedTrackIds = [];
    try {
      const tRes = await client.query(
        'SELECT id, r2_hot_key, cover_url, video_poster_url FROM public.tracks WHERE uploaded_by = $1 OR uploader_user_id = $1',
        [uid]
      );
      for (const row of tRes.rows || []) {
        if (row.id) ownedTrackIds.push(row.id);
        for (const candidate of [row.r2_hot_key, row.cover_url, row.video_poster_url]) {
          const k = extractOwnedR2KeyFromUrl(candidate, uid);
          if (k) collectedR2Keys.push(k);
        }
      }
    } catch {
      // Fallback if uploader_user_id column absent on older schema
      try {
        const tRes = await client.query(
          'SELECT id, r2_hot_key, cover_url FROM public.tracks WHERE uploaded_by = $1',
          [uid]
        );
        for (const row of tRes.rows || []) {
          if (row.id) ownedTrackIds.push(row.id);
          for (const candidate of [row.r2_hot_key, row.cover_url]) {
            const k = extractOwnedR2KeyFromUrl(candidate, uid);
            if (k) collectedR2Keys.push(k);
          }
        }
      } catch {}
    }

    try {
      const bRes = await client.query(
        'SELECT id, pdf_url, cover_url FROM public.books WHERE uploaded_by = $1 OR uploader_user_id = $1',
        [uid]
      );
      for (const row of bRes.rows || []) {
        for (const candidate of [row.pdf_url, row.cover_url]) {
          const k = extractOwnedR2KeyFromUrl(candidate, uid);
          if (k) collectedR2Keys.push(k);
        }
      }
    } catch {}

    // Vault, notifications, playback, library
    await safeExec('vault_collection_items', 'DELETE FROM public.user_vault_collection_items WHERE user_id = $1', [uid]);
    await safeExec('vault_items', 'DELETE FROM public.user_vault_items WHERE user_id = $1', [uid]);
    await safeExec('vault_collections', 'DELETE FROM public.user_vault_collections WHERE user_id = $1', [uid]);
    await safeExec('notification_prefs', 'DELETE FROM public.user_notification_prefs WHERE user_id = $1', [uid]);
    await safeExec('notifications', 'DELETE FROM public.user_notifications WHERE user_id = $1', [uid]);
    await safeExec('push_devices', 'DELETE FROM public.user_push_devices WHERE user_id = $1', [uid]);
    await safeExec('push_tokens', 'DELETE FROM public.user_push_tokens WHERE user_id = $1', [uid]);
    await safeExec('playback_state', 'DELETE FROM public.user_playback_state WHERE user_id = $1', [uid]);
    await safeExec('playback_sessions', 'DELETE FROM public.playback_sessions WHERE user_id = $1', [uid]);
    await safeExec('saved_tracks', 'DELETE FROM public.user_saved_tracks WHERE user_id = $1', [uid]);
    await safeExec(
      'playlist_tracks',
      'DELETE FROM public.playlist_tracks WHERE playlist_id IN (SELECT id FROM public.user_playlists WHERE user_id = $1)',
      [uid]
    );
    await safeExec('playlists', 'DELETE FROM public.user_playlists WHERE user_id = $1', [uid]);
    await safeExec('collection_items', 'DELETE FROM public.user_collection_items WHERE user_id = $1', [uid]);

    // Blocks, follows, social, reports
    await safeExec('user_blocks', 'DELETE FROM public.user_blocks WHERE blocker_user_id = $1 OR blocked_creator_id = $2', [uid, String(uid)]);
    await safeExec('creator_blocked_users', 'DELETE FROM public.creator_blocked_users WHERE creator_id = $1 OR blocked_user_id = $1', [uid]);
    await safeExec('creator_follows', 'DELETE FROM public.creator_follows WHERE user_id = $1', [uid]);
    await safeExec('profile_follows', 'DELETE FROM public.profile_follows WHERE follower_id = $1', [uid]);
    await safeExec('track_likes', 'DELETE FROM public.track_likes WHERE user_id = $1', [uid]);
    await safeExec('track_saves', 'DELETE FROM public.track_saves WHERE user_id = $1', [uid]);
    await safeExec('track_comments', 'DELETE FROM public.track_comments WHERE user_id = $1', [uid]);
    await safeExec('track_lyrics_by_user', 'DELETE FROM public.track_lyrics WHERE created_by = $1', [uid]);
    if (ownedTrackIds.length > 0) {
      await safeExec('track_lyrics_owned_tracks', 'DELETE FROM public.track_lyrics WHERE track_id = ANY($1::uuid[])', [ownedTrackIds]);
    }
    await safeExec('content_reports', 'DELETE FROM public.content_reports WHERE reporter_user_id = $1', [uid]);

    // Strictly delete ONLY user-uploaded tracks and books (never shared catalog)
    await safeExec('uploaded_tracks', 'DELETE FROM public.tracks WHERE uploaded_by = $1 OR uploader_user_id = $1', [uid]);
    await safeExec('uploaded_books', 'DELETE FROM public.books WHERE uploaded_by = $1 OR uploader_user_id = $1', [uid]);

    // Anonymize / soft-delete user & creator profiles
    await safeExec(
      'user_profiles',
      `UPDATE public.user_profiles
       SET account_status = 'deleted', is_banned = TRUE, can_upload = FALSE,
           session_revoked_at = NOW(), deleted_at = NOW(),
           display_name = 'Deleted User', email = NULL
       WHERE id = $1`,
      [uid]
    );
    await safeExec(
      'creator_profiles',
      `UPDATE public.creator_profiles
       SET account_status = 'deleted', is_banned = TRUE, can_upload = FALSE,
           session_revoked_at = NOW(), deleted_at = NOW(),
           display_name = 'Deleted User', email = NULL
       WHERE id = $1`,
      [uid]
    );
    return out;
  });

  return { summary, collectedR2Keys };
}

/**
 * POST /api/v1/account-deletion-request — Public verified fallback deletion request intake.
 * Logs into ops_jobs / ops_moderation_queue so web deletion requests are durably tracked.
 */
export async function handleAccountDeletionRequest(request, env) {
  if (request.method !== 'POST') {
    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
  }

  const email = String(body?.email || '').trim().toLowerCase();
  const reason = String(body?.reason || '').trim().slice(0, 600);
  const displayName = String(body?.name || '').trim().slice(0, 120);

  if (!EMAIL_RE.test(email) || email.length > 160) {
    return v1Json(request, { ok: false, error: 'Please enter a valid registered email address.' }, 400);
  }

  const requestId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  let persisted = false;
  if (env?.DATABASE_PRIMARY === 'aeon') {
    try {
      const { enqueueOpsJob } = await import('./opsPolicy.js');
      await enqueueOpsJob(env, {
        jobType: 'account_deletion_request',
        payload: {
          request_id: requestId,
          email,
          display_name: displayName || null,
          reason: reason || null,
          requested_at: nowIso,
          source: 'public_web_form',
        },
        priority: 85,
        idempotencyKey: `acct_del_req:${email}:${nowIso.slice(0, 10)}`,
        createdBy: 'public_web_form',
      });
      persisted = true;
    } catch {
      persisted = false;
    }

    try {
      await withAeonClient(env, async (client) => {
        await client.query(
          `INSERT INTO public.ops_moderation_queue
             (target_type, target_id, target_title, source, reason, details, priority, status, metadata)
           VALUES ('user', $1, $2, 'user_report', 'account_deletion_request', $3, 85, 'pending', $4::jsonb)
           ON CONFLICT (target_type, target_id) WHERE status IN ('pending', 'claimed', 'escalated')
           DO UPDATE SET updated_at = NOW(), details = EXCLUDED.details`,
          [
            email,
            displayName || email,
            reason || 'User requested permanent account deletion via web portal.',
            JSON.stringify({ request_id: requestId, email, requested_at: nowIso }),
          ]
        );
      });
      persisted = true;
    } catch {
      // Queue insert is best-effort if ops_jobs already succeeded
    }
  } else {
    try {
      const res = await supabaseServiceFetch(env, 'content_reports', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          reason: 'other',
          details: `[ACCOUNT_DELETION_REQUEST:${requestId}] email=${email} name=${displayName || '-'} note=${reason || '-'}`,
          status: 'open',
        }),
      });
      persisted = res.ok;
    } catch {
      persisted = false;
    }
  }

  return v1Json(
    request,
    {
      ok: true,
      data: {
        request_id: requestId,
        email,
        status: persisted ? 'queued' : 'received',
        estimated_completion: 'Within 7 business days (typically 24-48 hours)',
      },
      next_cursor: null,
      error: null,
    },
    202
  );
}

const AUDIO_QUALITY_VALUES = new Set(['auto', 'low', 'high']);
const AYAH_KEY_RE = /^\d{1,3}:\d{1,3}$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export function parsePageLimit(rawLimit, defaultLimit = 25, maxLimit = 100) {
  const n = Number(rawLimit);
  if (!Number.isFinite(n) || n <= 0) return defaultLimit;
  return Math.min(maxLimit, Math.max(1, Math.floor(n)));
}

export function decodeCursor(rawCursor) {
  if (!rawCursor) return null;
  const trimmed = String(rawCursor).trim();
  if (ISO_TS_RE.test(trimmed)) return trimmed;
  return null;
}

/**
 * Validates and filters mutable user preference fields.
 * Explicitly strips `role`, `verified_scholar_id`, and `id` to prevent privilege escalation.
 */
export function validatePreferencesPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const patch = {};

  if (body.display_name !== undefined) {
    const name = String(body.display_name).trim();
    if (name.length < 1 || name.length > 80) {
      return { ok: false, error: 'display_name must be between 1 and 80 characters' };
    }
    patch.display_name = name;
  }

  if (body.preferred_languages !== undefined) {
    if (!Array.isArray(body.preferred_languages) || body.preferred_languages.length > 8) {
      return { ok: false, error: 'preferred_languages must be an array of up to 8 language codes' };
    }
    const langs = body.preferred_languages
      .map((l) => String(l || '').trim().toLowerCase())
      .filter((l) => /^[a-z]{2,8}(-[a-z]{2,4})?$/.test(l));
    if (langs.length === 0) {
      return { ok: false, error: 'preferred_languages must contain valid ISO language codes' };
    }
    patch.preferred_languages = Array.from(new Set(langs));
  }

  if (body.default_qari_id !== undefined) {
    if (body.default_qari_id === null || body.default_qari_id === '') {
      patch.default_qari_id = null;
    } else if (UUID_RE.test(String(body.default_qari_id))) {
      patch.default_qari_id = String(body.default_qari_id);
    } else {
      return { ok: false, error: 'default_qari_id must be a valid UUID or null' };
    }
  }

  if (body.audio_quality_pref !== undefined) {
    const q = String(body.audio_quality_pref).trim().toLowerCase();
    if (!AUDIO_QUALITY_VALUES.has(q)) {
      return { ok: false, error: 'audio_quality_pref must be auto, low, or high' };
    }
    patch.audio_quality_pref = q;
  }

  if (body.sleep_exclude_taste !== undefined) {
    if (typeof body.sleep_exclude_taste !== 'boolean') {
      return { ok: false, error: 'sleep_exclude_taste must be a boolean' };
    }
    patch.sleep_exclude_taste = body.sleep_exclude_taste;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No valid preference fields provided' };
  }

  patch.updated_at = new Date().toISOString();
  return { ok: true, patch };
}

/**
 * Validates PUT /api/v1/me/playback-state payload.
 */
export function validatePlaybackStatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const trackId = body.track_id == null || body.track_id === '' ? null : String(body.track_id).trim();
  if (trackId !== null && !UUID_RE.test(trackId)) {
    return { ok: false, error: 'track_id must be a valid UUID or null' };
  }

  const positionMs = Number(body.position_ms ?? 0);
  if (!Number.isFinite(positionMs) || positionMs < 0 || positionMs > 86_400_000) {
    return { ok: false, error: 'position_ms must be between 0 and 86400000' };
  }

  let ayahKey = null;
  if (body.ayah_key !== undefined && body.ayah_key !== null && body.ayah_key !== '') {
    const k = String(body.ayah_key).trim();
    if (!AYAH_KEY_RE.test(k)) {
      return { ok: false, error: 'ayah_key must match format "<surah>:<ayah>" (e.g. "2:255")' };
    }
    ayahKey = k;
  }

  let queueIds = [];
  if (body.queue_ids !== undefined) {
    if (!Array.isArray(body.queue_ids) || body.queue_ids.length > 200) {
      return { ok: false, error: 'queue_ids must be an array of up to 200 track UUIDs' };
    }
    queueIds = body.queue_ids
      .map((id) => String(id || '').trim())
      .filter((id) => UUID_RE.test(id));
  }

  const playbackRate = Number(body.playback_rate ?? 1.0);
  if (!Number.isFinite(playbackRate) || playbackRate < 0.5 || playbackRate > 3.0) {
    return { ok: false, error: 'playback_rate must be between 0.5 and 3.0' };
  }

  return {
    ok: true,
    record: {
      track_id: trackId,
      position_ms: Math.floor(positionMs),
      ayah_key: ayahKey,
      queue_ids: queueIds,
      is_playing: Boolean(body.is_playing),
      playback_rate: playbackRate,
      updated_at: new Date().toISOString(),
    },
  };
}

/**
 * Dispatches all `/api/v1/me/*` and `/api/v1/account` routes.
 */
export async function handleLibraryV1Route(request, env, pathname, url) {
  // DELETE /api/v1/account — App Store & Play Store compliant permanent deletion (Aeon + Supabase Auth)
  if (pathname === '/api/v1/account') {
    if (request.method !== 'DELETE') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;

    let cascadeSummary = null;
    const uid = auth.user.id;
    const nowIso = new Date().toISOString();

    if (env.DATABASE_PRIMARY === 'aeon') {
      const { enqueueOpsJob, writeOpsAuditLog } = await import('./opsPolicy.js');
      try {
        const { summary, collectedR2Keys } = await purgeUserAeonRows(env, uid);
        const r2Summary = await collectAndDeleteUserR2Objects(env, uid, collectedR2Keys);
        cascadeSummary = { ...summary, r2: r2Summary };

        await enqueueOpsJob(env, {
          jobType: 'account_asset_purge',
          payload: { user_id: uid, requested_at: nowIso, extra_r2_keys: collectedR2Keys.slice(0, 100) },
          priority: 90,
          idempotencyKey: `account_purge:${uid}`,
          createdBy: uid,
        }).catch(() => {});

        await writeOpsAuditLog(env, {
          actor: { id: uid, email: auth.user.email || null, role: auth.profile?.role || 'listener', authMethod: 'supabase_jwt' },
          actorType: 'system',
          capability: 'users.self_delete',
          action: 'account.self_delete',
          targetType: 'user',
          targetId: uid,
          beforeState: { account_status: auth.profile?.account_status || 'active' },
          afterState: { account_status: 'deleted', deleted_at: nowIso },
          reason: 'User initiated permanent account deletion via /api/v1/account',
        }).catch(() => {});
      } catch {
        return v1Json(request, { ok: false, error: 'Unable to execute Aeon account deletion cascade' }, 502);
      }
    } else {
      try {
        const encUid = encodeURIComponent(uid);
        const extraR2Keys = [];

        // Gather user-owned R2 keys from Supabase tracks/books before deleting
        for (const q of [
          `tracks?or=(uploaded_by.eq.${encUid},uploader_user_id.eq.${encUid})&select=id,r2_hot_key,cover_url,video_poster_url`,
          `books?or=(uploaded_by.eq.${encUid},uploader_user_id.eq.${encUid})&select=id,pdf_url,cover_url`,
        ]) {
          const r = await supabaseServiceFetch(env, q).catch(() => null);
          if (r && r.ok) {
            const rows = await r.json().catch(() => []);
            for (const row of Array.isArray(rows) ? rows : []) {
              for (const val of [row.r2_hot_key, row.pdf_url, row.cover_url, row.video_poster_url]) {
                const k = extractOwnedR2KeyFromUrl(val, uid);
                if (k) extraR2Keys.push(k);
              }
            }
          }
        }

        const r2Summary = await collectAndDeleteUserR2Objects(env, uid, extraR2Keys);

        // Best-effort purge of extended user tables (vault, notifications, blocks, uploads)
        const delPaths = [
          `user_vault_collection_items?user_id=eq.${encUid}`,
          `user_vault_items?user_id=eq.${encUid}`,
          `user_vault_collections?user_id=eq.${encUid}`,
          `user_notification_prefs?user_id=eq.${encUid}`,
          `user_notifications?user_id=eq.${encUid}`,
          `user_push_devices?user_id=eq.${encUid}`,
          `user_push_tokens?user_id=eq.${encUid}`,
          `user_playback_state?user_id=eq.${encUid}`,
          `playback_sessions?user_id=eq.${encUid}`,
          `user_saved_tracks?user_id=eq.${encUid}`,
          `user_collection_items?user_id=eq.${encUid}`,
          `user_blocks?or=(blocker_user_id.eq.${encUid},blocked_creator_id.eq.${encUid})`,
          `creator_blocked_users?or=(creator_id.eq.${encUid},blocked_user_id.eq.${encUid})`,
          `creator_follows?user_id=eq.${encUid}`,
          `profile_follows?follower_id=eq.${encUid}`,
          `track_likes?user_id=eq.${encUid}`,
          `track_saves?user_id=eq.${encUid}`,
          `track_comments?user_id=eq.${encUid}`,
          `track_lyrics?created_by=eq.${encUid}`,
          `content_reports?reporter_user_id=eq.${encUid}`,
          `tracks?or=(uploaded_by.eq.${encUid},uploader_user_id.eq.${encUid})`,
          `books?or=(uploaded_by.eq.${encUid},uploader_user_id.eq.${encUid})`,
        ];
        await Promise.allSettled(
          delPaths.map((p) =>
            supabaseServiceFetch(env, p, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
          )
        );

        const rpcRes = await supabaseServiceFetch(env, 'rpc/delete_user_account_cascade', {
          method: 'POST',
          body: JSON.stringify({ target_user_id: uid }),
        });
        if (!rpcRes.ok) {
          cascadeSummary = { engine: 'supabase_rest_fallback', r2: r2Summary, deleted_at: nowIso };
        } else {
          const rpcData = await rpcRes.json().catch(() => ({}));
          cascadeSummary = { ...(rpcData && typeof rpcData === 'object' ? rpcData : { rpc: rpcData }), r2: r2Summary };
        }
      } catch {
        return v1Json(request, { ok: false, error: 'Unable to execute account deletion cascade' }, 502);
      }
    }

    // Remove the user from Supabase Auth via Admin API
    const { url: sbUrl, serviceKey } = getSupabaseConfig(env);
    if (serviceKey) {
      try {
        const authDelRes = await fetch(
          `${sbUrl}/auth/v1/admin/users/${encodeURIComponent(auth.user.id)}`,
          {
            method: 'DELETE',
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
            },
          }
        );
        if (!authDelRes.ok && authDelRes.status !== 404) {
          return v1Json(
            request,
            { ok: false, error: 'User data cleared, but Auth identity removal failed' },
            502
          );
        }
      } catch {
        return v1Json(request, { ok: false, error: 'Unable to reach Auth Admin API' }, 502);
      }
    }

    return v1Json(request, {
      ok: true,
      data: {
        deleted: true,
        user_id: auth.user.id,
        cascade_summary: cascadeSummary,
      },
      next_cursor: null,
      error: null,
    });
  }

  // All other routes live under /api/v1/me/*
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  if (env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_SUBJECT:userId};

  // GET /api/v1/me/profile
  if (pathname === '/api/v1/me/profile') {
    if (request.method !== 'GET') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    return v1Json(request, {
      ok: true,
      data: {
        id: auth.profile.id,
        email: auth.user.email || null,
        display_name: auth.profile.display_name,
        role: auth.profile.role,
        verified_scholar_id: auth.profile.verified_scholar_id || null,
        preferred_languages: auth.profile.preferred_languages || ['ur', 'ar', 'en'],
        default_qari_id: auth.profile.default_qari_id || null,
        audio_quality_pref: auth.profile.audio_quality_pref || 'auto',
        sleep_exclude_taste: auth.profile.sleep_exclude_taste ?? true,
      },
      next_cursor: null,
      error: null,
    });
  }

  // PATCH /api/v1/me/preferences
  if (pathname === '/api/v1/me/preferences') {
    if (request.method !== 'PATCH') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
    }
    const validated = validatePreferencesPatch(body);
    if (!validated.ok) {
      return v1Json(request, { ok: false, error: validated.error }, 400);
    }
    try {
      const res = await supabaseServiceFetch(
        env,
        `user_profiles?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(validated.patch),
        }
      );
      if (!res.ok) {
        return v1Json(request, { ok: false, error: 'Failed to update preferences' }, 500);
      }
      const rows = await res.json();
      return v1Json(request, {
        ok: true,
        data: Array.isArray(rows) ? rows[0] || validated.patch : validated.patch,
        next_cursor: null,
        error: null,
      });
    } catch {
      return v1Json(request, { ok: false, error: 'Preferences update error' }, 502);
    }
  }

  // GET /api/v1/me/saved
  if (pathname === '/api/v1/me/saved') {
    if (request.method !== 'GET') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    const limit = parsePageLimit(url.searchParams.get('limit'), 25, 100);
    const cursor = decodeCursor(url.searchParams.get('cursor'));
    const cursorFilter = cursor ? `&created_at=lt.${encodeURIComponent(cursor)}` : '';

    try {
      const res = await supabaseServiceFetch(
        env,
        `user_saved_tracks?user_id=eq.${encodeURIComponent(userId)}${cursorFilter}&select=track_id,created_at&order=created_at.desc&limit=${limit + 1}`
      );
      if (!res.ok) {
        return v1Json(request, { ok: false, error: 'Failed to load saved tracks' }, 500);
      }
      const rows = await res.json();
      const hasMore = Array.isArray(rows) && rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows || [];
      const nextCursor = hasMore ? items[items.length - 1]?.created_at || null : null;

      return v1Json(request, {
        ok: true,
        data: items.map((r) => ({
          track_id: r.track_id,
          created_at: r.created_at,
          stream_path: `/api/v1/stream/${r.track_id}`,
        })),
        next_cursor: nextCursor,
        error: null,
      });
    } catch {
      return v1Json(request, { ok: false, error: 'Saved tracks lookup error' }, 502);
    }
  }

  // POST / DELETE /api/v1/me/saved/:trackId
  if (pathname.startsWith('/api/v1/me/saved/')) {
    const trackId = decodeURIComponent(pathname.slice('/api/v1/me/saved/'.length).split('/')[0] || '').trim();
    if (!UUID_RE.test(trackId)) {
      return v1Json(request, { ok: false, error: 'Valid trackId UUID is required' }, 400);
    }

    if (request.method === 'POST') {
      try {
        const res = await supabaseServiceFetch(env, 'user_saved_tracks?on_conflict=user_id,track_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({ user_id: userId, track_id: trackId }),
        });
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Unable to save track' }, 500);
        }
        return v1Json(
          request,
          { ok: true, data: { track_id: trackId, saved: true }, next_cursor: null, error: null },
          201
        );
      } catch {
        return v1Json(request, { ok: false, error: 'Save track error' }, 502);
      }
    }

    if (request.method === 'DELETE') {
      try {
        const res = await supabaseServiceFetch(
          env,
          `user_saved_tracks?user_id=eq.${encodeURIComponent(userId)}&track_id=eq.${encodeURIComponent(trackId)}`,
          { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Unable to remove saved track' }, 500);
        }
        return v1Json(request, {
          ok: true,
          data: { track_id: trackId, saved: false },
          next_cursor: null,
          error: null,
        });
      } catch {
        return v1Json(request, { ok: false, error: 'Delete saved track error' }, 502);
      }
    }

    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  // GET / POST /api/v1/me/playlists
  if (pathname === '/api/v1/me/playlists') {
    if (request.method === 'GET') {
      const limit = parsePageLimit(url.searchParams.get('limit'), 25, 100);
      const cursor = decodeCursor(url.searchParams.get('cursor'));
      const cursorFilter = cursor ? `&updated_at=lt.${encodeURIComponent(cursor)}` : '';
      try {
        const res = await supabaseServiceFetch(
          env,
          `user_playlists?user_id=eq.${encodeURIComponent(userId)}${cursorFilter}&select=id,title,description,is_public,created_at,updated_at,playlist_tracks(track_id,position)&order=updated_at.desc&limit=${limit + 1}`
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to load playlists' }, 500);
        }
        const rows = await res.json();
        const hasMore = Array.isArray(rows) && rows.length > limit;
        const items = hasMore ? rows.slice(0, limit) : rows || [];
        const nextCursor = hasMore ? items[items.length - 1]?.updated_at || null : null;

        return v1Json(request, {
          ok: true,
          data: items.map((pl) => ({
            id: pl.id,
            title: pl.title,
            description: pl.description,
            is_public: pl.is_public,
            created_at: pl.created_at,
            updated_at: pl.updated_at,
            track_count: Array.isArray(pl.playlist_tracks) ? pl.playlist_tracks.length : 0,
            tracks: Array.isArray(pl.playlist_tracks)
              ? pl.playlist_tracks.sort((a, b) => a.position - b.position)
              : [],
          })),
          next_cursor: nextCursor,
          error: null,
        });
      } catch {
        return v1Json(request, { ok: false, error: 'Playlists lookup error' }, 502);
      }
    }

    if (request.method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
      }
      const title = String(body?.title || '').trim();
      if (title.length < 1 || title.length > 120) {
        return v1Json(
          request,
          { ok: false, error: 'Playlist title must be between 1 and 120 characters' },
          400
        );
      }
      const description = body?.description ? String(body.description).trim().slice(0, 500) : null;
      const isPublic = Boolean(body?.is_public);

      try {
        const res = await supabaseServiceFetch(env, 'user_playlists', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            user_id: userId,
            title,
            description,
            is_public: isPublic,
          }),
        });
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to create playlist' }, 500);
        }
        const rows = await res.json();
        return v1Json(
          request,
          {
            ok: true,
            data: Array.isArray(rows) ? rows[0] : rows,
            next_cursor: null,
            error: null,
          },
          201
        );
      } catch {
        return v1Json(request, { ok: false, error: 'Create playlist error' }, 502);
      }
    }

    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  // POST /api/v1/me/playlists/:id/tracks  &  DELETE /api/v1/me/playlists/:id/tracks/:trackId
  const playlistTracksMatch = pathname.match(
    /^\/api\/v1\/me\/playlists\/([^/]+)\/tracks(?:\/([^/]+))?$/
  );
  if (playlistTracksMatch) {
    const playlistId = decodeURIComponent(playlistTracksMatch[1] || '').trim();
    const pathTrackId = playlistTracksMatch[2]
      ? decodeURIComponent(playlistTracksMatch[2]).trim()
      : null;

    if (!UUID_RE.test(playlistId)) {
      return v1Json(request, { ok: false, error: 'Valid playlist UUID is required' }, 400);
    }

    // Verify playlist ownership strictly server-side
    try {
      const ownRes = await supabaseServiceFetch(
        env,
        `user_playlists?id=eq.${encodeURIComponent(playlistId)}&user_id=eq.${encodeURIComponent(userId)}&select=id&limit=1`
      );
      const ownRows = ownRes.ok ? await ownRes.json() : [];
      if (!Array.isArray(ownRows) || ownRows.length === 0) {
        return v1Json(request, { ok: false, error: 'Playlist not found or access denied' }, 404);
      }
    } catch {
      return v1Json(request, { ok: false, error: 'Playlist verification error' }, 502);
    }

    if (request.method === 'POST' && !pathTrackId) {
      let body;
      try {
        body = await request.json();
      } catch {
        return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
      }
      const trackId = String(body?.track_id || '').trim();
      if (!UUID_RE.test(trackId)) {
        return v1Json(request, { ok: false, error: 'Valid track_id UUID is required' }, 400);
      }
      const position =
        Number.isFinite(Number(body?.position)) && Number(body.position) >= 0
          ? Math.floor(Number(body.position))
          : 0;

      try {
        const res = await supabaseServiceFetch(
          env,
          'playlist_tracks?on_conflict=playlist_id,track_id',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({
              playlist_id: playlistId,
              track_id: trackId,
              position,
            }),
          }
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to add track to playlist' }, 500);
        }
        // Touch parent playlist updated_at
        await supabaseServiceFetch(
          env,
          `user_playlists?id=eq.${encodeURIComponent(playlistId)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ updated_at: new Date().toISOString() }),
          }
        ).catch(() => {});

        return v1Json(
          request,
          {
            ok: true,
            data: { playlist_id: playlistId, track_id: trackId, position },
            next_cursor: null,
            error: null,
          },
          201
        );
      } catch {
        return v1Json(request, { ok: false, error: 'Add playlist track error' }, 502);
      }
    }

    if (request.method === 'DELETE' && pathTrackId) {
      if (!UUID_RE.test(pathTrackId)) {
        return v1Json(request, { ok: false, error: 'Valid trackId UUID is required' }, 400);
      }
      try {
        const res = await supabaseServiceFetch(
          env,
          `playlist_tracks?playlist_id=eq.${encodeURIComponent(playlistId)}&track_id=eq.${encodeURIComponent(pathTrackId)}`,
          { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to remove track from playlist' }, 500);
        }
        return v1Json(request, {
          ok: true,
          data: { playlist_id: playlistId, track_id: pathTrackId, removed: true },
          next_cursor: null,
          error: null,
        });
      } catch {
        return v1Json(request, { ok: false, error: 'Remove playlist track error' }, 502);
      }
    }

    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  // GET / PUT /api/v1/me/playback-state
  if (pathname === '/api/v1/me/playback-state') {
    if (request.method === 'GET') {
      try {
        const res = await supabaseServiceFetch(
          env,
          `user_playback_state?user_id=eq.${encodeURIComponent(userId)}&select=track_id,position_ms,ayah_key,queue_ids,is_playing,playback_rate,updated_at&limit=1`
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to load playback state' }, 500);
        }
        const rows = await res.json();
        return v1Json(request, {
          ok: true,
          data: Array.isArray(rows) ? rows[0] || null : null,
          next_cursor: null,
          error: null,
        });
      } catch {
        return v1Json(request, { ok: false, error: 'Playback state lookup error' }, 502);
      }
    }

    if (request.method === 'PUT') {
      let body;
      try {
        body = await request.json();
      } catch {
        return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
      }
      const validated = validatePlaybackStatePayload(body);
      if (!validated.ok) {
        return v1Json(request, { ok: false, error: validated.error }, 400);
      }

      try {
        const res = await supabaseServiceFetch(
          env,
          'user_playback_state?on_conflict=user_id',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({
              user_id: userId,
              ...validated.record,
            }),
          }
        );
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to persist playback state' }, 500);
        }
        const rows = await res.json();
        return v1Json(request, {
          ok: true,
          data: Array.isArray(rows) ? rows[0] || validated.record : validated.record,
          next_cursor: null,
          error: null,
        });
      } catch {
        return v1Json(request, { ok: false, error: 'Playback state persist error' }, 502);
      }
    }

    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  // POST / DELETE /api/v1/me/push-token (Android FCM / iOS APNs / Web Push)
  if (pathname === '/api/v1/me/push-token') {
    if (request.method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return v1Json(request, { ok: false, error: 'Invalid JSON request body' }, 400);
      }
      const platform = String(body?.platform || 'android_fcm').trim().toLowerCase();
      const token = String(body?.token || '').trim();
      const deviceName = body?.device_name ? String(body.device_name).trim().slice(0, 80) : null;
      if (!['android_fcm', 'ios_apns', 'web_push'].includes(platform)) {
        return v1Json(request, { ok: false, error: 'platform must be android_fcm, ios_apns, or web_push' }, 400);
      }
      if (token.length < 16 || token.length > 512) {
        return v1Json(request, { ok: false, error: 'Valid push token is required' }, 400);
      }
      try {
        const res = await supabaseServiceFetch(env, 'user_push_tokens?on_conflict=user_id,token', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            user_id: userId,
            platform,
            token,
            device_name: deviceName,
            updated_at: new Date().toISOString(),
          }),
        });
        if (!res.ok) {
          return v1Json(request, { ok: false, error: 'Failed to register push token' }, 500);
        }
        return v1Json(
          request,
          { ok: true, data: { registered: true, platform }, next_cursor: null, error: null },
          201
        );
      } catch {
        return v1Json(request, { ok: false, error: 'Push token registration error' }, 502);
      }
    }

    if (request.method === 'DELETE') {
      const token = String(url.searchParams.get('token') || '').trim();
      if (!token) {
        return v1Json(request, { ok: false, error: 'token query param is required' }, 400);
      }
      await supabaseServiceFetch(
        env,
        `user_push_tokens?user_id=eq.${encodeURIComponent(userId)}&token=eq.${encodeURIComponent(token)}`,
        { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
      ).catch(() => {});
      return v1Json(request, { ok: true, data: { removed: true }, next_cursor: null, error: null });
    }

    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  return v1Json(request, { ok: false, error: 'Unknown /api/v1 endpoint' }, 404);
}
