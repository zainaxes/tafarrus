/**
 * Taffarus Tadabbur — Authoritative Global 13-Language Registry,
 * Centralized Localization Dictionary, and Numeral Formatting Engine.
 *
 * Pure TypeScript (zero React/DOM dependencies) so Node unit tests,
 * Phases 2–5 readers, and offline workers share one single source of truth.
 *
 * Strictly aligned with `GLOBAL_QURAN_LANGUAGES` in `src/modules/quran/verifiedRegistryShared.ts`.
 */

import {
  GLOBAL_QURAN_LANGUAGES,
  type GlobalQuranLanguageCode,
  type GlobalQuranScript,
} from '../../quran/verifiedRegistryShared';

export type TadabburLanguageCode = GlobalQuranLanguageCode;
export type TadabburTextDirection = 'ltr' | 'rtl';
export type TadabburNumeralSystem = 'arab' | 'latn';

export interface TadabburLanguageMeta {
  readonly code: TadabburLanguageCode;
  readonly englishName: string;
  readonly nativeName: string;
  readonly shortLabel: string;
  readonly dir: TadabburTextDirection;
  readonly script: GlobalQuranScript;
  readonly numeralSystem: TadabburNumeralSystem;
  readonly fontFamily: string;
}

export const DEFAULT_TADABBUR_LANGUAGE: TadabburLanguageCode = 'en';

export const TADABBUR_LANGUAGE_STORAGE_KEY = 'tadabbur_language';
export const TADABBUR_LANGUAGE_SELECTED_KEY = 'tadabbur_language_selected';

const SANS_STACK = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
const ARABIC_UI_STACK = "'Amiri', 'Noto Naskh Arabic', 'Scheherazade New', serif";
const URDU_UI_STACK = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Amiri', 'Noto Naskh Arabic', serif";
const THAANA_UI_STACK = "'MV Boli', 'Faruma', 'Plus Jakarta Sans', sans-serif";

const SHORT_LABELS: Record<TadabburLanguageCode, string> = {
  ar: 'العربية',
  ur: 'اردو',
  en: 'EN',
  tr: 'TR',
  id: 'ID',
  ms: 'MS',
  ru: 'RU',
  uz: 'UZ',
  bs: 'BS',
  sq: 'SQ',
  sw: 'SW',
  dv: 'ދިވެހި',
  tt: 'TT',
};

function resolveNumeralSystem(code: TadabburLanguageCode): TadabburNumeralSystem {
  if (code === 'ar' || code === 'ur') return 'arab';
  return 'latn';
}

function resolveFontFamily(script: GlobalQuranScript): string {
  if (script === 'arabic') return ARABIC_UI_STACK;
  if (script === 'nastaleeq') return URDU_UI_STACK;
  if (script === 'thaana') return THAANA_UI_STACK;
  return SANS_STACK;
}

export const TADABBUR_LANGUAGES: readonly TadabburLanguageMeta[] = Object.freeze(
  GLOBAL_QURAN_LANGUAGES.map((lang) =>
    Object.freeze({
      code: lang.code,
      englishName: lang.name,
      nativeName: lang.nativeName,
      shortLabel: SHORT_LABELS[lang.code],
      dir: lang.dir,
      script: lang.script,
      numeralSystem: resolveNumeralSystem(lang.code),
      fontFamily: resolveFontFamily(lang.script),
    })
  )
);

export const TADABBUR_LANGUAGE_BY_CODE: Readonly<
  Record<TadabburLanguageCode, TadabburLanguageMeta>
> = Object.freeze(
  Object.fromEntries(TADABBUR_LANGUAGES.map((l) => [l.code, l])) as Record<
    TadabburLanguageCode,
    TadabburLanguageMeta
  >
);

export function isValidTadabburLanguage(code: unknown): code is TadabburLanguageCode {
  return (
    typeof code === 'string' &&
    Object.prototype.hasOwnProperty.call(TADABBUR_LANGUAGE_BY_CODE, code)
  );
}

export function getTadabburLanguageMeta(
  code: string | null | undefined
): TadabburLanguageMeta {
  if (isValidTadabburLanguage(code)) {
    return TADABBUR_LANGUAGE_BY_CODE[code];
  }
  return TADABBUR_LANGUAGE_BY_CODE[DEFAULT_TADABBUR_LANGUAGE];
}

