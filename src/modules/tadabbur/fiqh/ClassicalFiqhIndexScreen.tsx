/**
 * Taffarus Tadabbur — Classical Fiqh Topic Index Screen (Phase 5)
 *
 * Replaces legacy scrolling Masail Desk with the Universal Classical Index Engine:
 *  - Viewport-fitted paginated topic list (2 cols desktop / 1 col mobile, zero scrollbars)
 *  - Pre-translated 13-language topic & ruling headers via `useLocalizedTadabburData('fiqh')`
 *  - Universal deep search across chapters, ruling titles, and full ruling text
 *  - Strict single-row `ClassicalIndexTopBar` + `OrnamentalBookFrame` + Arabic page medallion
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalIndexTopBar,
  ClassicalPageTransition,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicIndexPagination,
  useReaderTheme,
  type ClassicalIndexEntry,
  type PageNavAction,
} from '../classical-engine';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  buildFiqhCategoryIndexItems,
  deepSearchFiqh,
  type FiqhSearchResult,
} from '../phase5KnowledgeLogic';
import { useMasailSearch } from '../masail/useMasailSearch';
import {
  FALLBACK_MASAIL_ENTRIES,
  buildFallbackMasailCategories,
} from '../masail/masailFallbackCatalog';
import type { MasailCategory, MasailEntry } from '../masail/types';

export interface ClassicalFiqhIndexScreenProps {
  onBackToHub: () => void;
  onOpenTopic: (categorySlug: string, focusMaslaId?: string) => void;
}

type FiqhIndexRowData =
  | { kind: 'category'; category: MasailCategory; indexNumber: number }
  | { kind: 'search_hit'; hit: FiqhSearchResult };

export const ClassicalFiqhIndexScreen: React.FC<ClassicalFiqhIndexScreenProps> = ({
  onBackToHub,
  onOpenTopic,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('fiqh', language);
  const masail = useMasailSearch();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  // Merge live API entries with curated fallback rulings so deep search always has full local reach
  const allEntries = useMemo<MasailEntry[]>(() => {
    const map = new Map<string, MasailEntry>();
    for (const item of masail.results) {
      map.set(item.id, item);
    }
    for (const item of FALLBACK_MASAIL_ENTRIES) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [masail.results]);

  const categories = useMemo(() => {
    const available = new Set(allEntries.map(entry => entry.category_slug));
    const topics = masail.categories.length ? masail.categories : buildFallbackMasailCategories();
    return topics.filter(topic => (topic.published_count ?? 0) > 0 || available.has(topic.slug));
  }, [masail.categories, allEntries]);

  const isSearching = searchQuery.trim().length > 0;

  const searchHits = useMemo(() => {
    if (!isSearching) return [];
    return deepSearchFiqh(searchQuery, categories, allEntries, language, localized.pack);
  }, [isSearching, searchQuery, categories, allEntries, language, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<FiqhIndexRowData>[]>(() => {
    if (isSearching) {
      return searchHits.map((hit, idx) => ({
        id: hit.id,
        anchorId: `fiqh-hit:${hit.id}`,
        number: idx + 1,
        primaryTitle: hit.title,
        secondaryTitle: hit.subtitle,
        metaText: hit.badgeText,
        data: { kind: 'search_hit', hit },
      }));
    }
    const baseItems = buildFiqhCategoryIndexItems(
      categories,
      allEntries,
      language,
      dict.rulings,
      localized.pack
    );
    return baseItems.map((item, idx) => ({
      ...item,
      data: { kind: 'category', category: item.data, indexNumber: idx + 1 },
    }));
  }, [isSearching, searchHits, categories, allEntries, language, dict.rulings, localized.pack]);

  const pagination = useDynamicIndexPagination<FiqhIndexRowData>({
    items: wrappedEntries,
    searchQuery: '',
    filterKey: `fiqh::${language}::${searchQuery.trim()}`,
    rowHeightPx: isSearching ? 78 : 66,
    enableTwoColumnsOnDesktop: !isSearching,
  });

  const handleNextPage = useCallback(() => {
    setTurnDirection('next');
    pagination.nextPage();
  }, [pagination]);

  const handlePrevPage = useCallback(() => {
    setTurnDirection('prev');
    pagination.prevPage();
  }, [pagination]);

  const handleJumpPage = useCallback(
    (page: number) => {
      setTurnDirection(page >= pagination.currentPage ? 'next' : 'prev');
      pagination.goToPage(page);
    },
    [pagination]
  );

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const handleSearchChange = useCallback(
    (val: string) => {
      setSearchQuery(val);
      masail.setQuery(val);
    },
    [masail]
  );

  const activeItems = pagination.currentPageData?.items ?? [];

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-fiqh-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchPlaceholder={dict.searchFiqhPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <span
              data-testid="fiqh-index-title-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 36,
                paddingInline: 12,
                borderRadius: 6,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              <span>{dict.fiqh}</span>
              <span style={{ fontSize: 11, color: 'var(--paper-ink-muted)', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                ({formatNumber(categories.length)})
              </span>
            </span>
          }
        />
      }
      bottomBar={
        <ClassicalBottomPaginationBar
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          readingDirection={dir}
          onPrevPage={handlePrevPage}
          onNextPage={handleNextPage}
          onGoToPage={handleJumpPage}
          testId="fiqh-index-pagination"
        />
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        readingDirection={dir}
        testId="fiqh-index-frame"
        headerStart={dict.fiqh}
        headerEnd={
          isSearching
            ? `${formatNumber(searchHits.length)} ${language === 'en' && searchHits.length === 1 ? 'Ruling' : dict.rulings}`
            : `${formatNumber(categories.length)} ${dict.chapters}`
        }
      >
        {activeItems.length === 0 ? (
          <div
            data-testid="fiqh-index-empty"
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--paper-ink-muted)',
              fontSize: 14,
              textAlign: 'center',
              padding: 24,
            }}
          >
            {dict.noResults}
          </div>
        ) : (
          <ClassicalPageTransition
            pageKey={`fiqh-idx-${pagination.currentPage}-${searchQuery.trim()}`}
            readingDirection={dir}
            turnDirection={turnDirection}
          >
              <div
                data-testid="fiqh-index-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    pagination.columns === 2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
                  columnGap: 16,
                  rowGap: 8,
                  alignContent: 'start',
                }}
              >
                {activeItems.map((entry) => {
                  const row = entry.data;
                  const onClick = () => {
                    if (row.kind === 'category') {
                      onOpenTopic(row.category.slug);
                    } else {
                      onOpenTopic(row.hit.categorySlug, row.hit.ruling?.id);
                    }
                  };
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`fiqh-index-item-${entry.id}`}
                      onClick={onClick}
                      style={{
                        width: '100%',
                        minHeight: isSearching ? 68 : 58,
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: 'none',
                        borderBottom: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'transparent',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        textAlign: 'start',
                        fontFamily: 'inherit',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 6,
                            border: '1px solid var(--paper-border-secondary)',
                            backgroundColor: 'var(--paper-surface)',
                            color: 'var(--paper-accent)',
                            fontSize: 12,
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {formatNumber(entry.number ?? 1)}
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 600,
                              color: 'var(--paper-ink)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {entry.primaryTitle}
                          </div>
                          {entry.secondaryTitle ? (
                            <div
                              style={{
                                fontSize: 12,
                                color: 'var(--paper-ink-muted)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                marginTop: 2,
                              }}
                            >
                              {entry.secondaryTitle}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      {entry.metaText ? (
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--paper-ink-muted)',
                            flexShrink: 0,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.metaText}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
          </ClassicalPageTransition>
        )}
      </OrnamentalBookFrame>
    </ClassicalBookShell>
  );
};
