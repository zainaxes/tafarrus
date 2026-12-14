/**
 * Pure leaf module for category browsing types, feed cache, and slug/track classifiers.
 * Extracted to eliminate the circular dependency between LawaihContext and CategoryBrowseView.
 */

import type { Track } from './catalog';

export interface CategoryCreatorItem {
  id: string;
  name: string;
  slug: string;
  avatar_url?: string | null;
  verified_badge?: boolean;
  role?: string | null;
  creator_role?: string | null;
  monthly_listeners?: number | null;
  category_track_count?: number | null;
}

export interface CategoryFeedResponse {
  category: string;
  trending: Track[];
  new_releases: Track[];
  most_listened: Track[];
  creators: CategoryCreatorItem[];
}

export const CATEGORY_FEED_CACHE_TTL_MS = 3 * 60 * 1000;

export const categoryFeedCache = new Map<string, { data: CategoryFeedResponse; ts: number }>();

export function clearCategoryFeedCache(): void {
  categoryFeedCache.clear();
}

export function normalizeCategorySlug(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s === 'quran' || s === 'quran-tilawat' || s === 'tilawat') return 'quran';
  if (
    s === 'bayan' ||
    s === 'bayans' ||
    s === 'bayan-lectures' ||
    s === 'lecture' ||
    s === 'lectures' ||
    s === 'tafsir-dars'
  ) {
    return 'bayans';
  }
  if (
    s === 'naat' ||
    s === 'naats' ||
    s === 'naat_nasheed' ||
    s === 'naat-nasheed' ||
    s === 'naat-sharif' ||
    s === 'nasheed' ||
    s === 'nasheeds' ||
    s === 'naats_nasheeds' ||
    s === 'naats-nasheeds' ||
    s === 'vocals-only-nasheed' ||
    s === 'hamd' ||
    s === 'manqabat' ||
    s === 'salam'
  ) {
    return 'naats';
  }
  return s || 'quran';
}

const BAYAN_TAFSIR_RE =
  /\b(tafseer|tafsir|bayan|lecture|dars|khutbah|sermon|explanation|sharh|commentary|fazail|fazeelat|summary|lessons?)\b/i;
const PURE_SURAH_TITLE_RE = /^\s*(?:\d{1,3}[\s._-]+)?(?:surah|sura|surat|سورة)\b/i;
const SURAH_NAMES_RE =
  /\b(al[-\s]?fatiha|fatihah|fateha|al[-\s]?baqarah|al[-\s]?kahf|ar[-\s]?rahman|al[-\s]?mulk|al[-\s]?waqiah|yaseen|ya[-\s]?sin|al[-\s]?ikhlas|al[-\s]?falaq|an[-\s]?nas|ayatul\s*kursi)\b/i;

/**
 * True when a track is a pure Quran recitation (Tilawat) rather than a Bayan / Tafsir lecture.
 */
export function isPureQuranRecitation(t: Track): boolean {
  const slug = (t.category_slug || t.category?.slug || '').trim().toLowerCase();
  const title = String(t.title || '');
  const isLectureTitled = BAYAN_TAFSIR_RE.test(title);
  if (isLectureTitled) return false;
  if (slug === 'quran' || slug === 'quran-tilawat' || slug === 'tilawat') return true;
  if (t.surah_number != null && Number(t.surah_number) >= 1 && Number(t.surah_number) <= 114) {
    return true;
  }
  if (PURE_SURAH_TITLE_RE.test(title) || /\btilawat\b/i.test(title)) return true;
  if (SURAH_NAMES_RE.test(title) && (t.duration_sec || 0) < 900) return true;
  return false;
}

const NAAT_SLUGS = new Set([
  'naat',
  'naats',
  'naat_nasheed',
  'naat-nasheed',
  'naat-sharif',
  'nasheed',
  'nasheeds',
  'naats_nasheeds',
  'naats-nasheeds',
  'vocals-only-nasheed',
  'hamd',
  'manqabat',
  'salam',
]);

const BAYAN_SLUGS = new Set([
  'bayan',
  'bayans',
  'bayan-lectures',
  'lecture',
  'lectures',
  'tafsir-dars',
  'dars',
  'khutbah',
]);

export function matchesNormalizedCategory(t: Track, normCat: string): boolean {
  const slug = (t.category_slug || t.category?.slug || '').trim().toLowerCase();
  const name = (t.category?.name || '').trim().toLowerCase();
  const title = String(t.title || '');

  if (normCat === 'quran') {
    return isPureQuranRecitation(t);
  }
  if (normCat === 'bayans') {
    if (isPureQuranRecitation(t)) return false;
    if (slug === 'quran' || slug === 'quran-tilawat' || slug === 'tilawat') return false;
    return BAYAN_SLUGS.has(slug) || /\b(bayan|lecture|dars|tafsir|tafseer|khutbah)\b/i.test(name);
  }
  if (normCat === 'naats') {
    if (isPureQuranRecitation(t)) return false;
    return (
      NAAT_SLUGS.has(slug) ||
      /\b(naat|nasheed|hamd|manqabat|salam|kalam)\b/i.test(name) ||
      /\b(naat|nasheed|hamd|manqabat|qasida|burdah)\b/i.test(title)
    );
  }
  return slug === normCat;
}
