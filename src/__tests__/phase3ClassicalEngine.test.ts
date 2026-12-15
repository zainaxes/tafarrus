import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_FONT_SCALE_STEP,
  MAX_FONT_SCALE_STEP,
  MIN_FONT_SCALE_STEP,
  READER_PAPER_THEMES,
  READER_THEME_TOKENS,
  buildFontScaleCssVars,
  buildReaderThemeCssVars,
  clampFontScaleStep,
  computeClampedPopoverPosition,
  computeIndexGridLayout,
  createUnsplitReaderEntry,
  filterIndexEntries,
  isValidReaderPaperTheme,
  packMeasuredItemsIntoPages,
  paginateIndexEntries,
  resolveDirectionalNav,
  resolveFontMetrics,
  resolveHashiyaLayoutMode,
  resolvePageForAnchor,
  resolveSwipeDeltaToAction,
  splitOversizedTextSegments,
  splitTranslationToSegmentCount,
} from '../modules/tadabbur/classical-engine/engineLogic';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';
import type { ClassicalIndexEntry, ClassicalReaderItem } from '../modules/tadabbur/classical-engine/types';

describe('Phase 3: Paper Theme Registry & CSS Custom Properties', () => {
  it('exposes exact ivory, dark, and sepia classical paper palettes', () => {
    assert.deepEqual([...READER_PAPER_THEMES], ['ivory', 'dark', 'sepia']);
    assert.equal(READER_THEME_TOKENS.ivory.bg, '#F7F3E9');
    assert.equal(READER_THEME_TOKENS.ivory.ink, '#1B1917');
    assert.equal(READER_THEME_TOKENS.dark.bg, '#0F0F10');
    assert.equal(READER_THEME_TOKENS.dark.borderPrimary, '#85858C');
    assert.equal(READER_THEME_TOKENS.sepia.bg, '#EFE5D2');
    assert.equal(READER_THEME_TOKENS.sepia.borderPrimary, '#7A6343');

    assert.equal(isValidReaderPaperTheme('ivory'), true);
    assert.equal(isValidReaderPaperTheme('dark'), true);
    assert.equal(isValidReaderPaperTheme('sepia'), true);
    assert.equal(isValidReaderPaperTheme('neon'), false);

    for (const mode of READER_PAPER_THEMES) {
      const css = buildReaderThemeCssVars(mode);
      assert.equal(css['--paper-on-accent'], css['--paper-bg']);
      assert.notEqual(css['--paper-accent'], css['--paper-on-accent']);
    }
    const vars = buildReaderThemeCssVars('ivory');
    assert.equal(vars['--paper-bg'], '#F7F3E9');
    assert.equal(vars['--paper-ink'], '#1B1917');
    assert.equal(vars['--paper-border-primary'], '#514F49');
    assert.equal(vars['--paper-highlight'], 'rgba(27, 25, 23, 0.10)');
  });
});

describe('Phase 3: Proportional Font Scaling & Viewport Clamping', () => {
  it('clamps Arabic font sizes strictly per viewport breakpoint and scales translation/Hashiya proportionally', () => {
    assert.equal(clampFontScaleStep(-5), MIN_FONT_SCALE_STEP);
    assert.equal(clampFontScaleStep(99), MAX_FONT_SCALE_STEP);
    assert.equal(clampFontScaleStep(Number.NaN), DEFAULT_FONT_SCALE_STEP);

    // Mobile (< 640px): 16px–26px
    const mobileMin = resolveFontMetrics(0, 360);
    const mobileMax = resolveFontMetrics(6, 360);
    assert.equal(mobileMin.breakpoint, 'mobile');
    assert.equal(mobileMin.arabicPx, 16);
    assert.equal(mobileMin.isMin, true);
    assert.equal(mobileMax.arabicPx, 26);
    assert.equal(mobileMax.isMax, true);

    // Tablet (640–1023px): 18px–30px
    const tabletMin = resolveFontMetrics(0, 768);
    const tabletMax = resolveFontMetrics(6, 768);
    assert.equal(tabletMin.breakpoint, 'tablet');
    assert.equal(tabletMin.arabicPx, 18);
    assert.equal(tabletMax.arabicPx, 30);

    // Desktop (>= 1024px): 20px–36px
    const desktopMin = resolveFontMetrics(0, 1440);
    const desktopMax = resolveFontMetrics(6, 1440);
    assert.equal(desktopMin.breakpoint, 'desktop');
    assert.equal(desktopMin.arabicPx, 20);
    assert.equal(desktopMax.arabicPx, 36);

    // Proportional ratios (translation 0.58x–0.65x, Hashiya 0.55x–0.62x)
    const transRatio = desktopMax.translationPx / desktopMax.arabicPx;
    const hashiyaRatio = desktopMax.hashiyaPx / desktopMax.arabicPx;
    assert.ok(transRatio >= 0.58 && transRatio <= 0.65);
    assert.ok(hashiyaRatio >= 0.55 && hashiyaRatio <= 0.62);

    const cssVars = buildFontScaleCssVars(desktopMax);
    assert.equal(cssVars['--reader-arabic-size'], '36px');
  });
});

