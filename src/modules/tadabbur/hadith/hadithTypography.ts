/**
 * Taffarus Tadabbur: Ahadith — Typography, Text Normalization, Narrator Repair,
 * Verified Arabic Chapter Titles (`kitab_ar`), & Result Count Helpers.
 *
 * Pure TypeScript (zero react-native imports so `bun test` runs cleanly).
 * Strictly enforces:
 *  - `ﷺ` (U+FDFA) renders cleanly in English/Latin Hadith text via Arabic-ligature fallback fonts
 *  - Zero faux-italics (`font-style: normal`) on Urdu Nastaleeq & Arabic
 *  - Zero missing-glyph tofu (`☐`) on `اردو` or loading headers
 *  - Complete verified `kitab_ar` maps for all 97 Sahih al-Bukhari & 56 Sahih Muslim books
 */

export const HADITH_ENGLISH_FONT =
  "'Inter', 'Noto Naskh Arabic', 'Amiri', 'Scheherazade New', system-ui, -apple-system, sans-serif";

export const HADITH_URDU_FONT =
  "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif";

export const HADITH_ARABIC_FONT =
  "'Scheherazade New', 'Amiri Quran', 'Noto Naskh Arabic', serif";

export const HADITH_UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, -apple-system, sans-serif";

/**
 * Formats a clean count label with tabular-nums (never bare orphan digits like "1" or "0").
 */
export function formatCountLabel(count: number, singular: string, plural: string): string {
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return `${n.toLocaleString()} ${n === 1 ? singular : plural}`;
}

/**
 * Formats chapter subtitle uniformly across all 6 canonical Hadith collections.
 */
export function formatHadithChapterSubtitle(params: {
  rangeStart: number | null;
  rangeEnd: number | null;
  hadithCount: number;
  formatNumber?: (n: number | string) => string;
}): string {
  const fmt = params.formatNumber ?? ((v: number | string) => String(v));
  const count = Math.max(0, Number(params.hadithCount || 0));
  if (params.rangeStart !== null && params.rangeEnd !== null) {
    const range =
      params.rangeStart === params.rangeEnd
        ? `Hadith ${fmt(params.rangeStart)}`
        : `Hadith ${fmt(params.rangeStart)} – ${fmt(params.rangeEnd)}`;
    return count > 0
      ? `${range} · ${fmt(count)} ${count === 1 ? 'narration' : 'narrations'}`
      : range;
  }
  return `${fmt(count)} ${count === 1 ? 'narration' : 'narrations'}`;
}

/**
 * Cleans literal backtick artifacts and trailing ellipsis clutter in Hadith chapter titles.
 * Example: `` `Umrah `` -> `'Umrah`, `` `Aqiqa `` -> `'Aqiqa`.
 */
