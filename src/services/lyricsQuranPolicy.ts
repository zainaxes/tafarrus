/**
 * Taffarus Lyrics Quran Policy & 13-Language Verified Ecosystem Registry
 *
 * Strictly pure TypeScript module (zero React/DOM dependencies) so unit tests
 * verify Quran tagging, 114-Surah Arabic/English detection, 13-language DB mapping,
 * and the Zero-AI Quran integrity rules directly.
 *
 * Rules enforced:
 *  1. Translations in Lyrics are ONLY available for Quran-tagged tracks.
 *  2. Non-Quran tracks (Naat, Bayan, Nasheed, etc.) NEVER show the translation pill
 *     and ALWAYS stay on `original`.
 *  3. Quran translations come strictly from our 13-language verified Quran database /
 *     R2 ecosystem (`GLOBAL_QURAN_LANGUAGES`) — ZERO AI/LLM translation!
 *  4. Quran-tagged tracks NEVER accept or render Whisper/ASR transcript payloads.
 */

import {
  DEFAULT_TRANSLATION_BY_LANG,
  GLOBAL_QURAN_LANGUAGES,
  UNAVAILABLE_TAFSIR_BOOK_FALLBACKS,
  type GlobalQuranLanguageCode,
} from '../modules/quran/verifiedRegistryShared';

export type QuranLyricsLanguageCode = 'original' | GlobalQuranLanguageCode;

export interface QuranLyricsLanguageOption {
  code: QuranLyricsLanguageCode;
  label: string;
  nativeLabel: string;
  translator: string;
  editionId: string | null;
  rtl: boolean;
  isQuarantined: boolean;
}

export interface TrackLikeForLyricsPolicy {
  id?: string | null;
  title?: string | null;
  surah_number?: number | null;
  category_slug?: string | null;
  category?: { slug?: string | null; name?: string | null } | null;
  genre_tags?: string[] | null;
  tags?: string[] | null;
  album_or_collection?: string | null;
}

const VERIFIED_TRANSLATOR_BY_LANG: Readonly<Partial<Record<GlobalQuranLanguageCode, string>>> = {
  ur: 'Kanz-ul-Iman · Imam Ahmad Raza Khan',
  en: 'Kanz-ul-Iman (English) · Verified Edition',
  tr: 'Elmalılı Hamdi Yazır',
  id: 'Kementerian Agama RI',
  ms: 'Abdullah Muhammad Basmeih',
  ru: 'Kalam Sharif (DUM RT)',
  uz: 'Shaykh Muhammad Sodiq Muhammad Yusuf',
  bs: 'Besim Korkut',
  sq: 'Efendi Nahi',
  sw: 'Ali Muhsin Al-Barwani',
  dv: 'Office of the President of Maldives',
  tt: 'Pending Verified Tatar Edition',
};

/**
 * Authoritative 13-language Quran translation options sourced 1:1 from Taffarus's
 * verified Quran ecosystem (`GLOBAL_QURAN_LANGUAGES` + `DEFAULT_TRANSLATION_BY_LANG`),
 * plus `original` (Uthmani Arabic). Zero AI translation languages.
 */
export const QURAN_ECOSYSTEM_TRANSLATION_OPTIONS: ReadonlyArray<QuranLyricsLanguageOption> = [
  {
    code: 'original',
    label: 'Original Arabic',
    nativeLabel: 'القرآن الكريم',
    translator: 'Tanzil Uthmani Script',
    editionId: 'quran-uthmani',
    rtl: true,
    isQuarantined: false,
  },
  ...GLOBAL_QURAN_LANGUAGES.filter((l) => l.code !== 'ar').map((lang) => {
    const editionId = DEFAULT_TRANSLATION_BY_LANG[lang.code] ?? null;
    const isQuarantined = !editionId || (lang.code === 'tt' && Boolean(UNAVAILABLE_TAFSIR_BOOK_FALLBACKS.tt));
    return {
      code: lang.code as QuranLyricsLanguageCode,
      label: lang.name,
      nativeLabel: lang.nativeName,
      translator: VERIFIED_TRANSLATOR_BY_LANG[lang.code] || 'Verified Database Edition',
      editionId,
      rtl: lang.dir === 'rtl',
      isQuarantined,
    };
  }),
];

