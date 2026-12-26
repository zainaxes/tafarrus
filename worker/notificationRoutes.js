/**
 * Taffarus Global Notification Centre — Cloudflare Worker Edge APIs (YugabyteDB YSQL)
 *
 * Pure distributed YSQL via Hyperdrive (`withAeonClient`):
 *  - ZERO Supabase JS client
 *  - ZERO `auth.uid()` SQL syntax
 *  - ZERO Supabase Realtime publications
 *
 * Routes:
 *  - GET  /api/location/bootstrap             (public, edge-cached 1h — Cloudflare request.cf + R2 hijri-offsets.json)
 *  - GET  /api/notifications                  (keyset paginated, world=all|creators|community)
 *  - POST /api/notifications/read             (mark specific ids or all read)
 *  - PUT  /api/notifications/prefs            (upsert user_notification_prefs)
 *  - PUT  /api/notifications/creator-bell     (upsert user_creator_bells: all|important|off)
 *  - POST /api/notifications/devices          (register push token & timezone)
 *  - GET  /api/notifications/stream           (lightweight visibility-delta / SSE sync)
 *  - POST /api/notifications/internal/publish (worker/admin creator upload burst-collapse publisher)
 */

import { hasAeonBinding, withAeonClient } from './aeonClient.js';
import {
  buildAuthHeaders,
  handleV1Preflight,
  requireAuth,
  v1Json,
} from './authMiddleware.js';

const DEFAULT_HIJRI_OFFSETS = {
  updated_at: '2026-12-22T00:00:00Z',
  default_offset: 0,
  by_country: {
    PK: -1,
    IN: -1,
    BD: -1,
    AF: -1,
    NP: -1,
    LK: -1,
    ZA: -1,
    SA: 0,
    AE: 0,
    QA: 0,
    KW: 0,
    BH: 0,
    OM: 0,
    TR: 0,
    EG: 0,
    GB: 0,
    US: 0,
    CA: 0,
    ID: 0,
    MY: 0,
    SG: 0,
  },
};

