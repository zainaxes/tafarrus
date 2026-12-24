/**
 * Taffarus Tadabbur — Multilingual Hadith Pack & Canonical Translation Client
 * (`src/modules/tadabbur/hadith/hadithI18nService.ts`)
 *
 * Bridges the Worker's `/api/tadabbur/hadith/editions`, `/api/tadabbur/hadith/pack/:lang/:bookSlug`,
 * and `/api/tadabbur/hadith/canonical/:canonicalId` endpoints into the Hadith Sanctuary and Book Reader.
 * Preserves canonical Hadith numbers (`{book_slug}:{hadith_number}`) across all languages (`ar`, `en`, `ur`, `tr`, `bn`).
 */

import { buildHadithPackCandidateUrls, resolveHadithApiUrl } from './hadithLocalization';

export type HadithI18nLang = 'ar' | 'en' | 'ur' | 'tr' | 'bn' | 'ms';

export interface HadithLanguageOption {
  code: HadithI18nLang;
  label: string;
  nativeLabel: string;
  dir: 'rtl' | 'ltr';
}

export const HADITH_LANGUAGE_OPTIONS: ReadonlyArray<HadithLanguageOption> = [
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
  { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', dir: 'rtl' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', dir: 'ltr' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', dir: 'ltr' },
  { code: 'ms', label: 'Malay', nativeLabel: 'Bahasa Melayu', dir: 'ltr' },
];

export interface HadithI18nEdition {
  id: string;
  book_slug: string;
  lang: string;
  edition_slug: string;
  title: string;
  source_name: string;
  translator: string | null;
  hadith_count: number;
  r2_key: string;
  sha256: string;
  is_published: boolean;
}

export interface CanonicalTranslationRecord {
  lang: string;
  edition_slug: string;
  title: string;
  translator: string | null;
  source_name: string;
  chapter_name: string | null;
  narrator: string | null;
  text: string;
  grade: string | null;
}

export interface CanonicalHadithResponse {
  ok: boolean;
  canonical_id: string;
  book_slug: string;
  hadith_number: string;
  translations: CanonicalTranslationRecord[];
  arabic: CanonicalTranslationRecord | null;
}

export interface HadithPackItem {
  edition_id?: string;
  text_display?: string;
  canonical_id?: string;
  hadith_number: string | number;
  text: string;
  narrator?: string | null;
  chapter_name?: string | null;
  grade?: string | null;
}

export interface HadithPackResponse {
  edition_id?: string;
  book_slug?: string;
  lang?: string;
  edition_slug?: string;
  hadith_count?: number;
  hadiths?: HadithPackItem[];
  entries?: HadithPackItem[];
}

export const VERIFIED_TRANSLATION_PENDING_NOTE = 'Verified translation pending';

const LANG_STORAGE_KEY = 'lawaih_tadabbur_hadith_lang_v1';
const LANG_CHANGE_EVENT = 'lawaih-hadith-lang-change';

const READER_TO_PACK_BOOK_SLUG: Record<string, string> = {
  'sahih-bukhari': 'bukhari',
  'sahih-muslim': 'muslim',
  'sunan-abi-dawud': 'abudawud',
  'jami-tirmidhi': 'tirmidhi',
  'sunan-nasai': 'nasai',
  'sunan-ibn-majah': 'ibnmajah',
};

const PACK_TO_READER_BOOK_SLUG: Record<string, string> = {
  bukhari: 'sahih-bukhari',
  muslim: 'sahih-muslim',
  abudawud: 'sunan-abi-dawud',
  tirmidhi: 'jami-tirmidhi',
  nasai: 'sunan-nasai',
  ibnmajah: 'sunan-ibn-majah',
};

export function toPackBookSlug(bookSlug: string): string {
  const clean = String(bookSlug || '').trim().toLowerCase();
  return READER_TO_PACK_BOOK_SLUG[clean] ?? clean;
}

export function toReaderBookSlug(packSlug: string): string {
  const clean = String(packSlug || '').trim().toLowerCase();
  return PACK_TO_READER_BOOK_SLUG[clean] ?? clean;
}

export function buildCanonicalPackId(bookSlug: string, hadithNumber: string): string {
  return `${toPackBookSlug(bookSlug)}:${String(hadithNumber).trim()}`;
}

export function isHadithI18nLang(value: string | null | undefined): value is HadithI18nLang {
  return HADITH_LANGUAGE_OPTIONS.some(option => option.code === value);
}

export function getHadithLanguageOption(lang: HadithI18nLang): HadithLanguageOption {
  return HADITH_LANGUAGE_OPTIONS.find((item) => item.code === lang) ?? HADITH_LANGUAGE_OPTIONS[1];
}

export function readPersistedHadithLang(): HadithI18nLang {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'en';
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (isHadithI18nLang(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function writePersistedHadithLang(lang: HadithI18nLang): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      window.dispatchEvent(new CustomEvent(LANG_CHANGE_EVENT, { detail: lang }));
    }
  } catch {
    // ignore storage errors
  }
}

export function subscribeHadithLang(listener: (lang: HadithI18nLang) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<HadithI18nLang>;
    if (isHadithI18nLang(custom.detail)) {
      listener(custom.detail);
    }
  };
  window.addEventListener(LANG_CHANGE_EVENT, handler);
  return () => window.removeEventListener(LANG_CHANGE_EVENT, handler);
}

