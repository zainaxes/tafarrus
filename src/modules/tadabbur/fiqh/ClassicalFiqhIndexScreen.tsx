/**
 * Taffarus Tadabbur — Classical Fiqh Topic Index Screen
 *
 * Minimalist card-grid topic index strictly inheriting active paper theme tokens:
 *  - Quarantines `stage2_fallback_draft`, boilerplate, and frontmatter OCR rows
 *  - Dynamic verified ruling counts per category (zero stale badge mismatches)
 *  - Roman-Urdu & bilingual search synonyms (`namaz <-> salah`, `roza <-> sawm`, etc.)
 *  - Immediate `?q=` URL sync on search input & custom monochrome Language Switcher
 *  - Full wrapping on long category names (e.g., `Ethics, Speech & Modern Media`)
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalIndexTopBar,
  useReaderTheme,
  type ClassicalIndexEntry,
} from '../classical-engine';
import { MonochromeDropdown } from '../quran/MonochromeDropdown';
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
import { MASAIL_URDU_FONT } from '../masail/masailScriptUtils';
import {
  filterVerifiedFiqhEntries,
  normalizeFiqhApiQuery,
  sanitizeFiqhDisplayText,
} from './fiqhIntegrity';

export interface ClassicalFiqhIndexScreenProps {
  onBackToHub: () => void;
  onOpenTopic: (categorySlug: string, focusMaslaId?: string) => void;
}

type FiqhIndexRowData =
  | { kind: 'category'; category: MasailCategory; indexNumber: number }
  | { kind: 'search_hit'; hit: FiqhSearchResult };

const FIQH_LANG_OPTIONS = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'ur', label: 'اردو', lang: 'ur' },
  { value: 'ar', label: 'العربية', lang: 'ar' },
] as const;

const UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, sans-serif";

function syncFiqhQueryParam(q: string): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    const clean = q.trim();
    if (clean) url.searchParams.set('q', clean);
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore restricted history environments
  }
}

export const ClassicalFiqhIndexScreen: React.FC<ClassicalFiqhIndexScreenProps> = ({
  onBackToHub,
  onOpenTopic,
}) => {
  const { language, dir, dict, formatNumber, selectLanguage } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('fiqh', language);
  const masail = useMasailSearch();

  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return (new URLSearchParams(window.location.search).get('q') || '').trim();
    } catch {
      return '';
    }
  });

  // Merge live API entries with curated fallback rulings and quarantine drafts/OCR noise
  const verifiedEntries = useMemo<MasailEntry[]>(() => {
    const map = new Map<string, MasailEntry>();
    for (const item of FALLBACK_MASAIL_ENTRIES) {
      map.set(item.id, item);
    }
    for (const item of masail.results) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return filterVerifiedFiqhEntries(Array.from(map.values()));
  }, [masail.results]);

  const categories = useMemo(() => {
    const topics = masail.categories.length ? masail.categories : buildFallbackMasailCategories();
    const available = new Set(verifiedEntries.map((entry) => entry.category_slug));
    return topics.filter((topic) => (topic.published_count ?? 0) > 0 || available.has(topic.slug));
  }, [masail.categories, verifiedEntries]);

  const isSearching = searchQuery.trim().length > 0;

  const searchHits = useMemo(() => {
    if (!isSearching) return [];
    return deepSearchFiqh(searchQuery, categories, verifiedEntries, language, localized.pack);
  }, [isSearching, searchQuery, categories, verifiedEntries, language, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<FiqhIndexRowData>[]>(() => {
    if (isSearching) {
      return searchHits.map((hit, idx) => ({
        id: hit.id,
        anchorId: `fiqh-hit:${hit.id}`,
        number: idx + 1,
        primaryTitle: sanitizeFiqhDisplayText(hit.title, language === 'ur' ? 'ur' : 'en'),
        secondaryTitle: sanitizeFiqhDisplayText(hit.subtitle, language === 'ur' ? 'ur' : 'en'),
        metaText: hit.badgeText,
        data: { kind: 'search_hit', hit },
      }));
    }
    const baseItems = buildFiqhCategoryIndexItems(
      categories,
      verifiedEntries,
      language,
      dict.rulings,
      localized.pack
    );
    return baseItems.map((item, idx) => ({
      ...item,
      data: { kind: 'category', category: item.data, indexNumber: idx + 1 },
    }));
  }, [isSearching, searchHits, categories, verifiedEntries, language, dict.rulings, localized.pack]);

  const handleSearchChange = useCallback(
    (val: string) => {
      setSearchQuery(val);
      syncFiqhQueryParam(val);
      masail.setQuery(normalizeFiqhApiQuery(val));
    },
    [masail]
  );

  const countLabel = useMemo(() => {
    const n = isSearching ? searchHits.length : categories.length;
    if (isSearching) {
      if (language === 'ur') return `${formatNumber(n)} نتائج`;
      if (language === 'ar') return `${formatNumber(n)} نتيجة`;
      return `${formatNumber(n)} ${n === 1 ? 'result' : 'results'}`;
    }
    if (language === 'ur') return `${formatNumber(n)} زمرے`;
    if (language === 'ar') return `${formatNumber(n)} تصنيفات`;
    return `${formatNumber(n)} ${n === 1 ? 'Category' : 'Categories'}`;
  }, [isSearching, searchHits.length, categories.length, language, formatNumber]);

  const langOptionValue = language === 'ur' || language === 'ar' ? language : 'en';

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
            <MonochromeDropdown
              ariaLabel="Fiqh language"
              testId="fiqh-index-language-dropdown"
              value={langOptionValue}
              options={FIQH_LANG_OPTIONS}
              maxWidth={112}
              onChange={(val) => {
                if (val === 'en' || val === 'ur' || val === 'ar') {
                  selectLanguage(val);
                }
              }}
            />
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
          fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
          fontStyle: 'normal',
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
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: language === 'ur' ? 0 : '-0.02em',
                color: 'var(--paper-ink)',
                lineHeight: language === 'ur' ? 2.2 : 1.25,
                fontStyle: 'normal',
              }}
            >
              {dict.fiqh}
            </h1>
            <span
              data-testid="fiqh-index-count-label"
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--paper-ink-muted)',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {countLabel}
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
                gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))',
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
                const badgeText = entry.metaText || null;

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
                      border: '1px solid var(--paper-border-secondary)',
                      backgroundColor: 'var(--paper-surface)',
                      color: 'var(--paper-ink)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: isSearching ? 'column' : 'row',
                      alignItems: isSearching ? 'flex-start' : 'center',
                      justifyContent: 'space-between',
                      gap: isSearching ? 6 : 12,
                      textAlign: 'start',
                      fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                      fontStyle: 'normal',
                      boxSizing: 'border-box',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      {!isSearching ? (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--paper-ink-muted)',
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
                          fontSize: language === 'ur' ? 16 : 15,
                          fontWeight: language === 'ur' ? 400 : 600,
                          color: 'var(--paper-ink)',
                          whiteSpace: 'normal',
                          overflowWrap: 'break-word',
                          lineHeight: language === 'ur' ? 2.2 : 1.35,
                          letterSpacing: language === 'ur' ? 0 : undefined,
                          fontStyle: 'normal',
                        }}
                      >
                        {entry.primaryTitle}
                      </span>
                    </div>
                    {isSearching && entry.secondaryTitle ? (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--paper-ink-muted)',
                          width: '100%',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          lineHeight: language === 'ur' ? 2.2 : 1.45,
                        }}
                      >
                        {entry.secondaryTitle}
                      </div>
                    ) : null}
                    {badgeText ? (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--paper-ink-muted)',
                          backgroundColor: 'var(--paper-highlight)',
                          padding: '3px 9px',
                          borderRadius: 9999,
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {badgeText}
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
