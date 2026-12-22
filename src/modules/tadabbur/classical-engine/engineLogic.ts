/**
 * Taffarus Tadabbur — Pure Classical Index & Reader Engine Logic
 *
 * Zero DOM / React dependencies so all paper theme math, proportional font
 * scaling, greedy page packing, oversized single-item splitting, index search
 * & multi-column pagination, anchor preservation, RTL/LTR directional mapping,
 * and boundary-safe popover clamping can be deterministically unit-tested via
 * `node:test`.
 */

import type {
  ClampedPopoverPosition,
  ClassicalIndexEntry,
  ClassicalReaderItem,
  ContainerBoundsRect,
  FontScaleStep,
  PaginatedIndexPage,
  PaginatedReaderEntry,
  PaginatedReaderPage,
  PopoverAnchorRect,
  ReaderPaperTheme,
  ReaderThemeTokens,
  ReadingDirection,
  ResolvedFontMetrics,
  ViewportBreakpoint,
} from './types';

// ============================================================================
// 1. THREE CLASSICAL PAPER THEMES & CSS CUSTOM PROPERTIES
// ============================================================================

export const READER_THEME_STORAGE_KEY = 'taffarus_classical_paper_theme_v1';
export const READER_FONT_SCALE_STORAGE_KEY = 'taffarus_classical_font_scale_v1';

export const READER_PAPER_THEMES: readonly ReaderPaperTheme[] = Object.freeze([
  'ivory',
  'dark',
  'sepia',
]);

export const READER_THEME_TOKENS: Readonly<Record<ReaderPaperTheme, ReaderThemeTokens>> =
  Object.freeze({
    // 1. Classic Paper (Light): strict monochrome grayscale matching Taffarus light shell
    ivory: Object.freeze({
      id: 'ivory',
      bg: '#F5F5F5',
      surface: '#EBEBEB',
      surfaceElevated: '#FFFFFF',
      ink: '#121212',
      inkMuted: '#525252',
      borderPrimary: '#D4D4D4',
      borderSecondary: 'rgba(0, 0, 0, 0.08)',
      accent: '#121212',
      highlight: 'rgba(0, 0, 0, 0.06)',
      swatchRing: '#121212',
    }),
    // 3. Night Monochrome (Dark): stark #0A0A0A canvas, #F0F0F0 ink, #262626 ruled lines
    dark: Object.freeze({
      id: 'dark',
      bg: '#0A0A0A',
      surface: '#141414',
      surfaceElevated: '#1C1C1C',
      ink: '#F0F0F0',
      inkMuted: '#A8A8A8',
      borderPrimary: '#3A3A3A',
      borderSecondary: '#262626',
      accent: '#E5E5E5',
      highlight: 'rgba(255, 255, 255, 0.11)',
      swatchRing: '#F0F0F0',
    }),
    // 2. Warm Sepia: soft low-glare parchment with warm umber ink
    sepia: Object.freeze({
      id: 'sepia',
      bg: '#F4ECD8',
      surface: '#EAE0C8',
      surfaceElevated: '#FBF6EA',
      ink: '#2C241B',
      inkMuted: '#5C4F3E',
      borderPrimary: '#8C7456',
      borderSecondary: '#B39C7E',
      accent: '#6F5434',
      highlight: 'rgba(111, 84, 52, 0.14)',
      swatchRing: '#6F5434',
    }),
  });

export function isValidReaderPaperTheme(value: unknown): value is ReaderPaperTheme {
  return value === 'ivory' || value === 'dark' || value === 'sepia';
}

export function resolveInitialPaperTheme(
  stored: unknown,
  fallbackTheme: ReaderPaperTheme = 'dark'
): ReaderPaperTheme {
  if (isValidReaderPaperTheme(stored)) return stored;
  return fallbackTheme;
}

export function buildReaderThemeCssVars(
  theme: ReaderPaperTheme
): Record<string, string> {
  const t = READER_THEME_TOKENS[theme];
  const ruleColor =
    theme === 'ivory'
      ? 'rgba(0, 0, 0, 0.12)'
      : theme === 'sepia'
      ? 'rgba(111, 84, 52, 0.22)'
      : '#262626';
  return {
    '--paper-bg': t.bg,
    '--paper-surface': t.surface,
    '--paper-surface-elevated': t.surfaceElevated,
    '--paper-ink': t.ink,
    '--paper-ink-muted': t.inkMuted,
    '--paper-border-primary': t.borderPrimary,
    '--paper-border-secondary': t.borderSecondary,
    '--paper-accent': t.accent,
    '--paper-on-accent': t.bg,
    '--paper-highlight': t.highlight,
    '--paper-rule': ruleColor,
  };
}