describe('Phase 3: Greedy Reader Pagination, Oversized Splitting & Anchor Preservation', () => {
  it('splits oversized single items cleanly along clause/word boundaries without dropping text', () => {
    const longVerse =
      'يَا أَيُّهَا الَّذِينَ آمَنُوا إِذَا تَدَايَنتُم بِدَيْنٍ إِلَىٰ أَجَلٍ مُّسَمًّى فَاكْتُبُوهُ ۚ وَلْيَكْتُب بَّيْنَكُمْ كَاتِبٌ بِالْعَدْلِ ۚ وَلَا يَأْبَ كَاتِبٌ أَن يَكْتُبَ كَمَا عَلَّمَهُ اللَّهُ ۚ فَلْيَكْتُبْ وَلْيُمْلِلِ الَّذِي عَلَيْهِ الْحَقُّ وَلْيَتَّقِ اللَّهَ رَبَّهُ وَلَا يَبْخَسْ مِنْهُ شَيْئًا ۚ';
    const segments = splitOversizedTextSegments(longVerse, 95);
    assert.ok(segments.length >= 3, `Expected >= 3 segments, got ${segments.length}`);
    for (const seg of segments) {
      assert.ok(seg.length <= 105, `Segment unexpectedly long: ${seg.length}`);
    }
    const rejoinedWords = segments.join(' ').split(/\s+/).length;
    const originalWords = longVerse.trim().split(/\s+/).length;
    assert.equal(rejoinedWords, originalWords);

    const transSlices = splitTranslationToSegmentCount(
      'One two three four five six seven eight nine ten eleven twelve',
      3
    );
    assert.equal(transSlices.length, 3);
    assert.equal(transSlices.join(' ').split(/\s+/).length, 12);
  });

  it('packs measured items greedily within availableHeight and preserves activeAnchorId across reflows', () => {
    const items: ClassicalReaderItem<number>[] = Array.from({ length: 6 }, (_, i) => ({
      anchorId: `ayah-2:${i + 1}`,
      data: i + 1,
    }));

    const measuredSmall = items.map((item) => ({
      entry: createUnsplitReaderEntry(item),
      height: 120,
    }));

    // Available height 260 with 10px gap -> 2 items per page (120 + 10 + 120 = 250 <= 260)
    const pagesCompact = packMeasuredItemsIntoPages(measuredSmall, 260, 10);
    assert.equal(pagesCompact.length, 3);
    assert.deepEqual(pagesCompact[0].anchorIds, ['ayah-2:1', 'ayah-2:2']);
    assert.deepEqual(pagesCompact[1].anchorIds, ['ayah-2:3', 'ayah-2:4']);
    assert.deepEqual(pagesCompact[2].anchorIds, ['ayah-2:5', 'ayah-2:6']);

    // Now simulate font size increase -> each item 180px -> 1 item per page (6 pages)
    const measuredLarge = items.map((item) => ({
      entry: createUnsplitReaderEntry(item),
      height: 180,
    }));
    const pagesLarge = packMeasuredItemsIntoPages(measuredLarge, 260, 10);
    assert.equal(pagesLarge.length, 6);

    // User was reading ayah-2:4 on pageIndex 1 -> must land on pageIndex 3 (where ayah-2:4 now lives)
    const preserved = resolvePageForAnchor(pagesLarge, 'ayah-2:4', 1);
    assert.equal(preserved, 3);
    assert.ok(pagesLarge[preserved].anchorIds.includes('ayah-2:4'));
  });
});

