/**
 * Taffarus — 1 Billion Darood Shareef Global Counter & Top 11 Countries Tracker
 *
 * Pure YugabyteDB Aeon (YSQL) via Hyperdrive (`withAeonClient`):
 *  - POST /api/darood          (zero-auth batched contribution, 1..33 integer delta, IP rate limited)
 *  - GET  /api/darood/summary  (edge-cached 10-15s global total + Top 11 PKT snapshot)
 *  - runDailyDaroodRollup(env) (Cloudflare Cron at 0 19 * * * = 00:00 PKT / UTC+5)
 */

import { hasAeonBinding, withAeonClient } from './aeonClient.js';
import { checkRateLimit, getClientIp } from './rateLimit.js';

export const DAROOD_GOAL = 1_000_000_000;
export const DAROOD_MAX_DELTA = 33;
export const DAROOD_DAILY_IP_CAP = 99; // Up to 3 full 33-Darood contributions per IP/day (shared household WiFi safe)
export const DAROOD_CRON_EXPR = '0 19 * * *';

const ISO2_RE = /^[A-Z]{2}$/;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function getPktDateString(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const pkt = new Date(date.getTime() + 5 * 3600_000);
    return pkt.toISOString().slice(0, 10);
  }
}

export function normalizeCountryCode(raw) {
  const code = String(raw || '').trim().toUpperCase();
  return ISO2_RE.test(code) ? code : 'XX';
}

export function validateDaroodDelta(raw) {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= DAROOD_MAX_DELTA;
}

/**
 * Pure leaderboard movement calculator for 00:00 PKT daily rollup.
 */
export function computeDaroodLeaderboardRows(aggregatedRows, previousRows, snapshotDatePkt) {
  const previousSnapshotExists = Array.isArray(previousRows) && previousRows.length > 0;
  const previousRankByCountry = new Map();
  for (const row of previousRows || []) {
    const cc = normalizeCountryCode(row.country_code);
    const rk = Number(row.rank);
    if (cc !== 'XX' && Number.isInteger(rk) && rk >= 1 && rk <= 11) {
      previousRankByCountry.set(cc, rk);
    }
  }

  return (aggregatedRows || [])
    .filter((r) => normalizeCountryCode(r.country_code) !== 'XX')
    .sort((a, b) => {
      const diff = Number(b.total_count || 0) - Number(a.total_count || 0);
      if (diff !== 0) return diff;
      return String(a.country_code).localeCompare(String(b.country_code));
    })
    .slice(0, 11)
    .map((row, idx) => {
      const newRank = idx + 1;
      const countryCode = normalizeCountryCode(row.country_code);
      const prevRank = previousRankByCountry.has(countryCode)
        ? previousRankByCountry.get(countryCode)
        : null;
      let movement = 'same';
      if (prevRank !== null) {
        if (newRank < prevRank) movement = 'up';
        else if (newRank > prevRank) movement = 'down';
        else movement = 'same';
      } else if (previousSnapshotExists) {
        movement = 'up';
      }
      return {
        rank: newRank,
        country_code: countryCode,
        total_count: Math.max(0, Math.floor(Number(row.total_count) || 0)),
        previous_rank: prevRank,
        movement,
        snapshot_date: snapshotDatePkt,
      };
    });
}

function jsonResponse(payload, status = 200, cacheControl = 'no-store') {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...CORS_HEADERS,
    },
  });
}

async function hashIpShort(ip) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`darood:${ip}`));
    return Array.from(new Uint8Array(buf))
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return String(ip || 'unknown').replace(/[^a-zA-Z0-9.:-]/g, '').slice(0, 24);
  }
}

async function checkAndIncrementDailyIpBucket(env, ip, delta, pktDate) {
  if (!env?.SEARCH_KV) return { allowed: true };
  try {
    const ipHash = await hashIpShort(ip);
    const kvKey = `darood:ip:${pktDate}:${ipHash}`;
    const raw = await env.SEARCH_KV.get(kvKey);
    const current = raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
    if (current + delta > DAROOD_DAILY_IP_CAP) {
      return { allowed: false, current };
    }
    await env.SEARCH_KV.put(kvKey, String(current + delta), { expirationTtl: 90_000 });
    return { allowed: true, current: current + delta };
  } catch {
    return { allowed: true };
  }
}

