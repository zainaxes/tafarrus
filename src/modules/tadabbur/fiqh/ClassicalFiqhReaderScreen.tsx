/**
 * Taffarus Tadabbur — Classical Fiqh Reader Screen
 *
 * Clean, full-flow scrollable jurisprudence reader (no boxed OrnamentalBookFrame
 * and no mid-sentence pagination slicing):
 *  - Single-row `ClassicalReaderTopBar` with Back, Topic Dropdown, Bookmark, `- A +`, & Theme Switcher
 *  - Complete, untruncated rulings inside spacious minimalist cards
 *  - Verified citation + one-tap Source PDF link + per-ruling bookmark
 *  - Silent Continue Reading sync (`saveUnifiedReadingPosition` + `saveContinueMasailAnchor`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalReaderTopBar,
  useReaderFontScale,
  useReaderTheme,
  type ReaderToggleControl,
} from '../classical-engine';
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
import { useSavedMasail } from '../vaults/useTadabburVaults';
import { saveContinueMasailAnchor } from '../vaults/continueProgressStore';
import { saveUnifiedReadingPosition } from '../progress/unifiedReadingProgress';

export interface ClassicalFiqhReaderScreenProps {
  categorySlug: string;
  focusMaslaId?: string;
  onBackToIndex: () => void;
  onSelectCategory: (categorySlug: string) => void;
  onOpenPdfViewer?: (relativeUrl: string) => void;
}

const ARABIC_BOOK_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";

export const ClassicalFiqhReaderScreen: React.FC<ClassicalFiqhReaderScreenProps> = ({
  categorySlug: initialCategorySlug,
  focusMaslaId,
  onBackToIndex,
  onSelectCategory,
  onOpenPdfViewer,
}) => {
  const { language, dir, isRtl, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const fontScale = useReaderFontScale();
  const localized = useLocalizedTadabburData('fiqh', language);
  const savedMasail = useSavedMasail();
  const masail = useMasailSearch();

  const [activeCategorySlug, setActiveCategorySlug] = useState<string>(initialCategorySlug);
  const [topicMenuOpen, setTopicMenuOpen] = useState<boolean>(false);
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
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [topicMenuOpen]);

  const categories = useMemo(
    () => (masail.categories.length > 0 ? masail.categories : buildFallbackMasailCategories()),
    [masail.categories]
  );

  const activeCategory = useMemo(
    () =>
      categories.find((c) => c.slug === activeCategorySlug) ??
      categories[0],
    [categories, activeCategorySlug]
  );

  const topicEntries = useMemo<MasailEntry[]>(() => {
    const map = new Map<string, MasailEntry>();
    for (const item of masail.results) {
      if (item.category_slug === activeCategory.slug) {
        map.set(item.id, item);
      }
    }
    for (const item of FALLBACK_MASAIL_ENTRIES) {
      if (item.category_slug === activeCategory.slug && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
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
      title: resolved.title,
      citationLabel: activeTopicTitle,
    });
    saveUnifiedReadingPosition({
      module: 'fiqh',
      title: activeTopicTitle,
      subtitle: resolved.title,
      route: `/tadabbur/fiqh/${encodeURIComponent(activeCategory.slug)}`,
      pageNumber: 1,
      itemId: activeFirstEntry.id,
    });
  }, [activeFirstEntry, activeTopicTitle, activeCategory.slug, localized]);

  const isBookmarked = activeFirstEntry ? savedMasail.isSaved(activeFirstEntry.id) : false;

  const handleToggleBookmarkEntry = useCallback(
    (masla: MasailEntry) => {
      const resolved = localized.resolveFiqhRuling(masla);
      savedMasail.toggleSave({
        id: masla.id,
        title: resolved.title,
        shortAnswer: resolved.shortAnswer,
        categorySlug: activeCategory.slug,
        categoryLabel: activeTopicTitle,
        subcategorySlug: masla.subcategory_slug,
        subcategoryLabel: masla.subcategory_slug,
        citationLabel: formatMasailCitationLabel(masla),
      });
    },
    [localized, savedMasail, activeCategory.slug, activeTopicTitle]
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
    ],
    [dict.bookmark, isBookmarked, handleToggleTopBookmark]
  );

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
          border: 'none',
          backgroundColor: 'var(--taffarus-bg-elevated, var(--paper-surface))',
          color: 'var(--taffarus-text-heading, var(--paper-ink))',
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
            width: 280,
            maxWidth: 'min(280px, 85vw)',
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
                  fontFamily: 'inherit',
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
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
                lineHeight: 1.25,
              }}
            >
              {activeTopicTitle}
            </h1>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {masail.loading && topicEntries.length === 0 ? '…' : formatNumber(topicEntries.length)}
            </span>
          </div>

          {topicEntries.length === 0 ? (
            <p
              role="status"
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
                  ? 'اس باب کے لیے فی الحال کوئی مسئلہ دستیاب نہیں۔'
                  : language === 'ar'
                    ? 'لا توجد مسائل متاحة في هذا الباب حاليًا.'
                    : 'No rulings available for this topic yet.'}
            </p>
          ) : (
            topicEntries.map((masla, idx) => {
              const resolved = localized.resolveFiqhRuling(masla);
              const citation = formatMasailCitationLabel(masla);
              const showUrduQuote =
                language !== 'ur' && Boolean(masla.short_answer_ur);
              const hasDistinctVerbatim =
                Boolean(resolved.verbatimText) &&
                resolved.verbatimText.trim() !== resolved.shortAnswer.trim();
              const isSaved = savedMasail.isSaved(masla.id);
              const isFocused = focusMaslaId === masla.id;

              return (
                <article
                  key={masla.id}
                  data-testid={`fiqh-ruling-block-${masla.id}`}
                  style={{
                    padding: '20px clamp(16px, 2.5vw, 24px)',
                    borderRadius: 14,
                    backgroundColor: 'var(--taffarus-bg-editorial, var(--paper-surface))',
                    border: isFocused
                      ? '1px solid var(--paper-accent)'
                      : '1px solid transparent',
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
                        fontWeight: 600,
                        color: 'var(--taffarus-text-heading, var(--paper-ink))',
                        lineHeight: 1.4,
                      }}
                    >
                      <span
                        style={{
                          color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                          marginInlineEnd: 8,
                          fontVariantNumeric: 'tabular-nums',
                          fontWeight: 500,
                        }}
                      >
                        {formatNumber(idx + 1)}.
                      </span>
                      {resolved.title}
                    </h2>
                    {masla.ruling_tag ? (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--taffarus-text-secondary, var(--paper-accent))',
                          backgroundColor: 'var(--taffarus-bg-charcoal, var(--paper-surface-elevated))',
                          padding: '4px 10px',
                          borderRadius: 9999,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {formatRulingLabel(masla.ruling_tag)}
                      </span>
                    ) : null}
                  </header>

                  {resolved.shortAnswer ? (
                    <p
                      style={{
                        margin: 0,
                        fontSize: fontScale.metrics.translationPx,
                        lineHeight: fontScale.metrics.translationLineHeight,
                        color: 'var(--taffarus-text-primary, var(--paper-ink))',
                      }}
                    >
                      {resolved.shortAnswer}
                    </p>
                  ) : null}

                  {showUrduQuote ? (
                    <blockquote
                      dir="rtl"
                      style={{
                        margin: 0,
                        padding: '10px 14px',
                        borderInlineStart: '2px solid var(--paper-accent)',
                        backgroundColor: 'var(--taffarus-bg-charcoal, rgba(255,255,255,0.03))',
                        borderRadius: '0 8px 8px 0',
                        fontFamily: ARABIC_BOOK_FONT,
                        fontSize: Math.max(16, Math.round(fontScale.metrics.arabicPx * 0.82)),
                        lineHeight: 1.9,
                        color: 'var(--taffarus-text-heading, var(--paper-ink))',
                      }}
                    >
                      {masla.short_answer_ur}
                    </blockquote>
                  ) : null}

                  {hasDistinctVerbatim ? (
                    <p
                      style={{
                        margin: 0,
                        fontSize: Math.max(13, fontScale.metrics.translationPx - 0.5),
                        lineHeight: 1.65,
                        color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                      }}
                    >
                      {resolved.verbatimText}
                    </p>
                  ) : null}

                  {masla.conditions && masla.conditions.length > 0 ? (
                    <ul
                      style={{
                        margin: 0,
                        paddingInlineStart: 18,
                        fontSize: Math.max(13, fontScale.metrics.translationPx - 1),
                        lineHeight: 1.6,
                        color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {masla.conditions.map((cond, cIdx) => (
                        <li key={`${masla.id}-cond-${cIdx}`}>{cond}</li>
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
                      color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                    }}
                  >
                    <span>{citation}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
                      <button
                        type="button"
                        onClick={() => handleToggleBookmarkEntry(masla)}
                        aria-pressed={isSaved}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: isSaved
                            ? 'var(--paper-accent)'
                            : 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0,
                          fontFamily: 'inherit',
                        }}
                      >
                        {isSaved ? `★ ${dict.bookmark}` : dict.bookmark}
                      </button>
                      {onOpenPdfViewer && !masla.id.includes('::') ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPdfViewer(
                              buildMasailPdfViewerRelativeUrl(
                                masla,
                                `/tadabbur/fiqh/${encodeURIComponent(activeCategory.slug)}`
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
    </ClassicalBookShell>
  );
};
