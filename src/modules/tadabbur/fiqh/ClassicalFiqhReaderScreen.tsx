/**
 * Taffarus Tadabbur — Classical Fiqh Reader Screen
 *
 * Clean, scholarly jurisprudence reader strictly inheriting active paper theme tokens:
 *  - Quarantines draft/boilerplate/frontmatter OCR entries before display or counts
 *  - Urdu text strictly prioritizes `'Noto Nastaliq Urdu'` first (`fontStyle: 'normal'`)
 *  - Custom monochrome Language Switcher (`English | اردو | العربية`)
 *  - Compact Bookmark, Copy, Share & Full-Screen controls (`Escape` + visible exit button)
 *  - `Escape` closes the Category dropdown
 *  - Gates `"Open Original Page"` strictly behind verified PDF page mappings
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, Copy, Share2 } from 'lucide-react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalReaderTopBar,
  FullScreenExpandIcon,
  FullScreenReaderShell,
  useReaderFontScale,
  useReaderTheme,
  type ReaderToggleControl,
} from '../classical-engine';
import { MonochromeDropdown } from '../quran/MonochromeDropdown';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  FALLBACK_MASAIL_ENTRIES,
  buildFallbackMasailCategories,
} from '../masail/masailFallbackCatalog';
import { useMasailSearch } from '../masail/useMasailSearch';
import {
  buildMasailPdfViewerRelativeUrl,
  formatMasailCitationLabel,
  formatRulingLabel,
  type MasailEntry,
} from '../masail/types';
import {
  detectMasailScript,
  MASAIL_ARABIC_FONT,
  MASAIL_URDU_FONT,
} from '../masail/masailScriptUtils';
import { useSavedMasail } from '../vaults/useTadabburVaults';
import { saveContinueMasailAnchor } from '../vaults/continueProgressStore';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';
import {
  filterVerifiedFiqhEntries,
  hasVerifiedFiqhPdfRef,
  sanitizeFiqhDisplayText,
} from './fiqhIntegrity';

export interface ClassicalFiqhReaderScreenProps {
  categorySlug: string;
  focusMaslaId?: string;
  onBackToIndex: () => void;
  onSelectCategory: (categorySlug: string) => void;
  onOpenPdfViewer?: (relativeUrl: string) => void;
}

const FIQH_LANG_OPTIONS = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'ur', label: 'اردو', lang: 'ur' },
  { value: 'ar', label: 'العربية', lang: 'ar' },
] as const;

const UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, sans-serif";

export const ClassicalFiqhReaderScreen: React.FC<ClassicalFiqhReaderScreenProps> = ({
  categorySlug: initialCategorySlug,
  focusMaslaId,
  onBackToIndex,
  onSelectCategory,
  onOpenPdfViewer,
}) => {
  const { language, dir, isRtl, dict, formatNumber, selectLanguage } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const localized = useLocalizedTadabburData('fiqh', language);
  const savedMasail = useSavedMasail();
  const masail = useMasailSearch();

  const [activeCategorySlug, setActiveCategorySlug] = useState<string>(initialCategorySlug);
  const [topicMenuOpen, setTopicMenuOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveCategorySlug(initialCategorySlug);
  }, [initialCategorySlug]);

  useEffect(() => {
    masail.selectFilter(activeCategorySlug, null);
    scrollRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategorySlug]);

  useEffect(() => {
    if (!topicMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setTopicMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setTopicMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [topicMenuOpen]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;
      if (ev.key === 'Escape' && isFullScreen) {
        setIsFullScreen(false);
      } else if ((ev.key === 'f' || ev.key === 'F') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        setIsFullScreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullScreen]);

  const categories = useMemo(
    () => (masail.categories.length > 0 ? masail.categories : buildFallbackMasailCategories()),
    [masail.categories]
  );

  const activeCategory = useMemo(
    () => categories.find((c) => c.slug === activeCategorySlug) ?? categories[0],
    [categories, activeCategorySlug]
  );

  // Merge live API rulings with curated fallback rulings and quarantine drafts/OCR noise
  const topicEntries = useMemo<MasailEntry[]>(() => {
    const map = new Map<string, MasailEntry>();
    for (const item of FALLBACK_MASAIL_ENTRIES) {
      if (item.category_slug === activeCategory.slug) {
        map.set(item.id, item);
      }
    }
    for (const item of masail.results) {
      if (item.category_slug === activeCategory.slug && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return filterVerifiedFiqhEntries(Array.from(map.values()));
  }, [masail.results, activeCategory]);

  // Smoothly scroll to focused ruling when linked from search
  useEffect(() => {
    if (!focusMaslaId) return;
    const el = document.querySelector(`[data-testid="fiqh-ruling-block-${focusMaslaId}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusMaslaId, topicEntries.length]);

  const activeFirstEntry = topicEntries[0];
  const activeTopicTitle = localized.resolveFiqhCategory(activeCategory);

  // Silent Continue Reading sync
  useEffect(() => {
    if (!activeFirstEntry) return;
    const resolved = localized.resolveFiqhRuling(activeFirstEntry);
    saveContinueMasailAnchor({
      maslaId: activeFirstEntry.id,
      title: sanitizeFiqhDisplayText(resolved.title, language === 'ur' ? 'ur' : 'en'),
      citationLabel: activeTopicTitle,
    });
    saveUnifiedReadingPosition({
      module: 'fiqh',
      title: activeTopicTitle,
      subtitle: sanitizeFiqhDisplayText(resolved.title, language === 'ur' ? 'ur' : 'en'),
      route: `/tadabbur/fiqh/${encodeURIComponent(activeCategory.slug)}`,
      pageNumber: 1,
      itemId: activeFirstEntry.id,
    });
  }, [activeFirstEntry, activeTopicTitle, activeCategory.slug, localized, language]);

  const isBookmarked = activeFirstEntry ? savedMasail.isSaved(activeFirstEntry.id) : false;

  const handleToggleBookmarkEntry = useCallback(
    (masla: MasailEntry) => {
      const resolved = localized.resolveFiqhRuling(masla);
      savedMasail.toggleSave({
        id: masla.id,
        title: sanitizeFiqhDisplayText(resolved.title, language === 'ur' ? 'ur' : 'en'),
        shortAnswer: sanitizeFiqhDisplayText(resolved.shortAnswer, language === 'ur' ? 'ur' : 'en'),
        categorySlug: activeCategory.slug,
        categoryLabel: activeTopicTitle,
        subcategorySlug: masla.subcategory_slug,
        subcategoryLabel: masla.subcategory_slug,
        citationLabel: formatMasailCitationLabel(masla),
      });
    },
    [localized, savedMasail, activeCategory.slug, activeTopicTitle, language]
  );

  const handleCopyEntry = useCallback(
    (masla: MasailEntry) => {
      const resolved = localized.resolveFiqhRuling(masla);
      const citation = formatMasailCitationLabel(masla);
      const text = [
        sanitizeFiqhDisplayText(resolved.title, language === 'ur' ? 'ur' : 'en'),
        sanitizeFiqhDisplayText(resolved.shortAnswer, language === 'ur' ? 'ur' : 'en'),
        masla.short_answer_ur && language !== 'ur'
          ? sanitizeFiqhDisplayText(masla.short_answer_ur, 'ur')
          : '',
        citation,
      ]
        .filter(Boolean)
        .join('\n\n');
      navigator.clipboard?.writeText(text).catch(() => {});
      setCopiedId(masla.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === masla.id ? null : cur));
      }, 1600);
    },
    [localized, language]
  );

  const handleShareEntry = useCallback(
    async (masla?: MasailEntry) => {
      const base =
        typeof window !== 'undefined'
          ? `${window.location.origin}/tadabbur/fiqh/${encodeURIComponent(activeCategory.slug)}`
          : `/tadabbur/fiqh/${encodeURIComponent(activeCategory.slug)}`;
      const url = masla ? `${base}?masla=${encodeURIComponent(masla.id)}` : base;
      const title = masla
        ? sanitizeFiqhDisplayText(localized.resolveFiqhRuling(masla).title, language === 'ur' ? 'ur' : 'en')
        : activeTopicTitle;
      try {
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title, url });
          return;
        }
      } catch {
        // user cancelled or unavailable
      }
      navigator.clipboard?.writeText(url).catch(() => {});
      if (masla) {
        setCopiedId(`share-${masla.id}`);
        window.setTimeout(() => {
          setCopiedId((cur) => (cur === `share-${masla.id}` ? null : cur));
        }, 1600);
      }
    },
    [activeCategory.slug, activeTopicTitle, localized, language]
  );

  const handleToggleTopBookmark = useCallback(() => {
    if (!activeFirstEntry) return;
    handleToggleBookmarkEntry(activeFirstEntry);
  }, [activeFirstEntry, handleToggleBookmarkEntry]);

  const toggles = useMemo<ReaderToggleControl[]>(
    () => [
      {
        id: 'bookmark',
        label: dict.bookmark,
        active: isBookmarked,
        onToggle: handleToggleTopBookmark,
        testId: 'fiqh-reader-bookmark-toggle',
      },
      {
        id: 'share',
        label: 'Share',
        icon: <Share2 size={14} strokeWidth={1.8} />,
        active: false,
        onToggle: () => {
          void handleShareEntry(activeFirstEntry);
        },
        testId: 'fiqh-reader-share-btn',
      },
      {
        id: 'fullscreen',
        label: 'Focus',
        icon: <FullScreenExpandIcon />,
        active: isFullScreen,
        onToggle: () => setIsFullScreen((v) => !v),
        testId: 'fiqh-reader-fullscreen-btn',
      },
    ],
    [dict.bookmark, isBookmarked, handleToggleTopBookmark, handleShareEntry, activeFirstEntry, isFullScreen]
  );

  const countBadge = useMemo(() => {
    if (masail.loading && topicEntries.length === 0) return '…';
    const n = topicEntries.length;
    if (language === 'ur') return `${formatNumber(n)} مسائل`;
    if (language === 'ar') return `${formatNumber(n)} مسألة`;
    return `${formatNumber(n)} ${n === 1 ? 'ruling' : 'rulings'}`;
  }, [masail.loading, topicEntries.length, language, formatNumber]);

  const langOptionValue = language === 'ur' || language === 'ar' ? language : 'en';

  const topicSelector = (
    <div ref={menuRef} style={{ position: 'relative', maxWidth: '100%' }}>
      <button
        type="button"
        data-testid="fiqh-topic-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={topicMenuOpen}
        onClick={() => setTopicMenuOpen((v) => !v)}
        style={{
          height: 36,
          maxWidth: '100%',
          paddingInline: 12,
          borderRadius: 8,
          border: '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface)',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 600,
          fontFamily: UI_CHROME_FONT,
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
          {activeTopicTitle}
        </span>
        <span aria-hidden="true" style={{ fontSize: 11, opacity: 0.72, flexShrink: 0 }}>
          ▾
        </span>
      </button>

      {topicMenuOpen ? (
        <div
          role="listbox"
          data-testid="fiqh-topic-dropdown-menu"
          aria-label={dict.fiqh}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(isRtl ? { right: 0 } : { left: 0 }),
            width: 290,
            maxWidth: 'min(290px, 88vw)',
            maxHeight: 360,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: 6,
            borderRadius: 10,
            backgroundColor: 'var(--paper-surface-elevated)',
            border: '1px solid var(--paper-border-primary)',
            boxShadow: ENCORE.shadowMd,
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {categories.map((cat, idx) => {
            const selected = cat.slug === activeCategory.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`fiqh-topic-option-${cat.slug}`}
                onClick={() => {
                  setTopicMenuOpen(false);
                  setActiveCategorySlug(cat.slug);
                  onSelectCategory(cat.slug);
                }}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: selected ? 'var(--paper-highlight)' : 'transparent',
                  color: selected ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 13,
                  fontWeight: selected ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'start',
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  fontStyle: 'normal',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ opacity: 0.55, fontSize: 11, fontVariantNumeric: 'tabular-nums', minWidth: 18 }}>
                  {formatNumber(idx + 1)}
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {localized.resolveFiqhCategory(cat)}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  const readerBody = (
    <div
      ref={scrollRef}
      data-testid="fiqh-reader-frame"
      dir={dir}
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '20px clamp(16px, 3vw, 28px) 48px',
        boxSizing: 'border-box',
        fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
        fontStyle: 'normal',
      }}
    >
      <div
        data-testid="fiqh-reader-page-content"
        style={{
          maxWidth: 820,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* Minimalist Topic Heading */}
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 12,
            paddingBottom: 4,
            flexWrap: 'wrap',
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: language === 'ur' ? 0 : '-0.02em',
              color: 'var(--paper-ink)',
              lineHeight: language === 'ur' ? 2.2 : 1.25,
              fontStyle: 'normal',
            }}
          >
            {activeTopicTitle}
          </h1>
          <span
            data-testid="fiqh-reader-count-label"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--paper-ink-muted)',
              fontVariantNumeric: 'tabular-nums',
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            {countBadge}
          </span>
        </div>

        {topicEntries.length === 0 ? (
          <p
            role="status"
            data-testid="fiqh-reader-empty"
            style={{
              margin: '48px 0',
              textAlign: 'center',
              fontSize: 14,
              color: 'var(--paper-ink-muted)',
            }}
          >
            {masail.loading
              ? dict.loading
              : language === 'ur'
                ? 'کوئی تصدیق شدہ مسئلہ نہیں۔'
                : language === 'ar'
                  ? 'لا توجد مسائل موثّقة.'
                  : 'No verified rulings yet.'}
          </p>
        ) : (
          topicEntries.map((masla, idx) => {
            const resolved = localized.resolveFiqhRuling(masla);
            const titleText = sanitizeFiqhDisplayText(
              resolved.title,
              language === 'ur' ? 'ur' : language === 'ar' ? 'ar' : 'en'
            );
            const answerText = sanitizeFiqhDisplayText(
              resolved.shortAnswer,
              language === 'ur' ? 'ur' : language === 'ar' ? 'ar' : 'en'
            );
            const verbatimClean = sanitizeFiqhDisplayText(
              resolved.verbatimText,
              masla.language === 'ur' ? 'ur' : 'en'
            );
            const urQuoteClean = sanitizeFiqhDisplayText(masla.short_answer_ur, 'ur');
            const showUrduQuote = language !== 'ur' && Boolean(urQuoteClean);
            const urScript = detectMasailScript(urQuoteClean);
            const hasDistinctVerbatim =
              Boolean(verbatimClean) && verbatimClean.trim() !== answerText.trim();
            const verbatimScript = detectMasailScript(verbatimClean);
            const citation = formatMasailCitationLabel(masla);
            const isSaved = savedMasail.isSaved(masla.id);
            const isFocused = focusMaslaId === masla.id;
            const canOpenPdf = Boolean(onOpenPdfViewer) && hasVerifiedFiqhPdfRef(masla);

            return (
              <article
                key={masla.id}
                data-testid={`fiqh-ruling-block-${masla.id}`}
                style={{
                  padding: '20px clamp(16px, 2.5vw, 24px)',
                  borderRadius: 14,
                  backgroundColor: 'var(--paper-surface)',
                  border: isFocused
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <header
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      fontSize: Math.max(16, Math.round(fontScale.metrics.translationPx * 1.1)),
                      fontWeight: language === 'ur' ? 400 : 600,
                      color: 'var(--paper-ink)',
                      lineHeight: language === 'ur' ? 2.3 : 1.4,
                      letterSpacing: language === 'ur' ? 0 : undefined,
                      fontStyle: 'normal',
                    }}
                  >
                    <span
                      style={{
                        color: 'var(--paper-ink-muted)',
                        marginInlineEnd: 8,
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 500,
                      }}
                    >
                      {formatNumber(idx + 1)}.
                    </span>
                    {titleText}
                  </h2>
                  {masla.ruling_tag ? (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--paper-accent)',
                        backgroundColor: 'var(--paper-highlight)',
                        padding: '4px 10px',
                        borderRadius: 9999,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        fontFamily: UI_CHROME_FONT,
                      }}
                    >
                      {formatRulingLabel(masla.ruling_tag)}
                    </span>
                  ) : null}
                </header>

                {answerText ? (
                  <p
                    lang={language === 'ur' ? 'ur' : language === 'ar' ? 'ar' : 'en'}
                    style={{
                      margin: 0,
                      fontSize: fontScale.metrics.translationPx,
                      fontFamily:
                        language === 'ur'
                          ? MASAIL_URDU_FONT
                          : language === 'ar'
                            ? MASAIL_ARABIC_FONT
                            : UI_CHROME_FONT,
                      fontWeight: 400,
                      fontStyle: 'normal',
                      letterSpacing: language === 'ur' ? 0 : undefined,
                      lineHeight: language === 'ur' ? 2.4 : fontScale.metrics.translationLineHeight,
                      color: 'var(--paper-ink)',
                    }}
                  >
                    {answerText}
                  </p>
                ) : null}

                {showUrduQuote ? (
                  <blockquote
                    dir="rtl"
                    lang={urScript === 'arabic' ? 'ar' : 'ur'}
                    data-testid={`fiqh-urdu-quote-${masla.id}`}
                    style={{
                      margin: 0,
                      padding: '12px 16px',
                      borderInlineStart: '2px solid var(--paper-accent)',
                      backgroundColor: 'var(--paper-highlight)',
                      borderRadius: '0 8px 8px 0',
                      fontFamily: urScript === 'arabic' ? MASAIL_ARABIC_FONT : MASAIL_URDU_FONT,
                      fontWeight: 400,
                      fontStyle: 'normal',
                      letterSpacing: 0,
                      wordSpacing: urScript === 'arabic' ? undefined : '0.06em',
                      fontSize: Math.max(17, Math.round(fontScale.metrics.arabicPx * 0.78)),
                      lineHeight: urScript === 'arabic' ? 2.15 : 2.45,
                      color: 'var(--paper-ink)',
                      unicodeBidi: 'isolate',
                    }}
                  >
                    {urQuoteClean}
                  </blockquote>
                ) : null}

                {hasDistinctVerbatim ? (
                  <p
                    dir={verbatimScript === 'latin' ? 'ltr' : 'rtl'}
                    lang={verbatimScript === 'arabic' ? 'ar' : verbatimScript === 'urdu' ? 'ur' : 'en'}
                    style={{
                      margin: 0,
                      fontSize: Math.max(13, fontScale.metrics.translationPx - 0.5),
                      fontFamily:
                        verbatimScript === 'arabic'
                          ? MASAIL_ARABIC_FONT
                          : verbatimScript === 'urdu'
                            ? MASAIL_URDU_FONT
                            : UI_CHROME_FONT,
                      fontWeight: 400,
                      fontStyle: 'normal',
                      letterSpacing: verbatimScript === 'urdu' ? 0 : undefined,
                      lineHeight: verbatimScript === 'urdu' ? 2.4 : verbatimScript === 'arabic' ? 2.15 : 1.65,
                      color: 'var(--paper-ink-muted)',
                    }}
                  >
                    {verbatimClean}
                  </p>
                ) : null}

                {masla.conditions && masla.conditions.length > 0 ? (
                  <ul
                    style={{
                      margin: 0,
                      paddingInlineStart: 18,
                      fontSize: Math.max(13, fontScale.metrics.translationPx - 1),
                      lineHeight: 1.6,
                      color: 'var(--paper-ink-muted)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      fontFamily: UI_CHROME_FONT,
                    }}
                  >
                    {masla.conditions.map((cond, cIdx) => (
                      <li key={`${masla.id}-cond-${cIdx}`}>
                        {sanitizeFiqhDisplayText(cond, 'en')}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <footer
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    paddingTop: 8,
                    borderTop: '1px solid var(--paper-border-secondary)',
                    fontSize: 12,
                    color: 'var(--paper-ink-muted)',
                    fontFamily: UI_CHROME_FONT,
                  }}
                >
                  <span>{citation}</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
                    <button
                      type="button"
                      data-testid={`fiqh-ruling-copy-${masla.id}`}
                      onClick={() => handleCopyEntry(masla)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: copiedId === masla.id ? 'var(--paper-accent)' : 'var(--paper-ink-muted)',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {copiedId === masla.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === masla.id ? dict.copied : dict.copy}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`fiqh-ruling-share-${masla.id}`}
                      onClick={() => {
                        void handleShareEntry(masla);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color:
                          copiedId === `share-${masla.id}`
                            ? 'var(--paper-accent)'
                            : 'var(--paper-ink-muted)',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {copiedId === `share-${masla.id}` ? <Check size={13} /> : <Share2 size={13} />}
                      <span>{copiedId === `share-${masla.id}` ? dict.copied : 'Share'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleBookmarkEntry(masla)}
                      aria-pressed={isSaved}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: isSaved ? 'var(--paper-accent)' : 'var(--paper-ink-muted)',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Bookmark size={13} fill={isSaved ? 'currentColor' : 'none'} />
                      <span>{isSaved ? dict.bookmarked : dict.bookmark}</span>
                    </button>

                    {canOpenPdf && onOpenPdfViewer ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPdfViewer(
                            buildMasailPdfViewerRelativeUrl(
                              masla,
                              `/fiqh/${encodeURIComponent(activeCategory.slug)}`
                            )
                          )
                        }
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--paper-accent)',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0,
                          fontFamily: 'inherit',
                        }}
                      >
                        {dict.openSourcePdf}
                      </button>
                    ) : null}
                  </div>
                </footer>
              </article>
            );
          })
        )}
      </div>
    </div>
  );

  if (isFullScreen) {
    return (
      <FullScreenReaderShell
        active={isFullScreen}
        onExit={() => setIsFullScreen(false)}
        title={activeTopicTitle}
        subtitle={countBadge}
        readingDirection={dir}
        currentPage={1}
        totalPages={1}
        onPrevPage={() => {}}
        onNextPage={() => {}}
        onGoToPage={() => {}}
        paperTheme={paperTheme}
        onSelectPaperTheme={setPaperTheme}
        onDecreaseFont={fontScale.decrease}
        onIncreaseFont={fontScale.increase}
        canDecreaseFont={fontScale.canDecrease}
        canIncreaseFont={fontScale.canIncrease}
      >
        {readerBody}
      </FullScreenReaderShell>
    );
  }

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      fontMetrics={fontScale.metrics}
      testId="classical-fiqh-reader"
      topBar={
        <ClassicalReaderTopBar
          onBack={onBackToIndex}
          backLabel={dict.back}
          sectionSelectorSlot={topicSelector}
          toggles={toggles}
          endExtraSlot={
            <MonochromeDropdown
              ariaLabel="Fiqh language"
              testId="fiqh-reader-language-dropdown"
              value={langOptionValue}
              options={FIQH_LANG_OPTIONS}
              maxWidth={108}
              align="end"
              onChange={(val) => {
                if (val === 'en' || val === 'ur' || val === 'ar') {
                  selectLanguage(val);
                }
              }}
            />
          }
          onDecreaseFont={fontScale.decrease}
          onIncreaseFont={fontScale.increase}
          canDecreaseFont={fontScale.canDecrease}
          canIncreaseFont={fontScale.canIncrease}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
        />
      }
      bottomBar={null}
    >
      {readerBody}
    </ClassicalBookShell>
  );
};
