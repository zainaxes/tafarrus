/**
 * Taffarus Tadabbur Phase 4 — Answer-First Masail Lookup Desk (/tadabbur/masail)
 *
 * - Sticky Header: Back to /tadabbur + Masail title + Saved (N) vault button + Theme toggle
 * - Sticky Search Bar + Filter Drawer button (30x5 single-accordion)
 * - Active Filter Chip Bar ([Category › Sub-Category ×] + Clear filter)
 * - Default Landing: 8 Essential Everyday Topics strip + "Most Essential Everyday Masail" feed
 * - Honesty States: calm inline badge for RELATED matches, zero-hallucination empty state,
 *   permanent quiet Mufti footer below results
 * - Updates continueMasail & preserves scroll position when deep-linking into MasailPdfDeepViewer
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getResolvedPalette, RADIUS } from '../../../theme/tokens';
import type { TadabburColorScheme } from '../tadabburState';
import { useContinueStrip, useSavedMasail } from '../vaults/useTadabburVaults';
import { MasailCard } from './MasailCard';
import { MasailFilterDrawer } from './MasailFilterDrawer';
import { MasailSearchBar } from './MasailSearchBar';
import {
  buildMasailPdfViewerRelativeUrl,
  formatMasailCitationLabel,
  type MasailEntry,
} from './types';
import { useMasailSearch } from './useMasailSearch';

export interface MasailDeskScreenProps {
  theme: TadabburColorScheme;
  maslaId?: string;
  onBackToHub: () => void;
  onNavigateRelative: (relativePath: string) => void;
  onToggleTheme: () => void;
}

const SCROLL_STORAGE_KEY = 'lawaih_tadabbur_masail_scroll_v1';

export const MasailDeskScreen: React.FC<MasailDeskScreenProps> = ({
  theme,
  maslaId,
  onBackToHub,
  onNavigateRelative,
  onToggleTheme,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const savedMasail = useSavedMasail();
  const { setContinueMasail } = useContinueStrip();
  const search = useMasailSearch({ initialMaslaId: maslaId });

  const palette = getResolvedPalette(theme === 'light' ? 'light' : 'dark');
  const canvasBg = palette.bgCanvas;
  const headerBg = palette.bgCanvas;
  const surfaceBg = palette.bgElevated;
  const border = palette.borderSubtle;
  const textPrimary = palette.textPrimary;
  const textSecondary = palette.textSecondary;
  const textMuted = palette.textSubdued;
  const accent = palette.accentPrimary;

  // Restore scroll position when returning from MasailPdfDeepViewer
  useEffect(() => {
    if (search.loading) return;
    try {
      const savedTop = window.sessionStorage?.getItem(SCROLL_STORAGE_KEY);
      if (savedTop && scrollContainerRef.current) {
        const y = Number.parseInt(savedTop, 10);
        if (Number.isFinite(y) && y > 0) {
          scrollContainerRef.current.scrollTop = y;
        }
        window.sessionStorage.removeItem(SCROLL_STORAGE_KEY);
      }
    } catch {
      // ignore storage restrictions
    }
  }, [search.loading]);

  const categoryLabelMap = useMemo(() => {
    const parents = new Map<string, string>();
    const subs = new Map<string, string>();
    for (const c of search.categories) {
      parents.set(c.slug, c.label_en);
      for (const s of c.subcategories) {
        subs.set(s.slug, s.label_en);
      }
    }
    return { parents, subs };
  }, [search.categories]);

  const handleToggleSave = useCallback(
    (entry: MasailEntry, categoryLabel: string, subcategoryLabel: string) => {
      savedMasail.toggleSave({
        id: entry.id,
        title: entry.title_en,
        shortAnswer: entry.short_answer_en,
        rulingTag: entry.ruling_tag || undefined,
        categorySlug: entry.category_slug,
        categoryLabel,
        subcategorySlug: entry.subcategory_slug,
        subcategoryLabel,
        citationLabel: formatMasailCitationLabel(entry),
        pdfId: entry.pdf_ref?.pdf_id || `${entry.book_slug}-v${entry.pdf_ref?.volume ?? 1}`,
        pdfPageIndex: entry.pdf_ref?.pdf_page_index,
      });
    },
    [savedMasail]
  );

  const handleOpenPdfViewer = useCallback(
    (entry: MasailEntry) => {
      // Save scroll offset so pressing Back restores exact feed position
      try {
        if (scrollContainerRef.current && window.sessionStorage) {
          window.sessionStorage.setItem(
            SCROLL_STORAGE_KEY,
            String(Math.round(scrollContainerRef.current.scrollTop))
          );
        }
      } catch {
        // ignore
      }

      // Cache verbatim text locally for instant offline PDF fallback
      try {
        if (window.sessionStorage) {
          window.sessionStorage.setItem(
            `lawaih_masail_cache_${entry.id}`,
            JSON.stringify({
              id: entry.id,
              title_en: entry.title_en,
              title_ur: entry.title_ur,
              short_answer_en: entry.short_answer_en,
              verbatim_text: entry.verbatim_text,
              language: entry.language,
              ruling_tag: entry.ruling_tag,
              category_slug: entry.category_slug,
              subcategory_slug: entry.subcategory_slug,
              citationLabel: formatMasailCitationLabel(entry),
            })
          );
        }
      } catch {
        // ignore
      }

      // Update Phase 2 Continue Masail bridge
      setContinueMasail({
        maslaId: entry.id,
        title: entry.title_en,
        citationLabel: formatMasailCitationLabel(entry),
        pdfId: entry.pdf_ref?.pdf_id || `${entry.book_slug}-v${entry.pdf_ref?.volume ?? 1}`,
        pdfPageIndex: entry.pdf_ref?.pdf_page_index,
      });

      const targetUrl = buildMasailPdfViewerRelativeUrl(entry, search.currentSearchRelativeUrl);
      onNavigateRelative(targetUrl);
    },
    [onNavigateRelative, search.currentSearchRelativeUrl, setContinueMasail]
  );

  const isDefaultLanding = !search.debouncedQuery && !search.categorySlug && !search.subcategorySlug;

  return (
    <div
      data-testid="masail-desk-screen"
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        backgroundColor: canvasBg,
        color: textPrimary,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Top Sticky Header */}
      <header
        style={{
          height: 52,
          flexShrink: 0,
          padding: '0 clamp(14px, 3vw, 28px)',
          borderBottom: `1px solid ${border}`,
          backgroundColor: headerBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          boxSizing: 'border-box',
        }}
      >
        <button
          type="button"
          data-testid="masail-back-hub"
          aria-label="Back to Tadabbur Hub"
          onClick={onBackToHub}
          style={{
            background: 'transparent',
            border: 'none',
            padding: '8px 4px',
            color: textSecondary,
            fontSize: 13,
            fontWeight: 500,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            whiteSpace: 'nowrap',
          }}
        >
          <span aria-hidden="true">←</span>
          <span>Tadabbur</span>
        </button>

        <h1
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 600,
            color: textPrimary,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
          }}
        >
          Fiqh
        </h1>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            data-testid="masail-header-saved-link"
            aria-label={`Open Saved Fiqh (${savedMasail.count} saved)`}
            onClick={() => onNavigateRelative('/saved/fiqh')}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: RADIUS.sm,
              border: `1px solid ${border}`,
              backgroundColor: 'transparent',
              color: textSecondary,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            Saved ({savedMasail.count})
          </button>

          <button
            type="button"
            data-testid="masail-theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={onToggleTheme}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: RADIUS.sm,
              border: `1px solid ${border}`,
              backgroundColor: surfaceBg,
              color: textSecondary,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      {/* Main Scrollable Workspace */}
      <div
        ref={scrollContainerRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 880,
            margin: '0 auto',
            padding: '16px clamp(14px, 3vw, 24px) 48px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* Sticky Search Bar */}
          <div
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 20,
              backgroundColor: canvasBg,
              paddingTop: 4,
              paddingBottom: 8,
            }}
          >
            <MasailSearchBar
              theme={theme}
              query={search.query}
              activeFilterCount={search.activeFilterCount}
              onChangeQuery={search.setQuery}
              onSubmitQuery={() => search.submitQueryNow()}
              onClearQuery={() => search.submitQueryNow('')}
              onOpenFilter={() => setDrawerOpen(true)}
            />
          </div>

          {/* Offline / Degraded Fallback Banner (Zero Silent Fallback) */}
          {search.usingFallback && (
            <div
              data-testid="masail-degraded-banner"
              role="status"
              style={{
                padding: '12px 16px',
                borderRadius: RADIUS.md,
                border: `1px solid ${palette.stateWarning}`,
                backgroundColor: palette.stateWarningSurface,
                color: palette.stateWarning,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                fontSize: 13,
                lineHeight: 1.45,
              }}
            >
              <span>
                Offline preview. Showing {search.results.length} bundled Hanafi Fiqh rulings.{' '}
                {search.degradedReason || 'Could not reach the live Fiqh library.'}
              </span>
              <button
                type="button"
                data-testid="masail-retry-btn"
                onClick={search.retry}
                style={{
                  minHeight: 30,
                  padding: '0 12px',
                  borderRadius: RADIUS.sm,
                  border: `1px solid ${accent}`,
                  backgroundColor: surfaceBg,
                  color: textPrimary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* Active Filter Chip Bar */}
          {(search.activeCategory || search.activeSubcategory) && (
            <div
              data-testid="masail-active-filter-bar"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                data-testid="masail-active-filter-chip"
                onClick={search.clearFilter}
                aria-label="Remove active category filter"
                style={{
                  minHeight: 34,
                  padding: '4px 12px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${border}`,
                  backgroundColor: surfaceBg,
                  color: textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  maxWidth: '100%',
                }}
              >
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {search.activeCategory?.label_en || search.categorySlug}
                  {search.activeSubcategory ? ` › ${search.activeSubcategory.label_en}` : ''}
                </span>
                <span aria-hidden="true" style={{ color: textMuted, fontSize: 16 }}>
                  ×
                </span>
              </button>

              <button
                type="button"
                data-testid="masail-clear-filter-btn"
                onClick={search.clearFilter}
                style={{
                  minHeight: 32,
                  padding: '0 8px',
                  border: 'none',
                  background: 'transparent',
                  color: textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Clear filter
              </button>
            </div>
          )}

          {/* Default Landing: 8 Essential Everyday Topics Horizontal Strip */}
          {isDefaultLanding && search.essentialCategories.length > 0 && (
            <section aria-label="Essential everyday topics">
              <div
                data-testid="masail-essential-topics-strip"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  overflowX: 'auto',
                  paddingBottom: 4,
                  scrollbarWidth: 'thin',
                }}
              >
                {search.essentialCategories.map((cat) => (
                  <button
                    key={cat.slug}
                    type="button"
                    data-testid={`masail-quick-topic-${cat.slug}`}
                    onClick={() => search.selectFilter(cat.slug, null)}
                    style={{
                      minHeight: 38,
                      padding: '8px 12px',
                      borderRadius: RADIUS.md,
                      border: `1px solid ${border}`,
                      backgroundColor: surfaceBg,
                      color: textPrimary,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {cat.label_en}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Section Heading + Honesty Confidence Indicator */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: 14,
                fontWeight: 600,
                color: textSecondary,
                letterSpacing: '-0.01em',
              }}
            >
              {isDefaultLanding
                ? 'Essential everyday Fiqh'
                : search.debouncedQuery
                ? `Results for “${search.debouncedQuery}”`
                : search.activeSubcategory?.label_en || search.activeCategory?.label_en || 'Filtered Fiqh'}
            </h2>

            {!search.loading && search.results.length > 0 && search.matchConfidence === 'RELATED' && (
              <span
                data-testid="masail-related-badge"
                style={{
                  fontSize: 12,
                  color: palette.stateWarning,
                  backgroundColor: palette.stateWarningSurface,
                  border: `1px solid ${palette.stateWarning}`,
                  padding: '2px 8px',
                  borderRadius: RADIUS.sm,
                  fontWeight: 500,
                }}
              >
                Closest related rulings
              </span>
            )}
          </div>

          {/* Results / Loading / Zero-Hallucination Empty State */}
          {search.loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  style={{
                    height: 156,
                    borderRadius: RADIUS.lg,
                    backgroundColor: surfaceBg,
                    border: `1px solid ${border}`,
                    opacity: 0.65,
                  }}
                />
              ))}
            </div>
          ) : search.results.length === 0 ? (
            <div
              data-testid="masail-empty-state"
              style={{
                padding: '36px 20px',
                borderRadius: RADIUS.lg,
                backgroundColor: surfaceBg,
                border: `1px solid ${border}`,
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 600, color: textPrimary }}>
                No verified ruling matched your search
              </div>
              <p
                style={{
                  margin: 0,
                  maxWidth: 460,
                  fontSize: 14,
                  color: textSecondary,
                  lineHeight: 1.6,
                }}
              >
                Taffarus only shows verified Hanafi rulings from indexed books. Clear active
                filters or browse all categories.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                {(search.categorySlug || search.subcategorySlug || search.debouncedQuery) && (
                  <button
                    type="button"
                    data-testid="masail-empty-clear-btn"
                    onClick={search.clearAll}
                    style={{
                      minHeight: 38,
                      padding: '0 16px',
                      borderRadius: RADIUS.md,
                      border: `1px solid ${border}`,
                      backgroundColor: 'transparent',
                      color: textPrimary,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    Clear filter
                  </button>
                )}
                <button
                  type="button"
                  data-testid="masail-empty-browse-btn"
                  onClick={() => setDrawerOpen(true)}
                  style={{
                    minHeight: 38,
                    padding: '0 16px',
                    borderRadius: RADIUS.md,
                    border: `1px solid ${accent}`,
                    backgroundColor: accent,
                    color: palette.accentOnPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {search.categories.length > 0
                    ? `Browse ${search.categories.length} categories`
                    : 'Browse categories'}
                </button>
              </div>
            </div>
          ) : (
            <div
              data-testid="masail-results-list"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {search.results.map((entry) => {
                const catLabel =
                  categoryLabelMap.parents.get(entry.category_slug) || entry.category_slug;
                const subLabel =
                  categoryLabelMap.subs.get(entry.subcategory_slug) || entry.subcategory_slug;

                return (
                  <MasailCard
                    key={entry.id}
                    entry={entry}
                    theme={theme}
                    categoryLabel={catLabel}
                    subcategoryLabel={subLabel}
                    isSaved={savedMasail.isSaved(entry.id)}
                    onToggleSave={handleToggleSave}
                    onOpenPdfViewer={handleOpenPdfViewer}
                  />
                );
              })}

              {search.hasMore && (
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
                  <button
                    type="button"
                    data-testid="masail-load-more-btn"
                    disabled={search.loadingMore}
                    onClick={search.loadMore}
                    style={{
                      minHeight: 40,
                      padding: '0 16px',
                      borderRadius: RADIUS.md,
                      border: `1px solid ${border}`,
                      backgroundColor: surfaceBg,
                      color: textPrimary,
                      fontSize: 14,
                      fontWeight: 500,
                      cursor: search.loadingMore ? 'not-allowed' : 'pointer',
                      opacity: search.loadingMore ? 0.5 : 1,
                    }}
                  >
                    {search.loadingMore ? 'Loading more…' : 'Load more rulings'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Quiet Permanent Mufti Footer */}
          <footer
            data-testid="masail-mufti-footer"
            style={{
              marginTop: 12,
              paddingTop: 16,
              borderTop: `1px solid ${border}`,
              fontSize: 13,
              color: textMuted,
              lineHeight: 1.55,
              textAlign: 'center',
            }}
          >
            {search.disclaimer}
          </footer>
        </div>
      </div>

      {/* 30x5 Single-Accordion Filter Drawer */}
      <MasailFilterDrawer
        open={drawerOpen}
        theme={theme}
        categories={search.categories}
        selectedCategorySlug={search.categorySlug}
        selectedSubcategorySlug={search.subcategorySlug}
        onSelect={search.selectFilter}
        onClearFilter={search.clearFilter}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
};

export default MasailDeskScreen;
