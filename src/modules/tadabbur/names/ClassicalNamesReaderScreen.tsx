import { LAWAIH_TOKENS } from '../../../theme/tokens';
/**
 * Taffarus Tadabbur — Classical Names 5×10 Grid Reader & Ahkam Screen (Phase 5)
 *
 * Authentic classical lexicon grid inside `ClassicalBookShell` + `OrnamentalBookFrame`:
 *  - Strict single-row `ClassicalReaderTopBar`:
 *      1. Back (to Names Category Index)
 *      2. Category Dropdown (All Names, 5 Historical Tiers, Roles, Origins, Quranic, Ahkam & Aqiqah)
 *      3. Localized Toggles (persisted `localStorage` + silent Supabase sync):
 *         - `Meaning` (`names_show_meaning`, default ON)
 *         - `Pronunciation` (`names_show_pronunciation`, default OFF)
 *         - `Spelling` (`names_show_regional_spelling`, default OFF)
 *      4. `endExtraSlot`: Compact `Density` selector (`20 / 30 / 50`, default `50`)
 *      5. `- A +` Font Size Pill + 3-dot Paper Theme Switcher
 *  - Responsive Classical Ledger Grid:
 *      - Desktop (>=1024px): 5 columns (default 50/page = 5 × 10)
 *      - Tablet (640–1023px): 3 columns
 *      - Mobile (<640px): 2 columns
 *      - Automatically subdivides pages when toggles or font size expand cell height
 *        so ZERO cell ever crosses or clips the ornamental border
 *  - Tapping ANY name cell opens `ClassicalContextPopover` with unabridged Meaning,
 *    Pronunciation, all Regional Script Spellings, Origin, Gender, Quranic reference,
 *    Historical Note, Copy & Shortlist actions — even when all 3 toggles are OFF
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalContextPopover,
  ClassicalPageTransition,
  ClassicalReaderTopBar,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicReaderPagination,
  useReaderFontScale,
  useReaderTheme,
  type ClassicalReaderItem,
  type PageNavAction,
  type PaginatedReaderEntry,
  type PopoverAnchorRect,
  type ReaderToggleControl,
} from '../classical-engine';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import type { NamesCategorySlug } from '../localized/tadabburLocalizedContent';
import {
  isBooleanPref,
  isNamesPerPageDensity,
  useTadabburModulePreference,
  type NamesPerPageDensity,
} from '../localized/useTadabburModulePreference';
import {
  DEFAULT_NAMES_FILTER_STATE,
  NAMES_ORDERED_CATEGORIES,
  buildNamesCategoryCatalog,
  computeNamesGridLayout,
  filterNamesEntries,
  paginateNamesGrid,
  type NamesHiddenFilterState,
} from '../phase5KnowledgeLogic';
import { AHKAM_AQIQAH_GUIDE_REGISTRY } from './data/ahkamAqiqahRegistry';
import type { AhkamAqiqahGuideCard, NameEntry, NameGender } from './types/names.types';
import { resolveNamePhonetic } from './namesPolish';
import { MASAIL_URDU_FONT } from '../masail/masailScriptUtils';
import { useClassicalNamesDataset } from './useClassicalNamesDataset';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';

export const NAMES_SHOW_MEANING_KEY = 'names_show_meaning';
export const NAMES_SHOW_PRONUNCIATION_KEY = 'names_show_pronunciation';
export const NAMES_SHOW_REGIONAL_SPELLING_KEY = 'names_show_regional_spelling';
export const NAMES_PER_PAGE_DENSITY_KEY = 'names_per_page_density';

const DENSITY_OPTIONS: readonly NamesPerPageDensity[] = [20, 30, 50];
const ARABIC_SCRIPT_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export interface ClassicalNamesReaderScreenProps {
  categorySlug: NamesCategorySlug;
  initialFilters?: Partial<NamesHiddenFilterState>;
  onBackToIndex: () => void;
  onSelectCategory: (slug: NamesCategorySlug) => void;
}

const VALID_NAMES_SLUGS = new Set<string>(NAMES_ORDERED_CATEGORIES.map((c) => c.slug));

const NAMES_SLUG_ALIASES: Record<string, { category: NamesCategorySlug; gender?: NameGender }> = {
  boy: { category: 'all', gender: 'boy' },
  boys: { category: 'all', gender: 'boy' },
  'boy-names': { category: 'all', gender: 'boy' },
  male: { category: 'all', gender: 'boy' },
  girl: { category: 'all', gender: 'girl' },
  girls: { category: 'all', gender: 'girl' },
  'girl-names': { category: 'all', gender: 'girl' },
  female: { category: 'all', gender: 'girl' },
  prophets: { category: 'anbiya' },
  sahaba: { category: 'ashab' },
  sahabiyat: { category: 'ashab', gender: 'girl' },
  'ahl-al-bayt': { category: 'ashab' },
  unisex: { category: 'all' },
};

function resolveNamesRouteTarget(raw: string): {
  category: NamesCategorySlug;
  gender?: NameGender;
} {
  const s = String(raw || '').trim().toLowerCase();
  if (NAMES_SLUG_ALIASES[s]) {
    return NAMES_SLUG_ALIASES[s];
  }
  if (VALID_NAMES_SLUGS.has(s)) {
    return { category: s as NamesCategorySlug };
  }
  return { category: 'all' };
}

export const ClassicalNamesReaderScreen: React.FC<ClassicalNamesReaderScreenProps> = ({
  categorySlug: initialCategorySlug,
  initialFilters,
  onBackToIndex,
  onSelectCategory,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const localized = useLocalizedTadabburData('names', language);
  const dataset = useClassicalNamesDataset();

  const initialRouteTarget = useMemo(
    () => resolveNamesRouteTarget(initialCategorySlug),
    [initialCategorySlug]
  );
  const [categorySlug, setCategorySlug] = useState<NamesCategorySlug>(initialRouteTarget.category);
  const [routeGenderOverride, setRouteGenderOverride] = useState<NameGender | undefined>(
    initialRouteTarget.gender
  );
  const [showMeaning, setShowMeaning] = useTadabburModulePreference<boolean>(
    NAMES_SHOW_MEANING_KEY,
    true,
    isBooleanPref
  );
  const [showPronunciation, setShowPronunciation] = useTadabburModulePreference<boolean>(
    NAMES_SHOW_PRONUNCIATION_KEY,
    false,
    isBooleanPref
  );
  const [showRegionalSpelling, setShowRegionalSpelling] = useTadabburModulePreference<boolean>(
    NAMES_SHOW_REGIONAL_SPELLING_KEY,
    false,
    isBooleanPref
  );
  const [density, setDensity] = useTadabburModulePreference<NamesPerPageDensity>(
    NAMES_PER_PAGE_DENSITY_KEY,
    50,
    isNamesPerPageDensity
  );

  const [catMenuOpen, setCatMenuOpen] = useState<boolean>(false);
  const [densityMenuOpen, setDensityMenuOpen] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    try {
      const p = Number.parseInt(new URLSearchParams(window.location.search).get('page') || '', 10);
      return Number.isFinite(p) && p >= 1 ? p : 1;
    } catch {
      return 1;
    }
  });
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const [popover, setPopover] = useState<{
    entry: NameEntry;
    anchorRect: PopoverAnchorRect;
  } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);

  const catMenuRef = useRef<HTMLDivElement | null>(null);
  const densityMenuRef = useRef<HTMLDivElement | null>(null);
  const gridCanvasRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1120,
    height: 620,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      if (currentPage > 1) url.searchParams.set('page', String(currentPage));
      else url.searchParams.delete('page');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, [currentPage]);

  const prevCategorySlugRef = useRef<NamesCategorySlug>(initialCategorySlug);
  useEffect(() => {
    if (prevCategorySlugRef.current === initialCategorySlug) return;
    prevCategorySlugRef.current = initialCategorySlug;
    const resolved = resolveNamesRouteTarget(initialCategorySlug);
    setCategorySlug(resolved.category);
    setRouteGenderOverride(resolved.gender);
    setCurrentPage(1);
    setPopover(null);
  }, [initialCategorySlug]);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (catMenuRef.current && !catMenuRef.current.contains(ev.target as Node)) {
        setCatMenuOpen(false);
      }
      if (densityMenuRef.current && !densityMenuRef.current.contains(ev.target as Node)) {
        setDensityMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setCatMenuOpen(false);
        setDensityMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Measure the OrnamentalBookFrame safe inner canvas synchronously & on resize (RAF-guarded)
  useLayoutEffect(() => {
    const el = gridCanvasRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setCanvasSize((prev) =>
          Math.abs(prev.width - rect.width) > 2 || Math.abs(prev.height - rect.height) > 2
            ? { width: Math.floor(rect.width), height: Math.floor(rect.height) }
            : prev
        );
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const ro = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    });
    ro.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [categorySlug]);

  const categories = useMemo(
    () =>
      buildNamesCategoryCatalog(
        dataset.entries,
        AHKAM_AQIQAH_GUIDE_REGISTRY.length,
        language,
        localized.pack
      ),
    [dataset.entries, language, localized.pack]
  );

  const activeCategoryTitle = localized.resolveNamesCategory(categorySlug);
  const isAhkamMode = categorySlug === 'ahkam';

  const activeFilters = useMemo<NamesHiddenFilterState>(
    () => ({
      ...DEFAULT_NAMES_FILTER_STATE,
      ...initialFilters,
      gender: initialFilters?.gender ?? routeGenderOverride ?? DEFAULT_NAMES_FILTER_STATE.gender,
      category: categorySlug,
    }),
    [initialFilters, routeGenderOverride, categorySlug]
  );

  const categoryNames = useMemo(() => {
    if (isAhkamMode) return [];
    return filterNamesEntries(dataset.entries, activeFilters, language, localized.pack);
  }, [isAhkamMode, dataset.entries, activeFilters, language, localized.pack]);

  const gridPlan = useMemo(
    () =>
      computeNamesGridLayout({
        availableWidth: canvasSize.width,
        availableHeight: canvasSize.height,
        requestedPerPage: density,
        fontStep: fontScale.step,
        showMeaning,
        showPronunciation,
        showRegionalSpelling,
      }),
    [
      canvasSize.width,
      canvasSize.height,
      density,
      fontScale.step,
      showMeaning,
      showPronunciation,
      showRegionalSpelling,
    ]
  );

  const gridPages = useMemo(
    () => paginateNamesGrid(categoryNames, gridPlan.itemsPerPage),
    [categoryNames, gridPlan.itemsPerPage]
  );

  const totalGridPages = Math.max(1, gridPages.length);
  const clampedGridPage = Math.max(1, Math.min(currentPage, totalGridPages));
  const currentGridSlice = gridPages[clampedGridPage - 1] ?? [];

  useEffect(() => {
    if (currentPage > totalGridPages) {
      setCurrentPage(totalGridPages);
    }
  }, [currentPage, totalGridPages]);

  // Ahkam & Aqiqah paginated reader (when categorySlug === 'ahkam')
  const ahkamReaderItems = useMemo<ClassicalReaderItem<AhkamAqiqahGuideCard>[]>(
    () =>
      AHKAM_AQIQAH_GUIDE_REGISTRY.map((card) => ({
        anchorId: `ahkam:${card.id}`,
        splittableText: language === 'ur' ? card.summary.ur : card.summary.en,
        data: card,
      })),
    [language]
  );

  const renderAhkamCard = useCallback(
    (entry: PaginatedReaderEntry<AhkamAqiqahGuideCard>) => {
      const card = entry.item.data;
      const title = language === 'ur' ? card.title.ur : card.title.en;
      const summary = language === 'ur' ? card.summary.ur : card.summary.en;
      return (
        <article
          data-testid={`ahkam-card-${card.id}`}
          style={{
            paddingBottom: 16,
            marginBottom: 16,
            borderBottom: '1px solid var(--paper-border-secondary)',
          }}
        >
          <h2
            style={{
              margin: '0 0 6px 0',
              fontSize: Math.max(15, Math.round(fontScale.metrics.translationPx * 1.06)),
              fontWeight: 600,
              color: 'var(--paper-ink)',
            }}
          >
            {title}
          </h2>
          <p
            style={{
              margin: '0 0 8px 0',
              fontSize: fontScale.metrics.translationPx,
              lineHeight: fontScale.metrics.translationLineHeight,
              color: 'var(--paper-ink)',
              textAlign: 'justify',
            }}
          >
            {summary}
          </p>
          <ul
            style={{
              margin: '0 0 6px 0',
              paddingInlineStart: 18,
              fontSize: Math.max(12.5, fontScale.metrics.translationPx - 1),
              lineHeight: 1.55,
              color: 'var(--paper-ink-muted)',
            }}
          >
            {card.bullets.map((b, i) => (
              <li key={`${card.id}-b-${i}`} style={{ marginBottom: 4 }}>
                {language === 'ur' ? b.ur : b.en}
              </li>
            ))}
          </ul>
          <div style={{ fontSize: 11, color: 'var(--paper-ink-muted)' }}>
            {dict.reference}: {card.citationLabel}
          </div>
        </article>
      );
    },
    [language, fontScale.metrics, formatNumber, dict.reference]
  );

  const ahkamPagination = useDynamicReaderPagination<AhkamAqiqahGuideCard>({
    items: ahkamReaderItems,
    renderItem: renderAhkamCard,
    layoutKey: `ahkam::${language}::${fontScale.step}`,
  });

  const activePageNumber = isAhkamMode ? ahkamPagination.currentPage : clampedGridPage;
  const activeTotalPages = isAhkamMode ? ahkamPagination.totalPages : totalGridPages;

  // Silent Continue Reading sync
  useEffect(() => {
    saveUnifiedReadingPosition({
      module: 'names',
      title: activeCategoryTitle,
      subtitle: `${dict.page} ${formatNumber(activePageNumber)}`,
      route: `/tadabbur/names/${encodeURIComponent(categorySlug)}`,
      pageNumber: activePageNumber,
      itemId: categorySlug,
    });
  }, [activeCategoryTitle, activePageNumber, categorySlug, dict.page, formatNumber]);

  const handleNextPage = useCallback(() => {
    setPopover(null);
    setTurnDirection('next');
    if (isAhkamMode) {
      ahkamPagination.nextPage();
    } else {
      setCurrentPage((p) => Math.min(totalGridPages, p + 1));
    }
  }, [isAhkamMode, ahkamPagination, totalGridPages]);

  const handlePrevPage = useCallback(() => {
    setPopover(null);
    setTurnDirection('prev');
    if (isAhkamMode) {
      ahkamPagination.prevPage();
    } else {
      setCurrentPage((p) => Math.max(1, p - 1));
    }
  }, [isAhkamMode, ahkamPagination]);

  const handleJumpPage = useCallback(
    (p: number) => {
      setPopover(null);
      setTurnDirection(p >= activePageNumber ? 'next' : 'prev');
      if (isAhkamMode) {
        ahkamPagination.goToPage(p);
      } else {
        setCurrentPage(Math.max(1, Math.min(totalGridPages, p)));
      }
    },
    [activePageNumber, isAhkamMode, ahkamPagination, totalGridPages]
  );

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const toggles = useMemo<ReaderToggleControl[]>(() => {
    if (isAhkamMode) return [];
    return [
      {
        id: 'meaning',
        label: dict.meaning,
        active: showMeaning,
        onToggle: () => setShowMeaning((v) => !v),
        testId: 'names-toggle-meaning',
      },
      {
        id: 'pronunciation',
        label: dict.pronunciation,
        active: showPronunciation,
        onToggle: () => setShowPronunciation((v) => !v),
        testId: 'names-toggle-pronunciation',
      },
      {
        id: 'spelling',
        label: dict.spelling,
        active: showRegionalSpelling,
        onToggle: () => setShowRegionalSpelling((v) => !v),
        testId: 'names-toggle-spelling',
      },
    ];
  }, [
    isAhkamMode,
    dict.meaning,
    dict.pronunciation,
    dict.spelling,
    showMeaning,
    showPronunciation,
    showRegionalSpelling,
    setShowMeaning,
    setShowPronunciation,
    setShowRegionalSpelling,
  ]);

  const categorySelector = (
    <div ref={catMenuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="names-category-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={catMenuOpen}
        onClick={() => setCatMenuOpen((v) => !v)}
        style={{
          height: 34,
          maxWidth: '100%',
          paddingInline: 10,
          borderRadius: 6,
          border: catMenuOpen
            ? '1px solid var(--paper-accent)'
            : '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 600,
          fontFamily: 'inherit',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {activeCategoryTitle}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {catMenuOpen ? (
        <div
          role="listbox"
          data-testid="names-category-dropdown-menu"
          aria-label={dict.names}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 268,
            maxWidth: 'min(268px, 84vw)',
            maxHeight: 360,
            overflowY: 'auto',
            padding: 8,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: LAWAIH_TOKENS.shadowMd,
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {categories.map((cat) => {
            const selected = cat.slug === categorySlug;
            return (
              <button
                key={cat.slug}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`names-cat-option-${cat.slug}`}
                onClick={() => {
                  setCatMenuOpen(false);
                  setCategorySlug(cat.slug);
                  setRouteGenderOverride(undefined);
                  setCurrentPage(1);
                  onSelectCategory(cat.slug);
                }}
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 13,
                  fontWeight: selected ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'start',
                  fontFamily: 'inherit',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {cat.title}
                </span>
                <span style={{ fontSize: 11, opacity: 0.65 }}>{formatNumber(cat.count)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  const densityControl = !isAhkamMode ? (
    <div ref={densityMenuRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        data-testid="names-density-trigger"
        aria-label={dict.density}
        aria-haspopup="listbox"
        aria-expanded={densityMenuOpen}
        onClick={() => setDensityMenuOpen((v) => !v)}
        style={{
          height: 32,
          paddingInline: 8,
          borderRadius: 6,
          border: densityMenuOpen
            ? '1px solid var(--paper-accent)'
            : '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontFamily: 'inherit',
          whiteSpace: 'nowrap',
        }}
      >
        <span>{formatNumber(density)}</span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.7 }}>
          ▾
        </span>
      </button>

      {densityMenuOpen ? (
        <div
          role="listbox"
          data-testid="names-density-menu"
          aria-label={dict.density}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { left: 0 } : { right: 0 }),
            minWidth: 112,
            padding: 4,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: LAWAIH_TOKENS.shadowMd,
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {DENSITY_OPTIONS.map((opt) => {
            const selected = density === opt;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`names-density-option-${opt}`}
                onClick={() => {
                  setDensity(opt);
                  setDensityMenuOpen(false);
                  setCurrentPage(1);
                }}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: selected ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'start',
                  fontFamily: 'inherit',
                  whiteSpace: 'nowrap',
                }}
              >
                {formatNumber(opt)} {dict.perPage}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  ) : null;

  const primaryNameFontPx = Math.max(
    12.5,
    Math.min(18, Math.round(13 + (fontScale.step - 2) * 1.1))
  );
  const metaFontPx = Math.max(
    10,
    Math.min(13.5, Math.round(10.5 + (fontScale.step - 2) * 0.7))
  );

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      fontMetrics={fontScale.metrics}
      testId="classical-names-reader"
      topBar={
        <ClassicalReaderTopBar
          onBack={onBackToIndex}
          backLabel={dict.back}
          sectionSelectorSlot={categorySelector}
          toggles={toggles}
          endExtraSlot={densityControl}
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={
        <ClassicalBottomPaginationBar
          currentPage={activePageNumber}
          totalPages={activeTotalPages}
          readingDirection={dir}
          onPrevPage={handlePrevPage}
          onNextPage={handleNextPage}
          onGoToPage={handleJumpPage}
          testId="names-reader-pagination"
        />
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={isAhkamMode ? ahkamPagination.containerRef : gridCanvasRef}
        canvasTouchHandlers={gestures.touchHandlers}
        readingDirection={dir}
        maxWidth={isAhkamMode ? 920 : 1120}
        testId="names-reader-frame"
        headerStart={activeCategoryTitle}
        headerEnd={
          <span data-testid="names-grid-layout-meta">
            {isAhkamMode
              ? formatNumber(AHKAM_AQIQAH_GUIDE_REGISTRY.length)
              : formatNumber(categoryNames.length)}
          </span>
        }
      >
        {isAhkamMode ? (
          <>
            {ahkamPagination.measureHost}
            <ClassicalPageTransition
              pageKey={`ahkam-pg-${ahkamPagination.currentPage}`}
              readingDirection={dir}
              turnDirection={turnDirection}
            >
              <div data-testid="names-ahkam-content">
                {(ahkamPagination.currentPageData?.entries ?? []).map((entry) => (
                  <React.Fragment key={entry.instanceKey}>
                    {renderAhkamCard(entry)}
                  </React.Fragment>
                ))}
              </div>
            </ClassicalPageTransition>
          </>
        ) : currentGridSlice.length === 0 ? (
          <div
            data-testid="names-reader-empty"
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--paper-ink-muted)',
              fontSize: 14,
            }}
          >
            {dict.noResults}
          </div>
        ) : (
          <ClassicalPageTransition
            pageKey={`names-grid-${categorySlug}-${clampedGridPage}-${gridPlan.columns}x${gridPlan.rows}`}
            readingDirection={dir}
            turnDirection={turnDirection}
          >
              <div
                data-testid="names-classical-grid"
                data-columns={gridPlan.columns}
                data-rows={gridPlan.rows}
                data-per-page={gridPlan.itemsPerPage}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'grid',
                  gridTemplateColumns: `repeat(${gridPlan.columns}, minmax(0, 1fr))`,
                  gridAutoRows: `${gridPlan.cellHeightPx}px`,
                  gap: 8,
                  alignContent: 'start',
                  overflow: 'hidden',
                }}
              >
                {currentGridSlice.map((entry) => {
                  const primaryName = localized.resolveNameDisplay(entry);
                  const meaningText = localized.resolveNameMeaningText(entry);
                  const regionalSpelling = localized.resolveNameRegional(entry);
                  const saved = dataset.isShortlisted(entry);

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`names-grid-cell-${entry.id}`}
                      aria-label={primaryName}
                      onClick={(ev) => {
                        const rect = ev.currentTarget.getBoundingClientRect();
                        setCopiedFlag(false);
                        setPopover({
                          entry,
                          anchorRect: {
                            left: rect.left,
                            top: rect.top,
                            right: rect.right,
                            bottom: rect.bottom,
                            width: rect.width,
                            height: rect.height,
                          },
                        });
                      }}
                      style={{
                        width: '100%',
                        height: '100%',
                        padding: '4px 7px',
                        borderRadius: 6,
                        border: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'var(--paper-surface)',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'flex-start',
                        gap: 2,
                        textAlign: 'start',
                        fontFamily: 'inherit',
                        overflow: 'hidden',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'baseline',
                          justifyContent: 'space-between',
                          gap: 4,
                          minWidth: 0,
                        }}
                      >
                        <span
                          style={{
                            fontSize: primaryNameFontPx,
                            fontWeight: 600,
                            color: 'var(--paper-ink)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            fontFamily:
                              language === 'ur'
                                ? MASAIL_URDU_FONT
                                : language === 'ar'
                                  ? ARABIC_SCRIPT_FONT
                                  : 'inherit',
                            fontStyle: 'normal',
                          }}
                        >
                          {primaryName}
                        </span>
                        {saved ? (
                          <span
                            aria-hidden="true"
                            style={{ fontSize: 11, color: 'var(--paper-accent)', flexShrink: 0 }}
                          >
                            ★
                          </span>
                        ) : null}
                      </div>

                      {showMeaning ? (
                        <div
                          data-testid={`names-cell-meaning-${entry.id}`}
                          style={{
                            width: '100%',
                            fontSize: metaFontPx,
                            color: 'var(--paper-ink-muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            lineHeight: 1.25,
                          }}
                        >
                          {meaningText}
                        </div>
                      ) : null}

                      {showPronunciation ? (
                        <div
                          data-testid={`names-cell-pronunciation-${entry.id}`}
                          style={{
                            width: '100%',
                            fontSize: Math.max(9.5, metaFontPx - 0.5),
                            color: 'var(--paper-accent)',
                            fontStyle: 'italic',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            lineHeight: 1.2,
                          }}
                        >
                          {resolveNamePhonetic(entry)}
                        </div>
                      ) : null}

                      {showRegionalSpelling ? (
                        <div
                          data-testid={`names-cell-spelling-${entry.id}`}
                          style={{
                            width: '100%',
                            fontSize: Math.max(9.5, metaFontPx - 0.5),
                            color: 'var(--paper-ink-muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            lineHeight: 1.2,
                          }}
                        >
                          {language === 'ar' ? entry.english : `${regionalSpelling} · ${entry.arabic}`}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
          </ClassicalPageTransition>
        )}
      </OrnamentalBookFrame>

      <ClassicalContextPopover
        open={Boolean(popover)}
        anchorRect={popover?.anchorRect ?? null}
        safeTopOffset={72}
        pageKey={`names-grid-${categorySlug}-${clampedGridPage}`}
        onClose={() => setPopover(null)}
        title={popover ? localized.resolveNameDisplay(popover.entry) : undefined}
        testId="names-cell-popover"
      >
        {popover ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <span
                dir="rtl"
                style={{
                  fontFamily: ARABIC_SCRIPT_FONT,
                  fontSize: 24,
                  color: 'var(--paper-accent)',
                }}
              >
                {popover.entry.arabic}
              </span>
              <span style={{ fontSize: 11, color: 'var(--paper-ink-muted)' }}>
                {popover.entry.gender === 'boy' ? dict.boy : dict.girl} ·{' '}
                {localized.resolveNameOrigin(popover.entry.origin)}
              </span>
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)' }}>
                {dict.meaning}
              </div>
              <div style={{ color: 'var(--paper-ink)', lineHeight: 1.45 }}>
                {localized.resolveNameMeaningText(popover.entry)}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)' }}>
                {dict.pronunciation}
              </div>
              <div style={{ color: 'var(--paper-ink)' }}>
                {resolveNamePhonetic(popover.entry)}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
                {dict.spelling}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 4,
                }}
              >
                {(() => {
                  const grouped = new Map<
                    string,
                    { spelling: string; scriptDir: 'ltr' | 'rtl'; codes: string[] }
                  >();
                  for (const variant of localized.getNameAllSpellings(popover.entry)) {
                    const key = `${variant.scriptDir}:${variant.spelling}`;
                    const existing = grouped.get(key);
                    const codeLabel = variant.language.toUpperCase();
                    if (existing) {
                      if (!existing.codes.includes(codeLabel)) existing.codes.push(codeLabel);
                    } else {
                      grouped.set(key, {
                        spelling: variant.spelling,
                        scriptDir: variant.scriptDir,
                        codes: [codeLabel],
                      });
                    }
                  }
                  return Array.from(grouped.values()).map((item) => (
                    <span
                      key={`${item.scriptDir}:${item.spelling}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'baseline',
                        gap: 4,
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 4,
                        border: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'var(--paper-surface)',
                        color: 'var(--paper-ink)',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--paper-ink-muted)',
                          letterSpacing: '0.02em',
                        }}
                      >
                        {item.codes.slice(0, 3).join('/')}
                      </span>
                      <span dir={item.scriptDir}>{item.spelling}</span>
                    </span>
                  ));
                })()}
              </div>
            </div>

            {popover.entry.quranReference ? (
              <div style={{ fontSize: 11, color: 'var(--paper-accent)', fontWeight: 600 }}>
                {popover.entry.quranReference}
              </div>
            ) : null}

            {localized.resolveNameNoteText(popover.entry) ? (
              <div style={{ fontSize: 12, color: 'var(--paper-ink-muted)', lineHeight: 1.45 }}>
                {localized.resolveNameNoteText(popover.entry)}
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                data-testid="names-popover-copy"
                onClick={() => {
                  const e = popover.entry;
                  const text = `${e.english} (${e.arabic}) — ${localized.resolveNameMeaningText(e)} [${resolveNamePhonetic(e)}]`;
                  navigator.clipboard?.writeText(text).catch(() => {});
                  setCopiedFlag(true);
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {copiedFlag ? '✓' : dict.copy}
              </button>
              <button
                type="button"
                data-testid="names-popover-share"
                onClick={() => {
                  const e = popover.entry;
                  const url =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/tadabbur/names?name=${encodeURIComponent(e.id)}`
                      : `/tadabbur/names?name=${encodeURIComponent(e.id)}`;
                  if (typeof navigator !== 'undefined' && navigator.share) {
                    navigator
                      .share({
                        title: `${e.english} (${e.arabic})`,
                        text: localized.resolveNameMeaningText(e),
                        url,
                      })
                      .catch(() => {});
                  } else {
                    navigator.clipboard?.writeText(url).catch(() => {});
                  }
                  setCopiedFlag(true);
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Share
              </button>
              <button
                type="button"
                data-testid="names-popover-bookmark"
                onClick={() => {
                  dataset.toggleShortlist(popover.entry).catch(() => {});
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-accent)',
                  backgroundColor: 'var(--paper-highlight)',
                  color: 'var(--paper-accent)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {dataset.isShortlisted(popover.entry) ? '★' : dict.bookmark}
              </button>
            </div>
          </div>
        ) : null}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};