// ============================================================================
// 2. PROPORTIONAL FONT SCALING & VIEWPORT-SAFE CLAMPING
// ============================================================================

export const MIN_FONT_SCALE_STEP: FontScaleStep = 0;
export const DEFAULT_FONT_SCALE_STEP: FontScaleStep = 2;
export const MAX_FONT_SCALE_STEP: FontScaleStep = 6;

const ARABIC_SCALE_BY_BREAKPOINT: Readonly<
  Record<ViewportBreakpoint, readonly [number, number, number, number, number, number, number]>
> = Object.freeze({
  // Mobile (< 640px): strictly 16px–26px
  mobile: Object.freeze([16, 17.5, 19, 20.5, 22, 24, 26] as const),
  // Tablet (640px–1023px): strictly 18px–30px
  tablet: Object.freeze([18, 20, 22, 24, 26, 28, 30] as const),
  // Desktop (>= 1024px): strictly 20px–36px
  desktop: Object.freeze([20, 22, 24, 27, 30, 33, 36] as const),
});

export function clampFontScaleStep(raw: unknown): FontScaleStep {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_FONT_SCALE_STEP;
  const rounded = Math.round(n);
  if (rounded <= MIN_FONT_SCALE_STEP) return MIN_FONT_SCALE_STEP;
  if (rounded >= MAX_FONT_SCALE_STEP) return MAX_FONT_SCALE_STEP;
  return rounded as FontScaleStep;
}

export function resolveViewportBreakpoint(viewportWidth: number): ViewportBreakpoint {
  if (viewportWidth < 640) return 'mobile';
  if (viewportWidth < 1024) return 'tablet';
  return 'desktop';
}

export function resolveFontMetrics(
  step: FontScaleStep,
  viewportWidth: number
): ResolvedFontMetrics {
  const safeStep = clampFontScaleStep(step);
  const breakpoint = resolveViewportBreakpoint(viewportWidth);
  const arabicPx = ARABIC_SCALE_BY_BREAKPOINT[breakpoint][safeStep];
  // Strictly proportional ratios: translation ~0.61x (within 0.58x–0.65x), hashiya ~0.58x (within 0.55x–0.62x)
  const translationPx = Math.round(arabicPx * 0.61 * 10) / 10;
  const hashiyaPx = Math.round(arabicPx * 0.58 * 10) / 10;
  const lineHeight = breakpoint === 'mobile' ? 1.92 : 1.98;

  return {
    step: safeStep,
    breakpoint,
    arabicPx,
    translationPx,
    hashiyaPx,
    lineHeight,
    translationLineHeight: 1.56,
    hashiyaLineHeight: 1.54,
    isMin: safeStep === MIN_FONT_SCALE_STEP,
    isMax: safeStep === MAX_FONT_SCALE_STEP,
  };
}

export function buildFontScaleCssVars(
  metrics: ResolvedFontMetrics
): Record<string, string> {
  return {
    '--reader-arabic-size': `${metrics.arabicPx}px`,
    '--reader-translation-size': `${metrics.translationPx}px`,
    '--reader-hashiya-size': `${metrics.hashiyaPx}px`,
    '--reader-line-height': String(metrics.lineHeight),
    '--reader-translation-line-height': String(metrics.translationLineHeight),
    '--reader-hashiya-line-height': String(metrics.hashiyaLineHeight),
  };
}

// ============================================================================
// 3. OVERSIZED SINGLE-ITEM SPLITTER & GREEDY READER PAGINATION
// ============================================================================

const CLAUSE_BREAK_RE = /([.?!؛،,۝ۖۗۘۙۚۛ]\s+|\s+[و]\s+)/;

/**
 * Splits long text (such as Ayah al-Dayn 2:282 at large font sizes on a 360px
 * viewport) cleanly along sentence/clause boundaries, falling back to word
 * boundaries, so no single sub-segment overflows the ornamental page frame.
 */
