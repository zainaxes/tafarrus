/**
 * Central CORS middleware for Taffarus Cloudflare Worker & Pages Functions.
 * Ensures explicit production/native allowlist + Access-Control-Allow-Credentials on auth routes,
 * scoped origin reflection (never wildcard `*`) on protected media/stream routes,
 * and localhost/run.app dev origins strictly limited to `ENVIRONMENT === 'development' | 'staging'`.
 */

const EXACT_ALLOWED_ORIGINS = new Set([
  'https://taffarus.com',
  'https://www.taffarus.com',
  'https://creator.taffarus.com',
  'https://creators.taffarus.com',
  'https://taffarusmain.taffarus.com',
  'https://tadabburstorage.taffarus.com',
  'https://cdn.taffarus.com',
  'https://taffarus.info-zainaxes.workers.dev',
  'https://tafarrus.com',
  'https://www.tafarrus.com',
  'https://creator.tafarrus.com',
  'https://creators.tafarrus.com',
  'capacitor://localhost',
  'ionic://localhost',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'https://localhost',
]);

const DEV_LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;
const PREVIEW_RUN_APP_RE = /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i;
const STAGING_WORKER_ORIGIN = 'https://taffarus-worker-staging.workers.dev';

const PUBLIC_READ_PREFIXES = [
  '/api/stream',
  '/api/health',
  '/api/search',
  '/api/lyrics',
  '/api/media',
  '/api/img',
  '/api/book-cover',
  '/api/radio-proxy',
  '/api/explore',
  '/api/categories',
  '/api/releases',
  '/api/onboarding',
  '/api/remote-config',
  '/api/check-update',
  '/api/r2-manifest',
  '/api/ota',
  '/api/feed',
  '/api/clips',
  '/api/lamhat',
  '/api/mix',
  '/api/queue',
  '/api/events/batch',
  '/api/social',
];

const STRICT_SCOPED_PREFIXES = [
  '/api/studio',
  '/api/engage',
  '/api/v1',
  '/api/darood',
  '/api/uploads',
  '/api/reports',
  '/r2',
  '/clips-bg',
  '/portraits',
];

export const CORS_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
export const CORS_ALLOW_HEADERS =
  'Authorization, Content-Type, X-Client-Platform, X-App-Version, Range, X-Lawaih-User, X-Lawaih-Actor, X-Lawaih-Stream-Token, apikey, x-client-info, Idempotency-Key, X-Ops-Step-Up';
export const CORS_EXPOSE_HEADERS =
  'Content-Length, Content-Range, Accept-Ranges, Content-Type';

export function isDevOrStagingEnv(env) {
  const envName = String(env?.ENVIRONMENT || 'production').trim().toLowerCase();
  return envName === 'development' || envName === 'staging';
}

function isLocalOrPreviewOrigin(origin) {
  return DEV_LOCAL_ORIGIN_RE.test(origin) || PREVIEW_RUN_APP_RE.test(origin);
}

function isConfiguredEnvOrigin(origin, env) {
  if (!env) return false;
  const rawList = [env.TADABBUR_ALLOWED_ORIGINS, env.ALLOWED_ORIGINS]
    .filter(Boolean)
    .join(',');
  if (!rawList) return false;
  const allowDev = isDevOrStagingEnv(env);
  for (const item of rawList.split(',')) {
    const candidate = item.trim();
    if (!candidate) continue;
    if (!allowDev && isLocalOrPreviewOrigin(candidate)) continue;
    if (candidate === origin) return true;
  }
  return false;
}

export function isAllowedOrigin(origin, env = null) {
  const s = String(origin || '').trim();
  if (!s) return false;
  if (EXACT_ALLOWED_ORIGINS.has(s)) return true;
  if (/^https:\/\/[a-z0-9-]+\.(taffarus|tafarrus)\.com$/i.test(s)) return true;
  if (/^https:\/\/[a-z0-9-]+\.taffarus(-creators)?\.pages\.dev$/i.test(s)) return true;
  if (isDevOrStagingEnv(env)) {
    if (s === STAGING_WORKER_ORIGIN) return true;
    if (isLocalOrPreviewOrigin(s)) return true;
  }
  if (isConfiguredEnvOrigin(s, env)) return true;
  return false;
}

export function isPublicReadPath(pathname) {
  const p = String(pathname || '');
  return PUBLIC_READ_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

function appendVary(headers, token) {
  const existing = headers.get('Vary') || '';
  const parts = existing
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.some((s) => s.toLowerCase() === token.toLowerCase())) {
    parts.push(token);
  }
  headers.set('Vary', parts.join(', '));
}

function isStrictScopedPath(pathname) {
  const p = String(pathname || '');
  return STRICT_SCOPED_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

/**
 * Builds scoped CORS headers for media/stream/darood/R2 endpoints.
 * NEVER emits `Access-Control-Allow-Origin: *`. Always sets `Vary: Origin`.
 */
export function buildScopedCorsHeaders(request, env = null, extra = {}) {
  const headers = new Headers({
    'Access-Control-Allow-Methods': CORS_ALLOW_METHODS,
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    'Access-Control-Expose-Headers': CORS_EXPOSE_HEADERS,
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
  });
  const origin = request?.headers?.get?.('Origin') || '';
  if (origin && isAllowedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
  } else {
    headers.delete('Access-Control-Allow-Origin');
    headers.delete('Access-Control-Allow-Credentials');
  }
  appendVary(headers, 'Origin');
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null) {
      headers.set(key, String(value));
    }
  }
  return headers;
}

export function applyCorsHeaders(request, headers, pathname = null, env = null) {
  const origin = request?.headers?.get?.('Origin') || '';
  const path = pathname || new URL(request.url).pathname;

  headers.set('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
  headers.set('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
  headers.set('Access-Control-Expose-Headers', CORS_EXPOSE_HEADERS);
  headers.set('Access-Control-Max-Age', '86400');

  if (isAllowedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    appendVary(headers, 'Origin');
  } else if (isStrictScopedPath(path) || origin) {
    headers.delete('Access-Control-Allow-Origin');
    headers.delete('Access-Control-Allow-Credentials');
    appendVary(headers, 'Origin');
  } else if (isPublicReadPath(path)) {
    headers.set('Access-Control-Allow-Origin', '*');
    headers.delete('Access-Control-Allow-Credentials');
    appendVary(headers, 'Origin');
  } else {
    headers.delete('Access-Control-Allow-Origin');
    headers.delete('Access-Control-Allow-Credentials');
    appendVary(headers, 'Origin');
  }
}

export function handleCorsPreflight(request, env = null) {
  const headers = new Headers({
    'X-Content-Type-Options': 'nosniff',
  });
  applyCorsHeaders(request, headers, null, env);
  return new Response(null, { status: 204, headers });
}

export function withCors(request, response, env = null) {
  if (!response || response.status === 101 || response.webSocket) {
    return response;
  }
  const headers = new Headers(response.headers);
  applyCorsHeaders(request, headers, null, env);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
