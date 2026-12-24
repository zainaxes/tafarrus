/**
 * Taffarus Phase 6 — Module 3b: HMAC-SHA256 Stream Token Guard & Token-Bucket Rate Limiter
 *
 * Protects `/api/v1/stream/:trackId` against scraping & bandwidth abuse:
 *  - Short-lived HMAC-SHA256 signed stream tokens bound to `(trackId, exp)`
 *  - Constant-time signature verification
 *  - Per-IP/user token-bucket rate limiter with bounded memory map
 */

import { UUID_RE, v1Json } from './authMiddleware.js';
import { isAllowedOrigin, isDevOrStagingEnv } from './cors.js';

const RATE_BUCKETS = new Map();
const MAX_TRACKED_BUCKETS = 5000;

const NATIVE_SCHEMES = new Set(['capacitor:', 'ionic:', 'tauri:']);
const ALLOWED_NATIVE_REFERER_HOSTS = new Set(['tauri.localhost']);

export function isUnsignedStreamAllowed(env) {
  const envName = String(env?.ENVIRONMENT || 'production').trim().toLowerCase();
  if (envName === 'development') return true;
  return String(env?.ALLOW_UNSIGNED_STREAMS || '').trim().toLowerCase() === 'true';
}

function isAllowedRefererUrl(rawReferer, env) {
  let parsed;
  try {
    parsed = new URL(rawReferer);
  } catch {
    return false;
  }
  if (NATIVE_SCHEMES.has(parsed.protocol)) return true;
  const host = parsed.hostname.toLowerCase();
  if (!host) return false;
  if (host === 'taffarus.com' || host.endsWith('.taffarus.com')) return true;
  if (host === 'tafarrus.com' || host.endsWith('.tafarrus.com')) return true;
  if (host === 'taffarus.info-zainaxes.workers.dev') return true;
  if (host.endsWith('.taffarus.pages.dev') || host.endsWith('.taffarus-creators.pages.dev')) return true;
  if (ALLOWED_NATIVE_REFERER_HOSTS.has(host)) return true;
  // Capacitor Android default WebView origin uses https://localhost with no port
  if (parsed.protocol === 'https:' && host === 'localhost' && !parsed.port) return true;
  if (isDevOrStagingEnv(env)) {
    if (host === 'taffarus-worker-staging.workers.dev') return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (/^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i.test(host)) return true;
  }
  return false;
}

/**
 * Shared anti-hotlink + fail-closed signed stream token guard for `/api/v1/stream/*` and `/r2/*`.
 */
export async function verifyHotlinkAndStreamAccess(
  request,
  env,
  { trackId = null, requireToken = false, allowPublicAsset = false } = {}
) {
  const origin = String(request?.headers?.get?.('Origin') || '').trim();
  const referer = String(request?.headers?.get?.('Referer') || '').trim();

  if (origin && !isAllowedOrigin(origin, env)) {
    return { ok: false, status: 403, error: 'Origin not permitted' };
  }

  const refererAllowed = referer ? isAllowedRefererUrl(referer, env) : false;
  if (referer && !refererAllowed) {
    return { ok: false, status: 403, error: 'Hotlinking not permitted' };
  }

  const url = new URL(request.url);
  const token =
    url.searchParams.get('st') ||
    request?.headers?.get?.('X-Lawaih-Stream-Token') ||
    '';
  const signingSecret = String(env?.STREAM_SIGNING_SECRET || '').trim();

  if (requireToken) {
    if (!signingSecret) {
      if (!isUnsignedStreamAllowed(env)) {
        console.error('[SECURITY] STREAM_SIGNING_SECRET is missing; denying unverified stream request');
        return { ok: false, status: 503, error: 'Stream access temporarily unavailable' };
      }
      return { ok: true, signed: false };
    }
    const check = await verifySignedStreamToken(token, trackId, signingSecret);
    if (!check.valid) {
      return { ok: false, status: 403, error: `Stream token ${check.reason || 'invalid'}` };
    }
    return { ok: true, signed: true, expires_at: check.expires_at };
  }

  if (allowPublicAsset) {
    return { ok: true, signed: false };
  }

  // Protected non-public `/r2/*` assets (e.g., audio/video streams):
  // Require allowed Origin/Referer OR a valid signed stream token.
  const hasAllowedCallerOrigin = Boolean((origin && isAllowedOrigin(origin, env)) || refererAllowed);
  if (token) {
    if (!signingSecret) {
      if (!isUnsignedStreamAllowed(env)) {
        console.error('[SECURITY] STREAM_SIGNING_SECRET is missing; denying unverified stream request');
        return { ok: false, status: 503, error: 'Stream access temporarily unavailable' };
      }
      return { ok: true, signed: false };
    }
    const targetId = trackId || url.pathname;
    const check = await verifySignedStreamToken(token, targetId, signingSecret);
    if (check.valid) {
      return { ok: true, signed: true, expires_at: check.expires_at };
    }
    return { ok: false, status: 403, error: `Stream token ${check.reason || 'invalid'}` };
  }

  if (!hasAllowedCallerOrigin) {
    return { ok: false, status: 403, error: 'Hotlinking not permitted' };
  }

  return { ok: true, signed: false };
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Constant-time string comparison to prevent HMAC timing attacks.
 */
export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacBase64Url(payload, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(payload)));
  return toBase64Url(new Uint8Array(sig));
}