export function splitOversizedTextSegments(
  rawText: string,
  maxCharsPerSegment: number
): string[] {
  const normalized = (rawText || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return [''];

  const limit = Math.max(28, Math.floor(maxCharsPerSegment));
  if (normalized.length <= limit) return [normalized];

  // First tokenize by natural punctuation / Arabic waqf pause marks
  const rawTokens = normalized.split(CLAUSE_BREAK_RE).filter(Boolean);
  const clauses: string[] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const token = rawTokens[i];
    if (CLAUSE_BREAK_RE.test(token) && clauses.length > 0) {
      clauses[clauses.length - 1] += token;
    } else {
      clauses.push(token);
    }
  }

  const segments: string[] = [];
  let current = '';

  const flushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) segments.push(trimmed);
    current = '';
  };

  const pushWordsWithLimit = (chunk: string) => {
    const words = chunk.trim().split(/\s+/).filter(Boolean);
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= limit) {
        current = `${current} ${word}`;
      } else {
        flushCurrent();
        current = word;
      }
    }
  };

  for (const clause of clauses) {
    const cleanClause = clause.trim();
    if (!cleanClause) continue;

    if (!current) {
      if (cleanClause.length <= limit) {
        current = cleanClause;
      } else {
        pushWordsWithLimit(cleanClause);
      }
      continue;
    }

    if (current.length + 1 + cleanClause.length <= limit) {
      current = `${current} ${cleanClause}`;
    } else {
      flushCurrent();
      if (cleanClause.length <= limit) {
        current = cleanClause;
      } else {
        pushWordsWithLimit(cleanClause);
      }
    }
  }

  flushCurrent();
  return segments.length > 0 ? segments : [normalized];
}

/**
 * Splits an optional translation proportionally across `segmentCount` segments
 * when the primary Arabic verse was split across consecutive pages.
 */
export function splitTranslationToSegmentCount(
  translation: string | undefined,
  segmentCount: number
): Array<string | undefined> {
  if (!translation || segmentCount <= 1) {
    return Array.from({ length: Math.max(1, segmentCount) }, (_, idx) =>
      idx === 0 ? translation : undefined
    );
  }
  const clean = translation.trim().replace(/\s+/g, ' ');
  if (!clean) return Array.from({ length: segmentCount }, () => undefined);

  const words = clean.split(/\s+/);
  if (words.length <= segmentCount) {
    return Array.from({ length: segmentCount }, (_, idx) => words[idx]);
  }

  const result: Array<string | undefined> = [];
  const baseChunk = Math.ceil(words.length / segmentCount);
  for (let i = 0; i < segmentCount; i += 1) {
    const slice = words.slice(i * baseChunk, (i + 1) * baseChunk).join(' ');
    result.push(slice || undefined);
  }
  return result;
}

export interface MeasuredReaderEntry<T = unknown> {
  entry: PaginatedReaderEntry<T>;
  height: number;
}

/**
 * Greedily packs measured reader entries into pages such that
 * `sum(entryHeights + itemGaps) <= availableHeight` on every page.
 */
export function packMeasuredItemsIntoPages<T = unknown>(
  measuredEntries: readonly MeasuredReaderEntry<T>[],
  availableHeight: number,
  itemGapPx = 10
): PaginatedReaderPage<T>[] {
  if (measuredEntries.length === 0) return [];

  const safeBudget = Math.max(40, Math.floor(availableHeight));
  const pages: PaginatedReaderPage<T>[] = [];
  let bucket: PaginatedReaderEntry<T>[] = [];
  let usedHeight = 0;

  const commitBucket = () => {
    if (bucket.length === 0) return;
    const anchorIds = Array.from(new Set(bucket.map((e) => e.item.anchorId)));
    pages.push({
      pageIndex: pages.length,
      pageNumber: pages.length + 1,
      entries: bucket,
      firstAnchorId: bucket[0].item.anchorId,
      lastAnchorId: bucket[bucket.length - 1].item.anchorId,
      anchorIds,
    });
    bucket = [];
    usedHeight = 0;
  };

  for (const measured of measuredEntries) {
    const h = Math.max(1, Math.ceil(measured.height));
    const gap = bucket.length > 0 ? itemGapPx : 0;

    if (bucket.length > 0 && usedHeight + gap + h > safeBudget) {
      commitBucket();
    }

    bucket.push(measured.entry);
    usedHeight += (bucket.length > 1 ? itemGapPx : 0) + h;
  }

  commitBucket();
  return pages;
}

