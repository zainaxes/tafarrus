/**
 * Taffarus Tadabbur — Phase 6 Final Release Gate & Cross-Device Hardening Tests
 *
 * Run via:
 *   npx --yes tsx --test src/__tests__/phase6ReleaseGates.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  TADABBUR_LANGUAGES,
  formatTadabburNumber,
  getTadabburDictionary,
  type TadabburLanguageCode,
} from '../modules/tadabbur/language/tadabburLanguageRegistry';
import {
  createOfflineMetadataSyncQueue,
  reconcileTimestampedPreference,
  reconcileUnifiedReadingStates,
} from '../modules/tadabbur/state/tadabburSyncLogic';
import {
  computeClampedPopoverPosition,
  createUnsplitReaderEntry,
  packMeasuredItemsIntoPages,
  resolveDirectionalNav,
  resolvePageForAnchor,
  splitOversizedTextSegments,
} from '../modules/tadabbur/classical-engine/engineLogic';
import {
  createInitialRecitationState,
  recitationMachineReducer,
} from '../modules/tadabbur/phase4FlagshipLogic';
import {
  computeNamesGridLayout,
  paginateNamesGrid,
} from '../modules/tadabbur/phase5KnowledgeLogic';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';
import type { StorageLike } from '../modules/tadabbur/vaults/savedVaultsStore';

const ROOT = process.cwd();

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

// ============================================================================
// 1. 13-LANGUAGE RTL/LTR & NUMERAL INTEGRITY
// ============================================================================

test('Phase 6: formatTadabburNumber outputs Eastern Arabic vs Western numerals across all 13 languages', () => {
  const rtlLangs = new Set<TadabburLanguageCode>(['ar', 'ur', 'dv']);
  assert.equal(TADABBUR_LANGUAGES.length, 13);

  for (const meta of TADABBUR_LANGUAGES) {
    const formatted = formatTadabburNumber(282, meta.code);
    if (meta.numeralSystem === 'arab') {
      assert.equal(formatted, '٢٨٢', `Expected Eastern numerals for ${meta.code}`);
    } else {
      assert.equal(formatted, '282', `Expected Western numerals for ${meta.code}`);
    }
    assert.equal(
      meta.dir,
      rtlLangs.has(meta.code) ? 'rtl' : 'ltr',
      `Expected ${rtlLangs.has(meta.code) ? 'rtl' : 'ltr'} direction for ${meta.code}`
    );
  }
});

test('Phase 6: All 13 language dictionaries have zero missing/empty keys and localized core navigation', () => {
  const enDict = getTadabburDictionary('en');
  const keys = Object.keys(enDict) as Array<keyof typeof enDict>;
  assert.ok(keys.length >= 40, 'Dictionary should contain comprehensive core keys');

  for (const meta of TADABBUR_LANGUAGES) {
    const dict = getTadabburDictionary(meta.code);
    for (const k of keys) {
      const val = dict[k];
      assert.equal(typeof val, 'string', `Missing key ${String(k)} in ${meta.code}`);
      assert.ok(val.trim().length > 0, `Empty key ${String(k)} in ${meta.code}`);
    }
    if (meta.code !== 'en') {
      assert.notEqual(
        dict.previous,
        'Previous',
        `Expected localized "previous" in ${meta.code}`
      );
      assert.notEqual(dict.next, 'Next', `Expected localized "next" in ${meta.code}`);
    }
  }
});

test('Phase 6: Directional navigation mirrors cleanly for RTL vs LTR books', () => {
  const rtlNav = resolveDirectionalNav('rtl');
  assert.equal(rtlNav.leftButtonAction, 'next');
  assert.equal(rtlNav.rightButtonAction, 'prev');
  assert.equal(rtlNav.arrowLeftAction, 'next');
  assert.equal(rtlNav.arrowRightAction, 'prev');

  const ltrNav = resolveDirectionalNav('ltr');
  assert.equal(ltrNav.leftButtonAction, 'prev');
  assert.equal(ltrNav.rightButtonAction, 'next');
  assert.equal(ltrNav.arrowLeftAction, 'prev');
  assert.equal(ltrNav.arrowRightAction, 'next');
});

// ============================================================================
// 2. GUEST -> ACCOUNT -> MULTI-DEVICE -> OFFLINE -> SIGN-OUT SYNC
// ============================================================================

test('Phase 6: Timestamped LWW reconciliation merges guest upward and prefers newer remote or local edits', () => {
  // 1) Guest -> Account upward merge when remote empty
  const guestToAccount = reconcileTimestampedPreference({
    hasLocal: true,
    localValue: 'sepia',
    localUpdatedAt: 1000,
    hasRemote: false,
    remoteValue: null,
    remoteUpdatedAt: 0,
  });
  assert.equal(guestToAccount.action, 'push_remote');
  assert.equal(guestToAccount.resolvedValue, 'sepia');

  // 2) Fresh device inherits remote account state
  const freshDevice = reconcileTimestampedPreference({
    hasLocal: false,
    localValue: null,
    localUpdatedAt: 0,
    hasRemote: true,
    remoteValue: 'ivory',
    remoteUpdatedAt: 2000,
  });
  assert.equal(freshDevice.action, 'apply_remote');
  assert.equal(freshDevice.resolvedValue, 'ivory');

  // 3) Stale local value cannot overwrite newer remote account preference
  const newerRemote = reconcileTimestampedPreference({
    hasLocal: true,
    localValue: 'dark',
    localUpdatedAt: 1500,
    hasRemote: true,
    remoteValue: 'ivory',
    remoteUpdatedAt: 3000,
  });
  assert.equal(newerRemote.action, 'apply_remote');
  assert.equal(newerRemote.resolvedValue, 'ivory');

  // 4) Newer local edit pushes upward to account
  const newerLocal = reconcileTimestampedPreference({
    hasLocal: true,
    localValue: 'sepia',
    localUpdatedAt: 4500,
    hasRemote: true,
    remoteValue: 'ivory',
    remoteUpdatedAt: 3000,
  });
  assert.equal(newerLocal.action, 'push_remote');
  assert.equal(newerLocal.resolvedValue, 'sepia');
});

test('Phase 6: Unified Continue Reading merges per-module positions by updatedAt', () => {
  const res = reconcileUnifiedReadingStates(
    {
      lastActiveModule: 'quran',
      positions: {
        quran: {
          module: 'quran',
          title: 'Surah Al-Baqarah',
          subtitle: 'Ayah 282',
          route: '/tadabbur/quran/2/282',
          updatedAt: 5000,
        },
        fiqh: {
          module: 'fiqh',
          title: 'Wudu',
          subtitle: 'Hanafi Fiqh',
          route: '/tadabbur/fiqh/wudu-and-ablution',
          updatedAt: 2000,
        },
      },
    },
    {
      lastActiveModule: 'ahadith',
      positions: {
        quran: {
          module: 'quran',
          title: 'Surah Al-Fatihah',
          subtitle: 'Ayah 1',
          route: '/tadabbur/quran/1/1',
          updatedAt: 1000,
        },
        ahadith: {
          module: 'ahadith',
          title: 'Sahih al-Bukhari',
          subtitle: 'Hadith #1',
          route: '/tadabbur/ahadith/sahih-bukhari/1',
          updatedAt: 8000,
        },
      },
    }
  );

  assert.equal(res.shouldWriteLocal, true);
  assert.equal(res.shouldPushRemote, true);
  assert.equal(res.merged.lastActiveModule, 'ahadith');
  assert.equal(res.merged.positions.quran?.route, '/tadabbur/quran/2/282');
  assert.equal(res.merged.positions.ahadith?.route, '/tadabbur/ahadith/sahih-bukhari/1');
  assert.equal(res.merged.positions.fiqh?.route, '/tadabbur/fiqh/wudu-and-ablution');
});

test('Phase 6: Offline metadata sync queue retains mutations offline, flushes on reconnect, and clears on sign-out', async () => {
  const storage = createMemoryStorage();
  const pushed: Array<Record<string, unknown>> = [];
  let shouldFail = false;

  const queue = createOfflineMetadataSyncQueue(async (payload) => {
    if (shouldFail) throw new Error('Network offline');
    pushed.push(payload);
    return { error: null };
  }, storage);

  queue.enqueue('tadabbur_paper_theme', 'sepia', 1000);
  queue.enqueue('tadabbur_font_scale', 5, 1100);

  // Offline flush does not drop queued edits
  const offlineResult = await queue.flush(false);
  assert.equal(offlineResult, false);
  assert.equal(pushed.length, 0);
  assert.equal(queue.peek().values.tadabbur_paper_theme, 'sepia');

  // Transient server error retains queue
  shouldFail = true;
  const errResult = await queue.flush(true);
  assert.equal(errResult, false);
  assert.equal(queue.peek().values.tadabbur_font_scale, 5);

  // Reconnect flushes atomically and empties pending queue
  shouldFail = false;
  const okResult = await queue.flush(true);
  assert.equal(okResult, true);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].tadabbur_paper_theme, 'sepia');
  assert.equal(pushed[0].tadabbur_font_scale, 5);
  assert.deepEqual(queue.peek().values, {});

  // Sign-out clears any pending writes cleanly
  queue.enqueue('names_show_meaning', false, 2000);
  queue.clear();
  assert.deepEqual(queue.peek().values, {});
});

// ============================================================================
// 3. PAGINATION, OVERSIZED AYAH 2:282, NAMES DENSITY & CORNER CLAMPING
// ============================================================================

test('Phase 6: Oversized Ayah 2:282 text splits at word boundaries with zero text loss and preserves anchor', () => {
  const longVerse = Array.from({ length: 140 }, (_, i) => `كلمة${i + 1}`).join(' ');
  const slices = splitOversizedTextSegments(longVerse, 240);
  assert.ok(slices.length >= 4, 'Long verse should split across multiple segments');
  assert.equal(slices.join(' '), longVerse, 'Zero words lost during oversized verse split');

  const measured = slices.map((slice, idx) => ({
    entry: {
      ...createUnsplitReaderEntry({ anchorId: 'ayah-2-282', data: { slice } }),
      segmentIndex: idx,
      segmentCount: slices.length,
      segmentText: slice,
      instanceKey: `ayah-2-282::${idx + 1}/${slices.length}`,
    },
    height: 180,
  }));

  const pages = packMeasuredItemsIntoPages(measured, 220, 8);
  assert.equal(pages.length, slices.length);
  const resolved = resolvePageForAnchor(pages, 'ayah-2-282', 0);
  assert.equal(resolved, 0);
});

test('Phase 6: Names 50/page with all 3 toggles ON and elevated font subdivides safely without overflow', () => {
  const layoutDesktopMax = computeNamesGridLayout({
    requestedPerPage: 50,
    availableWidth: 1100,
    availableHeight: 540,
    fontStep: 6,
    showMeaning: true,
    showPronunciation: true,
    showRegionalSpelling: true,
  });
  assert.equal(layoutDesktopMax.subdivided, true);
  assert.ok(layoutDesktopMax.itemsPerPage < 50);
  assert.ok(layoutDesktopMax.itemsPerPage >= 5);
  assert.ok(
    layoutDesktopMax.rows * layoutDesktopMax.cellHeightPx + (layoutDesktopMax.rows - 1) * 6 <= 540,
    'Subdivided grid rows must fit strictly inside the measured canvas height'
  );

  const sampleItems = Array.from({ length: 50 }, (_, i) => ({ id: `n-${i}` }));
  const pages = paginateNamesGrid(sampleItems, layoutDesktopMax.itemsPerPage);
  const flattened = pages.reduce((acc, p) => acc + p.length, 0);
  assert.equal(flattened, 50, 'All 50 names preserved across overflow-safe pages');
});

test('Phase 6: ClassicalContextPopover strictly clamps inside frame at all 4 extreme corners', () => {
  const containerRect = {
    left: 16,
    top: 64,
    right: 344,
    bottom: 680,
    width: 328,
    height: 616,
  };
  const corners = [
    { left: 16, top: 64, right: 40, bottom: 84, width: 24, height: 20 }, // top-left
    { left: 320, top: 64, right: 344, bottom: 84, width: 24, height: 20 }, // top-right
    { left: 16, top: 656, right: 40, bottom: 680, width: 24, height: 24 }, // bottom-left
    { left: 320, top: 656, right: 344, bottom: 680, width: 24, height: 24 }, // bottom-right
  ];

  for (const anchorRect of corners) {
    const pos = computeClampedPopoverPosition({
      anchorRect,
      popoverWidth: 260,
      popoverHeight: 150,
      containerRect,
      margin: 10,
      gap: 8,
    });
    assert.ok(pos.left >= containerRect.left + 10, `left out of bounds: ${pos.left}`);
    assert.ok(
      pos.left + 260 <= containerRect.right - 10,
      `right out of bounds: ${pos.left + 260} > ${containerRect.right - 10}`
    );
    assert.ok(pos.top >= containerRect.top + 10, `top out of bounds: ${pos.top}`);
    assert.ok(
      pos.top + 150 <= containerRect.bottom - 10,
      `bottom out of bounds: ${pos.top + 150} > ${containerRect.bottom - 10}`
    );
  }
});

// ============================================================================
// 4. AUDIO RECITATION STATE MACHINE & PRODUCTION HYGIENE RELEASE GATES
// ============================================================================

test('Phase 6: Recitation state machine handles rapid Play/Pause/Resume/PageTurn/Close deterministically', () => {
  let s = createInitialRecitationState('Alafasy_128kbps');
  s = recitationMachineReducer(s, { type: 'START_AYAH', surah: 2, ayah: 282 });
  assert.equal(s.status, 'loading');
  s = recitationMachineReducer(s, { type: 'AUDIO_PLAYING' });
  assert.equal(s.status, 'playing');

  // Pause preserves exact timestamp
  s = recitationMachineReducer(s, { type: 'PAUSE', currentTimeMs: 14350 });
  assert.equal(s.status, 'paused');
  assert.equal(s.currentTimeMs, 14350);

  // Resume preserves exact timestamp without restarting from 0
  s = recitationMachineReducer(s, { type: 'RESUME' });
  assert.equal(s.status, 'playing');
  assert.equal(s.currentTimeMs, 14350);

  // Manual page turn jumps smoothly to first Ayah on new page
  s = recitationMachineReducer(s, {
    type: 'MANUAL_PAGE_TURN',
    surah: 2,
    firstAyahOnNewPage: 283,
  });
  assert.equal(s.ayah, 283);
  assert.equal(s.status, 'loading');

  // Stop & Close resets cleanly to idle
  s = recitationMachineReducer(s, { type: 'STOP_AND_CLOSE' });
  assert.equal(s.status, 'idle');
  assert.equal(s.surah, null);
  assert.equal(s.ayah, null);
});

test('Phase 6: Production release gate static assertions (safe areas, bidirectional audio, zero debug harness, /masail -> /fiqh)', () => {
  // 1. Legacy /masail routes normalize to masail/fiqh cleanly
  const masailRoute = parseTadabburHubRoute('/masail', '');
  assert.equal(masailRoute.kind, 'masail');
  const fiqhRoute = parseTadabburHubRoute('/fiqh/wudu-and-ablution', '');
  assert.equal(fiqhRoute.kind, 'masail');

  // 2. Production router does not bundle ClassicalEngineTestHarness
  const routerSrc = fs.readFileSync(
    path.join(ROOT, 'src/modules/tadabbur/hub/TadabburRouter.tsx'),
    'utf8'
  );
  assert.equal(
    routerSrc.includes('ClassicalEngineTestHarness'),
    false,
    'ClassicalEngineTestHarness must not be imported in production TadabburRouter.tsx'
  );
  assert.ok(routerSrc.includes('lazy('), 'Classical module screens should be code-split via React.lazy');

  // 3. Safe-area insets present on Classical Top & Bottom bars
  const topBarsSrc = fs.readFileSync(
    path.join(ROOT, 'src/modules/tadabbur/classical-engine/ClassicalTopBars.tsx'),
    'utf8'
  );
  assert.ok(topBarsSrc.includes('env(safe-area-inset-top'), 'Top bars must respect safe-area-inset-top');

  const bottomBarSrc = fs.readFileSync(
    path.join(ROOT, 'src/modules/tadabbur/classical-engine/ClassicalBottomPaginationBar.tsx'),
    'utf8'
  );
  assert.ok(
    bottomBarSrc.includes('env(safe-area-inset-bottom'),
    'Bottom pagination bar must respect safe-area-inset-bottom'
  );

  // 4. Bidirectional host audio exclusivity wired on both sides
  const mediaEngineSrc = fs.readFileSync(
    path.join(ROOT, 'src/services/mediaEngine.ts'),
    'utf8'
  );
  const recitationSrc = fs.readFileSync(
    path.join(ROOT, 'src/modules/tadabbur/quran/useQuranRecitation.ts'),
    'utf8'
  );
  assert.ok(
    mediaEngineSrc.includes('taffarus:host-media-playing'),
    'MediaEngine must emit taffarus:host-media-playing when playback starts/resumes'
  );
  assert.ok(
    recitationSrc.includes('taffarus:host-media-playing'),
    'useQuranRecitation must pause when host global media starts/resumes'
  );

  // 5. FloatingGuideChat.tsx deleted (Guide AI permanently removed)
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src/components/FloatingGuideChat.tsx')),
    false,
    'FloatingGuideChat.tsx must remain deleted'
  );
});
