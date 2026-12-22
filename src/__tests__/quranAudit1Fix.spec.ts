import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  QURAN_MUSHAF_FONT,
  TAFSIR_PREF_KEY,
  TRANSLATION_PREF_KEY,
  UI_CHROME_FONT,
  normalizeQuranMarks,
  readPersistedQuranEdition,
  realignTafseerBlocksForDisplay,
  sanitizeTafseerDisplayText,
  savePersistedQuranEdition,
} from '../modules/tadabbur/quran/quranTypography';

const ROOT = join(import.meta.dir, '../..');
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('Tadabbur: Quran Audit #1 — Typography & Tafseer Integrity', () => {
  test('normalizeQuranMarks maps PUA waqf symbols and drops unmapped PUA/replacement chars', () => {
    const raw = 'فَوَسَطْنَ \uE000 بِهِ \uE004 جَمْعًا \uE008 \uE123 \uFFFD \u06D6\u06DA\u06DE\u06E9';
    const clean = normalizeQuranMarks(raw);
    expect(clean).toContain('\u06D6');
    expect(clean).toContain('\u06DA');
    expect(clean).toContain('\u06E9');
    expect(clean).not.toContain('\uE123');
    expect(clean).not.toContain('\uFFFD');
    expect(clean).toContain('\u06D6\u06DA\u06DE\u06E9');
  });

  test('font stacks isolate Mushaf Arabic font from UI Chrome font', () => {
    expect(QURAN_MUSHAF_FONT).toContain('Scheherazade New');
    expect(QURAN_MUSHAF_FONT).toContain('Amiri Quran');
    expect(UI_CHROME_FONT).toContain('Inter');
    expect(UI_CHROME_FONT).toContain('Noto Nastaliq Urdu');
    expect(UI_CHROME_FONT).not.toContain('Amiri Quran');
  });

  test('sanitizeTafseerDisplayText strips HTML and repairs known mojibake/typos', () => {
    const raw =
      '<p>A subtle la?īfa<sup>1</sup> in the Qurīān<br/>with specifities &amp; grace&nbsp;\uFFFD.</p>';
    const clean = sanitizeTafseerDisplayText(raw);
    expect(clean).toBe('A subtle laṭīfa in the Qurʾān\nwith specificities & grace .');
    expect(clean).not.toContain('<sup');
    expect(clean).not.toContain('<br');
    expect(clean).not.toContain('la?īfa');
    expect(clean).not.toContain('Qurīān');
    expect(clean).not.toContain('specifities');
  });

  test('realignTafseerBlocksForDisplay fixes en-al-jalalayn Surah 1 1:1/1:2 shift honestly without fabricating commentary', () => {
    const blocks = [
      {
        editionId: 'en-al-jalalayn',
        surah: 1,
        first: 1,
        last: 1,
        approvedAyah: 1,
        verified: true,
        text: 'In the Name of God the Compassionate the Merciful.',
      },
      {
        editionId: 'en-al-jalalayn',
        surah: 1,
        first: 2,
        last: 2,
        approvedAyah: 2,
        verified: true,
        text: 'In the Name of God: the name of a thing is that by which it can be known.',
      },
      {
        editionId: 'en-al-jalalayn',
        surah: 1,
        first: 3,
        last: 3,
        approvedAyah: 3,
        verified: true,
        text: 'The Compassionate, the Merciful.',
      },
    ];

    const out = realignTafseerBlocksForDisplay('en-al-jalalayn', 1, blocks);
    const b1 = out.find((b) => b.first === 1);
    const b2 = out.find((b) => b.first === 2);
    expect(b1?.verified).toBe(true);
    expect(b1?.text).toContain('the name of a thing is that by which it can be known');
    expect(b2?.verified).toBe(false);
    expect(b2?.text).toContain('Arabic Tafsir al-Jalalayn');
    expect(b2?.text).not.toMatch(/^in the name of god:/i);

    // Arabic Jalalayn stays untouched (except display sanitization)
    const arBlocks = [
      {
        editionId: 'ar-tafsir-al-jalalayn',
        surah: 1,
        first: 2,
        last: 2,
        approvedAyah: 2,
        verified: true,
        text: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ',
      },
    ];
    const arOut = realignTafseerBlocksForDisplay('ar-tafsir-al-jalalayn', 1, arBlocks);
    expect(arOut[0].text).toBe('الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ');
    expect(arOut[0].verified).toBe(true);
  });

  test('persists selected Translation and Tafseer edition IDs across Surahs', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    try {
      savePersistedQuranEdition(TRANSLATION_PREF_KEY, 'ur.kanzuliman');
      savePersistedQuranEdition(TAFSIR_PREF_KEY, 'ar-tafsir-al-jalalayn');
      expect(readPersistedQuranEdition(TRANSLATION_PREF_KEY)).toBe('ur.kanzuliman');
      expect(readPersistedQuranEdition(TAFSIR_PREF_KEY)).toBe('ar-tafsir-al-jalalayn');
      savePersistedQuranEdition(TAFSIR_PREF_KEY, '');
      expect(readPersistedQuranEdition(TAFSIR_PREF_KEY)).toBe('');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});

describe('Tadabbur: Quran Audit #1 — Source Invariants', () => {
  test('ClassicalQuranReaderScreen replaces native selects and floating popovers cleanly', () => {
    const src = readRepo('src/modules/tadabbur/quran/ClassicalQuranReaderScreen.tsx');
    expect(src).not.toContain('<select');
    expect(src).not.toContain('<ClassicalContextPopover');
    expect(src).not.toContain('<AyahStudyDrawer');
    expect(src).toContain('<MinimalAyahTopBar');
    expect(src).toContain('<MonochromeDropdown');
    expect(src).toContain('tquran-tafseer-sidebar');
    expect(src).toContain('tquran-scroll-lane');
    expect(src).toContain('<SaveForOfflineButton');
    expect(src).toContain('programmaticScrollUntilRef');
    expect(src).toContain('TRANSLATION_PREF_KEY');
    expect(src).toContain('TAFSIR_PREF_KEY');
    expect(src).toContain('overlayOpen={false}');
    expect(src).toContain('ARABIC_QURAN_FONT = QURAN_MUSHAF_FONT');
  });

  test('FullScreenReaderShell supports Escape, floating Exit pill, and right-edge RTL scrollbar', () => {
    const src = readRepo('src/modules/tadabbur/classical-engine/FullScreenReaderShell.tsx');
    expect(src).toContain('fullscreen-floating-exit-btn');
    expect(src).toContain("e.key === 'Escape'");
    expect(src).toContain('enteredNativeFs');
    expect(src).toContain('dir="ltr"');
    expect(src).toContain('dir={readingDirection}');
  });

  test('Bookshelf covers use #141416 dark skeleton with fade-in and cached-image check', () => {
    const cover = readRepo('src/modules/tadabbur/hub/TadabburBookCover.tsx');
    expect(cover).toContain("coverImage ? '#141416'");
    expect(cover).toContain('opacity: imageLoaded ? 1 : 0');
    expect(cover).toContain('imgRef.current.complete');
  });

  test('Hub uses thin pipe separator in Urdu RTL Salah Tools and localizes Continue banner', () => {
    const hub = readRepo('src/modules/tadabbur/hub/TadabburHubScreen.tsx');
    expect(hub).toContain('`${localizedPrayer}  |  ${compactCountdown}`');
    expect(hub).toContain("'سورۃ '");
    expect(hub).toContain('صفحہ');
  });

  test('Quran Index includes underline tabs, Resume bar, dynamic count, and Books reader has SaveForOfflineButton', () => {
    const idx = readRepo('src/modules/tadabbur/quran/ClassicalQuranIndexScreen.tsx');
    expect(idx).toContain('quran-index-resume-bar');
    expect(idx).toContain('quran-index-dynamic-count');
    expect(idx).toContain('tqindex-tabs');
    const book = readRepo('src/modules/tadabbur/books/ClassicalBookReaderScreen.tsx');
    expect(book).toContain('<SaveForOfflineButton');
  });

  test('HTML shells load Scheherazade New and Amiri Quran webfonts', () => {
    for (const html of ['public/index.html', 'web/index.html']) {
      const src = readRepo(html);
      expect(src).toContain('Scheherazade+New');
      expect(src).toContain('Amiri+Quran');
    }
  });
});
