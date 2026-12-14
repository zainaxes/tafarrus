import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TADABBUR_DICTIONARIES,
  TADABBUR_LANGUAGES,
} from '../modules/tadabbur/language/tadabburLanguageRegistry';
import {
  TADABBUR_LOCALIZED_CONTENT_VERSION,
  buildBundledLocalizedPack,
  buildLocalizedContentManifest,
  getAllNameRegionalSpellings,
  resolveFiqhCategoryTitle,
  resolveNameRegionalSpelling,
} from '../modules/tadabbur/localized/tadabburLocalizedContent';
import {
  DEFAULT_NAMES_FILTER_STATE,
  buildFiqhCategoryIndexItems,
  buildFiqhReaderItems,
  buildIbadahUnifiedSections,
  buildNamesCategoryCatalog,
  computeNamesGridLayout,
  countActiveNamesFilters,
  deepSearchFiqh,
  deepSearchIbadah,
  filterClassicalBooks,
  filterNamesEntries,
  paginateNamesGrid,
  resolveBookReaderUrl,
} from '../modules/tadabbur/phase5KnowledgeLogic';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';
import {
  FALLBACK_MASAIL_ENTRIES,
  buildFallbackMasailCategories,
} from '../modules/tadabbur/masail/masailFallbackCatalog';
import { GOLDEN_SEED_PACK } from '../modules/tadabbur/ibadah/data/goldenSeedPack';
import { CANONICAL_GUIDE_REGISTRY } from '../modules/tadabbur/ibadah/data/canonicalGuideRegistry';
import { GOLDEN_NAMES_CORE_PACK } from '../modules/tadabbur/names/data/goldenSeedNames';
import { AHKAM_AQIQAH_GUIDE_REGISTRY } from '../modules/tadabbur/names/data/ahkamAqiqahRegistry';
import {
  resolveUnifiedReadingProgress,
  saveUnifiedReadingPosition,
} from '../modules/tadabbur/progress/unifiedReadingProgress';
import type { StorageLike } from '../modules/tadabbur/vaults/savedVaultsStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('Phase 5 UI dictionary covers all 13 languages with zero empty Phase 5 keys', () => {
  const phase5Keys = [
    'searchFiqhPlaceholder',
    'searchIbadahPlaceholder',
    'searchNamesPlaceholder',
    'searchBooksPlaceholder',
    'allNames',
    'allCategories',
    'gender',
    'boy',
    'girl',
    'all',
    'origin',
    'startingLetter',
    'reset',
    'density',
    'perPage',
    'rulings',
    'guides',
    'duas',
    'pages',
    'bookmarks',
    'tableOfContents',
    'transliteration',
    'reference',
    'conditions',
    'openSourcePdf',
    'spelling',
  ] as const;

  assert.equal(TADABBUR_LANGUAGES.length, 13);
  for (const { code: lang } of TADABBUR_LANGUAGES) {
    const dict = TADABBUR_DICTIONARIES[lang];
    assert.ok(dict, `Missing dictionary for ${lang}`);
    for (const key of phase5Keys) {
      assert.ok(
        typeof dict[key] === 'string' && dict[key].trim().length > 0,
        `Empty UI key ${key} in language ${lang}`
      );
    }
  }
});

test('Pre-translated 13-language content packs build deterministically for fiqh, ibadah, and names', () => {
  const manifest = buildLocalizedContentManifest('/tadabbur-packs');
  assert.equal(manifest.version, TADABBUR_LOCALIZED_CONTENT_VERSION);
  assert.equal(manifest.languages.length, 13);

  for (const mod of ['fiqh', 'ibadah', 'names'] as const) {
    for (const { code: lang } of TADABBUR_LANGUAGES) {
      const pack = buildBundledLocalizedPack(mod, lang);
      assert.equal(pack.module, mod);
      assert.equal(pack.language, lang);
      assert.equal(pack.version, TADABBUR_LOCALIZED_CONTENT_VERSION);
      const keys = Object.keys(pack.entries);
      assert.ok(keys.length >= 16, `Expected >=16 keys in ${mod}/${lang}, got ${keys.length}`);
      for (const k of keys) {
        assert.ok(pack.entries[k].trim().length > 0, `Blank localized value ${mod}/${lang}/${k}`);
      }
    }
  }
});

