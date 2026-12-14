/**
 * Taffarus Tadabbur — Classical Paginated Quran Surah Index & Deep Search (Phase 4)
 *
 * Renders all 114 authentic Surahs inside `ClassicalBookShell` + `OrnamentalBookFrame`
 * with zero vertical scrollbars, adaptive 2-column desktop / 1-column mobile pagination,
 * instant direct verse jump (e.g. `2:255`, `18:10`, `٢:٢٥٥`), Surah filtering, and
 * full-Quran Ayah keyword search across all 6,236 verified Ayahs.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  loadFullQuranBundle,
  loadSurahsMeta,
  type FullQuranBundle,
  type SurahMeta,
} from '../realCorpusService';
import {
  searchQuranIndexAndAyahs,
  type QuranAyahSearchHit,
} from '../phase4FlagshipLogic';

export interface ClassicalQuranIndexScreenProps {
  onBackToHub: () => void;
  onOpenSurah: (surah: number, ayah?: number) => void;
}

type QuranIndexItem =
  | { kind: 'direct_jump'; surah: number; ayah: number; meta: SurahMeta }
  | { kind: 'surah'; meta: SurahMeta }
  | { kind: 'ayah_hit'; hit: QuranAyahSearchHit };

const ARABIC_DISPLAY_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export const ClassicalQuranIndexScreen: React.FC<ClassicalQuranIndexScreenProps> = ({
  onBackToHub,
  onOpenSurah,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme('dark');

  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [bundle, setBundle] = useState<FullQuranBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  // Load all 114 Surahs immediately from local verified metadata
  useEffect(() => {
    let active = true;
    loadSurahsMeta()
      .then((list) => {
        if (!active) return;
        setSurahs(list);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load full 6,236-Ayah Quran bundle lazily when user searches
  useEffect(() => {
    if (!searchQuery.trim() || bundle) return;
    let active = true;
    loadFullQuranBundle()
      .then((loaded) => {
        if (active) setBundle(loaded);
      })
      .catch(() => {
        // Surah filter still works seamlessly offline
      });
    return () => {
      active = false;
    };
  }, [searchQuery, bundle]);

  const searchResult = useMemo(
    () =>
      searchQuranIndexAndAyahs({
        query: searchQuery,
        surahs,
        bundle,
        preferredLang: language,
        maxAyahMatches: 84,
      }),
    [searchQuery, surahs, bundle, language]
  );

  const indexItems = useMemo<QuranIndexItem[]>(() => {
    const list: QuranIndexItem[] = [];
    if (searchResult.directJump) {
      list.push({
        kind: 'direct_jump',
        surah: searchResult.directJump.surah,
        ayah: searchResult.directJump.ayah,
        meta: searchResult.directJump.meta,
      });
    }
    for (const meta of searchResult.surahMatches) {
      list.push({ kind: 'surah', meta });
    }
    for (const hit of searchResult.ayahMatches) {
      list.push({ kind: 'ayah_hit', hit });
    }
    return list;
  }, [searchResult]);

  const wrappedIndexEntries = useMemo<ClassicalIndexEntry<QuranIndexItem>[]>(
    () =>
      indexItems.map((item) => {
        if (item.kind === 'direct_jump') {
          return {
            id: `jump-${item.surah}-${item.ayah}`,
            anchorId: `jump-${item.surah}-${item.ayah}`,
            primaryTitle: `${item.meta.name_en} ${item.surah}:${item.ayah}`,
            data: item,
          };
        }
        if (item.kind === 'surah') {
          return {
            id: `surah-${item.meta.surah}`,
            anchorId: `surah-${item.meta.surah}`,
            number: item.meta.surah,
            primaryTitle: item.meta.name_en,
            secondaryTitle: item.meta.name_ar,
            data: item,
          };
        }
        return {
          id: `ayah-hit-${item.hit.surah}-${item.hit.ayah}`,
          anchorId: `ayah-hit-${item.hit.surah}-${item.hit.ayah}`,
          primaryTitle: `${item.hit.surah}:${item.hit.ayah}`,
          data: item,
        };
      }),
    [indexItems]
  );

  const hasAyahHits = searchResult.ayahMatches.length > 0;

  const pagination = useDynamicIndexPagination<QuranIndexItem>({
    items: wrappedIndexEntries,
    searchQuery: '',
    filterKey: searchQuery.trim(),
    rowHeightPx: hasAyahHits ? 84 : 64,
    enableTwoColumnsOnDesktop: !hasAyahHits,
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

  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery(q);
  }, []);

  const formatRevelation = (raw: string): string => {
    const low = String(raw || '').toLowerCase();
    if (low.includes('medin') || low.includes('madin') || low.includes('madan')) {
      return dict.madani;
    }
    return dict.makki;
  };

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-quran-index-shell"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchPlaceholder={dict.searchQuranPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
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
        />
      }
    >
      <OrnamentalBookFrame
        headerStart={dict.quran}
        headerEnd={`${formatNumber(surahs.length || 114)} ${dict.surah}`}
        readingDirection={dir}
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        testId="classical-quran-index-frame"
      >
        <ClassicalPageTransition
          pageKey={`${pagination.currentPage}-${searchQuery.trim()}`}
          readingDirection={dir}
          turnDirection={turnDirection}
        >
          {loading ? (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              {dict.loading}
            </div>
          ) : pagination.pageItems.length === 0 ? (
            <div
              data-testid="quran-index-empty"
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
                textAlign: 'center',
              }}
            >
              {dict.noResults}
            </div>
          ) : (
            <div
              data-testid="quran-index-grid"
              data-columns={pagination.columns}
              style={{
                display: 'grid',
                gridTemplateColumns:
                  pagination.columns === 2
                    ? 'repeat(2, minmax(0, 1fr))'
                    : 'minmax(0, 1fr)',
                columnGap: 18,
                rowGap: 6,
                width: '100%',
                alignContent: 'start',
                boxSizing: 'border-box',
              }}
            >
              {pagination.pageItems.map((entry) => {
                const item = entry.data;
                if (item.kind === 'direct_jump') {
                  return (
                    <button
                      key={`jump-${item.surah}-${item.ayah}`}
                      type="button"
                      data-testid="quran-index-direct-jump"
                      onClick={() => onOpenSurah(item.surah, item.ayah)}
                      style={{
                        gridColumn: pagination.columns === 2 ? '1 / -1' : undefined,
                        height: 54,
                        padding: '0 14px',
                        borderRadius: 6,
                        border: '1px solid var(--paper-accent)',
                        backgroundColor: 'var(--paper-highlight)',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        fontFamily: 'inherit',
                        textAlign: 'start',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--paper-accent)' }}>
                          {dict.surah} {item.meta.name_en} · {dict.ayah}{' '}
                          {formatNumber(item.ayah)}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--paper-ink-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatNumber(item.surah)}:{formatNumber(item.ayah)} — {item.meta.meaning_en}
                        </div>
                      </div>
                      <span
                        dir="rtl"
                        style={{
                          fontFamily: ARABIC_DISPLAY_FONT,
                          fontSize: 19,
                          color: 'var(--paper-ink)',
                          flexShrink: 0,
                        }}
                      >
                        {item.meta.name_ar}
                      </span>
                    </button>
                  );
                }

                if (item.kind === 'ayah_hit') {
                  const { hit } = item;
                  return (
                    <button
                      key={`hit-${hit.surah}-${hit.ayah}`}
                      type="button"
                      data-testid={`quran-search-hit-${hit.surah}-${hit.ayah}`}
                      onClick={() => onOpenSurah(hit.surah, hit.ayah)}
                      style={{
                        height: 74,
                        padding: '7px 12px',
                        borderRadius: 6,
                        border: 'none',
                        borderBottom: '1px solid var(--paper-highlight)',
                        backgroundColor: 'transparent',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: 3,
                        fontFamily: 'inherit',
                        textAlign: 'start',
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          width: '100%',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--paper-accent)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {hit.surahNameEn} · {formatNumber(hit.surah)}:{formatNumber(hit.ayah)}
                        </span>
                        <span
                          dir="rtl"
                          style={{
                            fontFamily: ARABIC_DISPLAY_FONT,
                            fontSize: 15,
                            color: 'var(--paper-ink)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '58%',
                          }}
                        >
                          {hit.arabicText}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--paper-ink-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          width: '100%',
                        }}
                      >
                        {hit.translationText}
                      </div>
                    </button>
                  );
                }

                const { meta } = item;
                return (
                  <button
                    key={`surah-${meta.surah}`}
                    type="button"
                    data-testid={`quran-surah-row-${meta.surah}`}
                    onClick={() => onOpenSurah(meta.surah)}
                    style={{
                      height: 54,
                      padding: '0 8px',
                      borderRadius: 5,
                      border: 'none',
                      borderBottom: '1px solid var(--paper-highlight)',
                      backgroundColor: 'transparent',
                      color: 'var(--paper-ink)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontFamily: 'inherit',
                      textAlign: 'start',
                      boxSizing: 'border-box',
                      minWidth: 0,
                    }}
                  >
                    {/* Start: Classical numbered medallion + Surah name & meta */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: '50%',
                          border: '1px solid var(--paper-border-secondary)',
                          backgroundColor: 'var(--paper-surface)',
                          color: 'var(--paper-accent)',
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatNumber(meta.surah)}
                      </span>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            color: 'var(--paper-ink)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {meta.name_en}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--paper-ink-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatRevelation(meta.revelation_type)} · {formatNumber(meta.ayah_count)}{' '}
                          {dict.ayahs}
                        </div>
                      </div>
                    </div>

                    {/* End: Arabic calligraphic Surah name */}
                    <span
                      dir="rtl"
                      style={{
                        fontFamily: ARABIC_DISPLAY_FONT,
                        fontSize: 19,
                        lineHeight: 1.2,
                        color: 'var(--paper-ink)',
                        flexShrink: 0,
                        paddingInlineStart: 4,
                      }}
                    >
                      {meta.name_ar}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </ClassicalPageTransition>
      </OrnamentalBookFrame>
    </ClassicalBookShell>
  );
};

export default ClassicalQuranIndexScreen;
