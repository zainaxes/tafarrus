/**
 * Taffarus Tadabbur — Unified Real Ahadith Data Bridge (Phase 4)
 *
 * Strictly serves real Sihah Sittah collections with zero synthetic placeholders:
 *  1. Live Cloudflare Worker `/api/tadabbur/hadith/*`
 *  2. Pinned canonical Sihah Sittah JSON corpus (`loadHadithBook` in `realCorpusService.ts`,
 *     full chapters & thousands of narrations for all 6 collections)
 *  Errors remain retryable when neither the API nor a pinned book is available.
 *
 * Also overlays verified multilingual packs (`fetchHadithPackByNumber`) for the active
 * Phase 2 language without ever invoking live AI translation.
 */

import { needsBukhariRepair, sectionEntries, sectionIndex, UNASSIGNED, unassignedNumbers, usesFirstChapter } from './bukhariSections';
import { cleanHadithChapterTitle, resolveVerifiedChapterTitleAr } from './hadithTypography';
import type { TadabburLanguageCode } from '../language/tadabburLanguageRegistry';
import { loadHadithBook, type LoadedHadithBook } from '../realCorpusService';
import {
  fetchHadithPackByNumber,
  isHadithI18nLang,
  type HadithI18nLang,
  type HadithPackItem,
} from './hadithI18nService';
import { resolveHadithApiUrl } from './hadithLocalization';
import type {
  HadithBookChaptersResponse,
  HadithChapter,
  HadithChapterEntriesResponse,
  HadithEntry,
  HadithSearchResponse,
} from './types';
import {
  CANONICAL_HADITH_BOOKS,
  computeChaptersWithRanges,
  resolveCanonicalHadithBook,
  searchHadithIndexLocal,
  type ChapterWithRange,
  type HadithSearchOutput,
  type HadithSearchScope,
} from '../phase4FlagshipLogic';

export interface LoadedClassicalHadithBookData {
  bookSlug: string;
  chapters: ChapterWithRange[];
  entries: HadithEntry[];
  source: 'worker_api' | 'pinned_corpus';
}

const bookDataCache = new Map<string, LoadedClassicalHadithBookData>();
const chapterEntriesCache = new Map<string, HadithEntry[]>();

function convertPinnedCorpusToCanonical(
  bookSlug: string,
  loaded: LoadedHadithBook
): LoadedClassicalHadithBookData {
  const def = resolveCanonicalHadithBook(bookSlug);

  // Build lookup of chapters by numeric id
  const chapterMetaById = new Map<number, { en: string; ar: string }>();
  const rawChapters: HadithChapter[] = loaded.chapters
    .filter((c) => c.id >= 0 && (c.english || c.arabic))
    .map((c, idx) => {
      const chNum = c.id > 0 ? c.id : idx + 1;
      const titleEn = c.english || `Chapter ${chNum}`;
      const titleAr = c.arabic || null;
      chapterMetaById.set(c.id, { en: titleEn, ar: c.arabic || '' });
      return {
        id: `${def.slug}-ch-${c.id}`,
        book_slug: def.slug,
        chapter_number: chNum,
        title_en: titleEn,
        title_ur: null,
        title_ar: titleAr,
        hadith_count: 0,
      };
    });

  const countByChapterId = new Map<number, number>();
  const entries: HadithEntry[] = loaded.hadiths.map((h) => {
    const chIdNum = h.chapterId;
    countByChapterId.set(chIdNum, (countByChapterId.get(chIdNum) ?? 0) + 1);
    const numInt = h.idInBook > 0 ? h.idInBook : h.id;
    const numStr = String(numInt);
    const chMeta = chapterMetaById.get(chIdNum);

    return {
      id: `${def.slug}:${numStr}`,
      book_slug: def.slug,
      book_title_en: def.titleEn,
      book_title_ur: def.titleUr,
      book_title_ar: def.titleAr,
      chapter_id: `${def.slug}-ch-${chIdNum}`,
      chapter_number: chIdNum > 0 ? chIdNum : 1,
      chapter_title_en: chMeta?.en || null,
      chapter_title_ur: null,
      chapter_title_ar: chMeta?.ar || null,
      hadith_number: numStr,
      hadith_number_int: numInt,
      narrator_en: h.englishNarrator || null,
      narrator_ur: null,
      text_arabic: h.arabic || '',
      text_english: h.englishText || null,
      text_urdu: null,
      classical_grade: null,
      classical_grader: null,
      portion_tag: null,
      topic_slug: null,
      is_featured: false,
      arabic_sha256: null,
      verification_status: 'published',
      updated_at: 1765300000,
    };
  });

  // Update exact chapter counts & keep chapters that have narrations
  const populatedChapters = rawChapters
    .map((ch) => {
      const idNum = Number(ch.id.split('-ch-')[1]);
      return {
        ...ch,
        hadith_count: countByChapterId.get(idNum) ?? 0,
      };
    })
    .filter((ch) => ch.hadith_count > 0);

  const chaptersWithRanges = computeChaptersWithRanges(populatedChapters, entries);

  return {
    bookSlug: def.slug,
    chapters: chaptersWithRanges,
    entries,
    source: 'pinned_corpus',
  };
}