test('Regional spelling resolver maps names into authentic regional scripts across all 13 languages', () => {
  const muhammad = GOLDEN_NAMES_CORE_PACK.entries.find((e) => e.id === 'boy_muhammad');
  assert.ok(muhammad);

  assert.equal(resolveNameRegionalSpelling(muhammad, 'ar'), 'مُحَمَّد');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'ur'), 'محمد');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'tr'), 'Muhammed');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'ru'), 'Мухаммад');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'bs'), 'Muhamed');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'dv'), 'މުޙައްމަދު');
  assert.equal(resolveNameRegionalSpelling(muhammad, 'tt'), 'Мөхәммәд');

  const variants = getAllNameRegionalSpellings(muhammad);
  assert.ok(variants.length >= 8);
  assert.ok(variants.every((v) => v.spelling.trim().length > 0));
});

test('Route parser supports Fiqh, /masail redirect compatibility, Ibadah sections, Names categories, and Books', () => {
  assert.deepEqual(parseTadabburHubRoute('/fiqh'), { kind: 'masail', maslaId: undefined });
  assert.deepEqual(parseTadabburHubRoute('/masail'), { kind: 'masail', maslaId: undefined });
  assert.deepEqual(parseTadabburHubRoute('/fiqh/wudu-and-ablution'), {
    kind: 'masail',
    maslaId: 'wudu-and-ablution',
  });
  assert.deepEqual(parseTadabburHubRoute('/masail/wudu-and-ablution'), {
    kind: 'masail',
    maslaId: 'wudu-and-ablution',
  });
  assert.equal(parseTadabburHubRoute('/fiqh/book/bahar-v1?page=12').kind, 'masail_pdf');

  assert.deepEqual(parseTadabburHubRoute('/ibadah/guide/wudu'), {
    kind: 'ibadah',
    subPath: 'guide/wudu',
    sectionType: 'guide',
    sectionId: 'wudu',
  });
  assert.deepEqual(parseTadabburHubRoute('/ibadah/dua/morning_evening?item=dua_01'), {
    kind: 'ibadah',
    subPath: 'dua/morning_evening',
    sectionType: 'dua_category',
    sectionId: 'morning_evening',
    focusItemId: 'dua_01',
  });

  assert.deepEqual(parseTadabburHubRoute('/names/all'), {
    kind: 'names',
    subPath: 'all',
    categorySlug: 'all',
  });
  assert.deepEqual(parseTadabburHubRoute('/names/ahkam'), {
    kind: 'names',
    subPath: 'ahkam',
    categorySlug: 'ahkam',
  });

  assert.deepEqual(parseTadabburHubRoute('/books'), { kind: 'books' });
  assert.deepEqual(parseTadabburHubRoute('/books/subject/Fiqh'), {
    kind: 'books',
    subject: 'Fiqh',
  });
  assert.deepEqual(parseTadabburHubRoute('/books/bahar-e-shariat'), {
    kind: 'books',
    bookSlug: 'bahar-e-shariat',
  });
});

test('Fiqh index and universal deep search match chapters, ruling titles, and full text', () => {
  const categories = buildFallbackMasailCategories();
  assert.equal(categories.length, 30);

  const itemsEn = buildFiqhCategoryIndexItems(categories, FALLBACK_MASAIL_ENTRIES, 'en', 'rulings');
  assert.equal(itemsEn.length, 30);
  assert.equal(resolveFiqhCategoryTitle(categories[0], 'tr'), 'Abdest ve Taharet');
  assert.equal(resolveFiqhCategoryTitle(categories[0], 'ar'), 'الوضوء والطهارة');

  const bleedingHits = deepSearchFiqh('bleeding', categories, FALLBACK_MASAIL_ENTRIES, 'en');
  assert.ok(bleedingHits.some((h) => h.kind === 'ruling'));

  const urduHits = deepSearchFiqh('وضو', categories, FALLBACK_MASAIL_ENTRIES, 'ur');
  assert.ok(urduHits.length > 0);

  const readerItems = buildFiqhReaderItems(FALLBACK_MASAIL_ENTRIES.slice(0, 5), 'en');
  assert.equal(readerItems.length, 5);
  assert.ok(readerItems.every((i) => i.anchorId.startsWith('fiqh:')));
});

