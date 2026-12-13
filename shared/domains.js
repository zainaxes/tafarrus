/**
 * Centralized domain, CDN, and edge-origin configuration for Taffarus.
 *
 * All Cloudflare Worker routes, Pages Functions, CORS allowlists, and Turnstile
 * hostname checks read from this single module so migrating to a brand-new
 * Cloudflare account or switching domains (`taffarus.com`, `creator.taffarus.com`,
 * `taffarusmain.taffarus.com`, `tadabburstorage.taffarus.com`, `cdn.taffarus.com`)
 * requires zero scattered code edits — only env vars.
 *
 * Typo-catcher support:
 *   `tafarrus.com` and `www.tafarrus.com` remain allowlisted for transition CORS
 *   and can be 301-redirected to `https://taffarus.com` either at Cloudflare Bulk
 *   Redirects (recommended) or via `buildTypoRedirectResponse()` when
 *   `ENABLE_TYPO_DOMAIN_REDIRECT=1`.
 */

export const CANONICAL_HOST = 'taffarus.com';
export const TYPO_REDIRECT_HOSTS = Object.freeze(['tafarrus.com', 'www.tafarrus.com']);

export const DEFAULT_SITE_ORIGIN = 'https://taffarus.com';
export const DEFAULT_CREATOR_ORIGIN = 'https://creator.taffarus.com';
export const DEFAULT_MEDIA_ORIGIN = 'https://taffarusmain.taffarus.com';
export const DEFAULT_STORAGE_ORIGIN = 'https://tadabburstorage.taffarus.com';
export const DEFAULT_ASSETS_ORIGIN = 'https://cdn.taffarus.com';
export const DEFAULT_WORKER_ORIGIN = 'https://taffarus.info-zainaxes.workers.dev';

export const STATIC_ALLOWED_ORIGINS = Object.freeze([
  // Canonical new-account domains
  'https://taffarus.com',
  'https://www.taffarus.com',
  'https://creator.taffarus.com',
  'https://creators.taffarus.com',
  'https://taffarusmain.taffarus.com',
  'https://tadabburstorage.taffarus.com',
  'https://cdn.taffarus.com',
  'https://media.taffarus.com',
  'https://storage.taffarus.com',
  'https://taffarus.info-zainaxes.workers.dev',
  // Legacy / typo-catcher domains kept during cutover window
  'https://tafarrus.com',
  'https://www.tafarrus.com',
  'https://creator.tafarrus.com',
  'https://creators.tafarrus.com',
  'https://media.tafarrus.com',
  // Native & local development origins
  'https://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://localhost:8081',
  'http://127.0.0.1:3000',
  'capacitor://localhost',
  'ionic://localhost',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
]);

export const STATIC_TURNSTILE_HOSTS = Object.freeze([
  'taffarus.com',
  'www.taffarus.com',
  'creator.taffarus.com',
  'creators.taffarus.com',
  'taffarus.pages.dev',
  'tafarrus.com',
  'www.tafarrus.com',
  'creator.tafarrus.com',
  'localhost',
  '127.0.0.1',
]);

function normalizeOrigin(raw, fallback) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) return fallback;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // Fall back to safe default if env var is malformed
  }
  return fallback;
}

