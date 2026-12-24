/**
 * Taffarus Edge Rate Limiter (Restored & Hardened — Audit Remediation)
 *
 * Used by:
 *  - worker/index.js
 *  - worker/routes/socialCorner.js
 *  - worker/daroodRoutes.js
 *  - worker/routes/voiceSearch.js
 *  - worker/src/identify/route.ts
 *  - functions/_rateLimit.js
 *
 * Provides deterministic synchronous fixed/sliding-window limiting with automatic
 * memory bounding so isolates cannot OOM under 1M+ user traffic, plus an optional
 * async KV-backed distributed check (`checkDistributedRateLimit`).
 */

const MAX_BUCKETS = 25_000;
const memoryStore = new Map();

/**
 * Extracts client IP safely from Cloudflare / reverse-proxy headers.
 */
export function getClientIp(request) {
  if (!request?.headers?.get) return 'unknown';
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = request.headers.get('X-Real-IP');
  if (realIp && realIp.trim()) return realIp.trim();
  return 'unknown';
}

function pruneExpired(now) {
  if (memoryStore.size < MAX_BUCKETS) return;
  for (const [key, entry] of memoryStore.entries()) {
    if (entry.resetAt <= now) {
      memoryStore.delete(key);
    }
    if (memoryStore.size < MAX_BUCKETS * 0.8) break;
  }
  if (memoryStore.size >= MAX_BUCKETS) {
    // Evict oldest keys deterministically
    let evicted = 0;
    for (const key of memoryStore.keys()) {
      memoryStore.delete(key);
      evicted += 1;
      if (evicted >= 2000) break;
    }
  }
}

/**
 * Pure synchronous sliding-bucket check for Workers/Edge handlers.
 *
 * @param {Request|string} requestOrKey
 * @param {{ bucket?: string, maxRequests?: number, windowMs?: number, now?: number, keySuffix?: string }} opts
 */
export function checkRateLimit(requestOrKey, opts = {}) {
  const bucket = String(opts.bucket || 'default');
  const maxRequests = Math.max(1, Math.floor(Number(opts.maxRequests ?? 60)));
  const windowMs = Math.max(1000, Math.floor(Number(opts.windowMs ?? 60_000)));
  const now = Number.isFinite(opts.now) ? Number(opts.now) : Date.now();

  const identity =
    typeof requestOrKey === 'string'
      ? requestOrKey
      : `${getClientIp(requestOrKey)}${opts.keySuffix ? `:${opts.keySuffix}` : ''}`;
  const compositeKey = `${bucket}:${identity}`;

  pruneExpired(now);

  let entry = memoryStore.get(compositeKey);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
  }

  entry.count += 1;
  memoryStore.set(compositeKey, entry);

  const allowed = entry.count <= maxRequests;
  const remaining = Math.max(0, maxRequests - entry.count);
  const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  const resetEpochSec = Math.ceil(entry.resetAt / 1000);

  const headers = {
    'X-RateLimit-Limit': String(maxRequests),
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Reset': String(resetEpochSec),
    ...(allowed ? {} : { 'Retry-After': String(retryAfterSec) }),
  };

  const response = allowed
    ? null
    : new Response(
        JSON.stringify({
          ok: false,
          code: 'RATE_LIMITED',
          error: 'Too many requests. Please slow down and try again shortly.',
          retryAfterSec,
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...headers,
          },
        }
      );

  return {
    allowed,
    ok: allowed,
    count: entry.count,
    limit: maxRequests,
    remaining,
    retryAfterSec,
    resetAt: entry.resetAt,
    headers,
    response,
  };
}

/**
 * Async distributed KV-backed rate limit for high-risk control-plane & auth endpoints.
 * Falls back cleanly to in-memory limiting when KV is unavailable.
 */
export async function checkDistributedRateLimit(env, requestOrKey, opts = {}) {
  const local = checkRateLimit(requestOrKey, opts);
  const kv = env?.SEARCH_KV;
  if (!kv || typeof kv.get !== 'function' || typeof kv.put !== 'function') {
    return local;
  }
  const bucket = String(opts.bucket || 'default');
  const maxRequests = Math.max(1, Math.floor(Number(opts.maxRequests ?? 60)));
  const windowSec = Math.max(60, Math.ceil(Number(opts.windowMs ?? 60_000) / 1000));
  const identity =
    typeof requestOrKey === 'string' ? requestOrKey : getClientIp(requestOrKey);
  const windowSlot = Math.floor(Date.now() / (windowSec * 1000));
  const kvKey = `rl:${bucket}:${identity}:${windowSlot}`;

  try {
    const raw = await kv.get(kvKey);
    const current = Math.max(local.count, (Number(raw) || 0) + 1);
    await kv.put(kvKey, String(current), { expirationTtl: windowSec + 10 });
    const allowed = current <= maxRequests;
    const remaining = Math.max(0, maxRequests - current);
    const headers = {
      ...local.headers,
      'X-RateLimit-Remaining': String(remaining),
      ...(allowed ? {} : { 'Retry-After': String(windowSec) }),
    };
    const response = allowed
      ? null
      : new Response(
          JSON.stringify({
            ok: false,
            code: 'RATE_LIMITED',
            error: 'Too many requests. Please slow down and try again shortly.',
            retryAfterSec: windowSec,
          }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              ...headers,
            },
          }
        );
    return {
      ...local,
      allowed,
      ok: allowed,
      count: current,
      remaining,
      headers,
      response,
    };
  } catch {
    return local;
  }
}

/**
 * Test helper to clear in-memory buckets deterministically.
 */
export function resetRateLimitStore() {
  memoryStore.clear();
}