/**
 * Loads all real canonical chapters (and entries when available) for a Sihah Sittah book.
 */
export async function loadClassicalHadithBook(
  rawBookSlug: string
): Promise<LoadedClassicalHadithBookData> {
  const def = resolveCanonicalHadithBook(rawBookSlug);
  const cached = bookDataCache.get(def.slug);
  if (cached) return cached;

  // 1. Try live Cloudflare Worker endpoint first
  try {
    const resp = await fetch(
      resolveHadithApiUrl(`/api/tadabbur/hadith/book/${encodeURIComponent(def.slug)}/chapters`),
      { headers: { Accept: 'application/json' } }
    );
    const ct = resp.headers.get('content-type') || '';
    if (resp.ok && ct.includes('application/json')) {
      const data = (await resp.json()) as HadithBookChaptersResponse;
      if (data?.ok && Array.isArray(data.chapters) && data.chapters.length >= 1) {
        const cleaned = data.chapters.map(ch => ({
          ...ch,
          title_en: cleanHadithChapterTitle(ch.title_en),
          title_ar: resolveVerifiedChapterTitleAr(def.slug, ch.chapter_number, ch.title_ar),
          title_ur: ch.title_ur === ch.title_en ? null : ch.title_ur,
        }));
        // Counts alone cannot establish continuous numbering.
        const chapters = needsBukhariRepair(cleaned) ? sectionIndex(cleaned)
          : cleaned.map(ch => ({ ...ch, rangeStart: null, rangeEnd: null }));
        const result: LoadedClassicalHadithBookData = {
          bookSlug: def.slug,
          chapters,
          entries: [],
          source: 'worker_api',
        };
        bookDataCache.set(def.slug, result);
        return result;
      }
    }
  } catch {
    // Fall through cleanly to pinned canonical Sihah Sittah corpus
  }

  // 2. Load full authentic canonical Sihah Sittah book (all chapters & all narrations)
  try {
    const loaded = await loadHadithBook(def.packSlug);
    if (loaded && loaded.chapters.length > 0 && loaded.hadiths.length > 0) {
      const result = convertPinnedCorpusToCanonical(def.slug, loaded);
      bookDataCache.set(def.slug, result);
      return result;
    }
  } catch (error) {
    console.warn('[hadith]', { operation: 'load-pinned', cause: error instanceof Error ? error.name : 'unknown' });
  }
  throw new Error('This Hadith collection is unavailable. Retry when connected.');
}

// Share the first source chapter across corrected sections. Never cache
// partial pages or failed downloads.
const overflowRequests = new Map<string, Promise<HadithEntry[]>>();