function isMissingTableError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  return code === '42P01' || /does not exist/i.test(msg);
}

async function readDaroodSummaryFromDb(env) {
  const pktDate = getPktDateString();
  if (!hasAeonBinding(env)) {
    return {
      globalTotal: 0,
      goal: DAROOD_GOAL,
      snapshotDatePkt: pktDate,
      topCountries: [],
    };
  }

  try {
    return await withAeonClient(env, async (client) => {
      const [totalRes, boardRes, metaRes] = await Promise.all([
        client.query('SELECT COALESCE(SUM(count), 0)::BIGINT AS total FROM darood_country_shards'),
        client.query(
          `SELECT rank, country_code, total_count, movement, snapshot_date
           FROM darood_daily_leaderboard
           ORDER BY rank ASC
           LIMIT 11`
        ),
        client.query('SELECT last_snapshot_date FROM darood_meta WHERE id = 1'),
      ]);

      const globalTotal = Math.max(0, Number(totalRes.rows?.[0]?.total || 0));
      let boardRows = boardRes.rows || [];
      let snapshotDatePkt = metaRes.rows?.[0]?.last_snapshot_date
        ? String(metaRes.rows[0].last_snapshot_date).slice(0, 10)
        : pktDate;

      // Day 1 / cold-start fallback: show live Top 11 with movement = 'same' until first 00:00 PKT rollup
      if (boardRows.length === 0) {
        const liveTop = await client.query(
          `SELECT country_code, SUM(count)::BIGINT AS total_count
           FROM darood_country_shards
           WHERE country_code <> 'XX'
           GROUP BY country_code
           ORDER BY total_count DESC, country_code ASC
           LIMIT 11`
        );
        boardRows = (liveTop.rows || []).map((r, i) => ({
          rank: i + 1,
          country_code: r.country_code,
          total_count: r.total_count,
          movement: 'same',
        }));
        snapshotDatePkt = pktDate;
      }

      return {
        globalTotal,
        goal: DAROOD_GOAL,
        snapshotDatePkt,
        topCountries: boardRows.map((r) => ({
          rank: Number(r.rank),
          countryCode: normalizeCountryCode(r.country_code),
          totalCount: Math.max(0, Number(r.total_count || 0)),
          movement: r.movement === 'up' || r.movement === 'down' ? r.movement : 'same',
        })),
      };
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      return {
        globalTotal: 0,
        goal: DAROOD_GOAL,
        snapshotDatePkt: pktDate,
        topCountries: [],
      };
    }
    throw err;
  }
}

export async function handleDaroodRoute(request, env, ctx, pathname, url) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // GET /api/community/stats — edge-cached summary for Android Community Counter widget
  if (pathname === '/api/community/stats' && request.method === 'GET') {
    const edgeCache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/api/community/stats`, { method: 'GET' });
    if (edgeCache) {
      try {
        const hit = await edgeCache.match(cacheKey);
        if (hit) return hit;
      } catch {
        // fall through
      }
    }

    try {
      const summary = await readDaroodSummaryFromDb(env);
      const count = Math.max(0, Number(summary?.globalTotal || 0));
      const res = jsonResponse(
        {
          count,
          activeCount: count,
          label: 'Darood sent',
          updatedAt: new Date().toISOString(),
        },
        200,
        'public, max-age=30, s-maxage=60'
      );
      if (edgeCache && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(edgeCache.put(cacheKey, res.clone()).catch(() => {}));
      }
      return res;
    } catch {
      return jsonResponse(
        {
          count: 0,
          activeCount: 0,
          label: 'Darood sent',
          updatedAt: new Date().toISOString(),
        },
        200,
        'no-store'
      );
    }
  }

  // GET /api/darood/summary — edge cached 10-15s
  if (pathname === '/api/darood/summary' && request.method === 'GET') {
    const edgeCache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/api/darood/summary`, { method: 'GET' });
    if (edgeCache) {
      try {
        const hit = await edgeCache.match(cacheKey);
        if (hit) return hit;
      } catch {
        // fall through
      }
    }

    try {
      const summary = await readDaroodSummaryFromDb(env);
      const res = jsonResponse(summary, 200, 'public, max-age=10, s-maxage=15');
      if (edgeCache && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(edgeCache.put(cacheKey, res.clone()).catch(() => {}));
      }
      return res;
    } catch {
      return jsonResponse(
        {
          globalTotal: 0,
          goal: DAROOD_GOAL,
          snapshotDatePkt: getPktDateString(),
          topCountries: [],
        },
        200,
        'no-store'
      );
    }
  }

  // POST /api/darood — zero-auth batched contribution (1..33 integer delta)
  if (pathname === '/api/darood' && request.method === 'POST') {
    const burst = checkRateLimit(request, {
      bucket: 'darood_post',
      maxRequests: 20,
      windowMs: 60_000,
    });
    if (!burst.allowed) return burst.response;

    let body = null;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
    }

    const delta = body?.delta;
    if (!validateDaroodDelta(delta)) {
      return jsonResponse(
        { ok: false, error: 'delta must be an integer between 1 and 33' },
        400
      );
    }

    const pktDate = getPktDateString();
    const ip = getClientIp(request);
    const dailyCap = await checkAndIncrementDailyIpBucket(env, ip, delta, pktDate);
    if (!dailyCap.allowed) {
      return jsonResponse(
        { ok: false, error: 'Daily contribution limit reached for this network' },
        429
      );
    }

    const countryCode = normalizeCountryCode(request.cf?.country);
    if (!hasAeonBinding(env)) {
      return jsonResponse({ ok: false, error: 'Database unavailable' }, 503);
    }

    try {
      const result = await withAeonClient(env, async (client) => {
        await client.query(
          `INSERT INTO darood_country_shards (country_code, shard_id, count)
           VALUES ($1, floor(random() * 10 + 1)::SMALLINT, $2)
           ON CONFLICT (country_code, shard_id)
           DO UPDATE SET count = darood_country_shards.count + EXCLUDED.count`,
          [countryCode, delta]
        );
        const sumRes = await client.query(
          'SELECT COALESCE(SUM(count), 0)::BIGINT AS total FROM darood_country_shards'
        );
        return Math.max(0, Number(sumRes.rows?.[0]?.total || 0));
      });
      return jsonResponse({ ok: true, accepted: delta, globalTotal: result }, 200, 'no-store');
    } catch (err) {
      if (isMissingTableError(err)) {
        return jsonResponse({ ok: false, error: 'Darood tables not migrated yet' }, 503);
      }
      return jsonResponse({ ok: false, error: 'Failed to record Darood contribution' }, 500);
    }
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404);
}

