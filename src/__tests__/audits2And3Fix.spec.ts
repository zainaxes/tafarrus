import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BUKHARI_CHAPTER_TITLES_AR,
  HADITH_ARABIC_FONT,
  HADITH_ENGLISH_FONT,
  HADITH_UI_CHROME_FONT,
  HADITH_URDU_FONT,
  MUSLIM_CHAPTER_TITLES_AR,
  cleanHadithChapterTitle,
  formatCountLabel,
  formatHadithChapterSubtitle,
  normalizeEnglishHadithParts,
  normalizeHadithArabicText,
  normalizeHadithUrduText,
  resolveVerifiedChapterTitleAr,
} from '../modules/tadabbur/hadith/hadithTypography';
import { displayBookTitle } from '../../shared/catalogPresentation.js';

const ROOT = join(import.meta.dir, '../..');
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('Audit #2 — Tadabbur: Ahadith Typography & Data Integrity', () => {
  test('English Hadith font includes Arabic-ligature fallback for ﷺ (U+FDFA)', () => {
    expect(HADITH_ENGLISH_FONT).toContain('Noto Naskh Arabic');
    expect(HADITH_ENGLISH_FONT).toContain('Amiri');
    expect(HADITH_UI_CHROME_FONT).toContain('Noto Nastaliq Urdu');
    expect(HADITH_URDU_FONT).toContain('Noto Nastaliq Urdu');
    expect(HADITH_ARABIC_FONT).toContain('Scheherazade New');
  });

  test('formatCountLabel and formatHadithChapterSubtitle never emit bare orphan digits', () => {
    expect(formatCountLabel(0, 'result', 'results')).toBe('0 results');
    expect(formatCountLabel(1, 'result', 'results')).toBe('1 result');
    expect(formatCountLabel(24, 'book', 'books')).toBe('24 books');
    expect(
      formatHadithChapterSubtitle({ rangeStart: 1, rangeEnd: 7, hadithCount: 7 })
    ).toBe('Hadith 1 – 7 · 7 narrations');
    expect(
      formatHadithChapterSubtitle({ rangeStart: null, rangeEnd: null, hadithCount: 584 })
    ).toBe('584 narrations');
  });

  test('cleanHadithChapterTitle replaces literal backtick artifacts', () => {
    expect(cleanHadithChapterTitle('`Umrah (Minor pilgrimage)')).toBe("'Umrah (Minor pilgrimage)");
    expect(cleanHadithChapterTitle('Slaughtering on `Aqiqa')).toBe("Slaughtering on 'Aqiqa");
  });

  test('normalizeEnglishHadithParts rejoins split narrator lines and fixes colon spacing', () => {
    const b1 = normalizeEnglishHadithParts(
      "Narrated 'Umar bin Al",
      "Khattab: I heard Allah's Messenger (ﷺ) saying,\"The reward of deeds depends upon the intentions."
    );
    expect(b1.narrator).toBe("Narrated 'Umar bin Al-Khattab:");
    expect(b1.body.startsWith("I heard Allah's Messenger")).toBe(true);

    const aisha = normalizeEnglishHadithParts(
      "Narrated 'Aisha",
      '(the mother of the faithful believers): The commencement of Divine Inspiration...'
    );
    expect(aisha.narrator).toBe("Narrated 'Aisha (the mother of the faithful believers):");
    expect(aisha.body.startsWith('The commencement')).toBe(true);

    const spaced = normalizeEnglishHadithParts(null, "he said:'Indeed what prevents me'");
    expect(spaced.body).toBe("he said: 'Indeed what prevents me'");
  });

  test('normalizeHadithUrduText restores Bukhari #1 opening word and cleans punctuation/quotes', () => {
    const raw = 'کو حمیدی نے یہ حدیث بیان کی ، کہا : ”جس نے عمداً جھوٹ بولا‘‘';
    const fixed = normalizeHadithUrduText(raw, 'sahih-bukhari', '1');
    expect(fixed.startsWith('ہم کو حمیدی نے')).toBe(true);
    expect(fixed).not.toContain(' ،');
    expect(fixed).not.toContain(' :');
    expect(fixed).toContain('«جس نے');
    expect(fixed).toContain('»');
  });

  test('normalizeHadithArabicText cleans ASCII quote artifacts and stray punctuation spaces', () => {
    const raw = 'قَالَ : \u200f"\u200f إِنَّمَا الأَعْمَالُ \u200f"\u200f \u200f.\u200f';
    const fixed = normalizeHadithArabicText(raw);
    expect(fixed).not.toContain(' :');
    expect(fixed).not.toContain('\u200f');
    expect(fixed).toContain('«');
    expect(fixed).toContain('»');
  });

  test('All 97 Sahih al-Bukhari and 56 Sahih Muslim Arabic chapter titles are populated', () => {
    expect(Object.keys(BUKHARI_CHAPTER_TITLES_AR).length).toBe(97);
    expect(Object.keys(MUSLIM_CHAPTER_TITLES_AR).length).toBe(56);
    expect(resolveVerifiedChapterTitleAr('sahih-muslim', 1, 'The Book of Faith')).toBe('كتاب الإيمان');
    expect(resolveVerifiedChapterTitleAr('sahih-bukhari', 1, 'Revelation')).toBe('كتاب بدء الوحي');
  });

  test('Hadith source invariants: POST search, no native <select>, no Unconfirmed Passport rows, Full-Screen & Vault controls', () => {
    const bridge = readRepo('src/modules/tadabbur/hadith/hadithDataBridge.ts');
    expect(bridge).toContain("method: 'POST'");
    expect(bridge).not.toContain("fetch(`/api/tadabbur/hadith/search?");

    const ctx = readRepo('src/modules/tadabbur/hadith/HadithContext.tsx');
    expect(ctx).toContain('No Sharh available');
    expect(ctx).not.toContain('Unconfirmed');
    expect(ctx).not.toContain('Content Passport');

    const reader = readRepo('src/modules/tadabbur/hadith/ClassicalHadithReaderScreen.tsx');
    expect(reader).not.toContain('<select');
    expect(reader).toContain('MonochromeDropdown');
    expect(reader).toContain('hadith-topbar-bookmark');
    expect(reader).toContain('hadith-topbar-copy');
    expect(reader).toContain('hadith-topbar-share');
    expect(reader).toContain('hadith-fullscreen-toggle');
    expect(reader).toContain('FullScreenReaderShell');
    expect(reader).toContain("fontStyle: 'normal'");

    const index = readRepo('src/modules/tadabbur/hadith/ClassicalHadithIndexScreen.tsx');
    expect(index).toContain('hadith-index-language-dropdown');
    expect(index).toContain('hadith-index-count-skeleton');
    expect(index).toContain('hadith-search-result-count');
    expect(index).toContain("formatCountLabel(listItems.length, 'result', 'results')");
  });
});