export function createUnsplitReaderEntry<T = unknown>(
  item: ClassicalReaderItem<T>
): PaginatedReaderEntry<T> {
  return {
    item,
    segmentIndex: 0,
    segmentCount: 1,
    instanceKey: item.anchorId,
  };
}

/**
 * Resolves the new 0-based `pageIndex` containing `activeAnchorId` after any
 * viewport, font-scale, translation, or Hashiya layout reflow.
 */
export function resolvePageForAnchor<
  TPage extends { pageIndex: number; anchorIds?: string[]; firstAnchorId?: string; items?: Array<{ anchorId: string }> },
>(
  pages: readonly TPage[],
  activeAnchorId: string | null | undefined,
  fallbackPageIndex = 0
): number {
  if (pages.length === 0) return 0;

  if (activeAnchorId) {
    const matched = pages.find((page) => {
      if (page.anchorIds && page.anchorIds.includes(activeAnchorId)) return true;
      if (page.items && page.items.some((item) => item.anchorId === activeAnchorId)) {
        return true;
      }
      return page.firstAnchorId === activeAnchorId;
    });
    if (matched) return matched.pageIndex;
  }

  return Math.max(0, Math.min(pages.length - 1, fallbackPageIndex));
}

// ============================================================================
// 4. INDEX SEARCH FILTERING & MULTI-COLUMN PAGINATION
// ============================================================================

const ARABIC_DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

export function normalizeClassicalSearchText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterIndexEntries<T = unknown>(
  entries: readonly ClassicalIndexEntry<T>[],
  query: string
): ClassicalIndexEntry<T>[] {
  const normalizedQuery = normalizeClassicalSearchText(query);
  if (!normalizedQuery) return [...entries];

  return entries.filter((entry) => {
    const haystack = normalizeClassicalSearchText(
      [
        entry.searchText || '',
        entry.primaryTitle,
        entry.secondaryTitle || '',
        entry.metaText || '',
        entry.number !== undefined ? String(entry.number) : '',
      ].join(' ')
    );
    return haystack.includes(normalizedQuery);
  });
}

export interface IndexGridLayout {
  columns: 1 | 2;
  rowsPerColumn: number;
  itemsPerPage: number;
}

export function computeIndexGridLayout(
  availableWidth: number,
  availableHeight: number,
  rowHeightPx: number,
  enableTwoColumnsOnDesktop = true,
  twoColumnMinWidthPx = 760
): IndexGridLayout {
  const safeRowHeight = Math.max(36, Math.ceil(rowHeightPx));
  const columns: 1 | 2 =
    enableTwoColumnsOnDesktop && availableWidth >= twoColumnMinWidthPx ? 2 : 1;
  const rowsPerColumn = Math.max(1, Math.floor(Math.max(safeRowHeight, availableHeight) / safeRowHeight));
  return {
    columns,
    rowsPerColumn,
    itemsPerPage: columns * rowsPerColumn,
  };
}

export function paginateIndexEntries<T = unknown>(
  entries: readonly ClassicalIndexEntry<T>[],
  itemsPerPage: number
): PaginatedIndexPage<T>[] {
  if (entries.length === 0) return [];
  const step = Math.max(1, Math.floor(itemsPerPage));
  const pages: PaginatedIndexPage<T>[] = [];
  for (let i = 0; i < entries.length; i += step) {
    const slice = entries.slice(i, i + step);
    pages.push({
      pageIndex: pages.length,
      pageNumber: pages.length + 1,
      items: slice,
      firstAnchorId: slice[0].anchorId,
      lastAnchorId: slice[slice.length - 1].anchorId,
    });
  }
  return pages;
}

// ============================================================================
// 5. RTL / LTR DIRECTIONAL NAVIGATION & GESTURE MAPPING
// ============================================================================

export type PageNavAction = 'next' | 'prev';

export interface DirectionalNavMapping {
  /** Which action sits on the physical LEFT edge of the bottom bar */
  leftButtonAction: PageNavAction;
  /** Which action sits on the physical RIGHT edge of the bottom bar */
  rightButtonAction: PageNavAction;
  /** Desktop ArrowLeft key mapping */
  arrowLeftAction: PageNavAction;
  /** Desktop ArrowRight key mapping */
  arrowRightAction: PageNavAction;
}

