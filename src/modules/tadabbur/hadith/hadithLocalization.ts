/**
 * Taffarus Tadabbur — Hadith API Origin, Multi-Source Pack Resolution & Sharh Localization
 * Pure TypeScript helper (zero React dependencies, unit-tested via node:test).
 */

import { LIVE_API_ORIGIN, getApiOrigin } from '../../../platform/detect';
import type { HadithI18nLang } from './hadithI18nService';

export interface HadithPackCandidate {
  url: string;
  format: 'taffarus' | 'jsdelivr';
  editionId: string;
}

export interface LocalizedSharhStrings {
  label: string;
  unavailable: string;
  loading: string;
  dir: 'rtl' | 'ltr';
  isUrdu: boolean;
}

const JSDELIVR_LANG_PREFIX: Partial<Record<HadithI18nLang, string>> = {
  en: 'eng',
  ur: 'urd',
  tr: 'tur',
  bn: 'ben',
  ms: 'ind',
};

const JSDELIVR_SUPPORTED_BOOKS = new Set([
  'bukhari',
  'muslim',
  'abudawud',
  'tirmidhi',
  'nasai',
  'ibnmajah',
]);

/**
 * Resolves a `/api/...` path to an absolute origin when running inside Capacitor Android APK,
 * Tauri desktop, or local dev servers without the Cloudflare Worker proxy.
 */
export function resolveHadithApiUrl(
  path: string,
  explicitOrigin?: string
): string {
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const isLocalOrigin = (origin: string) =>
    /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(origin.trim());

  if (typeof explicitOrigin === 'string') {
    const trimmed = explicitOrigin.trim().replace(/\/+$/, '');
    if (!trimmed || isLocalOrigin(trimmed)) {
      return `${LIVE_API_ORIGIN}${cleanPath}`;
    }
    return `${trimmed}${cleanPath}`;
  }

  const detected = getApiOrigin();
  if (detected && !isLocalOrigin(detected)) {
    return `${detected.replace(/\/+$/, '')}${cleanPath}`;
  }

  if (typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname || '';
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return `${LIVE_API_ORIGIN}${cleanPath}`;
    }
  }

  return `${LIVE_API_ORIGIN}${cleanPath}`;
}

/**
 * Ordered candidate URLs for loading a verified Hadith language pack across Web, Android APK, and Desktop:
 *  1. Same-origin / configured Worker API (`/api/tadabbur/hadith/pack/{lang}/{book}`)
 *  2. Production Taffarus Worker API (`https://taffarus.com/api/tadabbur/hadith/pack/{lang}/{book}`)
 *  3. Verified jsDelivr Fawaz Ahmed Hadith CDN (`ben`, `ind/ms`, `urd`, `tur`, `eng`) when R2 pack is 404
 */
export function buildHadithPackCandidateUrls(
  lang: HadithI18nLang,
  packBook: string,
  explicitOrigin?: string
): HadithPackCandidate[] {
  const safeLang = encodeURIComponent(lang);
  const safeBook = encodeURIComponent(packBook);
  const workerPath = `/api/tadabbur/hadith/pack/${safeLang}/${safeBook}`;
  const primaryUrl = resolveHadithApiUrl(workerPath, explicitOrigin);
  const liveUrl = `${LIVE_API_ORIGIN}${workerPath}`;

  const candidates: HadithPackCandidate[] = [
    { url: primaryUrl, format: 'taffarus', editionId: `${lang}_${packBook}` },
  ];

  if (primaryUrl !== liveUrl) {
    candidates.push({ url: liveUrl, format: 'taffarus', editionId: `${lang}_${packBook}` });
  }

  const jsdPrefix = JSDELIVR_LANG_PREFIX[lang];
  if (jsdPrefix && JSDELIVR_SUPPORTED_BOOKS.has(packBook)) {
    const editionSlug = `${jsdPrefix}-${packBook}`;
    candidates.push({
      url: `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${editionSlug}.min.json`,
      format: 'jsdelivr',
      editionId: `${lang}_${packBook}_cdn`,
    });
  }

  return candidates;
}

const SHARH_STRINGS: Record<string, LocalizedSharhStrings> = {
  ur: {
    label: 'شرح',
    unavailable: 'شرح دستیاب نہیں',
    loading: 'لوڈ ہو رہا ہے…',
    dir: 'rtl',
    isUrdu: true,
  },
  ar: {
    label: 'الشرح',
    unavailable: 'الشرح غير متوفر',
    loading: 'جارٍ التحميل…',
    dir: 'rtl',
    isUrdu: false,
  },
  tr: {
    label: 'Şerh',
    unavailable: 'Şerh mevcut değil',
    loading: 'Yükleniyor…',
    dir: 'ltr',
    isUrdu: false,
  },
  bn: {
    label: 'শরাহ',
    unavailable: 'শরাহ উপলব্ধ নয়',
    loading: 'লোড হচ্ছে…',
    dir: 'ltr',
    isUrdu: false,
  },
  ms: {
    label: 'Syarah',
    unavailable: 'Syarah tidak tersedia',
    loading: 'Memuatkan…',
    dir: 'ltr',
    isUrdu: false,
  },
  id: {
    label: 'Syarah',
    unavailable: 'Syarah tidak tersedia',
    loading: 'Memuat…',
    dir: 'ltr',
    isUrdu: false,
  },
  ru: {
    label: 'Шарх',
    unavailable: 'Шарх недоступен',
    loading: 'Загрузка…',
    dir: 'ltr',
    isUrdu: false,
  },
  uz: {
    label: 'Sharh',
    unavailable: 'Sharh mavjud emas',
    loading: 'Yuklanmoqda…',
    dir: 'ltr',
    isUrdu: false,
  },
  bs: {
    label: 'Šerh',
    unavailable: 'Šerh nije dostupan',
    loading: 'Učitavanje…',
    dir: 'ltr',
    isUrdu: false,
  },
  sq: {
    label: 'Sherh',
    unavailable: 'Sherh nuk është i disponueshëm',
    loading: 'Duke u ngarkuar…',
    dir: 'ltr',
    isUrdu: false,
  },
  sw: {
    label: 'Sharh',
    unavailable: 'Sharh haipatikani',
    loading: 'Inapakia…',
    dir: 'ltr',
    isUrdu: false,
  },
  dv: {
    label: 'ޝަރަޙަ',
    unavailable: 'ޝަރަޙަ ލިބެން ނެތް',
    loading: 'ލޯޑުވަނީ…',
    dir: 'rtl',
    isUrdu: false,
  },
  tt: {
    label: 'Шәрх',
    unavailable: 'Шәрх юк',
    loading: 'Йөкләнә…',
    dir: 'ltr',
    isUrdu: false,
  },
  en: {
    label: 'Sharh',
    unavailable: 'No Sharh available',
    loading: 'Loading…',
    dir: 'ltr',
    isUrdu: false,
  },
};

export function getLocalizedSharhStrings(lang?: string | null): LocalizedSharhStrings {
  const key = String(lang || 'en').trim().toLowerCase();
  return SHARH_STRINGS[key] ?? SHARH_STRINGS.en;
}