describe('Phase 3: Index Search Filtering & Multi-Column Pagination', () => {
  it('filters Arabic & localized index entries accurately and paginates 1-col mobile vs 2-col desktop', () => {
    const entries: ClassicalIndexEntry<number>[] = [
      { id: '1', anchorId: 'surah-1', number: 1, primaryTitle: 'الفاتحة', secondaryTitle: 'Al-Fatihah', data: 1 },
      { id: '2', anchorId: 'surah-2', number: 2, primaryTitle: 'البقرة', secondaryTitle: 'Al-Baqarah', data: 2 },
      { id: '36', anchorId: 'surah-36', number: 36, primaryTitle: 'يس', secondaryTitle: 'Ya-Sin', data: 36 },
      { id: '67', anchorId: 'surah-67', number: 67, primaryTitle: 'الملك', secondaryTitle: 'Al-Mulk', data: 67 },
    ];

    assert.equal(filterIndexEntries(entries, 'baqarah').length, 1);
    assert.equal(filterIndexEntries(entries, 'البقره').length, 1); // ة -> ه normalization
    assert.equal(filterIndexEntries(entries, '36')[0].id, '36');
    assert.equal(filterIndexEntries(entries, 'nonexistent').length, 0);

    const mobileLayout = computeIndexGridLayout(340, 500, 54, true);
    assert.equal(mobileLayout.columns, 1);
    assert.equal(mobileLayout.rowsPerColumn, 9);
    assert.equal(mobileLayout.itemsPerPage, 9);

    const desktopLayout = computeIndexGridLayout(820, 500, 54, true);
    assert.equal(desktopLayout.columns, 2);
    assert.equal(desktopLayout.rowsPerColumn, 9);
    assert.equal(desktopLayout.itemsPerPage, 18);

    const pages = paginateIndexEntries(entries, 2);
    assert.equal(pages.length, 2);
    assert.equal(pages[0].firstAnchorId, 'surah-1');
    assert.equal(pages[1].firstAnchorId, 'surah-36');
  });
});

describe('Phase 3: RTL/LTR Directional Navigation, Swipes, Hashiya & Popover Clamping', () => {
  it('mirrors physical left/right buttons, keyboard arrows, and touch swipes for RTL vs LTR', () => {
    const rtl = resolveDirectionalNav('rtl');
    assert.equal(rtl.leftButtonAction, 'next');
    assert.equal(rtl.rightButtonAction, 'prev');
    assert.equal(rtl.arrowLeftAction, 'next');
    assert.equal(rtl.arrowRightAction, 'prev');

    const ltr = resolveDirectionalNav('ltr');
    assert.equal(ltr.leftButtonAction, 'prev');
    assert.equal(ltr.rightButtonAction, 'next');
    assert.equal(ltr.arrowLeftAction, 'prev');
    assert.equal(ltr.arrowRightAction, 'next');

    // Touch swipe >= 45px horizontal, rejects vertical or tiny swipes
    assert.equal(resolveSwipeDeltaToAction(60, 10, 'rtl'), 'next');
    assert.equal(resolveSwipeDeltaToAction(-60, 10, 'rtl'), 'prev');
    assert.equal(resolveSwipeDeltaToAction(-60, 10, 'ltr'), 'next');
    assert.equal(resolveSwipeDeltaToAction(60, 10, 'ltr'), 'prev');
    assert.equal(resolveSwipeDeltaToAction(30, 0, 'ltr'), null); // below threshold
    assert.equal(resolveSwipeDeltaToAction(60, 90, 'ltr'), null); // vertical drag ignored
  });

  it('switches Hashiya layout at 900px breakpoint and clamps context popover strictly inside bounds', () => {
    assert.equal(resolveHashiyaLayoutMode(1280), 'side-margin');
    assert.equal(resolveHashiyaLayoutMode(900), 'side-margin');
    assert.equal(resolveHashiyaLayoutMode(899), 'bottom-sheet');
    assert.equal(resolveHashiyaLayoutMode(360), 'bottom-sheet');

    const bounds = { left: 12, top: 60, right: 348, bottom: 720, width: 336, height: 660 };

    // Anchor near top-left corner -> flips below & clamps left inside margin
    const topLeft = computeClampedPopoverPosition({
      anchorRect: { left: 16, top: 70, right: 56, bottom: 96, width: 40, height: 26 },
      popoverWidth: 260,
      popoverHeight: 110,
      containerRect: bounds,
    });
    assert.equal(topLeft.placement, 'below');
    assert.ok(topLeft.left >= bounds.left + 10);
    assert.ok(topLeft.left + 260 <= bounds.right - 10);
    assert.ok(topLeft.top >= bounds.top + 10);

    // Anchor near bottom-right corner -> opens above & clamps right inside margin
    const bottomRight = computeClampedPopoverPosition({
      anchorRect: { left: 300, top: 670, right: 340, bottom: 700, width: 40, height: 30 },
      popoverWidth: 260,
      popoverHeight: 110,
      containerRect: bounds,
    });
    assert.equal(bottomRight.placement, 'above');
    assert.ok(bottomRight.left + 260 <= bounds.right - 10);
    assert.ok(bottomRight.top + 110 <= bounds.bottom - 10);
  });

  it('parses internal /_engine-test route without disturbing canonical Tadabbur routes', () => {
    assert.deepEqual(parseTadabburHubRoute('/_engine-test'), {
      kind: 'engine_test',
      mode: undefined,
    });
    assert.deepEqual(parseTadabburHubRoute('/_engine-test?mode=index'), {
      kind: 'engine_test',
      mode: 'index',
    });
    assert.deepEqual(parseTadabburHubRoute('/_engine-test/reader'), {
      kind: 'engine_test',
      mode: 'reader',
    });
  });
});