test('Ibadah unified index and deep search cover all 17 guides and 9 Du\'a collections', () => {
  const mockGuides = CANONICAL_GUIDE_REGISTRY.map((g) => ({
    id: g.id,
    group: g.group,
    title: g.title,
    variantType: g.variantType,
    variants: {},
    orderIndex: g.orderIndex,
  }));

  const sections = buildIbadahUnifiedSections(
    mockGuides,
    GOLDEN_SEED_PACK.duas,
    'en',
    { guidesLabel: 'Guides', duasLabel: "Du'as" }
  );
  assert.equal(sections.length, 17 + 9);

  const wuduHits = deepSearchIbadah(
    'wudu',
    GOLDEN_SEED_PACK.guides,
    GOLDEN_SEED_PACK.duas,
    'en',
    { guidesLabel: 'Guides', duasLabel: "Du'as" }
  );
  assert.ok(wuduHits.length > 0);

  const duaHits = deepSearchIbadah(
    'Allah',
    GOLDEN_SEED_PACK.guides,
    GOLDEN_SEED_PACK.duas,
    'en',
    { guidesLabel: 'Guides', duasLabel: "Du'as" }
  );
  assert.ok(duaHits.some((h) => h.sectionType === 'dua_category'));
});

test('Names Category-First catalog and hidden filters match gender, origin, starting letter, and deep search', () => {
  const entries = GOLDEN_NAMES_CORE_PACK.entries;
  const catalog = buildNamesCategoryCatalog(entries, AHKAM_AQIQAH_GUIDE_REGISTRY.length, 'en');

  assert.equal(catalog[0].slug, 'all');
  assert.equal(catalog[0].count, entries.length);
  assert.equal(catalog[catalog.length - 1].slug, 'ahkam');
  assert.equal(catalog[catalog.length - 1].count, AHKAM_AQIQAH_GUIDE_REGISTRY.length);

  assert.equal(countActiveNamesFilters(DEFAULT_NAMES_FILTER_STATE), 0);

  const girlFilters = { ...DEFAULT_NAMES_FILTER_STATE, gender: 'girl' as const };
  assert.equal(countActiveNamesFilters(girlFilters), 1);
  const girls = filterNamesEntries(entries, girlFilters, 'en');
  assert.ok(girls.length > 0 && girls.every((e) => e.gender === 'girl'));

  const letterFilters = { ...DEFAULT_NAMES_FILTER_STATE, startingLetter: 'M' };
  const letterM = filterNamesEntries(entries, letterFilters, 'en');
  assert.ok(letterM.length > 0 && letterM.every((e) => e.firstLetterEn.toUpperCase() === 'M'));

  // Search by Turkish regional spelling ('Muhammed') still locates Muhammad
  const regionalSearch = filterNamesEntries(
    entries,
    { ...DEFAULT_NAMES_FILTER_STATE, query: 'Muhammed' },
    'tr'
  );
  assert.ok(regionalSearch.some((e) => e.id === 'boy_muhammad'));
});

