/**
 * Taffarus Tadabbur — Dynamic Fluid Pagination Engine (`useDynamicPagination`)
 *
 * Powers BOTH:
 *  1. `mode: 'reader'` — Off-screen pixel-exact item measurement with automatic
 *     oversized single-item splitting (e.g., Ayah 2:282 on a 360px phone at max
 *     font size), greedy page packing, `ResizeObserver` (120ms debounce),
 *     `document.fonts.ready` gate, and zero-drift `activeAnchorId` preservation.
 *  2. `mode: 'index'`  — Instant search filtering (resetting to Page 1), exact
 *     `rowsPerPage` & 1-col mobile / 2-col balanced desktop calculation, and
 *     anchor preservation across resize.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computeIndexGridLayout,
  createUnsplitReaderEntry,
  filterIndexEntries,
  packMeasuredItemsIntoPages,
  paginateIndexEntries,
  resolvePageForAnchor,
  splitOversizedTextSegments,
  splitTranslationToSegmentCount,
  type MeasuredReaderEntry,
} from './engineLogic';
import type {
  ClassicalIndexEntry,
  ClassicalReaderItem,
  PaginatedIndexPage,
  PaginatedReaderEntry,
  PaginatedReaderPage,
  ReadingDirection,
} from './types';

interface ObservedSize {
  width: number;
  height: number;
}

const SAFETY_BUFFER_PX = 16;
const RESIZE_DEBOUNCE_MS = 120;

function useObservedSafeCanvas(
  remeasureSignal?: string | number | boolean
): {
  containerRef: React.RefCallback<HTMLDivElement>;
  size: ObservedSize;
  fontsReady: boolean;
} {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<ObservedSize>({ width: 0, height: 0 });
  const [fontsReady, setFontsReady] = useState<boolean>(false);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setElement((prev) => (prev === node ? prev : node));
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (active) setFontsReady(true);
        })
        .catch(() => {
          if (active) setFontsReady(true);
        });
    } else {
      setFontsReady(true);
    }
    return () => {
      active = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!element) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const commitMeasurement = () => {
      const w = Math.floor(element.clientWidth);
      const h = Math.floor(element.clientHeight);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };

    // Immediate synchronous measurement on mount/layout change
    commitMeasurement();

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(commitMeasurement, RESIZE_DEBOUNCE_MS);
      };
      window.addEventListener('resize', onResize, { passive: true });
      return () => {
        if (timer) clearTimeout(timer);
        window.removeEventListener('resize', onResize);
      };
    }

    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (timer) clearTimeout(timer);
        timer = setTimeout(commitMeasurement, RESIZE_DEBOUNCE_MS);
      });
    });
    observer.observe(element);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [element, remeasureSignal]);

  return { containerRef, size, fontsReady };
}

// ============================================================================
// READER MODE HOOK (`useDynamicReaderPagination`)
// ============================================================================

export interface UseDynamicReaderPaginationOptions<T = unknown> {
  items: readonly ClassicalReaderItem<T>[];
  renderItem: (entry: PaginatedReaderEntry<T>, isMeasurement: boolean) => React.ReactNode;
  /** Vertical gap in pixels between stacked items on a page */
  itemGapPx?: number;
  /** Reading direction applied to the off-screen measurement container */
  dir?: ReadingDirection;
  /** Any layout-affecting key (e.g. `${fontStep}:${showTranslation}:${showHashiya}:${lang}`) */
  layoutKey: string;
  /** Optional initial anchor ID to focus on mount */
  initialAnchorId?: string;
}