function loadChapterRows(slug: string, id: string): Promise<HadithEntry[]> {
  if (id !== 'sahih-bukhari-ch-1') return fetchChapterRows(slug, id);
  const cached = overflowRequests.get(id);
  if (cached) return cached;
  const request = fetchChapterRows(slug, id).catch(error => {
    overflowRequests.delete(id);
    throw error;
  });
  overflowRequests.set(id, request);
  return request;
}

async function fetchChapterRows(slug: string, id: string): Promise<HadithEntry[]> {
  const rows: HadithEntry[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const response = await fetch(
      resolveHadithApiUrl(
        `/api/tadabbur/hadith/book/${encodeURIComponent(slug)}/chapter/${encodeURIComponent(id)}?page=${page}&limit=100`
      ),
      { headers: { Accept: 'application/json' } }
    );
    if (!response.ok) throw new Error('Could not load the chapter.');
    const data = await response.json() as HadithChapterEntriesResponse;
    pages = Number(data.total_pages || 1);
    if (!data.ok || !Array.isArray(data.results) || !data.results.length ||
        !Number.isInteger(pages) || pages < page || pages > 20) {
      throw new Error('Incomplete chapter.');
    }
    rows.push(...data.results);
  }
  return rows;
}

/**
 * Loads all narrations for a canonical chapter, overlaying localized pack translations if available.
 */
export async function loadClassicalChapterEntries(args: {
  bookSlug: string;
  chapterId: string;
  language: TadabburLanguageCode | HadithI18nLang;
}): Promise<{
  chapter: ChapterWithRange | null;
  entries: HadithEntry[];
  localizedPack: Map<string, HadithPackItem> | null;
}> {
  const def = resolveCanonicalHadithBook(args.bookSlug);
  const bookData = await loadClassicalHadithBook(def.slug);

  const chapter =
    bookData.chapters.find(
      (ch) =>
        ch.id === args.chapterId ||
        String(ch.chapter_number) === String(args.chapterId)
    ) ?? null;
  if (!chapter) throw new Error('The selected Hadith chapter is unavailable.');

  const cacheKey = `${def.slug}:${chapter?.id ?? args.chapterId}`;
  let entries = chapterEntriesCache.get(cacheKey) ?? null;

  if (!entries) {
    if (bookData.source === 'worker_api' && chapter) {
      try {
        if (bookData.chapters.at(-1)?.id === UNASSIGNED) {
          const first = bookData.chapters[0].id;
          const [overflow, own] = await Promise.all([
            usesFirstChapter(chapter.chapter_number) ? loadChapterRows(def.slug, first) : Promise.resolve([]),
            chapter.id === first || chapter.id === UNASSIGNED
              ? Promise.resolve([]) : loadChapterRows(def.slug, chapter.id),
          ]);
          entries = sectionEntries(chapter, [...own, ...overflow]);
        } else {
          entries = await loadChapterRows(def.slug, chapter.id);
        }
      } catch {
        // Fallback to pinned corpus
      }
    }

    if (!entries && chapter) {
      const fromBook = bookData.entries.filter(
        (e) =>
          e.chapter_id === chapter.id ||
          (chapter.chapter_number > 0 && e.chapter_number === chapter.chapter_number)
      );
      if (fromBook.length > 0) {
        entries = fromBook;
      }
    }

    if (!entries && chapter) throw new Error('Could not load the selected chapter.');
    entries = (entries ?? [])
      .slice()
      .sort((a, b) => {
        const na = Number.parseFloat(String(a.hadith_number_int || a.hadith_number || 0));
        const nb = Number.parseFloat(String(b.hadith_number_int || b.hadith_number || 0));
        return (Number.isFinite(na) ? na : 0) - (Number.isFinite(nb) ? nb : 0);
      });
    if (entries.length > 0) {
      chapterEntriesCache.set(cacheKey, entries);
    }
  }

  // Attempt optional multilingual pack overlay for active Phase 2 language (ar, en, ur, tr)
  let localizedPack: Map<string, HadithPackItem> | null = null;
  if (isHadithI18nLang(args.language)) {
    try {
      localizedPack = await fetchHadithPackByNumber(args.language, def.slug);
    } catch {
      localizedPack = null;
    }
  }

  return {
    chapter,
    entries,
    localizedPack,
  };
}

