/**
 * Taffarus Tadabbur — Unified Continue Reading Store (All 6 Modules)
 *
 * Single authoritative schema for the Tadabbur Hub "Continue Reading" silk ribbon:
 *   - lastActiveModule: 'quran' | 'ahadith' | 'fiqh' | 'ibadah' | 'names' | 'books' | null
 *   - positions: per-module bookmark / reading position
 *
 * Automatically hydrates from existing codebase progress stores:
 *   - Quran: `lawaih_tadabbur_reading_progress_v1` (`resolveStartupTarget`)
 *   - Ahadith: `lawaih_tadabbur_continue_hadith_v1`
 *   - Fiqh: `lawaih_tadabbur_continue_masail_v1`
 *   - Books: `lawaih_book_progress_v1`
 *
 * Pure TypeScript (accepts injectable `StorageLike`) so Node unit tests verify all
 * hydration, recency ordering, and empty-state rules deterministically.
 */

import {
  READING_PROGRESS_STORAGE_KEY,
  loadReadingProgressState,
  resolveStartupTarget,
} from './readingProgressStore';
import {
  CONTINUE_HADITH_STORAGE_KEY,
  CONTINUE_MASAIL_STORAGE_KEY,
  loadContinueHadithAnchor,
  loadContinueMasailAnchor,
} from '../vaults/continueProgressStore';
import type { StorageLike } from '../vaults/savedVaultsStore';

export type TadabburProgressModuleId =
  | 'quran'
  | 'ahadith'
  | 'fiqh'
  | 'ibadah'
  | 'names'
  | 'books';

export interface TadabburReadingPosition {
  module: TadabburProgressModuleId;
  title: string;
  subtitle: string;
  /** Full app route (e.g., `/tadabbur/quran/2/255`, `/tadabbur/fiqh/xyz`, `/book/id`) */
  route: string;
  pageNumber?: number;
  itemId?: string;
  coverUrl?: string;
  updatedAt: number;
}

export interface UnifiedTadabburReadingState {
  lastActiveModule: TadabburProgressModuleId | null;
  positions: Partial<Record<TadabburProgressModuleId, TadabburReadingPosition>>;
}

export const UNIFIED_READING_PROGRESS_KEY = 'tadabbur_unified_reading_progress_v1';
const BOOK_PROGRESS_STORAGE_KEY = 'lawaih_book_progress_v1';

const VALID_MODULES = new Set<TadabburProgressModuleId>([
  'quran',
  'ahadith',
  'fiqh',
  'ibadah',
  'names',
  'books',
]);

const listeners = new Set<() => void>();
let storageListenerBound = false;

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage restriction
  }
  return null;
}

function emitUnifiedChange(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // isolate subscriber errors
    }
  }
}