export interface UseDynamicReaderPaginationResult<T = unknown> {
  containerRef: React.RefCallback<HTMLDivElement>;
  /** Must be mounted inside the themed shell so CSS custom properties match identically */
  measureHost: React.ReactNode;
  /** 1-based current page number */
  currentPage: number;
  /** 0-based page index */
  pageIndex: number;
  totalPages: number;
  pageItems: PaginatedReaderEntry<T>[];
  pages: readonly PaginatedReaderPage<T>[];
  currentPageData: PaginatedReaderPage<T> | null;
  isMeasuring: boolean;
  activeAnchorId: string | null;
  goToPage: (pageNumber: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  jumpToAnchor: (anchorId: string) => void;
}

export function useDynamicReaderPagination<T = unknown>(
  options: UseDynamicReaderPaginationOptions<T>
): UseDynamicReaderPaginationResult<T> {
  const {
    items,
    renderItem,
    itemGapPx = 10,
    dir = 'rtl',
    layoutKey,
    initialAnchorId,
  } = options;

  const measureContainerRef = useRef<HTMLDivElement | null>(null);

  const { containerRef, size, fontsReady } = useObservedSafeCanvas(layoutKey);
  const availableWidth = size.width;
  const availableHeight = Math.max(0, size.height - SAFETY_BUFFER_PX);

  // Build candidate entries (starts unsplit; any oversized item is refined dynamically)
  const baseEntries = useMemo<PaginatedReaderEntry<T>[]>(
    () => items.map((item) => createUnsplitReaderEntry(item)),
    [items]
  );

  const [candidateEntries, setCandidateEntries] =
    useState<PaginatedReaderEntry<T>[]>(baseEntries);
  const [splitPass, setSplitPass] = useState<number>(0);
  const [pages, setPages] = useState<PaginatedReaderPage<T>[]>([]);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [isMeasuring, setIsMeasuring] = useState<boolean>(true);

  const activeAnchorIdRef = useRef<string | null>(
    initialAnchorId ?? items[0]?.anchorId ?? null
  );
  const pageIndexRef = useRef<number>(0);
  pageIndexRef.current = pageIndex;

  const lastMeasureSigRef = useRef<string>('');
  const lastBaseEntriesRef = useRef<PaginatedReaderEntry<T>[]>(baseEntries);

  // Single deterministic measurement & oversized-item splitting pass
  useLayoutEffect(() => {
    if (availableWidth <= 0 || availableHeight <= 0) return;

    const measureSig = `${availableWidth}x${availableHeight}:${layoutKey}:${fontsReady ? 1 : 0}`;
    const needsFreshReset =
      lastMeasureSigRef.current !== measureSig ||
      lastBaseEntriesRef.current !== baseEntries;

    if (needsFreshReset) {
      lastMeasureSigRef.current = measureSig;
      lastBaseEntriesRef.current = baseEntries;
      if (candidateEntries !== baseEntries || splitPass !== 0) {
        setCandidateEntries(baseEntries);
        setSplitPass(0);
        setIsMeasuring(true);
        return;
      }
    }

    if (candidateEntries.length === 0) {
      setPages([]);
      setPageIndex(0);
      setIsMeasuring(false);
      return;
    }

    const host = measureContainerRef.current;
    if (!host) return;

    const nodes = host.querySelectorAll<HTMLElement>('[data-measure-idx]');
    if (nodes.length !== candidateEntries.length) return;

    const measured: MeasuredReaderEntry<T>[] = [];
    let needsOversizedSplit = false;

    for (let i = 0; i < candidateEntries.length; i += 1) {
      const node = nodes[i];
      const rect = node.getBoundingClientRect();
      const h = Math.ceil(rect.height || node.offsetHeight || 1);
      measured.push({ entry: candidateEntries[i], height: h });

      const textCandidate =
        candidateEntries[i].segmentText ?? candidateEntries[i].item.splittableText;
      const transCandidate =
        candidateEntries[i].segmentTranslation ?? candidateEntries[i].item.splittableTranslation;
      const canSplitText = Boolean(textCandidate && textCandidate.trim().split(/\s+/).length > 2 && textCandidate.length > 18);
      const canSplitTrans = Boolean(transCandidate && transCandidate.trim().split(/\s+/).length > 4 && transCandidate.length > 36);
      if (
        h > availableHeight &&
        splitPass < 7 &&
        (canSplitText || canSplitTrans)
      ) {
        needsOversizedSplit = true;
      }
    }

    if (needsOversizedSplit) {
      const refined: PaginatedReaderEntry<T>[] = [];
      for (const m of measured) {
        const textSource = m.entry.segmentText ?? m.entry.item.splittableText;
        const transSource =
          m.entry.segmentTranslation ?? m.entry.item.splittableTranslation;

        const canSplitText = Boolean(
          textSource && textSource.trim().split(/\s+/).length > 2 && textSource.length > 18
        );
        const canSplitTrans = Boolean(
          transSource && transSource.trim().split(/\s+/).length > 4 && transSource.length > 36
        );

        if (m.height > availableHeight && (canSplitText || canSplitTrans)) {
          const ratio = Math.max(0.06, Math.min(0.75, (availableHeight / m.height) * 0.72));
          let slices: string[] = [];
          let transSlices: Array<string | undefined> = [];

          if (canSplitText && textSource) {
            const targetChars = Math.max(16, Math.floor(textSource.length * ratio));
            slices = splitOversizedTextSegments(textSource, targetChars);
            transSlices = splitTranslationToSegmentCount(transSource, slices.length);
          } else if (canSplitTrans && transSource) {
            const targetTransChars = Math.max(32, Math.floor(transSource.length * ratio));
            transSlices = splitOversizedTextSegments(transSource, targetTransChars);
            slices = transSlices.map((_, idx) => (idx === 0 ? textSource || '' : ''));
          }

          if (Math.max(slices.length, transSlices.length) > 1) {
            const count = Math.max(slices.length, transSlices.length);
            for (let idx = 0; idx < count; idx += 1) {
              refined.push({
                item: m.entry.item,
                segmentIndex: idx,
                segmentCount: count,
                segmentText: slices[idx] ?? '',
                segmentTranslation: transSlices[idx],
                instanceKey: `${m.entry.item.anchorId}::seg-${splitPass}-${idx}`,
              });
            }
            continue;
          }
        }
        refined.push(m.entry);
      }

      // Normalize segmentIndex / segmentCount across contiguous segments of same anchor
      const byAnchor = new Map<string, PaginatedReaderEntry<T>[]>();
      for (const r of refined) {
        const list = byAnchor.get(r.item.anchorId) || [];
        list.push(r);
        byAnchor.set(r.item.anchorId, list);
      }
      const normalized = refined.map((r) => {
        const group = byAnchor.get(r.item.anchorId) || [r];
        const idx = group.indexOf(r);
        return {
          ...r,
          segmentIndex: idx,
          segmentCount: group.length,
          instanceKey:
            group.length > 1 ? `${r.item.anchorId}::${idx + 1}/${group.length}` : r.item.anchorId,
        };
      });

      setCandidateEntries(normalized);
      setSplitPass((p) => p + 1);
      return;
    }

    const packed = packMeasuredItemsIntoPages(measured, availableHeight, itemGapPx);
    setPages(packed);

    const preservedIdx = resolvePageForAnchor(
      packed,
      activeAnchorIdRef.current,
      pageIndexRef.current
    );
    setPageIndex(preservedIdx);
    if (packed[preservedIdx]) {
      activeAnchorIdRef.current =
        activeAnchorIdRef.current &&
        packed[preservedIdx].anchorIds.includes(activeAnchorIdRef.current)
          ? activeAnchorIdRef.current
          : packed[preservedIdx].firstAnchorId;
    }
    setIsMeasuring(false);
  }, [
    baseEntries,
    candidateEntries,
    layoutKey,
    availableWidth,
    availableHeight,
    itemGapPx,
    splitPass,
    fontsReady,
  ]);

  const totalPages = Math.max(1, pages.length);
  const safePageIndex = Math.max(0, Math.min(pages.length - 1, pageIndex));
  const currentPageData = pages[safePageIndex] ?? null;
  const pageItems = currentPageData?.entries ?? [];

  const goToPage = useCallback(
    (pageNumber: number) => {
      if (pages.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(pages.length - 1, Math.floor(pageNumber) - 1));
      setPageIndex(clampedIdx);
      if (pages[clampedIdx]) {
        activeAnchorIdRef.current = pages[clampedIdx].firstAnchorId;
      }
    },
    [pages]
  );

  const nextPage = useCallback(() => {
    if (pages.length === 0) return;
    setPageIndex((prev) => {
      const next = Math.min(pages.length - 1, prev + 1);
      if (pages[next]) activeAnchorIdRef.current = pages[next].firstAnchorId;
      return next;
    });
  }, [pages]);

  const prevPage = useCallback(() => {
    if (pages.length === 0) return;
    setPageIndex((prev) => {
      const next = Math.max(0, prev - 1);
      if (pages[next]) activeAnchorIdRef.current = pages[next].firstAnchorId;
      return next;
    });
  }, [pages]);

  const jumpToAnchor = useCallback(
    (anchorId: string) => {
      activeAnchorIdRef.current = anchorId;
      if (pages.length === 0) return;
      const resolved = resolvePageForAnchor(pages, anchorId, pageIndexRef.current);
      setPageIndex(resolved);
    },
    [pages]
  );

  const measureHost = useMemo(() => {
    if (availableWidth <= 0) return null;
    return React.createElement(
      'div',
      {
        ref: measureContainerRef,
        'aria-hidden': 'true',
        'data-testid': 'classical-pagination-measure-host',
        dir,
        style: {
          position: 'fixed',
          top: -12000,
          left: 0,
          width: availableWidth,
          visibility: 'hidden',
          pointerEvents: 'none',
          contain: 'layout style',
          boxSizing: 'border-box',
          zIndex: -1,
        } as React.CSSProperties,
      },
      candidateEntries.map((entry, idx) =>
        React.createElement(
          'div',
          {
            key: `${entry.instanceKey}::${idx}`,
            'data-measure-idx': idx,
            style: { width: '100%', display: 'flow-root' },
          },
          renderItem(entry, true)
        )
      )
    );
  }, [availableWidth, candidateEntries, dir, renderItem]);

  return {
    containerRef,
    measureHost,
    currentPage: pages.length > 0 ? safePageIndex + 1 : 1,
    pageIndex: safePageIndex,
    totalPages,
    pageItems,
    pages,
    currentPageData,
    isMeasuring,
    activeAnchorId: currentPageData?.firstAnchorId ?? activeAnchorIdRef.current,
    goToPage,
    nextPage,
    prevPage,
    jumpToAnchor,
  };
}

// ============================================================================
// INDEX MODE HOOK (`useDynamicIndexPagination`)
// ============================================================================

export interface UseDynamicIndexPaginationOptions<T = unknown> {
  items: readonly ClassicalIndexEntry<T>[];
  searchQuery?: string;
  /** Exact rendered height of one classical index row in pixels (including divider/gap) */
  rowHeightPx?: number;
  /** Allow 2 balanced columns on wide desktop viewports (>= 1024px) */
  enableTwoColumnsOnDesktop?: boolean;
  /** Optional external filter key so filter pill changes also reset cleanly to Page 1 */
  filterKey?: string;
}

export interface UseDynamicIndexPaginationResult<T = unknown> {
  containerRef: React.RefCallback<HTMLDivElement>;
  currentPage: number;
  pageIndex: number;
  totalPages: number;
  pageItems: ClassicalIndexEntry<T>[];
  currentPageData: PaginatedIndexPage<T> | null;
  totalFilteredCount: number;
  columns: 1 | 2;
  rowsPerColumn: number;
  isMeasuring: boolean;
  goToPage: (pageNumber: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  jumpToAnchor: (anchorId: string) => void;
}

export function useDynamicIndexPagination<T = unknown>(
  options: UseDynamicIndexPaginationOptions<T>
): UseDynamicIndexPaginationResult<T> {
  const {
    items,
    searchQuery = '',
    rowHeightPx = 54,
    enableTwoColumnsOnDesktop = true,
    filterKey = '',
  } = options;

  const { containerRef, size, fontsReady } = useObservedSafeCanvas(
    `${rowHeightPx}:${enableTwoColumnsOnDesktop}`
  );

  const filteredItems = useMemo(
    () => filterIndexEntries(items, searchQuery),
    [items, searchQuery]
  );

  const safeHeight = Math.max(rowHeightPx, size.height - SAFETY_BUFFER_PX);
  const layout = useMemo(
    () =>
      computeIndexGridLayout(
        size.width,
        safeHeight,
        rowHeightPx,
        enableTwoColumnsOnDesktop,
        740
      ),
    [size.width, safeHeight, rowHeightPx, enableTwoColumnsOnDesktop]
  );

  const pages = useMemo(
    () => paginateIndexEntries(filteredItems, layout.itemsPerPage),
    [filteredItems, layout.itemsPerPage]
  );

  const [pageIndex, setPageIndex] = useState<number>(0);
  const activeAnchorIdRef = useRef<string | null>(filteredItems[0]?.anchorId ?? null);
  const prevQueryRef = useRef<string>(`${searchQuery}::${filterKey}`);

  // Reset to Page 1 whenever searchQuery or filterKey changes; preserve anchor on resize
  useEffect(() => {
    const querySignature = `${searchQuery}::${filterKey}`;
    if (prevQueryRef.current !== querySignature) {
      prevQueryRef.current = querySignature;
      setPageIndex(0);
      activeAnchorIdRef.current = pages[0]?.firstAnchorId ?? null;
      return;
    }

    const preserved = resolvePageForAnchor(pages, activeAnchorIdRef.current, pageIndex);
    setPageIndex(preserved);
  }, [pages, searchQuery, filterKey]);

  const totalPages = Math.max(1, pages.length);
  const safePageIndex = Math.max(0, Math.min(pages.length - 1, pageIndex));
  const currentPageData = pages[safePageIndex] ?? null;
  const pageItems = currentPageData?.items ?? [];

  const goToPage = useCallback(
    (pageNumber: number) => {
      if (pages.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(pages.length - 1, Math.floor(pageNumber) - 1));
      setPageIndex(clampedIdx);
      if (pages[clampedIdx]) activeAnchorIdRef.current = pages[clampedIdx].firstAnchorId;
    },
    [pages]
  );

  const nextPage = useCallback(() => {
    if (pages.length === 0) return;
    setPageIndex((prev) => {
      const next = Math.min(pages.length - 1, prev + 1);
      if (pages[next]) activeAnchorIdRef.current = pages[next].firstAnchorId;
      return next;
    });
  }, [pages]);

  const prevPage = useCallback(() => {
    if (pages.length === 0) return;
    setPageIndex((prev) => {
      const next = Math.max(0, prev - 1);
      if (pages[next]) activeAnchorIdRef.current = pages[next].firstAnchorId;
      return next;
    });
  }, [pages]);

  const jumpToAnchor = useCallback(
    (anchorId: string) => {
      activeAnchorIdRef.current = anchorId;
      if (pages.length === 0) return;
      const resolved = resolvePageForAnchor(pages, anchorId, safePageIndex);
      setPageIndex(resolved);
    },
    [pages, safePageIndex]
  );

  return {
    containerRef,
    currentPage: pages.length > 0 ? safePageIndex + 1 : 1,
    pageIndex: safePageIndex,
    totalPages,
    pageItems,
    currentPageData,
    totalFilteredCount: filteredItems.length,
    columns: layout.columns,
    rowsPerColumn: layout.rowsPerColumn,
    isMeasuring: !fontsReady || size.height <= 0,
    goToPage,
    nextPage,
    prevPage,
    jumpToAnchor,
  };
}

// ============================================================================
// UNIFIED `useDynamicPagination` ENTRYPOINT (Mode Discriminated)
// ============================================================================

export type UseDynamicPaginationOptions<T = unknown> =
  | ({ mode: 'reader' } & UseDynamicReaderPaginationOptions<T>)
  | ({ mode: 'index' } & UseDynamicIndexPaginationOptions<T>);

export function useDynamicPagination<T = unknown>(
  options: { mode: 'reader' } & UseDynamicReaderPaginationOptions<T>
): UseDynamicReaderPaginationResult<T>;
export function useDynamicPagination<T = unknown>(
  options: { mode: 'index' } & UseDynamicIndexPaginationOptions<T>
): UseDynamicIndexPaginationResult<T>;
export function useDynamicPagination<T = unknown>(
  options: UseDynamicPaginationOptions<T>
): UseDynamicReaderPaginationResult<T> | UseDynamicIndexPaginationResult<T> {
  if (options.mode === 'reader') {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useDynamicReaderPagination(options);
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useDynamicIndexPagination(options);
}
