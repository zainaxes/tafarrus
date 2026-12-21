/**
 * Taffarus Tadabbur — Classical Category-First Names Index Screen (Phase 5)
 *
 * Enforces the Phase 5 calm Category-First aesthetic:
 *  - ZERO exposed filter rows, gender pills, origin chips, or alphabet grids at rest
 *  - Clean paginated classical index: `All Names` (slot 1) + 5 Historical Tiers +
 *    Roles + Origins + `Quranic Names` + `Naming Rulings & Aqiqah (Ahkam)`
 *  - ALL filters (Gender, Origin, Starting Letter, Category + Reset) stay strictly
 *    hidden inside the `ClassicalIndexSearchBar` floating drawer until the user taps
 *    the search bar or embedded filter icon
 *  - Typing a query or activating filters immediately renders paginated matching names
 *    inside the classical frame (with 1-tap open in Grid Reader or instant detail popover)
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalContextPopover,
  ClassicalIndexTopBar,
  ClassicalPageTransition,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicIndexPagination,
  useReaderTheme,
  type ClassicalIndexEntry,
  type PageNavAction,
  type PopoverAnchorRect,
} from '../classical-engine';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import type { NamesCategorySlug } from '../localized/tadabburLocalizedContent';
import {
  DEFAULT_NAMES_FILTER_STATE,
  buildNamesCategoryCatalog,
  countActiveNamesFilters,
  filterNamesEntries,
  type NamesCategoryDescriptor,
  type NamesHiddenFilterState,
} from '../phase5KnowledgeLogic';
import { AHKAM_AQIQAH_GUIDE_REGISTRY } from './data/ahkamAqiqahRegistry';
import { EN_ALPHABET, UR_ALPHABET } from './constants/alphabets';
import { NAME_ORIGINS, type NameEntry, type NameGender, type NameOrigin } from './types/names.types';
import { useClassicalNamesDataset } from './useClassicalNamesDataset';

export interface ClassicalNamesIndexScreenProps {
  onBackToHub: () => void;
  onOpenCategory: (
    categorySlug: NamesCategorySlug,
    initialFilters?: Partial<NamesHiddenFilterState>
  ) => void;
}

type NamesIndexRow =
  | { kind: 'category'; category: NamesCategoryDescriptor }
  | { kind: 'name_hit'; entry: NameEntry };

const ARABIC_SCRIPT_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export const ClassicalNamesIndexScreen: React.FC<ClassicalNamesIndexScreenProps> = ({
  onBackToHub,
  onOpenCategory,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('names', language);
  const dataset = useClassicalNamesDataset();

  const [filters, setFilters] = useState<NamesHiddenFilterState>(DEFAULT_NAMES_FILTER_STATE);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const [selectedPopover, setSelectedPopover] = useState<{
    entry: NameEntry;
    anchorRect: PopoverAnchorRect;
  } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);

  const activeFilterCount = useMemo(() => countActiveNamesFilters(filters), [filters]);
  const isFilteredOrSearching = filters.query.trim().length > 0 || activeFilterCount > 0;

  const categories = useMemo(
    () =>
      buildNamesCategoryCatalog(
        dataset.entries,
        AHKAM_AQIQAH_GUIDE_REGISTRY.length,
        language,
        localized.pack
      ).filter(category => category.count > 0),
    [dataset.entries, language, localized.pack]
  );

  const filteredNames = useMemo(() => {
    if (!isFilteredOrSearching) return [];
    return filterNamesEntries(dataset.entries, filters, language, localized.pack);
  }, [isFilteredOrSearching, dataset.entries, filters, language, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<NamesIndexRow>[]>(() => {
    if (isFilteredOrSearching) {
      return filteredNames.map((entry, idx) => ({
        id: `name-hit:${entry.id}`,
        anchorId: `name-hit:${entry.id}`,
        number: idx + 1,
        primaryTitle: localized.resolveNameDisplay(entry),
        secondaryTitle: localized.resolveNameMeaningText(entry),
        metaText: entry.gender === 'boy' ? dict.boy : dict.girl,
        data: { kind: 'name_hit', entry },
      }));
    }
    return categories.map((cat, idx) => ({
      id: `names-cat:${cat.slug}`,
      anchorId: `names-cat:${cat.slug}`,
      number: idx + 1,
      primaryTitle: cat.title,
      metaText: formatNumber(cat.count),
      data: { kind: 'category', category: cat },
    }));
  }, [
    isFilteredOrSearching,
    filteredNames,
    categories,
    localized,
    dict.boy,
    dict.girl,
    formatNumber,
  ]);

  const pagination = useDynamicIndexPagination<NamesIndexRow>({
    items: wrappedEntries,
    searchQuery: '',
    filterKey: `names::${language}::${filters.query}::${filters.gender}::${filters.origin}::${filters.startingLetter}::${filters.category}`,
    rowHeightPx: isFilteredOrSearching ? 70 : 62,
    enableTwoColumnsOnDesktop: true,
  });

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_NAMES_FILTER_STATE);
  }, []);

  const handleNextPage = useCallback(() => {
    setSelectedPopover(null);
    setTurnDirection('next');
    pagination.nextPage();
  }, [pagination]);

  const handlePrevPage = useCallback(() => {
    setSelectedPopover(null);
    setTurnDirection('prev');
    pagination.prevPage();
  }, [pagination]);

  const handleJumpPage = useCallback(
    (p: number) => {
      setSelectedPopover(null);
      setTurnDirection(p >= pagination.currentPage ? 'next' : 'prev');
      pagination.goToPage(p);
    },
    [pagination]
  );

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const alphabet = isRtl ? UR_ALPHABET : EN_ALPHABET;

  const filterDrawerContent = (
    <div
      data-testid="names-hidden-filter-panel"
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      {/* Gender */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.gender}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['all', 'boy', 'girl'] as Array<'all' | NameGender>).map((g) => {
            const active = filters.gender === g;
            const label = g === 'all' ? dict.all : g === 'boy' ? dict.boy : dict.girl;
            return (
              <button
                key={g}
                type="button"
                data-testid={`names-filter-gender-${g}`}
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, gender: g }))}
                style={{
                  height: 30,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Origin */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.origin}
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="names-filter-origin-all"
            aria-pressed={filters.origin === 'all'}
            onClick={() => setFilters((prev) => ({ ...prev, origin: 'all' }))}
            style={{
              height: 28,
              paddingInline: 12,
              borderRadius: 6,
              border:
                filters.origin === 'all'
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
              backgroundColor:
                filters.origin === 'all' ? 'var(--paper-highlight)' : 'var(--paper-surface)',
              color: filters.origin === 'all' ? 'var(--paper-accent)' : 'var(--paper-ink)',
              fontSize: 12,
              fontWeight: filters.origin === 'all' ? 600 : 500,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {dict.all}
          </button>
          {NAME_ORIGINS.map((orig: NameOrigin) => {
            const active = filters.origin === orig;
            return (
              <button
                key={orig}
                type="button"
                data-testid={`names-filter-origin-${orig}`}
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, origin: orig }))}
                style={{
                  height: 28,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {localized.resolveNameOrigin(orig)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.allCategories}
        </div>
        <select
          aria-label={dict.allCategories}
          data-testid="names-filter-category-select"
          value={filters.category}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              category: e.target.value as NamesCategorySlug,
            }))
          }
          style={{
            width: '100%',
            height: 32,
            paddingInline: 12,
            borderRadius: 6,
            border: '1px solid var(--paper-border-secondary)',
            backgroundColor: 'var(--paper-surface)',
            color: 'var(--paper-ink)',
            fontSize: 12,
            fontFamily: 'inherit',
          }}
        >
          {categories
            .filter((c) => c.slug !== 'ahkam')
            .map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.title} ({formatNumber(cat.count)})
              </option>
            ))}
        </select>
      </div>

      {/* Starting Letter */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.startingLetter}
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxHeight: 88, overflowY: 'auto' }}>
          <button
            type="button"
            data-testid="names-filter-letter-all"
            aria-pressed={filters.startingLetter === ''}
            onClick={() => setFilters((prev) => ({ ...prev, startingLetter: '' }))}
            style={{
              minWidth: 30,
              height: 26,
              paddingInline: 8,
              borderRadius: 4,
              border:
                filters.startingLetter === ''
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
              backgroundColor:
                filters.startingLetter === '' ? 'var(--paper-highlight)' : 'var(--paper-surface)',
              color: filters.startingLetter === '' ? 'var(--paper-accent)' : 'var(--paper-ink)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {dict.all}
          </button>
          {alphabet.map((letter) => {
            const active = filters.startingLetter === letter;
            return (
              <button
                key={letter}
                type="button"
                data-testid={`names-filter-letter-${letter}`}
                aria-pressed={active}
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    startingLetter: active ? '' : letter,
                  }))
                }
                style={{
                  minWidth: 26,
                  height: 26,
                  borderRadius: 4,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {letter}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const activeItems = pagination.currentPageData?.items ?? [];

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-names-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={filters.query}
          onSearchChange={(q) => setFilters((prev) => ({ ...prev, query: q }))}
          searchPlaceholder={dict.searchNamesPlaceholder}
          filterSlot={filterDrawerContent}
          activeFilterCount={activeFilterCount}
          onResetFilters={handleResetFilters}
          resetLabel={dict.reset}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <span
              data-testid="names-index-title-badge"
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
                whiteSpace: 'nowrap',
              }}
            >
              {dict.names}
            </span>
          }
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="names-index-frame"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 36px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            maxWidth: 1160,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
              }}
            >
              {isFilteredOrSearching
                ? `${dict.names} (${formatNumber(filteredNames.length)})`
                : dict.names}
            </h1>
            {isFilteredOrSearching ? (
              <button
                type="button"
                data-testid="names-index-open-filtered-grid"
                onClick={() => onOpenCategory(filters.category, filters)}
                style={{
                  border: 'none',
                  backgroundColor: 'var(--taffarus-bg-elevated, #1F1F1F)',
                  color: 'var(--taffarus-text-primary, #FFFFFF)',
                  borderRadius: 9999,
                  padding: '6px 14px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {dict.allNames}
              </button>
            ) : (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatNumber(categories.length)} {dict.allCategories}
              </span>
            )}
          </div>

          {/* Prominent Borderless Gender Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(['all', 'boy', 'girl'] as Array<'all' | NameGender>).map((g) => {
              const active = filters.gender === g;
              const label = g === 'all' ? dict.all : g === 'boy' ? dict.boy : dict.girl;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((prev) => ({ ...prev, gender: g }))}
                  style={{
                    height: 34,
                    paddingInline: 16,
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: active
                      ? 'var(--taffarus-accent-primary, #FFFFFF)'
                      : 'var(--taffarus-bg-elevated, #1F1F1F)',
                    color: active
                      ? 'var(--taffarus-accent-on-primary, #000000)'
                      : 'var(--taffarus-text-primary, #FFFFFF)',
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Scrollable Alphabetical Letter Strip */}
          <div
            className="encore-no-scrollbar"
            style={{ display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', paddingBottom: 2 }}
          >
            <button
              type="button"
              aria-pressed={filters.startingLetter === ''}
              onClick={() => setFilters((prev) => ({ ...prev, startingLetter: '' }))}
              style={{
                flexShrink: 0,
                height: 32,
                paddingInline: 12,
                borderRadius: 9999,
                border: 'none',
                backgroundColor:
                  filters.startingLetter === ''
                    ? 'var(--taffarus-accent-primary, #FFFFFF)'
                    : 'var(--taffarus-bg-editorial, #181818)',
                color:
                  filters.startingLetter === ''
                    ? 'var(--taffarus-accent-on-primary, #000000)'
                    : 'var(--taffarus-text-secondary, #B3B3B3)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              {dict.all}
            </button>
            {alphabet.map((letter) => {
              const active = filters.startingLetter === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      startingLetter: prev.startingLetter === letter ? '' : letter,
                    }))
                  }
                  style={{
                    flexShrink: 0,
                    minWidth: 32,
                    height: 32,
                    paddingInline: 8,
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: active
                      ? 'var(--taffarus-accent-primary, #FFFFFF)'
                      : 'var(--taffarus-bg-editorial, #181818)',
                    color: active
                      ? 'var(--taffarus-accent-on-primary, #000000)'
                      : 'var(--taffarus-text-primary, #FFFFFF)',
                    fontSize: isRtl ? 15 : 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {letter}
                </button>
              );
            })}
          </div>

          {wrappedEntries.length === 0 ? (
            <div
              data-testid="names-index-empty"
              style={{
                padding: '64px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              <span>{dict.noResults}</span>
              {isFilteredOrSearching ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  style={{
                    border: 'none',
                    backgroundColor: 'var(--taffarus-bg-elevated, #1F1F1F)',
                    color: 'var(--taffarus-text-primary, #FFFFFF)',
                    borderRadius: 9999,
                    padding: '6px 14px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {dict.reset}
                </button>
              ) : null}
            </div>
          ) : (
            <div
              data-testid="names-index-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 12,
                alignContent: 'start',
              }}
            >
              {wrappedEntries.map((entry) => {
                const row = entry.data;
                if (row.kind === 'category') {
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className="taffarus-surah-card"
                      data-testid={`names-category-row-${row.category.slug}`}
                      onClick={() => onOpenCategory(row.category.slug)}
                      style={{
                        width: '100%',
                        padding: 16,
                        borderRadius: 12,
                        border: 'none',
                        backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                        color: 'var(--taffarus-text-primary, #FFFFFF)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'start',
                        fontFamily: 'inherit',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: 600,
                          color: 'var(--taffarus-text-heading, #FFFFFF)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {entry.primaryTitle}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
                          backgroundColor: 'var(--taffarus-bg-charcoal, #252525)',
                          padding: '3px 10px',
                          borderRadius: 9999,
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                        }}
                      >
                        {entry.metaText}
                      </span>
                    </button>
                  );
                }

                const nameEntry = row.entry;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="taffarus-surah-card"
                    data-testid={`names-search-hit-${nameEntry.id}`}
                    onClick={(ev) => {
                      const rect = ev.currentTarget.getBoundingClientRect();
                      setCopiedFlag(false);
                      setSelectedPopover({
                        entry: nameEntry,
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
                      padding: 16,
                      borderRadius: 12,
                      border: 'none',
                      backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                      color: 'var(--taffarus-text-primary, #FFFFFF)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'start',
                      fontFamily: 'inherit',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--taffarus-text-heading, #FFFFFF)' }}>
                          {localized.resolveNameDisplay(nameEntry)}
                        </span>
                        {language !== 'ar' ? (
                          <span
                            dir="rtl"
                            style={{
                              fontFamily: ARABIC_SCRIPT_FONT,
                              fontSize: 14,
                              color: 'var(--taffarus-text-secondary, #B3B3B3)',
                            }}
                          >
                            {nameEntry.arabic}
                          </span>
                        ) : null}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 2,
                        }}
                      >
                        {localized.resolveNameMeaningText(nameEntry)}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--taffarus-text-secondary, #B3B3B3)',
                        flexShrink: 0,
                      }}
                    >
                      {nameEntry.gender === 'boy' ? dict.boy : dict.girl}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ClassicalContextPopover
        open={Boolean(selectedPopover)}
        anchorRect={selectedPopover?.anchorRect ?? null}
        pageKey={`names-idx-${pagination.currentPage}-${filters.query}-${activeFilterCount}`}
        onClose={() => setSelectedPopover(null)}
        title={selectedPopover ? localized.resolveNameDisplay(selectedPopover.entry) : undefined}
        testId="names-index-detail-popover"
      >
        {selectedPopover ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <div
              dir="rtl"
              style={{
                fontFamily: ARABIC_SCRIPT_FONT,
                fontSize: 20,
                color: 'var(--paper-accent)',
              }}
            >
              {selectedPopover.entry.arabic}
            </div>
            <div>
              <strong>{dict.meaning}:</strong> {localized.resolveNameMeaningText(selectedPopover.entry)}
            </div>
            <div>
              <strong>{dict.pronunciation}:</strong> {selectedPopover.entry.phonetic}
            </div>
            <div>
              <strong>{dict.origin}:</strong> {localized.resolveNameOrigin(selectedPopover.entry.origin)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                aria-label={copiedFlag ? dict.copied : dict.copy}
                onClick={() => {
                  const e = selectedPopover.entry;
                  navigator.clipboard
                    ?.writeText(`${e.english} (${e.arabic}) — ${localized.resolveNameMeaningText(e)}`)
                    .catch(() => {});
                  setCopiedFlag(true);
                }}
                style={{
                  height: 28,
                  paddingInline: 12,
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
                aria-label={
                  dataset.isShortlisted(selectedPopover.entry) ? dict.bookmarked : dict.bookmark
                }
                aria-pressed={dataset.isShortlisted(selectedPopover.entry)}
                onClick={() => {
                  dataset.toggleShortlist(selectedPopover.entry).catch(() => {});
                }}
                style={{
                  height: 28,
                  paddingInline: 12,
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
                {dataset.isShortlisted(selectedPopover.entry) ? '★' : dict.bookmark}
              </button>
            </div>
          </div>
        ) : null}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};