function ensureStorageListener(): void {
  if (storageListenerBound || typeof window === 'undefined') return;
  storageListenerBound = true;
  window.addEventListener('storage', (ev) => {
    if (
      ev.key === null ||
      ev.key === UNIFIED_READING_PROGRESS_KEY ||
      ev.key === READING_PROGRESS_STORAGE_KEY ||
      ev.key === CONTINUE_HADITH_STORAGE_KEY ||
      ev.key === CONTINUE_MASAIL_STORAGE_KEY ||
      ev.key === BOOK_PROGRESS_STORAGE_KEY
    ) {
      emitUnifiedChange();
    }
  });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function parsePosition(raw: unknown): TadabburReadingPosition | null {
  if (!isRecord(raw)) return null;
  const mod = raw.module;
  if (typeof mod !== 'string' || !VALID_MODULES.has(mod as TadabburProgressModuleId)) {
    return null;
  }
  if (
    typeof raw.title !== 'string' ||
    !raw.title.trim() ||
    typeof raw.route !== 'string' ||
    !raw.route.startsWith('/') ||
    typeof raw.updatedAt !== 'number' ||
    !Number.isFinite(raw.updatedAt)
  ) {
    return null;
  }
  return {
    module: mod as TadabburProgressModuleId,
    title: raw.title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
    route: raw.route,
    pageNumber: typeof raw.pageNumber === 'number' ? raw.pageNumber : undefined,
    itemId: typeof raw.itemId === 'string' ? raw.itemId : undefined,
    coverUrl: typeof raw.coverUrl === 'string' ? raw.coverUrl : undefined,
    updatedAt: raw.updatedAt,
  };
}

function loadRawUnifiedState(storage?: StorageLike | null): UnifiedTadabburReadingState {
  const st = storage === undefined ? getDefaultStorage() : storage;
  if (!st) return { lastActiveModule: null, positions: {} };
  const raw = st.getItem(UNIFIED_READING_PROGRESS_KEY);
  if (!raw) return { lastActiveModule: null, positions: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) return { lastActiveModule: null, positions: {} };
    const positions: Partial<Record<TadabburProgressModuleId, TadabburReadingPosition>> = {};
    if (isRecord(parsed.positions)) {
      for (const [key, val] of Object.entries(parsed.positions)) {
        const clean = parsePosition(val);
        if (clean && key === clean.module) {
          positions[clean.module] = clean;
        }
      }
    }
    const candidateLast =
      typeof parsed.lastActiveModule === 'string' &&
      VALID_MODULES.has(parsed.lastActiveModule as TadabburProgressModuleId) &&
      positions[parsed.lastActiveModule as TadabburProgressModuleId]
        ? (parsed.lastActiveModule as TadabburProgressModuleId)
        : null;
    return { lastActiveModule: candidateLast, positions };
  } catch {
    return { lastActiveModule: null, positions: {} };
  }
}

