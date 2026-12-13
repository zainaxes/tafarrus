/**
 * Shared Bilingual Script Detection, Typography, and OCR Sanitization Helpers for Masail.
 * Ensures Arabic verses/citations render with Naskh/Amiri fonts, Urdu renders cleanly in
 * spacious Nastaliq without synthetic-bold clipping, and noisy PDF OCR artifacts are cleaned/demoted.
 */

export const MASAIL_URDU_FONT =
  "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Mehr Nastaliq Web', 'Noto Naskh Arabic', serif";

export const MASAIL_ARABIC_FONT =
  "'Amiri Quran', 'Noto Naskh Arabic', 'Scheherazade New', serif";

export type MasailScriptKind = 'urdu' | 'arabic' | 'latin';

const ARABIC_SCRIPT_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_SEGMENT_RE = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF][\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u200C\u200D\u200F\s،؛؟۔«»()\[\]٠-٩۰-۹\d]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])/g;
const URDU_SPECIFIC_CHAR_RE = /[\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06C1-\u06C3\u06CC\u06D2\u06D4\u06F0-\u06F9]/;
const ARABIC_SPECIFIC_CHAR_RE = /[\u0629\u064A\u0643\u0649\u0623\u0625\u0622\u064B-\u0652]/;

export function detectMasailScript(text: string): MasailScriptKind {
  const s = String(text || '');
  if (!ARABIC_SCRIPT_CHAR_RE.test(s)) return 'latin';
  if (URDU_SPECIFIC_CHAR_RE.test(s)) return 'urdu';
  if (ARABIC_SPECIFIC_CHAR_RE.test(s)) return 'arabic';
  return 'urdu';
}

export interface MasailScriptSegment {
  text: string;
  script: MasailScriptKind;
}

/**
 * Splits bilingual strings (e.g. English with Arabic/Urdu phrases, or Urdu with Arabic quotes)
 * into clean contiguous script runs so each script uses its optimal font and direction.
 */
export function splitMasailScriptSegments(
  input: string,
  preferredRtlScript: 'urdu' | 'arabic' = 'urdu'
): MasailScriptSegment[] {
  const raw = String(input || '');
  if (!raw) return [];
  if (!ARABIC_SCRIPT_CHAR_RE.test(raw)) {
    return [{ text: raw, script: 'latin' }];
  }

  const parts: MasailScriptSegment[] = [];
  let lastIdx = 0;
  ARABIC_SEGMENT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ARABIC_SEGMENT_RE.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      parts.push({ text: raw.slice(lastIdx, match.index), script: 'latin' });
    }
    const chunk = match[0];
    let script: MasailScriptKind;
    if (URDU_SPECIFIC_CHAR_RE.test(chunk)) {
      script = 'urdu';
    } else if (ARABIC_SPECIFIC_CHAR_RE.test(chunk)) {
      script = 'arabic';
    } else {
      script = preferredRtlScript;
    }
    parts.push({ text: chunk, script });
    lastIdx = match.index + chunk.length;
  }
  if (lastIdx < raw.length) {
    parts.push({ text: raw.slice(lastIdx), script: 'latin' });
  }
  return parts.length > 0 ? parts : [{ text: raw, script: preferredRtlScript }];
}

/**
 * Repairs common PDF custom-font ligature / OCR noise in Masail entries without
 * inventing scholarly content or altering legal meaning.
 */