describe('Audit #3 — Tadabbur: Books Hygiene, Streaming, Theme & PDF UX', () => {
  test('displayBookTitle strips raw Archive.org SEO parenthetical clutter', () => {
    expect(
      displayBookTitle(
        'Fatmi O Ghair Fatmi Sayyed Ki Tehqiq ( Aala Hazrat Islamic Books Khadim Ehle Sunnah Sunni Suni Ba'
      )
    ).toBe('Fatmi O Ghair Fatmi Sayyed Ki Tehqiq');
    expect(
      displayBookTitle(
        'Sagheera wa Kabeera Gunah ( Aala Hazrat Islamic Books Khadim Ehle Sunnah Sunni Suni Barelvi)'
      )
    ).toBe('Sagheera wa Kabeera Gunah');
  });

  test('ClassicalBookShell mirrors paper theme tokens into --taffarus-* variables for zero black-on-black contrast bugs', () => {
    const shell = readRepo('src/modules/tadabbur/classical-engine/ClassicalBookShell.tsx');
    expect(shell).toContain("'--taffarus-text-heading': 'var(--paper-ink)'");
    expect(shell).toContain("'--taffarus-bg-editorial': 'var(--paper-surface)'");
    expect(shell).toContain("'--taffarus-accent-primary': 'var(--paper-accent)'");
  });

  test('Books Index includes language filter, strict token predicate, labeled count, and theme vars', () => {
    const idx = readRepo('src/modules/tadabbur/books/ClassicalBooksIndexScreen.tsx');
    expect(idx).toContain('books-lang-pill-');
    expect(idx).toContain('books-index-count');
    expect(idx).toContain("formatCountLabel(displayedBooks.length, 'book', 'books')");
    expect(idx).toContain('tokens.every');
    expect(idx).not.toContain('var(--taffarus-accent-primary, #FFFFFF)');
    expect(idx).not.toContain('var(--taffarus-text-heading, var(--paper-ink))');
  });

  test('Books Reader renders ONE mounted NativePdfView in Full-Screen with Escape, Zoom %, Share, and URL ?page sync', () => {
    const reader = readRepo('src/modules/tadabbur/books/ClassicalBookReaderScreen.tsx');
    expect(reader.match(/<NativePdfView/g)?.length).toBe(1);
    expect(reader).toContain('books-fullscreen-floating-exit');
    expect(reader).toContain("e.key === 'Escape'");
    expect(reader).toContain('books-zoom-readout');
    expect(reader).toContain('books-reader-share-btn');
    expect(reader).toContain('<ClassicalBottomPaginationBar');
    expect(reader).toContain("params.set('page', String(currentPage))");
  });

  test('NativePdfView uses Fast page mode default, ResizeObserver, concise labels, and cover-safe dark mode', () => {
    const pdf = readRepo('src/components/NativePdfView.tsx');
    expect(pdf).toContain('new ResizeObserver');
    expect(pdf).toContain('No outline');
    expect(pdf).toContain('Scanned pages');
    expect(pdf).toContain("brightness(0.86) contrast(1.06)");
    expect(pdf).toContain('data-cover-safe');
    expect(pdf).toContain('activateArchivePageMode(fastMeta)');
  });

  test('SearchScreen consolidates legacy secondary filter pills into GlobalSearchInstantPanel', () => {
    const search = readRepo('src/screens/SearchScreen.tsx');
    expect(search).toContain('GlobalSearchInstantPanel');
    expect(search).not.toContain('Searching remaining sources…');
    expect(search).not.toContain("label: `Tracks (${tracks.length})`");
  });
});
