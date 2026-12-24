import { databaseFetch } from '../aeonRest.js';

const SITE_ORIGIN = 'https://taffarus.com';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, HEAD, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range, Authorization, X-Lawaih-User, X-Lawaih-Actor',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
};

function buildHtmlSecurityHeaders(allowFrameEmbed = false) {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://googletagmanager.com https://static.cloudflareinsights.com https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https: https://www.googletagmanager.com https://googletagmanager.com https://analytics.google.com https://www.google-analytics.com https://stats.g.doubleclick.net",
    "media-src 'self' blob: https://taffarusmain.taffarus.com https://tadabburstorage.taffarus.com https://cdn.taffarus.com https://media.taffarus.com https:",
    "connect-src 'self' https://ops-api.taffarus.com https://formsubmit.co/ajax/contact@taffarus.com https://*.supabase.co wss://*.supabase.co https://api.quran.com https://api.alquran.cloud https://tilawa.dev/v3/ https://cdn.jsdelivr.net https://everyayah.com https://verses.quran.com https://mirrors.quranicaudio.com https://audio.qurancdn.com https://world.openfoodfacts.org https://tessdata.projectnaptha.com https://taffarusmain.taffarus.com https://tadabburstorage.taffarus.com https://cdn.taffarus.com https://media.taffarus.com https://challenges.cloudflare.com https://archive.org https://*.archive.org https://taffarus.com https://creator.taffarus.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.google.com https://geocoding-api.open-meteo.com https://nominatim.openstreetmap.org",
    "worker-src 'self' blob:",
    "frame-src 'self' https://challenges.cloudflare.com",
    allowFrameEmbed ? 'frame-ancestors *' : "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
  const headers = {
    'Content-Security-Policy': csp,
    ...SECURITY_HEADERS,
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  };
  if (!allowFrameEmbed) {
    headers['X-Frame-Options'] = 'SAMEORIGIN';
  }
  return headers;
}

