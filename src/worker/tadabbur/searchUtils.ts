import type { D1DatabaseLike, MatchConfidence, WorkersAiLike } from './types';

export const BGE_M3_MODEL = '@cf/baai/bge-m3';
export const RRF_K = 60;
export const SEARCH_CACHE_TTL_SECONDS = 86400;

const FTS5_RESERVED_WORDS = new Set(['and', 'or', 'not', 'near']);
const ENGLISH_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'am', 'be', 'been',
  'in', 'on', 'at', 'to', 'for', 'of', 'from', 'by', 'with', 'about',
  'does', 'do', 'did', 'can', 'could', 'should', 'would', 'will',
  'if', 'it', 'its', 'my', 'me', 'i', 'you', 'your', 'we', 'our',
  'this', 'that', 'these', 'those', 'what', 'when', 'where', 'how', 'why',
  'as', 'or', 'and', 'but', 'into', 'during', 'while',
]);

const ARABIC_STRIP_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]/g;
const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const MULTILINGUAL_SYNONYM_MAP: Record<string, string[]> = {
  hadees: ['hadith'],
  hadeeth: ['hadith'],
  hadis: ['hadith'],
  namaz: ['salah', 'prayer'],
  salat: ['salah', 'prayer'],
  sabar: ['sabr', 'patience'],
  sabr: ['patience'],
  patience: ['sabr'],
  gussa: ['anger', 'angry'],
  ghussa: ['anger', 'angry'],
  anger: ['gussa', 'angry'],
  rizk: ['rizq', 'provision'],
  rizq: ['provision', 'halal'],
  duaa: ['dua', 'supplication'],
  durood: ['salawat', 'blessings'],
  darood: ['durood', 'salawat'],
  roza: ['fasting', 'sawm', 'ramadan'],
  ramzan: ['ramadan'],
  ramazan: ['ramadan'],
  walidain: ['parents', 'mother', 'father'],
  parents: ['walidain', 'mother', 'father'],
  qarz: ['debt'],
  tawbah: ['repentance', 'forgiveness'],
  tauba: ['tawbah', 'repentance'],
  shifa: ['healing', 'illness'],
  quraan: ['quran'],
  koran: ['quran'],
};

export const HADITH_SHORT_ALIAS_TO_SLUG: Record<string, string> = {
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

export function normalizeHadithBookSlug(rawSlug?: string | null): string | null {
  if (!rawSlug) return null;
  const clean = String(rawSlug).trim().toLowerCase();
  return HADITH_SHORT_ALIAS_TO_SLUG[clean] ?? (clean || null);
}

/**
 * Strips WhatsApp forwarding noise (URLs, chat timestamps, emojis, "forward to..." footers)
 * while preserving Arabic quotes, Urdu, Roman Urdu, and citation numbers.
 */
export function stripWhatsAppForwardNoise(raw: string): { cleaned: string; arabicSpan: string } {
  let text = String(raw || '').trim();
  text = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(?:forward|share)\s+(?:this|to)\s+\d+[^.\n]*/gi, ' ')
    .replace(/\[\d{1,2}:\d{2}(?:\s*[AP]M)?[^\]]*\]/gi, ' ')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const arMatches = text.match(/[\u0600-\u06FF\s]{10,}/g) || [];
  return {
    cleaned: text,
    arabicSpan: arMatches.join(' ').replace(/\s+/g, ' ').trim(),
  };
}

/**
 * Normalizes Arabic text for search/indexing identically to `arabic_normalizer.py`.
 */
