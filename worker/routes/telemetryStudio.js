/**
 * Taffarus Production Real-Time Platform & Creator Studio — Phase 1 Edge Routes
 * Cloudflare Worker Module (`worker/routes/telemetryStudio.js`)
 *
 * Routes:
 *  - POST /api/telemetry/batch                  (public + optional JWT, max 50 events, request.cf geo enrichment, single RPC)
 *  - POST /api/engage/like                      (authenticated, atomic race-safe toggle)
 *  - POST /api/engage/save                      (authenticated, atomic race-safe toggle)
 *  - POST /api/engage/follow                    (authenticated, atomic race-safe toggle + notification)
 *  - POST /api/engage/share                     (public + optional JWT, edge geo + share channel tracking)
 *  - GET  /api/studio/overview                  (authenticated creator owner/admin only, private no-store)
 *  - GET  /api/studio/tracks/:trackId/analytics (authenticated track owner/admin only, private no-store)
 *  - GET  /api/studio/audience                  (authenticated creator owner/admin only, private no-store)
 *
 * Invariants:
 *  - ZERO `@supabase/supabase-js` imports; lightweight PostgREST `fetch` only.
 *  - ZERO raw IPs persisted; always hashed with UTC daily rotating salt via Web Crypto SHA-256.
 *  - ZERO client-trusted geo headers or timestamps; geo strictly from `request.cf`, time strictly from Postgres `now()`.
 *  - ZERO wildcard `*` CORS on authenticated routes; explicit allowlisted origin only.
 */

import {
  UUID_RE,
  extractBearerToken,
  getSupabaseConfig,
  requireAuth,
  supabaseServiceFetch,
} from '../authMiddleware.js';
import { isAllowedOrigin } from '../cors.js';

const MAX_BATCH_EVENTS = 50;
const MAX_HEARTBEAT_DELTA_SEC = 30;
const MAX_BUCKETS_PER_EVENT = 20;

const VALID_EVENT_TYPES = new Set([
  'impression',
  'click',
  'playback_start',
  'playback_heartbeat',
  'retention_buckets',
  'share',
  'playlist_add',
  'offline_download',
  'clip_impression',
  'clip_view',
  'clip_swipe',
  'clip_loop',
  'clip_full_click',
  'clip_export',
  'notification_event',
]);

const VALID_TRAFFIC_SOURCES = new Set([
  'home_browse',
  'explore',
  'search',
  'clips_feed',
  'creator_profile',
  'playlist',
  'up_next',
  'external',
  'direct',
  'notification',
]);

const VALID_SHARE_CHANNELS = new Set([
  'copy_link',
  'whatsapp',
  'telegram',
  'x',
  'instagram',
  'native_share',
  'embed',
  'other',
]);

const VALID_SURFACES = new Set(['web', 'android', 'desktop_tauri', 'embed']);
const VALID_PLAYBACK_MODES = new Set(['audio', 'video', 'background', 'car', 'offline']);
const VALID_CONTENT_FORMATS = new Set(['all', 'audio', 'video', 'clip', 'book', 'radio']);
const VALID_NOTIFICATION_ACTIONS = new Set(['sent', 'clicked', 'watched']);
const VALID_STUDIO_RANGES = new Set([
  '7d',
  '28d',
  '90d',
  '365d',
  'lifetime',
  'since_published',
  'custom',
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const BOT_UA_RE =
  /(bot\b|crawler|spider|slurp|bingpreview|headlesschrome|puppeteer|playwright|selenium|phantomjs|curl\/|wget\/|python-requests|python-urllib|go-http-client|scrapy|lighthouse|pagespeed|pingdom|uptimerobot|datadog|axios\/|node-fetch|libwww-perl|httpclient|postmanruntime)/i;

// Bounded in-memory sliding-window rate limiter keyed by daily-salted IP hash
const RATE_BUCKETS = new Map();
const MAX_RATE_BUCKET_KEYS = 10_000;

export function resetTelemetryRateLimits() {
  RATE_BUCKETS.clear();
}

function checkSlidingWindowLimit(bucketKey, maxRequests, windowMs, nowMs = Date.now()) {
  if (RATE_BUCKETS.size > MAX_RATE_BUCKET_KEYS) {
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of RATE_BUCKETS.entries()) {
      if (!timestamps.length || timestamps[timestamps.length - 1] < cutoff) {
        RATE_BUCKETS.delete(k);
      }
      if (RATE_BUCKETS.size <= MAX_RATE_BUCKET_KEYS / 2) break;
    }
  }

  const cutoff = nowMs - windowMs;
  const existing = RATE_BUCKETS.get(bucketKey) || [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    const oldest = active[0] || nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    RATE_BUCKETS.set(bucketKey, active);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  active.push(nowMs);
  RATE_BUCKETS.set(bucketKey, active);
  return { allowed: true, remaining: Math.max(0, maxRequests - active.length), retryAfterSec: 0 };
}

/**
 * Strict response headers:
 *  - Authenticated endpoints NEVER emit `Access-Control-Allow-Origin: *`.
 *  - Authenticated endpoints ALWAYS emit `Cache-Control: private, no-store`.
 */
function buildRouteHeaders(request, { authenticated = false, extra = {} } = {}) {
  const origin = String(request?.headers?.get?.('Origin') || '').trim();
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': authenticated ? 'private, no-store' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Client-Platform, X-App-Version',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    ...extra,
  };

  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  } else if (!authenticated && !origin) {
    // Public non-browser caller without Origin header — no wildcard needed either
    delete headers['Access-Control-Allow-Origin'];
  }

  return headers;
}