/**
 * Mirrors book navigation cleanly for RTL vs LTR reading flows:
 *  - RTL (Quran, Arabic, Urdu, Dhivehi): Next on LEFT, Previous on RIGHT
 *  - LTR (English, Turkish, etc.): Previous on LEFT, Next on RIGHT
 */
export function resolveDirectionalNav(
  readingDirection: ReadingDirection
): DirectionalNavMapping {
  if (readingDirection === 'rtl') {
    return {
      leftButtonAction: 'next',
      rightButtonAction: 'prev',
      arrowLeftAction: 'next',
      arrowRightAction: 'prev',
    };
  }
  return {
    leftButtonAction: 'prev',
    rightButtonAction: 'next',
    arrowLeftAction: 'prev',
    arrowRightAction: 'next',
  };
}

/**
 * Resolves a horizontal touch swipe delta into a page-turn action.
 * Requires >= `threshold` px horizontal movement and rejects mostly-vertical drags.
 *  - LTR: swipe left (`dx <= -threshold`) -> next; swipe right (`dx >= threshold`) -> prev
 *  - RTL: swipe right (`dx >= threshold`) -> next; swipe left (`dx <= -threshold`) -> prev
 */
export function resolveSwipeDeltaToAction(
  dx: number,
  dy: number,
  readingDirection: ReadingDirection,
  threshold = 45
): PageNavAction | null {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < threshold) return null;
  if (absY > absX * 0.75) return null;

  if (readingDirection === 'rtl') {
    return dx > 0 ? 'next' : 'prev';
  }
  return dx < 0 ? 'next' : 'prev';
}

// ============================================================================
// 6. BOUNDARY-SAFE SELECTION POPOVER POSITIONING
// ============================================================================

export interface PopoverPositionInput {
  anchorRect: PopoverAnchorRect;
  popoverWidth: number;
  popoverHeight: number;
  containerRect: ContainerBoundsRect;
  margin?: number;
  gap?: number;
}

export function computeClampedPopoverPosition(
  input: PopoverPositionInput
): ClampedPopoverPosition {
  const {
    anchorRect,
    popoverWidth,
    popoverHeight,
    containerRect,
    margin = 10,
    gap = 8,
  } = input;

  const minLeft = containerRect.left + margin;
  const maxLeft = Math.max(minLeft, containerRect.right - margin - popoverWidth);
  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const rawLeft = anchorCenterX - popoverWidth / 2;
  const left = Math.max(minLeft, Math.min(maxLeft, rawLeft));

  const minTop = containerRect.top + margin;
  const maxTop = Math.max(minTop, containerRect.bottom - margin - popoverHeight);

  const aboveTop = anchorRect.top - gap - popoverHeight;
  const belowTop = anchorRect.bottom + gap;

  const fitsAbove = aboveTop >= minTop;
  const fitsBelow = belowTop + popoverHeight <= containerRect.bottom - margin;

  let placement: 'above' | 'below';
  let rawTop: number;

  if (fitsAbove) {
    placement = 'above';
    rawTop = aboveTop;
  } else if (fitsBelow) {
    placement = 'below';
    rawTop = belowTop;
  } else {
    const spaceAbove = anchorRect.top - containerRect.top;
    const spaceBelow = containerRect.bottom - anchorRect.bottom;
    if (spaceAbove >= spaceBelow) {
      placement = 'above';
      rawTop = aboveTop;
    } else {
      placement = 'below';
      rawTop = belowTop;
    }
  }

  const top = Math.max(minTop, Math.min(maxTop, rawTop));
  const arrowLeft = Math.max(16, Math.min(popoverWidth - 16, anchorCenterX - left));

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
    arrowLeft: Math.round(arrowLeft),
  };
}

// ============================================================================
// 7. HASHIYA RESPONSIVE BREAKPOINT HELPER
// ============================================================================

export const HASHIYA_SIDE_MARGIN_MIN_WIDTH = 900;

export function resolveHashiyaLayoutMode(
  viewportWidth: number
): 'side-margin' | 'bottom-sheet' {
  return viewportWidth >= HASHIYA_SIDE_MARGIN_MIN_WIDTH
    ? 'side-margin'
    : 'bottom-sheet';
}
