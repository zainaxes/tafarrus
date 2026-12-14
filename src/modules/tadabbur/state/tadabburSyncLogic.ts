/**
 * Taffarus Tadabbur Phase 6 — Deterministic State Sync, Timestamp Reconciliation & Offline Retry Queue
 *
 * Pure reconciliation logic (Node-testable) + lightweight browser sync queue for
 * all 13-language, paper theme, font scale, reader toggles, Names density, and
 * unified Continue Reading preferences across:
 *   - Guest -> Sign-in upward merge
 *   - Multi-device / two-tab timestamp reconciliation (`updatedAt` wins)
 *   - Offline mutation queuing & automatic `online` flush
 *   - Clean sign-out isolation without infinite onboarding gate loops
 */

import type { StorageLike } from '../vaults/savedVaultsStore';
import type {
  TadabburProgressModuleId,
  TadabburReadingPosition,
  UnifiedTadabburReadingState,
} from '../progress/unifiedReadingProgress';

export const TADABBUR_PREF_TIMESTAMPS_KEY = 'tadabbur_pref_timestamps_v1';
export const TADABBUR_PENDING_SYNC_KEY = 'tadabbur_pending_sync_v1';
export const TADABBUR_METADATA_TIMESTAMPS_FIELD = 'tadabbur_pref_timestamps';

export interface TimestampedReconcileInput<T> {
  hasLocal: boolean;
  localValue: T | null;
  localUpdatedAt: number;
  hasRemote: boolean;
  remoteValue: T | null;
  remoteUpdatedAt: number;
  isEqual?: (a: T, b: T) => boolean;
}

export interface TimestampedReconcileResult<T> {
  action: 'none' | 'apply_remote' | 'push_remote';
  resolvedValue: T | null;
  resolvedUpdatedAt: number;
}

/**
 * Deterministic LWW (Last-Write-Wins) reconciliation between local `localStorage`
 * and remote Supabase `user_metadata` for any preference value.
 */
export function reconcileTimestampedPreference<T>(
  input: TimestampedReconcileInput<T>
): TimestampedReconcileResult<T> {
  const {
    hasLocal,
    localValue,
    localUpdatedAt,
    hasRemote,
    remoteValue,
    remoteUpdatedAt,
    isEqual = (a, b) => a === b,
  } = input;

  const validLocal = hasLocal && localValue !== null;
  const validRemote = hasRemote && remoteValue !== null;

  if (!validLocal && !validRemote) {
    return { action: 'none', resolvedValue: null, resolvedUpdatedAt: 0 };
  }

  if (validLocal && !validRemote) {
    return {
      action: 'push_remote',
      resolvedValue: localValue,
      resolvedUpdatedAt: localUpdatedAt > 0 ? localUpdatedAt : Date.now(),
    };
  }

  if (!validLocal && validRemote) {
    return {
      action: 'apply_remote',
      resolvedValue: remoteValue,
      resolvedUpdatedAt: remoteUpdatedAt > 0 ? remoteUpdatedAt : Date.now(),
    };
  }

  // Both valid
  const lVal = localValue as T;
  const rVal = remoteValue as T;
  const lTs = Number.isFinite(localUpdatedAt) && localUpdatedAt > 0 ? localUpdatedAt : 0;
  const rTs = Number.isFinite(remoteUpdatedAt) && remoteUpdatedAt > 0 ? remoteUpdatedAt : 0;

  if (isEqual(lVal, rVal)) {
    return {
      action: 'none',
      resolvedValue: lVal,
      resolvedUpdatedAt: Math.max(lTs, rTs),
    };
  }

  if (rTs > lTs) {
    return {
      action: 'apply_remote',
      resolvedValue: rVal,
      resolvedUpdatedAt: rTs,
    };
  }

  if (lTs > rTs) {
    return {
      action: 'push_remote',
      resolvedValue: lVal,
      resolvedUpdatedAt: lTs,
    };
  }

  // Equal timestamps (both 0 or identical ms): authoritative account remote wins
  return {
    action: 'apply_remote',
    resolvedValue: rVal,
    resolvedUpdatedAt: rTs,
  };
}