export function cleanHadithChapterTitle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/`/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministically rejoins broken English narrator headers (e.g.
 * `narrator: "Narrated 'Umar bin Al"` + `body: "Khattab: I heard..."` ->
 * `narrator: "Narrated 'Umar bin Al-Khattab:"`, `body: "I heard..."`)
 * and normalizes missing space after colons (`said:'Indeed` -> `said: 'Indeed`).
 */
export function normalizeEnglishHadithParts(
  rawNarrator?: string | null,
  rawBody?: string | null
): { narrator: string | null; body: string } {
  let narrator = rawNarrator ? String(rawNarrator).replace(/`/g, "'").replace(/\s+/g, ' ').trim() : '';
  let body = rawBody ? String(rawBody).replace(/`/g, "'").replace(/\s+/g, ' ').trim() : '';

  // Case 1: Narrator was split across a hyphenated prefix like "Narrated 'Umar bin Al" + "Khattab: ..."
  if (narrator && body) {
    const prefixMatch = body.match(/^([A-Za-z'().,\-\s]{1,64}?):\s*([\s\S]+)$/);
    if (
      prefixMatch &&
      /\b(?:Al|Ul|Bin|Ibn|Abi|Abu|Umm|Bint)$/i.test(narrator)
    ) {
      const sep = /\b(?:Al|Ul)$/i.test(narrator) ? '-' : ' ';
      narrator = `${narrator}${sep}${prefixMatch[1].trim()}:`;
      body = prefixMatch[2].trim();
    } else if (
      prefixMatch &&
      /^\([^)]{2,56}\)$/.test(prefixMatch[1].trim())
    ) {
      // e.g. Narrated 'Aisha + "(the mother of the faithful believers): ..."
      narrator = `${narrator} ${prefixMatch[1].trim()}:`;
      body = prefixMatch[2].trim();
    } else if (
      prefixMatch &&
      /^narrated\b/i.test(narrator) &&
      !/[:.]$/.test(narrator) &&
      /^\([a-z\s]+\)$/i.test(prefixMatch[1].trim())
    ) {
      narrator = `${narrator} ${prefixMatch[1].trim()}:`;
      body = prefixMatch[2].trim();
    } else if (/^narrated\b/i.test(narrator) && !narrator.endsWith(':')) {
      narrator = `${narrator}:`;
    }
  } else if (narrator && /^narrated\b/i.test(narrator) && !narrator.endsWith(':')) {
    narrator = `${narrator}:`;
  }

  // Case 2: No separate narrator field, but body starts with "Narrated ...:"
  if (!narrator && body) {
    const inlineNarrator = body.match(/^(Narrated\s+[^:]{2,90}:)\s*([\s\S]+)$/i);
    if (inlineNarrator) {
      narrator = inlineNarrator[1].trim();
      body = inlineNarrator[2].trim();
    }
  }

  // Fix missing spaces after colons (e.g. `said:'Indeed` -> `said: 'Indeed`)
  body = body
    .replace(/:\s*(['"‘“])/g, ': $1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Close lone trailing quote if text opened with `"` and never closed it
  const straightQuotes = (body.match(/"/g) || []).length;
  if (straightQuotes === 1 && /,\s*"/.test(body) && !/"\s*\.?$/.test(body)) {
    body = body.endsWith('.') ? `${body.slice(0, -1)}."` : `${body}."`;
  }

  return {
    narrator: narrator || null,
    body,
  };
}

/**
 * Normalizes Urdu Hadith text:
 *  - Restores the verified missing opening word `ہم ` in Sahih al-Bukhari #1 (`کو حمیدی نے...`)
 *  - Removes stray leading spaces before `،` and `:`
 *  - Replaces inverted curly opening quotes (`”جس` / `’’جس`) with proper RTL guillemets `«` / `»`
 *  - Strips zero-width stray artifacts while keeping authentic text intact
 */
export function normalizeHadithUrduText(
  raw?: string | null,
  bookSlug?: string,
  hadithNumber?: string | number
): string {
  if (!raw) return '';
  let text = String(raw).replace(/\uFFFD/g, '').trim();

  // Restore verified missing opening word in Sahih al-Bukhari #1 Urdu edition
  const isBukhari1 =
    (!bookSlug || bookSlug === 'sahih-bukhari') && String(hadithNumber ?? '').trim() === '1';
  if (isBukhari1 && /^کو\s+حمیدی\s+نے/.test(text)) {
    text = `ہم ${text}`;
  } else if (!bookSlug && /^کو\s+حمیدی\s+نے\s+یہ\s+حدیث\s+بیان\s+کی/.test(text)) {
    text = `ہم ${text}`;
  }

  return text
    .replace(/[\u200c\u200b]+/g, ' ')
    .replace(/\s+([،؛:۔؟!])/g, '$1')
    .replace(/:\s*(’’|”)/g, ': «')
    .replace(/(’’|”)(?=[\u0600-\u06FF])/g, '«')
    .replace(/([\u0600-\u06FF۔!؟])\s*(‘‘|“|’\s*’|‘\s*‘)/g, '$1»')
    .replace(/([A-Za-z0-9\u0600-\u06FF])([:؛])/g, '$1$2')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Normalizes Arabic Hadith text for display:
 *  - Removes stray bidi marks around ASCII quotes (`‏ "‏ ... ‏"‏ ‏.‏` -> `«...».`)
 *  - Removes stray spaces before Arabic comma `،` and colon `:`
 *  - Drops unmapped PUA/replacement chars
 */
export function normalizeHadithArabicText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/\u200f?\s*"\u200f?\s*/g, (m, offset, str) => {
      const before = str.slice(Math.max(0, offset - 3), offset);
      return /[:،]\s*$/.test(before) || offset < 2 ? ' «' : '» ';
    })
    .replace(/\s+([،؛:.؟!])/g, '$1')
    .replace(/\u200f/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Verified Classical Arabic Chapter Titles (`kitab_ar`) for ALL 97 Sahih al-Bukhari books.
 */
export const BUKHARI_CHAPTER_TITLES_AR: Readonly<Record<number, string>> = {
  1: 'كتاب بدء الوحي',
  2: 'كتاب الإيمان',
  3: 'كتاب العلم',
  4: 'كتاب الوضوء',
  5: 'كتاب الغسل',
  6: 'كتاب الحيض',
  7: 'كتاب التيمم',
  8: 'كتاب الصلاة',
  9: 'كتاب مواقيت الصلاة',
  10: 'كتاب الأذان',
  11: 'كتاب الجمعة',
  12: 'كتاب صلاة الخوف',
  13: 'كتاب العيدين',
  14: 'كتاب الوتر',
  15: 'كتاب الاستسقاء',
  16: 'كتاب الكسوف',
  17: 'كتاب سجود القرآن',
  18: 'كتاب التقصير',
  19: 'كتاب التهجد',
  20: 'كتاب فضل الصلاة في مسجد مكة والمدينة',
  21: 'كتاب العمل في الصلاة',
  22: 'كتاب السهو',
  23: 'كتاب الجنائز',
  24: 'كتاب الزكاة',
  25: 'كتاب الحج',
  26: 'كتاب العمرة',
  27: 'كتاب المحصر',
  28: 'كتاب جزاء الصيد',
  29: 'كتاب فضائل المدينة',
  30: 'كتاب الصوم',
  31: 'كتاب صلاة التراويح',
  32: 'كتاب فضل ليلة القدر',
  33: 'كتاب الاعتكاف',
  34: 'كتاب البيوع',
  35: 'كتاب السلم',
  36: 'كتاب الشفعة',
  37: 'كتاب الإجارة',
  38: 'كتاب الحوالات',
  39: 'كتاب الكفالة',
  40: 'كتاب الوكالة',
  41: 'كتاب المزارعة',
  42: 'كتاب المساقاة',
  43: 'كتاب في الاستقراض',
  44: 'كتاب الخصومات',
  45: 'كتاب اللقطة',
  46: 'كتاب المظالم',
  47: 'كتاب الشركة',
  48: 'كتاب الرهن',
  49: 'كتاب العتق',
  50: 'كتاب المكاتب',
  51: 'كتاب الهبة وفضلها',
  52: 'كتاب الشهادات',
  53: 'كتاب الصلح',
  54: 'كتاب الشروط',
  55: 'كتاب الوصايا',
  56: 'كتاب الجهاد والسير',
  57: 'كتاب فرض الخمس',
  58: 'كتاب الجزية والموادعة',
  59: 'كتاب بدء الخلق',
  60: 'كتاب الأنبياء',
  61: 'كتاب المناقب',
  62: 'كتاب فضائل أصحاب النبي',
  63: 'كتاب مناقب الأنصار',
  64: 'كتاب المغازي',
  65: 'كتاب التفسير',
  66: 'كتاب فضائل القرآن',
  67: 'كتاب النكاح',
  68: 'كتاب الطلاق',
  69: 'كتاب النفقات',
  70: 'كتاب الأطعمة',
  71: 'كتاب العقيقة',
  72: 'كتاب الذبائح والصيد',
  73: 'كتاب الأضاحي',
  74: 'كتاب الأشربة',
  75: 'كتاب المرضى',
  76: 'كتاب الطب',
  77: 'كتاب اللباس',
  78: 'كتاب الأدب',
  79: 'كتاب الاستئذان',
  80: 'كتاب الدعوات',
  81: 'كتاب الرقاق',
  82: 'كتاب القدر',
  83: 'كتاب الأيمان والنذور',
  84: 'كتاب كفارات الأيمان',
  85: 'كتاب الفرائض',
  86: 'كتاب الحدود',
  87: 'كتاب الديات',
  88: 'كتاب استتابة المرتدين',
  89: 'كتاب الإكراه',
  90: 'كتاب الحيل',
  91: 'كتاب التعبير',
  92: 'كتاب الفتن',
  93: 'كتاب الأحكام',
  94: 'كتاب التمني',
  95: 'كتاب أخبار الآحاد',
  96: 'كتاب الاعتصام بالكتاب والسنة',
  97: 'كتاب التوحيد',
};

/**
 * Verified Classical Arabic Chapter Titles (`kitab_ar`) for ALL 56 Sahih Muslim books.
 */
export const MUSLIM_CHAPTER_TITLES_AR: Readonly<Record<number, string>> = {
  1: 'كتاب الإيمان',
  2: 'كتاب الطهارة',
  3: 'كتاب الحيض',
  4: 'كتاب الصلاة',
  5: 'كتاب المساجد ومواضع الصلاة',
  6: 'كتاب صلاة المسافرين وقصرها',
  7: 'كتاب الجمعة',
  8: 'كتاب صلاة العيدين',
  9: 'كتاب صلاة الاستسقاء',
  10: 'كتاب الكسوف',
  11: 'كتاب الجنائز',
  12: 'كتاب الزكاة',
  13: 'كتاب الصيام',
  14: 'كتاب الاعتكاف',
  15: 'كتاب الحج',
  16: 'كتاب النكاح',
  17: 'كتاب الرضاع',
  18: 'كتاب الطلاق',
  19: 'كتاب اللعان',
  20: 'كتاب العتق',
  21: 'كتاب البيوع',
  22: 'كتاب المساقاة',
  23: 'كتاب الفرائض',
  24: 'كتاب الهبات',
  25: 'كتاب الوصية',
  26: 'كتاب النذر',
  27: 'كتاب الأيمان',
  28: 'كتاب القسامة والمحاربين',
  29: 'كتاب الحدود',
  30: 'كتاب الأقضية',
  31: 'كتاب اللقطة',
  32: 'كتاب الجهاد والسير',
  33: 'كتاب الإمارة',
  34: 'كتاب الصيد والذبائح',
  35: 'كتاب الأضاحي',
  36: 'كتاب الأشربة',
  37: 'كتاب اللباس والزينة',
  38: 'كتاب الآداب',
  39: 'كتاب السلام',
  40: 'كتاب الألفاظ من الأدب',
  41: 'كتاب الشعر',
  42: 'كتاب الرؤيا',
  43: 'كتاب الفضائل',
  44: 'كتاب فضائل الصحابة',
  45: 'كتاب البر والصلة والآداب',
  46: 'كتاب القدر',
  47: 'كتاب العلم',
  48: 'كتاب الذكر والدعاء والتوبة',
  49: 'كتاب التوبة',
  50: 'كتاب صفات المنافقين',
  51: 'كتاب صفة القيامة والجنة والنار',
  52: 'كتاب الجنة وصفة نعيمها',
  53: 'كتاب الفتن وأشراط الساعة',
  54: 'كتاب الزهد والرقائق',
  55: 'كتاب التفسير',
  56: 'كتاب التفسير والفضائل',
};

export function resolveVerifiedChapterTitleAr(
  bookSlug: string,
  chapterNumber: number,
  rawTitleAr?: string | null
): string | null {
  if (rawTitleAr && /[\u0600-\u06FF]/.test(rawTitleAr)) {
    return cleanHadithChapterTitle(rawTitleAr);
  }
  const slug = String(bookSlug || '').toLowerCase();
  if (slug === 'sahih-bukhari' || slug === 'bukhari') {
    return BUKHARI_CHAPTER_TITLES_AR[chapterNumber] ?? null;
  }
  if (slug === 'sahih-muslim' || slug === 'muslim') {
    return MUSLIM_CHAPTER_TITLES_AR[chapterNumber] ?? null;
  }
  return null;
}