export function normalizeArabicSearchWorker(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFC')
    .replace(/\uFDFA/g, ' صلي الله عليه وسلم ')
    .replace(ARABIC_STRIP_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىیئے]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[ةہھۀ]/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGIT_MAP[d] ?? d)
    .replace(/[«»"'’`ʻʼ()[\]{}،؛:,.!؟?\-–—_/\\|*<>~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DetectedQuranCitation {
  surah: number;
  ayah: number;
  key: string;
}

export function detectQuranCitation(rawQuery: string): DetectedQuranCitation | null {
  const s = String(rawQuery || '').trim();
  if (!s || s.length > 80) return null;
  const m = s.match(/^(?:(?:holy\s+)?quran\s+|surah\s+[\w\s'-]{0,30}?)?\b(\d{1,3})\s*[:]\s*(\d{1,3})\b(?:\s*ayah)?$/i);
  if (!m) return null;
  const surah = Number.parseInt(m[1], 10);
  const ayah = Number.parseInt(m[2], 10);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
    return null;
  }
  return { surah, ayah, key: `${surah}:${ayah}` };
}

export function computeWordOverlapSimilarity(a: string, b: string): number {
  const normA = normalizeArabicSearchWorker(a).toLowerCase();
  const normB = normalizeArabicSearchWorker(b).toLowerCase();
  const tokA = new Set(normA.split(/\s+/).filter((w) => w.length >= 2));
  const tokB = new Set(normB.split(/\s+/).filter((w) => w.length >= 2));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const t of tokA) {
    if (tokB.has(t)) inter += 1;
  }
  return inter / Math.min(tokA.size, tokB.size);
}

const HADITH_BOOK_PATTERNS: Array<{ pattern: RegExp; book_slug: string }> = [
  {
    book_slug: 'sahih-bukhari',
    pattern: /^(?:sahih\s+(?:al[-\s]?)?)?bukhari(?:\s+(?:sharif|hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'sahih-muslim',
    pattern: /^(?:sahih\s+)?muslim(?:\s+(?:sharif|hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'sunan-abi-dawud',
    pattern: /^(?:sunan\s+)?(?:abi|abu)\s+da(?:w|v)(?:u|oo)d(?:\s+(?:hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'sunan-abi-dawud',
    pattern: /^dawud(?:\s+(?:hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'jami-tirmidhi',
    pattern: /^(?:jami['’]?\s+(?:at[-\s]?)?|sunan\s+)?(?:at[-\s]?)?tirmid(?:h)?i(?:\s+(?:sharif|hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'sunan-nasai',
    pattern: /^(?:sunan\s+(?:an[-\s]?)?)?(?:an[-\s]?)?nasa['’]?i(?:\s+(?:hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
  {
    book_slug: 'sunan-ibn-majah',
    pattern: /^(?:sunan\s+)?(?:ibn\s+)?majah?(?:\s+(?:hadith|no\.?|number|#))?[\s:#-]+(\d{1,6})$/i,
  },
];

export interface DetectedHadithCitation {
  book_slug: string;
  hadith_number_int: number;
}

/**
 * Normalizes and sanitizes untrusted user text into a safe SQLite FTS5 MATCH
 * expression using quoted prefix tokens so special FTS5 operators cannot trigger
 * syntax errors or query injection.
 */
export function buildSafeFts5Query(rawQuery: string): string {
  const rawInput = String(rawQuery || '').trim().slice(0, 300);
  if (!rawInput) return '';

  // Match Unicode letters (English, Arabic, Urdu, combining marks) and digits only.
  const rawTokens = rawInput.match(/[\p{L}\p{M}]+[\p{L}\p{N}\p{M}]*|\p{N}+/gu) || [];

  const normalizedTokens: string[] = [];
  const seen = new Set<string>();
  const addToken = (tok: string) => {
    const t = tok.toLowerCase().replace(/"/g, '').trim();
    if (!t || FTS5_RESERVED_WORDS.has(t)) return;
    if (/^[a-z]$/.test(t)) return;
    if (seen.has(t)) return;
    seen.add(t);
    normalizedTokens.push(t);
  };

  for (const token of rawTokens) {
    const t = token.toLowerCase().replace(/"/g, '').trim();
    const arNormToken = normalizeArabicSearchWorker(t);
    // Prioritize normalized token first so combining diacritics (harakat) never
    // break FTS5/tsquery prefix matching or consume the token cap.
    if (arNormToken && !arNormToken.includes(' ')) {
      addToken(arNormToken);
    }
    if (arNormToken !== t) {
      addToken(t);
    }
    const syns = MULTILINGUAL_SYNONYM_MAP[t] || MULTILINGUAL_SYNONYM_MAP[arNormToken];
    if (syns) {
      for (const syn of syns) addToken(syn);
    }
  }

  if (normalizedTokens.length === 0) return '';

  const contentTokens = normalizedTokens.filter((t) => !ENGLISH_STOPWORDS.has(t));
  const selected = (contentTokens.length > 0 ? contentTokens : normalizedTokens).slice(0, 14);

  return selected.map((token) => `"${token}"*`).join(' OR ');
}

/**
 * Exact citation fast-path parser for queries like:
 * "bukhari 1", "sahih bukhari 1", "muslim 2564", "tirmidhi 12", "abi dawud 45", "nasai 100", "ibn majah 55".
 */
export function detectHadithCitation(rawQuery: string): DetectedHadithCitation | null {
  const normalized = String(rawQuery || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 80) return null;

  for (const { book_slug, pattern } of HADITH_BOOK_PATTERNS) {
    const match = normalized.match(pattern);
    if (match?.[1]) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isInteger(num) && num >= 1 && num <= 999999) {
        return { book_slug, hadith_number_int: num };
      }
    }
  }

  return null;
}

export interface RankedIdList {
  ids: string[];
  weight?: number;
}

export interface RrfScoredId {
  id: string;
  score: number;
}

/**
 * Reciprocal Rank Fusion (RRF) combining Vectorize and D1 FTS5 ranked ID lists.
 * Formula: sum(weight / (k + rank + 1)) with K = 60.
 */
export function reciprocalRankFusion(
  lists: RankedIdList[],
  k: number = RRF_K
): RrfScoredId[] {
  const scores = new Map<string, number>();

  for (const list of lists) {
    const weight = list.weight ?? 1;
    const seenInList = new Set<string>();
    let rank = 0;
    for (const id of list.ids) {
      if (!id || seenInList.has(id)) continue;
      seenInList.add(id);
      const prev = scores.get(id) ?? 0;
      scores.set(id, prev + weight / (k + rank + 1));
      rank += 1;
    }
  }

  return Array.from(scores.entries())
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.id.localeCompare(b.id)));
}

export function classifyMatchConfidence(params: {
  resultCount: number;
  topVectorScore: number;
  hasFtsMatch: boolean;
  hasExactCitation?: boolean;
}): MatchConfidence {
  if (params.resultCount <= 0) return 'NO_MATCH';
  if (params.hasExactCitation) return 'EXACT';
  if (params.topVectorScore >= 0.72) return 'EXACT';
  if (params.hasFtsMatch && (params.topVectorScore >= 0.52 || params.topVectorScore === 0)) {
    return 'EXACT';
  }
  return 'RELATED';
}

export function canonicalStableJson(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const normalized: Record<string, unknown> = {};
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined) {
      normalized[key] = val;
    }
  }
  return JSON.stringify(normalized);
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildSearchCacheKey(
  domain: 'masail' | 'hadith',
  corpusVersion: string,
  normalizedBody: Record<string, unknown>
): Promise<string> {
  const hash = await sha256Hex(canonicalStableJson(normalizedBody));
  return `${domain}:v${corpusVersion}:${hash}`;
}

export async function getCorpusVersion(db: D1DatabaseLike): Promise<string> {
  try {
    const row = await db
      .prepare(`SELECT value FROM corpus_meta WHERE key = 'corpus_version' LIMIT 1`)
      .first<{ value?: string }>();
    const parsed = String(row?.value || '1').trim();
    return parsed || '1';
  } catch {
    return '1';
  }
}

export async function embedTextBgeM3(
  ai: WorkersAiLike | undefined,
  text: string
): Promise<number[] | null> {
  if (!ai || !text.trim()) return null;
  try {
    const out = (await ai.run(BGE_M3_MODEL, { text: [text.slice(0, 512)] })) as {
      data?: Array<number[] | { embedding?: number[] }>;
    };
    const first = out?.data?.[0];
    if (Array.isArray(first)) {
      return first.length > 0 && typeof first[0] === 'number' ? first : null;
    }
    if (first && typeof first === 'object' && Array.isArray(first.embedding) && first.embedding.length > 0) {
      return first.embedding;
    }
    return null;
  } catch {
    return null;
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

export function sanitizeSlug(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return undefined;
  if (!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(trimmed)) return undefined;
  return trimmed;
}

export function sanitizeEntryId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 160) return undefined;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,159}$/.test(trimmed)) return undefined;
  return trimmed;
}
