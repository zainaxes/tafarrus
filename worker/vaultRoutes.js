/**
 * Taffarus Universal Vault — Authenticated Cloud Sync Worker Endpoints
 *
 * Routes:
 *   POST /api/vault/push  — Atomic LWW upsert (supports p_replace_all via replace_all flag)
 *   GET  /api/vault/pull  — Delta pull (?since=<ISO-8601>) including tombstones
 *
 * Security invariants:
 *   - Requires server-verified Supabase JWT via `requireAuth` (never trusts client user_id).
 *   - Validates entity types, relations, UUIDs, string lengths, and internal deep-link allowlist.
 *   - Supports YugabyteDB Aeon (`DATABASE_PRIMARY === 'aeon'`) via pooled Hyperdrive client
 *     and falls back to Supabase service-role RPCs otherwise.
 *   - Strict CORS allowlist via `v1Json` / `handleV1Preflight`.
 */

import { hasAeonBinding, withAeonClient } from './aeonClient.js';
import {
  handleV1Preflight,
  requireAuth,
  supabaseServiceFetch,
  v1Json,
} from './authMiddleware.js';

const VALID_ENTITY_TYPES = new Set([
  'track',
  'clip',
  'ayah',
  'hadith',
  'fiqh',
  'dua',
  'baby_name',
  'book',
  'book_page',
  'poster',
]);

const VALID_RELATIONS = new Set(['like', 'save', 'bookmark', 'last_read']);

const ALLOWED_DEEP_LINK_PREFIXES = [
  '/track/',
  '/t/',
  '/clips',
  '/lamhat',
  '/tadabbur',
  '/quran',
  '/hadith',
  '/fiqh',
  '/masail',
  '/ibadah',
  '/names',
  '/book/',
  '/books',
  '/social-corner',
  '/social',
  '/saved',
  '/library',
  '/collection/',
  '/playlist/',
  '/release/',
  '/scholar/',
  '/creator/',
];

const UUID_LOOSE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

const MAX_ITEMS_PER_PUSH = 5000;
const MAX_COLLECTIONS_PER_PUSH = 500;
const MAX_COLLECTION_ITEMS_PER_PUSH = 10000;
const MAX_BODY_BYTES = 10 * 1024 * 1024;

function cleanText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\0/g, '').trim().slice(0, maxLen);
}

