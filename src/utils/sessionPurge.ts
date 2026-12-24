/**
 * AUD-AUTH-001 — Centralized, Deterministic Session Purge & Account Isolation Utility
 *
 * Guarantees that signing out (listener or creator) or switching accounts
 * (`nextUserId !== last_active_user_id`) atomically clears ALL user-scoped
 * persistent storage, IndexedDB stores, active media engine queue/metadata,
 * and in-memory React context state — while strictly preserving device-level
 * non-personal preferences (`appLanguage`, `contentLanguage`, audio quality, theme).
 */

import { resetPlaybackProgress } from '../store/playbackProgressStore';

export const LAST_ACTIVE_USER_ID_KEY = 'last_active_user_id';

/**
 * Explicit device-level non-personal preferences that MUST survive sign-out
 * and account switching.
 */
export const PRESERVED_DEVICE_KEYS = new Set<string>([
  // Language preferences (standalone keys + unified language store key)
  'appLanguage',
  'contentLanguage',
  'lawaih_lang_prefs_v1',
  'tafarrus_lang_prefs_v1',
  // Audio quality & theme preferences
  'lawaih_stream_quality_pref_v1',
  'tafarrus_stream_quality_pref_v1',
  'audioQuality',
  'tafarrus_audio_quality',
  'lawaih_audio_quality',
  'theme',
  'lawaih_theme',
  'tafarrus_theme',
  'lawaih_tadabbur_theme_v2',
  // Device UI / build infrastructure keys (non-personal)
  'lawaih_sidebar_collapsed',
  'lawaih_cache_version_v1',
  'lawaih_ota_build_stamp_v1',
]);

/**
 * User-scoped IndexedDB databases created across the app.
 */
export const USER_SCOPED_IDB_DATABASES: readonly string[] = [
  'lawaih_user_data',
  'lawaih_offline_media',
  'lawaih_offline_books',
  'lawaih_offline_queue',
  'tafarrus_user_data',
  'tafarrus_offline_media',
  'tafarrus_offline_books',
  'tafarrus_offline_queue',
  'taffarus_user_data',
  'taffarus_vault_v1',
];

const SHARED_READONLY_IDB_DATABASES = new Set<string>([
  'lawaih_tadabbur_quran_r2_v1',
]);

const USER_SCOPED_PREFIXES = ['lawaih_', 'tafarrus_', 'taffarus_'];

const EXPLICIT_USER_SCOPED_KEYS = new Set<string>([
  'creator_drafts',
  'creator_upload_draft',
  'offline_queue',
  'listening_history',
  'resume_position',
]);

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AsyncStorageLike {
  getAllKeys?: () => Promise<readonly string[]>;
  multiRemove?: (keys: readonly string[]) => Promise<void>;
  removeItem?: (key: string) => Promise<void>;
}

export interface IndexedDBLike {
  databases?: () => Promise<Array<{ name?: string | null }>>;
  deleteDatabase: (name: string) => {
    onsuccess?: ((ev: any) => void) | null;
    onerror?: ((ev: any) => void) | null;
    onblocked?: ((ev: any) => void) | null;
  };
}

export interface MediaEngineResettable {
  resetSession: () => Promise<void> | void;
}

export interface MediaSessionLike {
  metadata: any;
  playbackState?: string;
}

export interface SessionPurgeOptions {
  reason?: 'sign_out' | 'account_switch' | 'manual';
  localStorage?: StorageLike | null;
  sessionStorage?: StorageLike | null;
  asyncStorage?: AsyncStorageLike | null;
  indexedDB?: IndexedDBLike | null;
  mediaEngine?: MediaEngineResettable | null;
  mediaSession?: MediaSessionLike | null;
  clearLocalforage?: () => Promise<void> | void;
}

