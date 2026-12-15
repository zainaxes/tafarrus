/**
 * Taffarus Tadabbur Phase 5 — Hadith Filter Drawer
 *
 * - Mobile (<640px): 85vh bottom sheet with `safe-area-inset-bottom`
 * - Desktop: centered modal (max-width 760px, 80vh)
 * - Closes on backdrop click, Escape key, or Android hardware back (`popstate`)
 * - Three clean sections: Filter by Book, Sahih-ul-Aqeedah (4), Everyday Sunnah (8) + 1-tap Clear filter
 */

import React, { useEffect, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import type { TadabburColorScheme } from '../tadabburState';
import type { HadithBook, HadithPortion, HadithTopic } from './types';

export interface HadithFilterDrawerProps {
  open: boolean;
  theme: TadabburColorScheme;
  books: HadithBook[];
  portion1Topics: HadithTopic[];
  portion2Topics: HadithTopic[];
  selectedBookSlug: string | null;
  selectedPortionTag: HadithPortion | null;
  selectedTopicSlug: string | null;
  onSelectFilter: (next: {
    bookSlug?: string | null;
    portionTag?: HadithPortion | null;
    topicSlug?: string | null;
  }) => void;
  onClearFilter: () => void;
  onClose: () => void;
}

export const HadithFilterDrawer: React.FC<HadithFilterDrawerProps> = ({
  open,
  theme,
  books,
  portion1Topics,
  portion2Topics,
  selectedBookSlug,
  selectedPortionTag,
  selectedTopicSlug,
  onSelectFilter,
  onClearFilter,
  onClose,
}) => {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Close on Android hardware Back / browser popstate
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    let closedViaBack = false;
    try {
      window.history.pushState({ lawaihHadithFilterDrawer: true }, '');
    } catch {
      // ignore sandboxed history
    }
    const onPopState = () => {
      closedViaBack = true;
      onClose();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (!closedViaBack && window.history.state?.lawaihHadithFilterDrawer) {
        try {
          window.history.back();
        } catch {
          // ignore
        }
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  void theme;
  const sheetBg = ENCORE.bgFlyout;
  const cardBg = ENCORE.bgElevated;
  const border = ENCORE.borderSubtle;
  const textPrimary = ENCORE.textPrimary;
  const textSecondary = ENCORE.textSecondary;
  const textMuted = ENCORE.textSubdued;
  const accent = ENCORE.accentPrimary;

  const hasAnyFilter = Boolean(selectedBookSlug || selectedPortionTag || selectedTopicSlug);

  return (
    <div
      data-testid="hadith-filter-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Filter Hadith"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        backgroundColor: ENCORE.bgOverlay,
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : 20,
        boxSizing: 'border-box',
      }}
    >
      <div
        data-testid="hadith-filter-drawer"
        style={{
          width: '100%',
          maxWidth: isMobile ? '100%' : 760,
          maxHeight: isMobile ? '85vh' : '80vh',
          backgroundColor: sheetBg,
          border: `1px solid ${border}`,
          borderRadius: isMobile ? '16px 16px 0 0' : 12,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          overscrollBehavior: 'contain',
          paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : 0,
          boxShadow: ENCORE.shadowLg,
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: 16,
            borderBottom: `1px solid ${border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              color: textPrimary,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            Filter Hadith
          </h2>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {hasAnyFilter && (
              <button
                type="button"
                data-testid="hadith-drawer-clear-filter"
                onClick={() => {
                  onClearFilter();
                  onClose();
                }}
                style={{
                  height: 34,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: `1px solid ${border}`,
                  backgroundColor: 'transparent',
                  color: textSecondary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Clear filter
              </button>
            )}

            <button
              type="button"
              data-testid="hadith-drawer-close"
              aria-label="Close Hadith filter"
              onClick={onClose}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: `1px solid ${border}`,
                backgroundColor: cardBg,
                color: textPrimary,
                fontSize: 18,
                lineHeight: 1,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ×
            </button>
          </div>
        </div>

        {/* Scrollable Filter Sections */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: '16px 16px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
          }}
        >
          {/* Section 1: Filter by Book */}
          <section>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: textMuted,
                letterSpacing: '0.02em',
                marginBottom: 12,
              }}
            >
              Books
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(3, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {books.map((book) => {
                const isSelected = selectedBookSlug === book.slug;
                const locked = !book.is_published;
                return (
                  <button
                    key={book.slug}
                    type="button"
                    data-testid={`hadith-filter-book-${book.slug}`}
                    disabled={locked}
                    onClick={() => {
                      onSelectFilter({ bookSlug: isSelected ? null : book.slug });
                      onClose();
                    }}
                    style={{
                      minHeight: 48,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${isSelected ? accent : border}`,
                      backgroundColor: isSelected ? ENCORE.bgSurfaceHover : cardBg,
                      color: locked ? textMuted : textPrimary,
                      opacity: locked ? 0.5 : 1,
                      cursor: locked ? 'not-allowed' : 'pointer',
                      textAlign: 'start',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 2,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {book.title_en}
                      </span>
                      {locked && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 4,
                            border: `1px solid ${border}`,
                            color: textMuted,
                            flexShrink: 0,
                          }}
                        >
                          Soon
                        </span>
                      )}
                    </div>
                    <span
                      dir="rtl"
                      lang="ur"
                      style={{
                        fontSize: 12,
                        color: textMuted,
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {book.title_ur}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Sahih-ul-Aqeedah (4) */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: textMuted }}>
                Sahih-ul-Aqeedah ({portion1Topics.length})
              </span>
              <button
                type="button"
                data-testid="hadith-filter-portion1-all"
                onClick={() => {
                  onSelectFilter({ portionTag: 'aqeedah_foundations', topicSlug: null });
                  onClose();
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: textPrimary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '2px 4px',
                }}
              >
                All foundations
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {portion1Topics.map((topic) => {
                const isSelected = selectedTopicSlug === topic.slug;
                return (
                  <button
                    key={topic.slug}
                    type="button"
                    data-testid={`hadith-filter-topic-${topic.slug}`}
                    onClick={() => {
                      onSelectFilter({
                        portionTag: 'aqeedah_foundations',
                        topicSlug: isSelected ? null : topic.slug,
                      });
                      onClose();
                    }}
                    style={{
                      minHeight: 54,
                      padding: 12,
                      borderRadius: 8,
                      border: `1px solid ${isSelected ? accent : border}`,
                      backgroundColor: isSelected ? ENCORE.bgSurfaceHover : cardBg,
                      color: textPrimary,
                      cursor: 'pointer',
                      textAlign: 'start',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{topic.label_en}</span>
                    <span style={{ fontSize: 12, color: textMuted }}>{topic.subtitle_en}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 3: Everyday Sunnah (8) */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: textMuted }}>
                Everyday Sunnah ({portion2Topics.length})
              </span>
              <button
                type="button"
                data-testid="hadith-filter-portion2-all"
                onClick={() => {
                  onSelectFilter({ portionTag: 'everyday_sunnah', topicSlug: null });
                  onClose();
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: textPrimary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '2px 4px',
                }}
              >
                All everyday Sunnah
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {portion2Topics.map((topic) => {
                const isSelected = selectedTopicSlug === topic.slug;
                return (
                  <button
                    key={topic.slug}
                    type="button"
                    data-testid={`hadith-filter-topic-${topic.slug}`}
                    onClick={() => {
                      onSelectFilter({
                        portionTag: 'everyday_sunnah',
                        topicSlug: isSelected ? null : topic.slug,
                      });
                      onClose();
                    }}
                    style={{
                      minHeight: 50,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${isSelected ? accent : border}`,
                      backgroundColor: isSelected ? ENCORE.bgSurfaceHover : cardBg,
                      color: textPrimary,
                      cursor: 'pointer',
                      textAlign: 'start',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{topic.label_en}</span>
                    <span style={{ fontSize: 12, color: textMuted }}>{topic.subtitle_en}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default HadithFilterDrawer;
