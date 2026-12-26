/**
 * Taffarus — Social Corner (Public Read/Share Gallery) & Super Admin Panel API
 *
 * Database:  YugabyteDB Aeon (PostgreSQL 19.0) via Cloudflare Hyperdrive (`env.AEON_DB`)
 * Media:     Cloudflare R2 (`env.MAIN_R2`, served via `env.MEDIA_ORIGIN`)
 * Auth:      Supabase Auth JWT verification + strict email whitelist on ALL `/api/admin/*` routes
 */

import { withAeonClient } from '../aeonClient.js';
import {
  buildAuthHeaders,
  extractBearerToken,
  getSupabaseConfig,
  handleV1Preflight,
  UUID_RE,
} from '../authMiddleware.js';
import { checkRateLimit } from '../rateLimit.js';

export const OFFICIAL_PROFILE_ID = '0d2cbde6-a314-4440-8a3e-3636d17f6609';

export const SOCIAL_GROUPS = [
  'Daily & Knowledge',
  'Festivals & Months',
  'Sacred Nights & Days',
  'Gatherings & Mehfils',
];

const SOCIAL_GROUP_SET = new Set(SOCIAL_GROUPS);
const VALID_ROLES = new Set(['user', 'listener', 'creator', 'admin', 'super_admin']);
const VALID_STATUSES = new Set(['active', 'shadow_limited', 'suspended']);
const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/jfif', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);
const EXT_TO_CONTENT_TYPE = new Map([
  ['jpg', { ext: 'jpg', contentType: 'image/jpeg' }],
  ['jpeg', { ext: 'jpg', contentType: 'image/jpeg' }],
  ['jfif', { ext: 'jpg', contentType: 'image/jpeg' }],
  ['png', { ext: 'png', contentType: 'image/png' }],
  ['webp', { ext: 'webp', contentType: 'image/webp' }],
  ['gif', { ext: 'gif', contentType: 'image/gif' }],
]);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function cleanText(value, maxLen = 200) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function safeFileName(title, ext = 'jpg') {
  const base = slugify(title) || 'tafarrus-poster';
  return `${base}.${ext}`;
}

function adminJson(request, payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildAuthHeaders(request),
  });
}

function publicJson(payload, status = 200, maxAge = 0) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': maxAge > 0 ? `public, max-age=${maxAge}, s-maxage=${maxAge}` : 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  return new Response(JSON.stringify(payload), { status, headers });
}

function stealthNotFound(request) {
  return new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
    status: 404,
    headers: buildAuthHeaders(request),
  });
}

/**
 * Strictly verifies Supabase JWT AND enforces `SUPER_ADMIN_EMAILS` whitelist.
 * - Missing/invalid token -> 401
 * - Valid token NOT in whitelist -> 404 (never expose admin API existence)
 */
async function requireSuperAdmin(request, env) {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: adminJson(request, { ok: false, error: 'Authentication required' }, 401),
    };
  }
  const { url, serviceKey, anonKey } = getSupabaseConfig(env);
  const apiKey = serviceKey || anonKey;
  if (!apiKey) {
    return {
      ok: false,
      response: adminJson(request, { ok: false, error: 'Auth unavailable' }, 503),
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
        response: adminJson(request, { ok: false, error: 'Invalid session' }, 401),
      };
    }
    authUser = await res.json();
  } catch {
    return {
      ok: false,
      response: adminJson(request, { ok: false, error: 'Auth verification failed' }, 502),
    };
  }

  const email = String(authUser?.email || '').trim().toLowerCase();
  const allowed = String(env.SUPER_ADMIN_EMAILS || '').split(',').map(value => value.trim().toLowerCase());
  if (!email || !allowed.includes(email)) {
    return { ok: false, response: stealthNotFound(request) };
  }

  // Enforce ban, suspension, or deletion status even for allowlisted emails
  if (env?.AEON_DB && authUser?.id && UUID_RE.test(authUser.id)) {
    try {
      const profileCheck = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `SELECT is_banned, account_status FROM public.user_profiles WHERE id = $1 LIMIT 1`,
          [authUser.id]
        );
        return res.rows[0] || null;
      });
      if (
        profileCheck &&
        (profileCheck.is_banned ||
          String(profileCheck.account_status || 'active').toLowerCase() !== 'active')
      ) {
        return {
          ok: false,
          response: adminJson(request, { ok: false, error: 'Account is suspended' }, 403),
        };
      }
    } catch {
      // Fail closed if profile table cannot be verified when Aeon is active
      return {
        ok: false,
        response: adminJson(request, { ok: false, error: 'Account status verification unavailable' }, 503),
      };
    }
  }

  return { ok: true, user: authUser, email };
}

function isHandledAdminPath(pathname) {
  return (
    pathname === '/api/admin/verify' ||
    pathname === '/api/admin/overview' ||
    pathname === '/api/admin/search' ||
    pathname === '/api/admin/system' ||
    pathname.startsWith('/api/admin/social/') ||
    pathname === '/api/admin/users' ||
    pathname.startsWith('/api/admin/users/') ||
    pathname.startsWith('/api/admin/reciters/') ||
    pathname.startsWith('/api/admin/authors/') ||
    pathname === '/api/admin/content' ||
    pathname.startsWith('/api/admin/content/')
  );
}

/**
 * Public Social Corner API (`/api/social/*`) — read & share/download counters ONLY.
 */