/**
 * Resolves a single Hadith deep-link (e.g. `/tadabbur/hadith/sahih-bukhari/1`) to its
 * containing chapter so the classical reader opens the full chapter anchored to that Hadith.
 */
export async function resolveHadithAnchorTarget(
  rawBookSlug: string,
  hadithNumber: string
): Promise<{ bookSlug: string; chapterId: string; hadithNumber: string }> {
  const def = resolveCanonicalHadithBook(rawBookSlug);
  const cleanNum = String(hadithNumber || '').trim();
  const bookData = await loadClassicalHadithBook(def.slug);

  const matchInBook = bookData.entries.find(
    (e) => e.hadith_number === cleanNum || String(e.hadith_number_int) === cleanNum
  );
  if (matchInBook?.chapter_id) {
    return {
      bookSlug: def.slug,
      chapterId: matchInBook.chapter_id,
      hadithNumber: matchInBook.hadith_number,
    };
  }

  // Check chapter ranges to find the canonical chapter containing this Hadith number
  const numInt = Number(cleanNum);
  if (Number.isFinite(numInt) && numInt > 0) {
    const byRange = bookData.chapters.find(
      (ch) =>
        ch.rangeStart !== null &&
        ch.rangeEnd !== null &&
        numInt >= ch.rangeStart &&
        numInt <= ch.rangeEnd
    );
    if (byRange) {
      return {
        bookSlug: def.slug,
        chapterId: byRange.id,
        hadithNumber: cleanNum,
      };
    }
  }

  if (bookData.chapters.at(-1)?.id === UNASSIGNED && unassignedNumbers.includes(numInt)) {
    return { bookSlug: def.slug, chapterId: UNASSIGNED, hadithNumber: cleanNum };
  }
  const id = def.slug + ':' + cleanNum;
  const response = await fetch(
    resolveHadithApiUrl('/api/tadabbur/hadith/entry/' + encodeURIComponent(id))
  );
  if (response.ok) {
    const { entry } = await response.json();
    if (entry?.book_slug === def.slug && entry.hadith_number === cleanNum &&
        bookData.chapters.some(ch => ch.id === entry.chapter_id)) {
      return { bookSlug: def.slug, chapterId: entry.chapter_id, hadithNumber: cleanNum };
    }
  }
  throw new Error('Could not locate this narration.');
}

/**
 * Performs universal search across either the active book or all 6 Sihah Sittah books.
 */
