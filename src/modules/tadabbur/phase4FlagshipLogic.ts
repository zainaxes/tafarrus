/**
 * Taffarus Tadabbur — Pure Phase 4 Flagship Quran & Ahadith Logic
 *
 * Strictly zero React / DOM dependencies so Node unit tests (`node:test`)
 * verify every verse-reference parser, full-Quran search algorithm,
 * recitation state machine transition, canonical Sihah Sittah book mapping,
 * Hadith search/range calculator, and Arabic word gloss lookup deterministically.
 */

import type { TadabburLanguageCode } from './language/tadabburLanguageRegistry';
import type { CompactAyahRow, FullQuranBundle, SurahMeta } from './realCorpusService';
import type { HadithChapter, HadithEntry } from './hadith/types';
import { detectClientHadithCitation } from './hadith/types';

// ============================================================================
// 1. PERSISTENCE KEYS & HELPERS
// ============================================================================

export const QURAN_SHOW_TRANSLATION_KEY = 'taffarus_quran_show_translation_v1';
export const QURAN_SHOW_TAFSEER_KEY = 'taffarus_quran_show_tafseer_v1';
export const AHADITH_SHOW_TRANSLATION_KEY = 'taffarus_ahadith_show_translation_v1';
export const QURAN_RECITER_STORAGE_KEY = 'taffarus_quran_reciter_v1';
export const DEFAULT_HADITH_BOOK_SLUG = 'sahih-bukhari';

export interface SimpleStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readBooleanPref(
  storage: SimpleStorageLike | null | undefined,
  key: string,
  fallback: boolean
): boolean {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
  } catch {
    // ignore restricted storage
  }
  return fallback;
}

