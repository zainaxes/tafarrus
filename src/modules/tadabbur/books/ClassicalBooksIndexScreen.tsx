/**
 * Taffarus Tadabbur — Classical Paginated Books Library Index Screen (Phase 5)
 *
 * Unified entry point for BOTH:
 *  - Home Screen links (`/books`, `/books/:subject`)
 *  - Tadabbur Hub Books cover (`/tadabbur/books`)
 *
 * Architecture:
 *  - Mounts inside `ClassicalBookShell` + `OrnamentalBookFrame` (zero vertical scrollbars,
 *    2 cols desktop / 1 col mobile, Arabic page medallion bottom pagination)
 *  - Reuses 100% of existing `useLawaih`, `searchBooksPaginated`, `getCachedBooksSearch`,
 *    `deduplicateBooksList`, `getAllBookProgress`, and `catalogHygiene`
 *  - Clean `ClassicalIndexTopBar` with Back, Subject Dropdown, centered deep search
 *    (title, author, category, language), and 3-dot paper theme switcher
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LAWAIH_TOKENS } from '../../../theme/tokens';
import { useLawaih } from '../../../context/LawaihContext';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  deduplicateBooksList,
  getCachedBooksSearch,
  searchBooksPaginated,
} from '../../../services/catalogService';
import { getAllBookProgress } from '../../../services/bookStorage';
import type { Book, BookProgress } from '../../../types/catalog';
import { normalizeAuthorName, normalizeBookTitle } from '../../../utils/catalogHygiene';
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
import { resolveBookReaderUrl } from '../phase5KnowledgeLogic';

export interface ClassicalBooksIndexScreenProps {
  initialSubject?: string;
  fromTadabburHub?: boolean;
  onBack: () => void;
  onOpenBook: (book: Book, targetUrl: string) => void;
}

const SUBJECT_FILTERS = [
  'All',
  'Tafsir',
  'Hadith',
  'Fiqh',
  'Aqeedah',
  'Seerah',
  'Tasawwuf',
] as const;

const PAGE_SIZE = 80;

export const ClassicalBooksIndexScreen: React.FC<ClassicalBooksIndexScreenProps> = ({
  initialSubject,
  fromTadabburHub = true,
  onBack,
  onOpenBook,
}) => {
  const { dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const { catalog } = useLawaih();

  const resolvedInitialSubject = useMemo(() => {
    if (!initialSubject) return 'All';
    return (
      SUBJECT_FILTERS.find((s) => s.toLowerCase() === initialSubject.toLowerCase()) || 'All'
    );
  }, [initialSubject]);

  const [subject, setSubject] = useState<string>(resolvedInitialSubject);
  const [query, setQuery] = useState<string>('');
  const [remoteBooks, setRemoteBooks] = useState<Book[]>(() => {
    const cached = getCachedBooksSearch({
      query: '',
      subject: resolvedInitialSubject,
      language: 'All',
      limit: PAGE_SIZE,
      offset: 0,
    });
    return cached?.books || [];
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [progressMap, setProgressMap] = useState<Record<string, BookProgress>>({});
  const [subjectMenuOpen, setSubjectMenuOpen] = useState<boolean>(false);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');
  const subjectMenuRef = useRef<HTMLDivElement | null>(null);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  useEffect(() => {
    setSubject(resolvedInitialSubject);
  }, [resolvedInitialSubject]);

  useEffect(() => {
    let active = true;
    getAllBookProgress()
      .then((map) => {
        if (active) setProgressMap(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!subjectMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (subjectMenuRef.current && !subjectMenuRef.current.contains(ev.target as Node)) {
        setSubjectMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [subjectMenuOpen]);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedBooksSearch({
      query: query.trim(),
      subject,
      language: 'All',
      limit: PAGE_SIZE,
      offset: 0,
    });
    if (cached) {
      setRemoteBooks(cached.books);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(() => {
      searchBooksPaginated({
        query: query.trim(),
        subject,
        language: 'All',
        limit: PAGE_SIZE,
        offset: 0,
        snapshot: catalogRef.current,
      })
        .then((res) => {
          if (!cancelled) setRemoteBooks(res.books);
        })
        .catch(() => {
          // fallback to local catalog snapshot seamlessly
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, query.trim() ? 200 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, subject]);

  // Combine remote paginated books with local catalog snapshot & deduplicate
  const displayedBooks = useMemo<Book[]>(() => {
    const merged = deduplicateBooksList([
      ...remoteBooks,
      ...(catalog?.books ?? []),
    ]);
    const q = query.trim().toLowerCase();
    return merged.filter((book) => {
      if (subject !== 'All') {
        const cat = String(book.category || '').toLowerCase();
        if (!cat.includes(subject.toLowerCase())) return false;
      }
      if (q) {
        const hay = [
          book.title,
          book.native_title || '',
          book.author?.name || '',
          book.category || '',
          book.language || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [remoteBooks, catalog?.books, query, subject]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<Book>[]>(
    () =>
      displayedBooks.map((book, idx) => {
        const title = normalizeBookTitle(book.title, 'Sunni Manuscript');
        const author = normalizeAuthorName(book.author?.name, 'Verified Sunni Scholar');
        const prog = progressMap[book.id];
        const pageCount = Number(book.page_count || 0);
        const meta = prog?.lastPage
          ? `${dict.page} ${formatNumber(prog.lastPage)}`
          : pageCount > 0 && pageCount !== 100 && pageCount !== 120
            ? `${formatNumber(pageCount)} ${dict.pages}`
            : book.language || '';
        return {
          id: book.id,
          anchorId: `book:${book.id}`,
          number: idx + 1,
          primaryTitle: title,
          secondaryTitle: author,
          metaText: meta,
          data: book,
        };
      }),
    [displayedBooks, progressMap, dict.page, dict.pages, formatNumber]
  );

  const pagination = useDynamicIndexPagination<Book>({
    items: wrappedEntries,
    searchQuery: '',
    filterKey: `books::${subject}::${query.trim()}`,
    rowHeightPx: 74,
    enableTwoColumnsOnDesktop: true,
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

  const subjectSelector = (
    <div ref={subjectMenuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="books-subject-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={subjectMenuOpen}
        onClick={() => setSubjectMenuOpen((v) => !v)}
        style={{
          height: 36,
          maxWidth: '100%',
          paddingInline: 12,
          borderRadius: 6,
          border: subjectMenuOpen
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
        }}
      >
        <span>{subject === 'All' ? dict.books : subject}</span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75 }}>
          ▾
        </span>
      </button>

      {subjectMenuOpen ? (
        <div
          role="listbox"
          data-testid="books-subject-dropdown-menu"
          aria-label={dict.books}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 210,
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
          {SUBJECT_FILTERS.map((item) => {
            const selected = item === subject;
            return (
              <button
                key={item}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`books-subject-option-${item.toLowerCase()}`}
                onClick={() => {
                  setSubject(item);
                  setSubjectMenuOpen(false);
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: selected
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 13,
                  fontWeight: selected ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'start',
                  fontFamily: 'inherit',
                }}
              >
                {item === 'All' ? dict.allCategories : item}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  const activeItems = pagination.currentPageData?.items ?? [];

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-books-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBack}
          backLabel={dict.back}
          selectorSlot={subjectSelector}
          searchQuery={query}
          onSearchChange={setQuery}
          searchPlaceholder={dict.searchBooksPlaceholder}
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
          testId="books-index-pagination"
        />
      }
    >
      <OrnamentalBookFrame
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        readingDirection={dir}
        testId="books-index-frame"
        headerStart={subject === 'All' ? dict.books : `${dict.books} · ${subject}`}
        headerEnd={formatNumber(displayedBooks.length)}
      >
        {activeItems.length === 0 ? (
          <div
            data-testid="books-index-empty"
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--paper-ink-muted)',
              fontSize: 14,
            }}
          >
            {loading ? '…' : dict.noResults}
          </div>
        ) : (
          <ClassicalPageTransition
            pageKey={`books-idx-${pagination.currentPage}-${subject}-${query.trim()}`}
            readingDirection={dir}
            turnDirection={turnDirection}
          >
              <div
                data-testid="books-index-grid"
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
                  const book = entry.data;
                  const targetUrl = resolveBookReaderUrl(book.id, fromTadabburHub);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`books-index-item-${book.id}`}
                      onClick={() => onOpenBook(book, targetUrl)}
                      style={{
                        width: '100%',
                        minHeight: 64,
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
                        {/* Miniature classical book cover */}
                        <div
                          style={{
                            width: 34,
                            height: 48,
                            borderRadius: 4,
                            overflow: 'hidden',
                            border: '1px solid var(--paper-border-primary)',
                            backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {book.cover_url ? (
                            <img
                              src={book.cover_url}
                              alt=""
                              loading="lazy"
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                              }}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: LAWAIH_TOKENS.textPrimary,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {formatNumber(entry.number ?? 1)}
                            </span>
                          )}
                        </div>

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
                            fontVariantNumeric: 'tabular-nums',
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