// ============================================================================
// NUMERAL FORMATTER UTILITY (Phases 2–5 Shared)
// ============================================================================

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

export function formatTadabburNumber(
  num: number | string,
  langCode: string
): string {
  const raw = typeof num === 'number' ? String(num) : String(num ?? '');
  const useArab =
    langCode === 'fa' ||
    (isValidTadabburLanguage(langCode) &&
      TADABBUR_LANGUAGE_BY_CODE[langCode].numeralSystem === 'arab');

  if (!useArab) return raw;
  return raw.replace(/\d/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit);
}

// ============================================================================
// LOGIN RECONCILIATION RULE (Pure, Deterministic)
// ============================================================================

export interface LanguageReconciliationInput {
  localLanguage: string | null;
  localSelected: boolean;
  accountLanguage: string | null;
}

export interface LanguageReconciliationResult {
  resolvedLanguage: TadabburLanguageCode;
  hasSelected: boolean;
  shouldWriteLocal: boolean;
  shouldPushAccount: boolean;
}

/**
 * Login Reconciliation Rule:
 * 1. If the signed-in account already has a valid saved Tadabbur language, hydrate
 *    app state and `localStorage` from the account.
 * 2. If the account has no saved language yet, and `localStorage` has a valid
 *    user-selected language, keep it and silently push it up to the account.
 * 3. Otherwise leave unselected so the one-time onboarding gate displays cleanly.
 */
export function reconcileLanguagePreference(
  input: LanguageReconciliationInput
): LanguageReconciliationResult {
  if (isValidTadabburLanguage(input.accountLanguage)) {
    const localMatches =
      input.localSelected && input.localLanguage === input.accountLanguage;
    return {
      resolvedLanguage: input.accountLanguage,
      hasSelected: true,
      shouldWriteLocal: !localMatches,
      shouldPushAccount: false,
    };
  }

  if (input.localSelected && isValidTadabburLanguage(input.localLanguage)) {
    return {
      resolvedLanguage: input.localLanguage,
      hasSelected: true,
      shouldWriteLocal: false,
      shouldPushAccount: true,
    };
  }

  return {
    resolvedLanguage: DEFAULT_TADABBUR_LANGUAGE,
    hasSelected: false,
    shouldWriteLocal: false,
    shouldPushAccount: false,
  };
}

// ============================================================================
// CENTRALIZED 13-LANGUAGE TADABBUR LOCALIZATION DICTIONARY (Phases 2–5)
// ============================================================================

export interface TadabburDictionary {
  // Hub & Navigation
  tadabbur: string;
  quran: string;
  ahadith: string;
  fiqh: string;
  ibadah: string;
  names: string;
  books: string;
  salahTools: string;
  halalScanner: string;
  halalScannerSubtitle: string;
  continueReading: string;
  changeLanguage: string;
  chooseReadingLanguage: string;
  chooseReadingLanguageSubtitle: string;
  readingLanguage: string;
  readingLanguageDescription: string;
  setLocationForPrayerTimes: string;
  home: string;
  light: string;
  dark: string;
  // Prayer Names
  fajr: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  // Shared Reader & Index Controls (Phases 3–5 Prep)
  back: string;
  search: string;
  translation: string;
  tafseer: string;
  recite: string;
  play: string;
  pause: string;
  resume: string;
  next: string;
  previous: string;
  page: string;
  goToPage: string;
  meaning: string;
  pronunciation: string;
  regionalSpelling: string;
  filters: string;
  allBooks: string;
}

export const TADABBUR_DICTIONARIES: Readonly<
  Record<TadabburLanguageCode, TadabburDictionary>
