import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  computeRecordTotalBytes,
  estimateSurahBytes,
  formatOfflineBytes,
  makeAudioBlobKey,
  makeNativeAudioRelPath,
  surahOfflineStore,
} from '../modules/tadabbur/quran/storage/surahOfflineStore';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';
import type { CompactAyahRow, SurahMeta } from '../modules/tadabbur/realCorpusService';

const ROOT = join(import.meta.dir, '../..');
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

const SAMPLE_META: SurahMeta = {
  surah: 1,
  name_ar: 'الفاتحة',
  name_en: 'Al-Fatihah',
  meaning_en: 'The Opening',
  revelation_type: 'Meccan',
  ayah_count: 2,
  juz_start: 1,
  juz_end: 1,
  sajdah_ayahs: [],
  requires_bismillah_header: false,
  bismillah_counted_as_ayah_1: true,
};

const SAMPLE_ROWS: CompactAyahRow[] = [
  { a: 1, j: 1, s: 0, ar: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', ur: 'اللہ کے نام سے شروع', en: 'In the name of Allah' },
  { a: 2, j: 1, s: 0, ar: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ', ur: 'سب خوبیاں اللہ کو', en: 'All praise is due to Allah' },
];

describe('Surah Offline Downloads — Store & Helpers', () => {
  beforeEach(() => {
    surahOfflineStore.__resetForTests();
  });

  test('path/key helpers sanitize reciter IDs and pad surah/ayah numbers', () => {
    expect(makeAudioBlobKey(1, 'Alafasy_128kbps', 7)).toBe('audio:001:Alafasy_128kbps:007');
    expect(makeNativeAudioRelPath(36, 'Husary/128..bad', 12)).toBe(
      'taffarus_surahs/s036/Husary_128..bad/012.mp3'
    );
    expect(formatOfflineBytes(512)).toBe('512 B');
    expect(formatOfflineBytes(2048)).toBe('2 KB');
    expect(formatOfflineBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  test('estimateSurahBytes grows cleanly from surah only -> +translation -> +recitation', () => {
    const only = estimateSurahBytes({ ayahCount: 10, includeTranslation: false, includeRecitation: false });
    const withTr = estimateSurahBytes({ ayahCount: 10, includeTranslation: true, includeRecitation: false });
    const withAll = estimateSurahBytes({ ayahCount: 10, includeTranslation: true, includeRecitation: true });
    expect(withTr).toBeGreaterThan(only);
    expect(withAll).toBeGreaterThan(withTr);
  });

  test('downloads Surah only, then merges Translation and Recitation without overwriting', async () => {
    const res1 = await surahOfflineStore.downloadSurahSelection({
      meta: SAMPLE_META,
      includeTranslation: false,
      includeRecitation: false,
      loaders: {
        loadSurahRows: async () => SAMPLE_ROWS,
      },
    });

    expect(res1.ok).toBe(true);
    expect(surahOfflineStore.isSurahDownloaded(1)).toBe(true);
    expect(Object.keys(surahOfflineStore.getSurahRecord(1)?.translations ?? {})).toHaveLength(0);
    expect(Object.keys(surahOfflineStore.getSurahRecord(1)?.recitations ?? {})).toHaveLength(0);

    const phases: string[] = [];
    const res2 = await surahOfflineStore.downloadSurahSelection({
      meta: SAMPLE_META,
      includeTranslation: true,
      translation: { id: 'ur.kanzuliman', label: 'Urdu (Kanzul Iman)', lang: 'ur', dir: 'rtl' },
      includeRecitation: true,
      reciter: { id: 'Alafasy_128kbps', label: 'Mishary Alafasy', baseUrl: 'https://everyayah.com/data/Alafasy_128kbps' },
      onProgress: (p) => phases.push(p.phase),
      loaders: {
        loadSurahRows: async () => SAMPLE_ROWS,
        loadTranslationRows: async () => ({ 1: 'اللہ کے نام سے شروع', 2: 'سب خوبیاں اللہ کو' }),
        fetchAudioBytes: async () => new Uint8Array([1, 2, 3, 4]),
      },
    });

    expect(res2.ok).toBe(true);
    expect(phases).toContain('translation');
    expect(phases).toContain('recitation');
    expect(phases).toContain('done');

    const stored = surahOfflineStore.getSurahRecord(1);
    expect(stored?.hasArabic).toBe(true);
    expect(stored?.translations['ur.kanzuliman']?.ayahCount).toBe(2);
    expect(stored?.recitations['Alafasy_128kbps']?.complete).toBe(true);
    expect(stored?.recitations['Alafasy_128kbps']?.downloadedAyahs).toBe(2);
    expect(stored?.totalBytes).toBe(computeRecordTotalBytes(stored!));

    const tr = await surahOfflineStore.getStoredTranslation(1, 'ur.kanzuliman');
    expect(tr?.rows[2]).toBe('سب خوبیاں اللہ کو');

    await surahOfflineStore.removeTranslation(1, 'ur.kanzuliman');
    expect(surahOfflineStore.getSurahRecord(1)?.translations['ur.kanzuliman']).toBeUndefined();
    expect(surahOfflineStore.getSurahRecord(1)?.recitations['Alafasy_128kbps']).toBeDefined();

    await surahOfflineStore.removeSurah(1);
    expect(surahOfflineStore.isSurahDownloaded(1)).toBe(false);
    expect(surahOfflineStore.getAllSurahs()).toHaveLength(0);
  });

  test('routeParser preserves translation, reciter, and autoplay query params for offline Surah links', () => {
    const parsed = parseTadabburHubRoute(
      '/quran/36',
      '?translation=ur.kanzuliman&reciter=Husary_128kbps&autoplay=1'
    );
    expect(parsed.kind).toBe('quran');
    if (parsed.kind === 'quran') {
      expect(parsed.surah).toBe(36);
      expect(parsed.translation).toBe('ur.kanzuliman');
      expect(parsed.reciter).toBe('Husary_128kbps');
      expect(parsed.autoplay).toBe(true);
    }
  });
});

describe('Surah Offline Downloads — UI & Integration Invariants', () => {
  test('ClassicalQuranIndexScreen exposes download button per Surah card and opens SurahDownloadModal', () => {
    const idx = readRepo('src/modules/tadabbur/quran/ClassicalQuranIndexScreen.tsx');
    expect(idx).toContain('quran-surah-download-');
    expect(idx).toContain('<SurahDownloadModal');
    expect(idx).toContain('taffarus-surah-card-wrap');
    expect(idx).toContain('e.stopPropagation()');
  });

  test('SurahDownloadModal uses native dialog with all three options and zero em dashes', () => {
    const modal = readRepo('src/modules/tadabbur/quran/SurahDownloadModal.tsx');
    expect(modal).toContain('<dialog');
    expect(modal).toContain("closedby: 'any'");
    expect(modal).toContain('surah-dl-opt-only');
    expect(modal).toContain('surah-dl-opt-translation');
    expect(modal).toContain('surah-dl-translation-select');
    expect(modal).toContain('surah-dl-opt-recitation');
    expect(modal).toContain('surah-dl-qari-select');
    expect(modal).not.toContain('—');
  });

  test('HomeScreen mounts organized OfflineHomeView when offline on both web and native branches', () => {
    const home = readRepo('src/screens/HomeScreen.tsx');
    expect(home).toContain('<OfflineHomeView');
    expect(home).toContain('surahOfflineStore.getAllSurahs()');
    const view = readRepo('src/features/offline/OfflineHomeView.tsx');
    expect(view).toContain('home-offline-library');
    expect(view).toContain('offline-home-section-surahs');
    expect(view).toContain('offline-home-section-audio');
    expect(view).toContain('offline-home-section-books');
    expect(view).not.toContain('—');
  });

  test('Quran reader & recitation hook check offline store before network', () => {
    const corpus = readRepo('src/modules/tadabbur/realCorpusService.ts');
    const editions = readRepo('src/modules/tadabbur/quran/useReaderEditions.ts');
    const recite = readRepo('src/modules/tadabbur/quran/useQuranRecitation.ts');
    expect(corpus).toContain('surahOfflineStore');
    expect(editions).toContain('getStoredTranslation');
    expect(recite).toContain('resolveAyahAudioUri');
  });
});
