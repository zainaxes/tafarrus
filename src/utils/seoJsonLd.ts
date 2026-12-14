// ============================================================================
// Tafarrus SEO / AEO Structured Data (`@graph`) & Branded OG Card Helpers
// Pure, zero-dependency builders shared across SSR, Workers, and unit tests.
// ============================================================================

export const SITE_ORIGIN = 'https://tafarrus.com';
export const BRANDED_OG_CARD_URL = `${SITE_ORIGIN}/og-image.png`;
export const PUBLISHER_LOGO_URL = `${SITE_ORIGIN}/pwa-512x512.png`;

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface TrackJsonLdInput {
  id: string;
  title: string;
  description?: string | null;
  reciterName?: string | null;
  reciterSlug?: string | null;
  categoryName?: string | null;
  categorySlug?: string | null;
  categoryUrl?: string | null;
  durationSec?: number | null;
  audioUrl?: string | null;
  canonicalUrl?: string | null;
  imageUrl?: string | null;
  language?: string | null;
  albumName?: string | null;
  isVideo?: boolean;
}

export interface ScholarJsonLdInput {
  name: string;
  slug: string;
  description?: string | null;
  imageUrl?: string | null;
  canonicalUrl?: string | null;
}

export interface CategoryJsonLdInput {
  name: string;
  slug: string;
  description?: string | null;
  canonicalUrl?: string | null;
}

/**
 * Formats integer duration in seconds as ISO 8601 duration (e.g. `PT4M32S`).
 */
export function formatIso8601Duration(seconds?: number | null): string | undefined {
  const total = Math.round(Number(seconds));
  if (!Number.isFinite(total) || total <= 0) return undefined;
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  let out = 'PT';
  if (hrs > 0) out += `${hrs}H`;
  if (mins > 0) out += `${mins}M`;
  if (secs > 0 || (hrs === 0 && mins === 0)) out += `${secs}S`;
  return out;
}

/**
 * Rejects third-party stock Unsplash URLs and falls back to the branded
 * 1200x630 Tafarrus OG card.
 */
