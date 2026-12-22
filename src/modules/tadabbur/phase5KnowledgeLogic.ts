/**
 * Taffarus Tadabbur Phase 5 — Pure Knowledge Module Logic (`phase5KnowledgeLogic.ts`)
 *
 * Decoupled, deterministic, 100% unit-testable logic powering:
 *  - Fiqh: topic index, universal deep search (chapters, ruling titles, full text), reader entries
 *  - Ibadah: unified index (17 guides + 9 Du'a collections), universal deep search, reader blocks
 *  - Names: Category-First catalog, hidden-filter engine (gender, origin, starting letter, category,
 *    deep search across spellings/meanings/pronunciation), and overflow-safe classical grid planner
 *    (5x10 default 50/page on desktop, 3 cols tablet, 2 cols mobile)
 *  - Books: unified library filtering & route normalization
 */

import type { TadabburLanguageCode } from './language/tadabburLanguageRegistry';
import {
  filterVerifiedFiqhEntries,
  matchesFiqhQueryWithSynonyms,
} from './fiqh/fiqhIntegrity';
import { scoreNameSearchMatch } from './names/namesPolish';
import type { ClassicalIndexEntry, ClassicalReaderItem, FontScaleStep } from './classical-engine/types';
import {
  resolveFiqhCategoryTitle,
  resolveFiqhRulingFields,
  resolveIbadahDuaCategoryTitle,
  resolveIbadahDuaFields,
  resolveIbadahGuideGroupTitle,
  resolveIbadahGuideTitle,
  resolveNameMeaning,
  resolveNameRegionalSpelling,
  resolveNamesCategoryTitle,
  type LocalizedContentPack,
  type NamesCategorySlug,
} from './localized/tadabburLocalizedContent';
import type { MasailCategory, MasailEntry } from './masail/types';
import type { DuaCategoryId, DuaItem, GuideRecord } from './ibadah/types/ibadah.types';
import { DUA_CATEGORY_IDS } from './ibadah/types/ibadah.types';
import type { NameEntry, NameGender, NameOrigin } from './names/types/names.types';
import type { NamesPerPageDensity } from './localized/useTadabburModulePreference';

