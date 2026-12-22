import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, isRtlText } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { Book } from '../types/catalog';
import {
  getAllBookProgress,
  getOfflineBook,
  saveBookProgress,
} from '../services/bookStorage';
import { ShareCardModal } from '../components/ShareCardModal';
import { NativePdfView } from '../components/NativePdfView';
import { normalizeAuthorName, normalizeBookTitle } from '../utils/catalogHygiene';
import { LAWAIH_TOKENS, THEME_PALETTES } from '../theme/tokens';
import { saveUnifiedReadingPosition } from '../modules/tadabbur/progress/unifiedReadingProgress';
import { vaultStore } from '../features/vault/VaultStore';
import { ClassicalBookReaderScreen } from '../modules/tadabbur/books/ClassicalBookReaderScreen';

interface BookReaderScreenProps {
  book: Book;
  onBack: () => void;
}

type ReaderTheme = 'dark' | 'sepia' | 'light';

export const BookReaderScreen: React.FC<BookReaderScreenProps> = ({
  book,
  onBack,
}) => {
  if (Platform.OS === 'web') {
    return (
      <ClassicalBookReaderScreen
        book={book}
        fromTadabburHub={false}
        onBack={onBack}
      />
    );
  }

  return <BookReaderScreenNative book={book} onBack={onBack} />;
};