function jsonReply(request, payload, status = 200, opts = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildRouteHeaders(request, opts),
  });
}

export function isBotUserAgent(ua) {
  const s = String(ua || '').trim();
  if (!s) return true; // Empty User-Agent treated as automated/non-browser traffic
  return BOT_UA_RE.test(s);
}

export function parseDeviceAndOs(request) {
  const ua = String(request?.headers?.get?.('User-Agent') || '');
  const chMobile = String(request?.headers?.get?.('Sec-CH-UA-Mobile') || '').trim();

  let osFamily = 'unknown';
  if (/iphone|ipad|ipod|cfnetwork/i.test(ua)) osFamily = 'ios';
  else if (/android|dalvik/i.test(ua)) osFamily = 'android';
  else if (/cros/i.test(ua)) osFamily = 'chromeos';
  else if (/windows/i.test(ua)) osFamily = 'windows';
  else if (/mac os x|macintosh/i.test(ua)) osFamily = 'macos';
  else if (/linux/i.test(ua)) osFamily = 'linux';

  let deviceType = 'unknown';
  if (/smart-tv|smarttv|appletv|googletv|android tv|roku|tizen|web0s/i.test(ua)) {
    deviceType = 'tv';
  } else if (/carplay|android auto|tesla|automotive/i.test(ua)) {
    deviceType = 'car';
  } else if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    deviceType = 'tablet';
  } else if (chMobile === '?1' || /mobile|iphone|ipod|android|expo|okhttp|dalvik/i.test(ua)) {
    deviceType = 'mobile';
  } else if (/windows|macintosh|mac os x|linux|cros|tauri|electron/i.test(ua)) {
    deviceType = 'desktop';
  }

  return { device_type: deviceType, os_family: osFamily };
}

export function extractEdgeGeo(request) {
  const cf = request?.cf && typeof request.cf === 'object' ? request.cf : {};
  const rawCountry = String(cf.country || '').trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'XX';
  const region = String(cf.region || cf.regionCode || '').trim().slice(0, 64);
  const city = String(cf.city || '').trim().slice(0, 64);
  const timezone = String(cf.timezone || 'UTC').trim().slice(0, 64) || 'UTC';
  return { country_code: countryCode, region, city, timezone };
}

function getEdgeClientIp(request) {
  const cfIp = String(request?.headers?.get?.('CF-Connecting-IP') || '').trim();
  if (cfIp) return cfIp;
  const xff = String(request?.headers?.get?.('X-Forwarded-For') || '').trim();
  if (xff) return xff.split(',')[0].trim();
  return '0.0.0.0';
}

/**
 * Daily rotating SHA-256 IP hash so raw IPs NEVER touch PostgreSQL.
 */
export async function computeDailyVisitorHash(request, env, nowDate = new Date()) {
  const ip = getEdgeClientIp(request);
  const utcDay = nowDate.toISOString().slice(0, 10);
  const salt = String(
    env?.TELEMETRY_IP_SALT || env?.STREAM_SIGNING_SECRET || 'taffarus-edge-daily-salt-v1'
  ).trim();
  const data = new TextEncoder().encode(`${ip}|${utcDay}|${salt}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `v1_${hex.slice(0, 32)}`;
}

async function verifyOptionalBearerUser(request, env) {
  const token = extractBearerToken(request);
  if (!token) return null;
  const { url, serviceKey, anonKey } = getSupabaseConfig(env);
  const apiKey = serviceKey || anonKey;
  if (!apiKey) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id && UUID_RE.test(user.id) ? user : null;
  } catch {
    return null;
  }
}

async function callSupabaseRpc(env, rpcName, body) {
  const res = await supabaseServiceFetch(env, `rpc/${rpcName}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data, rawError: res.ok ? null : text.slice(0, 300) };
}