function normalizeQuery(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ============================================================================
 * 1. FIQH — Index & Deep Search Logic
 * ============================================================================ */

export interface FiqhSearchResult {
  kind: 'category' | 'ruling';
  id: string;
  categorySlug: string;
  title: string;
  subtitle: string;
  badgeText: string;
  ruling?: MasailEntry;
  category?: MasailCategory;
}

export function buildFiqhCategoryIndexItems(
  categories: readonly MasailCategory[],
  entries: readonly MasailEntry[],
  language: TadabburLanguageCode,
  rulingsUnitLabel: string,
  pack?: LocalizedContentPack
): ClassicalIndexEntry<MasailCategory>[] {
  const verifiedEntries = filterVerifiedFiqhEntries(entries);
  const countsByCategory = new Map<string, number>();
  for (const entry of verifiedEntries) {
    countsByCategory.set(
      entry.category_slug,
      (countsByCategory.get(entry.category_slug) ?? 0) + 1
    );
  }

  return categories.map((cat, idx) => {
    const liveCount = countsByCategory.get(cat.slug) ?? 0;
    const subPreview = cat.subcategories
      .slice(0, 2)
      .map((s) => (language === 'ur' ? s.label_ur : s.label_en))
      .join(' · ');
    return {
      id: cat.slug,
      anchorId: `fiqh-cat:${cat.slug}`,
      number: idx + 1,
      primaryTitle: resolveFiqhCategoryTitle(cat, language, pack),
      secondaryTitle: subPreview,
      metaText: liveCount > 0
        ? [liveCount, language === 'en' && liveCount === 1 ? 'Ruling' : rulingsUnitLabel].join(' ')
        : undefined,
      data: cat,
    };
  });
}

export function deepSearchFiqh(
  query: string,
  categories: readonly MasailCategory[],
  entries: readonly MasailEntry[],
  language: TadabburLanguageCode,
  pack?: LocalizedContentPack
): FiqhSearchResult[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const verifiedEntries = filterVerifiedFiqhEntries(entries);
  const results: Array<{ score: number; item: FiqhSearchResult }> = [];

  for (const cat of categories) {
    const localizedTitle = resolveFiqhCategoryTitle(cat, language, pack);
    const haystack = normalizeQuery(
      [
        localizedTitle,
        cat.label_en,
        cat.label_ur,
        cat.slug.replace(/-/g, ' '),
        ...cat.subcategories.flatMap((s) => [s.label_en, s.label_ur]),
      ].join(' ')
    );
    if (matchesFiqhQueryWithSynonyms(q, haystack)) {
      const exactTitle = normalizeQuery(localizedTitle).includes(q);
      results.push({
        score: exactTitle ? 120 : 85,
        item: {
          kind: 'category',
          id: `cat:${cat.slug}`,
          categorySlug: cat.slug,
          title: localizedTitle,
          subtitle: cat.subcategories
            .slice(0, 2)
            .map((s) => (language === 'ur' ? s.label_ur : s.label_en))
            .join(' · '),
          badgeText: `${cat.subcategories.length}`,
          category: cat,
        },
      });
    }
  }

  for (const entry of verifiedEntries) {
    const localized = resolveFiqhRulingFields(entry, language, pack);
    const haystack = normalizeQuery(
      [
        localized.title,
        localized.shortAnswer,
        localized.verbatimText,
        entry.category_slug.replace(/-/g, ' '),
        entry.title_en,
        entry.title_ur || '',
        entry.short_answer_en,
        entry.short_answer_ur || '',
        entry.verbatim_text,
        entry.user_questions_text,
        entry.ruling_tag || '',
        entry.conditions.join(' '),
      ].join(' ')
    );

    if (matchesFiqhQueryWithSynonyms(q, haystack)) {
      const titleHit =
        normalizeQuery(localized.title).includes(q) ||
        normalizeQuery(entry.title_en).includes(q);
      results.push({
        score: titleHit ? 110 : 65,
        item: {
          kind: 'ruling',
          id: `ruling:${entry.id}`,
          categorySlug: entry.category_slug,
          title: localized.title,
          subtitle: localized.shortAnswer,
          badgeText: entry.ruling_tag || localized.bookTitle,
          ruling: entry,
        },
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.map((r) => r.item);
}

export function buildFiqhReaderItems(
  entries: readonly MasailEntry[],
  language: TadabburLanguageCode,
  pack?: LocalizedContentPack
): ClassicalReaderItem<{ entry: MasailEntry; index: number }>[] {
  return entries.map((entry, idx) => {
    const resolved = resolveFiqhRulingFields(entry, language, pack);
    return {
      anchorId: `fiqh:${entry.id}`,
      splittableText: resolved.verbatimText,
      splittableTranslation: resolved.shortAnswer,
      data: { entry, index: idx + 1 },
    };
  });
}

/* ============================================================================
 * 2. IBADAH — Unified Guide & Du'a Index + Deep Search Logic
 * ============================================================================ */

export interface IbadahIndexSection {
  id: string;
  sectionType: 'guide' | 'dua_category';
  sectionId: string;
  title: string;
  subtitle: string;
  count: number;
  badgeText: string;
}

export function buildIbadahUnifiedSections(
  guides: readonly GuideRecord[],
  duas: readonly DuaItem[],
  language: TadabburLanguageCode,
  labels: { guidesLabel: string; duasLabel: string },
  pack?: LocalizedContentPack
): IbadahIndexSection[] {
  const sections: IbadahIndexSection[] = [];

  for (const guide of guides) {
    const variantKeys = Object.keys(guide.variants || {});
    const primaryVariant = variantKeys[0] ? guide.variants[variantKeys[0]] : undefined;
    const stepCount = primaryVariant?.steps?.length ?? 0;
    sections.push({
      id: `guide:${guide.id}`,
      sectionType: 'guide',
      sectionId: guide.id,
      title: resolveIbadahGuideTitle(guide, language, pack),
      subtitle: resolveIbadahGuideGroupTitle(guide.group, language, pack),
      count: stepCount,
      badgeText: labels.guidesLabel,
    });
  }

  const duaCounts = new Map<DuaCategoryId, number>();
  for (const dua of duas) {
    duaCounts.set(dua.categoryId, (duaCounts.get(dua.categoryId) ?? 0) + 1);
  }

  for (const catId of DUA_CATEGORY_IDS) {
    const count = duaCounts.get(catId) ?? 0;
    sections.push({
      id: `dua:${catId}`,
      sectionType: 'dua_category',
      sectionId: catId,
      title: resolveIbadahDuaCategoryTitle(catId, language, pack),
      subtitle: labels.duasLabel,
      count,
      badgeText: `${count} ${labels.duasLabel}`,
    });
  }

  return sections;
}

export interface IbadahDeepSearchHit {
  id: string;
  sectionType: 'guide' | 'dua_category';
  sectionId: string;
  focusItemId?: string;
  title: string;
  subtitle: string;
  badgeText: string;
}

export function deepSearchIbadah(
  query: string,
  guides: readonly GuideRecord[],
  duas: readonly DuaItem[],
  language: TadabburLanguageCode,
  labels: { guidesLabel: string; duasLabel: string },
  pack?: LocalizedContentPack
): IbadahDeepSearchHit[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const tokens = q.split(' ').filter(Boolean);
  const scored: Array<{ score: number; hit: IbadahDeepSearchHit }> = [];

  for (const guide of guides) {
    const title = resolveIbadahGuideTitle(guide, language, pack);
    const groupTitle = resolveIbadahGuideGroupTitle(guide.group, language, pack);
    const allStepsText = Object.values(guide.variants || {})
      .flatMap((v) => v?.steps ?? [])
      .map((s) =>
        [
          s.heading.en,
          s.heading.ur,
          s.instruction.en,
          s.instruction.ur,
          s.arabic || '',
          s.transliteration || '',
          s.translation?.en || '',
          s.translation?.ur || '',
        ].join(' ')
      )
      .join(' ');

    const haystack = normalizeQuery(
      [title, guide.title.en, guide.title.ur, groupTitle, allStepsText].join(' ')
    );

    if (tokens.every((t) => haystack.includes(t))) {
      const titleMatch = normalizeQuery(title).includes(q);
      scored.push({
        score: titleMatch ? 120 : 75,
        hit: {
          id: `guide:${guide.id}`,
          sectionType: 'guide',
          sectionId: guide.id,
          title,
          subtitle: groupTitle,
          badgeText: labels.guidesLabel,
        },
      });
    }
  }

  for (const dua of duas) {
    const resolved = resolveIbadahDuaFields(dua, language, pack);
    const catTitle = resolveIbadahDuaCategoryTitle(dua.categoryId, language, pack);
    const haystack = normalizeQuery(
      [
        resolved.title,
        resolved.translation,
        resolved.virtueNote,
        dua.title.en,
        dua.title.ur,
        dua.arabic || '',
        dua.transliteration,
        dua.translation.en,
        dua.translation.ur,
        dua.romanUrduKeywords.join(' '),
        dua.citation.sourceBook,
        catTitle,
      ].join(' ')
    );

    if (tokens.every((t) => haystack.includes(t))) {
      const titleMatch = normalizeQuery(resolved.title).includes(q);
      scored.push({
        score: titleMatch ? 115 : 85,
        hit: {
          id: `dua:${dua.id}`,
          sectionType: 'dua_category',
          sectionId: dua.categoryId,
          focusItemId: dua.id,
          title: resolved.title,
          subtitle: resolved.translation || dua.transliteration,
          badgeText: catTitle,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.hit);
}

/* ============================================================================
 * 3. NAMES — Category-First Index, Hidden Filters & 5×10 Classical Grid Planner
 * ============================================================================ */

export interface NamesCategoryDescriptor {
  slug: NamesCategorySlug;
  group: 'all' | 'tier' | 'role' | 'origin' | 'quranic' | 'ahkam';
  count: number;
  title: string;
}

export const NAMES_ORDERED_CATEGORIES: ReadonlyArray<{
  slug: NamesCategorySlug;
  group: NamesCategoryDescriptor['group'];
}> = [
  { slug: 'all', group: 'all' },
  { slug: 'anbiya', group: 'tier' },
  { slug: 'righteous_pre_islam', group: 'tier' },
  { slug: 'ashab', group: 'tier' },
  { slug: 'awliya', group: 'tier' },
  { slug: 'quranic', group: 'quranic' },
  { slug: 'general_dictionary', group: 'tier' },
  { slug: 'scholar_muhaddith', group: 'role' },
  { slug: 'commander_leader', group: 'role' },
  { slug: 'pious_trader', group: 'role' },
  { slug: 'arabic', group: 'origin' },
  { slug: 'turkish', group: 'origin' },
  { slug: 'persian_urdu', group: 'origin' },
  { slug: 'kurdish_central_asian', group: 'origin' },
  { slug: 'malay_bosnian_other', group: 'origin' },
  { slug: 'ahkam', group: 'ahkam' },
] as const;

export function entryMatchesNamesCategory(
  entry: NameEntry,
  category: NamesCategorySlug
): boolean {
  if (category === 'all') return true;
  if (category === 'quranic') return entry.isQuranic;
  if (
    category === 'anbiya' ||
    category === 'righteous_pre_islam' ||
    category === 'ashab' ||
    category === 'awliya' ||
    category === 'general_dictionary'
  ) {
    return entry.tier === category;
  }
  if (
    category === 'scholar_muhaddith' ||
    category === 'commander_leader' ||
    category === 'pious_trader'
  ) {
    return entry.roleTag === category;
  }
  if (
    category === 'arabic' ||
    category === 'turkish' ||
    category === 'persian_urdu' ||
    category === 'kurdish_central_asian' ||
    category === 'malay_bosnian_other'
  ) {
    return entry.origin === category;
  }
  return false;
}

export function buildNamesCategoryCatalog(
  entries: readonly NameEntry[],
  ahkamCount: number,
  language: TadabburLanguageCode,
  pack?: LocalizedContentPack
): NamesCategoryDescriptor[] {
  return NAMES_ORDERED_CATEGORIES.map(({ slug, group }) => {
    const count =
      slug === 'ahkam'
        ? ahkamCount
        : entries.filter((e) => entryMatchesNamesCategory(e, slug)).length;
    return {
      slug,
      group,
      count,
      title: resolveNamesCategoryTitle(slug, language, pack),
    };
  });
}

export interface NamesHiddenFilterState {
  query: string;
  gender: 'all' | NameGender;
  origin: 'all' | NameOrigin;
  startingLetter: string; // '' = all
  category: NamesCategorySlug;
}

export const DEFAULT_NAMES_FILTER_STATE: NamesHiddenFilterState = {
  query: '',
  gender: 'all',
  origin: 'all',
  startingLetter: '',
  category: 'all',
};

export function countActiveNamesFilters(state: NamesHiddenFilterState): number {
  let count = 0;
  if (state.gender !== 'all') count += 1;
  if (state.origin !== 'all') count += 1;
  if (state.startingLetter.trim().length > 0) count += 1;
  if (state.category !== 'all') count += 1;
  return count;
}

export function filterNamesEntries(
  entries: readonly NameEntry[],
  filters: NamesHiddenFilterState,
  language: TadabburLanguageCode,
  pack?: LocalizedContentPack
): NameEntry[] {
  const q = normalizeQuery(filters.query);
  const letter = filters.startingLetter.trim();
  const letterLower = letter.toLowerCase();
  const normArChar = (ch: string) =>
    ch.replace(/[أإآٱ]/gu, 'ا').replace(/[ىی]/gu, 'ي').replace(/ک/gu, 'ك').replace(/ة|ہ/gu, 'ه');
  const normLetter = normArChar(letter);

  const scored: Array<{ entry: NameEntry; score: number }> = [];

  for (const entry of entries) {
    if (filters.category !== 'all' && filters.category !== 'ahkam') {
      if (!entryMatchesNamesCategory(entry, filters.category)) continue;
    }
    if (filters.gender !== 'all' && entry.gender !== filters.gender) {
      continue;
    }
    if (filters.origin !== 'all' && entry.origin !== filters.origin) {
      continue;
    }
    if (letter) {
      const enMatch = entry.firstLetterEn.toLowerCase() === letterLower;
      const urMatch = normArChar(entry.firstLetterUr) === normLetter;
      const arPlain = entry.arabic.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').trim();
      const arStart = normArChar(arPlain).startsWith(normLetter);
      if (!enMatch && !urMatch && !arStart) continue;
    }
    if (q) {
      const meaning = resolveNameMeaning(entry, language, pack);
      const regional = resolveNameRegionalSpelling(entry, language);
      const res = scoreNameSearchMatch(entry, filters.query, meaning, regional);
      if (res.score <= 0) continue;
      scored.push({ entry, score: res.score });
    } else {
      scored.push({ entry, score: 1 });
    }
  }

  if (q) {
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.entry.english.localeCompare(b.entry.english);
    });
  }
  return scored.map((s) => s.entry);
}

/* ============================================================================
 * 4. NAMES RESPONSIVE 5×10 CLASSICAL GRID PLANNER (ZERO BORDER OVERFLOW)
 * ============================================================================ */

export interface NamesGridLayoutInput {
  availableWidth: number;
  availableHeight: number;
  requestedPerPage: NamesPerPageDensity;
  fontStep: FontScaleStep;
  showMeaning: boolean;
  showPronunciation: boolean;
  showRegionalSpelling: boolean;
}

export interface NamesGridLayoutPlan {
  columns: number;
  rows: number;
  itemsPerPage: number;
  cellHeightPx: number;
  subdivided: boolean;
}

/**
 * Computes responsive columns & overflow-safe rows for the Names classical grid:
 *  - Desktop (>= 1024px): 5 columns (default 50/page -> 5 × 10 when vertical budget fits)
 *  - Tablet (640–1023px): 3 columns
 *  - Mobile (< 640px): 2 columns
 *  - Automatically subdivides rows/page when optional toggles or larger font scales
 *    expand cell heights so ZERO cell ever crosses or clips the ornamental border.
 */
export function computeNamesGridLayout(input: NamesGridLayoutInput): NamesGridLayoutPlan {
  const width = Math.max(240, input.availableWidth);
  const height = Math.max(200, input.availableHeight);

  const columns = width >= 780 ? 5 : width >= 520 ? 3 : 2;
  const maxRowsByRequest = Math.max(1, Math.ceil(input.requestedPerPage / columns));

  // Estimate compact minimum cell height in px based on enabled toggles + font scale step
  const fontScaleRatio = 1 + (input.fontStep - 2) * 0.1; // steps 0..6 -> 0.8..1.4
  let baseCellHeight = 36; // Primary name line + cell padding
  if (input.showMeaning) baseCellHeight += 15;
  if (input.showPronunciation) baseCellHeight += 13;
  if (input.showRegionalSpelling) baseCellHeight += 14;

  const gapPx = 6;
  const minCellHeight = Math.ceil(baseCellHeight * Math.max(0.85, fontScaleRatio));
  const safeHeight = Math.max(120, height - 10);

  // Maximum rows that strictly fit inside the safe canvas with zero overflow
  const maxFittingRows = Math.max(
    1,
    Math.floor((safeHeight + gapPx) / (minCellHeight + gapPx))
  );

  const rows = Math.max(1, Math.min(maxRowsByRequest, maxFittingRows));
  const itemsPerPage = Math.min(input.requestedPerPage, columns * rows);
  const cellHeightPx = Math.floor((safeHeight - gapPx * Math.max(0, rows - 1)) / rows);

  return {
    columns,
    rows,
    itemsPerPage,
    cellHeightPx: Math.max(minCellHeight, cellHeightPx),
    subdivided: itemsPerPage < input.requestedPerPage,
  };
}

export function paginateNamesGrid<T>(
  items: readonly T[],
  itemsPerPage: number
): T[][] {
  const safeSize = Math.max(1, Math.floor(itemsPerPage));
  if (items.length === 0) return [[]];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    pages.push(items.slice(i, i + safeSize));
  }
  return pages;
}

/* ============================================================================
 * 5. BOOKS — Deep Filter & Route Normalization Helpers
 * ============================================================================ */

export interface BookIndexCandidate {
  id: string;
  slug: string;
  title: string;
  author: string;
  category: string;
  language?: string;
  pages?: number;
}

export function filterClassicalBooks<T extends BookIndexCandidate>(
  books: readonly T[],
  query: string,
  subject: string
): T[] {
  const q = normalizeQuery(query);
  const tokens = q ? q.split(' ').filter(Boolean) : [];
  const subj = String(subject || 'all').trim().toLowerCase();

  return books.filter((book) => {
    if (subj && subj !== 'all') {
      const bookCat = String(book.category || '').toLowerCase();
      if (!bookCat.includes(subj) && subj !== bookCat) return false;
    }
    if (tokens.length > 0) {
      const hay = normalizeQuery(
        [book.title, book.author, book.category, book.language || ''].join(' ')
      );
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

export function resolveBookReaderUrl(slug: string, fromTadabburHub: boolean): string {
  const safeSlug = encodeURIComponent(String(slug || '').trim());
  return fromTadabburHub ? `/tadabbur/books/${safeSlug}` : `/book/${safeSlug}`;
}
