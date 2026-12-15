/**
 * Taffarus Tadabbur — Classical Ibadah Guide & Du'a Index Screen (Phase 5)
 *
 * Unified viewport-fitted paginated index of all 17 canonical Hanafi Worship Guides
 * AND all 9 authentic Du'a & Azkar categories inside `ClassicalBookShell` + `OrnamentalBookFrame`:
 *  - Zero vertical scrollbars; 2 cols desktop / 1 col mobile
 *  - Universal deep search across guide titles, step instructions, Arabic Du'as,
 *    transliterations, and localized translations
 *  - Pre-translated 13-language headings via `useLocalizedTadabburData('ibadah')`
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
  buildIbadahUnifiedSections,
  deepSearchIbadah,
  type IbadahDeepSearchHit,
  type IbadahIndexSection,
} from '../phase5KnowledgeLogic';
import { useIbadahStore } from '../ibadah/state/useIbadahStore';
import { CANONICAL_GUIDE_REGISTRY } from '../ibadah/data/canonicalGuideRegistry';
import type { GuideRecord, GuideVariantKey, GuideVariantPayload } from '../ibadah/types/ibadah.types';

export interface ClassicalIbadahIndexScreenProps {
  onBackToHub: () => void;
  onOpenSection: (sectionType: 'guide' | 'dua_category', sectionId: string, focusItemId?: string) => void;
}

type IbadahIndexRow =
  | { kind: 'section'; section: IbadahIndexSection }
  | { kind: 'search_hit'; hit: IbadahDeepSearchHit };

export function buildCompleteGuideRecords(packGuides: readonly GuideRecord[]): GuideRecord[] {
  const byId = new Map<string, GuideRecord>();
  for (const g of packGuides) {
    byId.set(g.id, g);
  }
  return CANONICAL_GUIDE_REGISTRY.map((entry) => {
    const existing = byId.get(entry.id);
    if (existing) return existing;
    const variants: Partial<Record<GuideVariantKey, GuideVariantPayload>> &
      Record<string, GuideVariantPayload> = {};
    for (const [k, v] of Object.entries(entry.variants)) {
      if (!v) continue;
      variants[k] = {
        summaryCounts: v.summaryCounts,
        video: v.video,
        steps: [
          {
            stepNo: 1,
            rulingType: 'fard',
            heading: entry.title,
            instruction: {
              en: `Canonical Hanafi rulings and practical steps for ${entry.title.en} (${v.summaryCounts.fard ? `${v.summaryCounts.fard} Fard` : ''}${v.summaryCounts.wajib ? `${v.summaryCounts.fard ? ', ' : ''}${v.summaryCounts.wajib} Wajib` : ''}${v.summaryCounts.sunnah ? `, ${v.summaryCounts.sunnah} Sunnah` : ''}).`,
              ur: `${entry.title.ur} کے مستند حنفی احکام اور عملی مسنون طریقہ۔`,
            },
            clip: { startSec: 0, endSec: Math.max(30, v.video.durationSec) },
          },
        ],
      };
    }
    return {
      id: entry.id,
      group: entry.group,
      title: entry.title,
      variantType: entry.variantType,
      variants,
      orderIndex: entry.orderIndex,
    };
  });
}

export const ClassicalIbadahIndexScreen: React.FC<ClassicalIbadahIndexScreenProps> = ({
  onBackToHub,
  onOpenSection,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('ibadah', language);
  const ibadah = useIbadahStore();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  const guides = useMemo(
    () => buildCompleteGuideRecords(ibadah.pack.guides),
    [ibadah.pack.guides]
  );

  const duas = ibadah.pack.duas;
  const isSearching = searchQuery.trim().length > 0;

  const sections = useMemo(
    () =>
      buildIbadahUnifiedSections(
        guides,
        duas,
        language,
        { guidesLabel: dict.guides, duasLabel: dict.duas },
        localized.pack
      ),
    [guides, duas, language, dict.guides, dict.duas, localized.pack]
  );

  const searchHits = useMemo(() => {
    if (!isSearching) return [];
    return deepSearchIbadah(
      searchQuery,
      guides,
      duas,
      language,
      { guidesLabel: dict.guides, duasLabel: dict.duas },
      localized.pack
    );
  }, [isSearching, searchQuery, guides, duas, language, dict.guides, dict.duas, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<IbadahIndexRow>[]>(() => {
    if (isSearching) {
      return searchHits.map((hit, idx) => ({
        id: hit.id,
        anchorId: `ibadah-hit:${hit.id}`,
        number: idx + 1,
        primaryTitle: hit.title,
        secondaryTitle: hit.subtitle,
        metaText: hit.badgeText,
        data: { kind: 'search_hit', hit },
      }));
    }
    return sections.map((sec, idx) => ({
      id: sec.id,
      anchorId: `ibadah-sec:${sec.id}`,
      number: idx + 1,
      primaryTitle: sec.title,
      secondaryTitle: sec.subtitle,
      metaText: sec.badgeText,
      data: { kind: 'section', section: sec },
    }));
  }, [isSearching, searchHits, sections]);

  const pagination = useDynamicIndexPagination<IbadahIndexRow>({
    items: wrappedEntries,
    searchQuery: '',
    filterKey: `ibadah::${language}::${searchQuery.trim()}`,
    rowHeightPx: isSearching ? 76 : 66,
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
    (p: number) => {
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

  const activeItems = pagination.currentPageData?.items ?? [];

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-ibadah-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={dict.searchIbadahPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <span
              data-testid="ibadah-index-title-badge"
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
              <span>{dict.ibadah}</span>
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--paper-ink-muted)',
                  fontWeight: 500,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                ({formatNumber(sections.length)})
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
          testId="ibadah-index-pagination"
        />
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        readingDirection={dir}
        testId="ibadah-index-frame"
        headerStart={dict.ibadah}
        headerEnd={
          isSearching
            ? formatNumber(searchHits.length)
            : `${formatNumber(guides.length)} ${dict.guides} · ${formatNumber(duas.length)} ${dict.duas}`
        }
      >
        {activeItems.length === 0 ? (
          <div
            data-testid="ibadah-index-empty"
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
            pageKey={`ibadah-idx-${pagination.currentPage}-${searchQuery.trim()}`}
            readingDirection={dir}
            turnDirection={turnDirection}
          >
              <div
                data-testid="ibadah-index-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    pagination.columns === 2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
                  columnGap: 20,
                  rowGap: 8,
                  alignContent: 'start',
                }}
              >
                {activeItems.map((entry) => {
                  const row = entry.data;
                  const onClick = () => {
                    if (row.kind === 'section') {
                      onOpenSection(row.section.sectionType, row.section.sectionId);
                    } else {
                      onOpenSection(
                        row.hit.sectionType,
                        row.hit.sectionId,
                        row.hit.focusItemId
                      );
                    }
                  };
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`ibadah-index-item-${entry.id}`}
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
                        gap: 12,
                        textAlign: 'start',
                        fontFamily: 'inherit',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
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
