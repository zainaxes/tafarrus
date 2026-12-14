/**
 * Phase 4 Unit Tests — Flagship Readers: Quran & Ahadith
 *
 * Covers pure deterministic logic with zero DOM/network flakiness:
 *  - Direct Quran verse reference parsing (2:255, 18:10, ٢:٢٥٥, clamping, invalid rejection)
 *  - Full Quran index + 6,236-Ayah keyword search (direct jump, Surah names, EN/UR/AR text)
 *  - Bulletproof Recitation State Machine (idle -> loading -> playing -> paused preserving exact ms -> resume, repeat, manual page turn override, stop/close)
 *  - Canonical 6 Sihah Sittah Hadith collections localized across all 13 Phase 2 languages
 *  - Canonical chapter Hadith range computation & Active Book vs All Books search
 *  - Classical Hadith Arabic word gloss lookup
 *  - Complete 13-language dictionary coverage for all Phase 4 keys
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_HADITH_BOOKS,
  DEFAULT_HADITH_BOOK_SLUG,
  NEXT_PLAYBACK_RATE,
  computeChaptersWithRanges,
  createInitialRecitationState,
  getLocalizedHadithBookTitle,
  normalizeArabicDigits,
  parseQuranVerseReference,
  recitationMachineReducer,
  resolveCanonicalHadithBook,
  resolveHadithArabicWordGloss,
  resolveReciteToggleIntent,
  searchHadithIndexLocal,
  searchQuranIndexAndAyahs,
} from '../modules/tadabbur/phase4FlagshipLogic';
import {
  TADABBUR_DICTIONARIES,
  TADABBUR_LANGUAGES,
  type TadabburLanguageCode,
} from '../modules/tadabbur/language/tadabburLanguageRegistry';
import type { FullQuranBundle, SurahMeta } from '../modules/tadabbur/realCorpusService';
import type { HadithChapter, HadithEntry } from '../modules/tadabbur/hadith/types';

const SAMPLE_SURAHS: SurahMeta[] = [
  {
    surah: 1,
    name_ar: 'الفاتحة',
    name_en: 'Al-Fatihah',
    meaning_en: 'The Opening',
    revelation: 'Meccan',
    ayah_count: 7,
    juz_start: 1,
    page_start: 1,
  },
  {
    surah: 2,
    name_ar: 'البقرة',
    name_en: 'Al-Baqarah',
    meaning_en: 'The Cow',
    revelation: 'Medinan',
    ayah_count: 286,
    juz_start: 1,
    page_start: 2,
  },
  {
    surah: 18,
    name_ar: 'الكهف',
    name_en: 'Al-Kahf',
    meaning_en: 'The Cave',
    revelation: 'Meccan',
    ayah_count: 110,
    juz_start: 15,
    page_start: 293,
  },
  {
    surah: 36,
    name_ar: 'يس',
    name_en: 'Ya-Sin',
    meaning_en: 'Ya Sin',
    revelation: 'Meccan',
    ayah_count: 83,
    juz_start: 22,
    page_start: 440,
  },
];

const SAMPLE_BUNDLE: FullQuranBundle = {
  version: 'test',
  surahs: [
    {
      surah: 1,
      ayahs: [
        {
          a: 1,
          ar: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
          en: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
          ur: 'اللہ کے نام سے شروع جو نہایت مہربان رحم والا',
        },
      ],
    },
    {
      surah: 2,
      ayahs: [
        {
          a: 255,
          ar: 'ٱللَّهُ لَا إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ',
          en: 'Allah - there is no deity except Him, the Ever-Living, the Sustainer of existence.',
          ur: 'اللہ ہے جس کے سوا کوئی معبود نہیں وہ آپ زندہ اور اوروں کا قائم رکھنے والا',
        },
        {
          a: 282,
          ar: 'يَـٰأَيُّهَا ٱلَّذِينَ ءَامَنُوا إِذَا تَدَايَنتُم بِدَيْنٍ',
          en: 'O you who have believed, when you contract a debt for a specified term, write it down.',
          ur: 'اے ایمان والو جب تم کسی مقرر میعاد تک ادھار کا لین دین کرو تو اسے لکھ لو',
        },
      ],
    },
  ],
};

test('parseQuranVerseReference parses Western, Arabic-Indic, and Urdu digits accurately', () => {
  assert.equal(normalizeArabicDigits('٢:٢٥٥'), '2:255');
  assert.deepEqual(parseQuranVerseReference('2:255', SAMPLE_SURAHS), { surah: 2, ayah: 255 });
  assert.deepEqual(parseQuranVerseReference('٢:٢٥٥', SAMPLE_SURAHS), { surah: 2, ayah: 255 });
  assert.deepEqual(parseQuranVerseReference('18:10', SAMPLE_SURAHS), { surah: 18, ayah: 10 });
  assert.deepEqual(parseQuranVerseReference('2 282', SAMPLE_SURAHS), { surah: 2, ayah: 282 });
  // Clamps out-of-range ayah to Surah's ayah_count
  assert.deepEqual(parseQuranVerseReference('1:99', SAMPLE_SURAHS), { surah: 1, ayah: 7 });
  // Rejects invalid Surah numbers
  assert.equal(parseQuranVerseReference('0:1', SAMPLE_SURAHS), null);
  assert.equal(parseQuranVerseReference('115:1', SAMPLE_SURAHS), null);
  assert.equal(parseQuranVerseReference('Baqarah', SAMPLE_SURAHS), null);
});

test('searchQuranIndexAndAyahs supports direct verse jump, Surah names, and full-Quran keyword search', () => {
  const direct = searchQuranIndexAndAyahs({
    query: '2:255',
    surahs: SAMPLE_SURAHS,
    bundle: SAMPLE_BUNDLE,
    preferredLang: 'en',
  });
  assert.ok(direct.directJump);
  assert.equal(direct.directJump.surah, 2);
  assert.equal(direct.directJump.ayah, 255);
  assert.equal(direct.directJump.meta.name_en, 'Al-Baqarah');

  const surahSearch = searchQuranIndexAndAyahs({
    query: 'Kahf',
    surahs: SAMPLE_SURAHS,
    bundle: SAMPLE_BUNDLE,
    preferredLang: 'en',
  });
  assert.equal(surahSearch.surahMatches.length, 1);
  assert.equal(surahSearch.surahMatches[0].surah, 18);

  const keywordSearch = searchQuranIndexAndAyahs({
    query: 'Ever-Living',
    surahs: SAMPLE_SURAHS,
    bundle: SAMPLE_BUNDLE,
    preferredLang: 'en',
  });
  assert.equal(keywordSearch.ayahMatches.length, 1);
  assert.equal(keywordSearch.ayahMatches[0].surah, 2);
  assert.equal(keywordSearch.ayahMatches[0].ayah, 255);

  const urduKeyword = searchQuranIndexAndAyahs({
    query: 'معبود',
    surahs: SAMPLE_SURAHS,
    bundle: SAMPLE_BUNDLE,
    preferredLang: 'ur',
  });
  assert.equal(urduKeyword.ayahMatches.length, 1);
  assert.equal(urduKeyword.ayahMatches[0].surah, 2);
  assert.equal(urduKeyword.ayahMatches[0].ayah, 255);
});

test('Recitation state machine handles play, pause preserving exact ms, resume, repeat, and manual page turn cleanly', () => {
  // Initial idle -> start playing Ayah 2:1
  let state = recitationMachineReducer(createInitialRecitationState(), {
    type: 'START_AYAH',
    surah: 2,
    ayah: 1,
  });
  assert.equal(state.status, 'loading');
  assert.equal(state.barVisible, true);
  assert.equal(state.surah, 2);
  assert.equal(state.ayah, 1);
  assert.equal(state.currentTimeMs, 0);

  // Audio playback confirmed
  state = recitationMachineReducer(state, { type: 'AUDIO_PLAYING' });
  assert.equal(state.status, 'playing');

  // Toggle intent while playing -> must pause
  assert.equal(resolveReciteToggleIntent(state, 2), 'pause');

  // Pause at 4,320ms -> exact position preserved
  state = recitationMachineReducer(state, { type: 'PAUSE', currentTimeMs: 4320 });
  assert.equal(state.status, 'paused');
  assert.equal(state.currentTimeMs, 4320);

  // Toggle intent while paused on same Surah -> resume (NOT restart from 0!)
  assert.equal(resolveReciteToggleIntent(state, 2), 'resume');
  state = recitationMachineReducer(state, { type: 'RESUME' });
  assert.equal(state.status, 'playing');
  assert.equal(state.currentTimeMs, 4320);

  // Repeat mode ON -> AYAH_ENDED stays on Ayah 1
  state = recitationMachineReducer(state, { type: 'TOGGLE_REPEAT' });
  assert.equal(state.repeatAyah, true);
  state = recitationMachineReducer(state, { type: 'AYAH_ENDED', totalAyahsInSurah: 286 });
  assert.equal(state.ayah, 1);
  assert.equal(state.currentTimeMs, 0);

  // Repeat mode OFF -> AYAH_ENDED advances to Ayah 2
  state = recitationMachineReducer(state, { type: 'TOGGLE_REPEAT' });
  state = recitationMachineReducer(state, { type: 'AYAH_ENDED', totalAyahsInSurah: 286 });
  assert.equal(state.ayah, 2);
  assert.equal(state.status, 'loading');

  // Manual page turn while playing -> smoothly re-anchors to new page's first Ayah
  state = recitationMachineReducer(state, { type: 'AUDIO_PLAYING' });
  state = recitationMachineReducer(state, {
    type: 'MANUAL_PAGE_TURN',
    surah: 2,
    firstAyahOnNewPage: 12,
  });
  assert.equal(state.ayah, 12);
  assert.equal(state.status, 'loading');

  // Playback rate cycling
  assert.equal(NEXT_PLAYBACK_RATE[1], 1.25);
  assert.equal(NEXT_PLAYBACK_RATE[1.25], 0.75);
  assert.equal(NEXT_PLAYBACK_RATE[0.75], 1);

  // Close & Stop resets cleanly
  state = recitationMachineReducer(state, { type: 'STOP_AND_CLOSE' });
  assert.equal(state.status, 'idle');
  assert.equal(state.barVisible, false);
  assert.equal(state.currentTimeMs, 0);
});

test('Canonical Sihah Sittah books default to Sahih al-Bukhari and localize across all 13 languages', () => {
  assert.equal(DEFAULT_HADITH_BOOK_SLUG, 'sahih-bukhari');
  assert.equal(CANONICAL_HADITH_BOOKS.length, 6);
  assert.equal(resolveCanonicalHadithBook('unknown-slug').slug, 'sahih-bukhari');
  assert.equal(resolveCanonicalHadithBook('sahih-muslim').slug, 'sahih-muslim');

  const expectedLangs: TadabburLanguageCode[] = TADABBUR_LANGUAGES.map((l) => l.code);
  for (const book of CANONICAL_HADITH_BOOKS) {
    for (const lang of expectedLangs) {
      const title = getLocalizedHadithBookTitle(book.slug, lang);
      assert.ok(title && title.trim().length > 0, `Missing title for ${book.slug} in ${lang}`);
    }
  }
  assert.equal(getLocalizedHadithBookTitle('sahih-bukhari', 'ur'), 'صحیح بخاری');
  assert.equal(getLocalizedHadithBookTitle('sahih-bukhari', 'ar'), 'صحيح البخاري');
});

test('computeChaptersWithRanges & searchHadithIndexLocal handle active-book and all-books search scopes', () => {
  const chapters: HadithChapter[] = [
    {
      id: 'bukhari-ch-1',
      book_slug: 'sahih-bukhari',
      chapter_number: 1,
      title_en: 'Revelation',
      title_ar: 'بدء الوحي',
      title_ur: 'وحی کا بیان',
      hadith_count: 7,
    },
    {
      id: 'bukhari-ch-2',
      book_slug: 'sahih-bukhari',
      chapter_number: 2,
      title_en: 'Belief',
      title_ar: 'الإيمان',
      title_ur: 'ایمان کا بیان',
      hadith_count: 51,
    },
  ];
  const entries: HadithEntry[] = [
    {
      id: 'b-1',
      book_slug: 'sahih-bukhari',
      chapter_id: 'bukhari-ch-1',
      chapter_number: 1,
      hadith_number: '1',
      hadith_number_int: 1,
      text_arabic: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
      text_english: 'The reward of deeds depends upon the intentions (niyyah).',
      text_urdu: 'تمام اعمال کا دارومدار نیتوں پر ہے',
      grade_normalized: 'sahih',
    },
    {
      id: 'b-7',
      book_slug: 'sahih-bukhari',
      chapter_id: 'bukhari-ch-1',
      chapter_number: 1,
      hadith_number: '7',
      hadith_number_int: 7,
      text_arabic: 'أخبرني أبو سفيان بن حرب أن هرقل أرسل إليه',
      text_english: 'Narrated Ibn Abbas: Abu Sufyan informed me that Heraclius sent for him.',
      text_urdu: 'ابو سفیان نے بیان کیا کہ ہرقل نے انہیں بلایا',
      grade_normalized: 'sahih',
    },
    {
      id: 'm-1',
      book_slug: 'sahih-muslim',
      chapter_id: 'muslim-ch-1',
      chapter_number: 1,
      hadith_number: '1907',
      hadith_number_int: 1907,
      text_arabic: 'إنما الأعمال بالنية',
      text_english: 'Deeds are judged by intentions (niyyah) in Muslim.',
      text_urdu: 'اعمال کا دارومدار نیت پر ہے',
      grade_normalized: 'sahih',
    },
  ];

  const enriched = computeChaptersWithRanges(chapters, entries);
  assert.equal(enriched[0].rangeStart, 1);
  assert.equal(enriched[0].rangeEnd, 7);
  assert.equal(enriched[1].rangeStart, 8);
  assert.equal(enriched[1].rangeEnd, 58);

  const activeOnly = searchHadithIndexLocal({
    query: 'niyyah',
    scope: 'active_book',
    activeBookSlug: 'sahih-bukhari',
    chapters: enriched,
    entries,
  });
  assert.equal(activeOnly.hadithMatches.length, 1);
  assert.equal(activeOnly.hadithMatches[0].book_slug, 'sahih-bukhari');

  const allBooks = searchHadithIndexLocal({
    query: 'niyyah',
    scope: 'all_books',
    activeBookSlug: 'sahih-bukhari',
    chapters: enriched,
    entries,
  });
  assert.equal(allBooks.hadithMatches.length, 2);

  // Word gloss lookup
  const gloss = resolveHadithArabicWordGloss({
    rawWord: 'بِالنِّيَّاتِ',
    lang: 'en',
  });
  assert.equal(gloss.isLexiconMatch, true);
  assert.ok(gloss.meaning.toLowerCase().includes('intention'));
});

test('All 13 Phase 2 languages include every new Phase 4 localization key', () => {
  const requiredPhase4Keys = [
    'surah',
    'ayah',
    'ayahs',
    'juz',
    'makki',
    'madani',
    'hadith',
    'chapter',
    'chapters',
    'bookmark',
    'bookmarked',
    'copy',
    'copied',
    'reciter',
    'speed',
    'repeat',
    'reciteFromHere',
    'wordMeaning',
    'searchQuranPlaceholder',
    'searchHadithPlaceholder',
    'translationUnavailable',
    'tafseerUnavailable',
    'loading',
  ] as const;

  for (const lang of TADABBUR_LANGUAGES) {
    const dict = TADABBUR_DICTIONARIES[lang.code];
    for (const key of requiredPhase4Keys) {
      assert.ok(
        typeof dict[key] === 'string' && dict[key].trim().length > 0,
        `Missing Phase 4 key "${key}" for language "${lang.code}"`
      );
    }
  }
});
