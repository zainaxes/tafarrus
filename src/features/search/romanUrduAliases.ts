/**
 * Deterministic Roman-Urdu, Zero-Tashkeel Arabic & Islamic Phonetic Search Engine.
 *
 * ZERO AI / ZERO LLM calls — 100% pure TypeScript (no react-native imports so `bun test` runs cleanly).
 * Runs in < 1ms locally for instant pre-results & 100% offline Masjid/Travel search.
 */

import type { VaultItem } from '../vault/types';

const ARABIC_MARKS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]/g;

/**
 * Mirrors SQL `public.normalize_taffarus_text(input TEXT)` strictly.
 * Strips Arabic/Urdu tashkeel & tatweel, unifies Alef/Ya/Yeh/Kaf/Keheh/Ta-Marbuta,
 * removes punctuation, and lowercases Latin text.
 */
export function normalizeTaffarusText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .toLowerCase()
    .replace(ARABIC_MARKS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىیئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[ةۀہھ]/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collapses repeated Roman-Urdu vowels (`aa->a`, `ee/ii->i`, `oo/uu->u`) so
 * "rahmaan" / "rahman", "qunoot" / "qunut", "yaseen" / "yasin" unify cleanly.
 */
export function foldRomanPhonetics(input: string): string {
  return normalizeTaffarusText(input)
    .replace(/aa+/g, 'a')
    .replace(/(ee|ii)+/g, 'i')
    .replace(/(oo|uu)+/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/\bkahaf\b|\bkahif\b/g, 'kahf')
    .replace(/\bmulak\b/g, 'mulk')
    .replace(/\bbukari\b/g, 'bukhari')
    .replace(/\btirmizi\b/g, 'tirmidhi')
    .replace(/\brizak\b/g, 'rizq')
    .replace(/\bsabar\b/g, 'sabr')
    .replace(/\bnikkah\b/g, 'nikah')
    .replace(/\bqabar\b/g, 'qabr')
    .replace(/\bramzan\b|\bramazan\b/g, 'ramadan')
    .replace(/\bjuma\b|\bjumma\b/g, 'jummah')
    .replace(/\bwuzu\b/g, 'wudu')
    .replace(/\bbaqra\b/g, 'baqarah')
    .replace(/\bwaqia\b/g, 'waqiah')
    .replace(/\brehman\b/g, 'rahman')
    .replace(/\bdarood\b/g, 'durood')
    .replace(/\bastaghfar\b/g, 'istighfar')
    .replace(/\bghussa\b|\bgussa\b/g, 'ghussa')
    .replace(/\bnamaz\b/g, 'salah')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Curated Roman-Urdu -> Canonical English/Islamic topic expansion map */
export const ROMAN_URDU_TOPIC_MAP: ReadonlyArray<{ aliases: readonly string[]; canonical: string; expansions: readonly string[] }> = [
  { aliases: ['ghussa', 'gussa', 'ghazab', 'غصہ'], canonical: 'anger', expansions: ['anger', 'ghussa', 'patience', 'la taghdab', '6116'] },
  { aliases: ['sabr', 'sabar', 'صبر'], canonical: 'patience', expansions: ['patience', 'sabr', 'perseverance', 'trials'] },
  { aliases: ['rizq', 'rizak', 'rozi', 'رزق', 'روزی'], canonical: 'sustenance', expansions: ['rizq', 'sustenance', 'provision', 'barakah'] },
  { aliases: ['maa baap', 'walidain', 'waliden', 'والدین', 'ماں باپ'], canonical: 'parents', expansions: ['parents', 'walidain', 'mother', 'father'] },
  { aliases: ['nikah', 'nikkah', 'shadi', 'نکاح'], canonical: 'marriage', expansions: ['nikah', 'marriage', 'spouse', 'family'] },
  { aliases: ['qabar', 'qabr', 'قبر'], canonical: 'grave', expansions: ['grave', 'qabr', 'barzakh', 'hereafter'] },
  { aliases: ['ramzan', 'ramazan', 'ramadan', 'رمضان'], canonical: 'ramadan', expansions: ['ramadan', 'fasting', 'roza', 'laylatul qadr'] },
  { aliases: ['jummah', 'juma', 'jumma', 'جمعہ', 'جمعة'], canonical: 'friday', expansions: ['jummah', 'friday', 'kahf', 'durood'] },
  { aliases: ['namaz', 'salah', 'salat', 'نماز', 'صلاة'], canonical: 'salah', expansions: ['salah', 'namaz', 'prayer', 'wudu'] },
  { aliases: ['wudu', 'wuzu', 'ghusl', 'وضو', 'غسل'], canonical: 'ablution', expansions: ['wudu', 'taharah', 'purification', 'ghusl'] },
  { aliases: ['durood', 'darood', 'salawat', 'درود'], canonical: 'durood', expansions: ['durood', 'salawat', 'prophet', 'friday'] },
  { aliases: ['istighfar', 'astaghfar', 'tawbah', 'tauba', 'استغفار', 'توبہ'], canonical: 'forgiveness', expansions: ['istighfar', 'tawbah', 'repentance', 'forgiveness'] },
  { aliases: ['bukari', 'bukhari', 'بخاری', 'البخاري'], canonical: 'bukhari', expansions: ['bukhari', 'sahih al-bukhari', 'hadith'] },
  { aliases: ['tirmizi', 'tirmidhi', 'ترمذی'], canonical: 'tirmidhi', expansions: ['tirmidhi', 'jami at-tirmidhi', 'hadith'] },
  { aliases: ['abudawud', 'abu dawood', 'ابو داؤد'], canonical: 'abu dawud', expansions: ['abu dawud', 'sunan abi dawud', 'hadith'] },
  { aliases: ['sabz gumbad', 'gumbad khizra', 'madinah', 'سبز گنبد'], canonical: 'madinah', expansions: ['madinah', 'naat', 'sabz gumbad', 'nabawi'] },
];

export interface SurahEntry {
  num: number;
  ar: string;
  en: string;
  ur: string;
  aliases: readonly string[];
}

/** Complete 114 Surahs with Arabic (tashkeel-preserved), English, Urdu, and Roman-Urdu aliases */
export const ALL_114_SURAHS: readonly SurahEntry[] = [
  { num: 1, ar: 'سُورَةُ الْفَاتِحَة', en: 'Al-Fatihah', ur: 'الفاتحہ', aliases: ['fatiha', 'fatihah', 'alhamd', 'hamd', 'opening'] },
  { num: 2, ar: 'سُورَةُ الْبَقَرَة', en: 'Al-Baqarah', ur: 'البقرہ', aliases: ['baqarah', 'baqra', 'baqar', 'bakra'] },
  { num: 3, ar: 'سُورَةُ آلِ عِمْرَان', en: 'Ali Imran', ur: 'آل عمران', aliases: ['imran', 'aal imran', 'ale imran'] },
  { num: 4, ar: 'سُورَةُ النِّسَاء', en: 'An-Nisa', ur: 'النساء', aliases: ['nisa', 'nissa'] },
  { num: 5, ar: 'سُورَةُ الْمَائِدَة', en: 'Al-Maidah', ur: 'المائدہ', aliases: ['maidah', 'maida'] },
  { num: 6, ar: 'سُورَةُ الْأَنْعَام', en: 'Al-Anam', ur: 'الانعام', aliases: ['anam', 'anaam'] },
  { num: 7, ar: 'سُورَةُ الْأَعْرَاف', en: 'Al-Araf', ur: 'الاعراف', aliases: ['araf', 'aaraf'] },
  { num: 8, ar: 'سُورَةُ الْأَنْفَال', en: 'Al-Anfal', ur: 'الانفال', aliases: ['anfal'] },
  { num: 9, ar: 'سُورَةُ التَّوْبَة', en: 'At-Tawbah', ur: 'التوبہ', aliases: ['tawbah', 'tauba', 'toba', 'baraat'] },
  { num: 10, ar: 'سُورَةُ يُونُس', en: 'Yunus', ur: 'یونس', aliases: ['yunus', 'younus'] },
  { num: 11, ar: 'سُورَةُ هُود', en: 'Hud', ur: 'ہود', aliases: ['hud', 'hood'] },
  { num: 12, ar: 'سُورَةُ يُوسُف', en: 'Yusuf', ur: 'یوسف', aliases: ['yusuf', 'yousuf', 'yousaf'] },
  { num: 13, ar: 'سُورَةُ الرَّعْد', en: 'Ar-Rad', ur: 'الرعد', aliases: ['rad', 'raad'] },
  { num: 14, ar: 'سُورَةُ إِبْرَاهِيم', en: 'Ibrahim', ur: 'ابراہیم', aliases: ['ibrahim', 'ibraheem'] },
  { num: 15, ar: 'سُورَةُ الْحِجْر', en: 'Al-Hijr', ur: 'الحجر', aliases: ['hijr'] },
  { num: 16, ar: 'سُورَةُ النَّحْل', en: 'An-Nahl', ur: 'النحل', aliases: ['nahl'] },
  { num: 17, ar: 'سُورَةُ الْإِسْرَاء', en: 'Al-Isra', ur: 'الاسراء', aliases: ['isra', 'bani israil'] },
  { num: 18, ar: 'سُورَةُ الْكَهْف', en: 'Al-Kahf', ur: 'الکہف', aliases: ['kahf', 'kahaf', 'kahif', 'jummah surah'] },
  { num: 19, ar: 'سُورَةُ مَرْيَم', en: 'Maryam', ur: 'مریم', aliases: ['maryam', 'mariam'] },
  { num: 20, ar: 'سُورَةُ طٰهٰ', en: 'Ta-Ha', ur: 'طٰہٰ', aliases: ['taha', 'ta ha'] },
  { num: 21, ar: 'سُورَةُ الْأَنْبِيَاء', en: 'Al-Anbiya', ur: 'الانبیاء', aliases: ['anbiya', 'ambiya'] },
  { num: 22, ar: 'سُورَةُ الْحَجّ', en: 'Al-Hajj', ur: 'الحج', aliases: ['hajj', 'haj'] },
  { num: 23, ar: 'سُورَةُ الْمُؤْمِنُون', en: 'Al-Muminun', ur: 'المؤمنون', aliases: ['muminun', 'mominoon'] },
  { num: 24, ar: 'سُورَةُ النُّور', en: 'An-Nur', ur: 'النور', aliases: ['nur', 'noor'] },
  { num: 25, ar: 'سُورَةُ الْفُرْقَان', en: 'Al-Furqan', ur: 'الفرقان', aliases: ['furqan'] },
  { num: 26, ar: 'سُورَةُ الشُّعَرَاء', en: 'Ash-Shuara', ur: 'الشعراء', aliases: ['shuara'] },
  { num: 27, ar: 'سُورَةُ النَّمْل', en: 'An-Naml', ur: 'النمل', aliases: ['naml'] },
  { num: 28, ar: 'سُورَةُ الْقَصَص', en: 'Al-Qasas', ur: 'القصص', aliases: ['qasas'] },
  { num: 29, ar: 'سُورَةُ الْعَنْكَبُوت', en: 'Al-Ankabut', ur: 'العنکبوت', aliases: ['ankabut', 'ankaboot'] },
  { num: 30, ar: 'سُورَةُ الرُّوم', en: 'Ar-Rum', ur: 'الروم', aliases: ['rum', 'room'] },
  { num: 31, ar: 'سُورَةُ لُقْمَان', en: 'Luqman', ur: 'لقمان', aliases: ['luqman', 'lukman'] },
  { num: 32, ar: 'سُورَةُ السَّجْدَة', en: 'As-Sajdah', ur: 'السجدہ', aliases: ['sajdah', 'sajda'] },
  { num: 33, ar: 'سُورَةُ الْأَحْزَاب', en: 'Al-Ahzab', ur: 'الاحزاب', aliases: ['ahzab'] },
  { num: 34, ar: 'سُورَةُ سَبَأ', en: 'Saba', ur: 'سبأ', aliases: ['saba'] },
  { num: 35, ar: 'سُورَةُ فَاطِر', en: 'Fatir', ur: 'فاطر', aliases: ['fatir'] },
  { num: 36, ar: 'سُورَةُ يٰسٓ', en: 'Ya-Sin', ur: 'یٰسٓ', aliases: ['yaseen', 'yasin', 'ya sin', 'ys'] },
  { num: 37, ar: 'سُورَةُ الصَّافَّات', en: 'As-Saffat', ur: 'الصافات', aliases: ['saffat'] },
  { num: 38, ar: 'سُورَةُ ص', en: 'Sad', ur: 'ص', aliases: ['sad', 'saad'] },
  { num: 39, ar: 'سُورَةُ الزُّمَر', en: 'Az-Zumar', ur: 'الزمر', aliases: ['zumar'] },
  { num: 40, ar: 'سُورَةُ غَافِر', en: 'Ghafir', ur: 'غافر', aliases: ['ghafir', 'momin'] },
  { num: 41, ar: 'سُورَةُ فُصِّلَتْ', en: 'Fussilat', ur: 'فصلت', aliases: ['fussilat', 'hamim'] },
  { num: 42, ar: 'سُورَةُ الشُّورَىٰ', en: 'Ash-Shuraa', ur: 'الشوریٰ', aliases: ['shura', 'shuraa'] },
  { num: 43, ar: 'سُورَةُ الزُّخْرُف', en: 'Az-Zukhruf', ur: 'الزخرف', aliases: ['zukhruf'] },
  { num: 44, ar: 'سُورَةُ الدُّخَان', en: 'Ad-Dukhan', ur: 'الدخان', aliases: ['dukhan', 'dukhaan'] },
  { num: 45, ar: 'سُورَةُ الْجَاثِيَة', en: 'Al-Jathiyah', ur: 'الجاثیہ', aliases: ['jathiyah', 'jathiya'] },
  { num: 46, ar: 'سُورَةُ الْأَحْقَاف', en: 'Al-Ahqaf', ur: 'الاحقاف', aliases: ['ahqaf'] },
  { num: 47, ar: 'سُورَةُ مُحَمَّد', en: 'Muhammad', ur: 'محمد', aliases: ['muhammad', 'mohammad'] },
  { num: 48, ar: 'سُورَةُ الْفَتْح', en: 'Al-Fath', ur: 'الفتح', aliases: ['fath', 'fatah'] },
  { num: 49, ar: 'سُورَةُ الْحُجُرَات', en: 'Al-Hujurat', ur: 'الحجرات', aliases: ['hujurat'] },
  { num: 50, ar: 'سُورَةُ ق', en: 'Qaf', ur: 'ق', aliases: ['qaf', 'qaaf'] },
  { num: 51, ar: 'سُورَةُ الذَّارِيَات', en: 'Adh-Dhariyat', ur: 'الذاریات', aliases: ['dhariyat', 'zariyat'] },
  { num: 52, ar: 'سُورَةُ الطُّور', en: 'At-Tur', ur: 'الطور', aliases: ['tur', 'toor'] },
  { num: 53, ar: 'سُورَةُ النَّجْم', en: 'An-Najm', ur: 'النجم', aliases: ['najm'] },
  { num: 54, ar: 'سُورَةُ الْقَمَر', en: 'Al-Qamar', ur: 'القمر', aliases: ['qamar'] },
  { num: 55, ar: 'سُورَةُ الرَّحْمٰن', en: 'Ar-Rahman', ur: 'الرحمٰن', aliases: ['rahman', 'rehman', 'ar rahman', 'rahmaan'] },
  { num: 56, ar: 'سُورَةُ الْوَاقِعَة', en: 'Al-Waqiah', ur: 'الواقعہ', aliases: ['waqiah', 'waqia', 'waqea'] },
  { num: 57, ar: 'سُورَةُ الْحَدِيد', en: 'Al-Hadid', ur: 'الحدید', aliases: ['hadid', 'hadeed'] },
  { num: 58, ar: 'سُورَةُ الْمُجَادِلَة', en: 'Al-Mujadila', ur: 'المجادلہ', aliases: ['mujadila', 'mujadilah'] },
  { num: 59, ar: 'سُورَةُ الْحَشْر', en: 'Al-Hashr', ur: 'الحشر', aliases: ['hashr'] },
  { num: 60, ar: 'سُورَةُ الْمُمْتَحِنَة', en: 'Al-Mumtahanah', ur: 'الممتحنہ', aliases: ['mumtahanah', 'mumtahina'] },
  { num: 61, ar: 'سُورَةُ الصَّفّ', en: 'As-Saff', ur: 'الصف', aliases: ['saff'] },
  { num: 62, ar: 'سُورَةُ الْجُمُعَة', en: 'Al-Jumuah', ur: 'الجمعہ', aliases: ['jumuah', 'jummah', 'juma'] },
  { num: 63, ar: 'سُورَةُ الْمُنَافِقُون', en: 'Al-Munafiqun', ur: 'المنافقون', aliases: ['munafiqun'] },
  { num: 64, ar: 'سُورَةُ التَّغَابُن', en: 'At-Taghabun', ur: 'التغابن', aliases: ['taghabun'] },
  { num: 65, ar: 'سُورَةُ الطَّلَاق', en: 'At-Talaq', ur: 'الطلاق', aliases: ['talaq'] },
  { num: 66, ar: 'سُورَةُ التَّحْرِيم', en: 'At-Tahrim', ur: 'التحریم', aliases: ['tahrim', 'tahreem'] },
  { num: 67, ar: 'سُورَةُ الْمُلْك', en: 'Al-Mulk', ur: 'الملک', aliases: ['mulk', 'mulak', 'tabarak', 'tabarakallazi'] },
  { num: 68, ar: 'سُورَةُ الْقَلَم', en: 'Al-Qalam', ur: 'القلم', aliases: ['qalam'] },
  { num: 69, ar: 'سُورَةُ الْحَاقَّة', en: 'Al-Haqqah', ur: 'الحاقہ', aliases: ['haqqah', 'haqqa'] },
  { num: 70, ar: 'سُورَةُ الْمَعَارِج', en: 'Al-Maarij', ur: 'المعارج', aliases: ['maarij'] },
  { num: 71, ar: 'سُورَةُ نُوح', en: 'Nuh', ur: 'نوح', aliases: ['nuh', 'nooh'] },
  { num: 72, ar: 'سُورَةُ الْجِنّ', en: 'Al-Jinn', ur: 'الجن', aliases: ['jinn', 'jin'] },
  { num: 73, ar: 'سُورَةُ الْمُزَّمِّل', en: 'Al-Muzzammil', ur: 'المزمل', aliases: ['muzzammil', 'muzammil'] },
  { num: 74, ar: 'سُورَةُ الْمُدَّثِّر', en: 'Al-Muddaththir', ur: 'المدثر', aliases: ['muddaththir', 'mudassir'] },
  { num: 75, ar: 'سُورَةُ الْقِيَامَة', en: 'Al-Qiyamah', ur: 'القیامہ', aliases: ['qiyamah', 'qiyama'] },
  { num: 76, ar: 'سُورَةُ الْإِنْسَان', en: 'Al-Insan', ur: 'الانسان', aliases: ['insan', 'dahr'] },
  { num: 77, ar: 'سُورَةُ الْمُرْسَلَات', en: 'Al-Mursalat', ur: 'المرسلات', aliases: ['mursalat'] },
  { num: 78, ar: 'سُورَةُ النَّبَأ', en: 'An-Naba', ur: 'النبأ', aliases: ['naba', 'amma'] },
  { num: 79, ar: 'سُورَةُ النَّازِعَات', en: 'An-Naziat', ur: 'النازعات', aliases: ['naziat'] },
  { num: 80, ar: 'سُورَةُ عَبَسَ', en: 'Abasa', ur: 'عبس', aliases: ['abasa'] },
  { num: 81, ar: 'سُورَةُ التَّكْوِير', en: 'At-Takwir', ur: 'التکویر', aliases: ['takwir', 'takweer'] },
  { num: 82, ar: 'سُورَةُ الْإِنْفِطَار', en: 'Al-Infitar', ur: 'الانفطار', aliases: ['infitar'] },
  { num: 83, ar: 'سُورَةُ الْمُطَفِّفِين', en: 'Al-Mutaffifin', ur: 'المطففین', aliases: ['mutaffifin'] },
  { num: 84, ar: 'سُورَةُ الْإِنْشِقَاق', en: 'Al-Inshiqaq', ur: 'الانشقاق', aliases: ['inshiqaq'] },
  { num: 85, ar: 'سُورَةُ الْبُرُوج', en: 'Al-Buruj', ur: 'البروج', aliases: ['buruj', 'burooj'] },
  { num: 86, ar: 'سُورَةُ الطَّارِق', en: 'At-Tariq', ur: 'الطارق', aliases: ['tariq'] },
  { num: 87, ar: 'سُورَةُ الْأَعْلَىٰ', en: 'Al-Ala', ur: 'الاعلیٰ', aliases: ['ala', 'aala', 'sabbihisma'] },
  { num: 88, ar: 'سُورَةُ الْغَاشِيَة', en: 'Al-Ghashiyah', ur: 'الغاشیہ', aliases: ['ghashiyah', 'ghashiya'] },
  { num: 89, ar: 'سُورَةُ الْفَجْر', en: 'Al-Fajr', ur: 'الفجر', aliases: ['fajr', 'fajar'] },
  { num: 90, ar: 'سُورَةُ الْبَلَد', en: 'Al-Balad', ur: 'البلد', aliases: ['balad'] },
  { num: 91, ar: 'سُورَةُ الشَّمْس', en: 'Ash-Shams', ur: 'الشمس', aliases: ['shams'] },
  { num: 92, ar: 'سُورَةُ اللَّيْل', en: 'Al-Layl', ur: 'اللیل', aliases: ['layl', 'lail'] },
  { num: 93, ar: 'سُورَةُ الضُّحَىٰ', en: 'Ad-Duhaa', ur: 'الضحیٰ', aliases: ['duha', 'duhaa', 'zuha'] },
  { num: 94, ar: 'سُورَةُ الشَّرْح', en: 'Ash-Sharh', ur: 'الشرح', aliases: ['sharh', 'inshirah', 'alam nashrah'] },
  { num: 95, ar: 'سُورَةُ التِّين', en: 'At-Tin', ur: 'التین', aliases: ['tin', 'teen'] },
  { num: 96, ar: 'سُورَةُ الْعَلَق', en: 'Al-Alaq', ur: 'العلق', aliases: ['alaq', 'iqra'] },
  { num: 97, ar: 'سُورَةُ الْقَدْر', en: 'Al-Qadr', ur: 'القدر', aliases: ['qadr', 'qadar', 'inna anzalna'] },
  { num: 98, ar: 'سُورَةُ الْبَيِّنَة', en: 'Al-Bayyinah', ur: 'البینہ', aliases: ['bayyinah', 'bayyina'] },
  { num: 99, ar: 'سُورَةُ الزَّلْزَلَة', en: 'Az-Zalzalah', ur: 'الزلزلہ', aliases: ['zalzalah', 'zalzala'] },
  { num: 100, ar: 'سُورَةُ الْعَادِيَات', en: 'Al-Adiyat', ur: 'العادیات', aliases: ['adiyat'] },
  { num: 101, ar: 'سُورَةُ الْقَارِعَة', en: 'Al-Qariah', ur: 'القارعہ', aliases: ['qariah', 'qaria'] },
  { num: 102, ar: 'سُورَةُ التَّكَاثُر', en: 'At-Takathur', ur: 'التکاثر', aliases: ['takathur', 'takasur'] },
  { num: 103, ar: 'سُورَةُ الْعَصْر', en: 'Al-Asr', ur: 'العصر', aliases: ['asr', 'asar'] },
  { num: 104, ar: 'سُورَةُ الْهُمَزَة', en: 'Al-Humazah', ur: 'الہمزہ', aliases: ['humazah', 'humaza'] },
  { num: 105, ar: 'سُورَةُ الْفِيل', en: 'Al-Fil', ur: 'الفیل', aliases: ['fil', 'feel'] },
  { num: 106, ar: 'سُورَةُ قُرَيْش', en: 'Quraysh', ur: 'قریش', aliases: ['quraysh', 'quraish'] },
  { num: 107, ar: 'سُورَةُ الْمَاعُون', en: 'Al-Maun', ur: 'الماعون', aliases: ['maun', 'maoon'] },
  { num: 108, ar: 'سُورَةُ الْكَوْثَر', en: 'Al-Kawthar', ur: 'الکوثر', aliases: ['kawthar', 'kausar', 'kawsar'] },
  { num: 109, ar: 'سُورَةُ الْكَافِرُون', en: 'Al-Kafirun', ur: 'الکافرون', aliases: ['kafirun', 'kafiroon'] },
  { num: 110, ar: 'سُورَةُ النَّصْر', en: 'An-Nasr', ur: 'النصر', aliases: ['nasr', 'nasar'] },
  { num: 111, ar: 'سُورَةُ الْمَسَد', en: 'Al-Masad', ur: 'المسد', aliases: ['masad', 'lahab'] },
  { num: 112, ar: 'سُورَةُ الْإِخْلَاص', en: 'Al-Ikhlas', ur: 'الاخلاص', aliases: ['ikhlas', 'qul huwallah', 'tawheed'] },
  { num: 113, ar: 'سُورَةُ الْفَلَق', en: 'Al-Falaq', ur: 'الفلق', aliases: ['falaq'] },
  { num: 114, ar: 'سُورَةُ النَّاس', en: 'An-Nas', ur: 'الناس', aliases: ['nas', 'naas'] },
];

export interface CanonicalTopHit {
  entity_type: 'quran' | 'dua' | 'hadith' | 'fiqh';
  entity_id: string;
  title_ar: string;
  title_en: string;
  subtitle: string;
  read_path: string;
  listen_query?: string;
}

const FAMOUS_CANONICAL_HITS: ReadonlyArray<{
  patterns: readonly string[];
  hit: CanonicalTopHit;
}> = [
  {
    patterns: ['ayatul kursi', 'ayat ul kursi', 'ayat al kursi', 'kursi', 'آية الكرسي', 'آیت الکرسی'],
    hit: {
      entity_type: 'quran',
      entity_id: 'surah:2:ayah:255',
      title_ar: 'آيَةُ الْكُرْسِيّ',
      title_en: 'Ayatul Kursi',
      subtitle: 'Surah Al-Baqarah · 2:255',
      read_path: '/tadabbur/quran/2?ayah=255',
      listen_query: 'Al-Baqarah',
    },
  },
  {
    patterns: ['amanar rasool', 'amanar rasul', 'last 2 ayahs', 'last two ayahs'],
    hit: {
      entity_type: 'quran',
      entity_id: 'surah:2:ayah:285',
      title_ar: 'آمَنَ الرَّسُولُ',
      title_en: 'Last Two Ayahs of Al-Baqarah',
      subtitle: 'Surah Al-Baqarah · 2:285–286',
      read_path: '/tadabbur/quran/2?ayah=285',
      listen_query: 'Al-Baqarah',
    },
  },
  {
    patterns: ['dua qunoot', 'qunoot', 'qunut', 'دعاء القنوت', 'دعائے قنوت'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:qunoot',
      title_ar: 'دُعَاءُ الْقُنُوت',
      title_en: 'Dua al-Qunoot',
      subtitle: 'Witr Prayer Supplication',
      read_path: '/tadabbur/ibadah?tab=duas',
    },
  },
  {
    patterns: ['subah sham azkar', 'morning azkar', 'subah ke azkar', 'صبح کے اذکار'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:morning-azkar',
      title_ar: 'أَذْكَارُ الصَّبَاح',
      title_en: 'Morning Azkar',
      subtitle: 'Daily protection & remembrance after Fajr',
      read_path: '/tadabbur/ibadah?tab=morning',
    },
  },
  {
    patterns: ['sone ki dua', 'sleeping dua', 'sleep dua', 'سونے کی دعا'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:sleeping',
      title_ar: 'أَذْكَارُ النَّوْم',
      title_en: 'Sleeping Duas',
      subtitle: 'Sunnah bedtime supplications',
      read_path: '/tadabbur/ibadah?tab=sleeping',
    },
  },
  {
    patterns: ['safar ki dua', 'travel dua', 'سفر کی دعا'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:travel',
      title_ar: 'دُعَاءُ السَّفَر',
      title_en: 'Travel Dua',
      subtitle: 'Supplication for journeys & travel',
      read_path: '/tadabbur/ibadah?tab=duas',
    },
  },
  {
    patterns: ['durood', 'darood', 'salawat', 'درود شریف'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:durood',
      title_ar: 'الصَّلَاةُ عَلَى النَّبِيّ ﷺ',
      title_en: 'Durood & Salawat',
      subtitle: 'Blessings upon the Prophet ﷺ',
      read_path: '/tadabbur/ibadah?tab=durood',
    },
  },
  {
    patterns: ['istighfar', 'astaghfar', 'sayyidul istighfar', 'استغفار'],
    hit: {
      entity_type: 'dua',
      entity_id: 'dua:istighfar',
      title_ar: 'الِاسْتِغْفَار',
      title_en: 'Istighfar & Tawbah',
      subtitle: 'Seeking forgiveness from Allah',
      read_path: '/tadabbur/ibadah?tab=duas',
    },
  },
  {
    patterns: ['namaz dua', 'salah', 'namaz', 'prayer guide', 'نماز'],
    hit: {
      entity_type: 'fiqh',
      entity_id: 'fiqh:salah',
      title_ar: 'الصَّلَاة',
      title_en: 'Salah & Prayer Duas',
      subtitle: 'Essential prayer guide & supplications',
      read_path: '/tadabbur/fiqh',
    },
  },
  {
    patterns: ['wudu', 'wuzu', 'ghusl', 'وضو'],
    hit: {
      entity_type: 'fiqh',
      entity_id: 'fiqh:wudu',
      title_ar: 'الْوُضُوء',
      title_en: 'Wudu (Ablution) Guide',
      subtitle: 'Fiqh of purification & ablution',
      read_path: '/tadabbur/fiqh',
    },
  },
  {
    patterns: ['bukhari', 'bukari', 'sahih bukhari', 'صحیح بخاری'],
    hit: {
      entity_type: 'hadith',
      entity_id: 'hadith:bukhari',
      title_ar: 'صَحِيحُ الْبُخَارِيّ',
      title_en: 'Sahih al-Bukhari',
      subtitle: 'Verified Hadith Collection',
      read_path: '/tadabbur/hadith/bukhari',
    },
  },
];

export function expandQueryTerms(rawQuery: string): {
  norm: string;
  folded: string;
  expandedTerms: string[];
} {
  const norm = normalizeTaffarusText(rawQuery);
  const folded = foldRomanPhonetics(rawQuery);
  const set = new Set<string>();
  if (norm) set.add(norm);
  if (folded) set.add(folded);

  for (const row of ROMAN_URDU_TOPIC_MAP) {
    const matched = row.aliases.some((alias) => {
      const aNorm = normalizeTaffarusText(alias);
      return norm === aNorm || norm.includes(aNorm) || folded.includes(foldRomanPhonetics(alias));
    });
    if (matched) {
      set.add(row.canonical);
      for (const exp of row.expansions) set.add(exp);
    }
  }
  return { norm, folded, expandedTerms: Array.from(set) };
}

/**
 * Deterministic instant Top-Hit resolver (< 0.5ms, zero AI, works 100% offline).
 */
export function resolveInstantTopHit(rawQuery: string): CanonicalTopHit | null {
  const norm = normalizeTaffarusText(rawQuery);
  const folded = foldRomanPhonetics(rawQuery);
  if (!norm || norm.length < 2) return null;

  // 1. Check exact famous Ayah / Dua / Hadith / Fiqh shortcuts
  for (const entry of FAMOUS_CANONICAL_HITS) {
    for (const pat of entry.patterns) {
      const pn = normalizeTaffarusText(pat);
      const pf = foldRomanPhonetics(pat);
      if (norm === pn || folded === pf || (norm.length >= 5 && norm.includes(pn))) {
        // If user also typed a specific Bukhari number (e.g. "bukhari 6116"), deep-link straight to it
        if (entry.hit.entity_id === 'hadith:bukhari') {
          const m = norm.match(/\b(\d{1,4})\b/);
          if (m) {
            return {
              ...entry.hit,
              entity_id: `hadith:bukhari:${m[1]}`,
              title_en: `Sahih al-Bukhari #${m[1]}`,
              read_path: `/tadabbur/hadith/bukhari?hadith=${encodeURIComponent(m[1])}`,
            };
          }
        }
        return entry.hit;
      }
    }
  }

  // 2. Check all 114 Surahs (zero-tashkeel Arabic, English, Urdu, Roman-Urdu aliases)
  const strippedSurah = folded.replace(/^(surah|sura|surat|سوره|سورة)\s+/i, '').trim();
  const strippedNormAr = norm.replace(/^(سوره|سورة)\s+/i, '').trim();

  for (const s of ALL_114_SURAHS) {
    const arNorm = normalizeTaffarusText(s.ar).replace(/^سوره\s+/, '').replace(/^ال/, '');
    const arFull = normalizeTaffarusText(s.ar).replace(/^سوره\s+/, '');
    const urNorm = normalizeTaffarusText(s.ur).replace(/^ال/, '');
    const enFold = foldRomanPhonetics(s.en).replace(/^al\s+|^an\s+|^ar\s+|^as\s+|^ash\s+|^at\s+|^az\s+/, '');

    const candidates = new Set<string>([
      arNorm,
      arFull,
      urNorm,
      normalizeTaffarusText(s.ur),
      enFold,
      foldRomanPhonetics(s.en),
      ...s.aliases.map((a) => foldRomanPhonetics(a)),
    ]);

    const qBare = strippedSurah.replace(/^(al|an|ar|as|ash|at|az)\s+/, '').trim();
    const arBare = strippedNormAr.replace(/^ال/, '').trim();

    if (
      candidates.has(strippedSurah) ||
      candidates.has(qBare) ||
      candidates.has(strippedNormAr) ||
      candidates.has(arBare) ||
      candidates.has(String(s.num)) && /^surah\s+\d+$/i.test(folded)
    ) {
      return {
        entity_type: 'quran',
        entity_id: `surah:${s.num}`,
        title_ar: s.ar,
        title_en: `Surah ${s.en}`,
        subtitle: `Surah ${s.num} · ${s.ur}`,
        read_path: `/tadabbur/quran/${s.num}`,
        listen_query: s.en,
      };
    }
  }

  return null;
}

export interface LocalInstantSearchResult {
  entity_type: 'quran' | 'dua' | 'hadith' | 'fiqh' | 'saved';
  entity_id: string;
  title: string;
  subtitle: string;
  deep_link: string;
  score: number;
}

/**
 * Offline < 5ms instant search over 114 Surahs + Famous Ayahs/Duas + Saved Vault items.
 */
export function searchLocalInstant(
  rawQuery: string,
  vaultItems: ReadonlyArray<VaultItem> = []
): { top_hit: CanonicalTopHit | null; items: LocalInstantSearchResult[] } {
  const { norm, folded, expandedTerms } = expandQueryTerms(rawQuery);
  if (!norm) return { top_hit: null, items: [] };

  const topHit = resolveInstantTopHit(rawQuery);
  const results: LocalInstantSearchResult[] = [];
  const seen = new Set<string>();

  const push = (it: LocalInstantSearchResult) => {
    const key = `${it.entity_type}:${it.entity_id}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(it);
  };

  // Match 114 Surahs
  for (const s of ALL_114_SURAHS) {
    const hay = normalizeTaffarusText(`${s.num} ${s.ar} ${s.en} ${s.ur} ${s.aliases.join(' ')}`);
    const hayFold = foldRomanPhonetics(`${s.num} ${s.en} ${s.aliases.join(' ')}`);
    if (hay.includes(norm) || hayFold.includes(folded) || expandedTerms.some((t) => t.length >= 3 && hay.includes(t))) {
      const exact = topHit?.entity_id === `surah:${s.num}`;
      push({
        entity_type: 'quran',
        entity_id: `surah:${s.num}`,
        title: `Surah ${s.en} — ${s.ar}`,
        subtitle: `Surah ${s.num} · ${s.ur}`,
        deep_link: `/tadabbur/quran/${s.num}`,
        score: exact ? 100 : 70,
      });
    }
  }

  // Match Famous Ayahs / Duas / Hadith / Fiqh
  for (const entry of FAMOUS_CANONICAL_HITS) {
    const hay = normalizeTaffarusText(
      `${entry.hit.title_en} ${entry.hit.title_ar} ${entry.hit.subtitle} ${entry.patterns.join(' ')}`
    );
    if (
      hay.includes(norm) ||
      foldRomanPhonetics(hay).includes(folded) ||
      expandedTerms.some((t) => t.length >= 3 && hay.includes(t))
    ) {
      push({
        entity_type: entry.hit.entity_type,
        entity_id: entry.hit.entity_id,
        title: `${entry.hit.title_en}`,
        subtitle: entry.hit.subtitle,
        deep_link: entry.hit.read_path,
        score: topHit?.entity_id === entry.hit.entity_id ? 98 : 65,
      });
    }
  }

  // Match Saved Vault items (offline personal library!)
  for (const vi of vaultItems) {
    if (vi.deleted_at !== null) continue;
    const hay = normalizeTaffarusText(
      `${vi.snapshot.title} ${vi.snapshot.subtitle || ''} ${vi.snapshot.excerpt || ''}`
    );
    if (hay.includes(norm) || expandedTerms.some((t) => t.length >= 3 && hay.includes(t))) {
      push({
        entity_type: 'saved',
        entity_id: `${vi.entity_type}:${vi.entity_id}`,
        title: vi.snapshot.title,
        subtitle: `Saved · ${vi.snapshot.subtitle || vi.entity_type}`,
        deep_link: vi.snapshot.deep_link,
        score: 80,
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return { top_hit: topHit, items: results.slice(0, 20) };
}
