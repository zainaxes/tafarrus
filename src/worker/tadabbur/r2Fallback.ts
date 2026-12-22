import { detectHadithCitation, sanitizeEntryId } from './searchUtils';
import {
  cleanMasailDisplayText,
  scoreMasailTextCorruption,
} from '../../modules/tadabbur/masail/masailScriptUtils';
import { FALLBACK_MASAIL_ENTRIES } from '../../modules/tadabbur/masail/masailFallbackCatalog';
import type {
  HadithEditionDto,
  HadithEntryDto,
  HadithTranslationDto,
  MasailEntryDto,
  R2BucketLike,
} from './types';

function sanitizeMasailEntryDto(item: MasailEntryDto): MasailEntryDto {
  const isUr = item.language === 'ur';
  return {
    ...item,
    title_en: cleanMasailDisplayText(item.title_en, 'en'),
    title_ur: item.title_ur ? cleanMasailDisplayText(item.title_ur, 'ur') : item.title_ur,
    short_answer_en: cleanMasailDisplayText(item.short_answer_en, 'en'),
    short_answer_ur: item.short_answer_ur
      ? cleanMasailDisplayText(item.short_answer_ur, 'ur')
      : item.short_answer_ur,
    verbatim_text: cleanMasailDisplayText(item.verbatim_text, isUr ? 'ur' : 'en'),
    conditions: Array.isArray(item.conditions)
      ? item.conditions.map((c) => (typeof c === 'string' ? cleanMasailDisplayText(c) : c))
      : [],
  };
}

function getCuratedFallbackDtos(): MasailEntryDto[] {
  return FALLBACK_MASAIL_ENTRIES.map((e) => ({
    ...e,
    book_title_en: e.book_title_en ?? null,
    book_title_ur: e.book_title_ur ?? null,
    book_author_en: e.book_author_en ?? null,
    book_author_ur: e.book_author_ur ?? null,
    book_priority: e.book_priority ?? 1,
    conditions: [...(e.conditions || [])],
    pdf_ref: { ...(e.pdf_ref || {}) } as Record<string, unknown>,
  }));
}

export const READER_TO_PACK_BOOK: Record<string, string> = {
  'sahih-bukhari': 'bukhari',
  'sahih-muslim': 'muslim',
  'sunan-abi-dawud': 'abudawud',
  'jami-tirmidhi': 'tirmidhi',
  'sunan-nasai': 'nasai',
  'sunan-ibn-majah': 'ibnmajah',
};

export const PACK_TO_READER_BOOK: Record<string, string> = Object.fromEntries(
  Object.entries(READER_TO_PACK_BOOK).map(([reader, pack]) => [pack, reader])
);

const SIHAH_BOOK_ORDER: readonly string[] = [
  'sahih-bukhari',
  'sahih-muslim',
  'sunan-abi-dawud',
  'jami-tirmidhi',
  'sunan-nasai',
  'sunan-ibn-majah',
];