test('Names classical grid planner achieves 5x10 (50/page) on desktop and subdivides safely on larger font/toggles', () => {
  // Desktop 1440x900 safe canvas (~1180x660) with default Meaning ON -> fits 5 columns × 10 rows = 50/page
  const desktopDefault = computeNamesGridLayout({
    availableWidth: 1180,
    availableHeight: 660,
    requestedPerPage: 50,
    fontStep: 2,
    showMeaning: true,
    showPronunciation: false,
    showRegionalSpelling: false,
  });
  assert.equal(desktopDefault.columns, 5);
  assert.equal(desktopDefault.rows, 10);
  assert.equal(desktopDefault.itemsPerPage, 50);
  assert.equal(desktopDefault.subdivided, false);

  // Turning all 3 toggles ON + max font scale (6) subdivides rows cleanly so zero cell overflows
  const desktopExpanded = computeNamesGridLayout({
    availableWidth: 1180,
    availableHeight: 660,
    requestedPerPage: 50,
    fontStep: 6,
    showMeaning: true,
    showPronunciation: true,
    showRegionalSpelling: true,
  });
  assert.equal(desktopExpanded.columns, 5);
  assert.ok(desktopExpanded.rows < 10);
  assert.ok(desktopExpanded.itemsPerPage < 50);
  assert.equal(desktopExpanded.subdivided, true);

  // Tablet uses 3 columns, mobile uses 2 columns
  const tablet = computeNamesGridLayout({
    availableWidth: 640,
    availableHeight: 740,
    requestedPerPage: 50,
    fontStep: 2,
    showMeaning: true,
    showPronunciation: false,
    showRegionalSpelling: false,
  });
  assert.equal(tablet.columns, 3);

  const mobile = computeNamesGridLayout({
    availableWidth: 310,
    availableHeight: 560,
    requestedPerPage: 50,
    fontStep: 2,
    showMeaning: true,
    showPronunciation: false,
    showRegionalSpelling: false,
  });
  assert.equal(mobile.columns, 2);

  const pages = paginateNamesGrid(GOLDEN_NAMES_CORE_PACK.entries, mobile.itemsPerPage);
  assert.ok(pages.length >= 1);
  assert.ok(pages.every((p) => p.length <= mobile.itemsPerPage));
});

test('Books filtering, route unification, and unified Continue Reading sync work across all 4 modules', () => {
  const sampleBooks = [
    { id: 'b1', slug: 'b1', title: 'Bahar-e-Shariat', author: 'Mufti Amjad Ali', category: 'Fiqh', language: 'Urdu' },
    { id: 'b2', slug: 'b2', title: 'Tafsir Nur-ul-Irfan', author: 'Mufti Ahmad Yar Khan', category: 'Tafsir', language: 'Urdu' },
  ];
  assert.equal(filterClassicalBooks(sampleBooks, 'bahar', 'All').length, 1);
  assert.equal(filterClassicalBooks(sampleBooks, '', 'Tafsir').length, 1);
  assert.equal(resolveBookReaderUrl('b1', true), '/tadabbur/books/b1');
  assert.equal(resolveBookReaderUrl('b1', false), '/book/b1');

  const storage = createMemoryStorage();
  saveUnifiedReadingPosition(
    { module: 'fiqh', title: 'Wudu & Ablution', subtitle: 'Page 1', route: '/tadabbur/fiqh/wudu-and-ablution', updatedAt: 1000 },
    storage
  );
  saveUnifiedReadingPosition(
    { module: 'ibadah', title: 'Method of Wudu', subtitle: 'Page 1', route: '/tadabbur/ibadah/guide/wudu', updatedAt: 2000 },
    storage
  );
  saveUnifiedReadingPosition(
    { module: 'names', title: 'All Names', subtitle: 'Page 2', route: '/tadabbur/names/all', pageNumber: 2, updatedAt: 3000 },
    storage
  );
  saveUnifiedReadingPosition(
    { module: 'books', title: 'Bahar-e-Shariat', subtitle: 'Page 14', route: '/tadabbur/books/b1', pageNumber: 14, updatedAt: 4000 },
    storage
  );

  const state = resolveUnifiedReadingProgress(storage);
  assert.equal(state.lastActiveModule, 'books');
  assert.ok(state.positions.fiqh);
  assert.ok(state.positions.ibadah);
  assert.ok(state.positions.names);
  assert.ok(state.positions.books);
});