function parseCsvList(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Resolves all active origins and allowlists from Cloudflare Worker/Pages `env`.
 * Safe to call with `undefined` or `{}`.
 */
export function getDomainConfig(env = {}) {
  const e = env && typeof env === 'object' ? env : {};

  const siteOrigin = normalizeOrigin(
    e.SITE_ORIGIN || e.EXPO_PUBLIC_SITE_ORIGIN || e.VITE_SITE_ORIGIN,
    DEFAULT_SITE_ORIGIN
  );
  const creatorOrigin = normalizeOrigin(
    e.CREATOR_ORIGIN || e.EXPO_PUBLIC_CREATOR_ORIGIN,
    DEFAULT_CREATOR_ORIGIN
  );
  const mediaOrigin = normalizeOrigin(
    e.MEDIA_ORIGIN || e.EXPO_PUBLIC_MEDIA_ORIGIN || e.VITE_MEDIA_ORIGIN,
    DEFAULT_MEDIA_ORIGIN
  );
  const storageOrigin = normalizeOrigin(
    e.R2_PUBLIC_BASE_URL || e.R2_PUBLIC_URL || e.VITE_R2_PUBLIC_BASE_URL,
    DEFAULT_STORAGE_ORIGIN
  );
  const assetsOrigin = normalizeOrigin(e.ASSETS_ORIGIN, DEFAULT_ASSETS_ORIGIN);
  const workerOrigin = normalizeOrigin(
    e.WORKER_ORIGIN || e.API_WORKER_ORIGIN,
    DEFAULT_WORKER_ORIGIN
  );

  const allowedOrigins = new Set([
    ...STATIC_ALLOWED_ORIGINS,
    siteOrigin,
    creatorOrigin,
    mediaOrigin,
    workerOrigin,
    ...parseCsvList(e.TADABBUR_ALLOWED_ORIGINS),
    ...parseCsvList(e.EXTRA_ALLOWED_ORIGINS),
  ]);

  const turnstileHosts = new Set(STATIC_TURNSTILE_HOSTS);
  for (const candidate of [siteOrigin, creatorOrigin]) {
    try {
      turnstileHosts.add(new URL(candidate).hostname.toLowerCase());
    } catch {
      // ignore invalid origin
    }
  }
  for (const extraHost of parseCsvList(e.TURNSTILE_ALLOWED_HOSTS)) {
    turnstileHosts.add(extraHost.toLowerCase());
  }

  return {
    canonicalHost: CANONICAL_HOST,
    typoRedirectHosts: TYPO_REDIRECT_HOSTS,
    siteOrigin,
    creatorOrigin,
    mediaOrigin,
    storageOrigin,
    assetsOrigin,
    workerOrigin,
    allowedOrigins,
    turnstileHosts,
  };
}

/**
 * Checks whether an HTTP `Origin` header is explicitly allowlisted for CORS.
 */
export function isAllowedDomainOrigin(origin, env = {}) {
  const normalized = String(origin || '').trim().replace(/\/+$/, '');
  if (!normalized) return false;

  const { allowedOrigins } = getDomainConfig(env);
  if (allowedOrigins.has(normalized)) return true;

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'localhost' || host === '127.0.0.1')
    ) {
      return true;
    }
    if (parsed.protocol === 'https:') {
      if (
        host === 'taffarus.com' ||
        host.endsWith('.taffarus.com') ||
        host === 'tafarrus.com' ||
        host.endsWith('.tafarrus.com') ||
        host.endsWith('.workers.dev') ||
        host.endsWith('.pages.dev') ||
        host.endsWith('.run.app')
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Checks whether a Turnstile verification hostname is trusted.
 */
export function isAllowedTurnstileHost(hostname, env = {}) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return true;
  const { turnstileHosts } = getDomainConfig(env);
  if (turnstileHosts.has(host)) return true;
  return (
    host.endsWith('.taffarus.com') ||
    host.endsWith('.tafarrus.com') ||
    host.endsWith('.taffarus.pages.dev') ||
    host.endsWith('.tafarrus.pages.dev')
  );
}

/**
 * Optional edge typo-catcher: returns a 301 Permanent Redirect from
 * `tafarrus.com` / `www.tafarrus.com` -> `https://taffarus.com<path><search>`
 * when `env.ENABLE_TYPO_DOMAIN_REDIRECT === '1'`.
 *
 * Returns `null` when disabled or when the request host is not a typo domain.
 */
export function buildTypoRedirectResponse(request, env = {}) {
  const enabled = String(env?.ENABLE_TYPO_DOMAIN_REDIRECT || '').trim();
  if (enabled !== '1' && enabled.toLowerCase() !== 'true') {
    return null;
  }
  try {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    if (!TYPO_REDIRECT_HOSTS.includes(host)) {
      return null;
    }
    const { siteOrigin } = getDomainConfig(env);
    const target = `${siteOrigin}${url.pathname}${url.search}`;
    return new Response(null, {
      status: 301,
      headers: {
        Location: target,
        'Cache-Control': 'public, max-age=86400',
        'X-Taffarus-Redirect': 'typo-domain-301',
      },
    });
  } catch {
    return null;
  }
}
