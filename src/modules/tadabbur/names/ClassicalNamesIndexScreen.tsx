/**
 * Taffarus Tadabbur — Classical Category-First Names Index Screen (Phase 5 + Audit #5)
 *
 *  - Pure language-specific alphabets (`EN`: 26, `AR`: pure 28, `UR`: 36)
 *  - Scrollable alphabet bar with fade edges & desktop left/right chevron controls
 *  - Filters stay closed while typing (open only via explicit Filter icon)
 *  - Custom `MonochromeDropdown` inside Filters popover + zero clipping on Starting Letter
 *  - Strictly inherits active paper theme (`var(--paper-*)`) with Nastaleeq Urdu priority
 *  - Real syllable phonetics, deduplicated `(normArabic, gender)` entries, exact-first ranking
 *  - Top-row popover flips cleanly below header (`safeTopOffset={72}`) with Copy + Share + Bookmark
 *  - Full URL sync (`?gender=`, `?letter=`, `?q=`, `?name=`, `?page=`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalContextPopover,
  ClassicalIndexTopBar,
  useReaderTheme,
  type ClassicalIndexEntry,
  type PopoverAnchorRect,
} from '../classical-engine';
import { MonochromeDropdown } from '../quran/MonochromeDropdown';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import type { NamesCategorySlug } from '../localized/tadabburLocalizedContent';
import {
  DEFAULT_NAMES_FILTER_STATE,
  buildNamesCategoryCatalog,
  countActiveNamesFilters,
  filterNamesEntries,
  type NamesCategoryDescriptor,
  type NamesHiddenFilterState,
} from '../phase5KnowledgeLogic';
import { MASAIL_URDU_FONT } from '../masail/masailScriptUtils';
import { AHKAM_AQIQAH_GUIDE_REGISTRY } from './data/ahkamAqiqahRegistry';
import { getAlphabetForScript } from './constants/alphabets';
import { resolveNamePhonetic, scoreNameSearchMatch } from './namesPolish';
import { NAME_ORIGINS, type NameEntry, type NameGender, type NameOrigin } from './types/names.types';
import { useClassicalNamesDataset } from './useClassicalNamesDataset';

export interface ClassicalNamesIndexScreenProps {
  onBackToHub: () => void;
  onOpenCategory: (
    categorySlug: NamesCategorySlug,
    initialFilters?: Partial<NamesHiddenFilterState>
  ) => void;
}

type NamesIndexRow =
  | { kind: 'category'; category: NamesCategoryDescriptor }
  | { kind: 'name_hit'; entry: NameEntry };

const ARABIC_SCRIPT_FONT = "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif";
const UI_CHROME_FONT =
  "'Inter', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', system-ui, sans-serif";

const NAMES_LANG_OPTIONS = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'ur', label: 'اردو', lang: 'ur' },
  { value: 'ar', label: 'العربية', lang: 'ar' },
] as const;

function readInitialNamesUrlState(): {
  filters: NamesHiddenFilterState;
  nameId: string | null;
} {
  if (typeof window === 'undefined') {
    return { filters: DEFAULT_NAMES_FILTER_STATE, nameId: null };
  }
  try {
    const sp = new URLSearchParams(window.location.search);
    const g = sp.get('gender');
    const gender: 'all' | NameGender = g === 'boy' || g === 'girl' ? g : 'all';
    const orig = sp.get('origin') || 'all';
    const origin: 'all' | NameOrigin = (NAME_ORIGINS as readonly string[]).includes(orig)
      ? (orig as NameOrigin)
      : 'all';
    return {
      filters: {
        query: (sp.get('q') || '').trim(),
        gender,
        origin,
        startingLetter: (sp.get('letter') || '').trim(),
        category: 'all',
      },
      nameId: sp.get('name')?.trim() || null,
    };
  } catch {
    return { filters: DEFAULT_NAMES_FILTER_STATE, nameId: null };
  }
}

function syncNamesUrlState(filters: NamesHiddenFilterState, openNameId?: string | null): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    if (filters.query.trim()) url.searchParams.set('q', filters.query.trim());
    else url.searchParams.delete('q');

    if (filters.gender !== 'all') url.searchParams.set('gender', filters.gender);
    else url.searchParams.delete('gender');

    if (filters.origin !== 'all') url.searchParams.set('origin', filters.origin);
    else url.searchParams.delete('origin');

    if (filters.startingLetter.trim()) url.searchParams.set('letter', filters.startingLetter.trim());
    else url.searchParams.delete('letter');

    if (openNameId) url.searchParams.set('name', openNameId);
    else url.searchParams.delete('name');

    const next = `${url.pathname}${url.search}${url.hash}`;
    const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== curr) {
      window.history.replaceState(null, '', next);
    }
  } catch {
    // ignore restricted history environments
  }
}

export const ClassicalNamesIndexScreen: React.FC<ClassicalNamesIndexScreenProps> = ({
  onBackToHub,
  onOpenCategory,
}) => {
  const { language, dir, isRtl, dict, formatNumber, selectLanguage } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('names', language);
  const dataset = useClassicalNamesDataset();

  const initialUrl = useMemo(() => readInitialNamesUrlState(), []);
  const [filters, setFilters] = useState<NamesHiddenFilterState>(initialUrl.filters);
  const [selectedPopover, setSelectedPopover] = useState<{
    entry: NameEntry;
    anchorRect: PopoverAnchorRect;
  } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<'copy' | 'share' | null>(null);
  const alphabetScrollRef = useRef<HTMLDivElement | null>(null);
  const restoredNameRef = useRef<boolean>(false);

  const activeFilterCount = useMemo(() => countActiveNamesFilters(filters), [filters]);
  const isFilteredOrSearching = filters.query.trim().length > 0 || activeFilterCount > 0;

  useEffect(() => {
    syncNamesUrlState(filters, selectedPopover?.entry.id ?? null);
  }, [filters, selectedPopover]);

  // Restore ?name=<id> popover once dataset hydrates
  useEffect(() => {
    if (restoredNameRef.current || !initialUrl.nameId || dataset.entries.length === 0) return;
    const match = dataset.entries.find((e) => e.id === initialUrl.nameId);
    if (match && typeof window !== 'undefined') {
      restoredNameRef.current = true;
      setSelectedPopover({
        entry: match,
        anchorRect: {
          left: Math.round(window.innerWidth / 2 - 120),
          top: 96,
          right: Math.round(window.innerWidth / 2 + 120),
          bottom: 140,
          width: 240,
          height: 44,
        },
      });
    }
  }, [initialUrl.nameId, dataset.entries]);

  const categories = useMemo(
    () =>
      buildNamesCategoryCatalog(
        dataset.entries,
        AHKAM_AQIQAH_GUIDE_REGISTRY.length,
        language,
        localized.pack
      ).filter((category) => category.count > 0),
    [dataset.entries, language, localized.pack]
  );

  const filteredNames = useMemo(() => {
    if (!isFilteredOrSearching) return [];
    return filterNamesEntries(dataset.entries, filters, language, localized.pack);
  }, [isFilteredOrSearching, dataset.entries, filters, language, localized.pack]);

  const genderLabelForToggle = useCallback(
    (g: 'all' | NameGender) => {
      if (g === 'all') return dict.all;
      if (language === 'en') return g === 'boy' ? 'Boys' : 'Girls';
      return g === 'boy' ? dict.boy : dict.girl;
    },
    [dict.all, dict.boy, dict.girl, language]
  );

  const wrappedEntries = useMemo<ClassicalIndexEntry<NamesIndexRow>[]>(() => {
    if (isFilteredOrSearching) {
      return filteredNames.map((entry, idx) => ({
        id: `name-hit:${entry.id}`,
        anchorId: `name-hit:${entry.id}`,
        number: idx + 1,
        primaryTitle: localized.resolveNameDisplay(entry),
        secondaryTitle: localized.resolveNameMeaningText(entry),
        metaText: entry.gender === 'boy' ? dict.boy : dict.girl,
        data: { kind: 'name_hit', entry },
      }));
    }
    return categories.map((cat, idx) => ({
      id: `names-cat:${cat.slug}`,
      anchorId: `names-cat:${cat.slug}`,
      number: idx + 1,
      primaryTitle: cat.title,
      metaText: formatNumber(cat.count),
      data: { kind: 'category', category: cat },
    }));
  }, [
    isFilteredOrSearching,
    filteredNames,
    categories,
    localized,
    dict.boy,
    dict.girl,
    formatNumber,
  ]);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_NAMES_FILTER_STATE);
    setSelectedPopover(null);
  }, []);

  const alphabetScript = language === 'ar' ? 'ar' : language === 'ur' ? 'ur' : 'en';
  const alphabet = getAlphabetForScript(alphabetScript);

  const scrollAlphabetBy = useCallback(
    (delta: number) => {
      const el = alphabetScrollRef.current;
      if (!el) return;
      el.scrollBy({ left: isRtl ? -delta : delta, behavior: 'smooth' });
    },
    [isRtl]
  );

  const categoryDropdownOptions = useMemo(
    () =>
      categories
        .filter((c) => c.slug !== 'ahkam')
        .map((cat) => ({
          value: cat.slug,
          label: `${cat.title} (${formatNumber(cat.count)})`,
          lang: language,
        })),
    [categories, formatNumber, language]
  );

  const categoriesCountLabel = useMemo(() => {
    const n = formatNumber(categories.length);
    if (language === 'ur') return `${n} زمرے`;
    if (language === 'ar') return `${n} تصنيفات`;
    return `${n} Categories`;
  }, [categories.length, formatNumber, language]);

  const namesResultCountLabel = useMemo(() => {
    const n = filteredNames.length;
    if (language === 'ur') return `${formatNumber(n)} نام`;
    if (language === 'ar') return `${formatNumber(n)} اسم`;
    return `${formatNumber(n)} ${n === 1 ? 'name' : 'names'}`;
  }, [filteredNames.length, formatNumber, language]);

  const filterDrawerContent = (
    <div
      data-testid="names-hidden-filter-panel"
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      {/* Gender */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.gender}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['all', 'boy', 'girl'] as Array<'all' | NameGender>).map((g) => {
            const active = filters.gender === g;
            return (
              <button
                key={g}
                type="button"
                data-testid={`names-filter-gender-${g}`}
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, gender: g }))}
                style={{
                  height: 30,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {genderLabelForToggle(g)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Origin */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.origin}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="names-filter-origin-all"
            aria-pressed={filters.origin === 'all'}
            onClick={() => setFilters((prev) => ({ ...prev, origin: 'all' }))}
            style={{
              height: 28,
              paddingInline: 12,
              borderRadius: 6,
              border:
                filters.origin === 'all'
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
              backgroundColor:
                filters.origin === 'all' ? 'var(--paper-highlight)' : 'var(--paper-surface)',
              color: filters.origin === 'all' ? 'var(--paper-accent)' : 'var(--paper-ink)',
              fontSize: 12,
              fontWeight: filters.origin === 'all' ? 600 : 500,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {dict.all}
          </button>
          {NAME_ORIGINS.map((orig: NameOrigin) => {
            const active = filters.origin === orig;
            return (
              <button
                key={orig}
                type="button"
                data-testid={`names-filter-origin-${orig}`}
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, origin: orig }))}
                style={{
                  height: 28,
                  paddingInline: 12,
                  borderRadius: 6,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {localized.resolveNameOrigin(orig)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category (Custom Monochrome Dropdown — zero OS <select> chrome) */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {language === 'ur' ? 'زمرہ' : language === 'ar' ? 'التصنيف' : 'Category'}
        </div>
        <MonochromeDropdown
          ariaLabel="Category"
          testId="names-filter-category-select"
          value={filters.category}
          options={categoryDropdownOptions}
          maxWidth="100%"
          onChange={(val) =>
            setFilters((prev) => ({
              ...prev,
              category: val as NamesCategorySlug,
            }))
          }
        />
      </div>

      {/* Starting Letter (Zero height clipping) */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--paper-ink-muted)', marginBottom: 4 }}>
          {dict.startingLetter}
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="names-filter-letter-all"
            aria-pressed={filters.startingLetter === ''}
            onClick={() => setFilters((prev) => ({ ...prev, startingLetter: '' }))}
            style={{
              minWidth: 32,
              height: 28,
              paddingInline: 8,
              borderRadius: 4,
              border:
                filters.startingLetter === ''
                  ? '1px solid var(--paper-accent)'
                  : '1px solid var(--paper-border-secondary)',
              backgroundColor:
                filters.startingLetter === '' ? 'var(--paper-highlight)' : 'var(--paper-surface)',
              color: filters.startingLetter === '' ? 'var(--paper-accent)' : 'var(--paper-ink)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {dict.all}
          </button>
          {alphabet.map((letter) => {
            const active = filters.startingLetter === letter;
            return (
              <button
                key={letter}
                type="button"
                data-testid={`names-filter-letter-${letter}`}
                aria-pressed={active}
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    startingLetter: active ? '' : letter,
                  }))
                }
                style={{
                  minWidth: 28,
                  height: 28,
                  borderRadius: 4,
                  border: active
                    ? '1px solid var(--paper-accent)'
                    : '1px solid var(--paper-border-secondary)',
                  backgroundColor: active ? 'var(--paper-highlight)' : 'var(--paper-surface)',
                  color: active ? 'var(--paper-accent)' : 'var(--paper-ink)',
                  fontSize: alphabetScript === 'en' ? 12 : 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily:
                    alphabetScript === 'ar'
                      ? ARABIC_SCRIPT_FONT
                      : alphabetScript === 'ur'
                        ? MASAIL_URDU_FONT
                        : UI_CHROME_FONT,
                }}
              >
                {letter}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const handleShareName = useCallback(
    async (e: NameEntry) => {
      const url =
        typeof window !== 'undefined'
          ? `${window.location.origin}/tadabbur/names?name=${encodeURIComponent(e.id)}`
          : `/tadabbur/names?name=${encodeURIComponent(e.id)}`;
      try {
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({
            title: `${e.english} (${e.arabic})`,
            text: localized.resolveNameMeaningText(e),
            url,
          });
          return;
        }
      } catch {
        // user cancelled or unavailable
      }
      navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedFlag('share');
    },
    [localized]
  );

  const langOptionValue = language === 'ur' || language === 'ar' ? language : 'en';

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-names-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={filters.query}
          onSearchChange={(q) => setFilters((prev) => ({ ...prev, query: q }))}
          searchPlaceholder={dict.searchNamesPlaceholder}
          filterSlot={filterDrawerContent}
          activeFilterCount={activeFilterCount}
          onResetFilters={handleResetFilters}
          resetLabel={dict.reset}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <MonochromeDropdown
              ariaLabel="Names language"
              testId="names-index-language-dropdown"
              value={langOptionValue}
              options={NAMES_LANG_OPTIONS}
              maxWidth={112}
              onChange={(val) => {
                if (val === 'en' || val === 'ur' || val === 'ar') {
                  selectLanguage(val);
                  setFilters((prev) => ({ ...prev, startingLetter: '' }));
                }
              }}
            />
          }
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="names-index-frame"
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
            gap: 18,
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
              {dict.names}
            </h1>
            {isFilteredOrSearching ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <span
                  data-testid="names-index-result-count"
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--paper-ink-muted)',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {namesResultCountLabel}
                </span>
                <button
                  type="button"
                  data-testid="names-index-open-filtered-grid"
                  onClick={() => onOpenCategory(filters.category, filters)}
                  style={{
                    border: '1px solid var(--paper-border-secondary)',
                    backgroundColor: 'var(--paper-surface)',
                    color: 'var(--paper-ink)',
                    borderRadius: 9999,
                    padding: '6px 14px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: UI_CHROME_FONT,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dict.allNames}
                </button>
              </div>
            ) : (
              <span
                data-testid="names-index-categories-count"
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--paper-ink-muted)',
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                {categoriesCountLabel}
              </span>
            )}
          </div>

          {/* Gender Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(['all', 'boy', 'girl'] as Array<'all' | NameGender>).map((g) => {
              const active = filters.gender === g;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((prev) => ({ ...prev, gender: g }))}
                  style={{
                    height: 34,
                    paddingInline: 16,
                    borderRadius: 9999,
                    border: active
                      ? '1px solid var(--paper-accent)'
                      : '1px solid var(--paper-border-secondary)',
                    backgroundColor: active ? 'var(--paper-ink)' : 'var(--paper-surface)',
                    color: active ? 'var(--paper-bg)' : 'var(--paper-ink)',
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                    fontStyle: 'normal',
                  }}
                >
                  {genderLabelForToggle(g)}
                </button>
              );
            })}
          </div>

          {/* Scrollable Alphabetical Letter Strip with Fade Edges & Desktop Chevrons */}
          <div
            data-testid="names-alphabet-bar"
            data-script={alphabetScript}
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <button
              type="button"
              data-testid="names-alphabet-scroll-prev"
              aria-label="Scroll letters back"
              onClick={() => scrollAlphabetBy(-260)}
              style={{
                width: 28,
                height: 32,
                borderRadius: 8,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isRtl ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>

            <div
              ref={alphabetScrollRef}
              className="encore-no-scrollbar"
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                overflowX: 'auto',
                paddingBlock: 2,
                paddingInline: 4,
                maskImage:
                  'linear-gradient(to right, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%)',
              }}
            >
              <button
                type="button"
                aria-pressed={filters.startingLetter === ''}
                onClick={() => setFilters((prev) => ({ ...prev, startingLetter: '' }))}
                style={{
                  flexShrink: 0,
                  height: 32,
                  paddingInline: 12,
                  borderRadius: 9999,
                  border:
                    filters.startingLetter === ''
                      ? '1px solid var(--paper-accent)'
                      : '1px solid var(--paper-border-secondary)',
                  backgroundColor:
                    filters.startingLetter === '' ? 'var(--paper-ink)' : 'var(--paper-surface)',
                  color:
                    filters.startingLetter === '' ? 'var(--paper-bg)' : 'var(--paper-ink-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: UI_CHROME_FONT,
                }}
              >
                {dict.all}
              </button>
              {alphabet.map((letter) => {
                const active = filters.startingLetter === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    data-testid={`names-strip-letter-${letter}`}
                    aria-pressed={active}
                    onClick={() =>
                      setFilters((prev) => ({
                        ...prev,
                        startingLetter: prev.startingLetter === letter ? '' : letter,
                      }))
                    }
                    style={{
                      flexShrink: 0,
                      minWidth: 32,
                      height: 32,
                      paddingInline: 8,
                      borderRadius: 8,
                      border: active
                        ? '1px solid var(--paper-accent)'
                        : '1px solid var(--paper-border-secondary)',
                      backgroundColor: active ? 'var(--paper-ink)' : 'var(--paper-surface)',
                      color: active ? 'var(--paper-bg)' : 'var(--paper-ink)',
                      fontSize: alphabetScript === 'en' ? 12 : 15,
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily:
                        alphabetScript === 'ar'
                          ? ARABIC_SCRIPT_FONT
                          : alphabetScript === 'ur'
                            ? MASAIL_URDU_FONT
                            : UI_CHROME_FONT,
                    }}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="names-alphabet-scroll-next"
              aria-label="Scroll letters forward"
              onClick={() => scrollAlphabetBy(260)}
              style={{
                width: 28,
                height: 32,
                borderRadius: 8,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isRtl ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
            </button>
          </div>

          {wrappedEntries.length === 0 ? (
            <div
              data-testid="names-index-empty"
              style={{
                padding: '64px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              <span>{dict.noResults}</span>
              {isFilteredOrSearching ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  style={{
                    border: '1px solid var(--paper-border-secondary)',
                    backgroundColor: 'var(--paper-surface)',
                    color: 'var(--paper-ink)',
                    borderRadius: 9999,
                    padding: '6px 14px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: UI_CHROME_FONT,
                  }}
                >
                  {dict.reset}
                </button>
              ) : null}
            </div>
          ) : (
            <div
              data-testid="names-index-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))',
                gap: 12,
                alignContent: 'start',
              }}
            >
              {wrappedEntries.map((entry) => {
                const row = entry.data;
                if (row.kind === 'category') {
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className="taffarus-surah-card"
                      data-testid={`names-category-row-${row.category.slug}`}
                      onClick={() => onOpenCategory(row.category.slug)}
                      style={{
                        width: '100%',
                        padding: 16,
                        borderRadius: 12,
                        border: '1px solid var(--paper-border-secondary)',
                        backgroundColor: 'var(--paper-surface)',
                        color: 'var(--paper-ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'start',
                        fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                        fontStyle: 'normal',
                      }}
                    >
                      <span
                        style={{
                          fontSize: language === 'ur' ? 16 : 15,
                          fontWeight: language === 'ur' ? 400 : 600,
                          color: 'var(--paper-ink)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          lineHeight: language === 'ur' ? 2.2 : 1.35,
                        }}
                      >
                        {entry.primaryTitle}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--paper-ink-muted)',
                          backgroundColor: 'var(--paper-highlight)',
                          padding: '3px 10px',
                          borderRadius: 9999,
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                          fontFamily: UI_CHROME_FONT,
                        }}
                      >
                        {entry.metaText}
                      </span>
                    </button>
                  );
                }

                const nameEntry = row.entry;
                const matchKind = filters.query.trim()
                  ? scoreNameSearchMatch(
                      nameEntry,
                      filters.query,
                      localized.resolveNameMeaningText(nameEntry),
                      localized.resolveNameRegional(nameEntry)
                    ).matchKind
                  : 'none';
                const matchTag =
                  matchKind === 'exact'
                    ? 'Exact'
                    : matchKind === 'context'
                      ? 'Context'
                      : null;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="taffarus-surah-card"
                    data-testid={`names-search-hit-${nameEntry.id}`}
                    onClick={(ev) => {
                      const rect = ev.currentTarget.getBoundingClientRect();
                      setCopiedFlag(null);
                      setSelectedPopover({
                        entry: nameEntry,
                        anchorRect: {
                          left: rect.left,
                          top: rect.top,
                          right: rect.right,
                          bottom: rect.bottom,
                          width: rect.width,
                          height: rect.height,
                        },
                      });
                    }}
                    style={{
                      width: '100%',
                      padding: 16,
                      borderRadius: 12,
                      border: '1px solid var(--paper-border-secondary)',
                      backgroundColor: 'var(--paper-surface)',
                      color: 'var(--paper-ink)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'start',
                      fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                      fontStyle: 'normal',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: language === 'ur' ? 400 : 600, color: 'var(--paper-ink)' }}>
                          {localized.resolveNameDisplay(nameEntry)}
                        </span>
                        {language !== 'ar' ? (
                          <span
                            dir="rtl"
                            lang="ar"
                            style={{
                              fontFamily: ARABIC_SCRIPT_FONT,
                              fontSize: 15,
                              color: 'var(--paper-ink-muted)',
                            }}
                          >
                            {nameEntry.arabic}
                          </span>
                        ) : null}
                        {matchTag && language === 'en' ? (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              color: matchKind === 'exact' ? 'var(--paper-accent)' : 'var(--paper-ink-muted)',
                              fontFamily: UI_CHROME_FONT,
                            }}
                          >
                            {matchTag}
                          </span>
                        ) : null}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--paper-ink-muted)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          lineHeight: language === 'ur' ? 2.15 : 1.4,
                          marginTop: 2,
                        }}
                      >
                        {localized.resolveNameMeaningText(nameEntry)}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--paper-ink-muted)',
                        flexShrink: 0,
                        fontFamily: UI_CHROME_FONT,
                      }}
                    >
                      {nameEntry.gender === 'boy' ? dict.boy : dict.girl}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ClassicalContextPopover
        open={Boolean(selectedPopover)}
        anchorRect={selectedPopover?.anchorRect ?? null}
        safeTopOffset={72}
        pageKey={`names-idx-${filters.query}-${activeFilterCount}`}
        onClose={() => setSelectedPopover(null)}
        title={selectedPopover ? localized.resolveNameDisplay(selectedPopover.entry) : undefined}
        testId="names-index-detail-popover"
      >
        {selectedPopover ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <div
              dir="rtl"
              lang="ar"
              style={{
                fontFamily: ARABIC_SCRIPT_FONT,
                fontSize: 22,
                color: 'var(--paper-accent)',
              }}
            >
              {selectedPopover.entry.arabic}
            </div>
            <div>
              <strong>{dict.meaning}:</strong>{' '}
              <span
                style={{
                  fontFamily: language === 'ur' ? MASAIL_URDU_FONT : UI_CHROME_FONT,
                  lineHeight: language === 'ur' ? 2.3 : 1.45,
                }}
              >
                {localized.resolveNameMeaningText(selectedPopover.entry)}
              </span>
            </div>
            <div data-testid="names-popover-phonetic">
              <strong>{dict.pronunciation}:</strong>{' '}
              <span>{resolveNamePhonetic(selectedPopover.entry)}</span>
            </div>
            <div>
              <strong>{dict.origin}:</strong> {localized.resolveNameOrigin(selectedPopover.entry.origin)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                aria-label={copiedFlag === 'copy' ? dict.copied : dict.copy}
                onClick={() => {
                  const e = selectedPopover.entry;
                  navigator.clipboard
                    ?.writeText(
                      `${e.english} (${e.arabic}) [${resolveNamePhonetic(e)}] — ${localized.resolveNameMeaningText(e)}`
                    )
                    .catch(() => {});
                  setCopiedFlag('copy');
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: UI_CHROME_FONT,
                }}
              >
                {copiedFlag === 'copy' ? dict.copied : dict.copy}
              </button>
              <button
                type="button"
                data-testid="names-index-popover-share"
                aria-label="Share"
                onClick={() => {
                  void handleShareName(selectedPopover.entry);
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-border-secondary)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-ink)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: UI_CHROME_FONT,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Share2 size={12} />
                <span>{copiedFlag === 'share' ? dict.copied : 'Share'}</span>
              </button>
              <button
                type="button"
                aria-label={
                  dataset.isShortlisted(selectedPopover.entry) ? dict.bookmarked : dict.bookmark
                }
                aria-pressed={dataset.isShortlisted(selectedPopover.entry)}
                onClick={() => {
                  dataset.toggleShortlist(selectedPopover.entry).catch(() => {});
                }}
                style={{
                  height: 28,
                  paddingInline: 10,
                  borderRadius: 6,
                  border: '1px solid var(--paper-accent)',
                  backgroundColor: 'var(--paper-highlight)',
                  color: 'var(--paper-accent)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: UI_CHROME_FONT,
                }}
              >
                {dataset.isShortlisted(selectedPopover.entry) ? '★' : dict.bookmark}
              </button>
            </div>
          </div>
        ) : null}
      </ClassicalContextPopover>
    </ClassicalBookShell>
  );
};
