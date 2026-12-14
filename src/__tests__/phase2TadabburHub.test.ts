import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TADABBUR_LANGUAGE,
  TADABBUR_DICTIONARIES,
  TADABBUR_LANGUAGES,
  formatTadabburNumber,
  getTadabburDictionary,
  getTadabburLanguageMeta,
  isValidTadabburLanguage,
  reconcileLanguagePreference,
} from '../modules/tadabbur/language/tadabburLanguageRegistry';
import {
  getActiveContinueReadingPosition,
  resolveUnifiedReadingProgress,
  saveUnifiedReadingPosition,
} from '../modules/tadabbur/progress/unifiedReadingProgress';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';
import type { StorageLike } from '../modules/tadabbur/vaults/savedVaultsStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe('Phase 2: Global 13-Language Registry, i18n Dictionary & Numerals', () => {
  it('registers all 13 authoritative platform languages with valid RTL/LTR directions', () => {
    assert.equal(TADABBUR_LANGUAGES.length, 13);
    const codes = TADABBUR_LANGUAGES.map((l) => l.code);
    for (const expected of [
      'ar',
      'ur',
      'en',
      'tr',
      'id',
      'ms',
      'ru',
      'uz',
      'bs',
      'sq',
      'sw',
      'dv',
      'tt',
    ]) {
      assert.ok(codes.includes(expected as (typeof codes)[number]), `Missing ${expected}`);
    }

    assert.equal(getTadabburLanguageMeta('ar').dir, 'rtl');
    assert.equal(getTadabburLanguageMeta('ur').dir, 'rtl');
    assert.equal(getTadabburLanguageMeta('dv').dir, 'rtl');
    assert.equal(getTadabburLanguageMeta('en').dir, 'ltr');
    assert.equal(getTadabburLanguageMeta('tr').dir, 'ltr');
    assert.equal(isValidTadabburLanguage('invalid'), false);
    assert.equal(getTadabburLanguageMeta('invalid').code, DEFAULT_TADABBUR_LANGUAGE);
  });

  it('provides 100% populated dictionary entries across all 13 languages', () => {
    const referenceKeys = Object.keys(TADABBUR_DICTIONARIES.en);
    assert.ok(referenceKeys.length >= 35);

    for (const lang of TADABBUR_LANGUAGES) {
      const dict = getTadabburDictionary(lang.code);
      for (const key of referenceKeys) {
        const val = dict[key as keyof typeof dict];
        assert.equal(
          typeof val,
          'string',
          `Dictionary key "${key}" missing in ${lang.code}`
        );
        assert.ok(
          val.trim().length > 0,
          `Dictionary key "${key}" empty in ${lang.code}`
        );
      }
    }
  });

  it('formats numerals into Eastern Arabic-Indic digits for ar/ur/fa and Western digits for LTR', () => {
    assert.equal(formatTadabburNumber(142, 'ar'), '١٤٢');
    assert.equal(formatTadabburNumber('Page 255 / 604', 'ur'), 'Page ٢٥٥ / ٦٠٤');
    assert.equal(formatTadabburNumber('1h 18m', 'fa'), '١h ١٨m');
    assert.equal(formatTadabburNumber(142, 'en'), '142');
    assert.equal(formatTadabburNumber('2:255', 'tr'), '2:255');
    assert.equal(formatTadabburNumber('12', 'id'), '12');
  });

  it('reconciles guest localStorage vs signed-in account language deterministically', () => {
    // 1. Account saved preference wins over local choice
    const accountWins = reconcileLanguagePreference({
      localLanguage: 'en',
      localSelected: true,
      accountLanguage: 'ur',
    });
    assert.deepEqual(accountWins, {
      resolvedLanguage: 'ur',
      hasSelected: true,
      shouldWriteLocal: true,
      shouldPushAccount: false,
    });

    // 2. Account empty -> push valid local selection silently to account
    const pushLocal = reconcileLanguagePreference({
      localLanguage: 'ar',
      localSelected: true,
      accountLanguage: null,
    });
    assert.deepEqual(pushLocal, {
      resolvedLanguage: 'ar',
      hasSelected: true,
      shouldWriteLocal: false,
      shouldPushAccount: true,
    });

    // 3. Both match -> no redundant writes
    const matched = reconcileLanguagePreference({
      localLanguage: 'tr',
      localSelected: true,
      accountLanguage: 'tr',
    });
    assert.deepEqual(matched, {
      resolvedLanguage: 'tr',
      hasSelected: true,
      shouldWriteLocal: false,
      shouldPushAccount: false,
    });

    // 4. Neither set -> onboarding gate must display
    const empty = reconcileLanguagePreference({
      localLanguage: null,
      localSelected: false,
      accountLanguage: null,
    });
    assert.deepEqual(empty, {
      resolvedLanguage: 'en',
      hasSelected: false,
      shouldWriteLocal: false,
      shouldPushAccount: false,
    });
  });
});