const VALID_CALC_METHODS = new Set([
  'Karachi',
  'UmmAlQura',
  'MoonsightingCommittee',
  'MuslimWorldLeague',
  'NorthAmerica',
  'Turkey',
  'Singapore',
  'Egyptian',
]);
const VALID_BELL_MODES = new Set(['all', 'important', 'off']);
const VALID_TONES = new Set(['quiet', 'warm', 'virtue']);
const VALID_PLATFORMS = new Set(['android', 'web', 'desktop_tauri']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const REGIONAL_DEFAULTS = {
  PK: { calc_method: 'Karachi', madhab: 'Hanafi', jamaat_offsets: { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  IN: { calc_method: 'Karachi', madhab: 'Hanafi', jamaat_offsets: { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  BD: { calc_method: 'Karachi', madhab: 'Hanafi', jamaat_offsets: { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  AF: { calc_method: 'Karachi', madhab: 'Hanafi', jamaat_offsets: { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  SA: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  AE: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  QA: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  KW: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  BH: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  OM: { calc_method: 'UmmAlQura', madhab: 'Shafi', jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 } },
  GB: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  IE: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  DE: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  FR: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  NL: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  SE: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  NO: { calc_method: 'MoonsightingCommittee', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  US: { calc_method: 'NorthAmerica', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  CA: { calc_method: 'NorthAmerica', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  TR: { calc_method: 'Turkey', madhab: 'Hanafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  ID: { calc_method: 'Singapore', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  MY: { calc_method: 'Singapore', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  SG: { calc_method: 'Singapore', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  EG: { calc_method: 'Egyptian', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  MA: { calc_method: 'Egyptian', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  DZ: { calc_method: 'Egyptian', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
  TN: { calc_method: 'Egyptian', madhab: 'Shafi', jamaat_offsets: { fajr: 15, dhuhr: 10, asr: 10, maghrib: 5, isha: 10 } },
};

function resolveRegionalDefaults(countryCode) {
  const cc = String(countryCode || 'PK').toUpperCase();
  return (
    REGIONAL_DEFAULTS[cc] || {
      calc_method: 'MuslimWorldLeague',
      madhab: 'Hanafi',
      jamaat_offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 },
    }
  );
}

async function readHijriOffsetsFromR2(env) {
  try {
    const bucket = env?.BOOKS_R2 || env?.MAIN_R2 || env?.LAWAIH_R2;
    if (bucket && typeof bucket.get === 'function') {
      const obj = await bucket.get('config/hijri-offsets.json');
      if (obj) {
        const parsed = JSON.parse(await obj.text());
        if (parsed && typeof parsed === 'object' && parsed.by_country) {
          return parsed;
        }
      }
    }
  } catch {
    // Fallback to bundled registry cleanly
  }
  return DEFAULT_HIJRI_OFFSETS;
}

export function isInsideQuietHours(nowDate, timezone, startHhmm = '23:00', endHhmm = '05:00') {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Karachi',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    const parts = fmt.formatToParts(nowDate);
    const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const curMin = hh * 60 + mm;

    const [sh, sm] = String(startHhmm).split(':').map(Number);
    const [eh, em] = String(endHhmm).split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;

    if (startMin === endMin) return false;
    if (startMin > endMin) {
      // Cross-midnight window (e.g. 23:00 -> 05:00)
      return curMin >= startMin || curMin < endMin;
    }
    return curMin >= startMin && curMin < endMin;
  } catch {
    return false;
  }
}

export function getLocalDateString(nowDate, timezone) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(nowDate);
  } catch {
    return nowDate.toISOString().slice(0, 10);
  }
}

export function buildCreatorUploadGroupKey(creatorId, nowDate = new Date()) {
  const bucket10Min = Math.floor(nowDate.getTime() / (10 * 60 * 1000));
  return `creator:${creatorId}:upload:${bucket10Min}`;
}

function isSafeDeepLink(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || /[\\\r\n\0]/.test(trimmed)) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  return !lower.includes('javascript:') && !lower.includes('data:');
}

/**
 * Pure burst-collapsing publisher executed inside YugabyteDB YSQL transaction.
 * 5 rapid uploads in 10 minutes -> 1 row (grouped_count = 5), <= 1 OS push, respects quiet hours & daily_push_cap.
 */
export async function publishCreatorUploadNotificationYsql(client, params) {
  const {
    userId,
    creatorId,
    creatorName,
    itemType = 'recitation',
    itemTitle,
    thumbnailUrl = null,
    deepLink = `/scholar/${encodeURIComponent(creatorId)}`,
    nowDate = new Date(),
  } = params;

  const groupKey = buildCreatorUploadGroupKey(creatorId, nowDate);
  const safeLink = isSafeDeepLink(deepLink) ? deepLink : '/';
  const singleBody = `${creatorName} shared "${String(itemTitle || 'a new upload').slice(0, 80)}"`;

  // Load user prefs (defaults if row not created yet)
  const prefRes = await client.query(
    `SELECT creators_enabled, timezone, quiet_hours_start, quiet_hours_end, daily_push_cap
     FROM public.user_notification_prefs
     WHERE user_id = $1::uuid`,
    [userId]
  );
  const prefs = prefRes.rows[0] || {
    creators_enabled: true,
    timezone: 'Asia/Karachi',
    quiet_hours_start: '23:00',
    quiet_hours_end: '05:00',
    daily_push_cap: 3,
  };
  if (!prefs.creators_enabled) {
    return { skipped: true, reason: 'creators_disabled' };
  }

  const quiet = isInsideQuietHours(
    nowDate,
    prefs.timezone,
    prefs.quiet_hours_start,
    prefs.quiet_hours_end
  );
  const localDate = getLocalDateString(nowDate, prefs.timezone);

  // Upsert / collapse into 10-minute bucket (only unread row collapses)
  const existingRes = await client.query(
    `SELECT id, grouped_count, pushed_at
     FROM public.user_notifications
     WHERE user_id = $1::uuid AND group_key = $2 AND is_read = false
     LIMIT 1`,
    [userId, groupKey]
  );

  let notificationRow;
  let shouldPush = false;

  if (existingRes.rows[0]) {
    const nextCount = Number(existingRes.rows[0].grouped_count || 1) + 1;
    const plural = itemType.endsWith('s') ? itemType : `${itemType}s`;
    const groupedBody = `${creatorName} shared ${nextCount} new ${plural}`;
    const upd = await client.query(
      `UPDATE public.user_notifications
       SET grouped_count = $1,
           body = $2,
           message = $2,
           updated_at = $3::timestamptz
       WHERE user_id = $4::uuid AND id = $5::uuid
       RETURNING id, user_id, group_key, grouped_count, title, body, deep_link, is_read, pushed_at`,
      [nextCount, groupedBody, nowDate.toISOString(), userId, existingRes.rows[0].id]
    );
    notificationRow = upd.rows[0];
    // Never buzz again for collapsed updates inside the same 10-minute bucket
    shouldPush = false;
  } else {
    if (!quiet) {
      const capRes = await client.query(
        `INSERT INTO public.user_daily_push_counts (user_id, local_date, push_count)
         VALUES ($1::uuid, $2::date, 1)
         ON CONFLICT (user_id, local_date) DO UPDATE
         SET push_count = user_daily_push_counts.push_count + 1
         WHERE user_daily_push_counts.push_count < $3
         RETURNING push_count`,
        [userId, localDate, Number(prefs.daily_push_cap) || 3]
      );
      shouldPush = capRes.rows.length > 0;
    }

    // Only record pushed_at after an external push provider (FCM/APNs/WebPush) confirms delivery.
    const pushedAtIso = null;
    const ins = await client.query(
      `INSERT INTO public.user_notifications (
         user_id, created_at, world, event_type, group_key, grouped_count,
         actor_id, title, body, message, thumbnail_url, deep_link, is_read, pushed_at, updated_at
       ) VALUES (
         $1::uuid, $2::timestamptz, 'creators', 'creator_upload', $3, 1,
         $4::uuid, $5, $6, $6, $7, $8, false, $9::timestamptz, $2::timestamptz
       )
       RETURNING id, user_id, group_key, grouped_count, title, body, deep_link, is_read, pushed_at`,
      [
        userId,
        nowDate.toISOString(),
        groupKey,
        UUID_RE.test(String(creatorId)) ? creatorId : null,
        creatorName,
        singleBody,
        thumbnailUrl,
        safeLink,
        pushedAtIso,
      ]
    );
    notificationRow = ins.rows[0];
  }

  return {
    notification: notificationRow,
    shouldPush,
    quietSuppressed: quiet,
  };
}

export async function handleNotificationRoute(request, env, pathname, url) {
  if (request.method === 'OPTIONS') {
    return handleV1Preflight(request);
  }

  // 1. Public Per-Visitor Edge Location & Hijri Offset Bootstrap (zero GPS prompt; never shared-cache per-IP city)
  if (pathname === '/api/location/bootstrap') {
    const cf = request.cf || {};
    const country = String(cf.country || url.searchParams.get('country') || '').toUpperCase();
    const effectiveCountry = country || 'PK';
    const city = String(cf.city || '').trim();
    const latitude = Number.isFinite(Number(cf.latitude)) ? Number(cf.latitude) : null;
    const longitude = Number.isFinite(Number(cf.longitude)) ? Number(cf.longitude) : null;
    const timezone = String(cf.timezone || '');
    const defaults = resolveRegionalDefaults(effectiveCountry);
    const registry = await readHijriOffsetsFromR2(env);
    const hijriOffset =
      typeof registry.by_country?.[effectiveCountry] === 'number'
        ? registry.by_country[effectiveCountry]
        : Number(registry.default_offset || 0);

    return new Response(
      JSON.stringify({
        ok: true,
        data: {
          country_code: effectiveCountry,
          city: city || null,
          latitude,
          longitude,
          timezone: timezone || null,
          calc_method: defaults.calc_method,
          madhab: defaults.madhab,
          jamaat_offsets: defaults.jamaat_offsets,
          hijri_offset: hijriOffset,
          hijri_registry_updated_at: registry.updated_at || null,
        },
      }),
      {
        status: 200,
        headers: buildAuthHeaders(request, {
          'Cache-Control': 'private, no-store',
        }),
      }
    );
  }

  // Internal/Admin burst-collapse creator publisher endpoint
  if (pathname === '/api/notifications/internal/publish') {
    if (request.method !== 'POST') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    const adminToken = String(env?.TADABBUR_ADMIN_TOKEN || env?.ADMIN_API_KEY || '').trim();
    const provided = String(request.headers.get('X-Admin-Token') || '').trim();
    if (!adminToken || provided !== adminToken) {
      return v1Json(request, { ok: false, error: 'Unauthorized' }, 401);
    }
    if (!hasAeonBinding(env)) {
      return v1Json(request, { ok: false, error: 'YugabyteDB binding unavailable' }, 503);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }
    if (!UUID_RE.test(String(body?.creator_id || '')) || !UUID_RE.test(String(body?.user_id || ''))) {
      return v1Json(request, { ok: false, error: 'Valid user_id and creator_id UUIDs required' }, 400);
    }
    try {
      const result = await withAeonClient(env, (client) =>
        publishCreatorUploadNotificationYsql(client, {
          userId: body.user_id,
          creatorId: body.creator_id,
          creatorName: String(body.creator_name || 'Creator').slice(0, 80),
          itemType: String(body.item_type || 'recitation').slice(0, 24),
          itemTitle: String(body.item_title || 'New upload').slice(0, 120),
          thumbnailUrl: typeof body.thumbnail_url === 'string' ? body.thumbnail_url : null,
          deepLink: typeof body.deep_link === 'string' ? body.deep_link : '/',
        })
      );
      return v1Json(request, { ok: true, data: result, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Notification publish failed' }, 502);
    }
  }

  // All remaining routes require authenticated user
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;

  if (!hasAeonBinding(env)) {
    return v1Json(request, { ok: false, error: 'YugabyteDB binding unavailable' }, 503);
  }

  // 2. GET /api/notifications?world=all|creators|community&cursor=...&limit=30
  if (pathname === '/api/notifications') {
    if (request.method !== 'GET') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    const worldParam = String(url.searchParams.get('world') || 'all').toLowerCase();
    const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit')) || 30));
    const cursorRaw = String(url.searchParams.get('cursor') || '').trim();
    const cursorTs = cursorRaw && Number.isFinite(Date.parse(cursorRaw)) ? new Date(Date.parse(cursorRaw)).toISOString() : null;

    try {
      const data = await withAeonClient(env, async (client) => {
        const params = [userId];
        const clauses = ['user_id = $1::uuid'];
        if (worldParam === 'creators' || worldParam === 'community' || worldParam === 'system') {
          params.push(worldParam);
          clauses.push(`world = $${params.length}`);
        }
        if (cursorTs) {
          params.push(cursorTs);
          clauses.push(`created_at < $${params.length}::timestamptz`);
        }
        params.push(limit + 1);
        const rowsRes = await client.query(
          `SELECT id, user_id, world, event_type, group_key, grouped_count,
                  actor_id, title, COALESCE(NULLIF(body, ''), message, '') AS body,
                  thumbnail_url, deep_link, is_read, read_at, pushed_at, created_at, updated_at
           FROM public.user_notifications
           WHERE ${clauses.join(' AND ')}
           ORDER BY created_at DESC, id DESC
           LIMIT $${params.length}`,
          params
        );
        const unreadRes = await client.query(
          `SELECT count(*)::int AS unread_count
           FROM public.user_notifications
           WHERE user_id = $1::uuid AND is_read = false`,
          [userId]
        );
        const hasMore = rowsRes.rows.length > limit;
        const items = hasMore ? rowsRes.rows.slice(0, limit) : rowsRes.rows;
        return {
          items,
          unread_count: unreadRes.rows[0]?.unread_count || 0,
          next_cursor: hasMore ? items[items.length - 1]?.created_at || null : null,
        };
      });
      return v1Json(request, { ok: true, data, next_cursor: data.next_cursor, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to load notifications' }, 502);
    }
  }

  // 3. POST /api/notifications/read
  if (pathname === '/api/notifications/read') {
    if (request.method !== 'POST') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    try {
      const updatedCount = await withAeonClient(env, async (client) => {
        if (body?.all === true) {
          const r = await client.query(
            `UPDATE public.user_notifications
             SET is_read = true, read_at = now(), updated_at = now()
             WHERE user_id = $1::uuid AND is_read = false`,
            [userId]
          );
          return r.rowCount || 0;
        }
        const ids = Array.isArray(body?.ids)
          ? body.ids.filter((id) => UUID_RE.test(String(id))).slice(0, 100)
          : [];
        if (ids.length === 0) return 0;
        const r = await client.query(
          `UPDATE public.user_notifications
           SET is_read = true, read_at = now(), updated_at = now()
           WHERE user_id = $1::uuid AND id = ANY($2::uuid[])`,
          [userId, ids]
        );
        return r.rowCount || 0;
      });
      return v1Json(request, { ok: true, data: { updated: updatedCount }, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to update read status' }, 502);
    }
  }

  // 4. PUT /api/notifications/prefs
  if (pathname === '/api/notifications/prefs') {
    if (request.method !== 'PUT') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }
    const calcMethod = VALID_CALC_METHODS.has(body?.calc_method) ? body.calc_method : 'Karachi';
    const madhab = body?.madhab === 'Shafi' ? 'Shafi' : 'Hanafi';
    const tone = VALID_TONES.has(body?.tadabbur_tone) ? body.tadabbur_tone : 'warm';
    const offset = Math.max(-2, Math.min(2, Math.round(Number(body?.hijri_manual_offset) || 0)));
    const delay = Math.max(0, Math.min(45, Math.round(Number(body?.post_jamaat_delay_min) ?? 5)));
    const cap = Math.max(1, Math.min(10, Math.round(Number(body?.daily_push_cap) || 3)));
    const bedtime = HHMM_RE.test(String(body?.bedtime_local || '')) ? body.bedtime_local : '22:30';
    const qStart = HHMM_RE.test(String(body?.quiet_hours_start || '')) ? body.quiet_hours_start : '23:00';
    const qEnd = HHMM_RE.test(String(body?.quiet_hours_end || '')) ? body.quiet_hours_end : '05:00';
    const comfortView = body?.comfort_view === true;
    const autoPauseOnAdhan = body?.auto_pause_on_adhan !== false;
    const rawSpeeds = body?.playback_speed_by_category;
    const clampSpd = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0.5, Math.min(2.0, Math.round(n * 100) / 100)) : 1.0;
    };
    const speedMap = {
      sacred_recitation: clampSpd(rawSpeeds?.sacred_recitation ?? 1.0),
      spoken_lecture: clampSpd(rawSpeeds?.spoken_lecture ?? 1.0),
    };

    try {
      const saved = await withAeonClient(env, async (client) => {
        const res = await client.query(
          `INSERT INTO public.user_notification_prefs (
             user_id, country_code, city, latitude, longitude, timezone,
             calc_method, madhab, hijri_manual_offset, jamaat_offsets_json, post_jamaat_delay_min,
             tadabbur_enabled, tadabbur_tone, tadabbur_prayers_enabled,
             jummah_kahf_enabled, nightly_mulk_enabled, bedtime_local,
             drift_nudge_enabled, sacred_nights_enabled,
             creators_enabled, community_enabled, quiet_hours_start, quiet_hours_end, daily_push_cap,
             comfort_view, auto_pause_on_adhan, playback_speed_by_category, updated_at
           ) VALUES (
             $1::uuid, $2, $3, $4, $5, $6,
             $7, $8, $9, $10::jsonb, $11,
             $12, $13, $14::jsonb,
             $15, $16, $17,
             $18, $19,
             $20, $21, $22, $23, $24,
             $25, $26, $27::jsonb, now()
           )
           ON CONFLICT (user_id) DO UPDATE SET
             country_code = EXCLUDED.country_code,
             city = EXCLUDED.city,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             timezone = EXCLUDED.timezone,
             calc_method = EXCLUDED.calc_method,
             madhab = EXCLUDED.madhab,
             hijri_manual_offset = EXCLUDED.hijri_manual_offset,
             jamaat_offsets_json = EXCLUDED.jamaat_offsets_json,
             post_jamaat_delay_min = EXCLUDED.post_jamaat_delay_min,
             tadabbur_enabled = EXCLUDED.tadabbur_enabled,
             tadabbur_tone = EXCLUDED.tadabbur_tone,
             tadabbur_prayers_enabled = EXCLUDED.tadabbur_prayers_enabled,
             jummah_kahf_enabled = EXCLUDED.jummah_kahf_enabled,
             nightly_mulk_enabled = EXCLUDED.nightly_mulk_enabled,
             bedtime_local = EXCLUDED.bedtime_local,
             drift_nudge_enabled = EXCLUDED.drift_nudge_enabled,
             sacred_nights_enabled = EXCLUDED.sacred_nights_enabled,
             creators_enabled = EXCLUDED.creators_enabled,
             community_enabled = EXCLUDED.community_enabled,
             quiet_hours_start = EXCLUDED.quiet_hours_start,
             quiet_hours_end = EXCLUDED.quiet_hours_end,
             daily_push_cap = EXCLUDED.daily_push_cap,
             comfort_view = EXCLUDED.comfort_view,
             auto_pause_on_adhan = EXCLUDED.auto_pause_on_adhan,
             playback_speed_by_category = EXCLUDED.playback_speed_by_category,
             updated_at = now()
           RETURNING *`,
          [
            userId,
            String(body?.country_code || 'PK').slice(0, 4).toUpperCase(),
            body?.city ? String(body.city).slice(0, 80) : null,
            Number.isFinite(Number(body?.latitude)) ? Number(body.latitude) : null,
            Number.isFinite(Number(body?.longitude)) ? Number(body.longitude) : null,
            String(body?.timezone || 'Asia/Karachi').slice(0, 64),
            calcMethod,
            madhab,
            offset,
            JSON.stringify(body?.jamaat_offsets_json || { fajr: 25, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 }),
            delay,
            body?.tadabbur_enabled !== false,
            tone,
            JSON.stringify(body?.tadabbur_prayers_enabled || { fajr: true, dhuhr: false, asr: false, maghrib: true, isha: false }),
            body?.jummah_kahf_enabled !== false,
            body?.nightly_mulk_enabled !== false,
            bedtime,
            body?.drift_nudge_enabled !== false,
            body?.sacred_nights_enabled !== false,
            body?.creators_enabled !== false,
            body?.community_enabled !== false,
            qStart,
            qEnd,
            cap,
            comfortView,
            autoPauseOnAdhan,
            JSON.stringify(speedMap),
          ]
        );
        return res.rows[0];
      });
      return v1Json(request, { ok: true, data: saved, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to save preferences' }, 502);
    }
  }

  // 5. PUT /api/notifications/creator-bell
  if (pathname === '/api/notifications/creator-bell') {
    if (request.method !== 'PUT') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }
    const creatorId = String(body?.creator_id || '').trim();
    const bellMode = String(body?.bell_mode || 'important').trim();
    if (!UUID_RE.test(creatorId) || !VALID_BELL_MODES.has(bellMode)) {
      return v1Json(request, { ok: false, error: 'Valid creator_id and bell_mode required' }, 400);
    }
    try {
      await withAeonClient(env, (client) =>
        client.query(
          `INSERT INTO public.user_creator_bells (user_id, creator_id, bell_mode, updated_at)
           VALUES ($1::uuid, $2::uuid, $3, now())
           ON CONFLICT (user_id, creator_id) DO UPDATE SET bell_mode = EXCLUDED.bell_mode, updated_at = now()`,
          [userId, creatorId, bellMode]
        )
      );
      return v1Json(request, { ok: true, data: { creator_id: creatorId, bell_mode: bellMode }, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to update creator bell' }, 502);
    }
  }

  // 6. POST /api/notifications/devices
  if (pathname === '/api/notifications/devices') {
    if (request.method !== 'POST') {
      return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }
    const deviceId = String(body?.device_id || '').trim().slice(0, 128);
    const platform = String(body?.platform || 'web').trim();
    if (!deviceId || !VALID_PLATFORMS.has(platform)) {
      return v1Json(request, { ok: false, error: 'Valid device_id and platform required' }, 400);
    }
    try {
      await withAeonClient(env, (client) =>
        client.query(
          `INSERT INTO public.user_push_devices (user_id, device_id, platform, push_token, app_language, timezone, last_active_at)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, now())
           ON CONFLICT (user_id, device_id) DO UPDATE SET
             platform = EXCLUDED.platform,
             push_token = EXCLUDED.push_token,
             app_language = EXCLUDED.app_language,
             timezone = EXCLUDED.timezone,
             last_active_at = now()`,
          [
            userId,
            deviceId,
            platform,
            body?.push_token ? String(body.push_token).slice(0, 2000) : null,
            String(body?.app_language || 'ur').slice(0, 8),
            String(body?.timezone || 'Asia/Karachi').slice(0, 64),
          ]
        )
      );
      return v1Json(request, { ok: true, data: { device_id: deviceId, registered: true }, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to register device' }, 502);
    }
  }

  // 7. GET /api/notifications/stream (lightweight visibility-delta JSON snapshot)
  if (pathname === '/api/notifications/stream') {
    const sinceRaw = String(url.searchParams.get('since') || '').trim();
    const sinceTs = sinceRaw && Number.isFinite(Date.parse(sinceRaw)) ? new Date(Date.parse(sinceRaw)).toISOString() : null;
    try {
      const delta = await withAeonClient(env, async (client) => {
        const res = sinceTs
          ? await client.query(
              `SELECT id, world, event_type, group_key, grouped_count, title,
                      COALESCE(NULLIF(body, ''), message, '') AS body,
                      thumbnail_url, deep_link, is_read, read_at, created_at, updated_at
               FROM public.user_notifications
               WHERE user_id = $1::uuid AND updated_at > $2::timestamptz
               ORDER BY updated_at DESC
               LIMIT 50`,
              [userId, sinceTs]
            )
          : { rows: [] };
        const unread = await client.query(
          `SELECT count(*)::int AS unread_count FROM public.user_notifications WHERE user_id = $1::uuid AND is_read = false`,
          [userId]
        );
        return {
          items: res.rows,
          unread_count: unread.rows[0]?.unread_count || 0,
          server_time: new Date().toISOString(),
        };
      });
      return v1Json(request, { ok: true, data: delta, error: null });
    } catch {
      return v1Json(request, { ok: false, error: 'Delta sync failed' }, 502);
    }
  }

  return v1Json(request, { ok: false, error: 'Unknown notification endpoint' }, 404);
}
