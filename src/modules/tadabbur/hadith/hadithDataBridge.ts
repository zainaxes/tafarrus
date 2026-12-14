/**
 * Taffarus Tadabbur — Unified Real Ahadith Data Bridge (Phase 4)
 *
 * Strictly serves real Sihah Sittah collections with zero synthetic placeholders:
 *  1. Live Cloudflare Worker `/api/tadabbur/hadith/*`
 *  2. Pinned canonical Sihah Sittah JSON corpus (`loadHadithBook` in `realCorpusService.ts`,
 *     full chapters & thousands of narrations for all 6 collections)
 *  3. Verified offline Sahihayn fallback (`hadithFallbackCatalog.ts`)
 *
 * Also overlays verified multilingual packs (`fetchHadithPackByNumber`) for the active
 * Phase 2 language without ever invoking live AI translation.
 */

import type { TadabburLanguageCode } from '../language/tadabburLanguageRegistry';
import { loadHadithBook, type LoadedHadithBook } from '../realCorpusService';
import {
  FALLBACK_HADITH_ENTRIES,
  getFallbackBookChapters,
  getFallbackChapterEntries,
} from './hadithFallbackCatalog';
import {
  fetchHadithPackByNumber,
  isHadithI18nLang,
  type HadithPackItem,
} from './hadithI18nService';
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
  source: 'worker_api' | 'pinned_corpus' | 'offline_fallback';
}

const bookDataCache = new Map<string, LoadedClassicalHadithBookData>();
const chapterEntriesCache = new Map<string, HadithEntry[]>();

// Index fallback Urdu/English enrichments by canonical `${bookSlug}:${hadithNumber}`
const fallbackByCanonicalKey = new Map<string, HadithEntry>();
for (const entry of FALLBACK_HADITH_ENTRIES) {
  fallbackByCanonicalKey.set(`${entry.book_slug}:${entry.hadith_number}`, entry);
}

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
    const fb = fallbackByCanonicalKey.get(`${def.slug}:${numStr}`);

    return {
      id: `${def.slug}:${numStr}`,
      book_slug: def.slug,
      book_title_en: def.titleEn,
      book_title_ur: def.titleUr,
      book_title_ar: def.titleAr,
      chapter_id: `${def.slug}-ch-${chIdNum}`,
      chapter_number: chIdNum > 0 ? chIdNum : 1,
      chapter_title_en: chMeta?.en || fb?.chapter_title_en || null,
      chapter_title_ur: fb?.chapter_title_ur || null,
      chapter_title_ar: chMeta?.ar || fb?.chapter_title_ar || null,
      hadith_number: numStr,
      hadith_number_int: numInt,
      narrator_en: h.englishNarrator || fb?.narrator_en || null,
      narrator_ur: fb?.narrator_ur || null,
      text_arabic: h.arabic || fb?.text_arabic || '',
      text_english: h.englishText || fb?.text_english || null,
      text_urdu: fb?.text_urdu || null,
      classical_grade: fb?.classical_grade ?? def.defaultGrade,
      classical_grader: fb?.classical_grader ?? def.defaultGrader,
      portion_tag: fb?.portion_tag ?? null,
      topic_slug: fb?.topic_slug ?? null,
      is_featured: fb?.is_featured ?? false,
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
      `/api/tadabbur/hadith/book/${encodeURIComponent(def.slug)}/chapters`,
      { headers: { Accept: 'application/json' } }
    );
    const ct = resp.headers.get('content-type') || '';
    if (resp.ok && ct.includes('application/json')) {
      const data = (await resp.json()) as HadithBookChaptersResponse;
      if (data?.ok && Array.isArray(data.chapters) && data.chapters.length >= 1) {
        const chapters = computeChaptersWithRanges(data.chapters, []);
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
  } catch {
    // Fall through cleanly to offline Sahihayn catalog
  }

  // 3. Verified offline Sahihayn catalog fallback
  const fbChapters = getFallbackBookChapters(def.slug);
  const fbEntries = FALLBACK_HADITH_ENTRIES.filter((e) => e.book_slug === def.slug);
  const fallbackData: LoadedClassicalHadithBookData = {
    bookSlug: def.slug,
    chapters: computeChaptersWithRanges(fbChapters?.chapters ?? [], fbEntries),
    entries: fbEntries,
    source: 'offline_fallback',
  };
  bookDataCache.set(def.slug, fallbackData);
  return fallbackData;
}

/**
 * Loads all narrations for a canonical chapter, overlaying localized pack translations if available.
 */