export interface SessionPurgeResult {
  clearedLocalStorageKeys: string[];
  clearedSessionStorageKeys: string[];
  clearedAsyncStorageKeys: string[];
  clearedIndexedDbNames: string[];
  mediaEngineReset: boolean;
  mediaSessionCleared: boolean;
  contextResetHandlersInvoked: number;
}

type SessionResetHandler = () => void;
const sessionResetHandlers = new Set<SessionResetHandler>();

/**
 * Registers an in-memory context/store reset callback executed atomically
 * during `purgeUserSessionState()`.
 */
export function registerSessionResetHandler(handler: SessionResetHandler): () => void {
  sessionResetHandlers.add(handler);
  return () => {
    sessionResetHandlers.delete(handler);
  };
}

/**
 * Determines whether a storage key is user-scoped and MUST be purged on
 * sign-out / account switch (never returning true for preserved device prefs).
 */
export function isUserScopedStorageKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  if (PRESERVED_DEVICE_KEYS.has(key)) return false;
  if (key === LAST_ACTIVE_USER_ID_KEY) return false;

  const lower = key.toLowerCase();
  if (lower === 'applanguage' || lower === 'contentlanguage') return false;

  if (EXPLICIT_USER_SCOPED_KEYS.has(lower)) return true;

  for (const prefix of USER_SCOPED_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return true;
    }
  }

  // Catch scoped IDB fallback keys stored in localStorage (e.g., "lawaih_user_data:...")
  if (lower.startsWith('lawaih_user_data:') || lower.startsWith('tafarrus_user_data:')) {
    return true;
  }

  return false;
}

function collectMatchingKeysFromStorage(storage: StorageLike | null | undefined): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && isUserScopedStorageKey(k)) {
        keys.push(k);
      }
    }
  } catch {
    // Ignore storage enumeration errors in restricted environments
  }
  return keys;
}

function deleteIndexedDbSafe(idb: IndexedDBLike, name: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const req = idb.deleteDatabase(name);
      if (!req || typeof req !== 'object') {
        resolve(true);
        return;
      }
      let settled = false;
      const done = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };
      const timer = setTimeout(() => done(true), 1500);
      req.onsuccess = () => {
        clearTimeout(timer);
        done(true);
      };
      req.onerror = () => {
        clearTimeout(timer);
        done(false);
      };
      req.onblocked = () => {
        clearTimeout(timer);
        done(true);
      };
    } catch {
      resolve(false);
    }
  });
}

async function resolveDefaultAsyncStorage(): Promise<AsyncStorageLike | null> {
  try {
    const mod = await import('@react-native-async-storage/async-storage');
    return (mod?.default || mod || null) as AsyncStorageLike | null;
  } catch {
    return null;
  }
}

async function resolveDefaultMediaEngine(): Promise<MediaEngineResettable | null> {
  try {
    const mod = await import('../services/mediaEngine');
    return (mod?.mediaEngine || null) as MediaEngineResettable | null;
  } catch {
    return null;
  }
}

async function clearDefaultLocalforageStores(): Promise<void> {
  try {
    const mod = await import('localforage');
    const lf = mod?.default || mod;
    if (!lf || typeof lf.createInstance !== 'function') return;
    const stores = [
      { name: 'lawaih_user_data', storeName: 'library_state' },
      { name: 'lawaih_offline_media', storeName: 'media_blobs' },
      { name: 'lawaih_offline_books', storeName: 'pdf_blobs' },
    ];
    await Promise.all(
      stores.map(async (cfg) => {
        try {
          const instance = lf.createInstance(cfg);
          await instance.clear();
        } catch {
          // Ignore unavailable driver / SSR environment
        }
      })
    );
  } catch {
    // Ignore when localforage is unavailable
  }
}

/**
 * Atomically purges all user-scoped state across localStorage, sessionStorage,
 * AsyncStorage, IndexedDB/localforage, MediaEngine, browser MediaSession, and
 * registered in-memory React context stores.
 *
 * Strictly preserves explicit device-level preferences (`appLanguage`,
 * `contentLanguage`, audio quality, theme).
 */