> = Object.freeze({
  en: {
    tadabbur: 'Tadabbur',
    quran: 'Quran',
    ahadith: 'Ahadith',
    fiqh: 'Fiqh',
    ibadah: 'Ibadah',
    names: 'Names',
    books: 'Books',
    salahTools: 'Salah Tools',
    halalScanner: 'Halal Scanner',
    halalScannerSubtitle: 'Scan ingredients & barcodes',
    continueReading: 'Continue Reading',
    changeLanguage: 'Change Language',
    chooseReadingLanguage: 'Choose Your Reading Language',
    chooseReadingLanguageSubtitle:
      'Select your primary language for Tadabbur. You can switch anytime from the hub or Settings.',
    readingLanguage: 'Reading Language',
    readingLanguageDescription:
      'Applies across Quran, Ahadith, Fiqh, Ibadah, Names, and Books.',
    setLocationForPrayerTimes: 'Set location for prayer times',
    home: 'Home',
    light: 'Light',
    dark: 'Dark',
    fajr: 'Fajr',
    dhuhr: 'Dhuhr',
    asr: 'Asr',
    maghrib: 'Maghrib',
    isha: 'Isha',
    back: 'Back',
    search: 'Search',
    translation: 'Translation',
    tafseer: 'Tafseer',
    recite: 'Recite',
    play: 'Play',
    pause: 'Pause',
    resume: 'Resume',
    next: 'Next',
    previous: 'Previous',
    page: 'Page',
    goToPage: 'Go to Page',
    meaning: 'Meaning',
    pronunciation: 'Pronunciation',
    regionalSpelling: 'Regional Spelling',
    filters: 'Filters',
    allBooks: 'All Books',
  },
  ar: {
    tadabbur: 'التدبّر',
    quran: 'القرآن',
    ahadith: 'الأحاديث',
    fiqh: 'الفقه',
    ibadah: 'العبادة',
    names: 'الأسماء',
    books: 'الكتب',
    salahTools: 'مواقيت الصلاة والأدوات',
    halalScanner: 'فاحص الحلال',
    halalScannerSubtitle: 'فحص المكونات والباركود',
    continueReading: 'متابعة القراءة',
    changeLanguage: 'تغيير اللغة',
    chooseReadingLanguage: 'اختر لغة القراءة',
    chooseReadingLanguageSubtitle:
      'اختر لغتك الأساسية لقسم التدبّر، ويمكنك تغييرها في أي وقت.',
    readingLanguage: 'لغة القراءة',
    readingLanguageDescription:
      'تُطبّق على القرآن والأحاديث والفقه والعبادة والأسماء والكتب.',
    setLocationForPrayerTimes: 'حدّد موقعك لمواقيت الصلاة',
    home: 'الرئيسية',
    light: 'نهاري',
    dark: 'ليلي',
    fajr: 'الفجر',
    dhuhr: 'الظهر',
    asr: 'العصر',
    maghrib: 'المغرب',
    isha: 'العشاء',
    back: 'رجوع',
    search: 'بحث',
    translation: 'الترجمة',
    tafseer: 'التفسير',
    recite: 'تلاوة',
    play: 'تشغيل',
    pause: 'إيقاف مؤقت',
    resume: 'استئناف',
    next: 'التالي',
    previous: 'السابق',
    page: 'صفحة',
    goToPage: 'انتقال إلى صفحة',
    meaning: 'المعنى',
    pronunciation: 'النطق',
    regionalSpelling: 'الرسم الإقليمي',
    filters: 'تصفية',
    allBooks: 'جميع الكتب',
  },
  ur: {
    tadabbur: 'تدبّر',
    quran: 'قرآن',
    ahadith: 'احادیث',
    fiqh: 'فقہ',
    ibadah: 'عبادات',
    names: 'اسلامی نام',
    books: 'کتب',
    salahTools: 'اوقاتِ نماز و ٹولز',
    halalScanner: 'حلال اسکینر',
    halalScannerSubtitle: 'اجزاء اور بارکوڈ اسکین کریں',
    continueReading: 'مطالعہ جاری رکھیں',
    changeLanguage: 'زبان تبدیل کریں',
    chooseReadingLanguage: 'مطالعہ کی زبان منتخب کریں',
    chooseReadingLanguageSubtitle:
      'تدبّر کے لیے اپنی بنیادی زبان منتخب کریں۔ آپ اسے کسی بھی وقت تبدیل کر سکتے ہیں۔',
    readingLanguage: 'مطالعہ کی زبان',
    readingLanguageDescription:
      'قرآن، احادیث، فقہ، عبادات، اسلامی نام اور کتب پر لاگو ہوتی ہے۔',
    setLocationForPrayerTimes: 'اوقاتِ نماز کے لیے مقام منتخب کریں',
    home: 'ہوم',
    light: 'روشن',
    dark: 'تاریک',
    fajr: 'فجر',
    dhuhr: 'ظہر',
    asr: 'عصر',
    maghrib: 'مغرب',
    isha: 'عشاء',
    back: 'واپس',
    search: 'تلاش',
    translation: 'ترجمہ',
    tafseer: 'تفسیر',
    recite: 'تلاوت',
    play: 'چلائیں',
    pause: 'روکیں',
    resume: 'جاری رکھیں',
    next: 'اگلا',
    previous: 'پچھلا',
    page: 'صفحہ',
    goToPage: 'صفحہ پر جائیں',
    meaning: 'معنی',
    pronunciation: 'تلفظ',
    regionalSpelling: 'علاقائی ہجے',
    filters: 'فلٹرز',
    allBooks: 'تمام کتب',
  },
  tr: {
    tadabbur: 'Tedebbür',
    quran: 'Kur’an',
    ahadith: 'Hadisler',
    fiqh: 'Fıkıh',
    ibadah: 'İbadet',
    names: 'İsimler',
    books: 'Kitaplar',
    salahTools: 'Namaz Vakitleri',
    halalScanner: 'Helal Tarayıcı',
    halalScannerSubtitle: 'İçindekileri ve barkodu tarayın',
    continueReading: 'Okumaya Devam Et',
    changeLanguage: 'Dili Değiştir',
    chooseReadingLanguage: 'Okuma Dilinizi Seçin',
    chooseReadingLanguageSubtitle:
      'Tedebbür için birincil dilinizi seçin. İstediğiniz zaman değiştirebilirsiniz.',
    readingLanguage: 'Okuma Dili',
    readingLanguageDescription:
      'Kur’an, Hadis, Fıkıh, İbadet, İsimler ve Kitaplar genelinde geçerlidir.',
    setLocationForPrayerTimes: 'Namaz vakitleri için konum belirleyin',
    home: 'Ana Sayfa',
    light: 'Açık',
    dark: 'Koyu',
    fajr: 'İmsak',
    dhuhr: 'Öğle',
    asr: 'İkindi',
    maghrib: 'Akşam',
    isha: 'Yatsı',
    back: 'Geri',
    search: 'Ara',
    translation: 'Meal',
    tafseer: 'Tefsir',
    recite: 'Dinle',
    play: 'Oynat',
    pause: 'Duraklat',
    resume: 'Devam Et',
    next: 'Sonraki',
    previous: 'Önceki',
    page: 'Sayfa',
    goToPage: 'Sayfaya Git',
    meaning: 'Anlam',
    pronunciation: 'Telaffuz',
    regionalSpelling: 'Bölgesel Yazım',
    filters: 'Filtreler',
    allBooks: 'Tüm Kitaplar',
  },
  id: {
    tadabbur: 'Tadabbur',
    quran: 'Al-Qur’an',
    ahadith: 'Hadis',
    fiqh: 'Fikih',
    ibadah: 'Ibadah',
    names: 'Nama Islami',
    books: 'Kitab',
    salahTools: 'Waktu Shalat',
    halalScanner: 'Pemindai Halal',
    halalScannerSubtitle: 'Pindai komposisi & kode batang',
    continueReading: 'Lanjutkan Membaca',
    changeLanguage: 'Ganti Bahasa',
    chooseReadingLanguage: 'Pilih Bahasa Bacaan',
    chooseReadingLanguageSubtitle:
      'Pilih bahasa utama untuk Tadabbur. Anda dapat menggantinya kapan saja.',
    readingLanguage: 'Bahasa Bacaan',
    readingLanguageDescription:
      'Berlaku untuk Al-Qur’an, Hadis, Fikih, Ibadah, Nama, dan Kitab.',
    setLocationForPrayerTimes: 'Atur lokasi untuk jadwal shalat',
    home: 'Beranda',
    light: 'Terang',
    dark: 'Gelap',
    fajr: 'Subuh',
    dhuhr: 'Zuhur',
    asr: 'Asar',
    maghrib: 'Magrib',
    isha: 'Isya',
    back: 'Kembali',
    search: 'Cari',
    translation: 'Terjemahan',
    tafseer: 'Tafsir',
    recite: 'Tilawah',
    play: 'Putar',
    pause: 'Jeda',
    resume: 'Lanjutkan',
    next: 'Berikutnya',
    previous: 'Sebelumnya',
    page: 'Halaman',
    goToPage: 'Ke Halaman',
    meaning: 'Arti',
    pronunciation: 'Pelafalan',
    regionalSpelling: 'Ejaan Regional',
    filters: 'Filter',
    allBooks: 'Semua Kitab',
  },
  ms: {
    tadabbur: 'Tadabbur',
    quran: 'Al-Quran',
    ahadith: 'Hadis',
    fiqh: 'Fiqh',
    ibadah: 'Ibadah',
    names: 'Nama Islam',
    books: 'Kitab',
    salahTools: 'Waktu Solat',
    halalScanner: 'Pengimbas Halal',
    halalScannerSubtitle: 'Imbas ramuan & kod bar',
    continueReading: 'Sambung Membaca',
    changeLanguage: 'Tukar Bahasa',
    chooseReadingLanguage: 'Pilih Bahasa Bacaan',
    chooseReadingLanguageSubtitle:
      'Pilih bahasa utama anda untuk Tadabbur. Anda boleh menukarnya bila-bila masa.',
    readingLanguage: 'Bahasa Bacaan',
    readingLanguageDescription:
      'Digunakan pada Al-Quran, Hadis, Fiqh, Ibadah, Nama, dan Kitab.',
    setLocationForPrayerTimes: 'Tetapkan lokasi untuk waktu solat',
    home: 'Utama',
    light: 'Cerah',
    dark: 'Gelap',
    fajr: 'Subuh',
    dhuhr: 'Zohor',
    asr: 'Asar',
    maghrib: 'Maghrib',
    isha: 'Isyak',
    back: 'Kembali',
    search: 'Cari',
    translation: 'Terjemahan',
    tafseer: 'Tafsir',
    recite: 'Bacaan',
    play: 'Main',
    pause: 'Jeda',
    resume: 'Sambung',
    next: 'Seterusnya',
    previous: 'Sebelumnya',
    page: 'Halaman',
    goToPage: 'Pergi ke Halaman',
    meaning: 'Maksud',
    pronunciation: 'Sebutan',
    regionalSpelling: 'Ejaan Serantau',
    filters: 'Penapis',
    allBooks: 'Semua Kitab',
  },
  ru: {
    tadabbur: 'Тадаббур',
    quran: 'Коран',
    ahadith: 'Хадисы',
    fiqh: 'Фикх',
    ibadah: 'Поклонение',
    names: 'Имена',
    books: 'Книги',
    salahTools: 'Время намаза',
    halalScanner: 'Халяль-сканер',
    halalScannerSubtitle: 'Проверка состава и штрихкодов',
    continueReading: 'Продолжить чтение',
    changeLanguage: 'Сменить язык',
    chooseReadingLanguage: 'Выберите язык чтения',
    chooseReadingLanguageSubtitle:
      'Выберите основной язык для раздела Тадаббур. Вы сможете изменить его в любое время.',
    readingLanguage: 'Язык чтения',
    readingLanguageDescription:
      'Применяется для Корана, Хадисов, Фикха, Поклонения, Имён и Книг.',
    setLocationForPrayerTimes: 'Укажите местоположение для времени намаза',
    home: 'Главная',
    light: 'Светлая',
    dark: 'Тёмная',
    fajr: 'Фаджр',
    dhuhr: 'Зухр',
    asr: 'Аср',
    maghrib: 'Магриб',
    isha: 'Иша',
    back: 'Назад',
    search: 'Поиск',
    translation: 'Перевод',
    tafseer: 'Тафсир',
    recite: 'Чтение',
    play: 'Воспроизвести',
    pause: 'Пауза',
    resume: 'Продолжить',
    next: 'Далее',
    previous: 'Назад',
    page: 'Страница',
    goToPage: 'Перейти к странице',
    meaning: 'Значение',
    pronunciation: 'Произношение',
    regionalSpelling: 'Региональное написание',
    filters: 'Фильтры',
    allBooks: 'Все книги',
  },
  uz: {
    tadabbur: 'Тадаббур',
    quran: 'Қуръон',
    ahadith: 'Ҳадислар',
    fiqh: 'Фиқҳ',
    ibadah: 'Ибодат',
    names: 'Исмлар',
    books: 'Китоблар',
    salahTools: 'Намоз вақтлари',
    halalScanner: 'Ҳалол сканер',
    halalScannerSubtitle: 'Таркиб ва штрих-кодни текшириш',
    continueReading: 'Ўқишни давом эттириш',
    changeLanguage: 'Тилни ўзгартириш',
    chooseReadingLanguage: 'Ўқиш тилини танланг',
    chooseReadingLanguageSubtitle:
      'Тадаббур учун асосий тилни танланг. Уни исталган вақтда ўзгартиришингиз мумкин.',
    readingLanguage: 'Ўқиш тили',
    readingLanguageDescription:
      'Қуръон, Ҳадислар, Фиқҳ, Ибодат, Исмлар ва Китобларга татбиқ этилади.',
    setLocationForPrayerTimes: 'Намоз вақтлари учун жойлашувни белгиланг',
    home: 'Бош саҳифа',
    light: 'Ёруғ',
    dark: 'Қоронғи',
    fajr: 'Бомдод',
    dhuhr: 'Пешин',
    asr: 'Аср',
    maghrib: 'Шом',
    isha: 'Хуфтон',
    back: 'Орқага',
    search: 'Қидириш',
    translation: 'Таржима',
    tafseer: 'Тафсир',
    recite: 'Тиловат',
    play: 'Бошлаш',
    pause: 'Тўхтатиш',
    resume: 'Давом эттириш',
    next: 'Кейинги',
    previous: 'Олдинги',
    page: 'Саҳифа',
    goToPage: 'Саҳифага ўтиш',
    meaning: 'Маъноси',
    pronunciation: 'Талаффуз',
    regionalSpelling: 'Ҳудудий ёзилиш',
    filters: 'Филтрлар',
    allBooks: 'Барча китоблар',
  },
  bs: {
    tadabbur: 'Tedebbur',
    quran: 'Kur’an',
    ahadith: 'Hadisi',
    fiqh: 'Fikh',
    ibadah: 'Ibadet',
    names: 'Imena',
    books: 'Knjige',
    salahTools: 'Namaska vremena',
    halalScanner: 'Halal skener',
    halalScannerSubtitle: 'Skeniraj sastojke i barkodove',
    continueReading: 'Nastavi čitanje',
    changeLanguage: 'Promijeni jezik',
    chooseReadingLanguage: 'Odaberite jezik čitanja',
    chooseReadingLanguageSubtitle:
      'Odaberite primarni jezik za Tedebbur. Možete ga promijeniti u bilo kojem trenutku.',
    readingLanguage: 'Jezik čitanja',
    readingLanguageDescription:
      'Primjenjuje se na Kur’an, Hadise, Fikh, Ibadet, Imena i Knjige.',
    setLocationForPrayerTimes: 'Postavite lokaciju za namaska vremena',
    home: 'Početna',
    light: 'Svijetlo',
    dark: 'Tamno',
    fajr: 'Zora',
    dhuhr: 'Podne',
    asr: 'Ikindija',
    maghrib: 'Akšam',
    isha: 'Jacija',
    back: 'Nazad',
    search: 'Pretraga',
    translation: 'Prijevod',
    tafseer: 'Tefsir',
    recite: 'Učenje',
    play: 'Pusti',
    pause: 'Pauza',
    resume: 'Nastavi',
    next: 'Sljedeća',
    previous: 'Prethodna',
    page: 'Stranica',
    goToPage: 'Idi na stranicu',
    meaning: 'Značenje',
    pronunciation: 'Izgovor',
    regionalSpelling: 'Regionalni zapis',
    filters: 'Filteri',
    allBooks: 'Sve knjige',
  },
  sq: {
    tadabbur: 'Tedebur',
    quran: 'Kurani',
    ahadith: 'Hadithe',
    fiqh: 'Fikh',
    ibadah: 'Ibadet',
    names: 'Emra',
    books: 'Libra',
    salahTools: 'Kohët e Namazit',
    halalScanner: 'Skaneri Hallall',
    halalScannerSubtitle: 'Skano përbërësit dhe barkodet',
    continueReading: 'Vazhdo Leximin',
    changeLanguage: 'Ndrysho Gjuhën',
    chooseReadingLanguage: 'Zgjidhni Gjuhën e Leximit',
    chooseReadingLanguageSubtitle:
      'Zgjidhni gjuhën tuaj kryesore për Tedebur. Mund ta ndryshoni në çdo kohë.',
    readingLanguage: 'Gjuha e Leximit',
    readingLanguageDescription:
      'Zbatohet për Kuranin, Hadithët, Fikhun, Ibadetin, Emrat dhe Librat.',
    setLocationForPrayerTimes: 'Vendosni vendndodhjen për kohët e namazit',
    home: 'Kreu',
    light: 'Ndriçim',
    dark: 'Errët',
    fajr: 'Sabahu',
    dhuhr: 'Dreka',
    asr: 'Ikindia',
    maghrib: 'Akshami',
    isha: 'Jacia',
    back: 'Kthehu',
    search: 'Kërko',
    translation: 'Përkthimi',
    tafseer: 'Tefsir',
    recite: 'Recitim',
    play: 'Luaj',
    pause: 'Pauzë',
    resume: 'Vazhdo',
    next: 'Tjetra',
    previous: 'E mëparshmja',
    page: 'Faqja',
    goToPage: 'Shko te faqja',
    meaning: 'Kuptimi',
    pronunciation: 'Shqiptimi',
    regionalSpelling: 'Drejtshkrimi rajonal',
    filters: 'Filtra',
    allBooks: 'Të gjithë librat',
  },
  sw: {
    tadabbur: 'Tadabbur',
    quran: 'Qur’ani',
    ahadith: 'Hadithi',
    fiqh: 'Fiqhi',
    ibadah: 'Ibada',
    names: 'Majina',
    books: 'Vitabu',
    salahTools: 'Nyakati za Swala',
    halalScanner: 'Kikaguzi cha Halali',
    halalScannerSubtitle: 'Changanua viambato na misimbomstari',
    continueReading: 'Endelea Kusoma',
    changeLanguage: 'Badili Lugha',
    chooseReadingLanguage: 'Chagua Lugha ya Kusoma',
    chooseReadingLanguageSubtitle:
      'Chagua lugha yako kuu ya Tadabbur. Unaweza kuibadilisha wakati wowote.',
    readingLanguage: 'Lugha ya Kusoma',
    readingLanguageDescription:
      'Inatumika kwa Qur’ani, Hadithi, Fiqhi, Ibada, Majina, na Vitabu.',
    setLocationForPrayerTimes: 'Weka eneo lako kwa nyakati za swala',
    home: 'Mwanzo',
    light: 'Mwanga',
    dark: 'Giza',
    fajr: 'Alfajiri',
    dhuhr: 'Adhuhuri',
    asr: 'Alasiri',
    maghrib: 'Magharibi',
    isha: 'Isha',
    back: 'Rudi',
    search: 'Tafuta',
    translation: 'Tafsiri',
    tafseer: 'Tafsir',
    recite: 'Kisomo',
    play: 'Cheza',
    pause: 'Sitisha',
    resume: 'Endelea',
    next: 'Inayofuata',
    previous: 'Iliyotangulia',
    page: 'Ukurasa',
    goToPage: 'Nenda Ukurasa',
    meaning: 'Maana',
    pronunciation: 'Matamshi',
    regionalSpelling: 'Tahajia ya Kikanda',
    filters: 'Vichujio',
    allBooks: 'Vitabu Vyote',
  },
  dv: {
    tadabbur: 'ތަދައްބުރު',
    quran: 'ޤުރްއާން',
    ahadith: 'ޙަދީޘް',
    fiqh: 'ފިޤްހު',
    ibadah: 'އަޅުކަން',
    names: 'ނަންތައް',
    books: 'ފޮތްތައް',
    salahTools: 'ނަމާދު ވަގުތުތައް',
    halalScanner: 'ޙަލާލު ސްކޭނަރު',
    halalScannerSubtitle: 'ތަކެއްޗާއި ބާކޯޑު ސްކޭންކުރޭ',
    continueReading: 'ކިޔުން ކުރިއަށް ގެންދޭ',
    changeLanguage: 'ބަސް ބަދަލުކުރޭ',
    chooseReadingLanguage: 'ކިޔާނެ ބަސް އިޚްތިޔާރުކުރޭ',
    chooseReadingLanguageSubtitle:
      'ތަދައްބުރުގައި ބޭނުންކުރާނެ ބަސް އިޚްތިޔާރުކުރޭ. ކޮންމެ ވަގުތަކުވެސް ބަދަލުކުރެވޭނެ.',
    readingLanguage: 'ކިޔާ ބަސް',
    readingLanguageDescription:
      'ޤުރްއާން، ޙަދީޘް، ފިޤްހު، އަޅުކަން، ނަންތައް އަދި ފޮތްތަކަށް ބޭނުންކުރެވޭނެ.',
    setLocationForPrayerTimes: 'ނަމާދު ވަގުތަށް ސަރަޙައްދު ޚިޔާރުކުރޭ',
    home: 'މައި ޞަފްޙާ',
    light: 'އަލި',
    dark: 'އަނދިރި',
    fajr: 'ފަތިސް',
    dhuhr: 'މެންދުރު',
    asr: 'ޢަޞްރު',
    maghrib: 'މަޣްރިބް',
    isha: 'ޢިޝާ',
    back: 'ފަހަތަށް',
    search: 'ހޯދާ',
    translation: 'ތަރުޖަމާ',
    tafseer: 'ތަފްސީރު',
    recite: 'ކިޔެވުން',
    play: 'ފަށާ',
    pause: 'މެދުކަނޑާލާ',
    resume: 'ކުރިއަށް ގެންދޭ',
    next: 'ދެން',
    previous: 'ކުރީ',
    page: 'ޞަފްޙާ',
    goToPage: 'ޞަފްޙާއަށް ދޭ',
    meaning: 'މާނަ',
    pronunciation: 'ކިޔާގޮތް',
    regionalSpelling: 'ސަރަޙައްދީ ލިޔުން',
    filters: 'ފިލްޓަރު',
    allBooks: 'ހުރިހާ ފޮތްތައް',
  },
  tt: {
    tadabbur: 'Тәдәббүр',
    quran: 'Коръән',
    ahadith: 'Хәдисләр',
    fiqh: 'Фикъһ',
    ibadah: 'Гыйбадәт',
    names: 'Исемнәр',
    books: 'Китаплар',
    salahTools: 'Намаз вакытлары',
    halalScanner: 'Хәләл сканер',
    halalScannerSubtitle: 'Составны һәм штрихкодны тикшерү',
    continueReading: 'Укуны дәвам итү',
    changeLanguage: 'Телне үзгәртү',
    chooseReadingLanguage: 'Уку телен сайлагыз',
    chooseReadingLanguageSubtitle:
      'Тәдәббүр өчен төп телне сайлагыз. Аны теләсә кайсы вакытта үзгәртеп була.',
    readingLanguage: 'Уку теле',
    readingLanguageDescription:
      'Коръән, Хәдисләр, Фикъһ, Гыйбадәт, Исемнәр һәм Китаплар өчен кулланыла.',
    setLocationForPrayerTimes: 'Намаз вакытлары өчен урынны күрсәтегез',
    home: 'Баш бит',
    light: 'Якты',
    dark: 'Караңгы',
    fajr: 'Иртәнге',
    dhuhr: 'Өйлә',
    asr: 'Икенде',
    maghrib: 'Ахшам',
    isha: 'Ястү',
    back: 'Артка',
    search: 'Эзләү',
    translation: 'Тәрҗемә',
    tafseer: 'Тәфсир',
    recite: 'Уку',
    play: 'Уйнату',
    pause: 'Туктату',
    resume: 'Дәвам итү',
    next: 'Киләсе',
    previous: 'Алдагы',
    page: 'Бит',
    goToPage: 'Биткә күчү',
    meaning: 'Мәгънә',
    pronunciation: 'Әйтелеш',
    regionalSpelling: 'Төбәк язылышы',
    filters: 'Фильтрлар',
    allBooks: 'Барлык китаплар',
  },
});

export function getTadabburDictionary(code: string | null | undefined): TadabburDictionary {
  if (isValidTadabburLanguage(code)) {
    return TADABBUR_DICTIONARIES[code];
  }
  return TADABBUR_DICTIONARIES[DEFAULT_TADABBUR_LANGUAGE];
}