function applyHtmlSecurityHeaders(response, allowFrameEmbed = false) {
  if (!response) return response;
  const headers = new Headers(response.headers);
  const sec = buildHtmlSecurityHeaders(allowFrameEmbed);
  Object.entries(sec).forEach(([k, v]) => headers.set(k, v));
  if (allowFrameEmbed) {
    headers.delete('X-Frame-Options');
  }
  return new Response(response.status === 204 || response.status === 304 ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB cap
const MAX_REDIRECTS = 5;
const MEDIA_REDIRECT_CACHE_TTL_MS = 10 * 60 * 1000;
const resolvedMediaRedirectCache = new Map();

function getCachedMediaRedirect(sourceKey) {
  const entry = resolvedMediaRedirectCache.get(sourceKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    resolvedMediaRedirectCache.delete(sourceKey);
    return null;
  }
  return entry.target;
}

function setCachedMediaRedirect(sourceKey, targetUrl) {
  if (!targetUrl || sourceKey === targetUrl.toString()) return;
  if (resolvedMediaRedirectCache.size >= 200) {
    const firstKey = resolvedMediaRedirectCache.keys().next().value;
    if (firstKey) resolvedMediaRedirectCache.delete(firstKey);
  }
  resolvedMediaRedirectCache.set(sourceKey, {
    target: targetUrl,
    expiresAt: Date.now() + MEDIA_REDIRECT_CACHE_TTL_MS,
  });
}

const ALLOWED_IMAGE_HOST_SUFFIXES = [
  'archive.org',
  'huggingface.co',
  'hf.co',
  'xethub.hf.co',
  'supabase.co',
  'r2.dev',
  'taffarus.com',
  'tafarrus.com',
  'zainaxes.com',
  'wikimedia.org',
  'wikipedia.org',
  'alahazrat.net',
  'alahazrat.info',
  'dawateislami.net',
  'mp3quran.net',
  'quranicaudio.com',
  'islamic.network',
  'naataudio.com',
  'marfat.com',
  'online-home.ca',
  'razaacademy.com',
  'al-islam.org',
  'islamweb.net',
  'sunnah.com',
  'ytimg.com',
  'googleusercontent.com',
  'ggpht.com',
  'rehmani.net',
  'ghazali.org',
  'banglakitab.com',
];

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  ...ALLOWED_IMAGE_HOST_SUFFIXES,
  'qurango.net',
  'radiojar.com',
  'everyayah.com',
  'quran.com',
  'qurancdn.com',
  'alquran.cloud',
  'quranradio.org',
  'zeno.fm',
  'streamguys1.com',
  'radioking.com',
  'akamaized.net',
  'cloudfront.net',
  'server6.mp3quran.net',
  'server7.mp3quran.net',
  'server8.mp3quran.net',
  'server10.mp3quran.net',
  'server11.mp3quran.net',
  'server12.mp3quran.net',
  'server13.mp3quran.net',
  'download.quranicaudio.com',
  'cdn.islamic.network',
  'data.dawateislami.net',
  'media.dawateislami.net',
  'nooremadinah.net',
  'faizaneraza.org',
  'sunniport.com',
  'rehmani.net',
];


const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonResponse(data, status = 200, cacheSeconds = 60) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${cacheSeconds}`,
      ...SECURITY_HEADERS,
      ...CORS_HEADERS,
    },
  });
}

function escapeHtml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(val) {
  return escapeHtml(val);
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

async function readR2Json(env, key, fallback) {
  if (!env.LAWAIH_R2) return fallback;
  try {
    const obj = await env.LAWAIH_R2.get(key);
    if (!obj) return fallback;
    return await obj.json();
  } catch {
    return fallback;
  }
}

function isPrivateOrBlockedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }
  if (/^\d+(\.\d+)*$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }
  if (
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return true;
  }
  return false;
}

function parseAllowlistedUrl(rawUrl, allowlist) {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host)) return null;
  const allowed = allowlist.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
  if (!allowed) return null;
  if (parsed.pathname.startsWith('/api/art/')) return null;
  return parsed;
}

async function fetchWithSafeRedirects(
  initialUrl,
  allowlist,
  fetchInit = {},
  timeoutMs = 8000,
  maxRetries = 1,
  extraOptions = {}
) {
  let lastResult = { errorStatus: 502, errorMessage: 'Upstream fetch failed' };
  const cfOpts = extraOptions.disableCfCache
    ? { cacheTtl: 0, cacheEverything: false }
    : undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let currentUrl = initialUrl;
    let upstream = null;
    let hopError = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        upstream = await fetch(currentUrl.toString(), {
          ...fetchInit,
          ...(cfOpts ? { cf: cfOpts } : {}),
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch {
        clearTimeout(timeoutId);
        hopError = { errorStatus: 502, errorMessage: 'Upstream fetch failed' };
        break;
      } finally {
        clearTimeout(timeoutId);
      }

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc || hop === MAX_REDIRECTS) {
          hopError = { errorStatus: 502, errorMessage: 'Too many redirects' };
          break;
        }
        let nextStr;
        try {
          nextStr = new URL(loc, currentUrl).toString();
        } catch {
          hopError = { errorStatus: 502, errorMessage: 'Invalid redirect URL' };
          break;
        }
        currentUrl = parseAllowlistedUrl(nextStr, allowlist);
        if (!currentUrl) {
          return { errorStatus: 403, errorMessage: 'Disallowed redirect target' };
        }
        continue;
      }
      break;
    }

    if (hopError) {
      lastResult = hopError;
      if (attempt < maxRetries) continue;
      return lastResult;
    }

    if (upstream && upstream.status >= 500 && attempt < maxRetries) {
      lastResult = { upstream, finalUrl: currentUrl };
      continue;
    }

    return { upstream, finalUrl: currentUrl };
  }

  return lastResult;
}

function resolveBoundR2Target(parsedUrl, env) {
  if (!parsedUrl || !env) return null;
  const host = parsedUrl.hostname.toLowerCase();
  const key = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''));
  if (!key || key.includes('..') || key.includes('\\') || key.includes('\0')) return null;
  if (host === 'taffarusmain.taffarus.com' || host === 'media.taffarus.com') {
    return env.MAIN_R2 ? { bucket: env.MAIN_R2, key } : env.LAWAIH_R2 ? { bucket: env.LAWAIH_R2, key } : null;
  }
  if (host === 'cdn.taffarus.com' || host === 'assets.taffarus.com') {
    return env.LAWAIH_R2 ? { bucket: env.LAWAIH_R2, key } : env.MAIN_R2 ? { bucket: env.MAIN_R2, key } : null;
  }
  if (host === 'tadabburstorage.taffarus.com') {
    return env.BOOKS_R2 ? { bucket: env.BOOKS_R2, key } : null;
  }
  return null;
}

function getSupabaseRestConfig(env) {
  const url = (env.SUPABASE_URL || 'https://nnfziizfwyicqfddckyk.supabase.co').replace(/\/+$/, '');
  const key =
    env.SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5uZnppaXpmd3lpY3FmZGRja3lrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzOTg2MDcsImV4cCI6MjExMTk3NDYwN30.TULRK4Z_kQVaKJEQ-15wSEK8pKHiDcK0mrNSUBT2brg';
  return { url, key };
}

async function querySupabaseRest(env, tableAndQuery) {
  const { url, key } = getSupabaseRestConfig(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await databaseFetch(env, `${url}/rest/v1/${tableAndQuery}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function deleteCachedMediaRedirect(url) {
  resolvedMediaRedirectCache.delete(url);
}

export {
  SITE_ORIGIN,
  CORS_HEADERS,
  SECURITY_HEADERS,
  buildHtmlSecurityHeaders,
  applyHtmlSecurityHeaders,
  MAX_IMAGE_BYTES,
  MAX_REDIRECTS,
  getCachedMediaRedirect,
  setCachedMediaRedirect,
  deleteCachedMediaRedirect,
  resolvedMediaRedirectCache,
  ALLOWED_IMAGE_HOST_SUFFIXES,
  ALLOWED_MEDIA_HOST_SUFFIXES,
  UUID_REGEX,
  jsonResponse,
  escapeHtml,
  escapeXml,
  safeJsonLd,
  readR2Json,
  isPrivateOrBlockedHost,
  parseAllowlistedUrl,
  fetchWithSafeRedirects,
  resolveBoundR2Target,
  getSupabaseRestConfig,
  querySupabaseRest,
};
