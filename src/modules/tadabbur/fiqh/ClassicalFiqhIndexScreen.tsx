/**
 * Taffarus Tadabbur — Classical Fiqh Topic Index Screen
 *
 * Minimalist card-grid topic index matching Quran, Hadith, Ibadah, Names, and Books:
 *  - Clean scrollable grid (no boxed frame or bottom pagination bar)
 *  - Pre-translated 13-language topic & ruling headers via `useLocalizedTadabburData('fiqh')`
 *  - Deep search across chapters, ruling titles, and full ruling text
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalIndexTopBar,
  useReaderTheme,
  type ClassicalIndexEntry,
} from '../classical-engine';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  buildFiqhCategoryIndexItems,
  deepSearchFiqh,
  type FiqhSearchResult,
} from '../phase5KnowledgeLogic';
import { useMasailSearch } from '../masail/useMasailSearch';
import {
  FALLBACK_MASAIL_ENTRIES,
  buildFallbackMasailCategories,
} from '../masail/masailFallbackCatalog';
import type { MasailCategory, MasailEntry } from '../masail/types';

export interface ClassicalFiqhIndexScreenProps {
  onBackToHub: () => void;
  onOpenTopic: (categorySlug: string, focusMaslaId?: string) => void;
}

type FiqhIndexRowData =
  | { kind: 'category'; category: MasailCategory; indexNumber: number }
  | { kind: 'search_hit'; hit: FiqhSearchResult };

export const ClassicalFiqhIndexScreen: React.FC<ClassicalFiqhIndexScreenProps> = ({
  onBackToHub,
  onOpenTopic,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('fiqh', language);
  const masail = useMasailSearch();

  const [searchQuery, setSearchQuery] = useState<string>('');

  // Merge live API entries with curated fallback rulings so deep search always has full local reach
  const allEntries = useMemo<MasailEntry[]>(() => {
    const map = new Map<string, MasailEntry>();
    for (const item of masail.results) {
      map.set(item.id, item);
    }
    for (const item of FALLBACK_MASAIL_ENTRIES) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [masail.results]);

  const categories = useMemo(() => {
    const available = new Set(allEntries.map(entry => entry.category_slug));
    const topics = masail.categories.length ? masail.categories : buildFallbackMasailCategories();
    return topics.filter(topic => (topic.published_count ?? 0) > 0 || available.has(topic.slug));
  }, [masail.categories, allEntries]);

  const isSearching = searchQuery.trim().length > 0;

  const searchHits = useMemo(() => {
    if (!isSearching) return [];
    return deepSearchFiqh(searchQuery, categories, allEntries, language, localized.pack);
  }, [isSearching, searchQuery, categories, allEntries, language, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<FiqhIndexRowData>[]>(() => {
    if (isSearching) {
      return searchHits.map((hit, idx) => ({
        id: hit.id,
        anchorId: `fiqh-hit:${hit.id}`,
        number: idx + 1,
        primaryTitle: hit.title,
        secondaryTitle: hit.subtitle,
        metaText: hit.badgeText,
        data: { kind: 'search_hit', hit },
      }));
    }
    const baseItems = buildFiqhCategoryIndexItems(
      categories,
      allEntries,
      language,
      dict.rulings,
      localized.pack
    );
    return baseItems.map((item, idx) => ({
      ...item,
      data: { kind: 'category', category: item.data, indexNumber: idx + 1 },
    }));
  }, [isSearching, searchHits, categories, allEntries, language, dict.rulings, localized.pack]);

  const handleSearchChange = useCallback(
    (val: string) => {
      setSearchQuery(val);
      masail.setQuery(val);
    },
    [masail]
  );

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-fiqh-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchPlaceholder={dict.searchFiqhPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <span
              data-testid="fiqh-index-title-badge"
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
                whiteSpace: 'nowrap',
              }}
            >
              {dict.fiqh}
            </span>
          }
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="fiqh-index-frame"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 36px',
          boxSizing: 'border-box',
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
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
              }}
            >
              {dict.fiqh}
            </h1>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatNumber(isSearching ? searchHits.length : categories.length)}
            </span>
          </div>

          {wrappedEntries.length === 0 ? (
            <div
              data-testid="fiqh-index-empty"
              style={{
                padding: '64px 0',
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
              data-testid="fiqh-index-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 12,
                alignContent: 'start',
              }}
            >
              {wrappedEntries.map((entry) => {
                const row = entry.data;
                const onClick = () => {
                  if (row.kind === 'category') {
                    onOpenTopic(row.category.slug);
                  } else {
                    onOpenTopic(row.hit.categorySlug, row.hit.ruling?.id);
                  }
                };
                const countText =
                  row.kind === 'search_hit' ? entry.metaText || null : null;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="taffarus-surah-card"
                    data-testid={`fiqh-index-item-${entry.id}`}
                    onClick={onClick}
                    style={{
                      width: '100%',
                      padding: 16,
                      borderRadius: 12,
                      border: 'none',
                      backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                      color: 'var(--taffarus-text-primary, #FFFFFF)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: isSearching ? 'column' : 'row',
                      alignItems: isSearching ? 'flex-start' : 'center',
                      justifyContent: 'space-between',
                      gap: isSearching ? 6 : 12,
                      textAlign: 'start',
                      fontFamily: 'inherit',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                      {!isSearching ? (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--taffarus-text-secondary, #B3B3B3)',
                            fontVariantNumeric: 'tabular-nums',
                            flexShrink: 0,
                            minWidth: 20,
                          }}
                        >
                          {formatNumber(entry.number ?? 1)}
                        </span>
                      ) : null}
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: 600,
                          color: 'var(--taffarus-text-heading, #FFFFFF)',
                          whiteSpace: isSearching ? 'normal' : 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {entry.primaryTitle}
                      </span>
                    </div>
                    {isSearching && entry.secondaryTitle ? (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
                          width: '100%',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          lineHeight: 1.4,
                        }}
                      >
                        {entry.secondaryTitle}
                      </div>
                    ) : null}
                    {countText ? (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--taffarus-text-secondary, #B3B3B3)',
                          backgroundColor: 'var(--taffarus-bg-charcoal, #252525)',
                          padding: '3px 10px',
                          borderRadius: 9999,
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {countText}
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