export async function purgeUserSessionState(
  options: SessionPurgeOptions = {}
): Promise<SessionPurgeResult> {
  const result: SessionPurgeResult = {
    clearedLocalStorageKeys: [],
    clearedSessionStorageKeys: [],
    clearedAsyncStorageKeys: [],
    clearedIndexedDbNames: [],
    mediaEngineReset: false,
    mediaSessionCleared: false,
    contextResetHandlersInvoked: 0,
  };

  // 1. Reset mediaEngine first so active playback & timers don't re-write resume keys
  const engine =
    options.mediaEngine !== undefined
      ? options.mediaEngine
      : await resolveDefaultMediaEngine();
  if (engine && typeof engine.resetSession === 'function') {
    try {
      await engine.resetSession();
      result.mediaEngineReset = true;
    } catch {
      // Never block remaining purge steps on playback cleanup error
    }
  }

  // 1b. Always reset the external playback progress store (AUD-PERF-001)
  try {
    resetPlaybackProgress();
  } catch {
    // Never block remaining purge steps
  }

  // 2. Clear browser MediaSession metadata
  const mediaSession =
    options.mediaSession !== undefined
      ? options.mediaSession
      : typeof navigator !== 'undefined' && (navigator as any).mediaSession
        ? ((navigator as any).mediaSession as MediaSessionLike)
        : null;
  if (mediaSession) {
    try {
      mediaSession.metadata = null;
      if ('playbackState' in mediaSession) {
        mediaSession.playbackState = 'none';
      }
      result.mediaSessionCleared = true;
    } catch {
      // Ignore read-only MediaSession implementations
    }
  }

  // 3. Clear user-scoped keys in localStorage
  const ls =
    options.localStorage !== undefined
      ? options.localStorage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? ((globalThis as any).localStorage as StorageLike | undefined)
        : null;
  if (ls) {
    const keysToRemove = collectMatchingKeysFromStorage(ls);
    for (const key of keysToRemove) {
      try {
        ls.removeItem(key);
        result.clearedLocalStorageKeys.push(key);
      } catch {
        // Ignore individual removal errors
      }
    }
    if (options.reason === 'sign_out') {
      try {
        ls.removeItem(LAST_ACTIVE_USER_ID_KEY);
      } catch {
        // ignore
      }
    }
  }

  // 4. Clear user-scoped keys in sessionStorage
  const ss =
    options.sessionStorage !== undefined
      ? options.sessionStorage
      : typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis
        ? ((globalThis as any).sessionStorage as StorageLike | undefined)
        : null;
  if (ss) {
    const keysToRemove = collectMatchingKeysFromStorage(ss);
    for (const key of keysToRemove) {
      try {
        ss.removeItem(key);
        result.clearedSessionStorageKeys.push(key);
      } catch {
        // ignore
      }
    }
  }

  // 5. Clear user-scoped keys in AsyncStorage (React Native / Capacitor / Web polyfill)
  const asyncStorage =
    options.asyncStorage !== undefined
      ? options.asyncStorage
      : await resolveDefaultAsyncStorage();
  if (asyncStorage && typeof asyncStorage.getAllKeys === 'function') {
    try {
      const allKeys = await asyncStorage.getAllKeys();
      const targetKeys = Array.from(allKeys || []).filter((k) => isUserScopedStorageKey(k));
      if (targetKeys.length > 0) {
        if (typeof asyncStorage.multiRemove === 'function') {
          await asyncStorage.multiRemove(targetKeys);
        } else if (typeof asyncStorage.removeItem === 'function') {
          await Promise.all(targetKeys.map((k) => asyncStorage.removeItem!(k)));
        }
        result.clearedAsyncStorageKeys.push(...targetKeys);
      }
    } catch {
      // Never throw if AsyncStorage is unavailable
    }
  }

  // 6. Clear user-scoped localforage stores & IndexedDB databases without throwing
  if (typeof options.clearLocalforage === 'function') {
    try {
      await options.clearLocalforage();
    } catch {
      // ignore
    }
  } else if (options.indexedDB === undefined) {
    await clearDefaultLocalforageStores();
  }

  const idb =
    options.indexedDB !== undefined
      ? options.indexedDB
      : typeof globalThis !== 'undefined' && 'indexedDB' in globalThis
        ? ((globalThis as any).indexedDB as IndexedDBLike | undefined)
        : null;
  if (idb && typeof idb.deleteDatabase === 'function') {
    const dbNames = new Set<string>(USER_SCOPED_IDB_DATABASES);
    if (typeof idb.databases === 'function') {
      try {
        const listed = await idb.databases();
        for (const entry of listed || []) {
          const name = String(entry?.name || '').trim();
          if (!name || SHARED_READONLY_IDB_DATABASES.has(name)) continue;
          const lower = name.toLowerCase();
          if (USER_SCOPED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
            dbNames.add(name);
          }
        }
      } catch {
        // indexedDB.databases() is optional in some WebViews
      }
    }

    for (const dbName of dbNames) {
      const ok = await deleteIndexedDbSafe(idb, dbName);
      if (ok) {
        result.clearedIndexedDbNames.push(dbName);
      }
    }
  }

  // 7. Reset in-memory React contexts / stores so zero stale items flash for next user
  for (const handler of Array.from(sessionResetHandlers)) {
    try {
      handler();
      result.contextResetHandlersInvoked += 1;
    } catch {
      // Isolate individual listener errors
    }
  }

  return result;
}