const LANG_SORT_ORDER: Record<string, number> = {
  ar: 0,
  en: 1,
  ur: 2,
  tr: 3,
  bn: 4,
  ms: 5,
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 36;
const MAX_CACHEABLE_BYTES = 700 * 1024;
const r2JsonCache = new Map<string, { expiresAt: number; value: unknown }>();

export async function readR2Json<T>(
  bucket: R2BucketLike | undefined,
  key: string,
  cacheable = true
): Promise<T | null> {
  if (!bucket) return null;
  const now = Date.now();
  if (cacheable) {
    const cached = r2JsonCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value as T;
    }
  }

  try {
    const obj = await bucket.get(key);
    if (!obj) return null;
    const parsed = await obj.json<T>();
    if (cacheable && (typeof obj.size !== 'number' || obj.size <= MAX_CACHEABLE_BYTES)) {
      if (r2JsonCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = r2JsonCache.keys().next().value;
        if (oldestKey !== undefined) r2JsonCache.delete(oldestKey);
      }
      r2JsonCache.set(key, { expiresAt: now + CACHE_TTL_MS, value: parsed });
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeForMatch(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىیئے]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[ةہھۀ]/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/[«»"'“”’‘`()[\]{}،؛:,.!؟?\-–—_/\\|*<>~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(query: string): string[] {
  return normalizeForMatch(query)
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 12);
}

function scoreTextMatch(haystack: string, phrase: string, tokens: readonly string[]): number {
  if (!haystack) return 0;
  const normHay = normalizeForMatch(haystack);
  const normPhrase = normalizeForMatch(phrase);
  if (normPhrase.length >= 3 && normHay.includes(normPhrase)) return 100;
  if (tokens.length === 0) return 0;
  let hits = 0;
  for (const tok of tokens) {
    if (normHay.includes(tok)) hits += 1;
  }
  if (hits === tokens.length) return 60 + hits * 4;
  if (hits > 0 && tokens.length >= 2 && hits >= Math.ceil(tokens.length * 0.5)) {
    return hits * 10;
  }
  return tokens.length === 1 && hits === 1 ? 40 : 0;
}

export interface R2SihahBookMeta {
  slug: string;
  title_en: string;
  title_ur: string;
  title_ar: string;
  compiler_en: string;
  compiler_ur: string;
  collection_tier: 1 | 2;
  total_hadiths: number;
  cover_accent_color: string;
  display_order: number;
  is_published: boolean;
}

export interface R2SihahMetaPayload {
  books: R2SihahBookMeta[];
  featured_foundations: HadithEntryDto[];
}

export async function loadR2SihahMeta(
  bucket: R2BucketLike | undefined
): Promise<R2SihahMetaPayload | null> {
  return readR2Json<R2SihahMetaPayload>(bucket, 'tadabbur/hadith/sihah/meta.json', true);
}

export async function loadR2SihahChapters(
  bucket: R2BucketLike | undefined,
  bookSlug: string
): Promise<{ book: R2SihahBookMeta; chapters: Array<Record<string, unknown>> } | null> {
  return readR2Json(bucket, `tadabbur/hadith/sihah/${bookSlug}/chapters.json`, true);
}

export async function loadR2SihahChapterEntries(
  bucket: R2BucketLike | undefined,
  bookSlug: string,
  chapterId: string,
  page: number,
  limit: number
): Promise<{
  chapter: Record<string, unknown>;
  total: number;
  total_pages: number;
  results: HadithEntryDto[];
} | null> {
  const [chaptersData, items] = await Promise.all([
    loadR2SihahChapters(bucket, bookSlug),
    readR2Json<HadithEntryDto[]>(
      bucket,
      `tadabbur/hadith/sihah/${bookSlug}/ch/${chapterId}.json`,
      true
    ),
  ]);
  if (!chaptersData || !Array.isArray(items)) return null;
  const chapter = chaptersData.chapters.find((c) => String(c.id) === chapterId);
  if (!chapter) return null;

  const sorted = [...items].sort((a, b) => {
    const diff = Number(a.hadith_number_int || 0) - Number(b.hadith_number_int || 0);
    return diff !== 0 ? diff : String(a.hadith_number).localeCompare(String(b.hadith_number));
  });
  const total = sorted.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const offset = (page - 1) * limit;

  return {
    chapter,
    total,
    total_pages: totalPages,
    results: sorted.slice(offset, offset + limit),
  };
}

export async function loadR2SihahEntryById(
  bucket: R2BucketLike | undefined,
  rawId: string
): Promise<{
  entry: HadithEntryDto;
  prev: { id: string; book_slug: string; hadith_number: string; chapter_id: string | null; chapter_number: number | null } | null;
  next: { id: string; book_slug: string; hadith_number: string; chapter_id: string | null; chapter_number: number | null } | null;
} | null> {
  const colon = rawId.indexOf(':');
  if (colon <= 0) return null;
  const rawBook = rawId.slice(0, colon).trim().toLowerCase();
  const bookSlug = PACK_TO_READER_BOOK[rawBook] ?? rawBook;
  const numPart = rawId.slice(colon + 1).trim().toLowerCase();
  if (!SIHAH_BOOK_ORDER.includes(bookSlug) || !numPart) return null;

  const numberMap = await readR2Json<Record<string, number>>(
    bucket,
    `tadabbur/hadith/sihah/${bookSlug}/number_map.json`,
    true
  );
  if (!numberMap) return null;

  const bucketIdx = numberMap[numPart];
  if (typeof bucketIdx !== 'number') return null;

  const chunk = await readR2Json<HadithEntryDto[]>(
    bucket,
    `tadabbur/hadith/sihah/${bookSlug}/idx/${bucketIdx}.json`,
    false
  );
  if (!Array.isArray(chunk)) return null;

  const pos = chunk.findIndex(
    (e) =>
      String(e.id).toLowerCase() === `${bookSlug}:${numPart}` ||
      String(e.hadith_number).trim().toLowerCase() === numPart
  );
  if (pos === -1) return null;

  let prevItem: HadithEntryDto | null = pos > 0 ? chunk[pos - 1] : null;
  let nextItem: HadithEntryDto | null = pos + 1 < chunk.length ? chunk[pos + 1] : null;

  if (!prevItem && bucketIdx > 0) {
    const prevChunk = await readR2Json<HadithEntryDto[]>(
      bucket,
      `tadabbur/hadith/sihah/${bookSlug}/idx/${bucketIdx - 1}.json`,
      false
    );
    if (Array.isArray(prevChunk) && prevChunk.length > 0) {
      prevItem = prevChunk[prevChunk.length - 1];
    }
  }
  if (!nextItem) {
    const nextChunk = await readR2Json<HadithEntryDto[]>(
      bucket,
      `tadabbur/hadith/sihah/${bookSlug}/idx/${bucketIdx + 1}.json`,
      false
    );
    if (Array.isArray(nextChunk) && nextChunk.length > 0) {
      nextItem = nextChunk[0];
    }
  }

  const toNeighbor = (item: HadithEntryDto | null) =>
    item
      ? {
          id: item.id,
          book_slug: item.book_slug,
          hadith_number: item.hadith_number,
          chapter_id: item.chapter_id ?? null,
          chapter_number: typeof item.chapter_number === 'number' ? item.chapter_number : null,
        }
      : null;

  return {
    entry: chunk[pos],
    prev: toNeighbor(prevItem),
    next: toNeighbor(nextItem),
  };
}

export async function searchR2SihahEntries(
  bucket: R2BucketLike | undefined,
  opts: {
    query: string;
    bookSlug?: string;
    portionTag?: string;
    topicSlug?: string;
    limit: number;
    offset: number;
  }
): Promise<{ exactCitationMatched: boolean; results: HadithEntryDto[] }> {
  const { query, bookSlug, portionTag, topicSlug, limit, offset } = opts;

  const filterMatch = (e: HadithEntryDto) => {
    if (bookSlug && e.book_slug !== bookSlug) return false;
    if (portionTag && e.portion_tag !== portionTag) return false;
    if (topicSlug && e.topic_slug !== topicSlug) return false;
    return true;
  };

  if (!query) {
    if (topicSlug) {
      const items =
        (await readR2Json<HadithEntryDto[]>(
          bucket,
          `tadabbur/hadith/sihah/topic/${topicSlug}.json`,
          true
        )) ?? [];
      return {
        exactCitationMatched: false,
        results: items.filter(filterMatch).slice(offset, offset + limit),
      };
    }

    if (bookSlug && SIHAH_BOOK_ORDER.includes(bookSlug)) {
      const startBucket = Math.floor(offset / 500);
      const localOffset = offset % 500;
      const chunk0 =
        (await readR2Json<HadithEntryDto[]>(
          bucket,
          `tadabbur/hadith/sihah/${bookSlug}/idx/${startBucket}.json`,
          false
        )) ?? [];
      let combined = chunk0.filter(filterMatch);
      if (localOffset + limit > combined.length && chunk0.length === 500) {
        const chunk1 =
          (await readR2Json<HadithEntryDto[]>(
            bucket,
            `tadabbur/hadith/sihah/${bookSlug}/idx/${startBucket + 1}.json`,
            false
          )) ?? [];
        combined = combined.concat(chunk1.filter(filterMatch));
      }
      return {
        exactCitationMatched: false,
        results: combined.slice(localOffset, localOffset + limit),
      };
    }

    const meta = await loadR2SihahMeta(bucket);
    const metaPool = (meta?.featured_foundations ?? []).filter(filterMatch);
    if (metaPool.length >= offset + limit) {
      return { exactCitationMatched: false, results: metaPool.slice(offset, offset + limit) };
    }

    const fallbackChunk =
      (await readR2Json<HadithEntryDto[]>(
        bucket,
        'tadabbur/hadith/sihah/sahih-bukhari/idx/0.json',
        false
      )) ?? [];
    const seen = new Set(metaPool.map((e) => e.id));
    const merged = [...metaPool];
    for (const item of fallbackChunk) {
      if (!seen.has(item.id) && filterMatch(item)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return {
      exactCitationMatched: false,
      results: merged.slice(offset, offset + limit),
    };
  }

  const citation = detectHadithCitation(query);
  let exactItem: HadithEntryDto | null = null;
  if (citation && (!bookSlug || bookSlug === citation.book_slug)) {
    const resolved = await loadR2SihahEntryById(
      bucket,
      `${citation.book_slug}:${citation.hadith_number_int}`
    );
    if (resolved?.entry && filterMatch(resolved.entry)) {
      exactItem = resolved.entry;
    }
  }

  const phrase = query.toLowerCase();
  const tokens = tokenizeQuery(query);
  const scored: Array<{ entry: HadithEntryDto; score: number }> = [];
  const seenIds = new Set<string>();
  if (exactItem) {
    seenIds.add(exactItem.id);
  }

  const scoreItem = (item: HadithEntryDto) => {
    if (seenIds.has(item.id) || !filterMatch(item)) return;
    const textBlob = [
      item.hadith_number,
      item.book_title_en,
      item.chapter_title_en,
      item.chapter_title_ur,
      item.narrator_en,
      item.narrator_ur,
      item.text_english,
      item.text_urdu,
      item.text_arabic,
    ]
      .filter(Boolean)
      .join(' ');
    const s = scoreTextMatch(textBlob, phrase, tokens);
    if (s > 0) {
      seenIds.add(item.id);
      scored.push({ entry: item, score: s + (item.is_featured ? 5 : 0) });
    }
  };

  if (topicSlug) {
    const items =
      (await readR2Json<HadithEntryDto[]>(
        bucket,
        `tadabbur/hadith/sihah/topic/${topicSlug}.json`,
        true
      )) ?? [];
    items.forEach(scoreItem);
  } else {
    const targetBooks =
      bookSlug && SIHAH_BOOK_ORDER.includes(bookSlug) ? [bookSlug] : SIHAH_BOOK_ORDER;
    const chunkIndices = bookSlug ? [0, 1, 2, 3, 4] : [0, 1];
    const reads: Array<Promise<HadithEntryDto[] | null>> = [];
    for (const b of targetBooks) {
      for (const cIdx of chunkIndices) {
        reads.push(
          readR2Json<HadithEntryDto[]>(bucket, `tadabbur/hadith/sihah/${b}/idx/${cIdx}.json`, false)
        );
      }
    }
    const chunks = await Promise.all(reads);
    for (const ch of chunks) {
      if (Array.isArray(ch)) ch.forEach(scoreItem);
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const combined = exactItem ? [exactItem, ...scored.map((s) => s.entry)] : scored.map((s) => s.entry);
  return {
    exactCitationMatched: Boolean(exactItem),
    results: combined.slice(offset, offset + limit),
  };
}

interface RawRegistryFile {
  editions?: HadithEditionDto[];
}

export async function loadR2MergedHadithEditions(
  bucket: R2BucketLike | undefined,
  filters: { lang?: string | null; bookSlug?: string | null }
): Promise<HadithEditionDto[]> {
  const [registry, sihahMeta] = await Promise.all([
    readR2Json<RawRegistryFile>(bucket, 'hadith/v1/manifests/hadith_registry.json', true),
    loadR2SihahMeta(bucket),
  ]);

  const byId = new Map<string, HadithEditionDto>();
  for (const ed of registry?.editions ?? []) {
    if (ed && ed.audit_pass === '2/2' && ed.edition_id) {
      byId.set(ed.edition_id, ed);
    }
  }

  // Ensure EN & UR editions for all 6 Sihah Sitta books are represented from our sharded packs
  for (const book of sihahMeta?.books ?? []) {
    const packSlug = READER_TO_PACK_BOOK[book.slug];
    if (!packSlug) continue;
    const enId = `en_${packSlug}`;
    if (!byId.has(enId)) {
      byId.set(enId, {
        edition_id: enId,
        book_slug: packSlug,
        lang: 'en',
        title_native: book.title_en,
        title_en: book.title_en,
        translator: 'Verified Sunni Corpus',
        publisher: 'Taffarus Tadabbur Verified Corpus',
        aqeedah_school: 'Classical Sunni',
        r2_pack_key: `tadabbur/hadith/sihah/packs/en/${packSlug}.json`,
        r2_audit_key: '',
        total_records: book.total_hadiths,
        non_empty_records: book.total_hadiths,
        audit_pass: '2/2',
        sha256: '',
        verified_at: '',
      });
    }
    const urId = `ur_${packSlug}`;
    if (!byId.has(urId)) {
      byId.set(urId, {
        edition_id: urId,
        book_slug: packSlug,
        lang: 'ur',
        title_native: book.title_ur,
        title_en: book.title_en,
        translator: 'مستند اردو ترجمہ',
        publisher: 'Taffarus Tadabbur Verified Corpus',
        aqeedah_school: 'Classical Sunni',
        r2_pack_key: `tadabbur/hadith/sihah/packs/ur/${packSlug}.json`,
        r2_audit_key: '',
        total_records: book.total_hadiths,
        non_empty_records: book.total_hadiths,
        audit_pass: '2/2',
        sha256: '',
        verified_at: '',
      });
    }
  }

  let list = Array.from(byId.values());
  if (filters.lang) {
    list = list.filter((e) => e.lang === filters.lang);
  }
  if (filters.bookSlug) {
    const normalizedPack = READER_TO_PACK_BOOK[filters.bookSlug] ?? filters.bookSlug;
    list = list.filter((e) => e.book_slug === normalizedPack || e.book_slug === filters.bookSlug);
  }
  list.sort((a, b) => a.lang.localeCompare(b.lang) || a.book_slug.localeCompare(b.book_slug));
  return list;
}

interface RawPackPayload {
  edition_id?: string;
  book_slug?: string;
  lang?: string;
  title_native?: string;
  title_en?: string;
  translator?: string;
  publisher?: string;
  aqeedah_school?: string;
  hadiths?: Array<{
    canonical_id?: string;
    hadith_number?: string | number;
    chapter_id?: number | null;
    chapter_title?: string | null;
    narrator?: string | null;
    text_display?: string;
    grades?: Array<{ name: string; grade: string }>;
    edition_local_num?: string | null;
    pdf_r2_key?: string | null;
    pdf_page_index?: number | null;
  }>;
}

export async function loadR2HadithPack(
  bucket: R2BucketLike | undefined,
  lang: string,
  bookSlug: string
): Promise<Record<string, unknown> | null> {
  const normalizedPack = READER_TO_PACK_BOOK[bookSlug] ?? bookSlug;
  const primary = await readR2Json<Record<string, unknown>>(
    bucket,
    `hadith/v1/live/packs/${lang}/${normalizedPack}.json`,
    false
  );
  if (primary) return primary;
  return readR2Json<Record<string, unknown>>(
    bucket,
    `tadabbur/hadith/sihah/packs/${lang}/${normalizedPack}.json`,
    false
  );
}

function toTranslationDto(
  row: NonNullable<RawPackPayload['hadiths']>[number],
  edition: HadithEditionDto,
  indexId: number
): HadithTranslationDto {
  const grades = Array.isArray(row.grades)
    ? row.grades.filter((g) => g && typeof g.name === 'string' && g.name.trim())
    : [];
  const hadithNumber = String(row.hadith_number ?? '');
  return {
    id: indexId,
    canonical_id: String(row.canonical_id || `${edition.book_slug}:${hadithNumber}`),
    book_slug: edition.book_slug,
    hadith_number: hadithNumber,
    edition_id: edition.edition_id,
    lang: edition.lang,
    chapter_id: typeof row.chapter_id === 'number' ? row.chapter_id : null,
    chapter_title: row.chapter_title ?? null,
    narrator: row.narrator ?? null,
    text_display: String(row.text_display || ''),
    sunni_grades: grades,
    edition_local_num: row.edition_local_num ?? null,
    pdf_r2_key: row.pdf_r2_key ?? null,
    pdf_page_index: typeof row.pdf_page_index === 'number' ? row.pdf_page_index : null,
    title_native: edition.title_native,
    title_en: edition.title_en,
    translator: edition.translator,
    publisher: edition.publisher,
    aqeedah_school: edition.aqeedah_school,
    r2_pack_key: edition.r2_pack_key,
    audit_pass: '2/2',
  };
}

export async function loadR2CanonicalTranslations(
  bucket: R2BucketLike | undefined,
  canonicalId: string,
  lang?: string | null
): Promise<HadithTranslationDto[]> {
  const colon = canonicalId.indexOf(':');
  if (colon <= 0) return [];
  const rawBook = canonicalId.slice(0, colon).trim().toLowerCase();
  const packBook = READER_TO_PACK_BOOK[rawBook] ?? rawBook;
  const numPart = canonicalId.slice(colon + 1).trim().toLowerCase();
  const targetCanonical = `${packBook}:${numPart}`;

  const editions = await loadR2MergedHadithEditions(bucket, { lang, bookSlug: packBook });
  if (editions.length === 0) return [];

  const loaded = await Promise.all(
    editions.map(async (ed, idx) => {
      const pack = (await readR2Json<RawPackPayload>(bucket, ed.r2_pack_key, false)) ??
        ((await loadR2HadithPack(bucket, ed.lang, ed.book_slug)) as RawPackPayload | null);
      const list = pack?.hadiths ?? [];
      const found = list.find(
        (h) =>
          String(h.canonical_id ?? '').toLowerCase() === targetCanonical ||
          String(h.hadith_number ?? '').trim().toLowerCase() === numPart
      );
      return found ? toTranslationDto(found, ed, idx + 1) : null;
    })
  );

  return loaded
    .filter((item): item is HadithTranslationDto => Boolean(item))
    .sort((a, b) => (LANG_SORT_ORDER[a.lang] ?? 9) - (LANG_SORT_ORDER[b.lang] ?? 9));
}

export async function searchR2HadithTranslations(
  bucket: R2BucketLike | undefined,
  opts: {
    query: string;
    lang?: string | null;
    bookSlug?: string | null;
    editionId?: string | null;
    limit: number;
    offset: number;
  }
): Promise<HadithTranslationDto[]> {
  const { query, lang, bookSlug, editionId, limit, offset } = opts;
  const allEditions = await loadR2MergedHadithEditions(bucket, { lang, bookSlug });
  const selectedEditions = editionId
    ? allEditions.filter((e) => e.edition_id === editionId)
    : allEditions.slice(0, bookSlug ? 6 : 4);
  if (selectedEditions.length === 0) return [];

  if (!query) {
    const primary = selectedEditions[0];
    const pack = await readR2Json<RawPackPayload>(bucket, primary.r2_pack_key, false);
    const items = (pack?.hadiths ?? []).slice(offset, offset + limit);
    return items.map((h, i) => toTranslationDto(h, primary, offset + i + 1));
  }

  const phrase = query.toLowerCase();
  const tokens = tokenizeQuery(query);
  const scored: Array<{ dto: HadithTranslationDto; score: number }> = [];

  await Promise.all(
    selectedEditions.map(async (ed, edIdx) => {
      const pack = await readR2Json<RawPackPayload>(bucket, ed.r2_pack_key, false);
      const list = pack?.hadiths ?? [];
      for (let i = 0; i < list.length; i += 1) {
        const h = list[i];
        const blob = `${h.hadith_number ?? ''} ${h.chapter_title ?? ''} ${h.narrator ?? ''} ${h.text_display ?? ''}`;
        const score = scoreTextMatch(blob, phrase, tokens);
        if (score > 0) {
          scored.push({
            dto: toTranslationDto(h, ed, (edIdx + 1) * 100000 + i),
            score,
          });
        }
      }
    })
  );

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(offset, offset + limit).map((s) => s.dto);
}

export interface R2MasailManifestBook {
  slug: string;
  title_en: string;
  title_ur: string | null;
  author_en: string | null;
  author_ur: string | null;
  language: 'en' | 'ur';
  madhab: 'hanafi';
  book_priority: number;
  archive_identifier: string | null;
  total_volumes: number;
  entry_chunks?: number;
  is_verified: boolean;
  created_at: number;
  volumes_manifest: Array<Record<string, unknown>>;
}

export interface R2MasailManifest {
  corpus_version?: string;
  books: R2MasailManifestBook[];
  parent_counts: Record<string, number>;
  sub_counts: Record<string, number>;
}

export async function loadR2MasailManifest(
  bucket: R2BucketLike | undefined
): Promise<R2MasailManifest | null> {
  return readR2Json<R2MasailManifest>(bucket, 'tadabbur/masail/manifest.json', true);
}

export async function loadR2MasailEntryById(
  bucket: R2BucketLike | undefined,
  rawId: string
): Promise<MasailEntryDto | null> {
  const id = sanitizeEntryId(rawId);
  if (!id) return null;
  const manifest = await loadR2MasailManifest(bucket);
  const matchingBook = manifest?.books.find((b) => id.startsWith(`${b.slug}-`));
  if (matchingBook) {
    const numChunks = Math.max(1, Number((matchingBook as unknown as { entry_chunks?: number }).entry_chunks || 1));
    for (let c = 0; c < Math.min(numChunks, 30); c += 1) {
      const list = await readR2Json<MasailEntryDto[]>(
        bucket,
        `tadabbur/masail/books/${matchingBook.slug}/idx/${c}.json`,
        false
      );
      const found = Array.isArray(list) ? list.find((e) => e.id === id) : undefined;
      if (found) return found;
    }
  }
  return null;
}

export async function searchR2MasailEntries(
  bucket: R2BucketLike | undefined,
  opts: {
    query: string;
    categorySlug?: string;
    subcategorySlug?: string;
    limit: number;
    offset: number;
  }
): Promise<MasailEntryDto[]> {
  const { query, categorySlug, subcategorySlug, limit, offset } = opts;

  const matchesFilter = (e: MasailEntryDto) => {
    if (categorySlug && e.category_slug !== categorySlug) return false;
    if (subcategorySlug && e.subcategory_slug !== subcategorySlug) return false;
    return true;
  };

  const ocrCorruptionPenalty = (item: MasailEntryDto): number => {
    return scoreMasailTextCorruption(item);
  };

  const landingQualityRank = (item: MasailEntryDto): number => {
    const corr = ocrCorruptionPenalty(item);
    let rank = corr > 0 ? -corr : 10;
    const enAns = item.short_answer_en || '';
    if (enAns && !enAns.includes('(see Urdu verbatim book text)')) rank += 25;
    if (item.short_answer_ur && item.title_ur && corr === 0) rank += 30;
    if (item.language === 'en') rank += 15;
    if (item.is_essential) rank += 5;
    return rank;
  };

  const curatedPool = getCuratedFallbackDtos().filter(matchesFilter);

  if (!query) {
    if (categorySlug) {
      const catItems =
        (await readR2Json<MasailEntryDto[]>(
          bucket,
          `tadabbur/masail/cat/${categorySlug}.json`,
          true
        )) ?? [];
      const seen = new Set<string>();
      const merged: MasailEntryDto[] = [];
      for (const item of [...curatedPool, ...catItems]) {
        if (!item || !item.id || seen.has(item.id) || !matchesFilter(item)) continue;
        seen.add(item.id);
        if (ocrCorruptionPenalty(item) < 220) merged.push(item);
      }
      return merged
        .sort((a, b) => landingQualityRank(b) - landingQualityRank(a))
        .slice(offset, offset + limit)
        .map(sanitizeMasailEntryDto);
    }
    const essential =
      (await readR2Json<MasailEntryDto[]>(bucket, 'tadabbur/masail/essential.json', true)) ?? [];
    const seen = new Set<string>();
    const merged: MasailEntryDto[] = [];
    for (const item of [...curatedPool, ...essential]) {
      if (!item || !item.id || seen.has(item.id) || !matchesFilter(item)) continue;
      seen.add(item.id);
      if (ocrCorruptionPenalty(item) < 220) merged.push(item);
    }
    return merged
      .sort((a, b) => landingQualityRank(b) - landingQualityRank(a))
      .slice(offset, offset + limit)
      .map(sanitizeMasailEntryDto);
  }

  const phrase = query.toLowerCase();
  const tokens = tokenizeQuery(query);
  let pool: MasailEntryDto[] = [];

  if (categorySlug) {
    pool =
      (await readR2Json<MasailEntryDto[]>(
        bucket,
        `tadabbur/masail/cat/${categorySlug}.json`,
        true
      )) ?? [];
  } else {
    const manifest = await loadR2MasailManifest(bucket);
    const booksToScan = manifest?.books ?? [];
    const reads: Array<Promise<MasailEntryDto[] | null>> = [
      readR2Json<MasailEntryDto[]>(bucket, 'tadabbur/masail/essential.json', true),
    ];
    for (const b of booksToScan) {
      const chunkCount = Math.min(3, Math.max(2, Number(b.entry_chunks) || 2));
      for (let c = 0; c < chunkCount; c += 1) {
        reads.push(
          readR2Json<MasailEntryDto[]>(bucket, `tadabbur/masail/books/${b.slug}/idx/${c}.json`, false)
        );
      }
    }
    const batches = await Promise.all(reads);
    const seen = new Set<string>();
    for (const cItem of curatedPool) {
      if (!seen.has(cItem.id)) {
        seen.add(cItem.id);
        pool.push(cItem);
      }
    }
    for (const arr of batches) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          pool.push(item);
        }
      }
    }
  }

  const scored: Array<{ entry: MasailEntryDto; score: number }> = [];
  for (const item of pool) {
    if (!matchesFilter(item)) continue;
    const corruption = ocrCorruptionPenalty(item);
    if (corruption >= 220) continue;
    const blob = [
      item.title_en,
      item.title_ur,
      item.short_answer_en,
      item.short_answer_ur,
      item.user_questions_text,
      item.verbatim_text,
      item.ruling_tag,
    ]
      .filter(Boolean)
      .join(' ');
    const s = scoreTextMatch(blob, phrase, tokens);
    if (s > 0) {
      const enBoost =
        item.short_answer_en && !item.short_answer_en.includes('(see Urdu verbatim book text)')
          ? 8
          : 0;
      const cleanUrBoost =
        item.title_ur && item.short_answer_ur && corruption === 0 ? 12 : 0;
      const cleanScore =
        s + (item.is_essential ? 5 : 0) + enBoost + cleanUrBoost - corruption;
      scored.push({ entry: item, score: cleanScore });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.entry.book_priority ?? 100) - (b.entry.book_priority ?? 100);
  });

  return scored.slice(offset, offset + limit).map((s) => sanitizeMasailEntryDto(s.entry));
}