const VALID_QURAN_LANG_SET = new Set<string>(
  QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.filter((o) => !o.isQuarantined).map((o) => o.code)
);
VALID_QURAN_LANG_SET.add('ar');

export const WHISPER_ASR_SOURCES = new Set<string>([
  'r2_whisper',
  'groq_whisper',
  'workers_ai_whisper',
  'whisper',
]);

export const VERIFIED_QURAN_SOURCES = new Set<string>([
  'qdc_v4',
  'quran_api',
  'quran_verses',
  'quran_local_bundle',
]);

/**
 * Returns true if and only if a track is tagged/categorized as Quran recitation.
 * Naat, Bayan, Nasheed, Hamd, Manqabat, etc. return false.
 */
export function isQuranTaggedTrack(
  track: TrackLikeForLyricsPolicy | null | undefined,
  payloadSource?: string | null
): boolean {
  if (payloadSource && VERIFIED_QURAN_SOURCES.has(String(payloadSource).toLowerCase())) {
    return true;
  }
  if (!track) return false;

  if (
    typeof track.surah_number === 'number' &&
    Number.isInteger(track.surah_number) &&
    track.surah_number >= 1 &&
    track.surah_number <= 114
  ) {
    return true;
  }

  const catTokens = [
    track.category_slug,
    track.category?.slug,
    track.category?.name,
  ]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());

  for (const token of catTokens) {
    if (
      token === 'quran' ||
      token.includes('quran') ||
      token.includes('tilawat') ||
      token.includes('tilawah') ||
      token === 'qirat' ||
      token === 'qiraat'
    ) {
      return true;
    }
  }

  const allTags = [
    ...(Array.isArray(track.genre_tags) ? track.genre_tags : []),
    ...(Array.isArray(track.tags) ? track.tags : []),
  ]
    .filter(Boolean)
    .map((t) => String(t).trim().toLowerCase());

  for (const tag of allTags) {
    if (
      tag === 'quran' ||
      tag === '#quran' ||
      tag.includes('quran') ||
      tag.includes('tilawat') ||
      tag.includes('tilawah') ||
      tag === 'surah' ||
      tag === 'qirat'
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Enforces the Quran-only translation policy:
 *  - Non-Quran tracks ALWAYS normalize to `'original'`.
 *  - Quran tracks only allow `'original'` or one of our 13 verified ecosystem languages.
 */
export function sanitizeLyricsLanguageForTrack(
  requestedLang: string | null | undefined,
  isQuranTrack: boolean
): QuranLyricsLanguageCode {
  if (!isQuranTrack) return 'original';
  const norm = String(requestedLang || 'original').trim().toLowerCase();
  if (!norm || norm === 'original' || norm === 'ar') return 'original';
  if (VALID_QURAN_LANG_SET.has(norm)) {
    return norm as QuranLyricsLanguageCode;
  }
  return 'original';
}

/**
 * Returns true if a payload should be rejected for a Quran-tagged track
 * (hard guard against garbled Whisper ASR ever appearing on Quran tracks).
 */
export function isForbiddenPayloadForQuranTrack(
  isQuranTrack: boolean,
  payloadSource?: string | null
): boolean {
  if (!isQuranTrack) return false;
  const src = String(payloadSource || '').trim().toLowerCase();
  return WHISPER_ASR_SOURCES.has(src);
}

/**
 * Returns the verified R2/DB Quran translation edition ID for one of our 13 ecosystem languages.
 */
export function getVerifiedQuranEditionForLanguage(
  langCode: string | null | undefined
): { editionId: string; translator: string; rtl: boolean } | null {
  const norm = String(langCode || '').trim().toLowerCase();
  if (!norm || norm === 'original' || norm === 'ar') return null;
  const match = QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.find((o) => o.code === norm);
  if (!match || !match.editionId || match.isQuarantined) return null;
  return {
    editionId: match.editionId,
    translator: match.translator,
    rtl: match.rtl,
  };
}

/** Strips Arabic harakat/tashkeel/tatweel and normalizes hamza/alef variants for Surah matching. */
function normalizeArabicForSurahLookup(input: string): string {
  return String(input || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}


/** Full 114-Surah lookup table (English transliteration + normalized Arabic names). */
const SURAH_LOOKUP_TABLE: ReadonlyArray<readonly [number, readonly string[], readonly string[]]> = [
  [1, ['fatihah', 'fatiha', 'fateha'], ['الفاتحه', 'فاتحه']],
  [2, ['baqarah', 'baqara'], ['البقره', 'بقره']],
  [3, ['imran', 'aal imran', 'al imran', 'ali imran'], ['ال عمران', 'عمران']],
  [4, ['nisa', 'nisaa'], ['النساء']],
  [5, ['maidah', 'maida'], ['المائده']],
  [6, ['anam', "an'am"], ['الانعام']],
  [7, ['araf', "a'raf"], ['الاعراف']],
  [8, ['anfal'], ['الانفال']],
  [9, ['tawbah', 'taubah', 'tawba', 'tauba'], ['التوبه']],
  [10, ['yunus', 'younus'], ['يونس']],
  [11, ['hud', 'hood'], ['هود']],
  [12, ['yusuf', 'yousuf', 'yousaf'], ['يوسف']],
  [13, ['rad', "ra'd"], ['الرعد']],
  [14, ['ibrahim', 'ibraheem'], ['ابراهيم']],
  [15, ['hijr'], ['الحجر']],
  [16, ['nahl'], ['النحل']],
  [17, ['isra', 'bani israil'], ['الاسراء']],
  [18, ['kahf', 'kahaf'], ['الكهف', 'كهف']],
  [19, ['maryam', 'mariam'], ['مريم']],
  [20, ['taha', 'ta-ha', 'ta ha'], ['طه']],
  [21, ['anbiya', 'ambiya'], ['الانبياء']],
  [22, ['hajj'], ['الحج']],
  [23, ['muminun', 'muminoon', 'mominun'], ['المؤمنون']],
  [24, ['nur', 'noor'], ['النور']],
  [25, ['furqan'], ['الفرقان']],
  [26, ['shuara', 'shoara'], ['الشعراء']],
  [27, ['naml'], ['النمل']],
  [28, ['qasas'], ['القصص']],
  [29, ['ankabut', 'ankaboot'], ['العنكبوت']],
  [30, ['rum', 'room'], ['الروم']],
  [31, ['luqman', 'lukman'], ['لقمان']],
  [32, ['sajdah', 'sajda'], ['السجده']],
  [33, ['ahzab'], ['الاحزاب']],
  [34, ['saba'], ['سبا']],
  [35, ['fatir', 'faatir'], ['فاطر']],
  [36, ['yasin', 'ya-sin', 'yaseen', 'ya seen'], ['يس', 'ياسين']],
  [37, ['saffat', 'saaffat'], ['الصافات']],
  [38, ['sad', 'saad'], ['ص']],
  [39, ['zumar'], ['الزمر']],
  [40, ['ghafir', 'mumin'], ['غافر']],
  [41, ['fussilat', 'ha mim'], ['فصلت']],
  [42, ['shura', 'shoora'], ['الشوري']],
  [43, ['zukhruf'], ['الزخرف']],
  [44, ['dukhan', 'dukhaan'], ['الدخان']],
  [45, ['jathiyah', 'jasiya', 'jathiya'], ['الجاثيه']],
  [46, ['ahqaf'], ['الاحقاف']],
  [47, ['muhammad'], ['محمد']],
  [48, ['fath', 'fatah'], ['الفتح']],
  [49, ['hujurat', 'hujuraat'], ['الحجرات']],
  [50, ['qaf', 'qaaf'], ['ق']],
  [51, ['dhariyat', 'zariyat'], ['الذاريات']],
  [52, ['tur', 'toor'], ['الطور']],
  [53, ['najm'], ['النجم']],
  [54, ['qamar'], ['القمر']],
  [55, ['rahman', 'rehman'], ['الرحمن', 'رحمن']],
  [56, ['waqiah', 'waqia', 'waqiya'], ['الواقعه', 'واقعه']],
  [57, ['hadid', 'hadeed'], ['الحديد']],
  [58, ['mujadila', 'mujadilah'], ['المجادله']],
  [59, ['hashr'], ['الحشر']],
  [60, ['mumtahanah', 'mumtahina'], ['الممتحنه']],
  [61, ['saff', 'saf'], ['الصف']],
  [62, ['jumuah', 'jumua', 'juma'], ['الجمعه']],
  [63, ['munafiqun', 'munafiqoon'], ['المنافقون']],
  [64, ['taghabun'], ['التغابن']],
  [65, ['talaq'], ['الطلاق']],
  [66, ['tahrim', 'tahreem'], ['التحريم']],
  [67, ['mulk'], ['الملك', 'ملك']],
  [68, ['qalam'], ['القلم']],
  [69, ['haqqah', 'haaqqah', 'haqqa'], ['الحاقه']],
  [70, ['maarij', "ma'arij"], ['المعارج']],
  [71, ['nuh', 'nooh'], ['نوح']],
  [72, ['jinn'], ['الجن']],
  [73, ['muzzammil', 'muzammil'], ['المزمل']],
  [74, ['muddaththir', 'mudassir', 'muddathir'], ['المدثر']],
  [75, ['qiyamah', 'qiyama'], ['القيامه']],
  [76, ['insan', 'dahr'], ['الانسان']],
  [77, ['mursalat', 'mursalaat'], ['المرسلات']],
  [78, ['naba'], ['النبا']],
  [79, ['naziat', "nazi'at"], ['النازعات']],
  [80, ['abasa'], ['عبس']],
  [81, ['takwir', 'takweer'], ['التكوير']],
  [82, ['infitar', 'infitaar'], ['الانفطار']],
  [83, ['mutaffifin', 'mutaffifeen'], ['المطففين']],
  [84, ['inshiqaq', 'inshiqaaq'], ['الانشقاق']],
  [85, ['buruj', 'burooj'], ['البروج']],
  [86, ['tariq', 'taariq'], ['الطارق']],
  [87, ['ala', "a'la"], ['الاعلي']],
  [88, ['ghashiyah', 'ghashiya'], ['الغاشيه']],
  [89, ['fajr'], ['الفجر']],
  [90, ['balad'], ['البلد']],
  [91, ['shams'], ['الشمس']],
  [92, ['layl', 'lail'], ['الليل']],
  [93, ['duha', 'zuha'], ['الضحي']],
  [94, ['sharh', 'inshirah'], ['الشرح', 'الانشراح']],
  [95, ['tin', 'teen'], ['التين']],
  [96, ['alaq'], ['العلق']],
  [97, ['qadr', 'qadar'], ['القدر']],
  [98, ['bayyinah', 'bayyina'], ['البينه']],
  [99, ['zalzalah', 'zilzal', 'zalzala'], ['الزلزله']],
  [100, ['adiyat', 'aadiyat'], ['العاديات']],
  [101, ['qariah', "qari'ah", 'qaria'], ['القارعه']],
  [102, ['takathur', 'takasur'], ['التكاثر']],
  [103, ['asr'], ['العصر']],
  [104, ['humazah', 'humaza'], ['الهمزه']],
  [105, ['fil', 'feel'], ['الفيل']],
  [106, ['quraysh', 'quraish'], ['قريش']],
  [107, ['maun', "ma'un", 'maoon'], ['الماعون']],
  [108, ['kawthar', 'kausar', 'kauthar'], ['الكوثر']],
  [109, ['kafirun', 'kafiroon'], ['الكافرون']],
  [110, ['nasr'], ['النصر']],
  [111, ['masad', 'lahab'], ['المسد', 'اللهب']],
  [112, ['ikhlas', 'ikhlaas'], ['الاخلاص']],
  [113, ['falaq'], ['الفلق']],
  [114, ['nas', 'naas'], ['الناس']],
];

/**
 * Detects a Surah number (1..114) from a track's explicit `surah_number` or
 * its English/Arabic title. Uses word-boundary checks for short English keys
 * so names like "Nasr" never collide with "Nas" or "Tin".
 */
export function detectQuranSurahNumber(track: TrackLikeForLyricsPolicy | null | undefined): number | null {
  if (!track) return null;
  if (
    typeof track.surah_number === 'number' &&
    Number.isInteger(track.surah_number) &&
    track.surah_number >= 1 &&
    track.surah_number <= 114
  ) {
    return track.surah_number;
  }

  const rawTitle = String(track.title || '');
  if (!rawTitle.trim()) return null;

  const lower = rawTitle.toLowerCase();
  const explicitSurahNum = lower.match(/(?:surah|sura|surat|chapter)\s*#?\s*(\d{1,3})\b/);
  if (explicitSurahNum) {
    const n = Number(explicitSurahNum[1]);
    if (n >= 1 && n <= 114) return n;
  }
  const explicitChCode = lower.match(/(?:\(|\b)ch[-\s]*0*(\d{1,3})(?:\)|\b)/);
  if (explicitChCode) {
    const n = Number(explicitChCode[1]);
    if (n >= 1 && n <= 114) return n;
  }



  // Check Arabic Surah names first (longest-first to avoid collisions like الحجر vs الحجرات, ق vs قريش)
  const normAr = normalizeArabicForSurahLookup(rawTitle);
  if (normAr && /[\u0600-\u06FF]/.test(normAr)) {
    const arCandidates: Array<[number, string]> = [];
    for (const [num, , arKeys] of SURAH_LOOKUP_TABLE) {
      for (const arKey of arKeys) arCandidates.push([num, arKey]);
    }
    arCandidates.sort((a, b) => b[1].length - a[1].length);
    for (const [num, arKey] of arCandidates) {
      if (arKey.length <= 2) {
        const re = new RegExp(`(?:^|\\s)(?:سوره\\s+)?${arKey}(?:$|\\s)`);
        if (re.test(normAr)) return num;
      } else if (normAr.includes(arKey)) {
        const re = new RegExp(`(?:^|[\\s\\-_(])${arKey}(?:$|[\\s\\-_),])`);
        if (re.test(normAr)) return num;
      }
    }
  }
  // Check English Surah names longest-first with apostrophe normalization & vowel-collapse fallback
  const enClean = lower.replace(/['`’]/g, '').replace(/[\-_]/g, ' ');
  const enTokens = new Set(enClean.split(/\s+/).filter(Boolean));
  const enCandidates: Array<[number, string]> = [];
  for (const [num, enKeys] of SURAH_LOOKUP_TABLE) {
    for (const key of enKeys) enCandidates.push([num, key.toLowerCase().replace(/['`’]/g, '').replace(/[\-_]/g, ' ')]);
  }
  enCandidates.push([60, 'mumtahana'], [93, 'dhuha']);
  enCandidates.sort((a, b) => b[1].length - a[1].length);

  for (const [num, key] of enCandidates) {
    if (key.includes(' ')) {
      if (enClean.includes(key)) return num;
    } else if (enTokens.has(key)) {
      return num;
    }
  }
  // Fallback: collapse doubled vowels (aa->a, oo->u, ee->i) and strip leading al/ar/etc. for transliteration variants like "Al-Faatiha" / "Al-Munaafiqoon"
  const collapseVowels = (s: string) => s.replace(/aa+/g, 'a').replace(/oo+/g, 'u').replace(/ee+/g, 'i').replace(/ff/g, 'f');
  const enCollapsedTokens = new Set(
    enClean
      .split(/\s+/)
      .filter(Boolean)
      .map(collapseVowels)
  );
  const enCollapsedStr = collapseVowels(enClean);
  for (const [num, key] of enCandidates) {
    const kCol = collapseVowels(key);
    if (kCol.includes(' ')) {
      if (enCollapsedStr.includes(kCol)) return num;
    } else if (enCollapsedTokens.has(kCol)) {
      return num;
    }
  }
  // Final pass: handle hyphenated/split two-word forms like "Taa-Haa" -> "taha", "Ya-Sin" -> "yasin", "Al-Maa'ida" -> "maida"
  const rawTokens = enClean.split(/\s+/).filter(Boolean).map(collapseVowels);
  for (let t = 0; t + 1 < rawTokens.length; t += 1) {
    const pair = rawTokens[t] + rawTokens[t + 1];
    for (const [num, key] of enCandidates) {
      if (!key.includes(' ') && pair === collapseVowels(key)) return num;
    }
  }

  // Fallback standalone leading number like "036 - Recitation"
  const leadingNum = lower.match(/^\s*0*(\d{1,3})\s*[-–:.]/);
  if (leadingNum) {
    const n = Number(leadingNum[1]);
    if (n >= 1 && n <= 114) return n;
  }

  return null;
}