export function writeBooleanPref(
  storage: SimpleStorageLike | null | undefined,
  key: string,
  value: boolean
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================================
// 2. ARABIC TEXT & NUMERAL NORMALIZATION
// ============================================================================

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizeArabicDigits(input: string): string {
  return String(input || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function stripArabicDiacritics(input: string): string {
  return String(input || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ـ/g, '')
    .trim();
}

export function normalizeSearchQuery(input: string): string {
  return stripArabicDiacritics(normalizeArabicDigits(input))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// 3. DIRECT QURAN VERSE REFERENCE PARSER & DEEP SEARCH
// ============================================================================

export interface ParsedQuranVerseRef {
  surah: number;
  ayah: number;
}

/**
 * Parses direct Quran verse references such as:
 *   "2:255", "18:10", "٢:٢٥٥", "2 255", "2/255", "surah 2 ayah 255"
 */
export function parseQuranVerseReference(
  rawQuery: string,
  surahsMeta?: readonly SurahMeta[]
): ParsedQuranVerseRef | null {
  const normalized = normalizeArabicDigits(String(rawQuery || '').trim());
  if (!normalized) return null;

  const directMatch = normalized.match(
    /^(?:surah|sura|سورة|سورۃ)?\s*(\d{1,3})\s*[:/\-,\s]\s*(?:ayah|aya|verse|آية|آیت)?\s*(\d{1,3})$/i
  );
  if (!directMatch) return null;

  const surah = Number.parseInt(directMatch[1], 10);
  const ayah = Number.parseInt(directMatch[2], 10);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isInteger(ayah) || ayah < 1) return null;

  if (surahsMeta && surahsMeta.length > 0) {
    const meta = surahsMeta.find((s) => s.surah === surah);
    if (meta && ayah > meta.ayah_count) {
      return { surah, ayah: meta.ayah_count };
    }
  }

  return { surah, ayah };
}

export interface QuranAyahSearchHit {
  surah: number;
  ayah: number;
  surahNameEn: string;
  surahNameAr: string;
  arabicText: string;
  translationText: string;
  matchedIn: 'arabic' | 'en' | 'ur';
}

export interface QuranDeepSearchResult {
  directJump: {
    surah: number;
    ayah: number;
    meta: SurahMeta;
  } | null;
  surahMatches: SurahMeta[];
  ayahMatches: QuranAyahSearchHit[];
}

export function searchQuranIndexAndAyahs(args: {
  query: string;
  surahs: readonly SurahMeta[];
  bundle: FullQuranBundle | null;
  preferredLang: TadabburLanguageCode;
  maxAyahMatches?: number;
}): QuranDeepSearchResult {
  const raw = String(args.query || '').trim();
  if (!raw) {
    return {
      directJump: null,
      surahMatches: [...args.surahs],
      ayahMatches: [],
    };
  }

  const parsedRef = parseQuranVerseReference(raw, args.surahs);
  const directMeta = parsedRef
    ? args.surahs.find((s) => s.surah === parsedRef.surah) ?? null
    : null;
  const directJump =
    parsedRef && directMeta
      ? { surah: parsedRef.surah, ayah: parsedRef.ayah, meta: directMeta }
      : null;

  const norm = normalizeSearchQuery(raw);
  const compactNorm = norm.replace(/[-\s'’`]/g, '');
  const numericOnly = /^\d{1,3}$/.test(norm) ? Number.parseInt(norm, 10) : null;

  const surahMatches = args.surahs.filter((s) => {
    if (directJump && s.surah === directJump.surah) return true;
    if (numericOnly !== null) {
      return s.surah === numericOnly || String(s.surah).startsWith(norm);
    }
    const nameEn = normalizeSearchQuery(s.name_en);
    const nameEnCompact = nameEn.replace(/[-\s'’`]/g, '');
    const meaningEn = normalizeSearchQuery(s.meaning_en);
    const nameAr = normalizeSearchQuery(s.name_ar);
    return (
      nameEn.includes(norm) ||
      nameEnCompact.includes(compactNorm) ||
      meaningEn.includes(norm) ||
      nameAr.includes(norm)
    );
  });

  const ayahMatches: QuranAyahSearchHit[] = [];
  const maxHits = args.maxAyahMatches ?? 80;

  // Full-Quran keyword search (skip pure single-number surah queries or 1-char noise)
  if (args.bundle && !directJump && numericOnly === null && norm.length >= 2) {
    const metaByNum = new Map<number, SurahMeta>();
    for (const s of args.surahs) metaByNum.set(s.surah, s);

    const hasArabicChars = /[\u0600-\u06FF]/.test(raw);
    for (const surahBlock of args.bundle.surahs) {
      if (ayahMatches.length >= maxHits) break;
      const meta = metaByNum.get(surahBlock.surah);
      if (!meta) continue;
      for (const row of surahBlock.ayahs as CompactAyahRow[]) {
        if (ayahMatches.length >= maxHits) break;
        let matchedIn: 'arabic' | 'en' | 'ur' | null = null;
        if (hasArabicChars) {
          if (normalizeSearchQuery(row.ar).includes(norm)) {
            matchedIn = 'arabic';
          } else if (normalizeSearchQuery(row.ur).includes(norm)) {
            matchedIn = 'ur';
          }
        } else {
          if (row.en.toLowerCase().includes(norm)) {
            matchedIn = 'en';
          } else if (normalizeSearchQuery(row.ur).includes(norm)) {
            matchedIn = 'ur';
          }
        }

        if (matchedIn) {
          const translationText =
            args.preferredLang === 'ur'
              ? row.ur || row.en
              : matchedIn === 'ur'
                ? row.ur
                : row.en || row.ur;
          ayahMatches.push({
            surah: surahBlock.surah,
            ayah: row.a,
            surahNameEn: meta.name_en,
            surahNameAr: meta.name_ar,
            arabicText: row.ar,
            translationText,
            matchedIn,
          });
        }
      }
    }
  }

  return {
    directJump,
    surahMatches,
    ayahMatches,
  };
}

// ============================================================================
// 4. QURAN RECITATION STATE MACHINE (Pure, Deterministic)
// ============================================================================

export type RecitationStatus = 'idle' | 'loading' | 'playing' | 'paused';
export type RecitationPlaybackRate = 0.75 | 1 | 1.25;

export interface RecitationMachineState {
  status: RecitationStatus;
  surah: number | null;
  ayah: number | null;
  currentTimeMs: number;
  reciterId: string;
  playbackRate: RecitationPlaybackRate;
  repeatAyah: boolean;
  barVisible: boolean;
}

export type RecitationMachineAction =
  | { type: 'START_AYAH'; surah: number; ayah: number }
  | { type: 'AUDIO_PLAYING' }
  | { type: 'PAUSE'; currentTimeMs?: number }
  | { type: 'RESUME' }
  | { type: 'TIME_UPDATE'; currentTimeMs: number }
  | { type: 'AYAH_ENDED'; totalAyahsInSurah: number }
  | { type: 'NEXT_AYAH'; totalAyahsInSurah: number }
  | { type: 'PREV_AYAH' }
  | { type: 'MANUAL_PAGE_TURN'; surah: number; firstAyahOnNewPage: number }
  | { type: 'SET_RECITER'; reciterId: string }
  | { type: 'SET_RATE'; playbackRate: RecitationPlaybackRate }
  | { type: 'TOGGLE_REPEAT' }
  | { type: 'ERROR_FALLBACK_IDLE' }
  | { type: 'STOP_AND_CLOSE' };

export function createInitialRecitationState(
  reciterId = 'Alafasy_128kbps'
): RecitationMachineState {
  return {
    status: 'idle',
    surah: null,
    ayah: null,
    currentTimeMs: 0,
    reciterId,
    playbackRate: 1,
    repeatAyah: false,
    barVisible: false,
  };
}

export function recitationMachineReducer(
  state: RecitationMachineState,
  action: RecitationMachineAction
): RecitationMachineState {
  switch (action.type) {
    case 'START_AYAH':
      return {
        ...state,
        status: 'loading',
        surah: Math.max(1, Math.min(114, Math.floor(action.surah))),
        ayah: Math.max(1, Math.floor(action.ayah)),
        currentTimeMs: 0,
        barVisible: true,
      };

    case 'AUDIO_PLAYING':
      if (state.status === 'idle') return state;
      return {
        ...state,
        status: 'playing',
        barVisible: true,
      };

    case 'PAUSE':
      if (state.status !== 'playing' && state.status !== 'loading') return state;
      return {
        ...state,
        status: 'paused',
        currentTimeMs:
          typeof action.currentTimeMs === 'number' && Number.isFinite(action.currentTimeMs)
            ? Math.max(0, action.currentTimeMs)
            : state.currentTimeMs,
        barVisible: true,
      };

    case 'RESUME':
      if (state.status !== 'paused' || state.surah === null || state.ayah === null) {
        return state;
      }
      return {
        ...state,
        status: 'playing',
        barVisible: true,
      };

    case 'TIME_UPDATE':
      if (!Number.isFinite(action.currentTimeMs) || action.currentTimeMs < 0) return state;
      return {
        ...state,
        currentTimeMs: action.currentTimeMs,
      };

    case 'AYAH_ENDED': {
      if (state.surah === null || state.ayah === null) return state;
      if (state.repeatAyah) {
        return {
          ...state,
          status: 'loading',
          currentTimeMs: 0,
          barVisible: true,
        };
      }
      if (state.ayah < action.totalAyahsInSurah) {
        return {
          ...state,
          status: 'loading',
          ayah: state.ayah + 1,
          currentTimeMs: 0,
          barVisible: true,
        };
      }
      // Clean end of Surah
      return {
        ...state,
        status: 'idle',
        currentTimeMs: 0,
        barVisible: true,
      };
    }

    case 'NEXT_AYAH': {
      if (state.surah === null || state.ayah === null) return state;
      const nextAyah = Math.min(action.totalAyahsInSurah, state.ayah + 1);
      if (nextAyah === state.ayah) return state;
      return {
        ...state,
        status: 'loading',
        ayah: nextAyah,
        currentTimeMs: 0,
        barVisible: true,
      };
    }

    case 'PREV_AYAH': {
      if (state.surah === null || state.ayah === null) return state;
      const prevAyah = Math.max(1, state.ayah - 1);
      if (prevAyah === state.ayah) return state;
      return {
        ...state,
        status: 'loading',
        ayah: prevAyah,
        currentTimeMs: 0,
        barVisible: true,
      };
    }

    case 'MANUAL_PAGE_TURN': {
      // Only re-anchor smoothly while actively playing/loading; never yank back or auto-start from paused/idle
      if (state.status !== 'playing' && state.status !== 'loading') {
        return state;
      }
      if (
        state.surah === action.surah &&
        state.ayah === action.firstAyahOnNewPage
      ) {
        return state;
      }
      return {
        ...state,
        status: 'loading',
        surah: action.surah,
        ayah: Math.max(1, Math.floor(action.firstAyahOnNewPage)),
        currentTimeMs: 0,
        barVisible: true,
      };
    }

    case 'SET_RECITER':
      return {
        ...state,
        reciterId: action.reciterId,
        currentTimeMs: 0,
        status:
          state.status === 'playing' || state.status === 'loading'
            ? 'loading'
            : state.status,
      };

    case 'SET_RATE':
      return {
        ...state,
        playbackRate: action.playbackRate,
      };

    case 'TOGGLE_REPEAT':
      return {
        ...state,
        repeatAyah: !state.repeatAyah,
      };

    case 'ERROR_FALLBACK_IDLE':
      return {
        ...state,
        status: 'paused',
      };

    case 'STOP_AND_CLOSE':
      return {
        ...state,
        status: 'idle',
        surah: null,
        ayah: null,
        currentTimeMs: 0,
        barVisible: false,
      };

    default:
      return state;
  }
}

export type ReciteTopBarIntent = 'start_from_page' | 'pause' | 'resume';

export function resolveReciteToggleIntent(
  state: RecitationMachineState,
  activeSurah: number
): ReciteTopBarIntent {
  if (state.status === 'playing' || state.status === 'loading') {
    return 'pause';
  }
  if (state.status === 'paused' && state.surah === activeSurah && state.ayah !== null) {
    return 'resume';
  }
  return 'start_from_page';
}

export const NEXT_PLAYBACK_RATE: Record<RecitationPlaybackRate, RecitationPlaybackRate> = {
  0.75: 1,
  1: 1.25,
  1.25: 0.75,
};

// ============================================================================
// 5. CANONICAL SIHAH SITTAH BOOK CATALOG & LOCALIZATION
// ============================================================================

export interface CanonicalHadithBookDef {
  readonly slug:
    | 'sahih-bukhari'
    | 'sahih-muslim'
    | 'sunan-abi-dawud'
    | 'jami-tirmidhi'
    | 'sunan-nasai'
    | 'sunan-ibn-majah';
  readonly packSlug: 'bukhari' | 'muslim' | 'abudawud' | 'tirmidhi' | 'nasai' | 'ibnmajah';
  readonly titleAr: string;
  readonly titleUr: string;
  readonly titleEn: string;
  readonly titlesByLang: Readonly<Record<TadabburLanguageCode, string>>;
  readonly compilerEn: string;
  readonly compilerAr: string;
  readonly compilerUr: string;
  readonly coverImage: string;
  readonly defaultGrade: 'Sahih' | null;
  readonly defaultGrader: string | null;
}

export const CANONICAL_HADITH_BOOKS: readonly CanonicalHadithBookDef[] = Object.freeze([
  {
    slug: 'sahih-bukhari',
    packSlug: 'bukhari',
    titleEn: 'Sahih al-Bukhari',
    titleAr: 'صحيح البخاري',
    titleUr: 'صحیح بخاری',
    titlesByLang: {
      en: 'Sahih al-Bukhari',
      ar: 'صحيح البخاري',
      ur: 'صحیح بخاری',
      tr: 'Sahih-i Buhârî',
      id: 'Shahih al-Bukhari',
      ms: 'Sahih al-Bukhari',
      ru: 'Сахих аль-Бухари',
      uz: 'Саҳиҳи Бухорий',
      bs: 'Sahihul-Buhari',
      sq: 'Sahih el-Buhari',
      sw: 'Sahih al-Bukhari',
      dv: 'ޞަޙީޙުލް ބުޚާރީ',
      tt: 'Сахих әл-Бохари',
    },
    compilerEn: 'Imam Muhammad ibn Ismail al-Bukhari',
    compilerAr: 'الإمام محمد بن إسماعيل البخاري',
    compilerUr: 'امام محمد بن اسماعیل بخاری رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/sahih-bukhari.webp?v=2',
    defaultGrade: 'Sahih',
    defaultGrader: 'Imam al-Bukhari',
  },
  {
    slug: 'sahih-muslim',
    packSlug: 'muslim',
    titleEn: 'Sahih Muslim',
    titleAr: 'صحيح مسلم',
    titleUr: 'صحیح مسلم',
    titlesByLang: {
      en: 'Sahih Muslim',
      ar: 'صحيح مسلم',
      ur: 'صحیح مسلم',
      tr: 'Sahih-i Müslim',
      id: 'Shahih Muslim',
      ms: 'Sahih Muslim',
      ru: 'Сахих Муслим',
      uz: 'Саҳиҳи Муслим',
      bs: 'Sahih Muslim',
      sq: 'Sahih Muslim',
      sw: 'Sahih Muslim',
      dv: 'ޞަޙީޙު މުސްލިމް',
      tt: 'Сахих Мөслим',
    },
    compilerEn: 'Imam Muslim ibn al-Hajjaj al-Naysaburi',
    compilerAr: 'الإمام مسلم بن الحجاج النيسابوري',
    compilerUr: 'امام مسلم بن حجاج نیشاپوری رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/sahih-muslim.webp?v=2',
    defaultGrade: 'Sahih',
    defaultGrader: 'Imam Muslim',
  },
  {
    slug: 'sunan-abi-dawud',
    packSlug: 'abudawud',
    titleEn: 'Sunan Abi Dawud',
    titleAr: 'سنن أبي داود',
    titleUr: 'سنن ابی داؤد',
    titlesByLang: {
      en: 'Sunan Abi Dawud',
      ar: 'سنن أبي داود',
      ur: 'سنن ابی داؤد',
      tr: 'Sünen-i Ebû Dâvûd',
      id: 'Sunan Abi Dawud',
      ms: 'Sunan Abi Dawud',
      ru: 'Сунан Аби Дауд',
      uz: 'Сунани Абу Довуд',
      bs: 'Sunen Ebu Davuda',
      sq: 'Sunen Ebu Davud',
      sw: 'Sunan Abi Dawud',
      dv: 'ސުނަނު އަބީ ދާވޫދު',
      tt: 'Сөнән Әбу Дауд',
    },
    compilerEn: 'Imam Abu Dawud Sulayman al-Sijistani',
    compilerAr: 'الإمام أبو داود السجستاني',
    compilerUr: 'امام ابو داؤد سجستانی رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/sunan-abi-dawud.webp?v=2',
    defaultGrade: null,
    defaultGrader: null,
  },
  {
    slug: 'jami-tirmidhi',
    packSlug: 'tirmidhi',
    titleEn: "Jami' at-Tirmidhi",
    titleAr: 'جامع الترمذي',
    titleUr: 'جامع ترمذی',
    titlesByLang: {
      en: "Jami' at-Tirmidhi",
      ar: 'جامع الترمذي',
      ur: 'جامع ترمذی',
      tr: 'Câmiu’t-Tirmizî',
      id: "Jami' at-Tirmidzi",
      ms: "Jami' at-Tirmizi",
      ru: 'Джами ат-Тирмизи',
      uz: 'Жомеъут-Термизий',
      bs: 'Tirmizijin Sunen',
      sq: 'Xhami et-Tirmidhi',
      sw: "Jami' at-Tirmidhi",
      dv: 'ޖާމިޢުއް ތިރްމިޛީ',
      tt: 'Җәмигъ әт-Тирмизи',
    },
    compilerEn: 'Imam Abu Isa Muhammad at-Tirmidhi',
    compilerAr: 'الإمام أبو عيسى الترمذي',
    compilerUr: 'امام ابو عیسیٰ ترمذی رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/jami-tirmidhi.webp?v=2',
    defaultGrade: null,
    defaultGrader: null,
  },
  {
    slug: 'sunan-nasai',
    packSlug: 'nasai',
    titleEn: "Sunan an-Nasa'i",
    titleAr: 'سنن النسائي',
    titleUr: 'سنن نسائی',
    titlesByLang: {
      en: "Sunan an-Nasa'i",
      ar: 'سنن النسائي',
      ur: 'سنن نسائی',
      tr: 'Sünen-i Nesâî',
      id: "Sunan an-Nasa'i",
      ms: "Sunan an-Nasa'i",
      ru: 'Сунан ан-Насаи',
      uz: 'Сунани Насоий',
      bs: 'Nesaijev Sunen',
      sq: 'Sunen en-Nesai',
      sw: "Sunan an-Nasa'i",
      dv: 'ސުނަނުއް ނަސާއީ',
      tt: 'Сөнән ән-Нәсаи',
    },
    compilerEn: "Imam Ahmad ibn Shu'ayb an-Nasa'i",
    compilerAr: 'الإمام أحمد بن شعيب النسائي',
    compilerUr: 'امام احمد بن شعیب نسائی رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/sunan-nasai.webp?v=2',
    defaultGrade: null,
    defaultGrader: null,
  },
  {
    slug: 'sunan-ibn-majah',
    packSlug: 'ibnmajah',
    titleEn: 'Sunan Ibn Majah',
    titleAr: 'سنن ابن ماجه',
    titleUr: 'سنن ابن ماجہ',
    titlesByLang: {
      en: 'Sunan Ibn Majah',
      ar: 'سنن ابن ماجه',
      ur: 'سنن ابن ماجہ',
      tr: 'Sünen-i İbn Mâce',
      id: 'Sunan Ibnu Majah',
      ms: 'Sunan Ibn Majah',
      ru: 'Сунан Ибн Маджа',
      uz: 'Сунани Ибн Можа',
      bs: 'Sunen Ibn Madže',
      sq: 'Sunen Ibn Maxhe',
      sw: 'Sunan Ibn Majah',
      dv: 'ސުނަނު އިބްނު މާޖާ',
      tt: 'Сөнән Ибн Мәҗә',
    },
    compilerEn: 'Imam Muhammad ibn Yazid Ibn Majah',
    compilerAr: 'الإمام محمد بن يزيد ابن ماجه',
    compilerUr: 'امام محمد بن یزید ابن ماجہ رحمۃ اللہ علیہ',
    coverImage: '/images/tadabbur-covers/sunan-ibn-majah.webp?v=2',
    defaultGrade: null,
    defaultGrader: null,
  },
]);

export function resolveCanonicalHadithBook(
  slugOrPack: string | null | undefined
): CanonicalHadithBookDef {
  const clean = String(slugOrPack || '').trim().toLowerCase();
  return (
    CANONICAL_HADITH_BOOKS.find(
      (b) => b.slug === clean || b.packSlug === clean
    ) ?? CANONICAL_HADITH_BOOKS[0]
  );
}

export function getLocalizedHadithBookTitle(
  slugOrPack: string,
  lang: TadabburLanguageCode
): string {
  const book = resolveCanonicalHadithBook(slugOrPack);
  return book.titlesByLang[lang] || book.titleEn;
}

export interface ChapterWithRange extends HadithChapter {
  rangeStart: number | null;
  rangeEnd: number | null;
}

/**
 * Computes canonical Hadith number range (`from – to`) for every chapter in a book.
 */
export function computeChaptersWithRanges(
  chapters: readonly HadithChapter[],
  entries: readonly HadithEntry[]
): ChapterWithRange[] {
  const boundsByChapter = new Map<string, { min: number; max: number; count: number }>();
  for (const e of entries) {
    const key = e.chapter_id || `${e.book_slug}-ch-${e.chapter_number ?? 0}`;
    const num = Number.isFinite(e.hadith_number_int) && e.hadith_number_int > 0
      ? e.hadith_number_int
      : Number.parseInt(e.hadith_number, 10);
    if (!Number.isFinite(num) || num <= 0) continue;
    const prev = boundsByChapter.get(key);
    if (!prev) {
      boundsByChapter.set(key, { min: num, max: num, count: 1 });
    } else {
      prev.min = Math.min(prev.min, num);
      prev.max = Math.max(prev.max, num);
      prev.count += 1;
    }
  }

  let runningCursor = 1;
  return chapters.map((ch) => {
    const exact = boundsByChapter.get(ch.id);
    if (exact) {
      runningCursor = Math.max(runningCursor, exact.max + 1);
      return {
        ...ch,
        rangeStart: exact.min,
        rangeEnd: exact.max,
      };
    }
    const count = Math.max(0, Number(ch.hadith_count || 0));
    if (count > 0) {
      const start = runningCursor;
      const end = runningCursor + count - 1;
      runningCursor = end + 1;
      return {
        ...ch,
        rangeStart: start,
        rangeEnd: end,
      };
    }
    return {
      ...ch,
      rangeStart: null,
      rangeEnd: null,
    };
  });
}

// ============================================================================
// 6. AHADITH SEARCH (Active Book vs All Books)
// ============================================================================

export type HadithSearchScope = 'active_book' | 'all_books';

export interface HadithSearchOutput {
  chapterMatches: ChapterWithRange[];
  hadithMatches: HadithEntry[];
}

export function searchHadithIndexLocal(args: {
  query: string;
  scope: HadithSearchScope;
  activeBookSlug: string;
  chapters: readonly ChapterWithRange[];
  entries: readonly HadithEntry[];
  maxHadithMatches?: number;
}): HadithSearchOutput {
  const raw = String(args.query || '').trim();
  const norm = normalizeSearchQuery(raw);
  if (!norm) {
    return {
      chapterMatches: [...args.chapters],
      hadithMatches: [],
    };
  }

  const citation = detectClientHadithCitation(normalizeArabicDigits(raw));
  const pureNum = /^\d{1,5}$/.test(norm) ? Number.parseInt(norm, 10) : null;
  const maxHadithMatches = args.maxHadithMatches ?? 60;

  const chapterMatches = args.chapters.filter((ch) => {
    if (args.scope === 'active_book' && ch.book_slug !== args.activeBookSlug) return false;
    if (pureNum !== null && ch.chapter_number === pureNum) return true;
    const en = normalizeSearchQuery(ch.title_en || '');
    const ar = normalizeSearchQuery(ch.title_ar || '');
    const ur = normalizeSearchQuery(ch.title_ur || '');
    return en.includes(norm) || ar.includes(norm) || ur.includes(norm);
  });

  const hadithMatches: HadithEntry[] = [];
  for (const entry of args.entries) {
    if (hadithMatches.length >= maxHadithMatches) break;
    if (citation) {
      if (
        entry.book_slug === citation.book_slug &&
        entry.hadith_number_int === citation.hadith_number_int
      ) {
        hadithMatches.unshift(entry);
      }
      continue;
    }

    if (args.scope === 'active_book' && entry.book_slug !== args.activeBookSlug) {
      continue;
    }

    if (pureNum !== null) {
      if (entry.hadith_number_int === pureNum || entry.hadith_number === String(pureNum)) {
        hadithMatches.push(entry);
      }
      continue;
    }

    const haystack = [
      entry.text_arabic,
      entry.text_english,
      entry.text_urdu,
      entry.narrator_en,
      entry.narrator_ur,
      entry.chapter_title_en,
      entry.chapter_title_ur,
      entry.chapter_title_ar,
      entry.user_queries_text,
    ]
      .filter(Boolean)
      .join(' ');

    if (normalizeSearchQuery(haystack).includes(norm)) {
      hadithMatches.push(entry);
    }
  }

  return {
    chapterMatches,
    hadithMatches,
  };
}

// ============================================================================
// 7. CLASSICAL HADITH ARABIC WORD GLOSS HELPER
// ============================================================================

interface ClassicalWordLexiconEntry {
  readonly root: string;
  readonly en: string;
  readonly ur: string;
  readonly ar: string;
}

const HADITH_WORD_LEXICON: Readonly<Record<string, ClassicalWordLexiconEntry>> = {
  انما: { root: 'أ-ن-م', en: 'Verily / only (restriction particle)', ur: 'بے شک / صرف', ar: 'أداة حصر وتوكيد' },
  الاعمال: { root: 'ع-م-ل', en: 'Deeds, actions', ur: 'اعمال', ar: 'جمع عَمَل: الأفعال والعبادات' },
  بالنيات: { root: 'ن-و-ي', en: 'By intentions', ur: 'نیتوں کے ساتھ', ar: 'جمع نِيَّة: القصد والإرادة في القلب' },
  لكل: { root: 'ك-ل-ل', en: 'For every', ur: 'ہر ایک کے لیے', ar: 'العموم والشمول لكل فرد' },
  امري: { root: 'م-ر-أ', en: 'Person / individual', ur: 'شخص / انسان', ar: 'الإنسان، رجلاً كان أو امرأة' },
  نوي: { root: 'ن-و-ي', en: 'He intended', ur: 'اس نے نیت کی', ar: 'قصد وعزم بقلبه' },
  هجرته: { root: 'ه-ج-ر', en: 'His migration (Hijrah)', ur: 'اس کی ہجرت', ar: 'الانتقال والترك ابتغاء وجه الله' },
  الله: { root: 'أ-ل-ه', en: 'Allah (The One True God)', ur: 'اللہ تعالیٰ', ar: 'لفظ الجلالة، اسم الذات الواجب الوجود' },
  ورسوله: { root: 'ر-س-ل', en: 'And His Messenger ﷺ', ur: 'اور اس کے رسول ﷺ', ar: 'النبي المبعوث بالرسالة ﷺ' },
  رسول: { root: 'ر-س-ل', en: 'Messenger', ur: 'رسول ﷺ', ar: 'المُرسَل بالوحي من الله تعالى' },
  النبي: { root: 'ن-ب-أ', en: 'The Prophet ﷺ', ur: 'نبی کریم ﷺ', ar: 'المُخبِر عن الله بالوحي ﷺ' },
  قال: { root: 'ق-و-ل', en: 'He said', ur: 'فرمایا / کہا', ar: 'تكلّم ونطق بالحديث' },
  حدثنا: { root: 'ح-د-ث', en: 'Narrated to us', ur: 'ہم سے بیان کیا', ar: 'صيغة تحمّل وأداء في سند الحديث' },
  اخبرنا: { root: 'خ-ب-ر', en: 'Informed us', ur: 'ہمیں خبر دی', ar: 'صيغة رواية في الإسناد' },
  عن: { root: 'ع-ن', en: 'On the authority of', ur: 'سے روایت ہے', ar: 'حرف رواية في الإسناد' },
  لا: { root: 'ل-أ', en: 'No / not', ur: 'نہیں', ar: 'حرف نفي أو نهي' },
  يومن: { root: 'أ-م-ن', en: 'Truly believes', ur: 'کامل ایمان رکھتا ہے', ar: 'يُصدِّق بالقلب تصديقاً كاملاً' },
  الايمان: { root: 'أ-م-ن', en: 'Faith (Iman)', ur: 'ایمان', ar: 'التصديق القلبي والإقرار والعمل' },
  الطهور: { root: 'ط-ه-ر', en: 'Purity / purification', ur: 'پاکیزگی / طہارت', ar: 'النظافة والنقاء الحسي والمعنوي' },
  شطر: { root: 'ش-ط-ر', en: 'Half / portion', ur: 'نصف / آدھا حصہ', ar: 'النصف والجزء' },
  الصلاه: { root: 'ص-ل-و', en: 'The Prayer (Salah)', ur: 'نماز', ar: 'العبادة المخصوصة ذات الأقوال والأفعال' },
  نور: { root: 'ن-و-ر', en: 'Light / illumination', ur: 'نور / روشنی', ar: 'الضياء والهداية في الدنيا والآخرة' },
  الصدقه: { root: 'ص-د-ق', en: 'Charity (Sadaqah)', ur: 'صدقہ', ar: 'ما يُتصدّق به ابتغاء وجه الله' },
  الصبر: { root: 'ص-ب-ر', en: 'Patience / steadfastness', ur: 'صبر و استقامت', ar: 'حبس النفس على الطاعة وعن المعصية' },
  القران: { root: 'ق-ر-أ', en: 'The Quran', ur: 'قرآنِ مجید', ar: 'كلام الله المنزل على نبيه ﷺ' },
  المسلم: { root: 'س-ل-م', en: 'The Muslim', ur: 'مسلمان', ar: 'المنقاد لأمر الله المستسلم له' },
  التقوي: { root: 'و-ق-ي', en: 'God-consciousness (Taqwa)', ur: 'تقویٰ / پرہیزگاری', ar: 'اتقاء سخط الله بامتثال أمره واجتناب نهيه' },
  رمضان: { root: 'ر-م-ض', en: 'Ramadan (the sacred fasting month)', ur: 'ماہِ رمضان', ar: 'شهر الصيام والقرآن المبارك' },
  صام: { root: 'ص-و-م', en: 'Fasted', ur: 'روزہ رکھا', ar: 'أمسك عن المفطرات بنية العبادة' },
  حج: { root: 'ح-ج-ج', en: 'Performed Hajj pilgrimage', ur: 'حج کیا', ar: 'قصد البيت الحرام لأداء المناسك' },
  امك: { root: 'أ-م-م', en: 'Your mother', ur: 'تمہاری ماں', ar: 'الوالدة الكريمة' },
  ابوك: { root: 'أ-ب-و', en: 'Your father', ur: 'تمہارے والد', ar: 'الوالد الكريم' },
  اصحابي: { root: 'ص-ح-ب', en: 'My Companions (Sahabah)', ur: 'میرے صحابہ کرام', ar: 'الصحابة الذين آمنوا بالنبي ﷺ وصحبوه' },
  وليا: { root: 'و-ل-ي', en: 'A friend / saint (Wali of Allah)', ur: 'ولیِ اللہ', ar: 'المؤمن التقي الموالي لله بطاعته' },
  الجماعه: { root: 'ج-م-ع', en: 'The unified Muslim community (Jama’ah)', ur: 'جماعت / سوادِ اعظم', ar: 'جماعة المسلمين وسوادهم الأعظم' },
  سبحان: { root: 'س-ب-ح', en: 'Glory be to (exalted far above imperfection)', ur: 'پاک ہے', ar: 'تنزيه الله تعالى عن كل نقص' },
  الحمد: { root: 'ح-م-د', en: 'All praise and gratitude', ur: 'تمام تعریفیں', ar: 'الثناء على الله بجميل صفاته' },
  الميزان: { root: 'و-ز-ن', en: 'The Scale (of deeds)', ur: 'میزانِ عمل', ar: 'ميزان الأعمال يوم القيامة' },
};

export interface HadithArabicWordGloss {
  word: string;
  normalized: string;
  root?: string;
  meaning: string;
  isLexiconMatch: boolean;
}

export function resolveHadithArabicWordGloss(args: {
  rawWord: string;
  lang: TadabburLanguageCode;
  fallbackContextTranslation?: string | null;
}): HadithArabicWordGloss {
  const cleanedWord = String(args.rawWord || '')
    .replace(/[«»""''.,،؛:؟!()\[\]{}\-—–…]/g, '')
    .trim();
  const normalized = stripArabicDiacritics(cleanedWord)
    .replace(/[^\u0621-\u064A]/g, '');

  const direct = HADITH_WORD_LEXICON[normalized];
  const withoutPrefix =
    !direct && normalized.length > 3 && /^[وفبكل]/.test(normalized)
      ? HADITH_WORD_LEXICON[normalized.slice(1)]
      : undefined;
  const hit = direct || withoutPrefix;

  if (hit) {
    const meaning =
      args.lang === 'ur' ? hit.ur : args.lang === 'ar' ? hit.ar : hit.en;
    return {
      word: cleanedWord || args.rawWord,
      normalized,
      root: hit.root,
      meaning,
      isLexiconMatch: true,
    };
  }

  const contextExcerpt = (args.fallbackContextTranslation || '').trim();
  const truncated =
    contextExcerpt.length > 150
      ? `${contextExcerpt.slice(0, 147).trim()}…`
      : contextExcerpt;

  return {
    word: cleanedWord || args.rawWord,
    normalized,
    meaning:
      truncated ||
      (args.lang === 'ur'
        ? 'حدیث کے سیاق میں مستعمل عربی لفظ'
        : args.lang === 'ar'
          ? 'لفظ من متن الحديث الشريف'
          : 'Classical Arabic term in this Prophetic narration'),
    isLexiconMatch: false,
  };
}