function readLegacyBookPosition(storage: StorageLike | null): TadabburReadingPosition | null {
  if (!storage) return null;
  const raw = storage.getItem(BOOK_PROGRESS_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    let latest: {
      bookId: string;
      lastPage: number;
      totalPages?: number;
      updatedAt: number;
    } | null = null;
    for (const val of Object.values(parsed)) {
      if (
        isRecord(val) &&
        typeof val.bookId === 'string' &&
        val.bookId.length > 0 &&
        typeof val.lastPage === 'number' &&
        val.lastPage >= 1 &&
        typeof val.updatedAt === 'number'
      ) {
        if (!latest || val.updatedAt > latest.updatedAt) {
          latest = {
            bookId: val.bookId,
            lastPage: val.lastPage,
            totalPages: typeof val.totalPages === 'number' ? val.totalPages : undefined,
            updatedAt: val.updatedAt,
          };
        }
      }
    }
    if (!latest) return null;
    return {
      module: 'books',
      title: 'Books',
      subtitle: latest.totalPages
        ? `Page ${latest.lastPage} / ${latest.totalPages}`
        : `Page ${latest.lastPage}`,
      route: `/book/${encodeURIComponent(latest.bookId)}`,
      pageNumber: latest.lastPage,
      itemId: latest.bookId,
      updatedAt: latest.updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Hydrates and merges the unified store with existing Quran, Ahadith, Fiqh,
 * and Books progress stores without duplicating or breaking legacy stores.
 */
export function resolveUnifiedReadingProgress(
  storage?: StorageLike | null
): UnifiedTadabburReadingState {
  const st = storage === undefined ? getDefaultStorage() : storage;
  const base = loadRawUnifiedState(st);
  const merged: Partial<Record<TadabburProgressModuleId, TadabburReadingPosition>> = {
    ...base.positions,
  };

  const upsertIfNewer = (candidate: TadabburReadingPosition | null) => {
    if (!candidate) return;
    const existing = merged[candidate.module];
    if (!existing || candidate.updatedAt > existing.updatedAt) {
      merged[candidate.module] = candidate;
    }
  };

  // 1. Hydrate Quran from authoritative `resolveStartupTarget`
  const quranState = loadReadingProgressState(st);
  const startupTarget = resolveStartupTarget(quranState);
  if (startupTarget.kind === 'EXPLICIT_STOP' || startupTarget.kind === 'PAGE_SELECTION') {
    const a = startupTarget.anchor;
    upsertIfNewer({
      module: 'quran',
      title: `Surah ${a.surahName}`,
      subtitle: `Ayah ${a.ayahNumber}`,
      route: `/tadabbur/quran/${a.surahId}/${a.ayahNumber}`,
      pageNumber: a.pageNumber,
      itemId: `${a.surahId}:${a.ayahNumber}`,
      updatedAt: a.updatedAt,
    });
  } else if (startupTarget.kind === 'VIEWED_PAGE') {
    const a = startupTarget.anchor;
    upsertIfNewer({
      module: 'quran',
      title: `Surah ${a.surahName}`,
      subtitle: `Page ${a.pageNumber}`,
      route: `/tadabbur/quran/${a.surahId}?page=${a.pageNumber}`,
      pageNumber: a.pageNumber,
      updatedAt: a.updatedAt,
    });
  }

  // 2. Hydrate Ahadith
  const hadithAnchor = loadContinueHadithAnchor(st);
  if (hadithAnchor) {
    upsertIfNewer({
      module: 'ahadith',
      title: hadithAnchor.bookTitle,
      subtitle: `Hadith #${hadithAnchor.hadithNumber}`,
      route: `/tadabbur/ahadith/${encodeURIComponent(hadithAnchor.bookSlug)}/${encodeURIComponent(hadithAnchor.hadithNumber)}`,
      itemId: hadithAnchor.hadithNumber,
      updatedAt: hadithAnchor.updatedAt,
    });
  }

  // 3. Hydrate Fiqh (legacy key `lawaih_tadabbur_continue_masail_v1`)
  const fiqhAnchor = loadContinueMasailAnchor(st);
  if (fiqhAnchor) {
    upsertIfNewer({
      module: 'fiqh',
      title: fiqhAnchor.title,
      subtitle: fiqhAnchor.citationLabel || 'Hanafi Fiqh',
      route: `/tadabbur/fiqh/${encodeURIComponent(fiqhAnchor.maslaId)}`,
      pageNumber: fiqhAnchor.pdfPageIndex,
      itemId: fiqhAnchor.maslaId,
      updatedAt: fiqhAnchor.updatedAt,
    });
  }

  // 4. Hydrate Books (`lawaih_book_progress_v1`)
  upsertIfNewer(readLegacyBookPosition(st));

  // Pick most recent active module across all hydrated & recorded modules
  let latestModule: TadabburProgressModuleId | null = null;
  let latestTs = -1;
  for (const pos of Object.values(merged)) {
    if (pos && pos.updatedAt > latestTs) {
      latestTs = pos.updatedAt;
      latestModule = pos.module;
    }
  }

  return {
    lastActiveModule: latestModule,
    positions: merged,
  };
}

export function getActiveContinueReadingPosition(
  storage?: StorageLike | null
): TadabburReadingPosition | null {
  const state = resolveUnifiedReadingProgress(storage);
  if (!state.lastActiveModule) return null;
  return state.positions[state.lastActiveModule] ?? null;
}

let activeContinueReadingSync: {
  executor: (data: Record<string, unknown>) => Promise<{ error?: unknown } | void>;
} | null = null;

export const REMOTE_CONTINUE_READING_FIELD = 'tadabbur_continue_reading';

function parseUnifiedStateRecord(raw: unknown): UnifiedTadabburReadingState | null {
  if (!isRecord(raw)) return null;
  const positions: Partial<Record<TadabburProgressModuleId, TadabburReadingPosition>> = {};
  if (isRecord(raw.positions)) {
    for (const [key, val] of Object.entries(raw.positions)) {
      const clean = parsePosition(val);
      if (clean && key === clean.module) {
        positions[clean.module] = clean;
      }
    }
  }
  let latestModule: TadabburProgressModuleId | null = null;
  let latestTs = -1;
  for (const pos of Object.values(positions)) {
    if (pos && pos.updatedAt > latestTs) {
      latestTs = pos.updatedAt;
      latestModule = pos.module;
    }
  }
  return {
    lastActiveModule: latestModule,
    positions,
  };
}

/**
 * Reconciles local Unified Continue Reading state with Supabase `user_metadata`
 * using per-module `updatedAt` timestamps (guest -> account merge & multi-device sync).
 */
export function syncUnifiedReadingProgressWithSession(
  metadata: Record<string, unknown> | null | undefined,
  executor: (data: Record<string, unknown>) => Promise<{ error?: unknown } | void>,
  storage?: StorageLike | null
): UnifiedTadabburReadingState {
  activeContinueReadingSync = { executor };
  const st = storage === undefined ? getDefaultStorage() : storage;
  const localState = resolveUnifiedReadingProgress(st);
  const remoteState = parseUnifiedStateRecord(metadata?.[REMOTE_CONTINUE_READING_FIELD]);

  const mergedPositions: Partial<Record<TadabburProgressModuleId, TadabburReadingPosition>> = {
    ...localState.positions,
  };
  let shouldWriteLocal = false;
  let shouldPushRemote = false;

  const remotePositions = remoteState?.positions ?? {};
  const allModules = new Set<TadabburProgressModuleId>([
    ...(Object.keys(localState.positions) as TadabburProgressModuleId[]),
    ...(Object.keys(remotePositions) as TadabburProgressModuleId[]),
  ]);

  for (const mod of allModules) {
    const lPos = localState.positions[mod];
    const rPos = remotePositions[mod];
    if (lPos && !rPos) {
      mergedPositions[mod] = lPos;
      shouldPushRemote = true;
    } else if (!lPos && rPos) {
      mergedPositions[mod] = rPos;
      shouldWriteLocal = true;
    } else if (lPos && rPos) {
      if (rPos.updatedAt > lPos.updatedAt) {
        mergedPositions[mod] = rPos;
        shouldWriteLocal = true;
      } else if (lPos.updatedAt > rPos.updatedAt) {
        mergedPositions[mod] = lPos;
        shouldPushRemote = true;
      }
    }
  }

  let latestModule: TadabburProgressModuleId | null = null;
  let latestTs = -1;
  for (const pos of Object.values(mergedPositions)) {
    if (pos && pos.updatedAt > latestTs) {
      latestTs = pos.updatedAt;
      latestModule = pos.module;
    }
  }

  const merged: UnifiedTadabburReadingState = {
    lastActiveModule: latestModule,
    positions: mergedPositions,
  };

  if (shouldWriteLocal && st) {
    try {
      st.setItem(UNIFIED_READING_PROGRESS_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }
    emitUnifiedChange();
  }

  if (shouldPushRemote && Object.keys(merged.positions).length > 0) {
    void Promise.resolve(
      executor({ [REMOTE_CONTINUE_READING_FIELD]: merged })
    ).catch(() => {});
  }

  return merged;
}

export function clearUnifiedReadingSyncSession(): void {
  activeContinueReadingSync = null;
}

export function saveUnifiedReadingPosition(
  position: Omit<TadabburReadingPosition, 'updatedAt'> & { updatedAt?: number },
  storage?: StorageLike | null
): UnifiedTadabburReadingState {
  const st = storage === undefined ? getDefaultStorage() : storage;
  const current = loadRawUnifiedState(st);
  const fullPos: TadabburReadingPosition = {
    ...position,
    updatedAt: typeof position.updatedAt === 'number' ? position.updatedAt : Date.now(),
  };
  const next: UnifiedTadabburReadingState = {
    lastActiveModule: fullPos.module,
    positions: {
      ...current.positions,
      [fullPos.module]: fullPos,
    },
  };
  if (st) {
    try {
      st.setItem(UNIFIED_READING_PROGRESS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  if (activeContinueReadingSync && storage === undefined) {
    void Promise.resolve(
      activeContinueReadingSync.executor({ [REMOTE_CONTINUE_READING_FIELD]: next })
    ).catch(() => {});
  }
  emitUnifiedChange();
  return next;
}

export function subscribeUnifiedReadingProgress(listener: () => void): () => void {
  ensureStorageListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