describe('Phase 2: Unified Continue Reading Store & Hydration', () => {
  it('returns null cleanly when no reading progress exists', () => {
    const storage = createMemoryStorage();
    const state = resolveUnifiedReadingProgress(storage);
    assert.equal(state.lastActiveModule, null);
    assert.equal(getActiveContinueReadingPosition(storage), null);
  });

  it('auto-hydrates from legacy Quran, Ahadith, Fiqh & Books stores and selects most recent', () => {
    const storage = createMemoryStorage();

    storage.setItem(
      'lawaih_tadabbur_continue_hadith_v1',
      JSON.stringify({
        bookSlug: 'sahih-bukhari',
        bookTitle: 'Sahih al-Bukhari',
        hadithNumber: '1',
        chapterTitle: 'Revelation',
        updatedAt: 1700000100000,
      })
    );

    storage.setItem(
      'lawaih_tadabbur_continue_masail_v1',
      JSON.stringify({
        maslaId: 'wudu-12',
        title: 'Nullifiers of Wudu',
        citationLabel: 'Bahar-e-Shariat',
        updatedAt: 1700000200000,
      })
    );

    const active1 = getActiveContinueReadingPosition(storage);
    assert.ok(active1);
    assert.equal(active1.module, 'fiqh');
    assert.equal(active1.title, 'Nullifiers of Wudu');

    // Save a newer Books position -> should immediately become the active ribbon item
    saveUnifiedReadingPosition(
      {
        module: 'books',
        title: 'Bahar-e-Shariat',
        subtitle: 'Page 42 / 320',
        route: '/book/bahar-e-shariat',
        pageNumber: 42,
        itemId: 'bahar-e-shariat',
        updatedAt: 1700000500000,
      },
      storage
    );

    const active2 = getActiveContinueReadingPosition(storage);
    assert.ok(active2);
    assert.equal(active2.module, 'books');
    assert.equal(active2.route, '/book/bahar-e-shariat');
    assert.equal(active2.pageNumber, 42);
  });
});

describe('Phase 2: Tadabbur Hub Route Compatibility', () => {
  it('resolves /ahadith and /hadith identically, and keeps /fiqh + /masail working', () => {
    assert.equal(parseTadabburHubRoute('/ahadith').kind, 'hadith');
    assert.equal(parseTadabburHubRoute('/hadith').kind, 'hadith');
    assert.equal(parseTadabburHubRoute('/fiqh').kind, 'masail');
    assert.equal(parseTadabburHubRoute('/masail').kind, 'masail');
    assert.equal(parseTadabburHubRoute('/quran').kind, 'quran');
    assert.equal(parseTadabburHubRoute('/ibadah').kind, 'ibadah');
    assert.equal(parseTadabburHubRoute('/names').kind, 'names');
    assert.equal(parseTadabburHubRoute('/halal-scanner').kind, 'halal_scanner');
  });
});
