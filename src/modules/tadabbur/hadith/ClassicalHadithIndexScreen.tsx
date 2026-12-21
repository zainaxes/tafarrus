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

  const allChaptersHaveUrdu = useMemo(() => {
    const real = (bookData?.chapters ?? []).filter((ch) => ch.chapter_number > 0);
    return real.length > 0 && real.every((ch) => Boolean(ch.title_ur && ch.title_ur.trim()));
  }, [bookData]);

  const getLocalizedChapterTitle = (ch: ChapterWithRange): string => {
    if (language === 'ar' && ch.title_ar) return ch.title_ar;
    if (language === 'ur' && allChaptersHaveUrdu && ch.title_ur) return ch.title_ur;
    return ch.title_en || ch.title_ar || `${dict.chapter} ${formatNumber(ch.chapter_number)}`;
  };

  // Compact active title badge inside top bar; collection switching lives in horizontal row below
  const bookSelectorSlot = (
    <span
      data-testid="hadith-active-book-label"
      style={{
        fontSize: 15,
        fontWeight: 700,
        color: 'var(--taffarus-text-heading, var(--paper-ink))',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {activeBookTitle}
    </span>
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
      bottomBar={null}
    >
      <div
        data-testid="classical-hadith-index-frame"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 32px',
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
          {/* Horizontal Sihah Sitta Collection Cards (zero overlap with chapters) */}
          <div
            role="tablist"
            aria-label={dict.ahadith}
            className="encore-no-scrollbar"
            style={{
              display: 'flex',
              alignItems: 'stretch',
              gap: 10,
              overflowX: 'auto',
              paddingBottom: 4,
            }}
          >
            {CANONICAL_HADITH_BOOKS.map((book) => {
              const selected = book.slug === activeBookDef.slug;
              const localizedName = getLocalizedHadithBookTitle(book.slug, language);
              return (
                <button
                  key={book.slug}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`hadith-book-option-${book.slug}`}
                  onClick={() => handleSelectBook(book.slug)}
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 16px',
                    borderRadius: 12,
                    border: 'none',
                    backgroundColor: selected
                      ? 'var(--taffarus-accent-primary, #FFFFFF)'
                      : 'var(--taffarus-bg-editorial, #181818)',
                    color: selected
                      ? 'var(--taffarus-accent-on-primary, #000000)'
                      : 'var(--taffarus-text-primary, #FFFFFF)',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 13,
                    fontWeight: selected ? 700 : 500,
                    whiteSpace: 'nowrap',
                    transition: 'background-color 150ms ease, color 150ms ease',
                  }}
                >
                  <img
                    src={book.coverImage}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    style={{
                      width: 22,
                      height: 33,
                      borderRadius: 4,
                      objectFit: 'cover',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                    <span>{localizedName}</span>
                    {language !== 'ar' ? (
                      <span
                        dir="rtl"
                        style={{
                          fontFamily: ARABIC_DISPLAY_FONT,
                          fontSize: 12,
                          opacity: selected ? 0.72 : 0.65,
                          fontWeight: 500,
                        }}
                      >
                        {book.titleAr}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
              }}
            >
              {activeBookTitle}
            </h1>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {bookData
                ? `${formatNumber(bookData.chapters.filter((ch) => ch.chapter_number > 0).length)} ${dict.chapters}`
                : activeBookDef.titleAr}
            </span>
          </div>

          {/* Search Scope Switcher — shown cleanly only while searching */}
          {isSearchMode ? (
            <div
              data-testid="hadith-search-scope-bar"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  data-testid="hadith-scope-active-book"
                  aria-pressed={searchScope === 'active_book'}
                  onClick={() => setSearchScope('active_book')}
                  style={{
                    height: 32,
                    paddingInline: 14,
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor:
                      searchScope === 'active_book'
                        ? 'var(--taffarus-accent-primary, #FFFFFF)'
                        : 'var(--taffarus-bg-elevated, #1F1F1F)',
                    color:
                      searchScope === 'active_book'
                        ? 'var(--taffarus-accent-on-primary, #000000)'
                        : 'var(--taffarus-text-primary, #FFFFFF)',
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
                    height: 32,
                    paddingInline: 14,
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor:
                      searchScope === 'all_books'
                        ? 'var(--taffarus-accent-primary, #FFFFFF)'
                        : 'var(--taffarus-bg-elevated, #1F1F1F)',
                    color:
                      searchScope === 'all_books'
                        ? 'var(--taffarus-accent-on-primary, #000000)'
                        : 'var(--taffarus-text-primary, #FFFFFF)',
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
                  color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatNumber(listItems.length)}
              </span>
            </div>
          ) : null}

          {loading || searching ? (
            <div
              style={{
                padding: '64px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              {dict.loading}
            </div>
          ) : listItems.length === 0 ? (
            <div
              data-testid="hadith-index-empty"
              style={{
                padding: '64px 0',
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
              style={{
                display: 'grid',
                gridTemplateColumns: hasHadithHits
                  ? 'minmax(0, 1fr)'
                  : 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: 12,
                width: '100%',
                alignContent: 'start',
                boxSizing: 'border-box',
              }}
            >
              {listItems.map((item) => {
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
                      className="taffarus-surah-card"
                      data-testid={`hadith-search-hit-${entry.book_slug}-${entry.hadith_number}`}
                      onClick={() => onOpenHadith(entry.book_slug, entry.hadith_number)}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: 'none',
                        backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                        color: 'var(--taffarus-text-primary, #FFFFFF)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: 6,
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
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {hitBookTitle} · {dict.hadith} #{formatNumber(entry.hadith_number)}
                        </span>
                        {entry.chapter_title_en ? (
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--taffarus-text-secondary, #B3B3B3)',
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
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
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
                      : `${dict.hadith} ${formatNumber(chapter.rangeStart)} – ${formatNumber(chapter.rangeEnd)}`
                    : `${formatNumber(chapter.hadith_count)} ${dict.ahadith}`;

                const chTitle = getLocalizedChapterTitle(chapter);

                return (
                  <button
                    key={chapter.id}
                    type="button"
                    className="taffarus-surah-card"
                    data-testid={`hadith-chapter-row-${chapter.chapter_number}`}
                    onClick={() => onOpenChapter(chapter.book_slug, chapter.id)}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      border: 'none',
                      backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                      color: 'var(--taffarus-text-primary, #FFFFFF)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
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
                        gap: 12,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 10,
                          border: 'none',
                          backgroundColor: 'var(--taffarus-bg-charcoal, #252525)',
                          color: 'var(--taffarus-text-primary, #FFFFFF)',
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
                            color: 'var(--taffarus-text-heading, #FFFFFF)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {chTitle}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--taffarus-text-secondary, #B3B3B3)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontVariantNumeric: 'tabular-nums',
                            marginTop: 2,
                          }}
                        >
                          {rangeLabel}
                        </div>
                      </div>
                    </div>

                    {chapter.title_ar && chapter.title_ar !== chTitle ? (
                      <span
                        dir="rtl"
                        style={{
                          fontFamily: ARABIC_DISPLAY_FONT,
                          fontSize: 16,
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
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
        </div>
      </div>
    </ClassicalBookShell>
  );
};

export default ClassicalHadithIndexScreen;