function sanitizeLanguageTag(raw, fallback = 'en', maxLen = 12) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, maxLen);
  return s || fallback;
}

function sanitizeDomain(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/[^a-z0-9.-]/g, '')
    .slice(0, 128);
  return s || null;
}

function sanitizeBuckets(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  const seen = new Set();
  for (const v of raw) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 99) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= MAX_BUCKETS_PER_EVENT) break;
  }
  return out.length > 0 ? out : null;
}

/**
 * Validates a single client event and strips ALL client-supplied geo/IP/timestamp fields,
 * injecting authoritative edge geo, UA device/OS, optional verified user_id, and daily visitor_hash.
 */
export function sanitizeAndEnrichTelemetryEvent(rawEvent, edgeContext) {
  if (!rawEvent || typeof rawEvent !== 'object' || Array.isArray(rawEvent)) {
    return null;
  }

  const type = String(rawEvent.type || rawEvent.event_type || '').trim().toLowerCase();
  if (!VALID_EVENT_TYPES.has(type)) return null;

  const rawTrackId = String(rawEvent.track_id || '').trim();
  const trackId = UUID_RE.test(rawTrackId) ? rawTrackId : null;
  const rawCreatorId = String(rawEvent.creator_id || '').trim();
  const creatorId = UUID_RE.test(rawCreatorId) ? rawCreatorId : null;

  if (type === 'notification_event') {
    const action = String(rawEvent.action || '').trim().toLowerCase();
    if (!VALID_NOTIFICATION_ACTIONS.has(action)) return null;
    if (!creatorId && !trackId) return null;
    return {
      type,
      track_id: trackId,
      creator_id: creatorId,
      action,
      user_id: edgeContext.user_id || null,
      visitor_hash: edgeContext.visitor_hash,
      country_code: edgeContext.country_code,
      region: edgeContext.region,
      city: edgeContext.city,
      timezone: edgeContext.timezone,
    };
  }

  if (!trackId) return null;

  const rawSessionId = String(rawEvent.session_id || '').trim();
  const sessionId = UUID_RE.test(rawSessionId) ? rawSessionId : null;

  if (
    (type === 'playback_start' || type === 'playback_heartbeat' || type === 'retention_buckets') &&
    !sessionId
  ) {
    return null;
  }

  let deltaSeconds = null;
  let positionSeconds = null;
  let isCompleted = false;
  let earlySkip = false;
  let buckets = null;
  let replayBuckets = null;
  let shareChannel = null;

  if (type === 'playback_start') {
    const pos = Number(rawEvent.position_seconds ?? 0);
    positionSeconds = Number.isFinite(pos) ? Math.max(0, Math.round(pos)) : 0;
  } else if (type === 'playback_heartbeat') {
    const delta = Number(rawEvent.delta_seconds ?? rawEvent.watch_delta_seconds);
    const pos = Number(rawEvent.position_seconds ?? 0);
    if (!Number.isFinite(delta) || delta < 0) return null;
    deltaSeconds = Math.min(MAX_HEARTBEAT_DELTA_SEC, Math.max(0, Math.round(delta)));
    positionSeconds = Number.isFinite(pos) ? Math.max(0, Math.round(pos)) : 0;
    isCompleted = Boolean(rawEvent.is_completed ?? rawEvent.completed);
    earlySkip = Boolean(rawEvent.early_skip);
  } else if (type === 'retention_buckets') {
    if (
      Array.isArray(rawEvent.buckets) &&
      rawEvent.buckets.length > 0 &&
      typeof rawEvent.buckets[0] === 'object' &&
      rawEvent.buckets[0] !== null
    ) {
      const uniqueIds = [];
      const replayIds = [];
      for (const item of rawEvent.buckets) {
        const bIdx = Number(item?.bucket);
        if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx > 99) continue;
        const uniqueReached = Number(item?.unique_reached ?? 0);
        const hits = Number(item?.hits ?? 0);
        if (uniqueReached > 0) uniqueIds.push(bIdx);
        if (hits > uniqueReached || (uniqueReached === 0 && hits > 0)) replayIds.push(bIdx);
      }
      buckets = sanitizeBuckets(uniqueIds);
      replayBuckets = sanitizeBuckets(replayIds);
    } else {
      buckets = sanitizeBuckets(rawEvent.buckets);
      replayBuckets = sanitizeBuckets(rawEvent.replay_buckets);
    }
    if (!buckets && !replayBuckets) return null;
  } else if (type === 'share') {
    const ch = String(rawEvent.channel || '').trim().toLowerCase();
    if (!VALID_SHARE_CHANNELS.has(ch)) return null;
    shareChannel = ch;
  }

  const rawSource = String(rawEvent.traffic_source || 'direct').trim().toLowerCase();
  const trafficSource = VALID_TRAFFIC_SOURCES.has(rawSource) ? rawSource : 'direct';

  const rawSurface = String(rawEvent.surface || rawEvent.app_surface || 'web').trim().toLowerCase();
  const surface = VALID_SURFACES.has(rawSurface) ? rawSurface : 'web';

  const rawMode = String(rawEvent.playback_mode || 'audio').trim().toLowerCase();
  const playbackMode = VALID_PLAYBACK_MODES.has(rawMode) ? rawMode : 'audio';

  const rawSearchQuery = String(rawEvent.search_query || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .toLowerCase()
    .slice(0, 120);
  const rawSourceTrack = String(rawEvent.source_track_id || '').trim();
  const sourceTrackId = UUID_RE.test(rawSourceTrack) ? rawSourceTrack : null;
  const sourcePlaylistId =
    String(rawEvent.source_playlist_id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 80) || null;
  const sourcePlaylistName =
    String(rawEvent.source_playlist_name || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 120) || null;
  const thumbnailVariantId =
    String(rawEvent.thumbnail_variant_id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || null;

  return {
    type,
    track_id: trackId,
    session_id: sessionId,
    user_id: edgeContext.user_id || null,
    visitor_hash: edgeContext.visitor_hash,
    traffic_source: trafficSource,
    surface,
    playback_mode: playbackMode,
    device_type: edgeContext.device_type,
    os_family: edgeContext.os_family,
    country_code: edgeContext.country_code,
    region: edgeContext.region,
    city: edgeContext.city,
    timezone: edgeContext.timezone,
    app_language: sanitizeLanguageTag(rawEvent.app_language, 'en', 12),
    content_language: rawEvent.content_language
      ? sanitizeLanguageTag(rawEvent.content_language, 'unknown', 16)
      : null,
    referrer_domain: sanitizeDomain(rawEvent.referrer_domain),
    search_query: rawSearchQuery || null,
    source_track_id: sourceTrackId,
    source_playlist_id: sourcePlaylistId,
    source_playlist_name: sourcePlaylistName,
    thumbnail_variant_id: thumbnailVariantId,
    delta_seconds: deltaSeconds,
    position_seconds: positionSeconds,
    is_completed: isCompleted,
    early_skip: earlySkip,
    buckets,
    replay_buckets: replayBuckets,
    share_channel: shareChannel,
  };
}

/**
 * Authorizes a verified user for a creator studio resource (owner, linked reciter, or admin).
 */
async function authorizeCreatorOwnership(auth, env, targetCreatorId) {
  if (!auth?.ok || !auth.user?.id) return false;
  if (!UUID_RE.test(String(targetCreatorId || ''))) return false;
  if (auth.user.id === targetCreatorId) return true;
  if (auth.profile?.role === 'admin') return true;
  if (
    auth.profile?.verified_scholar_id &&
    String(auth.profile.verified_scholar_id) === targetCreatorId
  ) {
    return true;
  }

  try {
    const cpRes = await supabaseServiceFetch(
      env,
      `creator_profiles?id=eq.${encodeURIComponent(auth.user.id)}&select=role,is_banned,linked_reciter_id&limit=1`
    );
    if (cpRes.ok) {
      const rows = await cpRes.json();
      const cp = Array.isArray(rows) ? rows[0] : null;
      if (cp && !cp.is_banned) {
        if (cp.role === 'admin') return true;
        if (cp.linked_reciter_id && String(cp.linked_reciter_id) === targetCreatorId) return true;
      }
    }
  } catch {
    // Fail closed on profile lookup failure
  }

  return false;
}

function normalizeStudioRange(raw) {
  const s = String(raw || '28d').trim().toLowerCase();
  return VALID_STUDIO_RANGES.has(s) ? s : '28d';
}

function normalizeIsoDate(raw) {
  const s = String(raw || '').trim();
  return ISO_DATE_RE.test(s) ? s : null;
}

function normalizeContentFormat(raw) {
  const s = String(raw || 'all').trim().toLowerCase();
  return VALID_CONTENT_FORMATS.has(s) ? s : 'all';
}

// ============================================================================
// ROUTE HANDLERS
// ============================================================================

async function handleTelemetryBatch(request, env, ctx, url) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const rawEvents = body?.events;
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return jsonReply(request, { ok: false, error: 'events must be a non-empty array' }, 400);
  }
  if (rawEvents.length > MAX_BATCH_EVENTS) {
    return jsonReply(
      request,
      { ok: false, error: `Batch exceeds maximum of ${MAX_BATCH_EVENTS} events` },
      400
    );
  }

  // Drop automated crawler / headless traffic before hitting Postgres
  const ua = request.headers.get('User-Agent') || '';
  if (isBotUserAgent(ua)) {
    return jsonReply(
      request,
      { ok: true, accepted: 0, dropped: rawEvents.length, bot_filtered: true },
      202
    );
  }

  const visitorHash = await computeDailyVisitorHash(request, env);
  const rl = checkSlidingWindowLimit(`telemetry:${visitorHash}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonReply(
      request,
      { ok: false, error: 'Rate limit exceeded' },
      429,
      { extra: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const [optionalUser, edgeGeo, deviceOs] = await Promise.all([
    verifyOptionalBearerUser(request, env),
    Promise.resolve(extractEdgeGeo(request)),
    Promise.resolve(parseDeviceAndOs(request)),
  ]);

  const edgeContext = {
    user_id: optionalUser?.id || null,
    visitor_hash: visitorHash,
    ...edgeGeo,
    ...deviceOs,
  };

  const enrichedEvents = [];
  let dropped = 0;
  for (const ev of rawEvents) {
    const clean = sanitizeAndEnrichTelemetryEvent(ev, edgeContext);
    if (clean) enrichedEvents.push(clean);
    else dropped += 1;
  }

  if (enrichedEvents.length === 0) {
    return jsonReply(
      request,
      { ok: false, error: 'No valid telemetry events in batch', dropped },
      400
    );
  }

  const rpcPromise = callSupabaseRpc(env, 'rpc_ingest_telemetry_batch', {
    p_events: enrichedEvents,
  }).catch(() => ({ ok: false }));

  const forceSync = url?.searchParams?.get('sync') === '1';
  if (ctx && typeof ctx.waitUntil === 'function' && !forceSync) {
    ctx.waitUntil(rpcPromise);
    return jsonReply(
      request,
      { ok: true, accepted: enrichedEvents.length, dropped },
      202
    );
  }

  const rpcRes = await rpcPromise;
  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to ingest telemetry batch' }, 502);
  }

  return jsonReply(
    request,
    { ok: true, accepted: enrichedEvents.length, dropped },
    202
  );
}

async function handleEngageLike(request, env) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const rl = checkSlidingWindowLimit(`engage:${auth.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonReply(request, { ok: false, error: 'Rate limit exceeded' }, 429, {
      authenticated: true,
      extra: { 'Retry-After': String(rl.retryAfterSec) },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400, { authenticated: true });
  }

  const trackId = String(body?.track_id || '').trim();
  if (!UUID_RE.test(trackId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID track_id is required' }, 400, {
      authenticated: true,
    });
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_toggle_like', {
    p_track_id: trackId,
    p_user_id: auth.user.id,
  });

  if (!rpcRes.ok) {
    const status = rpcRes.status === 404 || String(rpcRes.rawError || '').includes('P0002') ? 404 : 502;
    return jsonReply(request, { ok: false, error: status === 404 ? 'Track not found' : 'Failed to toggle like' }, status, {
      authenticated: true,
    });
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

/**
 * Private dislike toggle — NEVER returns dislikes_count in any public response.
 */
async function handleEngageDislike(request, env) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const rl = checkSlidingWindowLimit(`engage:${auth.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonReply(request, { ok: false, error: 'Rate limit exceeded' }, 429, {
      authenticated: true,
      extra: { 'Retry-After': String(rl.retryAfterSec) },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400, { authenticated: true });
  }

  const trackId = String(body?.track_id || '').trim();
  if (!UUID_RE.test(trackId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID track_id is required' }, 400, {
      authenticated: true,
    });
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_toggle_dislike', {
    p_track_id: trackId,
    p_user_id: auth.user.id,
  });

  if (!rpcRes.ok) {
    const status = rpcRes.status === 404 || String(rpcRes.rawError || '').includes('P0002') ? 404 : 502;
    return jsonReply(
      request,
      { ok: false, error: status === 404 ? 'Track not found' : 'Failed to toggle dislike' },
      status,
      { authenticated: true }
    );
  }

  // Strictly whitelist response fields so dislikes_count can NEVER leak publicly
  return jsonReply(
    request,
    {
      ok: true,
      track_id: trackId,
      disliked: Boolean(rpcRes.data?.disliked),
    },
    200,
    { authenticated: true }
  );
}

async function handleEngageSave(request, env) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const rl = checkSlidingWindowLimit(`engage:${auth.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonReply(request, { ok: false, error: 'Rate limit exceeded' }, 429, {
      authenticated: true,
      extra: { 'Retry-After': String(rl.retryAfterSec) },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400, { authenticated: true });
  }

  const trackId = String(body?.track_id || '').trim();
  if (!UUID_RE.test(trackId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID track_id is required' }, 400, {
      authenticated: true,
    });
  }

  const collection = String(body?.collection_name || body?.collection || 'Saved')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 64) || 'Saved';

  const rpcRes = await callSupabaseRpc(env, 'rpc_toggle_save', {
    p_track_id: trackId,
    p_collection: collection,
    p_user_id: auth.user.id,
  });

  if (!rpcRes.ok) {
    const status = rpcRes.status === 404 || String(rpcRes.rawError || '').includes('P0002') ? 404 : 502;
    return jsonReply(request, { ok: false, error: status === 404 ? 'Track not found' : 'Failed to toggle save' }, status, {
      authenticated: true,
    });
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleEngageFollow(request, env) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const rl = checkSlidingWindowLimit(`engage:${auth.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonReply(request, { ok: false, error: 'Rate limit exceeded' }, 429, {
      authenticated: true,
      extra: { 'Retry-After': String(rl.retryAfterSec) },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400, { authenticated: true });
  }

  const creatorId = String(body?.creator_id || '').trim();
  if (!UUID_RE.test(creatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creator_id is required' }, 400, {
      authenticated: true,
    });
  }
  if (creatorId === auth.user.id) {
    return jsonReply(request, { ok: false, error: 'Cannot follow yourself' }, 400, {
      authenticated: true,
    });
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_toggle_follow', {
    p_creator_id: creatorId,
    p_user_id: auth.user.id,
  });

  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to toggle follow' }, 502, {
      authenticated: true,
    });
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleEngageShare(request, env) {
  if (request.method !== 'POST') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonReply(request, { ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const trackId = String(body?.track_id || '').trim();
  const channel = String(body?.channel || 'copy_link').trim().toLowerCase();
  if (!UUID_RE.test(trackId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID track_id is required' }, 400);
  }
  if (!VALID_SHARE_CHANNELS.has(channel)) {
    return jsonReply(request, { ok: false, error: 'Invalid share channel' }, 400);
  }

  const visitorHash = await computeDailyVisitorHash(request, env);
  const rl = checkSlidingWindowLimit(`share:${visitorHash}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonReply(request, { ok: false, error: 'Rate limit exceeded' }, 429, {
      extra: { 'Retry-After': String(rl.retryAfterSec) },
    });
  }

  const [optionalUser, edgeGeo, deviceOs] = await Promise.all([
    verifyOptionalBearerUser(request, env),
    Promise.resolve(extractEdgeGeo(request)),
    Promise.resolve(parseDeviceAndOs(request)),
  ]);

  const enriched = sanitizeAndEnrichTelemetryEvent(
    {
      type: 'share',
      track_id: trackId,
      channel,
      surface: body?.surface || 'web',
      traffic_source: body?.traffic_source || 'direct',
    },
    {
      user_id: optionalUser?.id || null,
      visitor_hash: visitorHash,
      ...edgeGeo,
      ...deviceOs,
    }
  );

  const rpcRes = await callSupabaseRpc(env, 'rpc_ingest_telemetry_batch', {
    p_events: [enriched],
  });
  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to record share' }, 502);
  }

  let sharesCount = 0;
  try {
    const trRes = await supabaseServiceFetch(
      env,
      `tracks?id=eq.${encodeURIComponent(trackId)}&select=shares_count&limit=1`
    );
    if (trRes.ok) {
      const rows = await trRes.json();
      sharesCount = Number(rows?.[0]?.shares_count ?? 0);
    }
  } catch {
    // Non-fatal fallback
  }

  return jsonReply(
    request,
    { ok: true, track_id: trackId, channel, shares_count: sharesCount },
    200
  );
}

