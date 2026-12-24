/**
 * AUD-SEC-007 & AUD-SEC-008 — Shared Strict CORS, Edge Vary & Security Headers Helper
 *
 * Single source of truth imported by:
 *  - `functions/api/admin/[[path]].js`
 *  - `functions/api/sb/[[path]].js`
 *  - `functions/_cors.js` & `functions/_middleware.js`
 *  - `worker/cors.js`, `worker/authMiddleware.js`, & `worker/index.js`
 */

export const STRICT_ALLOWED_ORIGINS = Object.freeze([
  'https://tafarrus.com',
  'https://www.tafarrus.com',
  'https://creator.tafarrus.com',
  'https://taffarus.com',
  'https://www.taffarus.com',
  'https://creator.taffarus.com',
  'https://lawaih.zainaxes.com',
  'https://creator.lawaih.zainaxes.com',
  'tauri://localhost',
  'http://tauri.localhost',
  'capacitor://localhost',
]);

const STRICT_ORIGIN_SET = new Set(STRICT_ALLOWED_ORIGINS);
const DEV_LOCALHOST_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const DYNAMIC_VARY_TOKENS = Object.freeze([
  'Origin',
  'Authorization',
  'Accept-Language',
]);

export const DYNAMIC_VARY_VALUE = DYNAMIC_VARY_TOKENS.join(', ');

export const DEFAULT_CORS_ALLOW_METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS';
export const DEFAULT_CORS_ALLOW_HEADERS =
  'Authorization, Content-Type, Accept, apikey, x-client-info, accept-profile, content-profile, prefer, x-upsert, X-Client-Platform, X-App-Version, X-Lawaih-User, X-Lawaih-Actor, X-Requested-With, Range, If-Range';
export const DEFAULT_CORS_EXPOSE_HEADERS =
  'Content-Length, Content-Range, Accept-Ranges, Content-Type, ETag';

export const BASE_PERMISSIONS_POLICY =
  'camera=(self), microphone=(self), geolocation=(self), payment=()';

export const BASE_SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': BASE_PERMISSIONS_POLICY,
});

function parseExtraOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Checks whether an HTTP `Origin` header is strictly allowlisted.
 * Localhost origins are permitted ONLY when `env.ENVIRONMENT === 'development'`.
 */
export function isStrictAllowedOrigin(origin, env = {}) {
  const normalized = String(origin || '').trim().replace(/\/+$/, '');
  if (!normalized) return false;
  if (STRICT_ORIGIN_SET.has(normalized)) return true;

  const isDev = String(env?.ENVIRONMENT || '').trim().toLowerCase() === 'development';
  if (isDev && DEV_LOCALHOST_RE.test(normalized)) {
    return true;
  }

  const extras = parseExtraOrigins(env?.EXTRA_ALLOWED_ORIGINS);
  if (extras.includes(normalized)) {
    return true;
  }

  return false;
}

/**
 * Resolves the echoed `Access-Control-Allow-Origin` value for a request.
 * Returns `null` if the request includes a disallowed `Origin` header,
 * or `''` when no `Origin` header was sent.
 */
export function resolveStrictCorsOrigin(request, env = {}) {
  const rawOrigin = request?.headers?.get?.('Origin') || '';
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return isStrictAllowedOrigin(trimmed, env) ? trimmed : null;
}

/**
 * Ensures `Vary` contains `Origin, Authorization, Accept-Language` without duplicating tokens.
 */
export function ensureDynamicVaryHeader(headers, extraTokens = []) {
  const existing = headers.get('Vary') || '';
  const parts = existing
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const token of [...DYNAMIC_VARY_TOKENS, ...extraTokens]) {
    if (!parts.some((p) => p.toLowerCase() === token.toLowerCase())) {
      parts.push(token);
    }
  }
  headers.set('Vary', parts.join(', '));
  return headers;
}

/**
 * Builds strict CORS + Vary + security headers for admin, proxy, and authenticated endpoints.
 * NEVER emits `Access-Control-Allow-Origin: *`.
 */