/**
 * Daily 00:00 PKT (19:00 UTC) atomic leaderboard snapshot rollup.
 */
export async function runDailyDaroodRollup(env, now = new Date()) {
  if (!hasAeonBinding(env)) return { ok: false, reason: 'no_aeon_binding' };
  const snapshotDatePkt = getPktDateString(now);

  try {
    return await withAeonClient(env, async (client) => {
      await client.query('BEGIN');
      try {
        const [prevRes, aggRes] = await Promise.all([
          client.query('SELECT rank, country_code FROM darood_daily_leaderboard'),
          client.query(
            `SELECT country_code, SUM(count)::BIGINT AS total_count
             FROM darood_country_shards
             WHERE country_code <> 'XX'
             GROUP BY country_code
             ORDER BY total_count DESC, country_code ASC
             LIMIT 11`
          ),
        ]);

        const nextRows = computeDaroodLeaderboardRows(
          aggRes.rows || [],
          prevRes.rows || [],
          snapshotDatePkt
        );

        await client.query('DELETE FROM darood_daily_leaderboard');
        for (const row of nextRows) {
          await client.query(
            `INSERT INTO darood_daily_leaderboard
               (rank, country_code, total_count, previous_rank, movement, snapshot_date, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
            [
              row.rank,
              row.country_code,
              row.total_count,
              row.previous_rank,
              row.movement,
              row.snapshot_date,
            ]
          );
        }

        await client.query(
          `INSERT INTO darood_meta (id, last_snapshot_date, last_snapshot_at)
           VALUES (1, $1, NOW())
           ON CONFLICT (id)
           DO UPDATE SET last_snapshot_date = EXCLUDED.last_snapshot_date,
                         last_snapshot_at = NOW()`,
          [snapshotDatePkt]
        );

        await client.query('COMMIT');
        return { ok: true, count: nextRows.length, snapshotDatePkt };
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      return { ok: false, reason: 'tables_not_migrated' };
    }
    return { ok: false, reason: String(err?.message || 'rollup_failed') };
  }
}
