/**
 * Taffarus Clips v2 Worker API Routes (`worker/clipsV2Routes.js`)
 *
 * Implements:
 *  - POST /api/clips/like        : Atomic idempotent like toggle (supports double-tap force_like)
 *  - POST /api/clips/views       : Batch-sync watched >=2500ms clips to user_clip_views
 *  - GET  /api/clips/cursor-feed : Deterministic (rank_score, clip_id) keyset cursor feed
 */

import { hasAeonBinding, withAeonClient } from './aeonClient.js';
import { databaseFetch } from './aeonRest.js';
import { extractBearerToken, requireAuth } from './authMiddleware.js';

const SAFE_ACTOR_RE = /^[a-zA-Z0-9:_-]{4,120}$/;
const DEFAULT_SUPABASE_URL = 'https://nnfziizfwyicqfddckyk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5uZnppaXpmd3lpY3FmZGRja3lrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzOTg2MDcsImV4cCI6MjExMTk3NDYwN30.TULRK4Z_kQVaKJEQ-15wSEK8pKHiDcK0mrNSUBT2brg';

const CLIPS_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Lawaih-User, X-Device-Id',
  'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
  'X-Content-Type-Options': 'nosniff',
};

function jsonResp(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CLIPS_CORS_HEADERS,
    },
  });
}

async function resolveActorId(request, env, fallbackBodyActor = '') {
  if (extractBearerToken(request)) {
    const auth = await requireAuth(request, env).catch(() => null);
    if (auth?.ok && auth.user?.id) {
      return `u:${auth.user.id}`;
    }
  }
  const rawGuest = String(
    request.headers.get('X-Device-Id') ||
      request.headers.get('X-Lawaih-User') ||
      fallbackBodyActor ||
      ''
  ).trim();
  if (rawGuest && SAFE_ACTOR_RE.test(rawGuest)) {
    return rawGuest.startsWith('g:') || rawGuest.startsWith('u:') ? rawGuest : `g:${rawGuest}`;
  }
  return null;
}

async function callSupabaseRpc(env, rpcName, params) {
  const url = (env?.SUPABASE_URL || env?.EXPO_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, '');
  const key =
    env?.SUPABASE_SERVICE_ROLE_KEY ||
    env?.SUPABASE_ANON_KEY ||
    env?.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_ANON_KEY;

  const res = await databaseFetch(env, `${url}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

export async function handleClipLikeToggleApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CLIPS_CORS_HEADERS });
  if (request.method !== 'POST') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const clipId = String(body?.clip_id || '').trim();
  const forceLike = Boolean(body?.force_like);
  const actorId = await resolveActorId(request, env, body?.actor_id || body?.device_id || '');
  if (!clipId || clipId.length > 180) {
    return jsonResp({ ok: false, error: 'clip_id is required' }, 400);
  }
  if (!actorId) {
    return jsonResp({ ok: false, error: 'actor_id or device_id is required' }, 401);
  }

  if (hasAeonBinding(env)) {
    try {
      const row = await withAeonClient(env, async (client) => {
        const res = await client.query(
          'SELECT public.rpc_toggle_clip_like($1, $2, $3) AS payload',
          [actorId, clipId, forceLike]
        );
        return res.rows?.[0]?.payload || null;
      });
      if (row) return jsonResp(row, row.ok === false ? 400 : 200);
    } catch {
      // Fall through to Supabase REST RPC
    }
  }

  const rpc = await callSupabaseRpc(env, 'rpc_toggle_clip_like', {
    p_actor_id: actorId,
    p_clip_id: clipId,
    p_force_like: forceLike,
  });
  if (rpc.ok && rpc.data) return jsonResp(rpc.data, 200);
  return jsonResp({ ok: false, error: 'Like toggle unavailable' }, 502);
}

export async function handleClipViewsBatchApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CLIPS_CORS_HEADERS });
  if (request.method !== 'POST') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const actorId = await resolveActorId(request, env, body?.actor_id || body?.device_id || '');
  const views = Array.isArray(body?.views) ? body.views.slice(0, 100) : [];
  if (!actorId) return jsonResp({ ok: false, error: 'actor_id required' }, 401);
  if (views.length === 0) return jsonResp({ ok: true, processed: 0 }, 200);

  if (hasAeonBinding(env)) {
    try {
      const row = await withAeonClient(env, async (client) => {
        const res = await client.query(
          'SELECT public.rpc_record_clip_views_batch($1, $2::jsonb) AS payload',
          [actorId, JSON.stringify(views)]
        );
        return res.rows?.[0]?.payload || null;
      });
      if (row) return jsonResp(row, 200);
    } catch {
      // Fall through
    }
  }

  const rpc = await callSupabaseRpc(env, 'rpc_record_clip_views_batch', {
    p_actor_id: actorId,
    p_views: views,
  });
  if (rpc.ok && rpc.data) return jsonResp(rpc.data, 200);
  return jsonResp({ ok: true, processed: 0, deferred: true }, 202);
}

export async function handleClipsCursorFeedApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CLIPS_CORS_HEADERS });
  if (request.method !== 'GET') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);

  const url = new URL(request.url);
  const actorId =
    (await resolveActorId(request, env, url.searchParams.get('actor_id') || '')) || 'anon_guest';
  const category = (url.searchParams.get('category') || '').trim() || null;
  const rawScore = url.searchParams.get('cursor_score');
  const cursorScore = rawScore !== null && rawScore !== '' && Number.isFinite(Number(rawScore))
    ? Number(rawScore)
    : null;
  const cursorId = (url.searchParams.get('cursor_id') || '').trim() || null;
  const limit = Math.max(1, Math.min(50, Number.parseInt(url.searchParams.get('limit') || '20', 10) || 20));

  let rows = [];
  if (hasAeonBinding(env)) {
    try {
      rows = await withAeonClient(env, async (client) => {
        const res = await client.query(
          'SELECT * FROM public.rpc_get_clips_cursor_feed($1, $2, $3, $4, $5)',
          [actorId, category, cursorScore, cursorId, limit]
        );
        return res.rows || [];
      });
    } catch {
      rows = [];
    }
  } else {
    const rpc = await callSupabaseRpc(env, 'rpc_get_clips_cursor_feed', {
      p_actor_id: actorId,
      p_category: category,
      p_cursor_score: cursorScore,
      p_cursor_id: cursorId,
      p_limit: limit,
    });
    if (rpc.ok && Array.isArray(rpc.data)) rows = rpc.data;
  }

  const last = rows.length > 0 ? rows[rows.length - 1] : null;
  const nextCursor = last
    ? {
        cursor_score: Number(last.rank_score ?? 0),
        cursor_id: String(last.clip_id ?? ''),
      }
    : null;

  return jsonResp({ ok: true, clips: rows, next_cursor: nextCursor }, 200);
}
