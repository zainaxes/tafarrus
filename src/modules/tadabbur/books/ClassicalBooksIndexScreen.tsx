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
import { SmartArtwork } from '../../../components/SmartArtwork';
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
import { extractBookVolumeLabel, groupBooksBySeries } from '../../../../shared/catalogPresentation.js';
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
function resolveBookReaderUrl(slug: string, fromTadabburHub: boolean): string {
  const safeSlug = encodeURIComponent(String(slug || '').trim());
  return fromTadabburHub ? `/tadabbur/books/${safeSlug}` : `/book/${safeSlug}`;
}
import { UI_CHROME_FONT } from '../quran/quranTypography';
import { formatCountLabel } from '../hadith/hadithTypography';
import '../quran/quranReaderPolish.css';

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

const LANGUAGE_FILTERS: ReadonlyArray<{ value: string; label: string; lang?: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Urdu', label: 'اردو', lang: 'ur' },
  { value: 'English', label: 'English', lang: 'en' },
  { value: 'Arabic', label: 'العربية', lang: 'ar' },
];

function normalizeBookQueryTokens(raw: string): string[] {
  return String(raw || '')
    .toLowerCase()
    .replace(/\bimaan\b/g, 'iman')
    .replace(/[`'’"]/g, '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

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
  const [langFilter, setLangFilter] = useState<string>('All');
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
  const [selectedSeries, setSelectedSeries] = useState<{ title: string; author: string; volumes: Book[] } | null>(null);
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
      language: langFilter,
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
        language: langFilter,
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
  }, [query, subject, langFilter]);

  // Combine, sanitize, deduplicate by cleaned title, and filter ALL books (including CLASSICAL) uniformly
  const displayedBooks = useMemo<Book[]>(() => {
    const rawPool = deduplicateBooksList([
      ...remoteBooks,
      ...(catalog?.books ?? []),
    ]);
    const seenCleanTitle = new Set<string>();
    const dedupedByCleanTitle: Book[] = [];
    for (const book of rawPool) {
      const cleanKey = normalizeBookTitle(book.title, '')
        .toLowerCase()
        .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
        .trim();
      const fullKey = `${cleanKey}::${String(book.language || '').toLowerCase()}`;
      if (cleanKey && seenCleanTitle.has(fullKey)) continue;
      if (cleanKey) seenCleanTitle.add(fullKey);
      dedupedByCleanTitle.push(book);
    }

    const groupedBooks = groupBooksBySeries(dedupedByCleanTitle);
    const tokens = normalizeBookQueryTokens(query);
    return groupedBooks.filter((seriesBook) => {
      if (subject !== 'All') {
        const cat = `${seriesBook.category || ''}`.toLowerCase();
        if (!cat.includes(subject.toLowerCase())) return false;
      }
      if (langFilter !== 'All') {
        const bookLang = String(seriesBook.language || '').trim().toLowerCase();
        if (!bookLang.includes(langFilter.toLowerCase())) return false;
      }
      if (tokens.length > 0) {
        const hay = [
          seriesBook.seriesTitle || '',
          normalizeBookTitle(seriesBook.title, ''),
          seriesBook.title,
          seriesBook.native_title || '',
          seriesBook.displayAuthor || seriesBook.author?.name || '',
          seriesBook.category || '',
          seriesBook.language || '',
          ...(seriesBook.volumes || []).map((v: Book) => v.title || ''),
        ]
          .join(' ')
          .toLowerCase()
          .replace(/\bimaan\b/g, 'iman')
          .replace(/[`'’"]/g, '');
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    }) as Book[];
  }, [remoteBooks, catalog?.books, query, subject, langFilter]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<Book>[]>(
    () =>
      displayedBooks.map((book, idx) => {
        const seriesMeta = book as Book & { seriesTitle?: string; displayAuthor?: string; editionCount?: number; volumes?: Book[] };
        const title = seriesMeta.seriesTitle || normalizeBookTitle(book.title, 'Sunni Manuscript');
        const author = normalizeAuthorName(seriesMeta.displayAuthor ?? book.author?.name, '');
        const editionCount = seriesMeta.editionCount || 1;
        const prog = progressMap[book.id];
        const pageCount = Number(book.page_count || 0);
        const meta = editionCount > 1
          ? `${formatNumber(editionCount)} vols`
          : prog?.lastPage
            ? `${dict.page} ${formatNumber(prog.lastPage)}`
            : pageCount > 0 && pageCount !== 100 && pageCount !== 120
              ? `${formatNumber(pageCount)} ${dict.pages}`
              : '';
        return {
          id: book.id,
          anchorId: `book:${book.id}`,
          number: idx + 1,
          primaryTitle: title,
          secondaryTitle: [author, editionCount > 1 ? `${formatNumber(editionCount)} volumes` : '', book.language].filter(Boolean).join(' · '),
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
          selectorSlot={
            <span
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--paper-ink)',
                whiteSpace: 'nowrap',
                fontFamily: UI_CHROME_FONT,
              }}
            >
              {dict.books}
            </span>
          }
          searchQuery={query}
          onSearchChange={setQuery}
          searchPlaceholder={dict.searchBooksPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="books-index-frame"
        className="tquran-scroll-lane"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 36px',
          boxSizing: 'border-box',
          fontFamily: UI_CHROME_FONT,
        }}
      >
        <div
          style={{
            maxWidth: 1160,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--paper-ink)',
              }}
            >
              {subject === 'All' ? dict.books : `${dict.books} · ${subject}`}
            </h1>
            <span
              data-testid="books-index-count"
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--paper-ink-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatCountLabel(displayedBooks.length, 'book', 'books')}
            </span>
          </div>

          {/* Borderless Category + Language Filter Pills */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              role="tablist"
              aria-label={dict.books}
              className="encore-no-scrollbar"
              style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', paddingBottom: 2 }}
            >
              {SUBJECT_FILTERS.map((item) => {
                const active = subject === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`books-subject-pill-${item.toLowerCase()}`}
                    onClick={() => setSubject(item)}
                    style={{
                      flexShrink: 0,
                      minHeight: 40,
                      paddingInline: 14,
                      paddingBlock: 6,
                      display: 'inline-flex',
                      alignItems: 'center',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: active
                        ? 'var(--paper-accent)'
                        : 'var(--paper-surface)',
                      color: active
                        ? 'var(--paper-on-accent)'
                        : 'var(--paper-ink)',
                      fontSize: 13,
                      fontWeight: active ? 600 : 500,
                      cursor: 'pointer',
                      fontFamily: UI_CHROME_FONT,
                      whiteSpace: 'nowrap',
                      transition: 'background-color 120ms ease, color 120ms ease',
                    }}
                  >
                    {item === 'All' ? dict.allCategories : item}
                  </button>
                );
              })}
            </div>

            <div
              role="tablist"
              aria-label="Book language"
              className="encore-no-scrollbar"
              style={{ display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto' }}
            >
              {LANGUAGE_FILTERS.map((lf) => {
                const active = langFilter === lf.value;
                return (
                  <button
                    key={lf.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`books-lang-pill-${lf.value.toLowerCase()}`}
                    onClick={() => setLangFilter(lf.value)}
                    style={{
                      flexShrink: 0,
                      minHeight: 36,
                      paddingInline: 12,
                      display: 'inline-flex',
                      alignItems: 'center',
                      borderRadius: 9999,
                      border: active
                        ? '1px solid var(--paper-accent)'
                        : '1px solid var(--paper-border-secondary)',
                      backgroundColor: active ? 'var(--paper-highlight)' : 'transparent',
                      color: active ? 'var(--paper-ink)' : 'var(--paper-ink-muted)',
                      fontSize: 12,
                      fontWeight: active ? 600 : 500,
                      cursor: 'pointer',
                      fontFamily: UI_CHROME_FONT,
                      letterSpacing: lf.lang === 'ur' ? 0 : undefined,
                      whiteSpace: 'nowrap',
                      transition: 'background-color 120ms ease, color 120ms ease',
                    }}
                  >
                    {lf.label}
                  </button>
                );
              })}
            </div>
          </div>

          {wrappedEntries.length === 0 ? (
            <div
              data-testid="books-index-empty"
              style={{
                padding: '64px 0',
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
            <div
              data-testid="books-index-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(148px, 100%), 1fr))',
                gap: 16,
                alignContent: 'start',
              }}
            >
              {wrappedEntries.map((entry) => {
                const book = entry.data as Book & { seriesTitle?: string; displayAuthor?: string; editionCount?: number; volumes?: Book[] };
                const targetUrl = resolveBookReaderUrl(book.id, fromTadabburHub);
                const volumes = Array.isArray(book.volumes) ? book.volumes : [book];
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="taffarus-hover-card"
                    data-testid={`books-index-item-${book.id}`}
                    onClick={() => {
                      if (volumes.length > 1) {
                        setSelectedSeries({
                          title: entry.primaryTitle,
                          author: normalizeAuthorName(book.displayAuthor ?? book.author?.name, ''),
                          volumes,
                        });
                      } else {
                        onOpenBook(book, targetUrl);
                      }
                    }}
                    style={{
                      width: '100%',
                      padding: 10,
                      borderRadius: 12,
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'var(--taffarus-text-primary, var(--paper-ink))',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: 10,
                      textAlign: 'start',
                      fontFamily: 'inherit',
                      transition: 'background-color 180ms ease, transform 180ms ease',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '2 / 3',
                        borderRadius: 8,
                        overflow: 'hidden',
                        boxShadow: '0 10px 24px rgba(0,0,0,0.42)',
                        backgroundColor: 'var(--paper-surface)',
                      }}
                    >
                      <SmartArtwork
                        variant="book"
                        seedId={book.id}
                        uri={book.cover_url}
                        title={entry.primaryTitle}
                        subtitle={book.author?.name}
                        subject={book.category}
                        size={180}
                        fill
                        borderRadius={8}
                      />
                    </div>
                    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div
                        dir="auto"
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          lineHeight: 1.4,
                          letterSpacing: 0,
                          fontFamily: UI_CHROME_FONT,
                          color: 'var(--paper-ink)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {entry.primaryTitle}
                      </div>
                      {entry.secondaryTitle ? (
                        <div
                          dir="auto"
                          style={{
                            fontSize: 12,
                            lineHeight: 1.4,
                            letterSpacing: 0,
                            fontFamily: UI_CHROME_FONT,
                            color: 'var(--paper-ink-muted)',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {entry.secondaryTitle}
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selectedSeries ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedSeries.title}
          onClick={() => setSelectedSeries(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSelectedSeries(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              maxHeight: '76vh',
              borderRadius: 12,
              backgroundColor: 'var(--paper-surface)',
              border: '1px solid var(--paper-border)',
              color: 'var(--paper-ink)',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflow: 'hidden',
              fontFamily: UI_CHROME_FONT,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div dir="auto" style={{ fontSize: 16, fontWeight: 600, color: 'var(--paper-ink)' }}>
                  {selectedSeries.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--paper-ink-muted)', marginTop: 2 }}>
                  {[selectedSeries.author, `${formatNumber(selectedSeries.volumes.length)} volumes`].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close volumes"
                onClick={() => setSelectedSeries(null)}
                style={{
                  minWidth: 32,
                  height: 32,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border)',
                  backgroundColor: 'transparent',
                  color: 'var(--paper-ink)',
                  cursor: 'pointer',
                  fontSize: 16,
                }}
              >
                ×
              </button>
            </div>
            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {selectedSeries.volumes.map((vol) => {
                const volLabel = extractBookVolumeLabel(vol.title) || normalizeBookTitle(vol.title, 'Edition');
                const fullLabel = normalizeBookTitle(vol.title, volLabel);
                const volUrl = resolveBookReaderUrl(vol.id, fromTadabburHub);
                return (
                  <button
                    key={vol.id}
                    type="button"
                    onClick={() => {
                      setSelectedSeries(null);
                      onOpenBook(vol, volUrl);
                    }}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--paper-border)',
                      backgroundColor: 'transparent',
                      color: 'var(--paper-ink)',
                      textAlign: 'start',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontFamily: UI_CHROME_FONT,
                    }}
                  >
                    <span dir="auto" style={{ fontSize: 14, fontWeight: 500, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {volLabel}
                    </span>
                    {fullLabel !== volLabel ? (
                      <span dir="auto" style={{ fontSize: 12, color: 'var(--paper-ink-muted)', flexShrink: 0, maxWidth: '52%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {fullLabel}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </ClassicalBookShell>
  );
};