async function handleStudioOverview(request, env, url) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const requestedCreatorId = String(
    url.searchParams.get('creatorId') || url.searchParams.get('creator_id') || auth.user.id
  ).trim();
  if (!UUID_RE.test(requestedCreatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creatorId is required' }, 400, {
      authenticated: true,
    });
  }

  const allowed = await authorizeCreatorOwnership(auth, env, requestedCreatorId);
  if (!allowed) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const range = normalizeStudioRange(url.searchParams.get('range'));
  const start = normalizeIsoDate(url.searchParams.get('start'));
  const end = normalizeIsoDate(url.searchParams.get('end'));
  const rpcBody = {
    p_creator_id: requestedCreatorId,
    p_range: range,
  };
  if (start && end) {
    rpcBody.p_start = start;
    rpcBody.p_end = end;
  }
  const rpcRes = await callSupabaseRpc(env, 'rpc_get_studio_overview', rpcBody);

  if (!rpcRes.ok) {
    const status = String(rpcRes.rawError || '').includes('42501') ? 403 : 502;
    return jsonReply(
      request,
      { ok: false, error: status === 403 ? 'Forbidden' : 'Failed to load studio overview' },
      status,
      { authenticated: true }
    );
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleStudioTrackAnalytics(request, env, url, trackId) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  if (!UUID_RE.test(trackId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID trackId is required' }, 400, {
      authenticated: true,
    });
  }

  // Enforce track ownership before calling service-role analytics RPC
  const trackRes = await supabaseServiceFetch(
    env,
    `tracks?id=eq.${encodeURIComponent(trackId)}&select=id,creator_id,uploaded_by,reciter_id&limit=1`
  );
  if (!trackRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to resolve track ownership' }, 502, {
      authenticated: true,
    });
  }
  const trackRows = await trackRes.json();
  const track = Array.isArray(trackRows) ? trackRows[0] : null;
  if (!track) {
    return jsonReply(request, { ok: false, error: 'Track not found' }, 404, { authenticated: true });
  }

  const candidateOwnerIds = [track.creator_id, track.uploaded_by, track.reciter_id].filter((id) =>
    UUID_RE.test(String(id || ''))
  );
  let authorized = false;
  for (const ownerId of candidateOwnerIds) {
    if (await authorizeCreatorOwnership(auth, env, ownerId)) {
      authorized = true;
      break;
    }
  }
  if (!authorized) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const range = normalizeStudioRange(url.searchParams.get('range'));
  const start = normalizeIsoDate(url.searchParams.get('start'));
  const end = normalizeIsoDate(url.searchParams.get('end'));
  const rpcBody = {
    p_track_id: trackId,
    p_range: range,
  };
  if (start && end) {
    rpcBody.p_start = start;
    rpcBody.p_end = end;
  }
  const rpcRes = await callSupabaseRpc(env, 'rpc_get_track_analytics', rpcBody);

  if (!rpcRes.ok) {
    const status = String(rpcRes.rawError || '').includes('P0002') ? 404 : 502;
    return jsonReply(
      request,
      { ok: false, error: status === 404 ? 'Track not found' : 'Failed to load track analytics' },
      status,
      { authenticated: true }
    );
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleStudioAudience(request, env, url) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const requestedCreatorId = String(
    url.searchParams.get('creatorId') || url.searchParams.get('creator_id') || auth.user.id
  ).trim();
  if (!UUID_RE.test(requestedCreatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creatorId is required' }, 400, {
      authenticated: true,
    });
  }

  const allowed = await authorizeCreatorOwnership(auth, env, requestedCreatorId);
  if (!allowed) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const range = normalizeStudioRange(url.searchParams.get('range'));
  const start = normalizeIsoDate(url.searchParams.get('start'));
  const end = normalizeIsoDate(url.searchParams.get('end'));
  const rpcRes = start && end
    ? await callSupabaseRpc(env, 'rpc_get_studio_audience_analytics', {
        p_creator_id: requestedCreatorId,
        p_range: range,
        p_start: start,
        p_end: end,
      })
    : await callSupabaseRpc(env, 'rpc_get_creator_audience', {
        p_creator_id: requestedCreatorId,
        p_range: range,
      });

  if (!rpcRes.ok) {
    const status = String(rpcRes.rawError || '').includes('42501') ? 403 : 502;
    return jsonReply(
      request,
      { ok: false, error: status === 403 ? 'Forbidden' : 'Failed to load creator audience' },
      status,
      { authenticated: true }
    );
  }

  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleStudioContent(request, env, url) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const requestedCreatorId = String(
    url.searchParams.get('creatorId') || url.searchParams.get('creator_id') || auth.user.id
  ).trim();
  if (!UUID_RE.test(requestedCreatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creatorId is required' }, 400, {
      authenticated: true,
    });
  }
  const allowed = await authorizeCreatorOwnership(auth, env, requestedCreatorId);
  if (!allowed) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const format = normalizeContentFormat(url.searchParams.get('format'));
  const range = normalizeStudioRange(url.searchParams.get('range'));
  const start = normalizeIsoDate(url.searchParams.get('start'));
  const end = normalizeIsoDate(url.searchParams.get('end'));
  const rpcBody = {
    p_creator_id: requestedCreatorId,
    p_format: format,
    p_range: range,
  };
  if (start && end) {
    rpcBody.p_start = start;
    rpcBody.p_end = end;
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_get_studio_content_analytics', rpcBody);
  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to load content analytics' }, 502, {
      authenticated: true,
    });
  }
  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleStudioLatestBenchmark(request, env, url) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const requestedCreatorId = String(
    url.searchParams.get('creatorId') || url.searchParams.get('creator_id') || auth.user.id
  ).trim();
  if (!UUID_RE.test(requestedCreatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creatorId is required' }, 400, {
      authenticated: true,
    });
  }
  const allowed = await authorizeCreatorOwnership(auth, env, requestedCreatorId);
  if (!allowed) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_get_latest_track_benchmark', {
    p_creator_id: requestedCreatorId,
  });
  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to load latest track benchmark' }, 502, {
      authenticated: true,
    });
  }
  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

