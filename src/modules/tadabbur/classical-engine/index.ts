/**
 * Taffarus Tadabbur — Universal Classical Index & Reader Engine (Phase 3)
 *
 * Reusable classical book primitives shared by Phases 4 & 5 (Quran, Ahadith,
 * Fiqh, Ibadah, Names, Books).
 */

export * from './types';
export * from './engineLogic';
export { useReaderTheme, type UseReaderThemeResult } from './useReaderTheme';
export {
  useReaderFontScale,
  type UseReaderFontScaleResult,
} from './useReaderFontScale';
export {
  useDynamicPagination,
  useDynamicReaderPagination,
  useDynamicIndexPagination,
  type UseDynamicPaginationOptions,
  type UseDynamicReaderPaginationOptions,
  type UseDynamicReaderPaginationResult,
  type UseDynamicIndexPaginationOptions,
  type UseDynamicIndexPaginationResult,
} from './useDynamicPagination';
export {
  ClassicalBookShell,
  type ClassicalBookShellProps,
} from './ClassicalBookShell';
export {
  ClassicalIndexTopBar,
  ClassicalIndexSearchBar,
  ClassicalReaderTopBar,
  ReaderFontSizeControl,
  PaperThemeSwitcher,
  type ClassicalIndexTopBarProps,
  type ClassicalIndexSearchBarProps,
  type ClassicalReaderTopBarProps,
  type ReaderFontSizeControlProps,
  type PaperThemeSwitcherProps,
} from './ClassicalTopBars';
export {
  OrnamentalBookFrame,
  type OrnamentalBookFrameProps,
} from './OrnamentalBookFrame';
export {
  ClassicalBottomPaginationBar,
  ClassicalPageTransition,
  useBookPageGestures,
  type ClassicalBottomPaginationBarProps,
  type ClassicalPageTransitionProps,
  type UseBookPageGesturesOptions,
  type BookPageGesturesResult,
} from './ClassicalBottomPaginationBar';
export {
  ClassicalContextPopover,
  type ClassicalContextPopoverProps,
} from './ClassicalContextPopover';
export {
  FullScreenReaderShell,
  FullScreenExpandIcon,
  FullScreenMinimizeIcon,
  type FullScreenReaderShellProps,
} from './FullScreenReaderShell';