/**
 * Mints a short-lived HMAC-SHA256 signed token bound strictly to `trackId` + expiry.
 * Format: `<expUnixSec>.<base64url(hmac(trackId:expUnixSec))>`
 */
export async function issueSignedStreamToken(trackId, secret, ttlSec = 900, nowSec = Math.floor(Date.now() / 1000)) {
  if (!trackId || !secret) return null;
  const exp = nowSec + Math.max(30, Math.min(3600, Math.floor(ttlSec)));
  const sig = await computeHmacBase64Url(`${trackId}:${exp}`, secret);
  return { token: `${exp}.${sig}`, expires_at: exp };
}

/**
 * Verifies a signed stream token against `(trackId, secret, nowSec)`.
 */
export async function verifySignedStreamToken(token, trackId, secret, nowSec = Math.floor(Date.now() / 1000)) {
  if (!token || !trackId || !secret || typeof token !== 'string') {
    return { valid: false, reason: 'missing_token' };
  }
  const dot = token.indexOf('.');
  if (dot <= 0) return { valid: false, reason: 'malformed_token' };

  const expStr = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp < nowSec) {
    return { valid: false, reason: 'expired_token' };
  }

  const expectedSig = await computeHmacBase64Url(`${trackId}:${exp}`, secret);
  if (!timingSafeEqualStr(providedSig, expectedSig)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  return { valid: true, expires_at: exp };
}

/**
 * Per-IP/user token-bucket rate limiter.
 * Default: burst capacity 90 requests, refills 3 tokens/sec (accommodates smooth HTTP 206 scrubbing).
 */
export function checkStreamRateLimit(
  clientKey,
  { capacity = 90, refillPerSec = 3, cost = 1, nowMs = Date.now() } = {}
) {
  const key = String(clientKey || 'unknown').slice(0, 128);
  let bucket = RATE_BUCKETS.get(key);

  if (!bucket) {
    if (RATE_BUCKETS.size >= MAX_TRACKED_BUCKETS) {
      const oldestKey = RATE_BUCKETS.keys().next().value;
      if (oldestKey) RATE_BUCKETS.delete(oldestKey);
    }
    bucket = { tokens: capacity, lastRefillMs: nowMs };
  } else {
    const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
    bucket.tokens = Math.min(capacity, bucket.tokens + elapsedSec * refillPerSec);
    bucket.lastRefillMs = nowMs;
  }

  if (bucket.tokens < cost) {
    RATE_BUCKETS.set(key, bucket);
    const retryAfterSec = Math.max(1, Math.ceil((cost - bucket.tokens) / Math.max(0.1, refillPerSec)));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  bucket.tokens -= cost;
  RATE_BUCKETS.set(key, bucket);
  return { allowed: true, remaining: Math.floor(bucket.tokens), retryAfterSec: 0 };
}

export function resetStreamRateLimits() {
  RATE_BUCKETS.clear();
}

/**
 * GET /api/v1/stream/token/:trackId
 * Mints a short-lived signed stream URL & token for Web/Android/iOS players.
 */
export async function handleMintStreamToken(request, env, trackId) {
  if (request.method !== 'GET') {
    return v1Json(request, { ok: false, error: 'Method not allowed' }, 405);
  }
  if (!UUID_RE.test(trackId)) {
    return v1Json(request, { ok: false, error: 'Valid UUID trackId is required' }, 400);
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'edge-client';
  const rl = checkStreamRateLimit(`mint:${clientIp}`, { capacity: 120, refillPerSec: 4 });
  if (!rl.allowed) {
    return v1Json(request, { ok: false, error: 'Rate limit exceeded' }, 429);
  }

  const secret = String(env?.STREAM_SIGNING_SECRET || '').trim();
  if (!secret) {
    if (!isUnsignedStreamAllowed(env)) {
      console.error('[SECURITY] STREAM_SIGNING_SECRET is missing; refusing to mint unsigned stream URL');
      return v1Json(
        request,
        { ok: false, error: 'Stream signing secret is not configured' },
        503
      );
    }
    return v1Json(request, {
      ok: true,
      data: {
        track_id: trackId,
        signed: false,
        stream_path: `/api/v1/stream/${trackId}`,
      },
      next_cursor: null,
      error: null,
    });
  }

  const issued = await issueSignedStreamToken(trackId, secret, 900);
  return v1Json(request, {
    ok: true,
    data: {
      track_id: trackId,
      signed: true,
      token: issued.token,
      expires_at: issued.expires_at,
      stream_path: `/api/v1/stream/${trackId}?st=${encodeURIComponent(issued.token)}`,
    },
    next_cursor: null,
    error: null,
  });
}