export async function loadClassicalChapterEntries(args: {
  bookSlug: string;
  chapterId: string;
  language: TadabburLanguageCode;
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
    ) ?? bookData.chapters[0] ?? null;

  const cacheKey = `${def.slug}:${chapter?.id ?? args.chapterId}`;
  let entries = chapterEntriesCache.get(cacheKey) ?? null;

  if (!entries) {
    if (bookData.source === 'worker_api' && chapter) {
      try {
        const resp = await fetch(
          `/api/tadabbur/hadith/book/${encodeURIComponent(def.slug)}/chapter/${encodeURIComponent(chapter.id)}?page=1&limit=100`,
          { headers: { Accept: 'application/json' } }
        );
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.includes('application/json')) {
          const data = (await resp.json()) as HadithChapterEntriesResponse;
          if (data?.ok && Array.isArray(data.results) && data.results.length > 0) {
            entries = data.results;
          }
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

    if (!entries && chapter) {
      const fb = getFallbackChapterEntries(def.slug, chapter.id, 1, 100);
      entries = fb?.results ?? [];
    }

    entries = entries ?? [];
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

  const fbMatch = FALLBACK_HADITH_ENTRIES.find(
    (e) =>
      e.book_slug === def.slug &&
      (e.hadith_number === cleanNum || String(e.hadith_number_int) === cleanNum)
  );
  if (fbMatch?.chapter_id) {
    return {
      bookSlug: def.slug,
      chapterId: fbMatch.chapter_id,
      hadithNumber: fbMatch.hadith_number,
    };
  }

  // Check chapter ranges to find the canonical chapter containing this Hadith number
  const numInt = Number.parseInt(cleanNum, 10);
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

  return {
    bookSlug: def.slug,
    chapterId: bookData.chapters[0]?.id ?? `${def.slug}-ch-1`,
    hadithNumber: cleanNum,
  };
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

  // Gather local chapters & entries from cached books + fallback entries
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
    for (const e of FALLBACK_HADITH_ENTRIES) {
      if (!entryMap.has(e.id)) entryMap.set(e.id, e);
    }
    chaptersPool = Array.from(chMap.values());
    entriesPool = Array.from(entryMap.values());
  } else {
    const seen = new Set(entriesPool.map((e) => e.id));
    const augmented = [...entriesPool];
    for (const e of FALLBACK_HADITH_ENTRIES) {
      if (e.book_slug === def.slug && !seen.has(e.id)) {
        augmented.push(e);
      }
    }
    entriesPool = augmented;
  }

  const localResult = searchHadithIndexLocal({
    query: cleanQuery,
    scope: args.scope,
    activeBookSlug: def.slug,
    chapters: chaptersPool,
    entries: entriesPool,
    maxHadithMatches: 60,
  });

  // Also try live Worker search endpoint for cross-book coverage when available
  try {
    const params = new URLSearchParams({ q: cleanQuery, limit: '40' });
    if (args.scope === 'active_book') {
      params.set('book_slug', def.slug);
    }
    const resp = await fetch(`/api/tadabbur/hadith/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const ct = resp.headers.get('content-type') || '';
    if (resp.ok && ct.includes('application/json')) {
      const data = (await resp.json()) as HadithSearchResponse;
      if (data?.ok && Array.isArray(data.results) && data.results.length > 0) {
        const merged = new Map<string, HadithEntry>();
        for (const r of data.results) merged.set(r.id, r);
        for (const r of localResult.hadithMatches) {
          if (!merged.has(r.id)) merged.set(r.id, r);
        }
        return {
          chapterMatches: localResult.chapterMatches,
          hadithMatches: Array.from(merged.values()).slice(0, 60),
        };
      }
    }
  } catch {
    // Local real-corpus search already succeeded
  }

  return localResult;
}

/**
 * Resolves the best verified translation string for a Hadith in the user's Phase 2 language.
 * Never uses live AI translation; cleanly marks `isFallback` when another language is displayed.
 */
export function resolveHadithTranslationForLanguage(args: {
  entry: HadithEntry;
  language: TadabburLanguageCode;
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
    if (entry.text_english && entry.text_english.trim()) {
      return {
        text: entry.text_english.trim(),
        narrator: entry.narrator_en,
        isFallback: true,
      };
    }
  }

  if (entry.text_english && entry.text_english.trim()) {
    return {
      text: entry.text_english.trim(),
      narrator: entry.narrator_en,
      isFallback: language !== 'en',
    };
  }

  if (entry.text_urdu && entry.text_urdu.trim()) {
    return {
      text: entry.text_urdu.trim(),
      narrator: entry.narrator_ur,
      isFallback: true,
    };
  }

  return {
    text: '',
    narrator: null,
    isFallback: true,
  };
}