export function resolveBrandedOgImage(
  candidate?: string | null,
  fallback = BRANDED_OG_CARD_URL
): string {
  const raw = String(candidate || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return fallback;
  if (/(^|\.)unsplash\.com(\/|$)/i.test(raw)) return fallback;
  return raw;
}

/**
 * Infers a canonical BCP-47 language tag for AEO/SEO `inLanguage`.
 */
export function inferBcp47Language(
  categorySlug?: string | null,
  languageHint?: string | null,
  textSample?: string | null
): string {
  const hint = String(languageHint || '').trim().toLowerCase();
  if (hint) {
    if (hint === 'ar' || hint.startsWith('ar-') || hint.includes('arab')) return 'ar';
    if (hint === 'ur' || hint.startsWith('ur-') || hint.includes('urdu')) return 'ur';
    if (hint === 'en' || hint.startsWith('en-') || hint.includes('eng')) return 'en';
    if (hint === 'fa' || hint.includes('persian') || hint.includes('farsi')) return 'fa';
    if (hint === 'tr' || hint.includes('turk')) return 'tr';
    if (hint === 'id' || hint.includes('indones')) return 'id';
    if (hint === 'bn' || hint.includes('bengal')) return 'bn';
    if (hint === 'hi' || hint.includes('hindi')) return 'hi';
    if (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(hint)) return hint;
  }

  const cat = String(categorySlug || '').trim().toLowerCase();
  if (cat.includes('quran') || cat.includes('tilawat') || cat.includes('adhan')) return 'ar';
  if (cat.includes('naat') || cat.includes('hamd') || cat.includes('manqabat') || cat.includes('qawwali')) {
    return 'ur';
  }

  const sample = String(textSample || '');
  if (/[ٹڈڑںےھپچژگک]/.test(sample)) return 'ur';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  return 'en';
}

/**
 * Infers MIME encoding format from audio/media URL extension.
 */
export function inferAudioEncodingFormat(
  mediaUrl?: string | null,
  isVideo = false
): string {
  const url = String(mediaUrl || '').toLowerCase().split('?')[0];
  if (isVideo) {
    if (url.endsWith('.webm')) return 'video/webm';
    if (url.endsWith('.m3u8')) return 'application/x-mpegURL';
    return 'video/mp4';
  }
  if (url.endsWith('.m4a') || url.endsWith('.aac') || url.endsWith('.mp4')) return 'audio/mp4';
  if (url.endsWith('.ogg') || url.endsWith('.oga') || url.endsWith('.opus')) return 'audio/ogg';
  if (url.endsWith('.webm')) return 'audio/webm';
  if (url.endsWith('.flac')) return 'audio/flac';
  if (url.endsWith('.wav')) return 'audio/wav';
  return 'audio/mpeg';
}

export function buildOrganizationPublisher() {
  return {
    '@type': 'Organization',
    '@id': `${SITE_ORIGIN}/#organization`,
    name: 'Tafarrus',
    url: SITE_ORIGIN,
    logo: {
      '@type': 'ImageObject',
      url: PUBLISHER_LOGO_URL,
    },
  };
}

export function buildBreadcrumbList(items: BreadcrumbItem[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * Builds a unified `@graph` containing an `AudioObject` (or `VideoObject`)
 * and `BreadcrumbList` for track & clip pages.
 */
export function buildTrackAudioObjectGraph(input: TrackJsonLdInput) {
  const trackTitle = String(input.title || 'Islamic Audio Recording').trim();
  const reciterName = String(input.reciterName || 'Tafarrus Verified Scholar').trim();
  const categoryName = String(input.categoryName || 'Islamic Audio').trim();
  const categorySlug = String(input.categorySlug || 'explore').trim();
  const canonicalUrl =
    input.canonicalUrl || `${SITE_ORIGIN}/track/${encodeURIComponent(input.id)}`;
  const categoryUrl =
    input.categoryUrl || `${SITE_ORIGIN}/category/${encodeURIComponent(categorySlug)}`;
  const imageUrl = resolveBrandedOgImage(input.imageUrl, BRANDED_OG_CARD_URL);
  const description =
    String(input.description || '').trim() ||
    `Listen to ${trackTitle} by ${reciterName} (${categoryName}) free and ad-free on Tafarrus.`;
  const inLanguage = inferBcp47Language(categorySlug, input.language, trackTitle);
  const duration = formatIso8601Duration(input.durationSec);
  const encodingFormat = inferAudioEncodingFormat(input.audioUrl, Boolean(input.isVideo));
  const contentUrl =
    input.audioUrl && /^https?:\/\//i.test(input.audioUrl)
      ? input.audioUrl
      : `${SITE_ORIGIN}/api/audio/stream/${encodeURIComponent(input.id)}`;
  const embedUrl = `${SITE_ORIGIN}/track/${encodeURIComponent(input.id)}?embed=1`;

  const artistObj: Record<string, unknown> = {
    '@type': 'Person',
    name: reciterName,
  };
  if (input.reciterSlug && /^[a-z0-9-]+$/i.test(input.reciterSlug)) {
    artistObj.url = `${SITE_ORIGIN}/scholar/${encodeURIComponent(input.reciterSlug)}`;
  }

  const audioNode: Record<string, unknown> = {
    '@type': input.isVideo ? 'VideoObject' : 'AudioObject',
    '@id': `${canonicalUrl}#audio`,
    name: trackTitle,
    description,
    inLanguage,
    ...(duration ? { duration } : {}),
    url: canonicalUrl,
    contentUrl,
    embedUrl,
    encodingFormat,
    thumbnailUrl: imageUrl,
    image: imageUrl,
    genre: categoryName,
    byArtist: artistObj,
    creator: artistObj,
    publisher: buildOrganizationPublisher(),
    isAccessibleForFree: true,
    ...(input.albumName
      ? { isPartOf: { '@type': 'MusicAlbum', name: input.albumName } }
      : {}),
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      audioNode,
      buildBreadcrumbList([
        { name: 'Tafarrus', url: `${SITE_ORIGIN}/` },
        { name: categoryName, url: categoryUrl },
        { name: trackTitle, url: canonicalUrl },
      ]),
    ],
  };
}

export function buildScholarGraph(input: ScholarJsonLdInput) {
  const canonicalUrl =
    input.canonicalUrl || `${SITE_ORIGIN}/scholar/${encodeURIComponent(input.slug)}`;
  const imageUrl = resolveBrandedOgImage(input.imageUrl, BRANDED_OG_CARD_URL);
  const description =
    String(input.description || '').trim() ||
    `Listen to verified Quran recitations, bayans, and naats by ${input.name} on Tafarrus.`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': `${canonicalUrl}#person`,
        name: input.name,
        url: canonicalUrl,
        image: imageUrl,
        description,
      },
      buildBreadcrumbList([
        { name: 'Tafarrus', url: `${SITE_ORIGIN}/` },
        { name: 'Scholars', url: `${SITE_ORIGIN}/scholars` },
        { name: input.name, url: canonicalUrl },
      ]),
    ],
  };
}

export function buildCategoryGraph(input: CategoryJsonLdInput) {
  const canonicalUrl =
    input.canonicalUrl || `${SITE_ORIGIN}/category/${encodeURIComponent(input.slug)}`;
  const description =
    String(input.description || '').trim() ||
    `Explore verified ${input.name} audio recordings free and ad-free on Tafarrus.`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#collection`,
        name: input.name,
        url: canonicalUrl,
        description,
        publisher: buildOrganizationPublisher(),
        isAccessibleForFree: true,
      },
      buildBreadcrumbList([
        { name: 'Tafarrus', url: `${SITE_ORIGIN}/` },
        { name: input.name, url: canonicalUrl },
      ]),
    ],
  };
}