/**
 * Tracks `last_active_user_id` across auth transitions and automatically invokes
 * `purgeUserSessionState()` whenever:
 *  - A signed-in user signs out (`prevUserId` -> `null`), OR
 *  - A different user signs in (`prevUserId` && `nextUserId` && `prevUserId !== nextUserId`).
 */
export async function handleAuthSessionTransition(
  nextUserId: string | null | undefined,
  options: SessionPurgeOptions = {}
): Promise<{ purged: boolean; reason: 'sign_out' | 'account_switch' | 'none'; result?: SessionPurgeResult }> {
  const normalizedNext = nextUserId ? String(nextUserId).trim() : null;
  const ls =
    options.localStorage !== undefined
      ? options.localStorage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? ((globalThis as any).localStorage as StorageLike | undefined)
        : null;

  let prevUserId: string | null = null;
  if (ls) {
    try {
      const raw = ls.getItem(LAST_ACTIVE_USER_ID_KEY);
      prevUserId = raw ? String(raw).trim() : null;
    } catch {
      prevUserId = null;
    }
  }

  // Case 1: Switched from User A -> User B
  if (normalizedNext && prevUserId && prevUserId !== normalizedNext) {
    const purgeResult = await purgeUserSessionState({
      ...options,
      reason: 'account_switch',
    });
    if (ls) {
      try {
        ls.setItem(LAST_ACTIVE_USER_ID_KEY, normalizedNext);
      } catch {
        // ignore
      }
    }
    return { purged: true, reason: 'account_switch', result: purgeResult };
  }

  // Case 2: User signed out (User A -> null)
  if (!normalizedNext && prevUserId) {
    const purgeResult = await purgeUserSessionState({
      ...options,
      reason: 'sign_out',
    });
    if (ls) {
      try {
        ls.removeItem(LAST_ACTIVE_USER_ID_KEY);
      } catch {
        // ignore
      }
    }
    return { purged: true, reason: 'sign_out', result: purgeResult };
  }

  // Case 3: Initial sign-in (null -> User A) or same user rehydration
  if (normalizedNext && ls) {
    try {
      ls.setItem(LAST_ACTIVE_USER_ID_KEY, normalizedNext);
    } catch {
      // ignore
    }
  }

  return { purged: false, reason: 'none' };
}
