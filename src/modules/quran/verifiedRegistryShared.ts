/**
 * Lawaih Global 13-Language Strictly Ahl-us-Sunnah Quran Registry Shared Contract
 * (`src/modules/quran/verifiedRegistryShared.ts`)
 */

export type GlobalQuranLanguageCode =
  | 'ar'
  | 'ur'
  | 'en'
  | 'tr'
  | 'id'
  | 'ms'
  | 'ru'
  | 'uz'
  | 'bs'
  | 'sq'
  | 'sw'
  | 'dv'
  | 'tt';

export type GlobalQuranDirection = 'ltr' | 'rtl';

export type GlobalQuranScript =
  | 'arabic'
  | 'nastaleeq'
  | 'latin'
  | 'cyrillic'
  | 'thaana';

export type GlobalQuranEditionType =
  | 'translation'
  | 'tafsir'
  | 'translation_tafsir'
  | 'asbab';

export type GlobalQuranPackKind = 'translations' | 'tafsir' | 'asbab';

export interface GlobalQuranLanguageMeta {
  readonly code: GlobalQuranLanguageCode;
  readonly name: string;
  readonly nativeName: string;
  readonly dir: GlobalQuranDirection;
  readonly script: GlobalQuranScript;
}

export const GLOBAL_QURAN_LANGUAGES: readonly GlobalQuranLanguageMeta[] = [
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', script: 'arabic' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl', script: 'nastaleeq' },
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', script: 'latin' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr', script: 'latin' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', dir: 'ltr', script: 'latin' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', dir: 'ltr', script: 'latin' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr', script: 'cyrillic' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Ўзбекча', dir: 'ltr', script: 'cyrillic' },
  { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski', dir: 'ltr', script: 'latin' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip', dir: 'ltr', script: 'latin' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', dir: 'ltr', script: 'latin' },
  { code: 'dv', name: 'Dhivehi', nativeName: 'ދިވެހި', dir: 'rtl', script: 'thaana' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татарча', dir: 'ltr', script: 'cyrillic' },
] as const;

export const GLOBAL_QURAN_LANGUAGE_BY_CODE: Readonly<
  Record<GlobalQuranLanguageCode, GlobalQuranLanguageMeta>
> = Object.freeze(
  Object.fromEntries(GLOBAL_QURAN_LANGUAGES.map((l) => [l.code, l])) as Record<
    GlobalQuranLanguageCode,
    GlobalQuranLanguageMeta
  >
);

export const VERIFIED_TAFSIR_LANGUAGES: readonly GlobalQuranLanguageCode[] = [
  'ar',
  'ur',
  'en',
  'id',
  'ms',
] as const;

export const HONEST_TAFSIR_FALLBACK_MESSAGE =
  'Verified Tafseer available in Arabic, Urdu, English, Indonesian & Malay';

export interface DirectBookLink {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
}

export interface UnavailableTafsirFallback {
  readonly lang: GlobalQuranLanguageCode;
  readonly statusCode: 404;
  readonly heading: string;
  readonly reason: string;
  readonly books: readonly DirectBookLink[];
}

export const UNAVAILABLE_TAFSIR_BOOK_FALLBACKS: Readonly<
  Partial<Record<GlobalQuranLanguageCode, UnavailableTafsirFallback>>
> = Object.freeze({
  ur: {
    lang: 'ur',
    statusCode: 404,
    heading: '404 — Ayah-by-Ayah Urdu Tafsir Not Available',
    reason:
      'These Urdu Tafsirs exist only as scanned Nastaleeq PDFs. Automated OCR is intentionally disabled to avoid altering Quranic or Tafsir wording. Tap any book below to open it directly in the Books reader:',
    books: [
      {
        id: '14907a25-467a-4a54-9613-0c172f4755a9',
        title: 'Khazain-ul-Irfan (مع کنز الایمان)',
        subtitle: 'Urdu · Direct PDF Book',
        href: '/book/14907a25-467a-4a54-9613-0c172f4755a9',
      },
      {
        id: '25ce0be9-fdb1-4b21-9613-81f5cd94b954',
        title: 'Tafsir Noor-ul-Irfan',
        subtitle: 'Urdu · Direct PDF Book',
        href: '/book/25ce0be9-fdb1-4b21-9613-81f5cd94b954',
      },
      {
        id: 'f203f1e1-1c1d-4b44-9201-59ab5cbb450e',
        title: 'Tafsir Sirat-ul-Jinan (Jild 1)',
        subtitle: 'Urdu · Direct PDF Book',
        href: '/book/f203f1e1-1c1d-4b44-9201-59ab5cbb450e',
      },
    ],
  },
  tr: {
    lang: 'tr',
    statusCode: 404,
    heading: '404 — Ayah-by-Ayah Turkish Tafsir Not Available',
    reason:
      'No verified ayah-by-ayah Turkish Tafsir dataset is currently published. Automated OCR is disabled to preserve exact wording. Tap below to open the original scanned volume directly in Books:',
    books: [
      {
        id: 'f5310ec0-931b-44d2-953c-53ea85d99b71',
        title: "Hak Dini Kur'an Dili (Cilt 1) — Elmalılı Hamdi Yazır",
        subtitle: 'Turkish · Direct PDF Book',
        href: '/book/f5310ec0-931b-44d2-953c-53ea85d99b71',
      },
    ],
  },
  tt: {
    lang: 'tt',
    statusCode: 404,
    heading: '404 — Verified Tatar Edition Unavailable',
    reason:
      "The previously listed Tanzil Tatar edition (tt.nugman) was quarantined because it was misattributed to 'Yakub Ibn Nugman' (an 11th-century historian who never translated the Quran) and its Surah 93:7 rendering conflicted with Ahl-us-Sunnah 'ismat al-anbiya. It will remain unavailable until an official ayah-keyed Tatar Kalam Sharif (DUM RT) edition is provided.",
    books: [],
  },
});

export function getUnavailableLanguageInfo(lang: string | null | undefined): UnavailableTafsirFallback | null {
  const code = String(lang ?? '').trim().toLowerCase() as GlobalQuranLanguageCode;
  return UNAVAILABLE_TAFSIR_BOOK_FALLBACKS[code] ?? null;
}

export const ASBAB_EMPTY_STATE_MESSAGE =
  "No specific occasion of revelation (Shan-e-Nuzul) is recorded for this ayah in Imam al-Wahidi's Asbab al-Nuzul.";

export const BANNED_EDITION_PATTERNS: readonly string[] = [
  'mokhtasar',
  'saadi',
  'uthaymeen',
  'jazairi',
  'muyassar',
  'hamidullah',
  'sq.ahmeti',
  'ug.saleh',
  'zh.jian',
  'ha.gumi',
  'ps.abdulwali',
  'fa.khorramdel',
  'kuliev',
  'abuadel',
  'bubenheim',
  'hilali',
  'muhsin',
  'maududi',
  'usmani',
  'daryabadi',
  'junagarhi',
  'qutb',
  'israr',
  'wahiduddin',
  'rowwad',
  'islamhouse',
  'kfgqpc',
  'tawheed',
  'zakaria',
  'muhiuddin',
  'tt.nugman',
] as const;

export interface GlobalManifestSurahEntry {
  readonly key: string;
  readonly bytesGz: number;
  readonly sha256: string;
  readonly ayahCount: number;
}

export interface GlobalManifestEditionEntry {
  readonly id: string;
  readonly source: 'tanzil' | 'spa5k' | 'r2_urdu_phase3' | 'r2_qul_phase2';
  readonly lang: GlobalQuranLanguageCode;
  readonly dir: GlobalQuranDirection;
  readonly script: GlobalQuranScript;
  readonly type: GlobalQuranEditionType;
  readonly title: string;
  readonly scholar: string;
  readonly school: string;
  readonly surahsAvailable: number;
  readonly totalAyahs: number;
  readonly totalBytesGz: number;
  readonly surahs: Readonly<Record<string, GlobalManifestSurahEntry>>;
}

export interface GlobalQuranManifest {
  readonly schemaVersion: string;
  readonly generatedAt: string;
  readonly bucket: string;
  readonly languages: readonly GlobalQuranLanguageMeta[];
  readonly translations: readonly GlobalManifestEditionEntry[];
  readonly tafsirs: readonly GlobalManifestEditionEntry[];
  readonly asbab: readonly GlobalManifestEditionEntry[];
}

export interface R2SurahEditionPack {
  readonly schemaVersion: string;
  readonly editionId: string;
  readonly lang: GlobalQuranLanguageCode;
  readonly dir: GlobalQuranDirection;
  readonly script: GlobalQuranScript;
  readonly type: GlobalQuranEditionType;
  readonly surah: number;
  readonly ayahCount: number;
  readonly ayahs: Readonly<Record<string, string>>;
}

export function assertNotBannedRuntimeEdition(rawId: string): string {
  const cleaned = String(rawId ?? '').trim();
  if (!cleaned) {
    throw new Error('Blocked empty Quran edition identifier.');
  }
  if (
    cleaned.includes('..') ||
    cleaned.includes('/') ||
    cleaned.includes('\\') ||
    cleaned.includes('?') ||
    cleaned.includes('#') ||
    /^[a-z]+:\/\//i.test(cleaned)
  ) {
    throw new Error(`Blocked unsafe Quran edition path injection: "${rawId}".`);
  }
  const lowered = cleaned.toLowerCase();
  for (const banned of BANNED_EDITION_PATTERNS) {
    if (lowered.includes(banned)) {
      throw new Error(
        `Blocked banned Quran edition "${rawId}" (matched denylist pattern "${banned}").`
      );
    }
  }
  return cleaned;
}

export function isVerifiedTafsirLanguage(lang: string): lang is GlobalQuranLanguageCode {
  return (VERIFIED_TAFSIR_LANGUAGES as readonly string[]).includes(lang);
}

export const DEFAULT_TRANSLATION_BY_LANG: Readonly<
  Partial<Record<GlobalQuranLanguageCode, string>>
> = Object.freeze({
  ur: 'ur.kanzuliman',
  en: 'en.ahmedraza',
  tr: 'tr.yazir',
  id: 'id.indonesian',
  ms: 'ms.basmeih',
  ru: 'ru.kalam',
  uz: 'uz.sodik',
  bs: 'bs.korkut',
  sq: 'sq.nahi',
  sw: 'sw.barwani',
  dv: 'dv.divehi',
});

export const DEFAULT_TAFSIR_BY_LANG: Readonly<
  Partial<Record<GlobalQuranLanguageCode, string>>
> = Object.freeze({
  ar: 'ar-tafsir-al-jalalayn',
  ur: 'ur-khazain-ul-irfan',
  en: 'en-al-jalalayn',
  id: 'id.jalalayn',
  ms: 'ms.basmeih',
});

export const DEFAULT_ASBAB_BY_LANG: Readonly<
  Partial<Record<GlobalQuranLanguageCode, string>>
> = Object.freeze({
  ar: 'ar-asbab-al-nuzul-by-al-wahidi',
  en: 'en-asbab-al-nuzul-by-al-wahidi',
});

export function inferLangFromEditionId(
  editionId: string | null | undefined
): GlobalQuranLanguageCode | null {
  const cleaned = String(editionId ?? '').trim().toLowerCase();
  if (!cleaned) return null;
  const prefix = cleaned.split(/[.\-_]/)[0];
  if (prefix && Object.prototype.hasOwnProperty.call(GLOBAL_QURAN_LANGUAGE_BY_CODE, prefix)) {
    return prefix as GlobalQuranLanguageCode;
  }
  return null;
}
