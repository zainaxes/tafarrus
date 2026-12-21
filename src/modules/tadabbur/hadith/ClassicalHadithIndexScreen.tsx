/**
 * Taffarus Tadabbur — Classical Paginated Ahadith Index & Active-Book Selector (Phase 4)
 *
 * Key architecture:
 *  - Opens directly to **Sahih al-Bukhari** by default (zero redundant "choose collection" splash)
 *  - Self-labeling Active-Book Dropdown in `ClassicalIndexTopBar` (`Sahih al-Bukhari ▾`,
 *    `صحیح بخاری ▾`, `صحيح البخاري ▾`) listing all 6 canonical Sihah Sittah books
 *  - Switching books loads ALL real canonical chapters for that book & resets to Page 1
 *  - Paginated inside `OrnamentalBookFrame` (`mode: 'index'`, 2 cols desktop / 1 col mobile,
 *    zero vertical scrollbars) with chapter number, localized + Arabic title, and Hadith range
 *  - Universal deep search across chapters, Hadith numbers, and text with a subtle 2-pill
 *    scope switcher (`[Active Book Name]` | `All Books`) inside search results
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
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
  CANONICAL_HADITH_BOOKS,
  DEFAULT_HADITH_BOOK_SLUG,
  getLocalizedHadithBookTitle,
  resolveCanonicalHadithBook,
  type ChapterWithRange,
  type HadithSearchScope,
} from '../phase4FlagshipLogic';
import type { HadithEntry } from './types';
import {
  loadClassicalHadithBook,
  searchClassicalHadith,
  type LoadedClassicalHadithBookData,
} from './hadithDataBridge';

export interface ClassicalHadithIndexScreenProps {
  initialBookSlug?: string;
  onBackToHub: () => void;
  onSelectBookRoute?: (bookSlug: string) => void;
  onOpenChapter: (bookSlug: string, chapterId: string) => void;
  onOpenHadith: (bookSlug: string, hadithNumber: string) => void;
}

type HadithIndexListItem =
  | { kind: 'chapter'; chapter: ChapterWithRange }
  | { kind: 'hadith_hit'; entry: HadithEntry };

const ARABIC_DISPLAY_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export const ClassicalHadithIndexScreen: React.FC<ClassicalHadithIndexScreenProps> = ({
  initialBookSlug,
  onBackToHub,
  onSelectBookRoute,
  onOpenChapter,
  onOpenHadith,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();

  const [activeBookSlug, setActiveBookSlug] = useState<string>(() =>
    resolveCanonicalHadithBook(initialBookSlug || DEFAULT_HADITH_BOOK_SLUG).slug
  );
  const [bookData, setBookData] = useState<LoadedClassicalHadithBookData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [bookMenuOpen, setBookMenuOpen] = useState<boolean>(false);
  const bookMenuRef = useRef<HTMLDivElement | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchScope, setSearchScope] = useState<HadithSearchScope>('active_book');
  const [searchChapters, setSearchChapters] = useState<ChapterWithRange[] | null>(null);
  const [searchHadiths, setSearchHadiths] = useState<HadithEntry[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  // Sync external route book changes
  useEffect(() => {
    if (initialBookSlug) {
      const resolved = resolveCanonicalHadithBook(initialBookSlug).slug;
      setActiveBookSlug(resolved);
    }
  }, [initialBookSlug]);

  // Load real canonical chapters for active book
  useEffect(() => {
    let active = true;
    setLoading(true);
    setBookData(null);
    loadClassicalHadithBook(activeBookSlug)
      .then((loaded) => {
        if (!active) return;
        setBookData(loaded);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeBookSlug]);

  // Execute search when query or scope changes
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      setSearchChapters(null);
      setSearchHadiths([]);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    searchClassicalHadith({
      query: clean,
      scope: searchScope,
      activeBookSlug,
      activeBookData: bookData,
    })
      .then((res) => {
        if (!active) return;
        setSearchChapters(res.chapterMatches);
        setSearchHadiths(res.hadithMatches);
        setSearching(false);
      })
      .catch(() => {
        if (active) setSearching(false);
      });

    return () => {
      active = false;
    };
  }, [searchQuery, searchScope, activeBookSlug, bookData]);

  // Close Active-Book dropdown on outside tap or Escape
  useEffect(() => {
    if (!bookMenuOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (bookMenuRef.current && !bookMenuRef.current.contains(ev.target as Node)) {
        setBookMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setBookMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bookMenuOpen]);

  const activeBookDef = useMemo(
    () => resolveCanonicalHadithBook(activeBookSlug),
    [activeBookSlug]
  );
  const activeBookTitle = getLocalizedHadithBookTitle(activeBookDef.slug, language);
  const isSearchMode = Boolean(searchQuery.trim());

  const listItems = useMemo<HadithIndexListItem[]>(() => {
    if (!isSearchMode) {
      return (bookData?.chapters ?? []).map((chapter) => ({
        kind: 'chapter' as const,
        chapter,
      }));
    }
    const items: HadithIndexListItem[] = [];
    for (const ch of searchChapters ?? []) {
      items.push({ kind: 'chapter', chapter: ch });
    }
    for (const entry of searchHadiths) {
      items.push({ kind: 'hadith_hit', entry });
    }
    return items;
  }, [isSearchMode, bookData, searchChapters, searchHadiths]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<HadithIndexListItem>[]>(
    () =>
      listItems.map((item) => {
        if (item.kind === 'hadith_hit') {
          return {
            id: `hadith-hit-${item.entry.id}`,
            anchorId: `hadith-hit-${item.entry.book_slug}-${item.entry.hadith_number}`,
            primaryTitle: `${item.entry.book_slug} ${item.entry.hadith_number}`,
            data: item,
          };
        }
        return {
          id: `chapter-${item.chapter.id}`,
          anchorId: `chapter-${item.chapter.id}`,
          number: item.chapter.chapter_number,
          primaryTitle: item.chapter.title_en,
          secondaryTitle: item.chapter.title_ar ?? undefined,
          data: item,
        };
      }),
    [listItems]
  );

  const hasHadithHits = isSearchMode && searchHadiths.length > 0;

  const pagination = useDynamicIndexPagination<HadithIndexListItem>({
    items: wrappedEntries,
    searchQuery: '',
    filterKey: `${activeBookSlug}::${searchQuery.trim()}::${searchScope}`,
    rowHeightPx: hasHadithHits ? 84 : 66,
    enableTwoColumnsOnDesktop: !hasHadithHits,
  });

  const handleSelectBook = useCallback(
    (slug: string) => {
      setBookMenuOpen(false);
      if (slug === activeBookSlug) return;
      setActiveBookSlug(slug);
      setSearchScope('active_book');
      onSelectBookRoute?.(slug);
    },
    [activeBookSlug, onSelectBookRoute]
  );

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

  const getLocalizedChapterTitle = (ch: ChapterWithRange): string => {
    if (language === 'ur' && ch.title_ur) return ch.title_ur;
    if (language === 'ar' && ch.title_ar) return ch.title_ar;
    return ch.title_en || ch.title_ar || `${dict.chapter} ${formatNumber(ch.chapter_number)}`;
  };

  // Self-Labeling Active-Book Dropdown inside `ClassicalIndexTopBar`
  const bookSelectorSlot = (
    <div ref={bookMenuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="hadith-active-book-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={bookMenuOpen}
        onClick={() => setBookMenuOpen((v) => !v)}
        style={{
          height: 36,
          maxWidth: '100%',
          paddingInline: 12,
          borderRadius: 6,
          border: bookMenuOpen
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
        <img
          src={activeBookDef.coverImage}
          alt=""
          aria-hidden="true"
          style={{
            width: 17,
            height: 23,
            borderRadius: 4,
            objectFit: 'cover',
            flexShrink: 0,
            boxShadow: ENCORE.shadowSm,
          }}
        />
        <span
          data-testid="hadith-active-book-label"
          style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {activeBookTitle}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {bookMenuOpen ? (
        <div
          role="listbox"
          data-testid="hadith-book-dropdown-menu"
          aria-label={dict.ahadith}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 264,
            maxWidth: 'min(264px, 84vw)',
            padding: 8,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowMd,
            overscrollBehavior: 'contain',
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {CANONICAL_HADITH_BOOKS.map((book) => {
            const selected = book.slug === activeBookDef.slug;
            const localizedName = getLocalizedHadithBookTitle(book.slug, language);
            return (
              <button
                key={book.slug}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`hadith-book-option-${book.slug}`}
                onClick={() => handleSelectBook(book.slug)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontFamily: 'inherit',
                  fontSize: 13,
                  fontWeight: selected ? 600 : 500,
                  textAlign: 'start',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <img
                    src={book.coverImage}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    style={{
                      width: 24,
                      height: 32,
                      borderRadius: 4,
                      objectFit: 'cover',
                      flexShrink: 0,
                      boxShadow: ENCORE.shadowSm,
                    }}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {localizedName}
                  </span>
                </span>
                {language !== 'ar' ? (
                  <span
                    dir="rtl"
                    style={{
                      fontFamily: ARABIC_DISPLAY_FONT,
                      fontSize: 14,
                      color: 'var(--paper-ink-muted)',
                      flexShrink: 0,
                    }}
                  >
                    {book.titleAr}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-hadith-index-shell"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          selectorSlot={bookSelectorSlot}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={dict.searchHadithPlaceholder}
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
        headerStart={activeBookTitle}
        headerEnd={
          bookData
            ? `${formatNumber(bookData.chapters.filter(ch => ch.chapter_number > 0).length)} ${dict.chapters}`
            : activeBookDef.titleAr
        }
        readingDirection={dir}
        canvasTouchHandlers={gestures.touchHandlers}
        testId="classical-hadith-index-frame"
      >
        <div
          style={{
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {/* Subtle localized 2-pill Search Scope Switcher — shown cleanly only while searching */}
          {isSearchMode ? (
            <div
              data-testid="hadith-search-scope-bar"
              style={{
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingBottom: 8,
                marginBottom: 8,
                borderBottom: '1px solid var(--paper-highlight)',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  data-testid="hadith-scope-active-book"
                  aria-pressed={searchScope === 'active_book'}
                  onClick={() => setSearchScope('active_book')}
                  style={{
                    height: 28,
                    paddingInline: 12,
                    borderRadius: 6,
                    border:
                      searchScope === 'active_book'
                        ? '1px solid var(--paper-accent)'
                        : '1px solid var(--paper-border-secondary)',
                    backgroundColor:
                      searchScope === 'active_book'
                        ? 'var(--paper-highlight)'
                        : 'transparent',
                    color:
                      searchScope === 'active_book'
                        ? 'var(--paper-accent)'
                        : 'var(--paper-ink-muted)',
                    fontSize: 12,
                    fontWeight: 600,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {activeBookTitle}
                </button>
                <button
                  type="button"
                  data-testid="hadith-scope-all-books"
                  aria-pressed={searchScope === 'all_books'}
                  onClick={() => setSearchScope('all_books')}
                  style={{
                    height: 28,
                    paddingInline: 12,
                    borderRadius: 6,
                    border:
                      searchScope === 'all_books'
                        ? '1px solid var(--paper-accent)'
                        : '1px solid var(--paper-border-secondary)',
                    backgroundColor:
                      searchScope === 'all_books'
                        ? 'var(--paper-highlight)'
                        : 'transparent',
                    color:
                      searchScope === 'all_books'
                        ? 'var(--paper-accent)'
                        : 'var(--paper-ink-muted)',
                    fontSize: 12,
                    fontWeight: 600,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {dict.allBooks}
                </button>
              </div>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--paper-ink-muted)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatNumber(listItems.length)}
              </span>
            </div>
          ) : null}

          <div ref={pagination.containerRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <ClassicalPageTransition
              pageKey={`${activeBookSlug}-${pagination.currentPage}-${searchQuery.trim()}-${searchScope}`}
              readingDirection={dir}
              turnDirection={turnDirection}
            >
              {loading || searching ? (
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
                  data-testid="hadith-index-empty"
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
                  data-testid="hadith-index-grid"
                  data-book-slug={activeBookSlug}
                  data-columns={pagination.columns}
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      pagination.columns === 2
                        ? 'repeat(2, minmax(0, 1fr))'
                        : 'minmax(0, 1fr)',
                    columnGap: 16,
                    rowGap: 8,
                    width: '100%',
                    alignContent: 'start',
                    boxSizing: 'border-box',
                  }}
                >
                  {pagination.pageItems.map((entryWrap) => {
                    const item = entryWrap.data;
                    if (item.kind === 'hadith_hit') {
                      const { entry } = item;
                      const hitBookTitle = getLocalizedHadithBookTitle(
                        entry.book_slug,
                        language
                      );
                      const snippet =
                        language === 'ur'
                          ? entry.text_urdu || entry.text_english || entry.text_arabic
                          : language === 'ar'
                            ? entry.text_arabic
                            : entry.text_english || entry.text_urdu || entry.text_arabic;
                      return (
                        <button
                          key={`hadith-hit-${entry.id}`}
                          type="button"
                          data-testid={`hadith-search-hit-${entry.book_slug}-${entry.hadith_number}`}
                          onClick={() => onOpenHadith(entry.book_slug, entry.hadith_number)}
                          style={{
                            height: 74,
                            padding: '8px 12px',
                            borderRadius: 6,
                            border: 'none',
                            borderBottom: '1px solid var(--paper-highlight)',
                            backgroundColor: 'transparent',
                            color: 'var(--paper-ink)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            gap: 4,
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
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                color: 'var(--paper-accent)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {hitBookTitle} · {dict.hadith} #{formatNumber(entry.hadith_number)}
                            </span>
                            {entry.chapter_title_en ? (
                              <span
                                style={{
                                  fontSize: 11,
                                  color: 'var(--paper-ink-muted)',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {entry.chapter_title_en}
                              </span>
                            ) : null}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--paper-ink-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              width: '100%',
                            }}
                          >
                            {snippet}
                          </div>
                        </button>
                      );
                    }

                    const { chapter } = item;
                    const rangeLabel =
                      chapter.rangeStart !== null && chapter.rangeEnd !== null
                        ? chapter.rangeStart === chapter.rangeEnd
                          ? `${dict.hadith} ${formatNumber(chapter.rangeStart)}`
                          : `${formatNumber(chapter.rangeStart)} – ${formatNumber(chapter.rangeEnd)}`
                        : `${formatNumber(chapter.hadith_count)} ${dict.ahadith}`;

                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        data-testid={`hadith-chapter-row-${chapter.chapter_number}`}
                        onClick={() => onOpenChapter(chapter.book_slug, chapter.id)}
                        style={{
                          height: 56,
                          padding: '0 8px',
                          borderRadius: 6,
                          border: 'none',
                          borderBottom: '1px solid var(--paper-highlight)',
                          backgroundColor: 'transparent',
                          color: 'var(--paper-ink)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontFamily: 'inherit',
                          textAlign: 'start',
                          boxSizing: 'border-box',
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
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
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {chapter.chapter_number ? formatNumber(chapter.chapter_number) : '–'}
                          </span>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 600,
                                color: 'var(--paper-ink)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {getLocalizedChapterTitle(chapter)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--paper-ink-muted)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {rangeLabel}
                            </div>
                          </div>
                        </div>

                        {chapter.title_ar && chapter.title_ar !== getLocalizedChapterTitle(chapter) ? (
                          <span
                            dir="rtl"
                            style={{
                              fontFamily: ARABIC_DISPLAY_FONT,
                              fontSize: 16,
                              color: 'var(--paper-ink-muted)',
                              flexShrink: 0,
                              maxWidth: '34%',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {chapter.title_ar}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </ClassicalPageTransition>
          </div>
        </div>
      </OrnamentalBookFrame>
    </ClassicalBookShell>
  );
};

export default ClassicalHadithIndexScreen;