async function handleStudioCompareTracks(request, env, url) {
  if (request.method !== 'GET') {
    return jsonReply(request, { ok: false, error: 'Method not allowed' }, 405, { authenticated: true });
  }
  const auth = await requireAuth(request, env);
  if (auth.ok && env.DATABASE_PRIMARY==='aeon') env = {...env,AEON_RPC_USER:auth.user.id};
  if (!auth.ok) {
    return jsonReply(request, { ok: false, error: 'Authentication required' }, auth.response.status, {
      authenticated: true,
    });
  }

  const requestedCreatorId = String(
    url.searchParams.get('creatorId') || url.searchParams.get('creator_id') || auth.user.id
  ).trim();
  if (!UUID_RE.test(requestedCreatorId)) {
    return jsonReply(request, { ok: false, error: 'Valid UUID creatorId is required' }, 400, {
      authenticated: true,
    });
  }
  const allowed = await authorizeCreatorOwnership(auth, env, requestedCreatorId);
  if (!allowed) {
    return jsonReply(request, { ok: false, error: 'Forbidden' }, 403, { authenticated: true });
  }

  const rawIds = String(url.searchParams.get('trackIds') || url.searchParams.get('track_ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter((id) => UUID_RE.test(id))
    .slice(0, 3);
  if (rawIds.length === 0) {
    return jsonReply(request, { ok: false, error: 'At least one valid UUID trackId is required' }, 400, {
      authenticated: true,
    });
  }

  const alignDayZero = url.searchParams.get('alignDayZero') === 'true' || url.searchParams.get('alignDayZero') === '1';
  const range = normalizeStudioRange(url.searchParams.get('range'));
  const start = normalizeIsoDate(url.searchParams.get('start'));
  const end = normalizeIsoDate(url.searchParams.get('end'));
  const rpcBody = {
    p_creator_id: requestedCreatorId,
    p_track_ids: rawIds,
    p_align_day_zero: alignDayZero,
    p_range: range,
  };
  if (start && end) {
    rpcBody.p_start = start;
    rpcBody.p_end = end;
  }

  const rpcRes = await callSupabaseRpc(env, 'rpc_compare_tracks', rpcBody);
  if (!rpcRes.ok) {
    return jsonReply(request, { ok: false, error: 'Failed to compare tracks' }, 502, {
      authenticated: true,
    });
  }
  return jsonReply(request, rpcRes.data, 200, { authenticated: true });
}

/**
 * Main router entry point mounted in `worker/index.js`.
 * Returns `null` for unmatched paths so existing routes continue untouched.
 */
export async function handleTelemetryStudioRoutes(request, env, ctx, url, pathname) {
  if (pathname === '/api/telemetry/batch') {
    return handleTelemetryBatch(request, env, ctx, url);
  }
  if (pathname === '/api/engage/like') {
    return handleEngageLike(request, env);
  }
  if (pathname === '/api/engage/dislike') {
    return handleEngageDislike(request, env);
  }
  if (pathname === '/api/engage/save') {
    return handleEngageSave(request, env);
  }
  if (pathname === '/api/engage/follow') {
    return handleEngageFollow(request, env);
  }
  if (pathname === '/api/engage/share') {
    return handleEngageShare(request, env);
  }
  if (pathname === '/api/studio/overview') {
    return handleStudioOverview(request, env, url);
  }
  if (pathname === '/api/studio/content') {
    return handleStudioContent(request, env, url);
  }
  if (pathname === '/api/studio/audience') {
    return handleStudioAudience(request, env, url);
  }
  if (pathname === '/api/studio/latest-benchmark') {
    return handleStudioLatestBenchmark(request, env, url);
  }
  if (pathname === '/api/studio/compare') {
    return handleStudioCompareTracks(request, env, url);
  }
  const trackAnalyticsMatch = pathname.match(/^\/api\/studio\/tracks\/([^/]+)\/analytics$/);
  if (trackAnalyticsMatch) {
    const trackId = decodeURIComponent(trackAnalyticsMatch[1] || '').trim();
    return handleStudioTrackAnalytics(request, env, url, trackId);
  }
  return null;
}

/**
 * Scheduled maintenance helper invoked from Cloudflare Worker's cron trigger
 * as a zero-dependency complement/fallback to `pg_cron`.
 */
export async function runTelemetryMaintenanceCron(env) {
  if (!env?.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, skipped: true };
  try {
    return await callSupabaseRpc(env, 'rpc_prune_telemetry_maintenance', {});
  } catch {
    return { ok: false };
  }
}
