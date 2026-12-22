/**
 * Taffarus Tadabbur: Quran — Typography, Waqf Normalization, Tafseer Sanitizer,
 * Edition Persistence & Honest 1:1/1:2 Alignment Helpers.
 *
 * ZERO AI dependencies. Pure TypeScript (no react-native imports so `bun test` runs cleanly).
 */

import type { TafseerBlock } from './readerAlignment';

/**
 * Complete Quranic Arabic Mushaf font stack prioritizing SIL Scheherazade New & Amiri Quran
 * for full Unicode coverage of Quranic waqf/annotation marks (U+06D6–U+06ED).
 */
export const QURAN_MUSHAF_FONT =
  "'Scheherazade New', 'Amiri Quran', 'Noto Naskh Arabic', serif";

/**
 * Strictly isolated UI Chrome font stack for page headers, Next/Prev Surah buttons,
 * Translation/Tafseer dropdowns, and Urdu labels — NEVER uses an Arabic-only subset font.
 */
export const UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, -apple-system, sans-serif";

export const TRANSLATION_PREF_KEY = 'taffarus_quran_translation_id_v1';
export const TAFSIR_PREF_KEY = 'taffarus_quran_tafsir_id_v1';

/**
 * Deterministically maps Private Use Area (U+E000–U+F8FF) Quran stop symbols
 * found in legacy exports to standard Unicode Quranic annotation marks (U+06D6–U+06ED),
 * stripping any unmapped PUA codepoints so zero tofu boxes (`▯`) ever render.
 */
const PUA_WAQF_MAP: Readonly<Record<number, string>> = {
  0xe000: '\u06D6', // small high ligature sad with lam with alef maksura
  0xe001: '\u06D7', // small high ligature qaf with lam with alef maksura
  0xe002: '\u06D8', // small high meem initial form
  0xe003: '\u06D9', // small high lam alef
  0xe004: '\u06DA', // small high jeem
  0xe005: '\u06DB', // small high three dots
  0xe006: '\u06DC', // small high seen
  0xe007: '\u06DE', // start of rub el hizb
  0xe008: '\u06E9', // place of sajdah
};

export function normalizeQuranMarks(input: string | null | undefined): string {
  if (!input) return '';
  let out = '';
  for (const ch of String(input)) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && cp >= 0xe000 && cp <= 0xf8ff) {
      out += PUA_WAQF_MAP[cp] ?? '';
    } else if (cp === 0xfffd) {
      // Drop replacement characters cleanly
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Strips stray HTML tags and repairs known corrupted UTF-8 / Latin transliteration artifacts
 * (e.g. `la?īfa` -> `laṭīfa`, `Qurīān` -> `Qurʾān`, `specifities` -> `specificities`)
 * strictly at DISPLAY time (after SHA-256 integrity verification!).
 */
export function sanitizeTafseerDisplayText(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/la\?īfa/gi, 'laṭīfa')
    .replace(/la\?ifa/gi, 'laṭīfa')
    .replace(/Qurīān/g, 'Qurʾān')
    .replace(/Qur\?ān/g, 'Qurʾān')
    .replace(/specifities/gi, 'specificities')
    .replace(/\uFFFD/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Fixes the verified upstream off-by-one shift in `en-al-jalalayn` Surah 1 (spa5k/tafsir_api@v1.2.3),
 * where ayah 2 holds Bismillah (`1:1`) commentary. NEVER fabricates scholarly commentary:
 * re-attaches the genuine Bismillah commentary to `1:1` and presents an honest note on `1:2`
 * pointing to Arabic Tafsir al-Jalalayn until an audited English 1:2 record is imported.
 */
export function realignTafseerBlocksForDisplay(
  editionId: string,
  surah: number,
  blocks: readonly TafseerBlock[]
): TafseerBlock[] {
  const sanitized = blocks.map((b) => ({
    ...b,
    text: sanitizeTafseerDisplayText(b.text),
  }));

  if (editionId !== 'en-al-jalalayn' || surah !== 1) {
    return sanitized;
  }

  const b1 = sanitized.find((b) => b.first <= 1 && b.last >= 1);
  const b2 = sanitized.find((b) => b.first <= 2 && b.last >= 2);
  const b2LooksLikeBismillah = Boolean(b2 && /^in the name of god\b/i.test(b2.text.trim()));

  if (!b2LooksLikeBismillah || !b2) {
    return sanitized;
  }

  const mergedBismillah = b1
    ? `${b1.text}\n\n${b2.text}`
    : b2.text;

  const out: TafseerBlock[] = sanitized.filter((b) => b !== b1 && b !== b2);
  out.push({
    editionId,
    surah: 1,
    first: 1,
    last: 1,
    approvedAyah: 1,
    verified: true,
    text: mergedBismillah,
  });
  out.push({
    editionId,
    surah: 1,
    first: 2,
    last: 2,
    approvedAyah: 2,
    verified: false,
    text: 'Upstream English Jalalayn (1:2) carried Bismillah commentary; it has been aligned back to 1:1. Switch to Arabic Tafsir al-Jalalayn for exact commentary on 1:2 (Al-Ḥamd lillāhi Rabb al-ʿĀlamīn).',
  });
  out.sort((a, b) => a.first - b.first);
  return out;
}

export function readPersistedQuranEdition(key: string): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key) || '';
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function savePersistedQuranEdition(key: string, editionId: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (editionId) window.localStorage.setItem(key, editionId);
      else window.localStorage.removeItem(key);
    }
  } catch {
    // ignore quota errors
  }
}