function isSafeDeepLink(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 400 || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return false;
  }
  if (/[\\\r\n\0]/.test(trimmed)) return false;
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return false;
  }
  const lower = `${trimmed} ${decoded}`.toLowerCase();
  if (lower.includes('javascript:') || lower.includes('data:') || lower.includes('vbscript:')) {
    return false;
  }
  if (decoded.startsWith('//') || decoded.includes('\\')) return false;
  const pathOnly = trimmed.split(/[?#]/, 1)[0] || '/';
  return ALLOWED_DEEP_LINK_PREFIXES.some((p) => pathOnly === p || pathOnly.startsWith(p));
}

function sanitizeThumb(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return undefined;
}

function normalizeTs(raw, fallbackIso) {
  if (typeof raw === 'string' && ISO_TS_RE.test(raw) && Number.isFinite(Date.parse(raw))) {
    return new Date(Date.parse(raw)).toISOString();
  }
  return fallbackIso;
}

function sanitizeIncomingPayload(body) {
  const nowIso = new Date().toISOString();
  const rawItems = Array.isArray(body?.items) ? body.items : [];
  const rawCollections = Array.isArray(body?.collections) ? body.collections : [];
  const rawColItems = Array.isArray(body?.collection_items) ? body.collection_items : [];

  if (rawItems.length > MAX_ITEMS_PER_PUSH) {
    return { ok: false, error: `Maximum ${MAX_ITEMS_PER_PUSH} items per sync push` };
  }
  if (rawCollections.length > MAX_COLLECTIONS_PER_PUSH) {
    return { ok: false, error: `Maximum ${MAX_COLLECTIONS_PER_PUSH} collections per sync push` };
  }
  if (rawColItems.length > MAX_COLLECTION_ITEMS_PER_PUSH) {
    return {
      ok: false,
      error: `Maximum ${MAX_COLLECTION_ITEMS_PER_PUSH} collection links per sync push`,
    };
  }

  const items = [];
  for (const r of rawItems) {
    if (!r || typeof r !== 'object') continue;
    if (!VALID_ENTITY_TYPES.has(r.entity_type) || !VALID_RELATIONS.has(r.relation)) continue;
    const entityId = cleanText(r.entity_id, 200);
    if (!entityId) continue;
    const snap = r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : {};
    const deepLink = isSafeDeepLink(snap.deep_link) ? snap.deep_link.trim() : '/saved';
    const thumb = sanitizeThumb(snap.thumbnail_url);
    const pageNum = Number(snap.page_number);
    const resumeSec = Number(snap.resume_sec);
    const partNum = Number(snap.part_number);
    const snapshot = {
      title: cleanText(snap.title, 180) || entityId,
      ...(cleanText(snap.subtitle, 140) ? { subtitle: cleanText(snap.subtitle, 140) } : {}),
      ...(cleanText(snap.excerpt, 160) ? { excerpt: cleanText(snap.excerpt, 160) } : {}),
      ...(thumb ? { thumbnail_url: thumb } : {}),
      ...(cleanText(snap.content_language, 16)
        ? { content_language: cleanText(snap.content_language, 16) }
        : {}),
      deep_link: deepLink,
      ...(Number.isFinite(pageNum) && pageNum >= 1 && pageNum <= 50000
        ? { page_number: Math.floor(pageNum) }
        : {}),
      ...(Number.isFinite(resumeSec) && resumeSec >= 0 && resumeSec <= 86400
        ? { resume_sec: Math.floor(resumeSec) }
        : {}),
      ...(Number.isFinite(partNum) && partNum >= 1 && partNum <= 5000
        ? { part_number: Math.floor(partNum) }
        : {}),
    };
    const createdAt = normalizeTs(r.created_at, nowIso);
    const updatedAt = normalizeTs(r.updated_at, createdAt);
    const deletedAt =
      r.deleted_at && typeof r.deleted_at === 'string' && ISO_TS_RE.test(r.deleted_at)
        ? new Date(Date.parse(r.deleted_at)).toISOString()
        : null;
    items.push({
      entity_type: r.entity_type,
      entity_id: entityId,
      relation: r.relation,
      snapshot,
      created_at: createdAt,
      updated_at: updatedAt,
      deleted_at: deletedAt,
    });
  }

  const collections = [];
  for (const r of rawCollections) {
    if (!r || typeof r !== 'object') continue;
    const id = cleanText(r.id, 80);
    const name = cleanText(r.name, 60);
    if (!UUID_LOOSE_RE.test(id) || !name) continue;
    const description = cleanText(r.description, 120) || undefined;
    const createdAt = normalizeTs(r.created_at, nowIso);
    const updatedAt = normalizeTs(r.updated_at, createdAt);
    const deletedAt =
      r.deleted_at && typeof r.deleted_at === 'string' && ISO_TS_RE.test(r.deleted_at)
        ? new Date(Date.parse(r.deleted_at)).toISOString()
        : null;
    collections.push({
      id,
      name,
      ...(description ? { description } : {}),
      created_at: createdAt,
      updated_at: updatedAt,
      deleted_at: deletedAt,
    });
  }

  const collection_items = [];
  for (const r of rawColItems) {
    if (!r || typeof r !== 'object') continue;
    const collectionId = cleanText(r.collection_id, 80);
    const entityId = cleanText(r.entity_id, 200);
    if (!UUID_LOOSE_RE.test(collectionId) || !VALID_ENTITY_TYPES.has(r.entity_type) || !entityId) {
      continue;
    }
    const addedAt = normalizeTs(r.added_at, nowIso);
    const updatedAt = normalizeTs(r.updated_at, addedAt);
    const deletedAt =
      r.deleted_at && typeof r.deleted_at === 'string' && ISO_TS_RE.test(r.deleted_at)
        ? new Date(Date.parse(r.deleted_at)).toISOString()
        : null;
    collection_items.push({
      collection_id: collectionId,
      entity_type: r.entity_type,
      entity_id: entityId,
      added_at: addedAt,
      updated_at: updatedAt,
      deleted_at: deletedAt,
    });
  }

  return {
    ok: true,
    items,
    collections,
    collection_items,
    replaceAll: Boolean(body?.replace_all),
  };
}

export async function handleVaultRoute(request, env, pathname, url) {
  if (request.method === 'OPTIONS') {
    return handleV1Preflight(request);
  }

  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;

  // POST /api/vault/push
  if (pathname === '/api/vault/push') {
    if (request.method !== 'POST') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }

    let rawText;
    try {
      rawText = await request.text();
    } catch {
      return v1Json(request, { ok: false, error: 'Unable to read request body' }, 400);
    }
    if (rawText.length > MAX_BODY_BYTES) {
      return v1Json(request, { ok: false, error: 'Vault sync payload exceeds 10 MB limit' }, 413);
    }

    let body;
    try {
      body = rawText ? JSON.parse(rawText) : {};
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const validated = sanitizeIncomingPayload(body);
    if (!validated.ok) {
      return v1Json(request, { ok: false, error: validated.error }, 400);
    }

    try {
      if (hasAeonBinding(env)) {
        const result = await withAeonClient(
          env,
          async (client) => {
            const res = await client.query(
              `SELECT public.rpc_vault_sync_push_for_user(
                 $1::uuid,
                 $2::jsonb,
                 $3::jsonb,
                 $4::jsonb,
                 $5::boolean
               ) AS result`,
              [
                userId,
                JSON.stringify(validated.items),
                JSON.stringify(validated.collections),
                JSON.stringify(validated.collection_items),
                validated.replaceAll,
              ]
            );
            return res.rows[0]?.result || null;
          },
          { statementTimeoutMs: 15_000 }
        );
        return v1Json(request, { ok: true, data: result, next_cursor: null, error: null });
      }

      const sbRes = await supabaseServiceFetch(env, 'rpc/rpc_vault_sync_push_for_user', {
        method: 'POST',
        body: JSON.stringify({
          p_user_id: userId,
          p_items: validated.items,
          p_collections: validated.collections,
          p_collection_items: validated.collection_items,
          p_replace_all: validated.replaceAll,
        }),
      });
      if (!sbRes.ok) {
        return v1Json(request, { ok: false, error: 'Vault sync push failed' }, 502);
      }
      const data = await sbRes.json();
      return v1Json(request, { ok: true, data, next_cursor: null, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Vault sync storage error' }, 502);
    }
  }

  // GET /api/vault/pull
  if (pathname === '/api/vault/pull') {
    if (request.method !== 'GET') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }

    const sinceRaw = String(url.searchParams.get('since') || '').trim();
    const since =
      sinceRaw && ISO_TS_RE.test(sinceRaw) && Number.isFinite(Date.parse(sinceRaw))
        ? new Date(Date.parse(sinceRaw)).toISOString()
        : null;

    try {
      if (hasAeonBinding(env)) {
        const result = await withAeonClient(
          env,
          async (client) => {
            const res = await client.query(
              `SELECT public.rpc_vault_sync_pull_for_user($1::uuid, $2::timestamptz) AS result`,
              [userId, since]
            );
            return res.rows[0]?.result || null;
          },
          { statementTimeoutMs: 15_000 }
        );
        return v1Json(request, {
          ok: true,
          data: result || {
            items: [],
            collections: [],
            collection_items: [],
            server_time: new Date().toISOString(),
          },
          next_cursor: null,
          error: null,
        });
      }

      const sbRes = await supabaseServiceFetch(env, 'rpc/rpc_vault_sync_pull_for_user', {
        method: 'POST',
        body: JSON.stringify({
          p_user_id: userId,
          p_since: since,
        }),
      });
      if (!sbRes.ok) {
        return v1Json(request, { ok: false, error: 'Vault sync pull failed' }, 502);
      }
      const data = await sbRes.json();
      return v1Json(request, { ok: true, data, next_cursor: null, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Vault sync pull error' }, 502);
    }
  }

  return v1Json(request, { ok: false, error: 'Unknown vault endpoint' }, 404);
}