export async function handleSocialCornerPublicRoute(request, env, pathname, url) {
  if (!pathname.startsWith('/api/social/')) return null;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  try {
    // GET /api/social/categories
    if (request.method === 'GET' && pathname === '/api/social/categories') {
      const data = await withAeonClient(env, async (db) => {
        const [profRes, catRes] = await Promise.all([
          db.query(
            `SELECT id, display_name, handle, avatar_url, is_official
             FROM public.user_profiles
             WHERE id = $1::uuid
             LIMIT 1`,
            [OFFICIAL_PROFILE_ID]
          ),
          db.query(
            `SELECT c.id, c.group_name, c.name, c.slug, c.aliases, c.sort_order,
                    COUNT(p.id) FILTER (WHERE p.is_unlisted = false)::int AS post_count
             FROM public.social_categories c
             LEFT JOIN public.social_posts p ON p.category_id = c.id
             GROUP BY c.id
             ORDER BY c.sort_order ASC, c.name ASC`
          ),
        ]);
        const officialProfile = profRes.rows[0] || {
          id: OFFICIAL_PROFILE_ID,
          display_name: 'Taffarus',
          handle: 'taffarus',
          avatar_url: '/logo-mark.png',
          is_official: true,
        };
        return {
          ok: true,
          officialProfile,
          groups: SOCIAL_GROUPS,
          categories: catRes.rows,
        };
      });
      return publicJson(data, 200, 60);
    }

    // GET /api/social/posts?group=&category=&q=&limit=&offset=
    if (request.method === 'GET' && pathname === '/api/social/posts') {
      const group = String(url.searchParams.get('group') || '').trim();
      const category = String(url.searchParams.get('category') || '').trim();
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      const limit = Math.max(1, Math.min(60, Number(url.searchParams.get('limit') || 36)));
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

      const data = await withAeonClient(env, async (db) => {
        const where = ['p.is_unlisted = false'];
        const params = [];
        if (group && group !== 'All' && SOCIAL_GROUP_SET.has(group)) {
          params.push(group);
          where.push(`c.group_name = $${params.length}`);
        }
        if (category && category !== 'all') {
          params.push(category);
          where.push(`(c.id = $${params.length} OR c.slug = $${params.length})`);
        }
        if (q) {
          params.push(`%${q}%`);
          const likeIdx = params.length;
          params.push(q);
          const rawIdx = params.length;
          where.push(
            `(p.title ILIKE $${likeIdx} OR c.name ILIKE $${likeIdx} OR c.aliases ILIKE $${likeIdx} OR c.group_name ILIKE $${likeIdx}
              OR public.taffarus_norm_text(p.title || ' ' || c.name || ' ' || coalesce(c.aliases, '')) LIKE '%' || public.taffarus_norm_text($${rawIdx}) || '%')`
          );
        }
        const whereSql = `WHERE ${where.join(' AND ')}`;
        params.push(limit, offset);
        const rowsRes = await db.query(
          `SELECT
             p.id, p.title, p.category_id, p.image_url, p.author_id,
             p.downloads_count::int AS downloads_count,
             p.shares_count::int AS shares_count,
             COALESCE(p.likes_count, 0)::int AS likes_count,
             p.is_featured, p.created_at,
             c.group_name, c.name AS category_name, c.slug AS category_slug, c.aliases AS category_aliases,
             COALESCE(u.display_name, 'Taffarus') AS author_name,
             COALESCE(u.avatar_url, '/logo-mark.png') AS author_avatar_url,
             COALESCE(u.is_official, true) AS author_is_official
           FROM public.social_posts p
           JOIN public.social_categories c ON c.id = p.category_id
           LEFT JOIN public.user_profiles u ON u.id = p.author_id
           ${whereSql}
           ORDER BY p.is_featured DESC, p.created_at DESC
           LIMIT $${params.length - 1} OFFSET $${params.length}`,
          params
        );
        const cntRes = await db.query(
          `SELECT COUNT(*)::int AS total
           FROM public.social_posts p
           JOIN public.social_categories c ON c.id = p.category_id
           ${whereSql}`,
          params.slice(0, params.length - 2)
        );
        return {
          ok: true,
          posts: rowsRes.rows,
          total: cntRes.rows[0]?.total ?? rowsRes.rows.length,
          limit,
          offset,
        };
      });
      return publicJson(data, 200, q ? 0 : 30);
    }

    // POST /api/social/posts/:id/download, /share, /like, or /unlike
    const metricMatch = pathname.match(/^\/api\/social\/posts\/([A-Za-z0-9_-]{3,80})\/(download|share|like|unlike)$/);
    if (request.method === 'POST' && metricMatch) {
      const rate = checkRateLimit(request, { bucket: 'social_metric', maxRequests: 120, windowMs: 60_000 });
      if (!rate.allowed) return rate.response;
      const [, postId, action] = metricMatch;
      const updateExpr =
        action === 'download'
          ? 'downloads_count = downloads_count + 1'
          : action === 'share'
          ? 'shares_count = shares_count + 1'
          : action === 'like'
          ? 'likes_count = COALESCE(likes_count, 0) + 1'
          : 'likes_count = GREATEST(0, COALESCE(likes_count, 0) - 1)';
      const out = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `UPDATE public.social_posts
           SET ${updateExpr}, updated_at = now()
           WHERE id = $1 AND is_unlisted = false
           RETURNING id,
                     downloads_count::int AS downloads_count,
                     shares_count::int AS shares_count,
                     COALESCE(likes_count, 0)::int AS likes_count`,
          [postId]
        );
        return res.rows[0] || null;
      });
      if (!out) return publicJson({ ok: false, error: 'Poster not found' }, 404);
      return publicJson({ ok: true, post: out }, 200, 0);
    }

    // GET /api/social/posts/:id/file — direct attachment download from R2
    const fileMatch = pathname.match(/^\/api\/social\/posts\/([A-Za-z0-9_-]{3,80})\/file$/);
    if (request.method === 'GET' && fileMatch) {
      const postId = fileMatch[1];
      const post = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `SELECT id, title, image_url, r2_key FROM public.social_posts WHERE id = $1 AND is_unlisted = false LIMIT 1`,
          [postId]
        );
        return res.rows[0] || null;
      });
      if (!post) return publicJson({ ok: false, error: 'Poster not found' }, 404);

      if (post.r2_key && env.MAIN_R2) {
        const obj = await env.MAIN_R2.get(post.r2_key);
        if (obj) {
          const ext = post.r2_key.split('.').pop()?.toLowerCase() || 'jpg';
          const ct = obj.httpMetadata?.contentType || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
          return new Response(obj.body, {
            status: 200,
            headers: {
              'Content-Type': ct,
              'Content-Disposition': `attachment; filename="${safeFileName(post.title, ext)}"`,
              'Cache-Control': 'public, max-age=86400',
              'X-Content-Type-Options': 'nosniff',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }
      }
      if (post.image_url && /^https?:\/\//i.test(post.image_url)) {
        const upstream = await fetch(post.image_url);
        if (upstream.ok) {
          const ct = upstream.headers.get('content-type') || 'image/jpeg';
          const ext = ALLOWED_IMAGE_TYPES.get(ct.split(';')[0].trim().toLowerCase()) || 'jpg';
          return new Response(upstream.body, {
            status: 200,
            headers: {
              'Content-Type': ct,
              'Content-Disposition': `attachment; filename="${safeFileName(post.title, ext)}"`,
              'Cache-Control': 'public, max-age=86400',
              'X-Content-Type-Options': 'nosniff',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }
      }
      return publicJson({ ok: false, error: 'Image unavailable' }, 404);
    }

    // GET /api/social/media/* — direct R2 image reader for social-corner/* objects
    if (request.method === 'GET' && pathname.startsWith('/api/social/media/')) {
      const r2Key = decodeURIComponent(pathname.slice('/api/social/media/'.length));
      if (!r2Key.startsWith('social-corner/') || r2Key.includes('..') || !env.MAIN_R2) {
        return publicJson({ ok: false, error: 'Not found' }, 404);
      }
      const obj = await env.MAIN_R2.get(r2Key);
      if (!obj) return publicJson({ ok: false, error: 'Not found' }, 404);
      const ext = r2Key.split('.').pop()?.toLowerCase() || 'jpg';
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': obj.httpMetadata?.contentType || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    return null;
  } catch (err) {
    return publicJson({ ok: false, error: 'Social Corner service unavailable' }, 503);
  }
}

/**
 * Super Admin Panel API (`/api/admin/*` — strictly whitelisted JWT emails ONLY).
 * Returns `null` for non-panel `/api/admin/*` paths so legacy proxy stays intact.
 */
export async function handleSuperAdminRoute(request, env, pathname, url) {
  if (!isHandledAdminPath(pathname)) return null;

  if (request.method === 'OPTIONS') {
    return handleV1Preflight(request);
  }

  const auth = await requireSuperAdmin(request, env);
  if (!auth.ok) return auth.response;

  try {
    // GET /api/admin/verify
    if (request.method === 'GET' && pathname === '/api/admin/verify') {
      return adminJson(request, { ok: true, email: auth.email, role: 'super_admin' });
    }

    // GET /api/admin/overview (5-minute KV cache to avoid repeated full-table COUNT(*) scans; pass ?refresh=1 to bypass)
    if (request.method === 'GET' && pathname === '/api/admin/overview') {
      const kv = env.OPS_KV || env.SEARCH_KV || null;
      const cacheKey = 'admin:overview:v1';
      const forceRefresh = url.searchParams.get('refresh') === '1';
      if (kv && !forceRefresh) {
        try {
          const hit = await kv.get(cacheKey, 'json');
          if (hit && hit.ok && hit.metrics) {
            return adminJson(request, { ...hit, cached: true });
          }
        } catch {
          // Proceed to live query on KV read failure
        }
      }
      const data = await withAeonClient(env, async (db) => {
        const res = await db.query(`
          SELECT
            (SELECT COUNT(*)::int FROM public.user_profiles) AS total_users,
            (SELECT COUNT(*)::int FROM public.creator_profiles) AS total_creators,
            (SELECT COUNT(*)::int FROM public.reciters) AS total_reciters,
            (SELECT COUNT(*)::int FROM public.authors) AS total_authors,
            (SELECT COUNT(*)::int FROM public.social_posts) AS total_posters,
            (SELECT COALESCE(SUM(downloads_count), 0)::bigint FROM public.social_posts) AS total_downloads,
            (SELECT COALESCE(SUM(shares_count), 0)::bigint FROM public.social_posts) AS total_shares,
            (SELECT COUNT(*)::int FROM public.social_categories) AS total_categories,
            (SELECT COUNT(*)::int FROM public.tracks) AS total_tracks,
            (SELECT COUNT(*)::int FROM public.books) AS total_books,
            (SELECT COUNT(*)::int FROM public.lamhat_clips) AS total_clips
        `);
        const cfg = await db.query(
          `SELECT id, announcement_banner, seasonal_theme, maintenance_mode, signups_enabled, feature_flags, updated_at
           FROM public.remote_app_config
           WHERE id = 'default'
           LIMIT 1`
        );
        const r = res.rows[0] || {};
        return {
          ok: true,
          metrics: {
            ...r,
            total_downloads: Number(r.total_downloads || 0),
            total_shares: Number(r.total_shares || 0),
          },
          system: cfg.rows[0] || {
            id: 'default',
            maintenance_mode: false,
            signups_enabled: true,
            feature_flags: {},
          },
          cached_at: new Date().toISOString(),
        };
      });
      if (kv) {
        try {
          await kv.put(cacheKey, JSON.stringify(data), { expirationTtl: 300 });
        } catch {
          // Non-fatal cache write error
        }
      }
      return adminJson(request, { ...data, cached: false });
    }

    // GET /api/admin/search?q=
    if (request.method === 'GET' && pathname === '/api/admin/search') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      if (!q) {
        return adminJson(request, { ok: true, results: { users: [], posters: [], tracks: [], books: [] } });
      }
      const like = `%${q}%`;
      const data = await withAeonClient(env, async (db) => {
        const [users, posters, tracks, books] = await Promise.all([
          db.query(
            `SELECT u.id, u.display_name, COALESCE(u.email, c.email) AS email, u.handle, u.role,
                    u.account_status, u.is_official, COALESCE(c.is_verified, false) AS is_verified
             FROM public.user_profiles u
             LEFT JOIN public.creator_profiles c ON c.id = u.id
             WHERE u.display_name ILIKE $1 OR COALESCE(u.email, '') ILIKE $1
                OR COALESCE(c.email, '') ILIKE $1 OR COALESCE(u.handle, '') ILIKE $1
                OR COALESCE(c.slug, '') ILIKE $1
             LIMIT 10`,
            [like]
          ),
          db.query(
            `SELECT p.id, p.title, p.image_url, p.downloads_count::int AS downloads_count,
                    p.shares_count::int AS shares_count, p.is_unlisted, c.name AS category_name, c.group_name
             FROM public.social_posts p
             JOIN public.social_categories c ON c.id = p.category_id
             WHERE p.title ILIKE $1 OR c.name ILIKE $1 OR c.aliases ILIKE $1
             ORDER BY p.created_at DESC
             LIMIT 10`,
            [like]
          ),
          db.query(
            `SELECT t.id, t.title, t.media_type, t.status, t.is_featured, t.is_quarantined, r.name AS creator_name
             FROM public.tracks t
             LEFT JOIN public.reciters r ON r.id = t.reciter_id
             WHERE t.title ILIKE $1 OR COALESCE(r.name, '') ILIKE $1
             ORDER BY t.created_at DESC
             LIMIT 12`,
            [like]
          ),
          db.query(
            `SELECT b.id, b.title, b.language, b.status, b.is_featured, b.is_quarantined, a.name AS author_name
             FROM public.books b
             LEFT JOIN public.authors a ON a.id = b.author_id
             WHERE b.title ILIKE $1 OR COALESCE(a.name, '') ILIKE $1
             ORDER BY b.created_at DESC
             LIMIT 12`,
            [like]
          ),
        ]);
        return {
          ok: true,
          results: {
            users: users.rows,
            posters: posters.rows,
            tracks: tracks.rows,
            books: books.rows,
          },
        };
      });
      return adminJson(request, data);
    }

    // ---- SOCIAL CATEGORIES CRUD ----
    if (pathname === '/api/admin/social/categories' && request.method === 'GET') {
      const data = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `SELECT c.id, c.group_name, c.name, c.slug, c.aliases, c.sort_order,
                  COUNT(p.id)::int AS post_count
           FROM public.social_categories c
           LEFT JOIN public.social_posts p ON p.category_id = c.id
           GROUP BY c.id
           ORDER BY c.sort_order ASC, c.name ASC`
        );
        return { ok: true, groups: SOCIAL_GROUPS, categories: res.rows };
      });
      return adminJson(request, data);
    }

    if (pathname === '/api/admin/social/categories' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const group_name = String(body.group_name || '').trim();
      const name = cleanText(body.name, 80);
      const aliases = cleanText(body.aliases || '', 240);
      const slug = slugify(body.slug || name);
      const sort_order = Number.isFinite(Number(body.sort_order)) ? Math.round(Number(body.sort_order)) : 500;
      if (!SOCIAL_GROUP_SET.has(group_name)) {
        return adminJson(request, { ok: false, error: 'Valid group_name is required' }, 400);
      }
      if (!name || !slug) {
        return adminJson(request, { ok: false, error: 'Category name is required' }, 400);
      }
      const id = `cat-${slug}-${crypto.randomUUID().slice(0, 6)}`;
      const cat = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `INSERT INTO public.social_categories (id, group_name, name, slug, aliases, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [id, group_name, name, slug, aliases, sort_order]
        );
        return res.rows[0];
      });
      return adminJson(request, { ok: true, category: cat }, 201);
    }

    if (pathname === '/api/admin/social/categories/reorder' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const items = Array.isArray(body.items) ? body.items : [];
      await withAeonClient(env, async (db) => {
        for (const item of items) {
          if (!item?.id || !Number.isFinite(Number(item.sort_order))) continue;
          await db.query(
            `UPDATE public.social_categories SET sort_order = $2 WHERE id = $1`,
            [String(item.id), Math.round(Number(item.sort_order))]
          );
        }
      });
      return adminJson(request, { ok: true });
    }

    const catIdMatch = pathname.match(/^\/api\/admin\/social\/categories\/([A-Za-z0-9_-]{2,80})$/);
    if (catIdMatch && request.method === 'PATCH') {
      const catId = catIdMatch[1];
      const body = await request.json().catch(() => ({}));
      const sets = [];
      const params = [catId];
      if (body.name !== undefined) {
        const n = cleanText(body.name, 80);
        if (!n) return adminJson(request, { ok: false, error: 'Name cannot be empty' }, 400);
        params.push(n);
        sets.push(`name = $${params.length}`);
      }
      if (body.group_name !== undefined) {
        if (!SOCIAL_GROUP_SET.has(String(body.group_name))) {
          return adminJson(request, { ok: false, error: 'Invalid group_name' }, 400);
        }
        params.push(String(body.group_name));
        sets.push(`group_name = $${params.length}`);
      }
      if (body.aliases !== undefined) {
        params.push(cleanText(body.aliases, 240));
        sets.push(`aliases = $${params.length}`);
      }
      if (body.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) {
        params.push(Math.round(Number(body.sort_order)));
        sets.push(`sort_order = $${params.length}`);
      }
      if (body.slug !== undefined) {
        const sl = slugify(body.slug);
        if (sl) {
          params.push(sl);
          sets.push(`slug = $${params.length}`);
        }
      }
      if (!sets.length) return adminJson(request, { ok: false, error: 'No fields to update' }, 400);
      const updated = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `UPDATE public.social_categories SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
          params
        );
        return res.rows[0] || null;
      });
      if (!updated) return adminJson(request, { ok: false, error: 'Category not found' }, 404);
      return adminJson(request, { ok: true, category: updated });
    }

    if (catIdMatch && request.method === 'DELETE') {
      const catId = catIdMatch[1];
      const out = await withAeonClient(env, async (db) => {
        const cnt = await db.query(`SELECT COUNT(*)::int AS n FROM public.social_posts WHERE category_id = $1`, [catId]);
        if ((cnt.rows[0]?.n || 0) > 0) {
          return { conflict: true, count: cnt.rows[0].n };
        }
        const del = await db.query(`DELETE FROM public.social_categories WHERE id = $1 RETURNING id`, [catId]);
        return { deleted: del.rowCount > 0 };
      });
      if (out.conflict) {
        return adminJson(
          request,
          { ok: false, error: `Cannot delete category with ${out.count} existing poster(s). Reassign or delete them first.` },
          409
        );
      }
      if (!out.deleted) return adminJson(request, { ok: false, error: 'Category not found' }, 404);
      return adminJson(request, { ok: true });
    }

    // ---- SOCIAL POSTS CRUD + R2 SINGLE/BULK UPLOAD ----
    if (pathname === '/api/admin/social/posts' && request.method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      const categoryId = String(url.searchParams.get('category_id') || '').trim();
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 100)));
      const data = await withAeonClient(env, async (db) => {
        const where = [];
        const params = [];
        if (categoryId) {
          params.push(categoryId);
          where.push(`p.category_id = $${params.length}`);
        }
        if (q) {
          params.push(`%${q}%`);
          const i = params.length;
          where.push(`(p.title ILIKE $${i} OR c.name ILIKE $${i} OR c.aliases ILIKE $${i})`);
        }
        params.push(limit);
        const res = await db.query(
          `SELECT p.id, p.title, p.category_id, p.image_url, p.r2_key, p.author_id,
                  p.downloads_count::int AS downloads_count,
                  p.shares_count::int AS shares_count,
                  p.is_featured, p.is_unlisted, p.created_at, p.updated_at,
                  c.group_name, c.name AS category_name, c.slug AS category_slug
           FROM public.social_posts p
           JOIN public.social_categories c ON c.id = p.category_id
           ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
           ORDER BY p.created_at DESC
           LIMIT $${params.length}`,
          params
        );
        return { ok: true, posts: res.rows };
      });
      return adminJson(request, data);
    }

    if (pathname === '/api/admin/social/upload' && request.method === 'POST') {
      if (!env.MAIN_R2) {
        return adminJson(request, { ok: false, error: 'MAIN_R2 storage binding unavailable' }, 503);
      }
      const form = await request.formData();
      const file = form.get('file');
      const rawTitle = cleanText(form.get('title') || '', 160);
      const categoryId = String(form.get('category_id') || '').trim();
      const isFeatured = String(form.get('is_featured') || '') === 'true';

      if (!file || typeof file === 'string' || !file.size) {
        return adminJson(request, { ok: false, error: 'Image file is required' }, 400);
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return adminJson(request, { ok: false, error: 'Image exceeds 15 MB limit' }, 400);
      }
      const rawType = String(file.type || '').split(';')[0].trim().toLowerCase();
      const fileExt = String(file.name || '').split('.').pop()?.trim().toLowerCase() || '';
      const mappedByType = ALLOWED_IMAGE_TYPES.get(rawType);
      const mappedByExt = EXT_TO_CONTENT_TYPE.get(fileExt);
      const ext = mappedByType || mappedByExt?.ext || '';
      const contentType = mappedByType ? (rawType === 'image/jpg' || rawType === 'image/jfif' ? 'image/jpeg' : rawType) : mappedByExt?.contentType || '';
      if (!ext || !contentType) {
        return adminJson(request, { ok: false, error: 'Only PNG, JPEG, WebP, or GIF images are allowed' }, 400);
      }
      if (!categoryId) {
        return adminJson(request, { ok: false, error: 'Category is required' }, 400);
      }
      const title = rawTitle || cleanText(String(file.name || 'Poster').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), 160) || 'Tafarrus Poster';

      const cat = await withAeonClient(env, async (db) => {
        const res = await db.query(`SELECT id, slug, name, group_name FROM public.social_categories WHERE id = $1 LIMIT 1`, [categoryId]);
        return res.rows[0] || null;
      });
      if (!cat) {
        return adminJson(request, { ok: false, error: 'Selected category does not exist' }, 400);
      }

      const postId = `sp-${crypto.randomUUID()}`;
      const r2Key = `social-corner/${cat.slug}/${postId}.${ext}`;
      const buf = await file.arrayBuffer();
      await env.MAIN_R2.put(r2Key, buf, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      const imageUrl = `/api/social/media/${r2Key}`;
      const created = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `INSERT INTO public.social_posts (id, title, category_id, image_url, r2_key, author_id, is_featured)
           VALUES ($1, $2, $3, $4, $5, $6::uuid, $7)
           RETURNING id, title, category_id, image_url, r2_key, author_id,
                     downloads_count::int AS downloads_count, shares_count::int AS shares_count,
                     is_featured, is_unlisted, created_at`,
          [postId, title, cat.id, imageUrl, r2Key, OFFICIAL_PROFILE_ID, isFeatured]
        );
        return { ...res.rows[0], category_name: cat.name, group_name: cat.group_name, category_slug: cat.slug };
      });
      return adminJson(request, { ok: true, post: created }, 201);
    }

    const postIdMatch = pathname.match(/^\/api\/admin\/social\/posts\/([A-Za-z0-9_-]{3,80})$/);
    if (postIdMatch && request.method === 'PATCH') {
      const postId = postIdMatch[1];
      const body = await request.json().catch(() => ({}));
      const sets = ['updated_at = now()'];
      const params = [postId];
      if (body.title !== undefined) {
        const t = cleanText(body.title, 160);
        if (!t) return adminJson(request, { ok: false, error: 'Title cannot be empty' }, 400);
        params.push(t);
        sets.push(`title = $${params.length}`);
      }
      if (body.category_id !== undefined) {
        params.push(String(body.category_id).trim());
        sets.push(`category_id = $${params.length}`);
      }
      if (body.is_featured !== undefined) {
        params.push(Boolean(body.is_featured));
        sets.push(`is_featured = $${params.length}`);
      }
      if (body.is_unlisted !== undefined) {
        params.push(Boolean(body.is_unlisted));
        sets.push(`is_unlisted = $${params.length}`);
      }
      const updated = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `UPDATE public.social_posts SET ${sets.join(', ')} WHERE id = $1
           RETURNING id, title, category_id, image_url, downloads_count::int AS downloads_count,
                     shares_count::int AS shares_count, is_featured, is_unlisted, updated_at`,
          params
        );
        return res.rows[0] || null;
      });
      if (!updated) return adminJson(request, { ok: false, error: 'Poster not found' }, 404);
      return adminJson(request, { ok: true, post: updated });
    }

    if (postIdMatch && request.method === 'DELETE') {
      const postId = postIdMatch[1];
      const deleted = await withAeonClient(env, async (db) => {
        const res = await db.query(`DELETE FROM public.social_posts WHERE id = $1 RETURNING id, r2_key`, [postId]);
        return res.rows[0] || null;
      });
      if (!deleted) return adminJson(request, { ok: false, error: 'Poster not found' }, 404);
      if (deleted.r2_key && env.MAIN_R2) {
        try { await env.MAIN_R2.delete(deleted.r2_key); } catch {}
      }
      return adminJson(request, { ok: true });
    }

    // ---- USER & ALL SYSTEM PROFILE GOVERNANCE (users, creators, reciters, authors) ----
    if (pathname === '/api/admin/users' && request.method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      const roleFilter = String(url.searchParams.get('role') || '').trim();
      const statusFilter = String(url.searchParams.get('status') || '').trim();
      const sourceFilter = String(url.searchParams.get('source') || 'all').trim().toLowerCase();
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 100)));
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
      const data = await withAeonClient(env, async (db) => {
        const where = [];
        const params = [];
        if (sourceFilter && sourceFilter !== 'all') {
          params.push(sourceFilter);
          where.push(`p.profile_source = $${params.length}`);
        }
        if (q) {
          params.push(`%${q}%`);
          const i = params.length;
          where.push(`(COALESCE(p.display_name, '') ILIKE $${i} OR COALESCE(p.email, '') ILIKE $${i} OR COALESCE(p.handle, '') ILIKE $${i})`);
        }
        if (roleFilter && roleFilter !== 'all') {
          params.push(roleFilter);
          where.push(`p.role = $${params.length}`);
        }
        if (statusFilter && statusFilter !== 'all') {
          params.push(statusFilter);
          where.push(`p.account_status = $${params.length}`);
        }
        const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
        params.push(limit, offset);
        const res = await db.query(
          `WITH all_profiles AS (
             SELECT
               COALESCE(u.id, c.id) AS id,
               'account'::text AS profile_source,
               COALESCE(u.display_name, c.display_name, 'User') AS display_name,
               COALESCE(NULLIF(u.email, ''), c.email) AS email,
               COALESCE(NULLIF(u.handle, ''), c.slug) AS handle,
               COALESCE(u.avatar_url, c.avatar_url) AS avatar_url,
               COALESCE(u.role, c.role, 'user') AS role,
               COALESCE(u.account_status, c.account_status, 'active') AS account_status,
               COALESCE(u.can_upload, c.can_upload, true) AS can_upload,
               (COALESCE(u.is_official, false) OR COALESCE(c.is_official, false)) AS is_official,
               (COALESCE(u.is_verified, false) OR COALESCE(c.is_verified, false)) AS is_verified,
               (COALESCE(u.is_green_tick, false) OR COALESCE(c.is_green_tick, false)) AS is_green_tick,
               false AS is_verified_sunni,
               COALESCE(c.is_banned, false) AS is_banned,
               COALESCE(u.created_at, c.created_at) AS created_at
             FROM public.user_profiles u
             FULL OUTER JOIN public.creator_profiles c ON c.id = u.id
             UNION ALL
             SELECT
               r.id,
               'reciter'::text AS profile_source,
               COALESCE(r.name, 'Scholar') AS display_name,
               NULL::text AS email,
               r.slug AS handle,
               r.avatar_url,
               COALESCE(NULLIF(r.role, ''), NULLIF(r.creator_role, ''), 'scholar') AS role,
               'active'::text AS account_status,
               false AS can_upload,
               COALESCE(r.is_official, false) AS is_official,
               COALESCE(r.verified_badge, false) AS is_verified,
               COALESCE(r.is_green_tick, false) AS is_green_tick,
               COALESCE(r.is_verified_sunni, false) AS is_verified_sunni,
               false AS is_banned,
               r.created_at
             FROM public.reciters r
             UNION ALL
             SELECT
               a.id,
               'author'::text AS profile_source,
               COALESCE(a.name, 'Author') AS display_name,
               NULL::text AS email,
               a.slug AS handle,
               a.avatar_url,
               'author'::text AS role,
               'active'::text AS account_status,
               false AS can_upload,
               false AS is_official,
               COALESCE(a.verified_badge, false) AS is_verified,
               COALESCE(a.is_green_tick, false) AS is_green_tick,
               COALESCE(a.is_verified_sunni, false) AS is_verified_sunni,
               false AS is_banned,
               a.created_at
             FROM public.authors a
           )
           SELECT * FROM all_profiles p
           ${whereSql}
           ORDER BY p.is_green_tick DESC, p.is_verified DESC, p.created_at DESC NULLS LAST
           LIMIT $${params.length - 1} OFFSET $${params.length}`,
          params
        );
        return { ok: true, users: res.rows, limit, offset };
      });
      return adminJson(request, data);
    }

    const userIdMatch = pathname.match(/^\/api\/admin\/users\/([0-9a-fA-F-]{36})$/);
    if (userIdMatch && request.method === 'PATCH') {
      const targetId = userIdMatch[1];
      if (!UUID_RE.test(targetId)) return adminJson(request, { ok: false, error: 'Invalid user ID' }, 400);
      const body = await request.json().catch(() => ({}));
      const uSets = ['updated_at = now()'];
      const uParams = [targetId];
      const cSets = ['updated_at = now()'];
      const cParams = [targetId];

      if (body.display_name !== undefined) {
        const dn = cleanText(body.display_name, 120);
        if (dn) {
          uParams.push(dn); uSets.push(`display_name = $${uParams.length}`);
          cParams.push(dn); cSets.push(`display_name = $${cParams.length}`);
        }
      }
      if (body.role !== undefined) {
        const r = String(body.role);
        if (!VALID_ROLES.has(r)) return adminJson(request, { ok: false, error: 'Invalid role' }, 400);
        uParams.push(r); uSets.push(`role = $${uParams.length}`);
        cParams.push(r); cSets.push(`role = $${cParams.length}`);
      }
      if (body.account_status !== undefined) {
        const st = String(body.account_status);
        if (!VALID_STATUSES.has(st)) return adminJson(request, { ok: false, error: 'Invalid account_status' }, 400);
        uParams.push(st); uSets.push(`account_status = $${uParams.length}`);
        cParams.push(st); cSets.push(`account_status = $${cParams.length}`);
        cParams.push(st === 'suspended'); cSets.push(`is_banned = $${cParams.length}`);
      }
      if (body.can_upload !== undefined) {
        uParams.push(Boolean(body.can_upload)); uSets.push(`can_upload = $${uParams.length}`);
        cParams.push(Boolean(body.can_upload)); cSets.push(`can_upload = $${cParams.length}`);
      }
      if (body.is_official !== undefined) {
        uParams.push(Boolean(body.is_official)); uSets.push(`is_official = $${uParams.length}`);
        cParams.push(Boolean(body.is_official)); cSets.push(`is_official = $${cParams.length}`);
      }
      if (body.is_verified !== undefined) {
        uParams.push(Boolean(body.is_verified)); uSets.push(`is_verified = $${uParams.length}`);
        cParams.push(Boolean(body.is_verified)); cSets.push(`is_verified = $${cParams.length}`);
      }
      if (body.is_green_tick !== undefined) {
        uParams.push(Boolean(body.is_green_tick)); uSets.push(`is_green_tick = $${uParams.length}`);
        cParams.push(Boolean(body.is_green_tick)); cSets.push(`is_green_tick = $${cParams.length}`);
      }

      const updated = await withAeonClient(env, async (db) => {
        const uRes = await db.query(
          `UPDATE public.user_profiles SET ${uSets.join(', ')} WHERE id = $1::uuid
           RETURNING id, display_name, role, account_status, can_upload, is_official, is_verified, is_green_tick`,
          uParams
        );
        const cRes = await db.query(
          `UPDATE public.creator_profiles SET ${cSets.join(', ')} WHERE id = $1::uuid
           RETURNING id, display_name, role, account_status, can_upload, is_official, is_verified, is_green_tick, is_banned`,
          cParams
        );
        if (!uRes.rowCount && !cRes.rowCount) return null;
        return { ...(uRes.rows[0] || {}), ...(cRes.rows[0] || {}), profile_source: 'account' };
      });
      if (!updated) return adminJson(request, { ok: false, error: 'Account not found' }, 404);
      return adminJson(request, { ok: true, user: updated });
    }

    // PATCH /api/admin/reciters/:id — System-created scholar/Qari/Naat Khawan profiles
    const reciterIdMatch = pathname.match(/^\/api\/admin\/reciters\/([0-9a-fA-F-]{36})$/);
    if (reciterIdMatch && request.method === 'PATCH') {
      const targetId = reciterIdMatch[1];
      if (!UUID_RE.test(targetId)) return adminJson(request, { ok: false, error: 'Invalid reciter ID' }, 400);
      const body = await request.json().catch(() => ({}));
      const sets = [];
      const params = [targetId];
      if (body.display_name !== undefined || body.name !== undefined) {
        const nm = cleanText(body.display_name ?? body.name, 140);
        if (nm) { params.push(nm); sets.push(`name = $${params.length}`); }
      }
      if (body.bio !== undefined) {
        params.push(cleanText(body.bio, 1200)); sets.push(`bio = $${params.length}`);
      }
      if (body.role !== undefined) {
        params.push(cleanText(body.role, 40)); sets.push(`role = $${params.length}`);
      }
      if (body.is_verified !== undefined || body.verified_badge !== undefined) {
        const blue = Boolean(body.is_verified ?? body.verified_badge);
        params.push(blue); sets.push(`verified_badge = $${params.length}`);
        if (body.is_verified_sunni === undefined) {
          params.push(blue); sets.push(`is_verified_sunni = $${params.length}`);
        }
      }
      if (body.is_verified_sunni !== undefined) {
        params.push(Boolean(body.is_verified_sunni)); sets.push(`is_verified_sunni = $${params.length}`);
      }
      if (body.is_green_tick !== undefined) {
        params.push(Boolean(body.is_green_tick)); sets.push(`is_green_tick = $${params.length}`);
      }
      if (body.is_official !== undefined) {
        params.push(Boolean(body.is_official)); sets.push(`is_official = $${params.length}`);
      }
      if (!sets.length) return adminJson(request, { ok: false, error: 'No fields to update' }, 400);
      const updated = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `UPDATE public.reciters SET ${sets.join(', ')} WHERE id = $1::uuid
           RETURNING id, 'reciter'::text AS profile_source, name AS display_name, slug AS handle,
                     avatar_url, COALESCE(role, creator_role, 'scholar') AS role,
                     verified_badge AS is_verified, is_verified_sunni, is_green_tick, is_official`,
          params
        );
        return res.rows[0] || null;
      });
      if (!updated) return adminJson(request, { ok: false, error: 'System profile not found' }, 404);
      return adminJson(request, { ok: true, user: updated });
    }

    // PATCH /api/admin/authors/:id — System-created book author profiles
    const authorIdMatch = pathname.match(/^\/api\/admin\/authors\/([0-9a-fA-F-]{36})$/);
    if (authorIdMatch && request.method === 'PATCH') {
      const targetId = authorIdMatch[1];
      if (!UUID_RE.test(targetId)) return adminJson(request, { ok: false, error: 'Invalid author ID' }, 400);
      const body = await request.json().catch(() => ({}));
      const sets = [];
      const params = [targetId];
      if (body.display_name !== undefined || body.name !== undefined) {
        const nm = cleanText(body.display_name ?? body.name, 140);
        if (nm) { params.push(nm); sets.push(`name = $${params.length}`); }
      }
      if (body.bio !== undefined) {
        params.push(cleanText(body.bio, 1200)); sets.push(`bio = $${params.length}`);
      }
      if (body.era !== undefined) {
        params.push(cleanText(body.era, 40)); sets.push(`era = $${params.length}`);
      }
      if (body.is_verified !== undefined || body.verified_badge !== undefined) {
        const blue = Boolean(body.is_verified ?? body.verified_badge);
        params.push(blue); sets.push(`verified_badge = $${params.length}`);
        if (body.is_verified_sunni === undefined) {
          params.push(blue); sets.push(`is_verified_sunni = $${params.length}`);
        }
      }
      if (body.is_verified_sunni !== undefined) {
        params.push(Boolean(body.is_verified_sunni)); sets.push(`is_verified_sunni = $${params.length}`);
      }
      if (body.is_green_tick !== undefined) {
        params.push(Boolean(body.is_green_tick)); sets.push(`is_green_tick = $${params.length}`);
      }
      if (!sets.length) return adminJson(request, { ok: false, error: 'No fields to update' }, 400);
      const updated = await withAeonClient(env, async (db) => {
        const res = await db.query(
          `UPDATE public.authors SET ${sets.join(', ')} WHERE id = $1::uuid
           RETURNING id, 'author'::text AS profile_source, name AS display_name, slug AS handle,
                     avatar_url, 'author'::text AS role,
                     verified_badge AS is_verified, is_verified_sunni, is_green_tick, false AS is_official`,
          params
        );
        return res.rows[0] || null;
      });
      if (!updated) return adminJson(request, { ok: false, error: 'Author profile not found' }, 404);
      return adminJson(request, { ok: true, user: updated });
    }

    // ---- GLOBAL CONTENT MODERATION ----
    if (pathname === '/api/admin/content' && request.method === 'GET') {
      const type = String(url.searchParams.get('type') || 'all').toLowerCase();
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      const limit = Math.max(1, Math.min(80, Number(url.searchParams.get('limit') || 40)));
      const offset = Math.max(0, Math.min(1000, Number(url.searchParams.get('offset') || 0)));
      const fetchLimit = offset + limit + 1;
      const like = q ? `%${q}%` : null;

      const data = await withAeonClient(env, async (db) => {
        const items = [];
        if (type === 'all' || type === 'social') {
          const r = await db.query(
            `SELECT p.id, 'social' AS content_type, p.title, c.name AS subtitle,
                    p.image_url AS thumb_url, p.is_featured, p.is_unlisted, false AS is_quarantined,
                    CASE WHEN p.is_unlisted THEN 'unlisted' ELSE 'live' END AS status, p.created_at
             FROM public.social_posts p
             JOIN public.social_categories c ON c.id = p.category_id
             ${like ? `WHERE p.title ILIKE $1 OR c.name ILIKE $1` : ''}
             ORDER BY p.created_at DESC LIMIT ${fetchLimit}`,
            like ? [like] : []
          );
          items.push(...r.rows);
        }
        if (type === 'all' || type === 'audio' || type === 'video') {
          const conds = [];
          const prm = [];
          if (type === 'video') conds.push(`t.media_type = 'video'`);
          if (type === 'audio') conds.push(`COALESCE(t.media_type, 'audio') IN ('audio', 'podcast')`);
          if (like) { prm.push(like); conds.push(`(t.title ILIKE $${prm.length} OR COALESCE(r.name, '') ILIKE $${prm.length})`); }
          const r = await db.query(
            `SELECT t.id::text AS id, COALESCE(t.media_type, 'audio') AS content_type, t.title,
                    COALESCE(r.name, t.category_slug, 'Track') AS subtitle,
                    t.cover_url AS thumb_url, COALESCE(t.is_featured, false) AS is_featured,
                    (t.status = 'unlisted') AS is_unlisted, COALESCE(t.is_quarantined, false) AS is_quarantined,
                    COALESCE(t.status, 'live') AS status, t.created_at
             FROM public.tracks t
             LEFT JOIN public.reciters r ON r.id = t.reciter_id
             ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
             ORDER BY t.created_at DESC LIMIT ${fetchLimit}`,
            prm
          );
          items.push(...r.rows);
        }
        if (type === 'all' || type === 'clip') {
          const r = await db.query(
            `SELECT lc.id::text AS id, 'clip' AS content_type,
                    COALESCE(NULLIF(lc.caption_preview, ''), t.title, 'Lamhat Clip') AS title,
                    'Clip' AS subtitle, t.cover_url AS thumb_url,
                    false AS is_featured, (NOT lc.is_active) AS is_unlisted, false AS is_quarantined,
                    CASE WHEN lc.is_active THEN 'live' ELSE 'unlisted' END AS status, lc.created_at
             FROM public.lamhat_clips lc
             LEFT JOIN public.tracks t ON t.id = lc.track_id
             ${like ? `WHERE COALESCE(lc.caption_preview, '') ILIKE $1 OR COALESCE(t.title, '') ILIKE $1` : ''}
             ORDER BY lc.created_at DESC LIMIT ${fetchLimit}`,
            like ? [like] : []
          );
          items.push(...r.rows);
        }
        if (type === 'all' || type === 'book') {
          const r = await db.query(
            `SELECT b.id::text AS id, 'book' AS content_type, b.title,
                    COALESCE(a.name, b.language, 'Book') AS subtitle,
                    b.cover_url AS thumb_url, COALESCE(b.is_featured, false) AS is_featured,
                    (b.status = 'unlisted') AS is_unlisted, COALESCE(b.is_quarantined, false) AS is_quarantined,
                    COALESCE(b.status, 'live') AS status, b.created_at
             FROM public.books b
             LEFT JOIN public.authors a ON a.id = b.author_id
             ${like ? `WHERE b.title ILIKE $1 OR COALESCE(a.name, '') ILIKE $1` : ''}
             ORDER BY b.created_at DESC LIMIT ${fetchLimit}`,
            like ? [like] : []
          );
          items.push(...r.rows);
        }
        items.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        const page = items.slice(offset, offset + limit);
        const hasMore = items.length > offset + limit;
        return { ok: true, items: page, limit, offset, has_more: hasMore };
      });
      return adminJson(request, data);
    }

    const modMatch = pathname.match(/^\/api\/admin\/content\/(social|audio|video|clip|book|track)\/([A-Za-z0-9_-]{3,80})$/);
    if (modMatch && request.method === 'PATCH') {
      const [, cType, id] = modMatch;
      if (cType !== 'social' && !UUID_RE.test(id)) {
        return adminJson(request, { ok: false, error: 'Invalid item ID' }, 400);
      }
      const body = await request.json().catch(() => ({}));
      const action = String(body.action || '').toLowerCase();
      if (!['feature', 'unfeature', 'unlist', 'publish', 'quarantine'].includes(action)) {
        return adminJson(request, { ok: false, error: 'Invalid moderation action' }, 400);
      }

      const ok = await withAeonClient(env, async (db) => {
        if (cType === 'social') {
          const sql =
            action === 'feature' ? `UPDATE public.social_posts SET is_featured = true, updated_at = now() WHERE id = $1`
            : action === 'unfeature' ? `UPDATE public.social_posts SET is_featured = false, updated_at = now() WHERE id = $1`
            : action === 'unlist' || action === 'quarantine' ? `UPDATE public.social_posts SET is_unlisted = true, updated_at = now() WHERE id = $1`
            : `UPDATE public.social_posts SET is_unlisted = false, updated_at = now() WHERE id = $1`;
          return (await db.query(sql, [id])).rowCount > 0;
        }
        if (cType === 'clip') {
          const active = action === 'publish' || action === 'feature';
          return (await db.query(`UPDATE public.lamhat_clips SET is_active = $2, updated_at = now() WHERE id = $1::uuid`, [id, active])).rowCount > 0;
        }
        const tbl = cType === 'book' ? 'books' : 'tracks';
        const sql =
          action === 'feature' ? `UPDATE public.${tbl} SET is_featured = true WHERE id = $1::uuid`
          : action === 'unfeature' ? `UPDATE public.${tbl} SET is_featured = false WHERE id = $1::uuid`
          : action === 'unlist' ? `UPDATE public.${tbl} SET status = 'unlisted' WHERE id = $1::uuid`
          : action === 'quarantine' ? `UPDATE public.${tbl} SET is_quarantined = true, status = 'unlisted' WHERE id = $1::uuid`
          : `UPDATE public.${tbl} SET is_quarantined = false, status = 'live' WHERE id = $1::uuid`;
        return (await db.query(sql, [id])).rowCount > 0;
      });
      if (!ok) return adminJson(request, { ok: false, error: 'Item not found' }, 404);
      return adminJson(request, { ok: true, id, action });
    }

    if (modMatch && request.method === 'DELETE') {
      const [, cType, id] = modMatch;
      if (cType !== 'social' && !UUID_RE.test(id)) {
        return adminJson(request, { ok: false, error: 'Invalid item ID' }, 400);
      }
      const { enqueueOpsJob, writeOpsAuditLog } = await import('../opsPolicy.js');
      const nowIso = new Date().toISOString();
      const result = await withAeonClient(env, async (db) => {
        if (cType === 'social') {
          return (
            await db.query(
              `UPDATE public.social_posts
               SET deleted_at = NOW(), deleted_by = $2, delete_reason = 'Soft-deleted via legacy admin route'
               WHERE id = $1
               RETURNING id, r2_key`,
              [id, String(admin.email || admin.id)]
            )
          ).rows[0] || null;
        }
        if (cType === 'clip') {
          return (
            await db.query(
              `UPDATE public.lamhat_clips
               SET is_active = FALSE, deleted_at = NOW(), deleted_by = $2, delete_reason = 'Soft-deleted via legacy admin route'
               WHERE id = $1::uuid
               RETURNING id`,
              [id, String(admin.email || admin.id)]
            )
          ).rows[0] || null;
        }
        const tbl = cType === 'book' ? 'books' : 'tracks';
        return (
          await db.query(
            `UPDATE public.${tbl}
             SET status = 'unlisted', deleted_at = NOW(), deleted_by = $2, delete_reason = 'Soft-deleted via legacy admin route'
             WHERE id = $1::uuid
             RETURNING id`,
            [id, String(admin.email || admin.id)]
          )
        ).rows[0] || null;
      });
      if (!result) return adminJson(request, { ok: false, error: 'Item not found' }, 404);

      await enqueueOpsJob(env, {
        jobType: 'asset_cleanup',
        payload: {
          target_type: cType === 'social' ? 'social_post' : cType,
          target_id: id,
          main_r2_key: result.r2_key || null,
        },
        priority: 75,
        createdBy: String(admin.id || admin.email || 'admin'),
      }).catch(() => {});

      await writeOpsAuditLog(env, {
        actor: { id: admin.id || admin.email, email: admin.email, role: 'super_admin', authMethod: 'supabase_jwt' },
        capability: 'content.takedown',
        action: 'admin.content.soft_delete',
        targetType: cType,
        targetId: id,
        beforeState: { deleted_at: null },
        afterState: { deleted_at: nowIso },
        reason: 'Soft-deleted via /api/admin/content route',
      });
      return adminJson(request, { ok: true, deleted: id, soft_deleted: true });
    }

    // ---- SYSTEM CONTROLS & FEATURE FLAGS ----
    if (pathname === '/api/admin/system' && request.method === 'GET') {
      const { loadAuthoritativeRuntimeConfig } = await import('./opsControlPlane.js');
      const cfg = await loadAuthoritativeRuntimeConfig(env);
      return adminJson(request, { ok: true, system: cfg });
    }

    if (pathname === '/api/admin/system' && request.method === 'PATCH') {
      const body = await request.json().catch(() => ({}));
      const { loadAuthoritativeRuntimeConfig } = await import('./opsControlPlane.js');
      const { writeOpsAuditLog } = await import('../opsPolicy.js');
      const before = await loadAuthoritativeRuntimeConfig(env);

      const sets = ['updated_at = now()'];
      const params = [];
      if (body.maintenance_mode !== undefined) {
        params.push(Boolean(body.maintenance_mode));
        sets.push(`maintenance_mode = $${params.length}`);
      }
      if (body.signups_enabled !== undefined) {
        params.push(Boolean(body.signups_enabled));
        sets.push(`signups_enabled = $${params.length}`);
      }
      if (body.announcement_banner !== undefined) {
        params.push(body.announcement_banner === null ? null : cleanText(body.announcement_banner, 300));
        sets.push(`announcement_banner = $${params.length}`);
      }
      if (body.feature_flags !== undefined && typeof body.feature_flags === 'object' && body.feature_flags !== null && !Array.isArray(body.feature_flags)) {
        params.push(JSON.stringify(body.feature_flags));
        sets.push(`feature_flags = $${params.length}::jsonb`);
      }

      const nextCfg = {
        ...before,
        ...(body.maintenance_mode !== undefined ? { maintenance_mode: Boolean(body.maintenance_mode) } : {}),
        ...(body.signups_enabled !== undefined ? { signups_enabled: Boolean(body.signups_enabled) } : {}),
        ...(body.announcement_banner !== undefined
          ? { announcement_banner: body.announcement_banner === null ? '' : cleanText(body.announcement_banner, 300) }
          : {}),
        ...(body.feature_flags && typeof body.feature_flags === 'object' && !Array.isArray(body.feature_flags)
          ? { feature_flags: body.feature_flags }
          : {}),
        version: Number(before.version || 1) + 1,
        updated_by: admin.email || admin.id || 'super_admin',
        updated_at: new Date().toISOString(),
      };

      const cfg = await withAeonClient(env, async (db) => {
        await db.query(
          `UPDATE public.remote_app_config SET ${sets.join(', ')} WHERE id = 'default'`,
          params
        ).catch(() => {});
        await db.query(
          `INSERT INTO public.ops_system_config
            (id, maintenance_mode, signups_enabled, announcement_banner, feature_flags, version, updated_by, updated_at)
           VALUES ('global', $1, $2, $3, $4::jsonb, $5, $6, NOW())
           ON CONFLICT (id) DO UPDATE SET
             maintenance_mode = EXCLUDED.maintenance_mode,
             signups_enabled = EXCLUDED.signups_enabled,
             announcement_banner = EXCLUDED.announcement_banner,
             feature_flags = EXCLUDED.feature_flags,
             version = EXCLUDED.version,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [
            nextCfg.maintenance_mode,
            nextCfg.signups_enabled,
            nextCfg.announcement_banner,
            JSON.stringify(nextCfg.feature_flags || {}),
            nextCfg.version,
            nextCfg.updated_by,
          ]
        ).catch(() => {});
        return nextCfg;
      });

      if (env?.SEARCH_KV?.put) {
        await env.SEARCH_KV.put('ops:system_config:v1', JSON.stringify(cfg), { expirationTtl: 30 }).catch(() => {});
      }
      if (env?.LAWAIH_R2?.put) {
        await env.LAWAIH_R2.put('remote-config.json', JSON.stringify(cfg), {
          httpMetadata: { contentType: 'application/json' },
        }).catch(() => {});
      }

      await writeOpsAuditLog(env, {
        actor: { id: admin.id || admin.email, email: admin.email, role: 'super_admin', authMethod: 'supabase_jwt' },
        capability: 'config.killswitch',
        action: 'admin.system.update',
        targetType: 'system_config',
        targetId: 'global',
        beforeState: before,
        afterState: cfg,
        reason: String(body?.reason || 'Updated system config via /api/admin/system'),
      });
      return adminJson(request, { ok: true, system: cfg });
    }

    return stealthNotFound(request);
  } catch (err) {
    if (err && err.code === '23505') {
      return adminJson(request, { ok: false, error: 'A record with that unique slug or key already exists' }, 409);
    }
    return adminJson(request, { ok: false, error: 'Admin operation failed' }, 500);
  }
}