const BookReaderScreenNative: React.FC<BookReaderScreenProps> = ({
  book,
  onBack,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    catalog,
    playTrack,
    offlineBooks,
    bookDownloadProgress,
    startBookDownload,
    isCollectionItemSaved,
    toggleSaveCollectionItem,
    showToast,
  } = useLawaih();

  const getKnownPageCount = (pc?: number | null): number | null => {
    const n = Number(pc || 0);
    if (!Number.isFinite(n) || n <= 0 || n === 100 || n === 120) return null;
    return n;
  };

  const displayTitle = normalizeBookTitle(book.title, 'Sunni Manuscript');
  const displayAuthor = normalizeAuthorName(book.author?.name, 'Verified Sunni Scholar');

  const [theme, setTheme] = useState<ReaderTheme>('dark');
  const [zoom, setZoom] = useState<number>(1);
  const [sourceUri, setSourceUri] = useState<string>(book.pdf_url);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number | null>(() => getKnownPageCount(book.page_count));
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [showBookmarks, setShowBookmarks] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [editingPage, setEditingPage] = useState<boolean>(false);
  const [pageInput, setPageInput] = useState<string>('1');
  const [confirmLargeDownload, setConfirmLargeDownload] = useState<boolean>(false);

  const isOffline = offlineBooks.some((d) => d.bookId === book.id);
  const dlProgress = bookDownloadProgress[book.id];

  const companionTrack = book.related_track_id
    ? catalog?.tracks.find((t) => t.id === book.related_track_id)
    : null;

  useEffect(() => {
    let mounted = true;
    setSourceUri(book.pdf_url);
    setCurrentPage(1);
    setTotalPages(getKnownPageCount(book.page_count));
    setBookmarks([]);
    setShowBookmarks(false);
    setEditingPage(false);
    Promise.all([getOfflineBook(book.id), getAllBookProgress()]).then(
      ([offline, allProgress]) => {
        if (!mounted) return;
        if (offline?.localUri) {
          setSourceUri(offline.localUri);
        }
        const saved = allProgress[book.id];
        if (saved) {
          setCurrentPage(saved.lastPage || 1);
          const savedTotal = getKnownPageCount(saved.totalPages) ?? getKnownPageCount(book.page_count);
          if (savedTotal) setTotalPages(savedTotal);
          setBookmarks(saved.bookmarks || []);
        }
      }
    );
    return () => {
      mounted = false;
    };
  }, [book.id, book.pdf_url, book.page_count]);

  const persistProgress = (page: number, total: number | null, marks: number[]) => {
    const now = Date.now();
    saveBookProgress({
      bookId: book.id,
      lastPage: page,
      totalPages: total || 0,
      bookmarks: marks,
      updatedAt: now,
    }).catch(() => {});
    saveUnifiedReadingPosition({
      module: 'books',
      title: displayTitle,
      subtitle: total ? `Page ${page} / ${total}` : `Page ${page}`,
      route: `/book/${encodeURIComponent(book.id)}`,
      pageNumber: page,
      itemId: book.id,
      updatedAt: now,
    });
    vaultStore.upsertVaultItem('book_page', `${book.id}:last`, 'last_read', {
      title: displayTitle,
      subtitle: total ? `Page ${page} / ${total}` : `Page ${page}`,
      thumbnail_url: book.cover_url || undefined,
      deep_link: `/book/${encodeURIComponent(book.id)}?page=${page}`,
      page_number: page,
    });
  };

  const goToPage = (nextPage: number) => {
    if (!totalPages || totalPages <= 0) return;
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    persistProgress(clamped, totalPages, bookmarks);
  };

  const toggleBookmark = () => {
    const exists = bookmarks.includes(currentPage);
    const next = exists
      ? bookmarks.filter((p) => p !== currentPage)
      : [...bookmarks, currentPage].sort((a, b) => a - b);
    setBookmarks(next);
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
    showToast(exists ? `Removed bookmark on page ${currentPage}` : `Bookmarked page ${currentPage}`);
  };

  const handleCopyBookLink = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const url = `${window.location.origin}/book/${encodeURIComponent(book.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: book.title,
          text: `${book.title} — ${book.author?.name || 'Taffarus Sunni Kutub'}`,
          url,
        });
        return;
      }
    } catch {
      // Fall through to clipboard
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url).catch(() => {});
      showToast('Book link copied');
    }
  };

  const commitPageJump = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      goToPage(parsed);
    }
    setEditingPage(false);
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPage(currentPage - 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100));
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleBookmark();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, totalPages, bookmarks]);

  const isBookmarked = bookmarks.includes(currentPage);

  const bgSurface =
    theme === 'dark' ? THEME_PALETTES.dark.bgBase : theme === 'sepia' ? '#ECECEC' : '#F5F5F5';
  const fgColor = theme === 'dark' ? THEME_PALETTES.dark.textPrimary : THEME_PALETTES.light.textPrimary;
  const mutedColor = theme === 'dark' ? THEME_PALETTES.dark.textSecondary : '#555555';

  if (Platform.OS === 'web') {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: bgSurface,
        }}
      >
        {/* 56px Top Bar */}
        <div
          style={{
            height: 56,
            padding: isDesktop ? '0 16px' : '0 10px',
            borderBottom: `1px solid ${
              theme === 'dark' ? ENCORE.borderSubtle : 'rgba(0,0,0,0.1)'
            }`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexShrink: 0,
            backgroundColor: theme === 'dark' ? THEME_PALETTES.dark.bgEditorial : bgSurface,
          }}
        >
          {/* Left: Back + Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <button
              type="button"
              aria-label="Back to books"
              onClick={onBack}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: 'none',
                backgroundColor:
                  theme === 'dark' ? THEME_PALETTES.dark.bgElevated : 'rgba(0,0,0,0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Ionicons name="arrow-back" size={18} color={fgColor} />
            </button>

            <div style={{ minWidth: 0 }}>
              <div
                dir="auto"
                lang={isRtlText(displayTitle) ? 'ur' : 'en'}
                style={{
                  color: fgColor,
                  fontSize: 16,
                  fontWeight: 600,
                  lineHeight: isRtlText(displayTitle) ? 1.45 : 1.25,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {displayTitle}
              </div>
              <div
                style={{
                  color: mutedColor,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {displayAuthor}
              </div>
            </div>
          </div>

          {/* Center: Page 1/120 + Zoom - 100% + */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                backgroundColor:
                  theme === 'dark' ? THEME_PALETTES.dark.bgElevated : 'rgba(0,0,0,0.07)',
                borderRadius: 6,
                padding: '2px 6px',
              }}
            >
              <button
                type="button"
                aria-label="Previous page"
                disabled={!totalPages || currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 4,
                  cursor: !totalPages || currentPage <= 1 ? 'default' : 'pointer',
                  opacity: !totalPages || currentPage <= 1 ? 0.4 : 1,
                  display: 'flex',
                }}
              >
                <Ionicons name="chevron-back" size={14} color={fgColor} />
              </button>
              {!totalPages ? (
                <span
                  aria-label="Loading page count"
                  className="encore-skeleton"
                  style={{
                    display: 'inline-block',
                    width: 54,
                    height: 16,
                    borderRadius: 9999,
                    margin: '2px 4px',
                  }}
                />
              ) : editingPage ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitPageJump();
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                >
                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    autoFocus
                    aria-label="Jump to page number"
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    onBlur={commitPageJump}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingPage(false);
                      }
                    }}
                    style={{
                      width: 48,
                      height: 22,
                      borderRadius: 4,
                      border: `1px solid ${ENCORE.accentGreen}`,
                      backgroundColor: theme === 'dark' ? THEME_PALETTES.dark.bgBase : '#FFFFFF',
                      color: fgColor,
                      fontSize: 12,
                      fontWeight: 600,
                      textAlign: 'center',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  />
                  <span style={{ color: mutedColor, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                    /{totalPages}
                  </span>
                </form>
              ) : (
                <button
                  type="button"
                  title="Jump to page"
                  aria-label={`Page ${currentPage} of ${totalPages}. Jump to page.`}
                  onClick={() => {
                    setPageInput(String(currentPage));
                    setEditingPage(true);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: fgColor,
                    fontSize: 13,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    padding: '2px 6px',
                    cursor: 'pointer',
                  }}
                >
                  {currentPage}/{totalPages}
                </button>
              )}
              <button
                type="button"
                aria-label="Next page"
                disabled={!totalPages || currentPage >= totalPages}
                onClick={() => goToPage(currentPage + 1)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 4,
                  cursor: !totalPages || currentPage >= totalPages ? 'default' : 'pointer',
                  opacity: !totalPages || currentPage >= totalPages ? 0.4 : 1,
                  display: 'flex',
                }}
              >
                <Ionicons name="chevron-forward" size={14} color={fgColor} />
              </button>
            </div>

            {isDesktop ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor:
                    theme === 'dark' ? THEME_PALETTES.dark.bgElevated : 'rgba(0,0,0,0.07)',
                  borderRadius: 6,
                  padding: '2px 8px',
                }}
              >
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: fgColor,
                    fontSize: 16,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 4px',
                  }}
                >
                  −
                </button>
                <span
                  style={{
                    color: fgColor,
                    fontSize: 12,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 38,
                    textAlign: 'center',
                  }}
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: fgColor,
                    fontSize: 16,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 4px',
                  }}
                >
                  +
                </button>
              </div>
            ) : null}
          </div>

          {/* Right: Dark/Sepia/Light + Bookmark + Companion Dars + Download */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {isDesktop ? (
              <div style={{ display: 'inline-flex', gap: 4 }}>
                {(['dark', 'sepia', 'light'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTheme(mode)}
                    style={{
                      height: 28,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor:
                        theme === mode
                          ? ENCORE.accentGreen
                          : theme === 'dark'
                          ? THEME_PALETTES.dark.bgCharcoal
                          : 'rgba(0,0,0,0.08)',
                      color: theme === mode ? LAWAIH_TOKENS.bgVoid : fgColor,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textTransform: 'capitalize',
                    }}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                aria-label="Cycle theme"
                onClick={() =>
                  setTheme((t) => (t === 'dark' ? 'sepia' : t === 'sepia' ? 'light' : 'dark'))
                }
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="contrast-outline" size={19} color={fgColor} />
              </button>
            )}

            {companionTrack ? (
              <button
                type="button"
                title="Play Companion Audio Dars"
                onClick={() => playTrack(companionTrack, [companionTrack])}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: ENCORE.accentGreen,
                  color: LAWAIH_TOKENS.bgVoid,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Ionicons name="headset" size={13} color={LAWAIH_TOKENS.bgVoid} />
                {isDesktop ? <span>Dars</span> : null}
              </button>
            ) : null}

            {bookmarks.length > 0 ? (
              <button
                type="button"
                aria-label={`${showBookmarks ? 'Hide' : 'Show'} ${bookmarks.length} bookmarks`}
                onClick={() => setShowBookmarks((s) => !s)}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: showBookmarks
                    ? ENCORE.accentGreen
                    : theme === 'dark'
                    ? THEME_PALETTES.dark.bgCharcoal
                    : 'rgba(0,0,0,0.08)',
                  color: showBookmarks ? LAWAIH_TOKENS.bgVoid : fgColor,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <Ionicons aria-hidden={true}
                  name="bookmarks-outline"
                  size={13}
                  color={showBookmarks ? LAWAIH_TOKENS.bgVoid : fgColor}
                />
                <span>{bookmarks.length}</span>
              </button>
            ) : null}

            <button
              type="button"
              title="Bookmark current page (B)"
              aria-label={isBookmarked ? 'Remove page bookmark' : 'Bookmark page'}
              onClick={toggleBookmark}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Ionicons
                name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={19}
                color={isBookmarked ? ENCORE.accentGreen : fgColor}
              />
            </button>

            <button
              type="button"
              title={
                isCollectionItemSaved('saved_book', 'book', book.id)
                  ? 'Remove from saved books'
                  : 'Save book to library'
              }
              aria-label={
                isCollectionItemSaved('saved_book', 'book', book.id)
                  ? 'Remove from saved books'
                  : 'Save book to library'
              }
              onClick={() => {
                toggleSaveCollectionItem('saved_book', 'book', book.id, {
                  title: displayTitle,
                  cover_url: book.cover_url,
                  author_name: displayAuthor,
                });
              }}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: isCollectionItemSaved('saved_book', 'book', book.id)
                  ? LAWAIH_TOKENS.accentPrimaryHover
                  : ENCORE.textSecondary,
              }}
            >
              <Ionicons
                name={
                  isCollectionItemSaved('saved_book', 'book', book.id)
                    ? 'library'
                    : 'library-outline'
                }
                size={18}
                color={
                  isCollectionItemSaved('saved_book', 'book', book.id)
                    ? LAWAIH_TOKENS.accentPrimaryHover
                    : ENCORE.textSecondary
                }
              />
            </button>

            <button
              type="button"
              title="Copy or share book link"
              aria-label="Share book link"
              onClick={handleCopyBookLink}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Ionicons name="link-outline" size={19} color={fgColor} />
            </button>

            <button
              type="button"
              title="Create quote card"
              aria-label="Share quote card"
              onClick={() => setShowShareModal(true)}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Ionicons name="share-outline" size={19} color={fgColor} />
            </button>

            <button
              type="button"
              aria-label="Save PDF offline"
              onClick={() => {
                if (!isOffline && (book.file_size_mb || 0) >= 20 && !confirmLargeDownload) {
                  setConfirmLargeDownload(true);
                  return;
                }
                setConfirmLargeDownload(false);
                startBookDownload(book)
                  .then(() => showToast('Book saved for offline reading'))
                  .catch(() => showToast('Could not save PDF offline right now'));
              }}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {typeof dlProgress === 'number' ? (
                <ActivityIndicator size="small" color={ENCORE.accentGreen} />
              ) : (
                <Ionicons
                  name={isOffline ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                  size={20}
                  color={isOffline ? ENCORE.accentGreen : fgColor}
                />
              )}
            </button>
          </div>
        </div>

        {/* Large Offline PDF Confirmation Strip (>= 20 MB) */}
        {confirmLargeDownload ? (
          <div
            style={{
              padding: '8px 16px',
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              borderBottom: `1px solid ${ENCORE.borderSubtle}`,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexShrink: 0,
            }}
          >
            <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13 }}>
              This volume is ~{Math.round(book.file_size_mb)} MB. Save full PDF for offline reading?
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setConfirmLargeDownload(false);
                  startBookDownload(book)
                    .then(() => showToast('Book saved for offline reading'))
                    .catch(() => showToast('Could not save PDF offline right now'));
                }}
                style={{
                  height: 28,
                  padding: '0 12px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: ENCORE.accentGreen,
                  color: LAWAIH_TOKENS.bgVoid,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Download ({Math.round(book.file_size_mb)} MB)
              </button>
              <button
                type="button"
                onClick={() => setConfirmLargeDownload(false)}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {/* Optional Bookmark Jump Strip */}
        {bookmarks.length > 0 && showBookmarks ? (
          <div
            style={{
              padding: '6px 16px',
              backgroundColor: ENCORE.bgElevated,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              overflowX: 'auto',
              flexShrink: 0,
            }}
          >
            <span style={{ color: ENCORE.textSecondary, fontSize: 12, fontWeight: 600 }}>
              Bookmarks:
            </span>
            {bookmarks.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => goToPage(p)}
                style={{
                  padding: '2px 10px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: p === currentPage ? ENCORE.accentGreen : ENCORE.bgChip,
                  color: p === currentPage ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                p.{p}
              </button>
            ))}
          </div>
        ) : null}

        {/* Centered PDF Canvas */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            padding: isDesktop ? 16 : 8,
            display: 'flex',
            flexDirection: 'column',
            paddingBottom: isDesktop ? 16 : 120,
          }}
        >
          <NativePdfView
            uri={sourceUri}
            page={currentPage}
            theme={theme}
            zoom={zoom}
            title={displayTitle}
            onLoadComplete={(num) => {
              setTotalPages(num);
              persistProgress(currentPage, num, bookmarks);
            }}
            onPageChanged={(p, num) => {
              setCurrentPage(p);
              setTotalPages(num);
              persistProgress(p, num, bookmarks);
            }}
          />
        </div>

        <ShareCardModal
          visible={showShareModal}
          quoteText={book.description || `${displayTitle} — Page ${currentPage}`}
          attribution={`${displayTitle} — ${displayAuthor}`}
          onClose={() => setShowShareModal(false)}
        />
      </div>
    );
  }

  return (
    <View style={[styles.nativeRoot, { backgroundColor: bgSurface }]}>
      <View style={styles.nativeBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={styles.nativeBtn}
        >
          <Ionicons name="arrow-back" size={22} color={fgColor} />
        </TouchableOpacity>
        <Text style={[styles.nativeTitle, { color: fgColor }]} numberOfLines={1}>
          {book.title}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
          onPress={toggleBookmark}
          style={styles.nativeBtn}
        >
          <Ionicons
            name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
            size={20}
            color={isBookmarked ? ENCORE.accentGreen : fgColor}
          />
        </TouchableOpacity>
      </View>
      <NativePdfView
        uri={sourceUri}
        page={currentPage}
        theme={theme}
        zoom={zoom}
        title={book.title}
        onLoadComplete={(num) => setTotalPages(num)}
        onPageChanged={(p, num) => {
          setCurrentPage(p);
          setTotalPages(num);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
  },
  nativeBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  nativeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
});
