/**
 * Taffarus Tadabbur — Internal Phase 3 Engine Verification Harness
 *
 * Mounted strictly at `/tadabbur/_engine-test` (never exposed in end-user
 * navigation menus). Stress-tests every Phase 3 primitive end-to-end:
 *  1. Paginated Classical Index (114 authentic Surah entries, instant search,
 *     hidden-until-tap revelation filter drawer, 1-col mobile / 2-col desktop)
 *  2. Paginated Classical Reader (multi-length Arabic verses including full
 *     Ayah al-Dayn 2:282 to verify oversized single-item splitting, toggleable
 *     interlinear translation, responsive Hashiya marginal Tafseer, interactive
 *     boundary-safe context popover, font scale - A +, 3 paper themes, RTL/LTR)
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { ClassicalBookShell } from './ClassicalBookShell';
import {
  ClassicalBottomPaginationBar,
  ClassicalPageTransition,
  useBookPageGestures,
} from './ClassicalBottomPaginationBar';
import { ClassicalContextPopover } from './ClassicalContextPopover';
import {
  ClassicalIndexTopBar,
  ClassicalReaderTopBar,
} from './ClassicalTopBars';
import { OrnamentalBookFrame } from './OrnamentalBookFrame';
import {
  useDynamicIndexPagination,
  useDynamicReaderPagination,
} from './useDynamicPagination';
import { useReaderFontScale } from './useReaderFontScale';
import { useReaderTheme } from './useReaderTheme';
import type {
  ClassicalIndexEntry,
  ClassicalReaderItem,
  PaginatedReaderEntry,
  PopoverAnchorRect,
  ReaderToggleControl,
} from './types';

interface MockSurahEntry {
  number: number;
  arabicName: string;
  englishName: string;
  revelation: 'makki' | 'madani';
  ayahCount: number;
}

const SURAH_NAMES: ReadonlyArray<readonly [string, string, 'makki' | 'madani', number]> = [
  ['الفاتحة', 'Al-Fatihah', 'makki', 7],
  ['البقرة', 'Al-Baqarah', 'madani', 286],
  ['آل عمران', 'Aal-i-Imran', 'madani', 200],
  ['النساء', 'An-Nisa', 'madani', 176],
  ['المائدة', 'Al-Maidah', 'madani', 120],
  ['الأنعام', 'Al-Anam', 'makki', 165],
  ['الأعراف', 'Al-Araf', 'makki', 206],
  ['الأنفال', 'Al-Anfal', 'madani', 75],
  ['التوبة', 'At-Tawbah', 'madani', 129],
  ['يونس', 'Yunus', 'makki', 109],
  ['هود', 'Hud', 'makki', 123],
  ['يوسف', 'Yusuf', 'makki', 111],
  ['الرعد', 'Ar-Rad', 'madani', 43],
  ['إبراهيم', 'Ibrahim', 'makki', 52],
  ['الحجر', 'Al-Hijr', 'makki', 99],
  ['النحل', 'An-Nahl', 'makki', 128],
  ['الإسراء', 'Al-Isra', 'makki', 111],
  ['الكهف', 'Al-Kahf', 'makki', 110],
  ['مريم', 'Maryam', 'makki', 98],
  ['طه', 'Ta-Ha', 'makki', 135],
  ['الأنبياء', 'Al-Anbiya', 'makki', 112],
  ['الحج', 'Al-Hajj', 'madani', 78],
  ['المؤمنون', 'Al-Muminun', 'makki', 118],
  ['النور', 'An-Nur', 'madani', 64],
  ['الفرقان', 'Al-Furqan', 'makki', 77],
  ['الشعراء', 'Ash-Shuara', 'makki', 227],
  ['النمل', 'An-Naml', 'makki', 93],
  ['القصص', 'Al-Qasas', 'makki', 88],
  ['العنكبوت', 'Al-Ankabut', 'makki', 69],
  ['الروم', 'Ar-Rum', 'makki', 60],
  ['لقمان', 'Luqman', 'makki', 34],
  ['السجدة', 'As-Sajdah', 'makki', 30],
  ['الأحزاب', 'Al-Ahzab', 'madani', 73],
  ['سبأ', 'Saba', 'makki', 54],
  ['فاطر', 'Fatir', 'makki', 45],
  ['يس', 'Ya-Sin', 'makki', 83],
  ['الصافات', 'As-Saffat', 'makki', 182],
  ['ص', 'Sad', 'makki', 88],
  ['الزمر', 'Az-Zumar', 'makki', 75],
  ['غافر', 'Ghafir', 'makki', 85],
  ['فصلت', 'Fussilat', 'makki', 54],
  ['الشورى', 'Ash-Shura', 'makki', 53],
  ['الزخرف', 'Az-Zukhruf', 'makki', 89],
  ['الدخان', 'Ad-Dukhan', 'makki', 59],
  ['الجاثية', 'Al-Jathiyah', 'makki', 37],
  ['الأحقاف', 'Al-Ahqaf', 'makki', 35],
  ['محمد', 'Muhammad', 'madani', 38],
  ['الفتح', 'Al-Fath', 'madani', 29],
  ['الحجرات', 'Al-Hujurat', 'madani', 18],
  ['ق', 'Qaf', 'makki', 45],
  ['الذاريات', 'Adh-Dhariyat', 'makki', 60],
  ['الطور', 'At-Tur', 'makki', 49],
  ['النجم', 'An-Najm', 'makki', 62],
  ['القمر', 'Al-Qamar', 'makki', 55],
  ['الرحمن', 'Ar-Rahman', 'madani', 78],
  ['الواقعة', 'Al-Waqiah', 'makki', 96],
  ['الحديد', 'Al-Hadid', 'madani', 29],
  ['المجادلة', 'Al-Mujadila', 'madani', 22],
  ['الحشر', 'Al-Hashr', 'madani', 24],
  ['الممتحنة', 'Al-Mumtahanah', 'madani', 13],
  ['الصف', 'As-Saff', 'madani', 14],
  ['الجمعة', 'Al-Jumuah', 'madani', 11],
  ['المنافقون', 'Al-Munafiqun', 'madani', 11],
  ['التغابن', 'At-Taghabun', 'madani', 18],
  ['الطلاق', 'At-Talaq', 'madani', 12],
  ['التحريم', 'At-Tahrim', 'madani', 12],
  ['الملك', 'Al-Mulk', 'makki', 30],
  ['القلم', 'Al-Qalam', 'makki', 52],
  ['الحاقة', 'Al-Haqqah', 'makki', 52],
  ['المعارج', 'Al-Maarij', 'makki', 44],
  ['نوح', 'Nuh', 'makki', 28],
  ['الجن', 'Al-Jinn', 'makki', 28],
  ['المزمل', 'Al-Muzzammil', 'makki', 20],
  ['المدثر', 'Al-Muddaththir', 'makki', 56],
  ['القيامة', 'Al-Qiyamah', 'makki', 40],
  ['الإنسان', 'Al-Insan', 'madani', 31],
  ['المرسلات', 'Al-Mursalat', 'makki', 50],
  ['النبأ', 'An-Naba', 'makki', 40],
  ['النازعات', 'An-Naziat', 'makki', 46],
  ['عبس', 'Abasa', 'makki', 42],
  ['التكوير', 'At-Takwir', 'makki', 29],
  ['الانفطار', 'Al-Infitar', 'makki', 19],
  ['المطففين', 'Al-Mutaffifin', 'makki', 36],
  ['الانشقاق', 'Al-Inshiqaq', 'makki', 25],
  ['البروج', 'Al-Buruj', 'makki', 22],
  ['الطارق', 'At-Tariq', 'makki', 17],
  ['الأعلى', 'Al-Ala', 'makki', 19],
  ['الغاشية', 'Al-Ghashiyah', 'makki', 26],
  ['الفجر', 'Al-Fajr', 'makki', 30],
  ['البلد', 'Al-Balad', 'makki', 20],
  ['الشمس', 'Ash-Shams', 'makki', 15],
  ['الليل', 'Al-Layl', 'makki', 21],
  ['الضحى', 'Ad-Duha', 'makki', 11],
  ['الشرح', 'Ash-Sharh', 'makki', 8],
  ['التين', 'At-Tin', 'makki', 8],
  ['العلق', 'Al-Alaq', 'makki', 19],
  ['القدر', 'Al-Qadr', 'makki', 5],
  ['البينة', 'Al-Bayyinah', 'madani', 8],
  ['الزلزلة', 'Az-Zalzalah', 'madani', 8],
  ['العاديات', 'Al-Adiyat', 'makki', 11],
  ['القارعة', 'Al-Qariah', 'makki', 11],
  ['التكاثر', 'At-Takathur', 'makki', 8],
  ['العصر', 'Al-Asr', 'makki', 3],
  ['الهمزة', 'Al-Humazah', 'makki', 9],
  ['الفيل', 'Al-Fil', 'makki', 5],
  ['قريش', 'Quraysh', 'makki', 4],
  ['الماعون', 'Al-Maun', 'makki', 7],
  ['الكوثر', 'Al-Kawthar', 'makki', 3],
  ['الكافرون', 'Al-Kafirun', 'makki', 6],
  ['النصر', 'An-Nasr', 'madani', 3],
  ['المسد', 'Al-Masad', 'makki', 5],
  ['الإخلاص', 'Al-Ikhlas', 'makki', 4],
  ['الفلق', 'Al-Falaq', 'makki', 5],
  ['الناس', 'An-Nas', 'makki', 6],
];

interface SampleVerseData {
  surah: number;
  ayah: number;
  arabic: string;
  translation: string;
  hashiyaTitle: string;
  hashiyaText: string;
  rootNote: string;
}

const SAMPLE_VERSES: readonly SampleVerseData[] = [
  {
    surah: 2,
    ayah: 255,
    arabic:
      'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    translation:
      'Allah — there is no deity except Him, the Ever-Living, the Sustainer of all existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is before them and what will be after them, and they encompass not a thing of His knowledge except for what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.',
    hashiyaTitle: 'Ayah al-Kursi (2:255)',
    hashiyaText:
      'The greatest verse in the Book of Allah, uniting ten foundational affirmations of Divine Oneness, eternal life (al-Hayy), and absolute sustenance (al-Qayyum). Classical commentators note that His knowledge encompasses past, present, and unseen realities without fatigue.',
    rootNote: 'الْقَيُّومُ (q-w-m): The Self-Subsisting Sustainer through whom every creation endures.',
  },
  {
    surah: 2,
    ayah: 256,
    arabic:
      'لَا إِكْرَاهَ فِي الدِّينِ ۖ قَد تَّبَيَّنَ الرُّشْدُ مِنَ الْغَيِّ ۚ فَمَن يَكْفُرْ بِالطَّاغُوتِ وَيُؤْمِن بِاللَّهِ فَقَدِ اسْتَمْسَكَ بِالْعُرْوَةِ الْوُثْقَىٰ لَا انفِصَامَ لَهَا ۗ وَاللَّهُ سَمِيعٌ عَلِيمٌ',
    translation:
      'There shall be no compulsion in acceptance of the religion. The right course has become clear from the wrong. So whoever disbelieves in false deities and believes in Allah has grasped the most trustworthy handhold with no break in it. And Allah is Hearing and Knowing.',
    hashiyaTitle: 'Al-Baqarah 2:256',
    hashiyaText:
      'Al-Urwah al-Wuthqa ("the firmest handhold") is explained by Ibn Abbas and Mujahid as sincere faith and the testimony of Tawhid—an unbreakable bond anchored in clarity rather than coercion.',
    rootNote: 'الْعُرْوَةِ الْوُثْقَىٰ (w-th-q): A firm, unseverable covenant and secure refuge.',
  },
  {
    surah: 2,
    ayah: 257,
    arabic:
      'اللَّهُ وَلِيُّ الَّذِينَ آمَنُوا يُخْرِجُهُم مِّنَ الظُّلُمَاتِ إِلَى النُّورِ ۖ وَالَّذِينَ كَفَرُوا أَوْلِيَاؤُهُمُ الطَّاغُوتُ يُخْرِجُونَهُم مِّنَ النُّورِ إِلَى الظُّلُمَاتِ ۗ أُولَٰئِكَ أَصْحَابُ النَّارِ ۖ هُمْ فِيهَا خَالِدُونَ',
    translation:
      'Allah is the Ally of those who believe. He brings them out from darknesses into the light. And those who disbelieve — their allies are false deities. They take them out of the light into darknesses. Those are the companions of the Fire; they will abide eternally therein.',
    hashiyaTitle: 'Al-Baqarah 2:257',
    hashiyaText:
      'Notice the classical grammatical contrast: darknesses (az-zulumat) is plural because paths of confusion are many, while light (an-nur) is singular because guidance and truth are unified.',
    rootNote: 'وَلِيُّ (w-l-y): Close guardian, protector, and guiding patron.',
  },
  {
    // Intentionally the longest Ayah in the Quran (Ayah al-Dayn) to verify oversized single-item splitting!
    surah: 2,
    ayah: 282,
    arabic:
      'يَا أَيُّهَا الَّذِينَ آمَنُوا إِذَا تَدَايَنتُم بِدَيْنٍ إِلَىٰ أَجَلٍ مُّسَمًّى فَاكْتُبُوهُ ۚ وَلْيَكْتُب بَّيْنَكُمْ كَاتِبٌ بِالْعَدْلِ ۚ وَلَا يَأْبَ كَاتِبٌ أَن يَكْتُبَ كَمَا عَلَّمَهُ اللَّهُ ۚ فَلْيَكْتُبْ وَلْيُمْلِلِ الَّذِي عَلَيْهِ الْحَقُّ وَلْيَتَّقِ اللَّهَ رَبَّهُ وَلَا يَبْخَسْ مِنْهُ شَيْئًا ۚ فَإِن كَانَ الَّذِي عَلَيْهِ الْحَقُّ سَفِيهًا أَوْ ضَعِيفًا أَوْ لَا يَسْتَطِيعُ أَن يُمِلَّ هُوَ فَلْيُمْلِلْ وَلِيُّهُ بِالْعَدْلِ ۚ وَاسْتَشْهِدُوا شَهِيدَيْنِ مِن رِّجَالِكُمْ ۖ فَإِن لَّمْ يَكُونَا رَجُلَيْنِ فَرَجُلٌ وَامْرَأَتَانِ مِمَّن تَرْضَوْنَ مِنَ الشُّهَدَاءِ أَن تَضِلَّ إِحْدَاهُمَا فَتُذَكِّرَ إِحْدَاهُمَا الْأُخْرَىٰ ۚ وَلَا يَأْبَ الشُّهَدَاءُ إِذَا مَا دُعُوا ۚ وَلَا تَسْأَمُوا أَن تَكْتُبُوهُ صَغِيرًا أَوْ كَبِيرًا إِلَىٰ أَجَلِهِ ۚ ذَٰلِكُمْ أَقْسَطُ عِندَ اللَّهِ وَأَقْوَمُ لِلشَّهَادَةِ وَأَدْنَىٰ أَلَّا تَرْتَابُوا ۖ إِلَّا أَن تَكُونَ تِجَارَةً حَاضِرَةً تُدِيرُونَهَا بَيْنَكُمْ فَلَيْسَ عَلَيْكُمْ جُنَاحٌ أَلَّا تَكْتُبُوهَا ۗ وَأَشْهِدُوا إِذَا تَبَايَعْتُمْ ۚ وَلَا يُضَارَّ كَاتِبٌ وَلَا شَهِيدٌ ۚ وَإِن تَفْعَلُوا فَإِنَّهُ فُسُوقٌ بِكُمْ ۗ وَاتَّقُوا اللَّهَ ۖ وَيُعَلِّمُكُمُ اللَّهُ ۗ وَاللَّهُ بِكُلِّ شَيْءٍ عَلِيمٌ',
    translation:
      'O you who have believed, when you contract a debt for a specified term, write it down. And let a scribe write it between you in justice. Let no scribe refuse to write as Allah has taught him. So let him write and let the one who has the obligation dictate. And let him fear Allah, his Lord, and not leave anything out of it. But if the one who has the obligation is of limited understanding or weak or unable to dictate himself, then let his guardian dictate in justice. And bring to witness two witnesses from among your men. And if there are not two men available, then a man and two women from those whom you accept as witnesses — so that if one of the women errs, then the other can remind her. And let not the witnesses refuse when they are called upon. And do not be weary to write it, whether it is small or large, for its specified term. That is more just in the sight of Allah and stronger as evidence and more likely to prevent doubt between you, except when it is an immediate transaction which you conduct among yourselves. For then there is no blame upon you if you do not write it. And take witnesses when you conclude a contract. Let no scribe be harmed or any witness. For if you do so, indeed, it is grave disobedience in you. And fear Allah. And Allah teaches you. And Allah is Knowing of all things.',
    hashiyaTitle: 'Ayah al-Dayn (2:282)',
    hashiyaText:
      'The longest verse of the Noble Quran, establishing the jurisprudence of written contracts, impartial scribes, witnessed obligations, and protection of vulnerable parties. It concludes with the profound pairing: "And fear Allah, and Allah teaches you."',
    rootNote: 'أَقْسَطُ (q-s-ṭ): Most equitable, balanced, and protective of rights.',
  },
  {
    surah: 2,
    ayah: 285,
    arabic:
      'آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ وَالْمُؤْمِنُونَ ۚ كُلٌّ آمَنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ لَا نُفَرِّقُ بَيْنَ أَحَدٍ مِّن رُّسُلِهِ ۚ وَقَالُوا سَمِعْنَا وَأَطَعْنَا ۖ غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ',
    translation:
      'The Messenger has believed in what was revealed to him from his Lord, and so have the believers. All of them have believed in Allah and His angels and His books and His messengers, saying, "We make no distinction between any of His messengers." And they say, "We hear and we obey. We seek Your forgiveness, our Lord, and to You is the final destination."',
    hashiyaTitle: 'Khawatim al-Baqarah (2:285)',
    hashiyaText:
      'Revealed among the concluding treasures of Surah al-Baqarah, articulating the articles of faith and the humble believer’s response: hearing, obedience, and seeking forgiveness.',
    rootNote: 'الْمَصِيرُ (ṣ-y-r): Final return and ultimate destination.',
  },
  {
    surah: 2,
    ayah: 286,
    arabic:
      'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا ۚ لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ ۗ رَبَّنَا لَا تُؤَاخِذْنَا إِن نَّسِينَا أَوْ أَخْطَأْنَا ۚ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِن قَبْلِنَا ۚ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ ۖ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا ۚ أَنتَ مَوْلَانَا فَانصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
    translation:
      'Allah does not charge a soul except with that within its capacity. It will have the consequence of what good it has gained, and it will bear the consequence of what evil it has earned. "Our Lord, do not impose blame upon us if we have forgotten or erred. Our Lord, and lay not upon us a burden like that which You laid upon those before us. Our Lord, and burden us not with that which we have no ability to bear. And pardon us; and forgive us; and have mercy upon us. You are our protector, so give us victory over the disbelieving people."',
    hashiyaTitle: 'Al-Baqarah 2:286',
    hashiyaText:
      'Narrated in Sahih Muslim that upon each supplication in this closing verse, Allah responded: "I have done so." It seals the Surah with mercy, capacity, and reliance upon Allah.',
    rootNote: 'وُسْعَهَا (w-s-ʿ): Comforting capacity and manageable measure.',
  },
];

export interface ClassicalEngineTestHarnessProps {
  initialMode?: 'index' | 'reader';
  onBackToHub: () => void;
}

export const ClassicalEngineTestHarness: React.FC<
  ClassicalEngineTestHarnessProps
> = ({ initialMode = 'reader', onBackToHub }) => {
  const { language, dir, dict, formatNumber, selectLanguage } = useTadabburLanguage();
  const { theme, setTheme } = useReaderTheme('dark');
  const {
    step: fontStep,
    metrics: fontMetrics,
    increase: increaseFont,
    decrease: decreaseFont,
    canIncrease: canIncreaseFont,
    canDecrease: canDecreaseFont,
  } = useReaderFontScale();

  const [viewMode, setViewMode] = useState<'index' | 'reader'>(initialMode);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [revelationFilter, setRevelationFilter] = useState<'all' | 'makki' | 'madani'>('all');
  const [selectedSurah, setSelectedSurah] = useState<number>(2);
  const [showTranslation, setShowTranslation] = useState<boolean>(true);
  const [showHashiya, setShowHashiya] = useState<boolean>(false);

  const [popoverState, setPopoverState] = useState<{
    anchorRect: PopoverAnchorRect;
    title: string;
    body: string;
  } | null>(null);

  const frameRef = useRef<HTMLDivElement | null>(null);

  // ============================================================================
  // INDEX DATA & PAGINATION
  // ============================================================================

  const allSurahEntries = useMemo<ClassicalIndexEntry<MockSurahEntry>[]>(() => {
    return SURAH_NAMES.map(([arabicName, englishName, revelation, ayahCount], idx) => {
      const number = idx + 1;
      return {
        id: `surah-${number}`,
        anchorId: `surah-${number}`,
        number,
        primaryTitle: arabicName,
        secondaryTitle: englishName,
        metaText: `${revelation === 'makki' ? 'Makki' : 'Madani'} · ${formatNumber(ayahCount)}`,
        searchText: `${number} ${arabicName} ${englishName} ${revelation}`,
        data: { number, arabicName, englishName, revelation, ayahCount },
      };
    });
  }, [formatNumber]);

  const filteredByRevelation = useMemo(() => {
    if (revelationFilter === 'all') return allSurahEntries;
    return allSurahEntries.filter((e) => e.data.revelation === revelationFilter);
  }, [allSurahEntries, revelationFilter]);

  const indexPagination = useDynamicIndexPagination({
    items: filteredByRevelation,
    searchQuery,
    rowHeightPx: 54,
    enableTwoColumnsOnDesktop: true,
    filterKey: revelationFilter,
  });

  // ============================================================================
  // READER DATA & PAGINATION
  // ============================================================================

  const readerItems = useMemo<ClassicalReaderItem<SampleVerseData>[]>(() => {
    return SAMPLE_VERSES.map((v) => ({
      anchorId: `ayah-${v.surah}:${v.ayah}`,
      splittableText: v.arabic,
      splittableTranslation: v.translation,
      hashiyaTitle: v.hashiyaTitle,
      hashiyaText: v.hashiyaText,
      data: v,
    }));
  }, []);

  const handleOpenVersePopover = useCallback(
    (
      ev: React.MouseEvent<HTMLElement>,
      verse: SampleVerseData,
      isMeasurement: boolean
    ) => {
      if (isMeasurement) return;
      const rect = ev.currentTarget.getBoundingClientRect();
      setPopoverState({
        anchorRect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        title: `${dict.quran} ${formatNumber(verse.surah)}:${formatNumber(verse.ayah)}`,
        body: verse.rootNote,
      });
    },
    [dict.quran, formatNumber]
  );

  const renderReaderItem = useCallback(
    (entry: PaginatedReaderEntry<SampleVerseData>, isMeasurement: boolean) => {
      const verse = entry.item.data;
      const arabicText = entry.segmentText ?? verse.arabic;
      const translationText = entry.segmentTranslation ?? verse.translation;
      const isContinuation = entry.segmentCount > 1;
      const isFinalSegment = entry.segmentIndex === entry.segmentCount - 1;

      return (
        <article
          data-testid={isMeasurement ? undefined : `reader-item-${entry.instanceKey}`}
          data-anchor-id={entry.item.anchorId}
          style={{
            paddingInline: 4,
            paddingBottom: 10,
            borderBottom: '1px solid var(--paper-highlight)',
            boxSizing: 'border-box',
          }}
        >
          {/* Arabic Primary Line */}
          <p
            dir="rtl"
            lang="ar"
            onClick={(ev) => handleOpenVersePopover(ev, verse, isMeasurement)}
            style={{
              margin: 0,
              fontFamily: "'Amiri', 'Noto Naskh Arabic', 'Scheherazade New', serif",
              fontSize: 'var(--reader-arabic-size, 22px)',
              lineHeight: 'var(--reader-line-height, 1.96)',
              color: 'var(--paper-ink)',
              textAlign: 'justify',
              textAlignLast: 'right',
              cursor: isMeasurement ? 'default' : 'pointer',
            }}
          >
            <span>{arabicText}</span>
            {isFinalSegment ? (
              <span
                style={{
                  display: 'inline-block',
                  marginInlineStart: 8,
                  color: 'var(--paper-accent)',
                  fontSize: '0.78em',
                  fontWeight: 600,
                }}
              >
                ﴿{formatNumber(verse.ayah)}﴾
              </span>
            ) : (
              <span
                style={{
                  display: 'inline-block',
                  marginInlineStart: 6,
                  color: 'var(--paper-ink-muted)',
                  fontSize: '0.62em',
                }}
              >
                ({formatNumber(entry.segmentIndex + 1)}/{formatNumber(entry.segmentCount)})
              </span>
            )}
          </p>

          {/* Optional Interlinear Translation */}
          {showTranslation && translationText ? (
            <p
              dir={dir}
              style={{
                margin: '6px 0 0',
                fontSize: 'var(--reader-translation-size, 14px)',
                lineHeight: 'var(--reader-translation-line-height, 1.56)',
                color: 'var(--paper-ink-muted)',
                textAlign: dir === 'rtl' ? 'right' : 'left',
              }}
            >
              {isContinuation && entry.segmentIndex === 0
                ? `${formatNumber(verse.surah)}:${formatNumber(verse.ayah)} — `
                : !isContinuation
                ? `${formatNumber(verse.surah)}:${formatNumber(verse.ayah)} — `
                : ''}
              {translationText}
            </p>
          ) : null}
        </article>
      );
    },
    [showTranslation, dir, formatNumber, handleOpenVersePopover]
  );

  const readerPagination = useDynamicReaderPagination({
    items: readerItems,
    renderItem: renderReaderItem,
    itemGapPx: 10,
    dir,
    layoutKey: `${fontStep}:${showTranslation}:${showHashiya}:${language}:${viewMode}`,
  });

  // Synced Hashiya notes for ONLY the anchors visible on the current page
  const visibleHashiyaItems = useMemo(() => {
    const visibleAnchorSet = new Set(readerPagination.currentPageData?.anchorIds ?? []);
    return readerItems.filter((item) => visibleAnchorSet.has(item.anchorId));
  }, [readerItems, readerPagination.currentPageData]);

  // Active pagination & reading direction
  const activeReadingDir = viewMode === 'reader' ? dir : dir;
  const activePagination = viewMode === 'index' ? indexPagination : readerPagination;

  const gestures = useBookPageGestures({
    readingDirection: activeReadingDir,
    onNextPage: activePagination.nextPage,
    onPrevPage: activePagination.prevPage,
    enabled: true,
  });

  // Reader toggles (strictly clean inline controls)
  const readerToggles: ReaderToggleControl[] = useMemo(
    () => [
      {
        id: 'translation',
        label: dict.translation,
        active: showTranslation,
        onToggle: () => setShowTranslation((v) => !v),
        testId: 'harness-toggle-translation',
      },
      {
        id: 'tafseer',
        label: dict.tafseer,
        active: showHashiya,
        onToggle: () => setShowHashiya((v) => !v),
        testId: 'harness-toggle-hashiya',
      },
    ],
    [dict.translation, dict.tafseer, showTranslation, showHashiya]
  );

  const currentSurahMeta = SURAH_NAMES[selectedSurah - 1] ?? SURAH_NAMES[1];

  // Compact mode & language selector inside top bar slot for instant verification
  const modeAndLangControls = (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
      <select
        aria-label="Test Mode"
        data-testid="harness-mode-select"
        value={viewMode}
        onChange={(e) => {
          setPopoverState(null);
          setViewMode(e.target.value as 'index' | 'reader');
        }}
        style={{
          height: 32,
          paddingInline: 6,
          borderRadius: 5,
          border: '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 12,
          fontWeight: 600,
          fontFamily: 'inherit',
          cursor: 'pointer',
          maxWidth: '100%',
        }}
      >
        <option value="reader">Reader</option>
        <option value="index">Index</option>
      </select>
    </div>
  );

  const filterSlot = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {(['all', 'makki', 'madani'] as const).map((kind) => {
          const active = revelationFilter === kind;
          return (
            <button
              key={kind}
              type="button"
              data-testid={`harness-filter-${kind}`}
              onClick={() => setRevelationFilter(kind)}
              style={{
                height: 30,
                paddingInline: 10,
                borderRadius: 5,
                border: active
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
                backgroundColor: active ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 12,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {kind === 'all' ? dict.allBooks : kind === 'makki' ? 'Makki' : 'Madani'}
            </button>
          );
        })}
      </div>

      {/* Quick RTL / LTR verification switch */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {(['en', 'ar', 'ur'] as const).map((code) => {
          const active = language === code;
          return (
            <button
              key={code}
              type="button"
              data-testid={`harness-lang-${code}`}
              onClick={() => selectLanguage(code)}
              style={{
                height: 28,
                paddingInline: 9,
                borderRadius: 5,
                border: active
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
                backgroundColor: active ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 11.5,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {code.toUpperCase()}
            </button>
          );
        })}
      </div>
    </div>
  );

  const topBar =
    viewMode === 'index' ? (
      <ClassicalIndexTopBar
        onBack={onBackToHub}
        selectorSlot={modeAndLangControls}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={`${dict.search} ${dict.quran}...`}
        filterSlot={filterSlot}
        hasActiveFilter={revelationFilter !== 'all'}
        paperTheme={theme}
        onSelectPaperTheme={setTheme}
      />
    ) : (
      <ClassicalReaderTopBar
        onBack={() => setViewMode('index')}
        sectionSelectorSlot={
          <select
            aria-label={dict.quran}
            data-testid="harness-surah-select"
            value={selectedSurah}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'lang:en' || val === 'lang:ar' || val === 'lang:ur') {
                selectLanguage(val.split(':')[1] as 'en' | 'ar' | 'ur');
                return;
              }
              if (val === 'mode:index') {
                setViewMode('index');
                return;
              }
              setSelectedSurah(Number(val));
            }}
            style={{
              height: 32,
              maxWidth: '100%',
              paddingInline: 6,
              borderRadius: 5,
              border: '1px solid var(--paper-border-secondary)',
              backgroundColor: 'var(--paper-surface)',
              color: 'var(--paper-ink)',
              fontSize: 12,
              fontWeight: 600,
              fontFamily: 'inherit',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              cursor: 'pointer',
            }}
          >
            <option value={2}>
              {formatNumber(2)}. {currentSurahMeta[1]}
            </option>
            <option value="mode:index">↳ {dict.allBooks} (Index)</option>
            <option value="lang:en">Lang: EN (LTR)</option>
            <option value="lang:ar">Lang: العربية (RTL)</option>
            <option value="lang:ur">Lang: اردو (RTL)</option>
          </select>
        }
        toggles={readerToggles}
        onDecreaseFont={decreaseFont}
        onIncreaseFont={increaseFont}
        canDecreaseFont={canDecreaseFont}
        canIncreaseFont={canIncreaseFont}
        paperTheme={theme}
        onSelectPaperTheme={setTheme}
      />
    );

  const bottomBar = (
    <ClassicalBottomPaginationBar
      currentPage={activePagination.currentPage}
      totalPages={activePagination.totalPages}
      onPrevPage={activePagination.prevPage}
      onNextPage={activePagination.nextPage}
      onGoToPage={activePagination.goToPage}
      readingDirection={activeReadingDir}
    />
  );

  const hashiyaContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {visibleHashiyaItems.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--paper-ink-muted)' }}>{dict.noResults}</p>
      ) : (
        visibleHashiyaItems.map((item) => (
          <div
            key={item.anchorId}
            data-testid={`hashiya-note-${item.anchorId}`}
            style={{
              paddingBottom: 10,
              borderBottom: '1px solid var(--paper-highlight)',
            }}
          >
            <div
              style={{
                fontWeight: 600,
                color: 'var(--paper-accent)',
                marginBottom: 4,
              }}
            >
              {item.hashiyaTitle}
            </div>
            <p style={{ margin: 0, color: 'var(--paper-ink)' }}>
              {item.hashiyaText}
            </p>
          </div>
        ))
      )}
    </div>
  );

  return (
    <ClassicalBookShell
      paperTheme={theme}
      fontMetrics={fontMetrics}
      topBar={topBar}
      bottomBar={bottomBar}
      testId="classical-engine-test-harness"
    >
      {/* Hidden identically-styled off-screen measurement host for Reader mode */}
      {viewMode === 'reader' ? readerPagination.measureHost : null}

      <OrnamentalBookFrame
        frameRef={frameRef}
        contentContainerRef={
          viewMode === 'index'
            ? indexPagination.containerRef
            : readerPagination.containerRef
        }
        readingDirection={activeReadingDir}
        showHashiya={viewMode === 'reader' && showHashiya}
        hashiyaTitle={dict.tafseer}
        hashiyaContent={hashiyaContent}
        onCloseHashiya={() => setShowHashiya(false)}
        canvasTouchHandlers={gestures.touchHandlers}
        headerStart={
          viewMode === 'index'
            ? dict.quran
            : `${currentSurahMeta[0]} · ${currentSurahMeta[1]}`
        }
        headerEnd={
          viewMode === 'index'
            ? `${formatNumber(indexPagination.totalFilteredCount)} / ${formatNumber(
                allSurahEntries.length
              )}`
            : `${dict.page} ${formatNumber(readerPagination.currentPage)}`
        }
      >
        <ClassicalPageTransition
          pageKey={`${viewMode}-${activePagination.currentPage}-${searchQuery}-${revelationFilter}`}
          readingDirection={activeReadingDir}
          turnDirection={gestures.lastTurnDirection}
        >
          {viewMode === 'index' ? (
            indexPagination.pageItems.length === 0 ? (
              <div
                data-testid="classical-index-empty-state"
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: 'var(--paper-ink-muted)',
                  textAlign: 'center',
                }}
              >
                <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--paper-ink)' }}>
                  {dict.noResults}
                </span>
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{
                      height: 32,
                      paddingInline: 12,
                      borderRadius: 5,
                      border: '1px solid var(--paper-accent)',
                      backgroundColor: 'transparent',
                      color: 'var(--paper-accent)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {dict.clear}
                  </button>
                ) : null}
              </div>
            ) : (
              <div
                data-testid="classical-index-grid"
                data-columns={indexPagination.columns}
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    indexPagination.columns === 2 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
                  columnGap: 24,
                  width: '100%',
                  alignContent: 'start',
                }}
              >
                {indexPagination.pageItems.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`classical-index-row-${entry.number}`}
                    onClick={() => {
                      setSelectedSurah(entry.data.number);
                      setViewMode('reader');
                    }}
                    style={{
                      height: 54,
                      width: '100%',
                      paddingInline: 8,
                      border: 'none',
                      borderBottom: '1px solid var(--paper-highlight)',
                      backgroundColor: 'transparent',
                      color: 'var(--paper-ink)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      cursor: 'pointer',
                      textAlign: 'start',
                      fontFamily: 'inherit',
                      boxSizing: 'border-box',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          minWidth: 28,
                          height: 28,
                          borderRadius: 5,
                          border: '1px solid var(--paper-border-secondary)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--paper-accent)',
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                        }}
                      >
                        {formatNumber(entry.data.number)}
                      </span>
                      <span
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          minWidth: 0,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: 'var(--paper-ink)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.secondaryTitle}
                        </span>
                        <span
                          style={{
                            fontSize: 11.5,
                            color: 'var(--paper-ink-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.metaText}
                        </span>
                      </span>
                    </span>

                    <span
                      dir="rtl"
                      lang="ar"
                      style={{
                        fontFamily: "'Amiri', 'Noto Naskh Arabic', serif",
                        fontSize: 18,
                        fontWeight: 600,
                        color: 'var(--paper-ink)',
                        flexShrink: 0,
                      }}
                    >
                      {entry.primaryTitle}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div
              data-testid="classical-reader-page-content"
              data-active-anchor={readerPagination.activeAnchorId ?? ''}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                width: '100%',
                boxSizing: 'border-box',
              }}
            >
              {readerPagination.pageItems.map((entry) => (
                <React.Fragment key={entry.instanceKey}>
                  {renderReaderItem(entry, false)}
                </React.Fragment>
              ))}
            </div>
          )}
        </ClassicalPageTransition>
      </OrnamentalBookFrame>

      {/* Boundary-Safe Context Popover triggered on word/verse tap */}
      <ClassicalContextPopover
        open={Boolean(popoverState)}
        anchorRect={popoverState?.anchorRect ?? null}
        boundaryRef={frameRef}
        pageKey={`${viewMode}-${activePagination.currentPage}`}
        onClose={() => setPopoverState(null)}
        title={popoverState?.title}
      >
        {popoverState?.body}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};

export default ClassicalEngineTestHarness;
