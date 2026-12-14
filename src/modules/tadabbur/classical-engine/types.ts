/**
 * Taffarus Tadabbur — Phase 3 Universal Classical Index & Reader Engine Types
 *
 * Shared TypeScript contracts used by both every module's Paginated Index
 * and every module's Paginated Reader (Quran, Ahadith, Fiqh, Ibadah, Names, Books).
 */

import type React from 'react';

export type ReaderPaperTheme = 'ivory' | 'dark' | 'sepia';

export type ReadingDirection = 'rtl' | 'ltr';

export type ViewportBreakpoint = 'mobile' | 'tablet' | 'desktop';

export type FontScaleStep = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ReaderThemeTokens {
  readonly id: ReaderPaperTheme;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly borderPrimary: string;
  readonly borderSecondary: string;
  readonly accent: string;
  readonly highlight: string;
  readonly swatchRing: string;
}

export interface ResolvedFontMetrics {
  readonly step: FontScaleStep;
  readonly breakpoint: ViewportBreakpoint;
  readonly arabicPx: number;
  readonly translationPx: number;
  readonly hashiyaPx: number;
  readonly lineHeight: number;
  readonly translationLineHeight: number;
  readonly hashiyaLineHeight: number;
  readonly isMin: boolean;
  readonly isMax: boolean;
}

export interface ClassicalReaderItem<T = unknown> {
  /** Stable identifier preserved across resize, orientation, font-scale, and toggle changes */
  anchorId: string;
  /** Optional plain Arabic/primary text used when an oversized single item must split across pages */
  splittableText?: string;
  /** Optional translated text (split proportionally if an oversized item splits) */
  splittableTranslation?: string;
  /** Optional Hashiya (marginal commentary) linked strictly to this item */
  hashiyaTitle?: string;
  hashiyaText?: string;
  data: T;
}

export interface PaginatedReaderEntry<T = unknown> {
  item: ClassicalReaderItem<T>;
  /** 0-based index when a single oversized item was split across consecutive pages */
  segmentIndex: number;
  /** Total sub-segments (1 for normal unsplit items) */
  segmentCount: number;
  /** Text slice for split primary text (undefined when unsplit) */
  segmentText?: string;
  /** Text slice for split translation text (undefined when unsplit) */
  segmentTranslation?: string;
  /** Stable React key */
  instanceKey: string;
}

export interface PaginatedReaderPage<T = unknown> {
  /** 0-based page index */
  pageIndex: number;
  /** 1-based display page number */
  pageNumber: number;
  entries: PaginatedReaderEntry<T>[];
  firstAnchorId: string;
  lastAnchorId: string;
  anchorIds: string[];
}

export interface ClassicalIndexEntry<T = unknown> {
  id: string;
  anchorId: string;
  number?: number | string;
  primaryTitle: string;
  secondaryTitle?: string;
  metaText?: string;
  /** Pre-computed searchable string (Arabic + localized + number) */
  searchText?: string;
  data: T;
}

export interface PaginatedIndexPage<T = unknown> {
  pageIndex: number;
  pageNumber: number;
  items: ClassicalIndexEntry<T>[];
  firstAnchorId: string;
  lastAnchorId: string;
}

export interface PopoverAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ContainerBoundsRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ClampedPopoverPosition {
  left: number;
  top: number;
  placement: 'above' | 'below';
  arrowLeft: number;
}

export interface ReaderToggleControl {
  id: string;
  label: string;
  active: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  testId?: string;
  icon?: React.ReactNode;
}
