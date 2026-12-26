/**
 * Taffarus — Unified Creator Admin API (`/api/admin/creator/*`)
 *
 * Eliminates browser-direct Supabase Postgres admin mutations by routing
 * CreatorAdminScreen operations through the Worker (Aeon when `DATABASE_PRIMARY === 'aeon'`).
 *
 * Every endpoint enforces `requireAuth(request, env, ['admin', 'super_admin'])`
 * (verifies JWT, active non-banned status, session revocation, and DB role).
 */

import {
  UUID_RE,
  requireAuth,
  supabaseServiceFetch,
  v1Json,
} from '../authMiddleware.js';

const CREATOR_ADMIN_PREFIX = '/api/admin/creator/';
const ALLOWED_ROLES = new Set(['listener', 'creator', 'admin', 'super_admin']);

export function isCreatorAdminPath(pathname) {
  return pathname.startsWith(CREATOR_ADMIN_PREFIX);
}

export async function handleCreatorAdminRoute(request, env, pathname, url) {
  if (!isCreatorAdminPath(pathname)) return null;

  const auth = await requireAuth(request, env, ['admin', 'super_admin']);
  if (!auth.ok) return auth.response;

  // GET /api/admin/creator/creators?limit=500&offset=0
  if (pathname === '/api/admin/creator/creators' && request.method === 'GET') {
    const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit') || 500)));
    const offset = Math.max(0, Math.min(5000, Number(url.searchParams.get('offset') || 0)));
    const res = await supabaseServiceFetch(
      env,
      `creator_profiles?select=*&order=created_at.desc&limit=${limit + 1}&offset=${offset}`
    );
    if (!res.ok) {
      return v1Json(request, { ok: false, error: 'Failed to load creator profiles' }, 502);
    }
    const rows = await res.json().catch(() => []);
    const list = Array.isArray(rows) ? rows : [];
    const hasMore = list.length > limit;
    return v1Json(request, {
      ok: true,
      data: { creators: list.slice(0, limit), limit, offset, has_more: hasMore },
      next_cursor: hasMore ? String(offset + limit) : null,
      error: null,
    });
  }

  // PATCH /api/admin/creator/creators/:id
  const creatorMatch = pathname.match(/^\/api\/admin\/creator\/creators\/([0-9a-f-]{36})$/i);
  if (creatorMatch && request.method === 'PATCH') {
    const targetId = creatorMatch[1];
    if (!UUID_RE.test(targetId)) {
      return v1Json(request, { ok: false, error: 'Invalid creator UUID' }, 400);
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const patch = {};
    if (typeof body.is_verified === 'boolean') patch.is_verified = body.is_verified;
    if (typeof body.is_banned === 'boolean') {
      patch.is_banned = body.is_banned;
      patch.account_status = body.is_banned ? 'suspended' : 'active';
      if (body.is_banned) patch.session_revoked_at = new Date().toISOString();
    }
    if (typeof body.ban_reason === 'string' || body.ban_reason === null) {
      patch.ban_reason = body.ban_reason ? String(body.ban_reason).trim().slice(0, 400) : null;
    }
    if (typeof body.daily_upload_limit === 'number' && Number.isFinite(body.daily_upload_limit)) {
      patch.daily_upload_limit = Math.max(0, Math.min(500, Math.floor(body.daily_upload_limit)));
    }
    if (typeof body.role === 'string') {
      const nextRole = body.role.trim().toLowerCase();
      if (!ALLOWED_ROLES.has(nextRole)) {
        return v1Json(request, { ok: false, error: 'Invalid role value' }, 400);
      }
      patch.role = nextRole;
    }

    if (Object.keys(patch).length === 0) {
      return v1Json(request, { ok: false, error: 'No valid fields provided' }, 400);
    }

    const res = await supabaseServiceFetch(env, `creator_profiles?id=eq.${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      return v1Json(request, { ok: false, error: 'Failed to update creator flags' }, 502);
    }
    // Mirror suspension/ban state onto user_profiles so requireAuth enforces it immediately
    if (typeof patch.is_banned === 'boolean') {
      await supabaseServiceFetch(env, `user_profiles?id=eq.${encodeURIComponent(targetId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          is_banned: patch.is_banned,
          account_status: patch.account_status,
          ...(patch.session_revoked_at ? { session_revoked_at: patch.session_revoked_at } : {}),
        }),
      }).catch(() => {});
    }

    const rows = await res.json().catch(() => []);
    return v1Json(request, { ok: true, data: { creator: Array.isArray(rows) ? rows[0] || null : null }, error: null });
  }

  // GET /api/admin/creator/uploads?limit=300&offset=0
  if (pathname === '/api/admin/creator/uploads' && request.method === 'GET') {
    const limit = Math.max(1, Math.min(300, Number(url.searchParams.get('limit') || 300)));
    const offset = Math.max(0, Math.min(5000, Number(url.searchParams.get('offset') || 0)));
    const [tracksRes, booksRes] = await Promise.all([
      supabaseServiceFetch(
        env,
        `tracks?select=id,title,native_title,album_or_collection,cover_url,audio_320k_url,audio_64k_url,duration_sec,language,surah_number,poet_name,status,uploaded_by,ia_identifier,ia_filename,created_at&uploaded_by=not.is.null&order=created_at.desc&limit=${limit}&offset=${offset}`
      ),
      supabaseServiceFetch(
        env,
        `books?select=id,title,native_title,language,category,cover_url,pdf_url,page_count,file_size_mb,description,publisher,status,uploaded_by,ia_identifier,ia_filename,created_at&uploaded_by=not.is.null&order=created_at.desc&limit=${limit}&offset=${offset}`
      ),
    ]);
    if (!tracksRes.ok || !booksRes.ok) {
      return v1Json(request, { ok: false, error: 'Failed to load community uploads' }, 502);
    }
    const [tracks, books] = await Promise.all([
      tracksRes.json().catch(() => []),
      booksRes.json().catch(() => []),
    ]);
    return v1Json(request, {
      ok: true,
      data: {
        tracks: Array.isArray(tracks) ? tracks : [],
        books: Array.isArray(books) ? books : [],
        limit,
        offset,
      },
      error: null,
    });
  }

  // GET /api/admin/creator/lyrics/pending?limit=100
  if (pathname === '/api/admin/creator/lyrics/pending' && request.method === 'GET') {
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 100)));
    const res = await supabaseServiceFetch(
      env,
      `track_lyrics?select=id,track_id,poet_name,primary_lang,sync_type,is_verified,plain_text,lines_json,created_at&is_verified=eq.false&order=created_at.desc&limit=${limit}`
    );
    if (!res.ok) {
      return v1Json(request, { ok: false, error: 'Failed to load pending lyrics' }, 502);
    }
    const rows = await res.json().catch(() => []);
    const list = Array.isArray(rows) ? rows : [];
    const trackIds = Array.from(new Set(list.map((r) => r?.track_id).filter((id) => UUID_RE.test(String(id || '')))));
    const titleById = new Map();
    if (trackIds.length > 0) {
      const tRes = await supabaseServiceFetch(
        env,
        `tracks?select=id,title&id=in.(${trackIds.map((id) => encodeURIComponent(id)).join(',')})`
      );
      if (tRes.ok) {
        const tRows = await tRes.json().catch(() => []);
        if (Array.isArray(tRows)) {
          for (const t of tRows) titleById.set(t.id, t.title);
        }
      }
    }
    return v1Json(request, {
      ok: true,
      data: {
        lyrics: list.map((r) => ({
          ...r,
          track_title: titleById.get(r.track_id) || r.track_id,
        })),
      },
      error: null,
    });
  }

  // POST /api/admin/creator/lyrics/:id/approve
  const approveMatch = pathname.match(/^\/api\/admin\/creator\/lyrics\/([0-9a-f-]{36})\/approve$/i);
  if (approveMatch && request.method === 'POST') {
    const lyricsId = approveMatch[1];
    const res = await supabaseServiceFetch(env, `track_lyrics?id=eq.${encodeURIComponent(lyricsId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        is_verified: true,
        approved_by: auth.user.id,
        approved_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      return v1Json(request, { ok: false, error: 'Failed to approve lyrics' }, 502);
    }
    return v1Json(request, { ok: true, data: { id: lyricsId, approved: true }, error: null });
  }

  // DELETE /api/admin/creator/lyrics/:id
  const rejectMatch = pathname.match(/^\/api\/admin\/creator\/lyrics\/([0-9a-f-]{36})$/i);
  if (rejectMatch && request.method === 'DELETE') {
    const lyricsId = rejectMatch[1];
    const res = await supabaseServiceFetch(env, `track_lyrics?id=eq.${encodeURIComponent(lyricsId)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    if (!res.ok) {
      return v1Json(request, { ok: false, error: 'Failed to reject lyrics' }, 502);
    }
    return v1Json(request, { ok: true, data: { id: lyricsId, deleted: true }, error: null });
  }

  return v1Json(request, { ok: false, error: 'Not found' }, 404);
}