export async function searchClassicalHadith(args: {
  query: string;
  scope: HadithSearchScope;
  activeBookSlug: string;
  activeBookData: LoadedClassicalHadithBookData | null;
}): Promise<HadithSearchOutput> {
  const def = resolveCanonicalHadithBook(args.activeBookSlug);
  const cleanQuery = String(args.query || '').trim();
  if (!cleanQuery) {
    return {
      chapterMatches: args.activeBookData?.chapters ?? [],
      hadithMatches: [],
    };
  }

  // Only search records loaded from a collection.
  let chaptersPool: ChapterWithRange[] = args.activeBookData?.chapters ?? [];
  let entriesPool: HadithEntry[] = args.activeBookData?.entries ?? [];

  if (args.scope === 'all_books') {
    const chMap = new Map<string, ChapterWithRange>();
    const entryMap = new Map<string, HadithEntry>();
    for (const b of CANONICAL_HADITH_BOOKS) {
      const cached = bookDataCache.get(b.slug);
      if (cached) {
        for (const ch of cached.chapters) chMap.set(ch.id, ch);
        for (const e of cached.entries) entryMap.set(e.id, e);
      }
    }
    chaptersPool = Array.from(chMap.values());
    entriesPool = Array.from(entryMap.values());
  }

  const localResult = searchHadithIndexLocal({
    query: cleanQuery,
    scope: args.scope,
    activeBookSlug: def.slug,
    chapters: chaptersPool,
    entries: entriesPool,
    maxHadithMatches: 60,
  });

  const pureNum = /^\d{1,5}$/.test(cleanQuery) ? Number.parseInt(cleanQuery, 10) : null;
  const merged = new Map<string, HadithEntry>();

  // Direct numeric Hadith lookup across all 6 canonical collections FIRST
  if (pureNum !== null) {
    const targetBooks = args.scope === 'all_books'
      ? CANONICAL_HADITH_BOOKS
      : [def];
    await Promise.all(
      targetBooks.map(async (b) => {
        try {
          const resp = await fetch(
            resolveHadithApiUrl(`/api/tadabbur/hadith/entry/${encodeURIComponent(`${b.slug}:${pureNum}`)}`),
            {
              headers: { Accept: 'application/json' },
            }
          );
          if (!resp.ok) return;
          const data = (await resp.json()) as { ok?: boolean; entry?: HadithEntry };
          if (data?.ok && data.entry?.id) {
            merged.set(data.entry.id, data.entry);
          }
        } catch {
          // Non-fatal fallback
        }
      })
    );
  }

  // Live Worker POST search endpoint (handles full-text Arabic, English, Urdu & citation queries)
  try {
    const body: Record<string, unknown> = { q: cleanQuery, limit: 40 };
    if (args.scope === 'active_book') {
      body.book_slug = def.slug;
    }
    const resp = await fetch(resolveHadithApiUrl('/api/tadabbur/hadith/search'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const ct = resp.headers.get('content-type') || '';
    if (resp.ok && ct.includes('application/json')) {
      const data = (await resp.json()) as HadithSearchResponse;
      if (data?.ok && Array.isArray(data.results)) {
        for (const r of data.results) {
          if (r?.id && !merged.has(r.id)) merged.set(r.id, r);
        }
      }
    }
  } catch {
    // Local real-corpus fallback handles offline gracefully
  }

  for (const r of localResult.hadithMatches) {
    if (!merged.has(r.id)) merged.set(r.id, r);
  }

  const chapterMatches = localResult.chapterMatches.map((ch) => ({
    ...ch,
    title_en: cleanHadithChapterTitle(ch.title_en),
    title_ar: resolveVerifiedChapterTitleAr(ch.book_slug, ch.chapter_number, ch.title_ar),
  }));

  if (merged.size > 0 || chapterMatches.length > 0) {
    return {
      chapterMatches,
      hadithMatches: Array.from(merged.values()).slice(0, 60),
    };
  }

  return localResult;
}

/**
 * Resolves the best verified translation string for a Hadith in the user's Phase 2 language.
 * Never uses live AI translation; cleanly marks `isFallback` when another language is displayed.
 */
export function resolveHadithTranslationForLanguage(args: {
  entry: HadithEntry;
  language: TadabburLanguageCode | HadithI18nLang;
  localizedPack?: Map<string, HadithPackItem> | null;
}): { text: string; narrator?: string | null; isFallback: boolean } {
  const { entry, language, localizedPack } = args;
  const packHit = localizedPack?.get(String(entry.hadith_number).trim().toLowerCase());
  if (packHit?.text && packHit.text.trim()) {
    return {
      text: packHit.text.trim(),
      narrator: packHit.narrator ?? (language === 'ur' ? entry.narrator_ur : entry.narrator_en),
      isFallback: false,
    };
  }

  if (language === 'ar') {
    return {
      text: entry.text_arabic,
      narrator: null,
      isFallback: false,
    };
  }

  if (language === 'ur') {
    if (entry.text_urdu && entry.text_urdu.trim()) {
      return {
        text: entry.text_urdu.trim(),
        narrator: entry.narrator_ur,
        isFallback: false,
      };
    }
  }

  if (language === 'en' && entry.text_english?.trim()) {
    return { text: entry.text_english.trim(), narrator: entry.narrator_en, isFallback: false };
  }

  return {
    text: '',
    narrator: null,
    isFallback: true,
  };
}
