/**
 * Taffarus Tadabbur — Pure Subpath-Agnostic Route Parser
 *
 * Zero DOM / React / React-Native dependencies so Node unit tests and standalone
 * builds can import routing helpers cleanly.
 */

import type { VaultType } from '../vaults/types';

export type TadabburHubRoute =
  | { kind: 'hub' }
  | {
      kind: 'quran';
      surah?: number;
      ayah?: number;
      page?: number;
      fromReminder?: boolean;
      fromIdentify?: boolean;
      translation?: string;
      reciter?: string;
      autoplay?: boolean;
    }
  | { kind: 'hadith'; bookSlug?: string; hadithNumber?: string; returnTo?: string }
  | { kind: 'hadith_book'; bookSlug: string }
  | { kind: 'hadith_chapter'; bookSlug: string; chapterId: string }
  | { kind: 'masail'; maslaId?: string; focusMaslaId?: string }
  | {
      kind: 'masail_pdf';
      pdfId: string;
      page: number;
      endPage?: number;
      bboxRaw?: string;
      overflowBboxRaw?: string;
      maslaId?: string;
      printedPage?: string;
      bookTitle?: string;
      r2Key?: string;
      returnTo?: string;
    }
  | { kind: 'saved'; vaultType: VaultType }
  | {
      kind: 'ibadah';
      subPath?: string;
      sectionType?: 'guide' | 'dua_category';
      sectionId?: string;
      focusItemId?: string;
    }
  | { kind: 'names'; subPath?: string; categorySlug?: string }
  | { kind: 'books'; subject?: string; bookSlug?: string }
  | { kind: 'halal_scanner'; subPath?: string }
  | { kind: 'engine_test'; mode?: 'index' | 'reader' };

const VALID_VAULTS = new Set<VaultType>(['quran', 'hadith', 'masail']);

const HADITH_BOOK_ALIASES: Record<string, string> = {
  bukhari: 'sahih-bukhari',
  'sahih-bukhari': 'sahih-bukhari',
  muslim: 'sahih-muslim',
  'sahih-muslim': 'sahih-muslim',
  abudawud: 'sunan-abi-dawud',
  'abu-dawud': 'sunan-abi-dawud',
  'abi-dawud': 'sunan-abi-dawud',
  'sunan-abi-dawud': 'sunan-abi-dawud',
  tirmidhi: 'jami-tirmidhi',
  'jami-tirmidhi': 'jami-tirmidhi',
  nasai: 'sunan-nasai',
  'sunan-nasai': 'sunan-nasai',
  ibnmajah: 'sunan-ibn-majah',
  'ibn-majah': 'sunan-ibn-majah',
  'sunan-ibn-majah': 'sunan-ibn-majah',
};

function normalizeClientHadithBookSlug(raw?: string): string | undefined {
  if (!raw) return undefined;
  const decoded = decodeURIComponent(raw).trim();
  const key = decoded.toLowerCase();
  return HADITH_BOOK_ALIASES[key] ?? decoded;
}

/**
 * Joins a subpath-agnostic `basePath` (e.g. `"/tadabbur"` or `"/"`) with a relative
 * Tadabbur route (e.g. `"/quran/2/142"`, `"/saved/quran"`, or `"/"`).
 */
export function joinTadabburPath(basePath: string, relativePath: string): string {
  const cleanBase =
    !basePath || basePath === '/' ? '' : `/${basePath.replace(/^\/+|\/+$/g, '')}`;
  const [rawPath, rawQuery] = (relativePath || '/').split('?');
  const cleanRel = rawPath.replace(/^\/+|\/+$/g, '');
  const joined = cleanRel ? `${cleanBase}/${cleanRel}` : cleanBase || '/';
  return rawQuery ? `${joined}?${rawQuery}` : joined;
}

/**
 * Pure parser for all Tadabbur Hub & pillar routes.
 */
