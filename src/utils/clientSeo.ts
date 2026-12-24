import { categoryCopy } from '../../shared/catalogPresentation.js';

/**
 * Pure client-side SEO helpers shared by AppShell and CreatorPortalApp.
 * Keeps client hydration aligned with Cloudflare Edge SSR so React never
 * overwrites server-rendered entity metadata, canonical URLs, or noindex tags.
 */

const CANONICAL_ORIGIN = 'https://taffarus.com';
const CREATOR_ORIGIN = 'https://creator.taffarus.com';

const VALID_CATEGORY_HUBS = new Set([
  'quran',
  'naats',
  'bayans',
  'books',
  'azkar',
  'nasheeds',
  'radios',
]);

const NOINDEX_ROUTE_NAMES = new Set([
  'notfound',
  'settings',
  'settings_notices',
  'appeal',
  'import',
  'search',
  'library',
  'offline',
  'user_collection',
  'halqah',
  'blend',
  'recap',
  'studio',
  'upload',
  'profile',
  'user_profile',
  'mobile_auth_return',
  'admin_panel',
  'admin_mlops',
  'embed_track',
]);

const CREATOR_PUBLIC_PATHS = new Set([
  '/',
  '/get-started',
  '/access',
  '/publishing',
  '/guide',
  '/support',
]);

export function normalizeCanonicalPath(rawPathname: string): string {
  const pathOnly = String(rawPathname || '/').split('?')[0].split('#')[0];
  const norm = pathOnly.replace(/\/+$/, '') || '/';
  const lower = norm.toLowerCase();

  if (lower === '/listen' || lower === '/player') return '/';
  if (lower === '/lamhat') return '/clips';
  if (lower === '/radio' || lower === '/category/radio') return '/radios';
  if (lower === '/about-us') return '/about';
  if (lower === '/privacy-policy') return '/privacy';
  if (lower === '/terms-and-conditions') return '/terms';
  if (lower === '/copyright' || lower === '/license') return '/dmca';
  if (lower.startsWith('/t/')) {
    const id = norm.slice('/t/'.length);
    return id ? `/track/${id}` : '/';
  }
  if (lower.startsWith('/tadabbur/quran/')) {
    return norm.slice('/tadabbur'.length);
  }
  if (lower.startsWith('/tadabbur/hadith/')) {
    return norm.slice('/tadabbur'.length);
  }
  if (lower.startsWith('/category/')) {
    const slug = lower.slice('/category/'.length);
    if (VALID_CATEGORY_HUBS.has(slug)) return `/${slug}`;
  }
  return norm;
}

export function isCleanClientScholarSlug(slug: string): boolean {
  const s = String(slug || '').trim().toLowerCase();
  if (!s || s === 'unknown') return false;
  if (
    s.startsWith('www-') ||
    s.startsWith('www.') ||
    s.startsWith('http') ||
    /\.(com|net|org|info|pk|in|co)$/i.test(s) ||
    /-(com|net|org|info)$/.test(s)
  ) {
    return false;
  }
  return true;
}

export function isNoIndexRouteName(routeName: string, rawPathname = ''): boolean {
  if (NOINDEX_ROUTE_NAMES.has(routeName)) return true;
  const lower = String(rawPathname || '').toLowerCase();
  if (lower.startsWith('/t/') || lower === '/creators' || lower.startsWith('/creators/')) {
    return true;
  }
  return false;
}

export function shouldDeferClientHeadUpdate(routeName: string, hasEntityData: boolean): boolean {
  if (routeName === 'book' || routeName === 'track' || routeName === 'scholar' || routeName === 'topic_hub' || routeName === 'tadabbur') {
    return !hasEntityData;
  }
  return false;
}

export function getCategoryClientSeo(slug: string): { title: string; desc: string } {
  const key = String(slug || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(categoryCopy, key)) {
    const { title, description } = categoryCopy[key as keyof typeof categoryCopy];
    return { title, desc: description };
  }
  const label = key
    .split(/[-_]+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ') || 'Islamic Audio';
  return {
    title: `${label} · Taffarus`,
    desc: `Listen to ${label} recordings on Taffarus.`,
  };
}

export function buildMainCanonicalUrl(rawPathname: string, origin = CANONICAL_ORIGIN): string {
  const normalized = normalizeCanonicalPath(rawPathname);
  const baseOrigin =
    origin && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(origin)
      ? origin
      : CANONICAL_ORIGIN;
  return `${baseOrigin}${normalized === '/' ? '/' : normalized}`;
}

export function getCreatorPortalSeoState(
  subPath: string,
  origin = CREATOR_ORIGIN
): { canonical: string | null; noindex: boolean } {
  const norm = String(subPath || '/').replace(/\/+$/, '') || '/';
  const baseOrigin =
    origin && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(origin)
      ? origin
      : CREATOR_ORIGIN;
  if (CREATOR_PUBLIC_PATHS.has(norm)) {
    return {
      canonical: `${baseOrigin}${norm === '/' ? '/' : norm}`,
      noindex: false,
    };
  }
  return {
    canonical: null,
    noindex: true,
  };
}

const CRAWLER_UA_RE =
  /googlebot|bingbot|yandex|duckduckbot|slurp|baiduspider|facebookexternalhit|twitterbot|whatsapp|telegrambot|applebot|semrushbot|ahrefsbot|headlesschrome|chrome-lighthouse|lighthouse|adsbot-google|inspectiontool/i;

/**
 * Suppress automatic full-screen onboarding interstitials on all direct content/hub/legal
 * routes and for search engine crawlers so every URL renders its unique content immediately
 * without a duplicate full-screen modal covering the viewport.
 */
export function shouldSuppressAutoOnboarding(routeName: string, userAgent = ''): boolean {
  if (CRAWLER_UA_RE.test(String(userAgent || ''))) {
    return true;
  }
  return routeName !== 'home';
}