export function cleanMasailDisplayText(input: string | null | undefined, scriptHint?: 'en' | 'ur' | 'ar'): string {
  if (!input) return '';
  let s = String(input);

  // Clean English PUA/symbol ligature noise from classical translations (e.g. Bahar-e-Shariat)
  s = s
    .replace(/\b(?:Huzoor|Prophet)\s+[a-zA-Z0-9|§!]{2,6}\b/g, (m) =>
      m.startsWith('Huzoor') ? 'Huzoor ﷺ' : 'Prophet ﷺ'
    )
    .replace(/\bRasoolullah\s+[|§!a-zA-Z]{2,5}\b/g, 'Rasoolullah ﷺ')
    .replace(/\[?ffl\]?\s*\[?HD\s*G[0O]/g, '(may Allah be pleased with her)')
    .replace(/\[?ffl\s*MG\s*G[0O]/g, '(may Allah be pleased with her)')
    .replace(/\bnMnisays\b/g, 'says')
    .replace(/\bFianafi\b/g, 'Hanafi')
    .replace(/\bFlambalis\b/g, 'Hanbalis')
    .replace(/\bj§+g\b/g, 'ﷺ');

  // Clean dangling OCR punctuation, broken underscores/asterisks, and leading dot runs in Urdu/Arabic
  if (scriptHint === 'ur' || scriptHint === 'ar' || ARABIC_SCRIPT_CHAR_RE.test(s)) {
    s = s
      .replace(/^\.{3,}\s*/gm, '')
      .replace(/[_^~|]+''?/g, '')
      .replace(/:\*/g, ':')
      .replace(/\u200F{2,}/g, ' ')
      .replace(/\s{2,}/g, ' ');
  }

  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const VALID_SHORT_URDU_WORDS = new Set([
  'کا', 'کی', 'کے', 'کو', 'نے', 'سے', 'پر', 'میں', 'ہے', 'ہیں', 'ہو', 'تو', 'جو', 'یا', 'نہ',
  'یہ', 'وہ', 'اس', 'ان', 'اب', 'تک', 'بھی', 'جب', 'اگر', 'پھر', 'کر', 'گے', 'گا', 'گی', 'ہوں',
  'دی', 'لی', 'دو', 'لو', 'جا', 'آ', 'اے', 'و', 'فی', 'من', 'عن', 'علی', 'الی', 'لا', 'ما',
  'ہی', 'بے', 'بی', 'جی', 'ص', 'ج', 'ط', 'ق', 'نمبر', 'جلد', 'صفحہ', 'رب', 'حق', 'دل', 'دم',
  'سر', 'کم', 'ہم', 'تم', 'ہر', 'سب', 'دن', 'شب', 'مل', 'بن', 'رک', 'تھا', 'تھی', 'تھے',
]);

/**
 * Heuristic detector for frontmatter/ads/colophons or heavily corrupted Urdu OCR pages.
 * Positive integer = penalty to apply during R2/search ranking (0 = clean).
 */
export function scoreMasailTextCorruption(entry: {
  title_en?: string | null;
  title_ur?: string | null;
  short_answer_en?: string | null;
  short_answer_ur?: string | null;
  verbatim_text?: string | null;
  language?: string | null;
}): number {
  let penalty = 0;
  const urCombined = `${entry.title_ur || ''} ${entry.short_answer_ur || ''} ${
    entry.language === 'ur' ? entry.verbatim_text || '' : ''
  }`;
  const enCombined = `${entry.title_en || ''} ${entry.short_answer_en || ''}`;

  // Reject publisher colophons, ads, book prefaces, biographies, and typesetting notices
  if (
    /ٹون[:\s]*0\d|فون[:\s]*0\d|مکتبۃ\s*المدین|مکخبہ\s*المد|مجلس\s*المدین|مدنی\s*انعامات|اسلائی\s*بہنو|شہزادہ\s*مارکیٹ|بالمقابل|کمپوزنگ|کپوزنک|شریعتحصہ|بارش\s*رلیعت|اسسلائی|اوڈدتعالی|اشققال|ٹیٹے|ٹیٹھ|ضرورکیٰ|بککھاجا|پھام\s*الم|متتددذ|کقابتت/i.test(
      urCombined
    )
  ) {
    penalty += 500;
  }

  // Heavy penalty for unbalanced OCR junk punctuation, stray markup angles, or Latin/digit collisions
  if (/[\[\]{}|~^\\<>'"_]/.test(urCombined)) {
    penalty += 240;
  }
  const titleUrTrimmed = String(entry.title_ur || '').trim();
  if (
    titleUrTrimmed.length > 0 &&
    (titleUrTrimmed.length < 12 || /^\s*[\d()\[\].\-—–,;:]/.test(titleUrTrimmed))
  ) {
    penalty += 260;
  }
  if (/^\s*[)0-9\]]+\s*[)0-9\]]/.test(titleUrTrimmed) || /؛\s*؛/.test(urCombined)) {
    penalty += 240;
  }
  const openParens = (urCombined.match(/\(/g) || []).length;
  const closeParens = (urCombined.match(/\)/g) || []).length;
  if (Math.abs(openParens - closeParens) >= 1) {
    penalty += 220;
  }
  const standaloneNums = urCombined.match(/(?:^|\s)[\d٠-٩۰-۹]{1,4}(?=\s|$|[().,\-؛])/g);
  if (standaloneNums && standaloneNums.length >= 3) {
    penalty += 240;
  }
  const digitWordCollisions = urCombined.match(/[\u0600-\u06FF]\d|\d[\u0600-\u06FF]/g);
  if (digitWordCollisions && digitWordCollisions.length >= 1) {
    penalty += 140 + digitWordCollisions.length * 25;
  }
  const isolatedDotRuns = urCombined.match(/\.{4,}/g);
  if (isolatedDotRuns) {
    penalty += 140;
  }

  // Shattered Nastaliq OCR produces many 1-2 letter nonsense fragments ("یس رو ان ں کا بر ے فر کل پا نی ار")
  const urTokens = urCombined.split(/\s+/).filter((t) => /[\u0600-\u06FF]/.test(t));
  let brokenShortTokens = 0;
  for (const tok of urTokens) {
    const cleanTok = tok.replace(/[^\u0600-\u06FF]/g, '');
    if (cleanTok.length >= 1 && cleanTok.length <= 2 && !VALID_SHORT_URDU_WORDS.has(cleanTok)) {
      brokenShortTokens += 1;
    }
  }
  if (brokenShortTokens >= 4) {
    penalty += 220 + brokenShortTokens * 25;
  }

  // English fragment / broken sentence starts (e.g. "(to pass wet hands...", "regarding the said issue.")
  const trimmedTitle = String(entry.title_en || '').trim();
  if (
    trimmedTitle.length < 18 ||
    /^[a-z(]/.test(trimmedTitle) ||
    trimmedTitle.includes('see Urdu verbatim book text')
  ) {
    penalty += 40;
  }
  if (/nMni|[|§]{2}|ffl/.test(enCombined)) {
    penalty += 50;
  }

  return penalty;
}