export function parseTadabburHubRoute(subPath: string, search = ''): TadabburHubRoute {
  const [rawPath, inlineQuery = ''] = (subPath || '/').split('?');
  const queryString = inlineQuery || (search ? search.replace(/^\?/, '') : '');

  let page: number | undefined;
  let fromReminder = false;
  let fromIdentify = false;
  let params: URLSearchParams | null = null;

  if (queryString) {
    try {
      params = new URLSearchParams(queryString);
      const rawPage = params.get('page');
      if (rawPage) {
        const parsedPage = Number.parseInt(rawPage, 10);
        if (Number.isInteger(parsedPage) && parsedPage >= 1) page = parsedPage;
      }
      fromReminder = params.get('from') === 'reminder';
      fromIdentify = params.get('from') === 'identify';
    } catch {
      // ignore malformed query strings
    }
  }

  const clean = (rawPath || '/').replace(/^\/+|\/+$/g, '');
  if (!clean) {
    return { kind: 'hub' };
  }

  const parts = clean.split('/').filter(Boolean);
  const head = (parts[0] || '').toLowerCase();

  if (head === '_engine-test') {
    const rawMode = (params?.get('mode') || parts[1] || '').toLowerCase();
    return {
      kind: 'engine_test',
      mode: rawMode === 'reader' ? 'reader' : rawMode === 'index' ? 'index' : undefined,
    };
  }

  if (head === 'saved') {
    const rawVault = (parts[1] || 'quran').toLowerCase();
    const candidate = (rawVault === 'fiqh' ? 'masail' : rawVault) as VaultType;
    return {
      kind: 'saved',
      vaultType: VALID_VAULTS.has(candidate) ? candidate : 'quran',
    };
  }

  if (head === 'ibadah') {
    const rest = parts.slice(1).join('/');
    const seg1 = (parts[1] || '').toLowerCase();
    const seg2 = parts[2] ? decodeURIComponent(parts[2]) : undefined;
    const focusItemId = params?.get('item') || undefined;
    if ((seg1 === 'guide' || seg1 === 'guides') && seg2) {
      return {
        kind: 'ibadah',
        subPath: rest,
        sectionType: 'guide',
        sectionId: seg2,
        ...(focusItemId ? { focusItemId } : {}),
      };
    }
    if ((seg1 === 'dua' || seg1 === 'duas' || seg1 === 'dua_category') && seg2) {
      return {
        kind: 'ibadah',
        subPath: rest,
        sectionType: 'dua_category',
        sectionId: seg2,
        ...(focusItemId ? { focusItemId } : {}),
      };
    }
    return rest ? { kind: 'ibadah', subPath: rest } : { kind: 'ibadah' };
  }

  if (head === 'names' || head === 'baby-names') {
    const rest = parts.slice(1).join('/');
    const categorySlug = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    if (categorySlug) {
      return { kind: 'names', subPath: rest, categorySlug };
    }
    return rest ? { kind: 'names', subPath: rest } : { kind: 'names' };
  }

  if (head === 'books' || head === 'book') {
    if (parts[1]?.toLowerCase() === 'subject' && parts[2]) {
      return { kind: 'books', subject: decodeURIComponent(parts[2]) };
    }
    if (parts[1]) {
      return { kind: 'books', bookSlug: decodeURIComponent(parts[1]) };
    }
    return { kind: 'books' };
  }

  if (head === 'halal-scanner' || head === 'scanner' || head === 'halal') {
    const rest = parts.slice(1).join('/');
    return rest ? { kind: 'halal_scanner', subPath: rest } : { kind: 'halal_scanner' };
  }

  if (head === 'hadith' || head === 'ahadith') {
    if ((parts[1] || '').toLowerCase() === 'book' && parts[2]) {
      const bookSlug = normalizeClientHadithBookSlug(parts[2])!;
      if ((parts[3] || '').toLowerCase() === 'chapter' && parts[4]) {
        return {
          kind: 'hadith_chapter',
          bookSlug,
          chapterId: decodeURIComponent(parts[4]),
        };
      }
      return {
        kind: 'hadith_book',
        bookSlug,
      };
    }

    const returnTo = params?.get('returnTo') || undefined;
    const base: { kind: 'hadith'; bookSlug?: string; hadithNumber?: string; returnTo?: string } = {
      kind: 'hadith',
      bookSlug: normalizeClientHadithBookSlug(parts[1]),
      hadithNumber: parts[2] ? decodeURIComponent(parts[2]) : undefined,
    };
    if (returnTo) base.returnTo = returnTo;
    return base;
  }

  if (head === 'fiqh' || head === 'masail') {
    if ((parts[1] || '').toLowerCase() === 'book' && parts[2]) {
      const rawEndPage = params?.get('endPage');
      const parsedEndPage = rawEndPage ? Number.parseInt(rawEndPage, 10) : undefined;
      return {
        kind: 'masail_pdf',
        pdfId: decodeURIComponent(parts[2]),
        page: page ?? 1,
        endPage:
          parsedEndPage && Number.isInteger(parsedEndPage) && parsedEndPage >= 1
            ? parsedEndPage
            : undefined,
        bboxRaw: params?.get('bbox') || undefined,
        overflowBboxRaw: params?.get('overflowBbox') || undefined,
        maslaId: params?.get('maslaId') || undefined,
        printedPage: params?.get('printedPage') || undefined,
        bookTitle: params?.get('bookTitle') || undefined,
        r2Key: params?.get('r2Key') || undefined,
        returnTo: params?.get('returnTo') || undefined,
      };
    }

    const seg1 = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    const seg2 = parts[2] ? decodeURIComponent(parts[2]) : undefined;
    const focusParam = params?.get('masla') || seg2 || undefined;
    return {
      kind: 'masail',
      maslaId: seg1,
      ...(focusParam ? { focusMaslaId: focusParam } : {}),
    };
  }

  if (head === 'guide') {
    return { kind: 'hub' };
  }

  if (head === 'quran') {
    const s = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
    const a = parts[2] ? Number.parseInt(parts[2], 10) : undefined;
    const translation = params?.get('translation') || undefined;
    const reciter = params?.get('reciter') || undefined;
    const autoplay = params?.get('autoplay') === '1';
    return {
      kind: 'quran',
      surah: s && Number.isInteger(s) && s >= 1 && s <= 114 ? s : undefined,
      ayah: a && Number.isInteger(a) && a >= 1 ? a : undefined,
      page,
      fromReminder,
      ...(fromIdentify ? { fromIdentify: true } : {}),
      ...(translation ? { translation } : {}),
      ...(reciter ? { reciter } : {}),
      ...(autoplay ? { autoplay: true } : {}),
    };
  }

  // Legacy, 20-hour reminder & Identify deep-links: /tadabbur/2/142?from=identify
  const surahNum = Number.parseInt(parts[0], 10);
  const ayahNum = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
  if (Number.isInteger(surahNum) && surahNum >= 1 && surahNum <= 114) {
    return {
      kind: 'quran',
      surah: surahNum,
      ayah: ayahNum && Number.isInteger(ayahNum) && ayahNum >= 1 ? ayahNum : undefined,
      page,
      fromReminder,
      ...(fromIdentify ? { fromIdentify: true } : {}),
    };
  }

  return { kind: 'hub' };
}