const packMemoryCache = new Map<string, Map<string, HadithPackItem>>();

const defaultFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

export async function fetchHadithEditions(
  lang?: HadithI18nLang,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = defaultFetch
): Promise<{ ok: boolean; editions: HadithI18nEdition[] }> {
  const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
  const resp = await fetchImpl(resolveHadithApiUrl(`/api/tadabbur/hadith/editions${qs}`), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  const ct = resp.headers.get('content-type') || '';
  if (!resp.ok || !ct.includes('application/json')) {
    throw new Error(`Hadith editions request failed (${resp.status})`);
  }
  const data = (await resp.json()) as { ok?: boolean; editions?: HadithI18nEdition[] };
  return {
    ok: Boolean(data?.ok),
    editions: Array.isArray(data?.editions) ? data.editions : [],
  };
}

export async function fetchCanonicalHadithTranslation(
  bookSlug: string,
  hadithNumber: string,
  lang: HadithI18nLang,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = defaultFetch
): Promise<CanonicalTranslationRecord | null> {
  const canonicalId = buildCanonicalPackId(bookSlug, hadithNumber);
  const resp = await fetchImpl(
    resolveHadithApiUrl(
      `/api/tadabbur/hadith/canonical/${encodeURIComponent(canonicalId)}?lang=${encodeURIComponent(lang)}`
    ),
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    }
  );
  if (resp.status === 404) return null;
  const ct = resp.headers.get('content-type') || '';
  if (!resp.ok || !ct.includes('application/json')) {
    throw new Error(`Canonical Hadith translation failed (${resp.status})`);
  }
  const data = (await resp.json()) as CanonicalHadithResponse;
  if (!data?.ok || !Array.isArray(data.translations)) return null;
  const exact = data.translations.find((t) => t.lang === lang && Boolean(t.text?.trim()));
  return exact ?? null;
}

export async function fetchHadithPackByNumber(
  lang: HadithI18nLang,
  bookSlug: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = defaultFetch
): Promise<Map<string, HadithPackItem> | null> {
  const packBook = toPackBookSlug(bookSlug);
  const cacheKey = `${lang}:${packBook}`;
  const cached = packMemoryCache.get(cacheKey);
  if (cached) return cached;

  const candidates = buildHadithPackCandidateUrls(lang, packBook);
  for (const candidate of candidates) {
    try {
      const resp = await fetchImpl(candidate.url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!resp.ok) continue;
      const ct = resp.headers.get('content-type') || '';
      if (ct && !ct.includes('json') && !ct.includes('text/plain')) continue;

      const data = (await resp.json()) as HadithPackResponse & {
        hadiths?: Array<HadithPackItem & { hadithnumber?: string | number }>;
      };

      if (candidate.format === 'taffarus') {
        if (
          (data.book_slug && toPackBookSlug(data.book_slug) !== packBook) ||
          (data.lang && data.lang !== lang)
        ) {
          continue;
        }
      }

      const items = Array.isArray(data.hadiths)
        ? data.hadiths
        : Array.isArray(data.entries)
          ? data.entries
          : [];

      const byNum = new Map<string, HadithPackItem>();
      const editionId = data.edition_id || data.edition_slug || candidate.editionId;

      for (const rawItem of items) {
        if (!rawItem) continue;
        const item = rawItem as HadithPackItem & { hadithnumber?: string | number };
        const rawNum = item.hadith_number ?? item.hadithnumber;
        if (rawNum === undefined || rawNum === null) continue;
        const number = String(rawNum).trim();
        if (!number) continue;

        const canonical = buildCanonicalPackId(bookSlug, number);
        if (item.canonical_id && item.canonical_id.replace(/^hadith:/, '') !== canonical) {
          continue;
        }

        const key = number.toLowerCase();
        if (byNum.has(key)) continue;

        const text = String(item.text_display ?? item.text ?? '').trim();
        if (!text) continue;

        byNum.set(key, {
          ...item,
          hadith_number: number,
          text,
          edition_id: editionId,
        });
      }

      if (byNum.size > 0) {
        packMemoryCache.set(cacheKey, byNum);
        return byNum;
      }
    } catch {
      if (signal?.aborted) return null;
      // Try next candidate cleanly
    }
  }

  return null;
}
