/**
 * Taffarus Tadabbur — Classical Ahadith Book Reader (Phase 4)
 *
 * Authentic printed-book Ahadith reading experience inside `ClassicalBookShell` +
 * `OrnamentalBookFrame`:
 *  - Strict single-row `ClassicalReaderTopBar` with ONLY:
 *      1. Back (to active book's canonical chapter index)
 *      2. Book & Chapter Dropdown (switch chapter OR jump to another Sihah Sittah book)
 *      3. Translation Toggle (persisted `localStorage` + silent Supabase `user_metadata.ahadith_show_translation`)
 *         — ZERO Tafseer toggle, ZERO Recite button!
 *      4. `- A +` Font Size Pill + 3-dot Paper Theme Switcher
 *  - Alternating Arabic Matn & toggleable localized translation (zero live AI translation)
 *  - Oversized Hadith splitting across pages with zero border clipping
 *  - On-demand Word Tap & Hadith Reference Tap `ClassicalContextPopover` active even when Translation is OFF
 *  - Silent Continue Reading sync (`saveUnifiedReadingPosition` + `saveContinueHadithAnchor`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HadithContext } from './HadithContext';
import { buildCanonicalPackId, HADITH_LANGUAGE_OPTIONS, isHadithI18nLang } from './hadithI18nService';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { creatorSupabase } from '../../../services/creatorService';
import {
  ClassicalBookShell,
  ClassicalBottomPaginationBar,
  ClassicalContextPopover,
  ClassicalPageTransition,
  ClassicalReaderTopBar,
  OrnamentalBookFrame,
  useBookPageGestures,
  useDynamicReaderPagination,
  useReaderFontScale,
  useReaderTheme,
  type ClassicalReaderItem,
  type PageNavAction,
  type PaginatedReaderEntry,
  type PopoverAnchorRect,
  type ReaderToggleControl,
} from '../classical-engine';
import {
  CANONICAL_HADITH_BOOKS,
  AHADITH_SHOW_TRANSLATION_KEY,
  getLocalizedHadithBookTitle,
  readBooleanPref,
  resolveCanonicalHadithBook,
  resolveHadithArabicWordGloss,
  writeBooleanPref,
  type ChapterWithRange,
} from '../phase4FlagshipLogic';
import {
  formatClassicalGradingLabel,
  formatHadithCopyText,
  type HadithEntry,
} from './types';
import type { HadithPackItem } from './hadithI18nService';
import {
  loadClassicalChapterEntries,
  loadClassicalHadithBook,
  resolveHadithAnchorTarget,
  resolveHadithTranslationForLanguage,
} from './hadithDataBridge';
import { useSavedHadiths } from '../vaults/useTadabburVaults';
import { saveContinueHadithAnchor } from '../vaults/continueProgressStore';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';
import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  writeLocalPrefTimestamp,
} from '../state/tadabburSyncLogic';

const hadithMetaExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

export interface ClassicalHadithReaderScreenProps {
  bookSlug: string;
  chapterId?: string;
  anchorHadithNumber?: string;
  onBackToBookIndex: (bookSlug: string) => void;
  onNavigateChapter: (bookSlug: string, chapterId: string) => void;
}

interface HadithRenderUnit {
  id: string;
  anchorId: string;
  entry: HadithEntry;
  partIndex: number;
  isFirstPart: boolean;
  arabicWords: string[];
  translationText?: string;
  narratorText?: string | null;
  isTranslationFallback?: boolean;
}

type HadithPopoverState =
  | {
      kind: 'word';
      anchorRect: PopoverAnchorRect;
      entry: HadithEntry;
      rawWord: string;
    }
  | {
      kind: 'hadith';
      anchorRect: PopoverAnchorRect;
      entry: HadithEntry;
    };

const ARABIC_BOOK_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

function getStorageSafe(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
}

export const ClassicalHadithReaderScreen: React.FC<ClassicalHadithReaderScreenProps> = ({
  bookSlug: initialBookSlug,
  chapterId: initialChapterId,
  anchorHadithNumber,
  onBackToBookIndex,
  onNavigateChapter,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const savedHadiths = useSavedHadiths();

  const [bookSlug, setBookSlug] = useState<string>(
    () => resolveCanonicalHadithBook(initialBookSlug).slug
  );
  const [chapterId, setChapterId] = useState<string>(initialChapterId || '');
  const [chaptersList, setChaptersList] = useState<ChapterWithRange[]>([]);
  const [activeChapter, setActiveChapter] = useState<ChapterWithRange | null>(null);
  const [chosenLanguage, setChosenLanguage] = useState('');
  const editionLanguage = isHadithI18nLang(chosenLanguage) ? chosenLanguage :
    isHadithI18nLang(language) && language !== 'ar' ? language : 'en';
  const [showSharh, setShowSharh] = useState(false);
  const [focusedEntry, setFocusedEntry] = useState('');
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const requestKey = JSON.stringify([bookSlug, chapterId, editionLanguage]);
  const [loaded, setLoaded] = useState<{ key: string; entries: HadithEntry[]; pack: Map<string, HadithPackItem> | null }>();
  const entries = useMemo(() => loaded?.key === requestKey ? loaded.entries : [], [requestKey, loaded]);
  const localizedPack = loaded?.key === requestKey ? loaded.pack : null;
  const [loading, setLoading] = useState<boolean>(true);

  const [showTranslation, setShowTranslation] = useState<boolean>(() =>
    readBooleanPref(getStorageSafe(), AHADITH_SHOW_TRANSLATION_KEY, true)
  );

  // Dual-mode Book & Chapter Dropdown state
  const [selectorOpen, setSelectorOpen] = useState<boolean>(false);
  const [selectorTab, setSelectorTab] = useState<'chapters' | 'books'>('chapters');
  const [chapterFilter, setChapterFilter] = useState<string>('');
  const selectorRef = useRef<HTMLDivElement | null>(null);

  const [popover, setPopover] = useState<HadithPopoverState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [turnDirection, setTurnDirection] = useState<PageNavAction>('next');

  const frameRef = useRef<HTMLDivElement | null>(null);
  const hasAuthSessionRef = useRef<boolean>(false);
  const pendingHadithAnchorRef = useRef<string | null>(anchorHadithNumber ?? null);

  // Sync external route props
  useEffect(() => {
    const resolvedBook = resolveCanonicalHadithBook(initialBookSlug).slug;
    setBookSlug(resolvedBook);
    pendingHadithAnchorRef.current = anchorHadithNumber ?? null;

    if (initialChapterId) {
      setChapterId(initialChapterId);
    } else if (anchorHadithNumber) {
      let active = true;
      setChapterId('');
      setLoading(true);
      setFailed(false);
      resolveHadithAnchorTarget(resolvedBook, anchorHadithNumber)
        .then(target => {
          if (active) setChapterId(target.chapterId);
        })
        .catch(() => {
          if (!active) return;
          setFailed(true);
          setLoading(false);
        });
      return () => { active = false; };
    }
  }, [initialBookSlug, initialChapterId, anchorHadithNumber, retry]);

  // Hydrate & reconcile translation toggle with Supabase user_metadata + cross-tab storage
  useEffect(() => {
    let active = true;

    const reconcileSession = (
      user: { user_metadata?: Record<string, unknown> | null } | null | undefined
    ) => {
      hasAuthSessionRef.current = Boolean(user);
      if (!user) return;
      const meta = (user.user_metadata ?? null) as Record<string, unknown> | null;
      const st = getStorageSafe();
      const localRaw = st?.getItem(AHADITH_SHOW_TRANSLATION_KEY) ?? null;
      const hasLocal =
        localRaw === 'true' || localRaw === 'false' || localRaw === '1' || localRaw === '0';
      const localVal = hasLocal
        ? readBooleanPref(st, AHADITH_SHOW_TRANSLATION_KEY, true)
        : null;
      const remoteVal = meta?.ahadith_show_translation;
      const hasRemote = typeof remoteVal === 'boolean';

      const decision = reconcileTimestampedPreference<boolean>({
        hasLocal,
        localValue: localVal,
        localUpdatedAt: readLocalPrefTimestamp('ahadith_show_translation'),
        hasRemote,
        remoteValue: hasRemote ? (remoteVal as boolean) : null,
        remoteUpdatedAt: readRemotePrefTimestamp(meta, 'ahadith_show_translation'),
      });

      if (decision.action === 'apply_remote' && decision.resolvedValue !== null) {
        setShowTranslation(decision.resolvedValue);
        writeBooleanPref(st, AHADITH_SHOW_TRANSLATION_KEY, decision.resolvedValue);
        writeLocalPrefTimestamp('ahadith_show_translation', decision.resolvedUpdatedAt);
      } else if (decision.action === 'push_remote' && decision.resolvedValue !== null) {
        enqueueTadabburMetadataSync(
          'ahadith_show_translation',
          decision.resolvedValue,
          decision.resolvedUpdatedAt,
          hadithMetaExecutor,
          true
        );
      }
    };

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileSession(data?.session?.user);
      })
      .catch(() => {});

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      reconcileSession(session?.user);
    });

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === AHADITH_SHOW_TRANSLATION_KEY) {
        setShowTranslation(
          readBooleanPref(getStorageSafe(), AHADITH_SHOW_TRANSLATION_KEY, true)
        );
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }, []);

  const toggleTranslation = useCallback(() => {
    setShowTranslation((prev) => {
      const next = !prev;
      const now = Date.now();
      writeBooleanPref(getStorageSafe(), AHADITH_SHOW_TRANSLATION_KEY, next);
      writeLocalPrefTimestamp('ahadith_show_translation', now);
      enqueueTadabburMetadataSync(
        'ahadith_show_translation',
        next,
        now,
        hadithMetaExecutor,
        hasAuthSessionRef.current
      );
      return next;
    });
  }, []);

  // Load book chapters & active chapter entries
  useEffect(() => {
    if (anchorHadithNumber && !chapterId) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    setPopover(null);

    loadClassicalHadithBook(bookSlug)
      .then((bookData) => {
        if (!active) return;
        setChaptersList(bookData.chapters);
        const targetChapterId = chapterId || bookData.chapters[0]?.id || `${bookSlug}-ch-1`;
        if (!chapterId && targetChapterId) {
          setChapterId(targetChapterId);
        }
        return loadClassicalChapterEntries({
          bookSlug,
          chapterId: targetChapterId,
          language: editionLanguage,
        });
      })
      .then((chapterRes) => {
        if (!active || !chapterRes) return;
        setActiveChapter(chapterRes.chapter);
        setLoaded({ key: requestKey, entries: chapterRes.entries, pack: chapterRes.localizedPack });
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [bookSlug, chapterId, editionLanguage, requestKey, retry, anchorHadithNumber]);

  // Close Book & Chapter Dropdown on outside tap or Escape
  useEffect(() => {
    if (!selectorOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (selectorRef.current && !selectorRef.current.contains(ev.target as Node)) {
        setSelectorOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setSelectorOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectorOpen]);

  const activeBookTitle = getLocalizedHadithBookTitle(bookSlug, language);
  const activeChapterTitle = useMemo(() => {
    if (!activeChapter) return dict.chapter;
    if (language === 'ur' && activeChapter.title_ur) return activeChapter.title_ur;
    if (language === 'ar' && activeChapter.title_ar) return activeChapter.title_ar;
    return (
      activeChapter.title_en ||
      activeChapter.title_ar ||
      `${dict.chapter} ${formatNumber(activeChapter.chapter_number)}`
    );
  }, [activeChapter, language, dict, formatNumber]);

  // Build ClassicalReaderItem list for dynamic pagination (auto-splits long Ahadith across pages)
  const readerItems = useMemo<ClassicalReaderItem<HadithRenderUnit>[]>(() => {
    return entries.map((entry) => {
      const arabicWords = String(entry.matn_ar || entry.text_arabic || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const resolvedTr = resolveHadithTranslationForLanguage({
        entry,
        language: editionLanguage,
        localizedPack,
      });
      const translationText =
        showTranslation && !resolvedTr.isFallback ? resolvedTr.text : undefined;

      return {
        anchorId: `hadith-${entry.hadith_number}`,
        // Keep the narration, chain and translation together for unaligned editions.
        data: {
          id: `hadith-unit-${entry.id}-p0`,
          anchorId: `hadith-${entry.hadith_number}`,
          entry,
          partIndex: 0,
          isFirstPart: true,
          arabicWords,
          translationText,
          narratorText:
            showTranslation && !resolvedTr.isFallback ? resolvedTr.narrator : null,
          isTranslationFallback: resolvedTr.isFallback,
        },
      };
    });
  }, [entries, editionLanguage, localizedPack, showTranslation]);

  const openWordPopover = useCallback(
    (ev: React.MouseEvent | React.KeyboardEvent, entry: HadithEntry, rawWord: string) => {
      ev.stopPropagation();
      const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
      setPopover({
        kind: 'word',
        anchorRect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        entry,
        rawWord,
      });
    },
    []
  );

  const openHadithPopover = useCallback(
    (ev: React.MouseEvent, entry: HadithEntry) => {
      ev.stopPropagation();
      const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
      setPopover({
        kind: 'hadith',
        anchorRect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        entry,
      });
    },
    []
  );

  const renderHadithEntry = useCallback(
    (paginatedEntry: PaginatedReaderEntry<HadithRenderUnit>, isMeasure = false) => {
      const unit = paginatedEntry.item.data;
      const { entry } = unit;
      const gradeLabel = formatClassicalGradingLabel(entry);
      const canonical = 'hadith:' + buildCanonicalPackId(entry.book_slug, entry.hadith_number);
      const edition = localizedPack?.get(String(entry.hadith_number).toLowerCase())?.edition_id || editionLanguage;
      const isSplit = paginatedEntry.segmentCount > 1;
      const isFirstPart = paginatedEntry.segmentIndex === 0;
      const arabicWords = isSplit && paginatedEntry.segmentText
        ? paginatedEntry.segmentText.trim().split(/\s+/).filter(Boolean)
        : unit.arabicWords;
      const translationText = isSplit
        ? paginatedEntry.segmentTranslation
        : unit.translationText;
      const narratorText = isFirstPart ? unit.narratorText : null;

      return (
        <article
          data-canonical-id={canonical}
          onClick={isMeasure ? undefined : () => setFocusedEntry(entry.id)}
          data-testid={
            isMeasure ? undefined : `hadith-block-${entry.hadith_number}-p${paginatedEntry.segmentIndex}`
          }
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '8px 8px 12px',
            marginBottom: 8,
            borderBottom: '1px solid var(--paper-highlight)',
          }}
        >
          {/* Classical Hadith Reference Header Badge (tappable even when Translation is OFF!) */}
          {isFirstPart ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 4,
              }}
            >
              <button
                type="button"
                data-testid={isMeasure ? undefined : `hadith-ref-badge-${entry.hadith_number}`}
                onClick={isMeasure ? undefined : (ev) => openHadithPopover(ev, entry)}
                style={{
                  height: 22,
                  paddingInline: 8,
                  borderRadius: 4,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-accent)',
                  fontSize: 12,
                  fontWeight: 600,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>
                  {dict.hadith} #{formatNumber(entry.hadith_number)}
                </span>
              </button>

              <span style={{ fontSize: 12, lineHeight: 1.7, textAlign: 'end', overflowWrap: 'anywhere' }}>
                <span style={{ display: 'block' }}>Grade · {gradeLabel ? entry.classical_grade : 'Unavailable'}</span>
                <span>Grader · {gradeLabel && entry.classical_grader || 'Unavailable'}</span>
              </span>
            </div>
          ) : null}

          {isFirstPart && entry.isnad_ar && (
            <div dir="rtl" lang="ar" style={{ fontFamily: ARABIC_BOOK_FONT, color: 'var(--paper-ink-muted)',
              fontSize: 'calc(var(--reader-arabic-size, 23px) * .86)', lineHeight: 2.1 }}>
              {entry.isnad_ar}
            </div>
          )}
          {arabicWords.length > 0 ? (
            <div
              dir="rtl"
              lang="ar"
              style={{
                fontFamily: ARABIC_BOOK_FONT,
                fontSize: 'var(--reader-arabic-size, 23px)',
                lineHeight: 'var(--reader-arabic-line-height, 1.96)',
                color: 'var(--paper-ink)',
                textAlign: 'justify',
                textAlignLast: 'right',
              }}
            >
              {arabicWords.map((word, idx) => (
                <React.Fragment key={`${entry.id}-w-${paginatedEntry.segmentIndex}-${idx}`}>
                  <span
                    role={isMeasure ? undefined : 'button'}
                    tabIndex={isMeasure ? undefined : 0}
                    data-testid={
                      isMeasure
                        ? undefined
                        : `hadith-word-${entry.hadith_number}-${paginatedEntry.segmentIndex}-${idx}`
                    }
                    onClick={
                      isMeasure ? undefined : (ev) => openWordPopover(ev, entry, word)
                    }
                    onKeyDown={
                      isMeasure
                        ? undefined
                        : (ev) => {
                            if (ev.key === 'Enter' || ev.key === ' ') {
                              ev.preventDefault();
                              openWordPopover(ev, entry, word);
                            }
                          }
                    }
                    style={{
                      cursor: isMeasure ? 'default' : 'pointer',
                      borderRadius: 4,
                    }}
                  >
                    {word}
                  </span>{' '}
                </React.Fragment>
              ))}
            </div>
          ) : null}

          {/* Toggleable Localized Translation directly beneath Arabic Matn (suppressed when identical to Arabic matn) */}
          {showTranslation &&
          translationText &&
          translationText.trim() !== (entry.text_arabic || '').trim() ? (
            <div
              dir={editionLanguage === 'ur' ? 'rtl' : 'ltr'}
              lang={editionLanguage}
              data-translation-for={canonical}
              data-edition-id={edition}
              data-testid={
                isMeasure
                  ? undefined
                  : `hadith-translation-${entry.hadith_number}-p${paginatedEntry.segmentIndex}`
              }
              style={{
                marginTop: 4,
                paddingTop: 4,
                borderTop: '0.5px solid var(--paper-highlight)',
                fontSize: 'var(--reader-translation-size, 15px)',
                lineHeight: editionLanguage === 'ur' ? 2.7 : 1.85,
                fontFamily: editionLanguage === 'ur' ? '"Noto Nastaliq Urdu", serif' : undefined,
                paddingBottom: '0.5em',
                overflowWrap: 'anywhere',
                color: 'var(--paper-ink-muted)',
                textAlign: 'start',
              }}
            >
              {narratorText &&
              !translationText.trim().startsWith(narratorText.trim()) ? (
                <div
                  style={{
                    fontSize: '0.88em',
                    fontWeight: 600,
                    color: 'var(--paper-ink)',
                    marginBottom: 4,
                  }}
                >
                  {narratorText}
                </div>
              ) : null}
              <div>{translationText}</div>
            </div>
          ) : null}
        </article>
      );
    },
    [dict, formatNumber, showTranslation, editionLanguage, localizedPack, openWordPopover, openHadithPopover]
  );

  const pagination = useDynamicReaderPagination<HadithRenderUnit>({
    items: readerItems,
    renderItem: (paginatedEntry, isMeasurement) => renderHadithEntry(paginatedEntry, isMeasurement),
    itemGapPx: 8,
    dir,
    layoutKey: [bookSlug, chapterId, fontScale.step, showTranslation, showSharh, editionLanguage, entries.length].join('-'),
    initialAnchorId: anchorHadithNumber ? `hadith-${anchorHadithNumber}` : undefined,
  });

  // Jump cleanly to deep-linked Hadith number once measured
  useEffect(() => {
    if (pendingHadithAnchorRef.current && !pagination.isMeasuring && entries.length > 0) {
      const targetNum = pendingHadithAnchorRef.current;
      pendingHadithAnchorRef.current = null;
      pagination.jumpToAnchor(`hadith-${targetNum}`);
    }
  }, [pagination.isMeasuring, entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // Silent Continue Reading sync
  useEffect(() => {
    if (pagination.isMeasuring || pagination.pageItems.length === 0) return;
    const firstEntry = pagination.pageItems[0].item.data.entry;
    saveContinueHadithAnchor({
      bookSlug,
      bookTitle: activeBookTitle,
      hadithNumber: firstEntry.hadith_number,
      chapterTitle: activeChapterTitle,
    });
    saveUnifiedReadingPosition({
      module: 'ahadith',
      title: activeBookTitle,
      subtitle: `${dict.hadith} #${formatNumber(firstEntry.hadith_number)} · ${activeChapterTitle}`,
      route: `/tadabbur/hadith/${encodeURIComponent(bookSlug)}/${encodeURIComponent(firstEntry.hadith_number)}`,
      pageNumber: pagination.currentPage,
      itemId: `${bookSlug}:${firstEntry.hadith_number}`,
    });
  }, [
    pagination.isMeasuring,
    pagination.currentPage,
    pagination.pageItems,
    bookSlug,
    activeBookTitle,
    activeChapterTitle,
    dict,
    formatNumber,
  ]);

  const handleNextPage = useCallback(() => {
    setTurnDirection('next');
    pagination.nextPage();
    setPopover(null);
  }, [pagination]);

  const handlePrevPage = useCallback(() => {
    setTurnDirection('prev');
    pagination.prevPage();
    setPopover(null);
  }, [pagination]);

  const handleJumpPage = useCallback(
    (p: number) => {
      setTurnDirection(p >= pagination.currentPage ? 'next' : 'prev');
      pagination.goToPage(p);
      setPopover(null);
    },
    [pagination]
  );

  const gestures = useBookPageGestures({
    readingDirection: dir,
    onPrevPage: handlePrevPage,
    onNextPage: handleNextPage,
  });

  const handleSelectChapter = useCallback(
    (nextChapterId: string) => {
      setSelectorOpen(false);
      setChapterFilter('');
      if (nextChapterId === chapterId) return;
      setChapterId(nextChapterId);
      onNavigateChapter(bookSlug, nextChapterId);
    },
    [bookSlug, chapterId, onNavigateChapter]
  );

  const handleSwitchBookInReader = useCallback(
    (nextBookSlug: string) => {
      setSelectorOpen(false);
      setChapterFilter('');
      setSelectorTab('chapters');
      if (nextBookSlug === bookSlug) return;
      setBookSlug(nextBookSlug);
      setChapterId('');
      loadClassicalHadithBook(nextBookSlug)
        .then((loaded) => {
          const firstCh = loaded.chapters[0]?.id ?? `${nextBookSlug}-ch-1`;
          setChapterId(firstCh);
          onNavigateChapter(nextBookSlug, firstCh);
        })
        .catch(() => {});
    },
    [bookSlug, onNavigateChapter]
  );

  const handleCopyText = useCallback((id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1600);
  }, []);

  const filteredChapters = useMemo(() => {
    const q = chapterFilter.trim().toLowerCase();
    if (!q) return chaptersList;
    return chaptersList.filter(
      (c) =>
        String(c.chapter_number) === q ||
        (c.title_en || '').toLowerCase().includes(q) ||
        (c.title_ar || '').includes(q) ||
        (c.title_ur || '').includes(q)
    );
  }, [chaptersList, chapterFilter]);

  const activeEntry = pagination.pageItems.find(item => item.item.data.entry.id === focusedEntry)?.item.data.entry
    ?? pagination.pageItems[0]?.item.data.entry;
  const readerToggles: ReaderToggleControl[] = useMemo(
    () => [
      {
        id: 'translation',
        label: dict.translation,
        active: showTranslation,
        onToggle: toggleTranslation,
        testId: 'hadith-toggle-translation',
      },
      { id: 'sharh', label: 'Sharh', active: showSharh, onToggle: () => setShowSharh(value => !value), testId: 'hadith-toggle-sharh' },
    ],
    [dict.translation, showTranslation, toggleTranslation, showSharh]
  );

  // Book & Chapter Dropdown
  const bookAndChapterSelectorSlot = (
    <div ref={selectorRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="hadith-book-chapter-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={selectorOpen}
        onClick={() => setSelectorOpen((v) => !v)}
        style={{
          height: 32,
          maxWidth: '100%',
          paddingInline: 8,
          borderRadius: 6,
          border: selectorOpen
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
          gap: 4,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {activeBookTitle} · {activeChapterTitle}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {selectorOpen ? (
        <div
          data-testid="hadith-book-chapter-dropdown-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 288,
            maxWidth: 'min(288px, 88vw)',
            maxHeight: 360,
            borderRadius: 8,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowMd,
            overscrollBehavior: 'contain',
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Switch between Chapters of active book or All 6 Sihah Sittah Books */}
          <div
            style={{
              display: 'flex',
              gap: 8,
              padding: 8,
              borderBottom: '1px solid var(--paper-highlight)',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              data-testid="hadith-selector-tab-chapters"
              onClick={() => setSelectorTab('chapters')}
              style={{
                flex: 1,
                height: 28,
                borderRadius: 6,
                border:
                  selectorTab === 'chapters'
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                backgroundColor:
                  selectorTab === 'chapters' ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 12,
                fontWeight: 600,
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              {dict.chapters}
            </button>
            <button
              type="button"
              data-testid="hadith-selector-tab-books"
              onClick={() => setSelectorTab('books')}
              style={{
                flex: 1,
                height: 28,
                borderRadius: 6,
                border:
                  selectorTab === 'books'
                    ? '1px solid var(--paper-accent)'
                    : '1px solid transparent',
                backgroundColor:
                  selectorTab === 'books' ? 'var(--paper-highlight)' : 'transparent',
                color: 'var(--paper-ink)',
                fontSize: 12,
                fontWeight: 600,
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              {dict.allBooks}
            </button>
          </div>

          {selectorTab === 'chapters' ? (
            <>
              <div style={{ padding: 8, flexShrink: 0 }}>
                <input
                  type="text"
                  name="chapter-filter"
                  autoComplete="off"
                  value={chapterFilter}
                  placeholder={dict.search}
                  aria-label={dict.search}
                  onChange={(e) => setChapterFilter(e.target.value)}
                  style={{
                    width: '100%',
                    height: 30,
                    paddingInline: 8,
                    borderRadius: 6,
                    border: '1px solid var(--paper-border-secondary)',
                    backgroundColor: 'var(--paper-surface)',
                    color: 'var(--paper-ink)',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
                {filteredChapters.map((ch) => {
                  const isSelected = ch.id === activeChapter?.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      data-testid={`hadith-reader-chapter-opt-${ch.chapter_number}`}
                      onClick={() => handleSelectChapter(ch.id)}
                      style={{
                        width: '100%',
                        padding: 8,
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: isSelected ? 'var(--paper-highlight)' : 'transparent',
                        color: isSelected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                        fontSize: 13,
                        fontWeight: isSelected ? 600 : 500,
                        fontFamily: 'inherit',
                        textAlign: 'start',
                        cursor: 'pointer',
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatNumber(ch.chapter_number)}.{' '}
                      {language === 'ur' && ch.title_ur
                        ? ch.title_ur
                        : language === 'ar' && ch.title_ar
                          ? ch.title_ar
                          : ch.title_en}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {CANONICAL_HADITH_BOOKS.map((b) => {
                const isSelected = b.slug === bookSlug;
                return (
                  <button
                    key={b.slug}
                    type="button"
                    data-testid={`hadith-reader-book-opt-${b.slug}`}
                    onClick={() => handleSwitchBookInReader(b.slug)}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 6,
                      border: isSelected
                        ? '1px solid var(--paper-accent)'
                        : '1px solid transparent',
                      backgroundColor: isSelected ? 'var(--paper-highlight)' : 'transparent',
                      color: isSelected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                      fontSize: 13,
                      fontWeight: isSelected ? 600 : 500,
                      fontFamily: 'inherit',
                      textAlign: 'start',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <img
                        src={b.coverImage}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        style={{
                          width: 22,
                          height: 30,
                          borderRadius: 4,
                          objectFit: 'cover',
                          flexShrink: 0,
                          boxShadow: ENCORE.shadowSm,
                        }}
                      />
                      <span>{getLocalizedHadithBookTitle(b.slug, language)}</span>
                    </span>
                    <span dir="rtl" style={{ fontFamily: ARABIC_BOOK_FONT, fontSize: 14, color: 'var(--paper-ink-muted)' }}>
                      {b.titleAr}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );

  const wordPopoverGloss = useMemo(() => {
    if (!popover || popover.kind !== 'word') return null;
    const tr = resolveHadithTranslationForLanguage({
      entry: popover.entry,
      language: editionLanguage,
      localizedPack,
    });
    return resolveHadithArabicWordGloss({
      rawWord: popover.rawWord,
      lang: language,
      fallbackContextTranslation: tr.text,
    });
  }, [popover, language, localizedPack, editionLanguage]);

  const hadithPopoverTranslation = useMemo(() => {
    if (!popover || popover.kind !== 'hadith') return null;
    return resolveHadithTranslationForLanguage({
      entry: popover.entry,
      language: editionLanguage,
      localizedPack,
    });
  }, [popover, editionLanguage, localizedPack]);

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      fontMetrics={fontScale.metrics}
      testId="classical-hadith-reader-shell"
      topBar={
        <div style={{ width: '100%', minWidth: 0 }}>
        <ClassicalReaderTopBar
          onBack={() => onBackToBookIndex(bookSlug)}
          backLabel={dict.back}
          sectionSelectorSlot={bookAndChapterSelectorSlot}
          toggles={readerToggles}
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
        {showTranslation && (
          <select aria-label="Hadith translation" value={editionLanguage} onChange={e => setChosenLanguage(e.target.value)}
            style={{ display: 'block', margin: '4px auto', color: 'inherit', background: 'var(--paper-surface)' }}>
            {HADITH_LANGUAGE_OPTIONS.filter(option => option.code !== 'ar').map(option =>
              <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}
          </select>
        )}
        </div>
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
      {/* Hidden off-screen dynamic measurement host */}
      {pagination.measureHost}

      <OrnamentalBookFrame
        frameRef={frameRef}
        headerStart={activeBookTitle}
        headerEnd={activeChapterTitle}
        headerCenter={activeEntry?.hadith_number}
        readingDirection="rtl"
        showHashiya={showSharh}
        onCloseHashiya={() => setShowSharh(false)}
        hashiyaTitle="Sharh"
        hashiyaContent={showSharh && activeEntry && <HadithContext entry={activeEntry}
          edition={localizedPack?.get(String(activeEntry.hadith_number).toLowerCase())?.edition_id || editionLanguage} />}
        contentContainerRef={pagination.containerRef}
        canvasTouchHandlers={gestures.touchHandlers}
        testId="classical-hadith-reader-frame"
      >
        <ClassicalPageTransition
          pageKey={`${bookSlug}-${chapterId}-${pagination.currentPage}`}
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
          ) : failed ? (
            <div role="alert">Could not load this chapter. <button onClick={() => setRetry(n => n + 1)}>Retry</button></div>
          ) : pagination.pageItems.length === 0 ? (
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
              {dict.noResults}
            </div>
          ) : (
            <div
              data-testid="hadith-page-content"
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
                boxSizing: 'border-box',
                overflowY: 'auto',
                overflowWrap: 'anywhere',
              }}
            >
              {showTranslation &&
              pagination.pageItems.some((e) => e.item.data.isTranslationFallback) &&
              editionLanguage && (
                <div
                  data-testid="hadith-translation-fallback-note"
                  style={{
                    fontSize: 11,
                    color: 'var(--paper-ink-muted)',
                    paddingBottom: 4,
                    marginBottom: 4,
                    borderBottom: '0.5px dashed var(--paper-border-secondary)',
                    flexShrink: 0,
                  }}
                >
                  Translation unavailable for this edition.
                </div>
              )}
              {pagination.pageItems.map((paginatedEntry) => (
                <React.Fragment key={paginatedEntry.instanceKey}>
                  {renderHadithEntry(paginatedEntry, false)}
                </React.Fragment>
              ))}
            </div>
          )}
        </ClassicalPageTransition>
      </OrnamentalBookFrame>

      {/* On-Demand Word & Hadith Popover (Active Even When Translation Toggle Is OFF!) */}
      <ClassicalContextPopover
        open={Boolean(popover)}
        anchorRect={popover?.anchorRect ?? null}
        boundaryRef={frameRef}
        pageKey={`${bookSlug}-${chapterId}-${pagination.currentPage}`}
        onClose={() => setPopover(null)}
        maxWidth={350}
        testId={
          popover?.kind === 'word'
            ? 'hadith-word-context-popover'
            : 'hadith-entry-context-popover'
        }
        title={
          popover?.kind === 'word'
            ? dict.wordMeaning
            : popover?.kind === 'hadith'
              ? `${activeBookTitle} · #${formatNumber(popover.entry.hadith_number)}`
              : undefined
        }
      >
        {popover?.kind === 'word' && wordPopoverGloss ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div
              dir="rtl"
              lang="ar"
              style={{
                fontFamily: ARABIC_BOOK_FONT,
                fontSize: 25,
                lineHeight: 1.45,
                color: 'var(--paper-ink)',
                textAlign: 'center',
              }}
            >
              {wordPopoverGloss.word}
            </div>
            {wordPopoverGloss.root ? (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--paper-accent)',
                  textAlign: 'center',
                  fontWeight: 600,
                }}
              >
                {wordPopoverGloss.root}
              </div>
            ) : null}
            <div
              data-testid="hadith-word-popover-meaning"
              style={{
                fontSize: 13,
                lineHeight: 1.5,
                color: 'var(--paper-ink)',
                padding: 8,
                borderRadius: 6,
                backgroundColor: 'var(--paper-surface)',
              }}
            >
              {wordPopoverGloss.meaning}
            </div>
          </div>
        ) : popover?.kind === 'hadith' && hadithPopoverTranslation ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Classical Sunni Grading + Citation */}
            <div
              style={{
                fontSize: 12,
                color: 'var(--paper-ink-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span>{activeChapterTitle}</span>
              {formatClassicalGradingLabel(popover.entry) ? (
                <span style={{ color: 'var(--paper-accent)', fontWeight: 600 }}>
                  {formatClassicalGradingLabel(popover.entry)}
                </span>
              ) : null}
            </div>

            {/* Full Localized Translation (available even when Translation toggle is OFF!) */}
            <div
              data-testid="hadith-popover-translation"
              style={{
                maxHeight: 170,
                overflowY: 'auto',
                fontSize: 13,
                lineHeight: 1.55,
                color: 'var(--paper-ink)',
                padding: 8,
                borderRadius: 6,
                backgroundColor: 'var(--paper-surface)',
              }}
            >
              {hadithPopoverTranslation.narrator ? (
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                  {hadithPopoverTranslation.narrator}
                </div>
              ) : null}
              <div>{hadithPopoverTranslation.text || popover.entry.text_arabic}</div>
            </div>

            {/* Action Row: Bookmark & Copy */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingTop: 4,
              }}
            >
              <button
                type="button"
                data-testid="hadith-popover-bookmark-btn"
                onClick={() => {
                  savedHadiths.toggleSave({
                    id: popover.entry.id,
                    bookSlug: popover.entry.book_slug,
                    bookTitle: activeBookTitle,
                    chapterTitle: activeChapterTitle,
                    hadithNumber: popover.entry.hadith_number,
                    arabicSnippet: popover.entry.text_arabic,
                    translationSnippet:
                      hadithPopoverTranslation.text || popover.entry.text_arabic,
                    grading: formatClassicalGradingLabel(popover.entry) ?? undefined,
                  });
                }}
                style={{
                  flex: 1,
                  height: 30,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: '1px solid var(--paper-accent)',
                  backgroundColor: savedHadiths.isSaved(popover.entry.id)
                    ? 'var(--paper-highlight)'
                    : 'transparent',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {savedHadiths.isSaved(popover.entry.id) ? dict.bookmarked : dict.bookmark}
              </button>

              <button
                type="button"
                data-testid="hadith-popover-copy-btn"
                onClick={() =>
                  handleCopyText(popover.entry.id, formatHadithCopyText(popover.entry))
                }
                style={{
                  flex: 1,
                  height: 30,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'transparent',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {copiedId === popover.entry.id ? dict.copied : dict.copy}
              </button>
            </div>
          </div>
        ) : null}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};

export default ClassicalHadithReaderScreen;
