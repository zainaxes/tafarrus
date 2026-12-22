/**
 * Taffarus Tadabbur — Classical Book Reader Screen (Phase 5)
 *
 * Wraps the existing PDF/document renderer (`NativePdfView`) inside the Universal
 * Classical Reader Engine (`ClassicalBookShell` + `OrnamentalBookFrame`):
 *  - Strict single-row `ClassicalReaderTopBar`:
 *      1. Back (to Classical Books Index)
 *      2. Table of Contents / Bookmarks Dropdown
 *      3. `Bookmark` toggle (persisted via `saveBookProgress`)
 *      4. `- A +` Zoom scale pill (mapped to zoom 0.75..1.6) + 3-dot Paper Theme Switcher
 *  - Document canvas strictly scaled inside `OrnamentalBookFrame` with zero border clipping
 *  - `ClassicalBottomPaginationBar` synced 1-to-1 with `currentPage` / `totalPages` +
 *    tap-to-jump + keyboard/swipe navigation
 *  - Silent Continue Reading sync (`saveUnifiedReadingPosition({ module: 'books', ... })` +
 *    `saveBookProgress`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LAWAIH_TOKENS } from '../../../theme/tokens';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { NativePdfView } from '../../../components/NativePdfView';
import {
  getAllBookProgress,
  getOfflineBook,
  saveBookProgress,
} from '../../../services/bookStorage';
import type { Book } from '../../../types/catalog';
import { normalizeAuthorName, normalizeBookTitle } from '../../../utils/catalogHygiene';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalReaderTopBar,
  FullScreenExpandIcon,
  FullScreenReaderShell,
  OrnamentalBookFrame,
  useBookPageGestures,
  useReaderTheme,
  type FontScaleStep,
  type ReaderToggleControl,
} from '../classical-engine';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';
import { vaultStore } from '../../../features/vault/VaultStore';
import { SaveForOfflineButton } from '../../../features/offline/SaveForOfflineButton';

export interface ClassicalBookReaderScreenProps {
  book: Book;
  fromTadabburHub?: boolean;
  onBack: () => void;
}

const ZOOM_BY_STEP: Record<FontScaleStep, number> = {
  0: 0.75,
  1: 0.88,
  2: 1.0,
  3: 1.15,
  4: 1.3,
  5: 1.45,
  6: 1.6,
};

function getKnownPageCount(pc?: number | null): number | null {
  const n = Number(pc || 0);
  if (!Number.isFinite(n) || n <= 0 || n === 100 || n === 120) return null;
  return n;
}

export const ClassicalBookReaderScreen: React.FC<ClassicalBookReaderScreenProps> = ({
  book,
  fromTadabburHub = false,
  onBack,
}) => {
  const { dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();

  const displayTitle = normalizeBookTitle(book.title, 'Sunni Manuscript');
  const displayAuthor = normalizeAuthorName(book.author?.name, 'Verified Sunni Scholar');

  const [zoomStep, setZoomStep] = useState<FontScaleStep>(2);
  const [sourceUri, setSourceUri] = useState<string>(book.pdf_url);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(() => getKnownPageCount(book.page_count) ?? 1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [tocMenuOpen, setTocMenuOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<'page' | 'width'>('page');
  const tocMenuRef = useRef<HTMLDivElement | null>(null);
  const viewportScrollRef = useRef<HTMLDivElement | null>(null);

  // Keyboard `F` shortcut toggles distraction-free Full-Screen reading mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Save & restore scroll position per book
  useEffect(() => {
    const el = viewportScrollRef.current;
    if (!el || typeof window === 'undefined') return;
    const scrollKey = `taffarus_book_scroll_${book.id}`;
    try {
      const savedY = Number(window.localStorage.getItem(scrollKey) || '0');
      if (savedY > 0) el.scrollTop = savedY;
    } catch {
      // ignore storage errors
    }
    const onScroll = () => {
      try {
        window.localStorage.setItem(scrollKey, String(Math.round(el.scrollTop)));
      } catch {
        // ignore storage errors
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [book.id, currentPage]);

  useEffect(() => {
    let mounted = true;
    setSourceUri(book.pdf_url);
    setCurrentPage(1);
    setTotalPages(getKnownPageCount(book.page_count) ?? 1);
    setBookmarks([]);
    setTocMenuOpen(false);

    Promise.all([getOfflineBook(book.id), getAllBookProgress()])
      .then(([offline, allProgress]) => {
        if (!mounted) return;
        if (offline?.localUri) {
          setSourceUri(offline.localUri);
        }
        const saved = allProgress[book.id];
        const urlPage =
          typeof window !== 'undefined'
            ? Number(new URLSearchParams(window.location.search).get('page') || 0)
            : 0;
        const targetPage =
          Number.isFinite(urlPage) && urlPage >= 1
            ? Math.floor(urlPage)
            : Math.max(1, saved?.lastPage || 1);
        setCurrentPage(targetPage);
        if (saved) {
          const savedTotal =
            getKnownPageCount(saved.totalPages) ?? getKnownPageCount(book.page_count);
          if (savedTotal) setTotalPages(savedTotal);
          setBookmarks(saved.bookmarks || []);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [book.id, book.pdf_url, book.page_count]);

  useEffect(() => {
    if (!tocMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (tocMenuRef.current && !tocMenuRef.current.contains(ev.target as Node)) {
        setTocMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [tocMenuOpen]);

  const persistProgress = useCallback(
    (page: number, total: number, marks: number[]) => {
      const now = Date.now();
      saveBookProgress({
        bookId: book.id,
        lastPage: page,
        totalPages: total,
        bookmarks: marks,
        updatedAt: now,
      }).catch(() => {});
      saveUnifiedReadingPosition({
        module: 'books',
        title: displayTitle,
        subtitle:
          total > 1
            ? `${dict.page} ${formatNumber(page)} / ${formatNumber(total)}`
            : `${dict.page} ${formatNumber(page)}`,
        route: fromTadabburHub
          ? `/tadabbur/books/${encodeURIComponent(book.id)}`
          : `/book/${encodeURIComponent(book.id)}`,
        pageNumber: page,
        itemId: book.id,
        updatedAt: now,
      });
      vaultStore.upsertVaultItem('book_page', `${book.id}:last`, 'last_read', {
        title: displayTitle,
        subtitle: total > 1 ? `Page ${page} / ${total}` : `Page ${page}`,
        thumbnail_url: book.cover_url || undefined,
        deep_link: `/book/${encodeURIComponent(book.id)}?page=${page}`,
        page_number: page,
      });
    },
    [book.id, displayTitle, dict.page, formatNumber, fromTadabburHub]
  );

  // Save initial position on open
  useEffect(() => {
    persistProgress(currentPage, totalPages, bookmarks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(Math.max(1, totalPages), Math.round(nextPage)));
      setCurrentPage(clamped);
      persistProgress(clamped, totalPages, bookmarks);
    },
    [totalPages, bookmarks, persistProgress]
  );

  const handleNextPage = useCallback(() => {
    goToPage(currentPage + 1);
  }, [currentPage, goToPage]);

  const handlePrevPage = useCallback(() => {
    goToPage(currentPage - 1);
  }, [currentPage, goToPage]);

  const handleToggleBookmark = useCallback(() => {
    setBookmarks((prev) => {
      const exists = prev.includes(currentPage);
      const next = exists
        ? prev.filter((p) => p !== currentPage)
        : [...prev, currentPage].sort((a, b) => a - b);
      persistProgress(currentPage, totalPages, next);
      if (exists) {
        vaultStore.removeVaultItem('book_page', `${book.id}:p:${currentPage}`, 'bookmark');
      } else {
        vaultStore.upsertVaultItem('book_page', `${book.id}:p:${currentPage}`, 'bookmark', {
          title: displayTitle,
          subtitle: `Page ${currentPage}`,
          thumbnail_url: book.cover_url || undefined,
          deep_link: `/book/${encodeURIComponent(book.id)}?page=${currentPage}`,
          page_number: currentPage,
        });
      }
      return next;
    });
  }, [currentPage, totalPages, persistProgress, book.id, book.cover_url, displayTitle]);

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const isBookmarked = bookmarks.includes(currentPage);
  const toggles = useMemo<ReaderToggleControl[]>(
    () => [
      {
        id: 'bookmark',
        label: dict.bookmark,
        active: isBookmarked,
        onToggle: handleToggleBookmark,
        testId: 'books-reader-bookmark-toggle',
      },
    ],
    [dict.bookmark, isBookmarked, handleToggleBookmark]
  );

  const pdfTheme: 'dark' | 'sepia' | 'light' =
    paperTheme === 'ivory' ? 'light' : paperTheme === 'sepia' ? 'sepia' : 'dark';

  const quickJumpTargets = useMemo(() => {
    const targets: Array<{ label: string; page: number }> = [
      { label: `${dict.page} ${formatNumber(1)}`, page: 1 },
    ];
    if (totalPages > 4) {
      const mid = Math.max(2, Math.floor(totalPages / 2));
      targets.push({ label: `${dict.page} ${formatNumber(mid)}`, page: mid });
      targets.push({ label: `${dict.page} ${formatNumber(totalPages)}`, page: totalPages });
    }
    return targets;
  }, [totalPages, dict.page, formatNumber]);

  const contentsSelector = (
    <div ref={tocMenuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="books-toc-dropdown-trigger"
        aria-haspopup="menu"
        aria-expanded={tocMenuOpen}
        onClick={() => setTocMenuOpen((v) => !v)}
        style={{
          height: 34,
          maxWidth: '100%',
          paddingInline: 12,
          borderRadius: 6,
          border: tocMenuOpen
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
          {displayTitle}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {tocMenuOpen ? (
        <div
          role="menu"
          data-testid="books-toc-dropdown-menu"
          aria-label={dict.tableOfContents}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 270,
            maxWidth: 'min(270px, 85vw)',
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
            gap: 8,
          }}
        >
          <div style={{ paddingBottom: 8, borderBottom: '1px solid var(--paper-border-secondary)' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--paper-ink)' }}>
              {displayTitle}
            </div>
            <div style={{ fontSize: 11, color: 'var(--paper-ink-muted)', marginTop: 2 }}>
              {displayAuthor}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
              {dict.tableOfContents}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {quickJumpTargets.map((t) => (
                <button
                  key={t.page}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    goToPage(t.page);
                    setTocMenuOpen(false);
                  }}
                  style={{
                    width: '100%',
                    padding: '8px 8px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor:
                      t.page === currentPage ? 'var(--paper-highlight)' : 'transparent',
                    color: t.page === currentPage ? 'var(--paper-accent)' : 'var(--paper-ink)',
                    fontSize: 12,
                    fontWeight: t.page === currentPage ? 600 : 500,
                    textAlign: 'start',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
              {dict.bookmarks} ({formatNumber(bookmarks.length)})
            </div>
            {bookmarks.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--paper-ink-muted)', padding: '4px 8px' }}>
                —
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {bookmarks.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      goToPage(p);
                      setTocMenuOpen(false);
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 8px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor:
                        p === currentPage ? 'var(--paper-highlight)' : 'transparent',
                      color: p === currentPage ? 'var(--paper-accent)' : 'var(--paper-ink)',
                      fontSize: 12,
                      fontWeight: 600,
                      textAlign: 'start',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                    }}
                  >
                    {dict.page} {formatNumber(p)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );

  const fullScreenButton = (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {sourceUri ? (
        <SaveForOfflineButton
          compact
          target={{
            id: `book:${book.id}`,
            kind: 'book',
            title: displayTitle,
            url: sourceUri,
          }}
        />
      ) : null}
      <button
        type="button"
        data-testid="books-fullscreen-toggle"
        aria-label="Full screen reading mode (F)"
        title="Full screen (F)"
        onClick={() => setIsFullScreen(true)}
        style={{
          width: 34,
          height: 34,
          borderRadius: 9999,
          border: 'none',
          backgroundColor: 'var(--taffarus-bg-elevated, #1F1F1F)',
          color: 'var(--taffarus-text-primary, #FFFFFF)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <FullScreenExpandIcon size={15} />
      </button>
    </div>
  );

  const renderDocumentViewport = (fullScreenActive: boolean) => (
    <div
      ref={viewportScrollRef}
      data-testid="books-reader-document-viewport"
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        height: fullScreenActive ? 'calc(100dvh - 56px)' : '100%',
        maxWidth: fullScreenActive && fitMode === 'page' ? 960 : '100%',
        margin: fullScreenActive ? '0 auto' : undefined,
        overflow: 'auto',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {sourceUri ? (
        <NativePdfView
          uri={sourceUri}
          page={currentPage}
          theme={pdfTheme}
          zoom={ZOOM_BY_STEP[zoomStep]}
          fitModeOverride={fullScreenActive ? fitMode : undefined}
          hideInternalToolbar={fullScreenActive}
          title={displayTitle}
          onLoadComplete={(numPages) => {
            if (numPages > 0) {
              setTotalPages(numPages);
              persistProgress(currentPage, numPages, bookmarks);
            }
          }}
          onPageChanged={(pg, numPages) => {
            if (numPages > 0) setTotalPages(numPages);
            if (pg >= 1) {
              setCurrentPage(pg);
              persistProgress(pg, numPages || totalPages, bookmarks);
            }
          }}
        />
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: 24,
            textAlign: 'center',
            color: 'var(--paper-ink-muted)',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--paper-ink)' }}>
            {displayTitle}
          </div>
          <div style={{ fontSize: 13 }}>{displayAuthor}</div>
          {book.description ? (
            <p style={{ maxWidth: 520, fontSize: 13, lineHeight: 1.6, margin: 0 }}>
              {book.description}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );

  return (
    <>
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-books-reader"
      topBar={
        <ClassicalReaderTopBar
          onBack={onBack}
          backLabel={dict.back}
          sectionSelectorSlot={contentsSelector}
          toggles={toggles}
          endExtraSlot={fullScreenButton}
          onDecreaseFont={() => setZoomStep((s) => Math.max(0, s - 1) as FontScaleStep)}
          onIncreaseFont={() => setZoomStep((s) => Math.min(6, s + 1) as FontScaleStep)}
          canDecreaseFont={zoomStep > 0}
          canIncreaseFont={zoomStep < 6}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="books-reader-frame"
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {!isFullScreen ? renderDocumentViewport(false) : null}
      </div>
    </ClassicalBookShell>

    <FullScreenReaderShell
      active={isFullScreen}
      onExit={() => setIsFullScreen(false)}
      title={displayTitle}
      subtitle={`${displayAuthor} · ${dict.page} ${formatNumber(currentPage)}`}
      readingDirection={dir}
      currentPage={currentPage}
      totalPages={totalPages}
      onPrevPage={handlePrevPage}
      onNextPage={handleNextPage}
      onGoToPage={goToPage}
      paperTheme={paperTheme}
      onSelectPaperTheme={setPaperTheme}
      onDecreaseFont={() => setZoomStep((s) => Math.max(0, s - 1) as FontScaleStep)}
      onIncreaseFont={() => setZoomStep((s) => Math.min(6, s + 1) as FontScaleStep)}
      canDecreaseFont={zoomStep > 0}
      canIncreaseFont={zoomStep < 6}
      extraSettingsSlot={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--paper-ink-muted)', fontWeight: 500 }}>
            Page Fit
          </span>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setFitMode('page')}
              aria-pressed={fitMode === 'page'}
              style={{
                height: 28,
                paddingInline: 10,
                borderRadius: 6,
                border: fitMode === 'page' ? '1px solid var(--paper-accent)' : '1px solid var(--paper-border-secondary)',
                backgroundColor: fitMode === 'page' ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Fit Height
            </button>
            <button
              type="button"
              onClick={() => setFitMode('width')}
              aria-pressed={fitMode === 'width'}
              style={{
                height: 28,
                paddingInline: 10,
                borderRadius: 6,
                border: fitMode === 'width' ? '1px solid var(--paper-accent)' : '1px solid var(--paper-border-secondary)',
                backgroundColor: fitMode === 'width' ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Fit Width
            </button>
          </div>
        </div>
      }
    >
      {renderDocumentViewport(true)}
    </FullScreenReaderShell>
    </>
  );
};