/**
 * Merges local and remote Unified Continue Reading states per-module using `updatedAt`.
 */
export function reconcileUnifiedReadingStates(
  localState: UnifiedTadabburReadingState,
  remoteState: UnifiedTadabburReadingState | null
): {
  merged: UnifiedTadabburReadingState;
  shouldWriteLocal: boolean;
  shouldPushRemote: boolean;
} {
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

  return {
    merged: {
      lastActiveModule: latestModule,
      positions: mergedPositions,
    },
    shouldWriteLocal,
    shouldPushRemote,
  };
}

function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // restricted context
  }
  return null;
}

export function readLocalPrefTimestamp(
  key: string,
  storage?: StorageLike | null
): number {
  const st = storage === undefined ? getBrowserStorage() : storage;
  if (!st) return 0;
  try {
    const raw = st.getItem(TADABBUR_PREF_TIMESTAMPS_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[key];
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function writeLocalPrefTimestamp(
  key: string,
  ts: number,
  storage?: StorageLike | null
): void {
  const st = storage === undefined ? getBrowserStorage() : storage;
  if (!st) return;
  try {
    const raw = st.getItem(TADABBUR_PREF_TIMESTAMPS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const next = parsed && typeof parsed === 'object' ? { ...parsed } : {};
    next[key] = ts;
    st.setItem(TADABBUR_PREF_TIMESTAMPS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota/storage errors
  }
}

export function readRemotePrefTimestamp(
  metadata: Record<string, unknown> | null | undefined,
  key: string
): number {
  if (!metadata || typeof metadata !== 'object') return 0;
  const map = metadata[TADABBUR_METADATA_TIMESTAMPS_FIELD];
  if (!map || typeof map !== 'object') return 0;
  const val = (map as Record<string, unknown>)[key];
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
}

// ============================================================================
// OFFLINE-RESILIENT METADATA SYNC QUEUE
// ============================================================================

export interface PendingMetadataPatch {
  values: Record<string, unknown>;
  timestamps: Record<string, number>;
}

export type MetadataSyncExecutor = (
  mergedData: Record<string, unknown>
) => Promise<{ error?: unknown } | void>;

function readPendingQueue(storage: StorageLike | null): PendingMetadataPatch {
  if (!storage) return { values: {}, timestamps: {} };
  try {
    const raw = storage.getItem(TADABBUR_PENDING_SYNC_KEY);
    if (!raw) return { values: {}, timestamps: {} };
    const parsed = JSON.parse(raw) as Partial<PendingMetadataPatch>;
    return {
      values: parsed?.values && typeof parsed.values === 'object' ? { ...parsed.values } : {},
      timestamps:
        parsed?.timestamps && typeof parsed.timestamps === 'object'
          ? { ...parsed.timestamps }
          : {},
    };
  } catch {
    return { values: {}, timestamps: {} };
  }
}

function writePendingQueue(storage: StorageLike | null, patch: PendingMetadataPatch): void {
  if (!storage) return;
  try {
    if (Object.keys(patch.values).length === 0) {
      if (typeof storage.removeItem === 'function') {
        storage.removeItem(TADABBUR_PENDING_SYNC_KEY);
      } else {
        storage.setItem(TADABBUR_PENDING_SYNC_KEY, '');
      }
    } else {
      storage.setItem(TADABBUR_PENDING_SYNC_KEY, JSON.stringify(patch));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function createOfflineMetadataSyncQueue(
  executor: MetadataSyncExecutor,
  storageOverride?: StorageLike | null
) {
  let flushing = false;
  let knownRemoteTimestamps: Record<string, number> = {};

  const getStorage = () =>
    storageOverride === undefined ? getBrowserStorage() : storageOverride;

  const mergeRemoteTimestamps = (
    metadata: Record<string, unknown> | null | undefined
  ) => {
    const map = metadata?.[TADABBUR_METADATA_TIMESTAMPS_FIELD];
    if (map && typeof map === 'object') {
      for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          knownRemoteTimestamps[k] = Math.max(knownRemoteTimestamps[k] ?? 0, v);
        }
      }
    }
  };

  const enqueue = (key: string, value: unknown, updatedAt: number): PendingMetadataPatch => {
    const st = getStorage();
    const cur = readPendingQueue(st);
    const prevTs = cur.timestamps[key] ?? 0;
    if (updatedAt >= prevTs) {
      cur.values[key] = value;
      cur.timestamps[key] = updatedAt;
      writePendingQueue(st, cur);
    }
    return cur;
  };

  const flush = async (isOnlineOverride?: boolean): Promise<boolean> => {
    if (flushing) return false;
    const online =
      typeof isOnlineOverride === 'boolean'
        ? isOnlineOverride
        : typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!online) return false;

    const st = getStorage();
    const snapshot = readPendingQueue(st);
    const keys = Object.keys(snapshot.values);
    if (keys.length === 0) return true;

    flushing = true;
    try {
      const mergedTimestamps: Record<string, number> = {
        ...knownRemoteTimestamps,
        ...snapshot.timestamps,
      };
      const payload: Record<string, unknown> = {
        ...snapshot.values,
        [TADABBUR_METADATA_TIMESTAMPS_FIELD]: mergedTimestamps,
      };
      const result = await executor(payload);
      if (result && 'error' in result && result.error) {
        return false;
      }

      knownRemoteTimestamps = mergedTimestamps;

      // Only remove keys whose timestamp has not advanced while in-flight
      const latest = readPendingQueue(st);
      for (const k of keys) {
        if ((latest.timestamps[k] ?? 0) <= (snapshot.timestamps[k] ?? 0)) {
          delete latest.values[k];
          delete latest.timestamps[k];
        }
      }
      writePendingQueue(st, latest);
      return true;
    } catch {
      return false;
    } finally {
      flushing = false;
    }
  };

  const clear = () => {
    knownRemoteTimestamps = {};
    writePendingQueue(getStorage(), { values: {}, timestamps: {} });
  };

  const peek = () => readPendingQueue(getStorage());

  return {
    enqueue,
    flush,
    clear,
    peek,
    mergeRemoteTimestamps,
  };
}

let sharedQueue: ReturnType<typeof createOfflineMetadataSyncQueue> | null = null;
let onlineListenerAttached = false;
let sharedAuthActive = false;

export function setTadabburAuthSyncActive(
  active: boolean,
  remoteMetadata?: Record<string, unknown> | null,
  executor?: MetadataSyncExecutor
): void {
  sharedAuthActive = active;
  if (!sharedQueue && executor) {
    sharedQueue = createOfflineMetadataSyncQueue(executor);
  }
  if (!active) {
    sharedQueue?.clear();
    return;
  }
  if (remoteMetadata) {
    sharedQueue?.mergeRemoteTimestamps(remoteMetadata);
  }
  if (sharedQueue) {
    void sharedQueue.flush();
  }
  if (!onlineListenerAttached && typeof window !== 'undefined') {
    onlineListenerAttached = true;
    window.addEventListener('online', () => {
      if (sharedAuthActive && sharedQueue) {
        void sharedQueue.flush(true);
      }
    });
  }
}

export function enqueueTadabburMetadataSync(
  key: string,
  value: unknown,
  updatedAt: number,
  executor: MetadataSyncExecutor,
  hasAuthSession: boolean
): void {
  if (!hasAuthSession) return;
  if (!sharedQueue) {
    sharedQueue = createOfflineMetadataSyncQueue(executor);
  }
  sharedQueue.enqueue(key, value, updatedAt);
  void sharedQueue.flush();
}