export function buildStrictCorsHeaders(request, env = {}, options = {}) {
  const {
    allowMethods = DEFAULT_CORS_ALLOW_METHODS,
    allowHeaders = DEFAULT_CORS_ALLOW_HEADERS,
    exposeHeaders = DEFAULT_CORS_EXPOSE_HEADERS,
    isAuthenticated = true,
    extraHeaders = {},
  } = options;

  const headers = new Headers(extraHeaders);
  const resolvedOrigin = resolveStrictCorsOrigin(request, env);

  if (resolvedOrigin) {
    headers.set('Access-Control-Allow-Origin', resolvedOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
  } else {
    headers.delete('Access-Control-Allow-Origin');
    headers.delete('Access-Control-Allow-Credentials');
  }

  headers.set('Access-Control-Allow-Methods', allowMethods);
  headers.set('Access-Control-Allow-Headers', allowHeaders);
  headers.set('Access-Control-Expose-Headers', exposeHeaders);
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  ensureDynamicVaryHeader(headers);

  if (isAuthenticated) {
    headers.set('Cache-Control', 'private, no-store');
  }

  return headers;
}

/**
 * Enforces strict origin validation for preflight (`OPTIONS`) and state-changing
 * (or all, when `rejectDisallowedOnAllMethods: true`) requests.
 *
 * Returns a `Response` (204 on allowed preflight, 403 on disallowed origin)
 * or `null` when the request is permitted to proceed to its route handler.
 */
export function enforceStrictCors(request, env = {}, options = {}) {
  const {
    rejectDisallowedOnAllMethods = false,
    allowMethods = DEFAULT_CORS_ALLOW_METHODS,
    allowHeaders,
    exposeHeaders = DEFAULT_CORS_EXPOSE_HEADERS,
    isAuthenticated = true,
  } = options;

  const rawOrigin = (request?.headers?.get?.('Origin') || '').trim();
  const allowedOrigin = rawOrigin ? isStrictAllowedOrigin(rawOrigin, env) : true;
  const method = String(request?.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    if (!allowedOrigin) {
      return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
        status: 403,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'private, no-store',
          Vary: DYNAMIC_VARY_VALUE,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      });
    }
    const requestedHeaders =
      allowHeaders ||
      request?.headers?.get?.('Access-Control-Request-Headers') ||
      DEFAULT_CORS_ALLOW_HEADERS;
    return new Response(null, {
      status: 204,
      headers: buildStrictCorsHeaders(request, env, {
        allowMethods,
        allowHeaders: requestedHeaders,
        exposeHeaders,
        isAuthenticated,
      }),
    });
  }

  if (!allowedOrigin && (rejectDisallowedOnAllMethods || STATE_CHANGING_METHODS.has(method))) {
    return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
        Vary: DYNAMIC_VARY_VALUE,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  }

  return null;
}

/**
 * Applies strict CORS, edge `Vary`, and private cache isolation to an existing `Response`.
 */
export function applyStrictCorsToResponse(request, response, env = {}, options = {}) {
  if (!response || response.status === 101 || response.webSocket) {
    return response;
  }
  const headers = buildStrictCorsHeaders(request, env, {
    ...options,
    extraHeaders: response.headers,
  });
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Production security headers (including CSP and `camera=(self)` Permissions-Policy)
 * for Worker-rendered and Pages-rendered HTML responses.
 */
export function buildHtmlSecurityHeaders({ allowFrameEmbed = false } = {}) {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://googletagmanager.com https://static.cloudflareinsights.com https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com https://tafarrus.com https://media.tafarrus.com https://lawaih.zainaxes.com https://lawaihmedia.zainaxes.com",
    "img-src 'self' data: blob: https: https://www.googletagmanager.com https://googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://stats.g.doubleclick.net",
    "media-src 'self' blob: https://media.tafarrus.com https://media.taffarus.com https://lawaihmedia.zainaxes.com https:",
    "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://*.supabase.co wss://*.supabase.co https://api.quran.com https://api.alquran.cloud https://cdn.jsdelivr.net https://everyayah.com https://verses.quran.com https://media.tafarrus.com https://media.taffarus.com https://lawaihmedia.zainaxes.com https://challenges.cloudflare.com https://archive.org https://*.archive.org https://tafarrus.com https://creator.tafarrus.com https://taffarus.com https://creator.taffarus.com https://geocoding-api.open-meteo.com https://nominatim.openstreetmap.org",
    "worker-src 'self' blob:",
    "frame-src 'self' https://challenges.cloudflare.com",
    allowFrameEmbed ? 'frame-ancestors *' : "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');

  const headers = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': BASE_PERMISSIONS_POLICY,
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  };
  if (!allowFrameEmbed) {
    headers['X-Frame-Options'] = 'SAMEORIGIN';
  }
  return headers;
}
