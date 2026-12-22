/**
 * Taffarus Universal Vault — Local-First IndexedDB Store, Legacy Migration,
 * Cross-Tab BroadcastChannel, & Automatic LWW Tombstone Sync Engine.
 *
 * Single source of truth for likes, saves, bookmarks, last_read positions,
 * and custom cross-module collections across Web, Android, and Tauri Desktop.
 */

import type {
  VaultBackupPayload,
  VaultCollection,
  VaultCollectionItem,
  VaultEntityType,
  VaultItem,
  VaultItemSnapshot,
  VaultRelation,
  VaultSummary,
  VaultSyncMeta,
  VaultSyncPullResult,
  VaultSyncPushResult,
  VaultSyncTransport,
} from './types';
import {
  computeVaultSummary,
  defaultDeepLinkForEntity,
  generateUuidV4,
  makeCollectionItemKey,
  makeVaultEntityKey,
  makeVaultItemKey,
  pickLwwRecord,
  sanitizeSnapshot,
  sanitizeVaultCollection,
  sanitizeVaultCollectionItem,
  sanitizeVaultItem,
  truncateClean,
} from './vaultSanitize';

export const VAULT_DB_NAME = 'taffarus_vault_v1';
export const VAULT_DB_VERSION = 1;
export const VAULT_FALLBACK_LS_KEY = 'taffarus_vault_v1_fallback';
export const VAULT_BROADCAST_CHANNEL = 'taffarus_vault_sync';
export const VAULT_SYNC_DEBOUNCE_MS = 2000;

const STORE_ITEMS = 'items';
const STORE_COLLECTIONS = 'collections';
const STORE_COLLECTION_ITEMS = 'collection_items';
const STORE_META = 'meta';

export interface VaultAuthSession {
  userId: string;
  accessToken: string;
}

export interface VaultRealtimeLike {
  channel(name: string): {
    on(
      type: string,
      filter: Record<string, unknown>,
      callback: (payload: unknown) => void
    ): any;
    subscribe(): any;
  };
  removeChannel?(channel: any): Promise<unknown> | unknown;
}

export interface VaultStoreOptions {
  useIndexedDb?: boolean;
  localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  transport?: VaultSyncTransport | null;
  broadcastChannelFactory?: (name: string) => BroadcastChannel | null;
  debounceMs?: number;
  now?: () => Date;
  skipLegacyMigration?: boolean;
  isOnline?: () => boolean;
}

export interface VaultSnapshot {
  version: number;
  hydrated: boolean;
  items: VaultItem[];
  allItems: VaultItem[];
  collections: VaultCollection[];
  collectionItems: VaultCollectionItem[];
  summary: VaultSummary;
  meta: VaultSyncMeta;
}

interface BroadcastMessage {
  type: 'vault_updated';
  senderId: string;
  ts: number;
}

function getDefaultLocalStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

async function resolveApiOrigin(): Promise<string> {
  try {
    const mod = await import('../../platform/detect');
    return mod.getApiOrigin();
  } catch {
    return '';
  }
}

function createDefaultTransport(): VaultSyncTransport {
  return {
    async push(payload, { replaceAll, accessToken, keepalive }) {
      const origin = await resolveApiOrigin();
      const res = await fetch(`${origin}/api/vault/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          items: payload.items,
          collections: payload.collections,
          collection_items: payload.collection_items,
          replace_all: replaceAll,
        }),
        keepalive: Boolean(keepalive),
      });
      if (!res.ok) {
        throw new Error(`Vault push failed (${res.status})`);
      }
      const env = await res.json();
      if (!env?.ok) {
        throw new Error(env?.error || 'Vault push rejected');
      }
      return (env.data || {
        merged_items_count: 0,
        merged_collections_count: 0,
        server_time: new Date().toISOString(),
      }) as VaultSyncPushResult;
    },
    async pull({ since, accessToken }) {
      const origin = await resolveApiOrigin();
      const qs = since ? `?since=${encodeURIComponent(since)}` : '';
      const res = await fetch(`${origin}/api/vault/pull${qs}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        throw new Error(`Vault pull failed (${res.status})`);
      }
      const env = await res.json();
      if (!env?.ok) {
        throw new Error(env?.error || 'Vault pull rejected');
      }
      return (env.data || {
        items: [],
        collections: [],
        collection_items: [],
        server_time: new Date().toISOString(),
      }) as VaultSyncPullResult;
    },
  };
}

function createEmptyMeta(): VaultSyncMeta {
  return {
    last_synced_at: null,
    bound_user_id: null,
    dirty: false,
    legacy_migrated_v1: false,
    sync_status: 'guest_local',
    last_error: null,
  };
}

function readLegacyJsonArray(ls: Pick<Storage, 'getItem'> | null, key: string): unknown[] {
  if (!ls) return [];
  try {
    const raw = ls.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn(`[vault] failed to parse legacy array key "${key}"`, err);
    return [];
  }
}

function readLegacyJsonObject(
  ls: Pick<Storage, 'getItem'> | null,
  key: string
): Record<string, unknown> | null {
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function idbReadStoreKey<T>(dbName: string, storeName: string, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (val: T | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    try {
      const req = window.indexedDB.open(dbName);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(storeName)) {
          db.close();
          finish(null);
          return;
        }
        try {
          const tx = db.transaction([storeName], 'readonly');
          const getReq = tx.objectStore(storeName).get(key);
          getReq.onsuccess = () => {
            const val = (getReq.result as T) ?? null;
            db.close();
            finish(val);
          };
          getReq.onerror = () => {
            db.close();
            finish(null);
          };
        } catch {
          db.close();
          finish(null);
        }
      };
      req.onerror = () => finish(null);
      req.onupgradeneeded = (ev) => {
        // Never mutate an uninitialized legacy database during migration read
        const tx = (ev.target as IDBOpenDBRequest)?.transaction;
        tx?.abort();
        finish(null);
      };
    } catch {
      finish(null);
    }
  });
}

function idbDeleteDbIfExists(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve();
      return;
    }
    try {
      const req = window.indexedDB.deleteDatabase(VAULT_DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

export class UniversalVaultStore {
  private readonly itemsMap = new Map<string, VaultItem>();
  private readonly collectionsMap = new Map<string, VaultCollection>();
  private readonly collectionItemsMap = new Map<string, VaultCollectionItem>();
  private meta: VaultSyncMeta = createEmptyMeta();

  private readonly listeners = new Set<() => void>();
  private readonly senderId = generateUuidV4();
  private readonly useIndexedDb: boolean;
  private readonly ls: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private readonly transport: VaultSyncTransport;
  private readonly debounceMs: number;
  private readonly nowFn: () => Date;
  private readonly skipLegacyMigration: boolean;
  private readonly isOnlineFn: () => boolean;

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private channel: BroadcastChannel | null = null;
  private realtimeClient: VaultRealtimeLike | null = null;
  private realtimeSub: any = null;
  private authSession: VaultAuthSession | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private syncInFlight: Promise<void> | null = null;
  private windowListenersBound = false;

  private version = 0;
  private hydrated = false;
  private cachedSnapshot: VaultSnapshot | null = null;
  private hydratePromise: Promise<void> | null = null;

  constructor(options: VaultStoreOptions = {}) {
    this.useIndexedDb = options.useIndexedDb ?? (typeof window !== 'undefined' && Boolean(window.indexedDB));
    this.ls = options.localStorage !== undefined ? options.localStorage : getDefaultLocalStorage();
    this.transport = options.transport ?? createDefaultTransport();
    this.debounceMs = options.debounceMs ?? VAULT_SYNC_DEBOUNCE_MS;
    this.nowFn = options.now ?? (() => new Date());
    this.skipLegacyMigration = Boolean(options.skipLegacyMigration);
    this.isOnlineFn =
      options.isOnline ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));

    const bcFactory =
      options.broadcastChannelFactory ??
      ((name: string) => {
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            return new BroadcastChannel(name);
          }
        } catch {
          return null;
        }
        return null;
      });
    this.channel = bcFactory(VAULT_BROADCAST_CHANNEL);
    if (this.channel) {
      this.channel.onmessage = (ev: MessageEvent<BroadcastMessage>) => {
        const data = ev?.data;
        if (!data || data.type !== 'vault_updated' || data.senderId === this.senderId) return;
        void this.reloadFromStorage();
      };
    }

    this.bindWindowLifecycle();
    // Synchronously preload fallback snapshot if available for instant first paint
    this.preloadFallbackSync();
  }

  private nowIso(): string {
    return this.nowFn().toISOString();
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!this.useIndexedDb || typeof window === 'undefined' || !window.indexedDB) {
      return Promise.resolve(null);
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        try {
          const req = window.indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_ITEMS)) {
              const s = db.createObjectStore(STORE_ITEMS, { keyPath: 'k' });
              s.createIndex('by_updated', 'v.updated_at', { unique: false });
              s.createIndex('by_type', 'v.entity_type', { unique: false });
            }
            if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
              db.createObjectStore(STORE_COLLECTIONS, { keyPath: 'k' });
            }
            if (!db.objectStoreNames.contains(STORE_COLLECTION_ITEMS)) {
              const s = db.createObjectStore(STORE_COLLECTION_ITEMS, { keyPath: 'k' });
              s.createIndex('by_collection', 'v.collection_id', { unique: false });
            }
            if (!db.objectStoreNames.contains(STORE_META)) {
              db.createObjectStore(STORE_META, { keyPath: 'k' });
            }
          };
          req.onsuccess = () => {
            const db = req.result;
            db.onversionchange = () => {
              db.close();
              this.dbPromise = null;
            };
            resolve(db);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private preloadFallbackSync(): void {
    if (!this.ls || this.useIndexedDb) return;
    this.loadFromFallbackLocalStorage();
    this.hydrated = true;
  }

  private loadFromFallbackLocalStorage(): void {
    if (!this.ls) return;
    try {
      const raw = this.ls.getItem(VAULT_FALLBACK_LS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        items?: VaultItem[];
        collections?: VaultCollection[];
        collection_items?: VaultCollectionItem[];
        meta?: Partial<VaultSyncMeta>;
      };
      this.itemsMap.clear();
      this.collectionsMap.clear();
      this.collectionItemsMap.clear();
      for (const r of parsed.items || []) {
        const clean = sanitizeVaultItem(r);
        if (clean) {
          this.itemsMap.set(makeVaultItemKey(clean.entity_type, clean.entity_id, clean.relation), clean);
        }
      }
      for (const c of parsed.collections || []) {
        const clean = sanitizeVaultCollection(c);
        if (clean) this.collectionsMap.set(clean.id, clean);
      }
      for (const ci of parsed.collection_items || []) {
        const clean = sanitizeVaultCollectionItem(ci);
        if (clean) {
          this.collectionItemsMap.set(
            makeCollectionItemKey(clean.collection_id, clean.entity_type, clean.entity_id),
            clean
          );
        }
      }
      if (parsed.meta && typeof parsed.meta === 'object') {
        this.meta = {
          ...createEmptyMeta(),
          ...parsed.meta,
          sync_status: this.authSession ? (parsed.meta.sync_status || 'idle') : 'guest_local',
        };
      }
    } catch {
      // corrupt fallback ignored without crashing
    }
  }

  private persistFallbackSync(): void {
    if (!this.ls) return;
    try {
      this.ls.setItem(
        VAULT_FALLBACK_LS_KEY,
        JSON.stringify({
          items: Array.from(this.itemsMap.values()),
          collections: Array.from(this.collectionsMap.values()),
          collection_items: Array.from(this.collectionItemsMap.values()),
          meta: this.meta,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  private async readAllFromIdb(db: IDBDatabase): Promise<{
    items: VaultItem[];
    collections: VaultCollection[];
    collectionItems: VaultCollectionItem[];
    meta: Partial<VaultSyncMeta> | null;
  }> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(
          [STORE_ITEMS, STORE_COLLECTIONS, STORE_COLLECTION_ITEMS, STORE_META],
          'readonly'
        );
        const rItems = tx.objectStore(STORE_ITEMS).getAll();
        const rCols = tx.objectStore(STORE_COLLECTIONS).getAll();
        const rColItems = tx.objectStore(STORE_COLLECTION_ITEMS).getAll();
        const rMeta = tx.objectStore(STORE_META).get('sync_meta');
        tx.oncomplete = () => {
          resolve({
            items: (rItems.result || []).map((row: any) => row.v as VaultItem),
            collections: (rCols.result || []).map((row: any) => row.v as VaultCollection),
            collectionItems: (rColItems.result || []).map((row: any) => row.v as VaultCollectionItem),
            meta: (rMeta.result?.v as Partial<VaultSyncMeta>) || null,
          });
        };
        tx.onerror = () => resolve({ items: [], collections: [], collectionItems: [], meta: null });
      } catch {
        resolve({ items: [], collections: [], collectionItems: [], meta: null });
      }
    });
  }

  private async writeTransactionAtomic(changes: {
    items?: VaultItem[];
    collections?: VaultCollection[];
    collectionItems?: VaultCollectionItem[];
    clearAllFirst?: boolean;
    meta?: VaultSyncMeta;
  }, broadcastAfterCommit = false): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      this.persistFallbackSync();
      if (broadcastAfterCommit) this.broadcastUpdated();
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(
          [STORE_ITEMS, STORE_COLLECTIONS, STORE_COLLECTION_ITEMS, STORE_META],
          'readwrite'
        );
        const sItems = tx.objectStore(STORE_ITEMS);
        const sCols = tx.objectStore(STORE_COLLECTIONS);
        const sColItems = tx.objectStore(STORE_COLLECTION_ITEMS);
        const sMeta = tx.objectStore(STORE_META);

        if (changes.clearAllFirst) {
          sItems.clear();
          sCols.clear();
          sColItems.clear();
        }
        if (changes.items) {
          for (const item of changes.items) {
            sItems.put({
              k: makeVaultItemKey(item.entity_type, item.entity_id, item.relation),
              v: item,
            });
          }
        }
        if (changes.collections) {
          for (const col of changes.collections) {
            sCols.put({ k: col.id, v: col });
          }
        }
        if (changes.collectionItems) {
          for (const ci of changes.collectionItems) {
            sColItems.put({
              k: makeCollectionItemKey(ci.collection_id, ci.entity_type, ci.entity_id),
              v: ci,
            });
          }
        }
        if (changes.meta) {
          sMeta.put({ k: 'sync_meta', v: changes.meta });
        }

        tx.oncomplete = () => {
          if (broadcastAfterCommit) this.broadcastUpdated();
          resolve();
        };
        tx.onerror = () => {
          this.persistFallbackSync();
          if (broadcastAfterCommit) this.broadcastUpdated();
          resolve();
        };
      } catch {
        this.persistFallbackSync();
        if (broadcastAfterCommit) this.broadcastUpdated();
        resolve();
      }
    });
  }

  private broadcastUpdated(): void {
    try {
      this.channel?.postMessage({
        type: 'vault_updated',
        senderId: this.senderId,
        ts: Date.now(),
      } satisfies BroadcastMessage);
    } catch {
      // ignore closed channel
    }
  }

  private emit(broadcast = false): void {
    this.version += 1;
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // isolate subscriber errors
      }
    }
    if (broadcast) {
      this.broadcastUpdated();
    }
  }

  private bindWindowLifecycle(): void {
    if (this.windowListenersBound || typeof window === 'undefined') return;
    this.windowListenersBound = true;

    window.addEventListener('storage', (ev) => {
      if (ev.key === VAULT_FALLBACK_LS_KEY) {
        void this.reloadFromStorage();
      }
    });

    window.addEventListener('visibilitychange', () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        void this.flushDirtyNow({ keepalive: true });
      } else if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void this.pullDeltaIfSignedIn();
      }
    });

    window.addEventListener('pagehide', () => {
      void this.flushDirtyNow({ keepalive: true });
    });

    window.addEventListener('focus', () => {
      void this.pullDeltaIfSignedIn();
    });

    window.addEventListener('online', () => {
      if (this.authSession) {
        void this.syncNow();
      }
    });
  }

  public async reloadFromStorage(): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      this.loadFromFallbackLocalStorage();
      this.hydrated = true;
      this.emit(false);
      return;
    }
    const stored = await this.readAllFromIdb(db);
    this.itemsMap.clear();
    this.collectionsMap.clear();
    this.collectionItemsMap.clear();
    for (const r of stored.items) {
      const clean = sanitizeVaultItem(r);
      if (clean) {
        this.itemsMap.set(makeVaultItemKey(clean.entity_type, clean.entity_id, clean.relation), clean);
      }
    }
    for (const c of stored.collections) {
      const clean = sanitizeVaultCollection(c);
      if (clean) this.collectionsMap.set(clean.id, clean);
    }
    for (const ci of stored.collectionItems) {
      const clean = sanitizeVaultCollectionItem(ci);
      if (clean) {
        this.collectionItemsMap.set(
          makeCollectionItemKey(clean.collection_id, clean.entity_type, clean.entity_id),
          clean
        );
      }
    }
    if (stored.meta) {
      this.meta = {
        ...createEmptyMeta(),
        ...stored.meta,
        sync_status: this.authSession ? (stored.meta.sync_status || 'idle') : 'guest_local',
      };
    }
    this.hydrated = true;
    this.emit(false);
  }

  public hydrate(): Promise<void> {
    if (this.hydratePromise) return this.hydratePromise;
    this.hydratePromise = (async () => {
      await this.reloadFromStorage();
      if (!this.skipLegacyMigration && !this.meta.legacy_migrated_v1) {
        await this.migrateLegacyStoresIfNeeded();
      }
    })();
    return this.hydratePromise;
  }

  /**
   * One-time idempotent migration from all legacy Taffarus/Lawaih local stores
   * into `taffarus_vault_v1` so existing users keep 100% of their saved data.
   */
  public async migrateLegacyStoresIfNeeded(): Promise<number> {
    const newItems: VaultItem[] = [];
    const newCols: VaultCollection[] = [];
    const newColItems: VaultCollectionItem[] = [];
    const nowIso = this.nowIso();

    const addItem = (
      entityType: VaultEntityType,
      entityId: string,
      relation: VaultRelation,
      snapshot: VaultItemSnapshot,
      createdAt?: unknown,
      updatedAt?: unknown
    ) => {
      const clean = sanitizeVaultItem({
        entity_type: entityType,
        entity_id: entityId,
        relation,
        snapshot,
        created_at: createdAt || nowIso,
        updated_at: updatedAt || createdAt || nowIso,
        deleted_at: null,
      });
      if (!clean) return;
      const key = makeVaultItemKey(clean.entity_type, clean.entity_id, clean.relation);
      if (!this.itemsMap.has(key)) {
        this.itemsMap.set(key, clean);
        newItems.push(clean);
      }
    };

    // 1. Saved Quran Ayahs
    for (const raw of readLegacyJsonArray(this.ls, 'lawaih_tadabbur_saved_ayahs_v1')) {
      const r = raw as Record<string, any>;
      if (!r?.id) continue;
      const surahId = Number(r.surahId) || 1;
      const ayahNum = Number(r.ayahNumber) || 1;
      addItem(
        'ayah',
        String(r.id),
        'bookmark',
        {
          title: `${r.surahName || `Surah ${surahId}`} · ${surahId}:${ayahNum}`,
          subtitle: r.translationSnippet ? truncateClean(r.translationSnippet, 120) : `Surah ${surahId}`,
          excerpt: truncateClean(r.arabicSnippet, 160),
          deep_link: `/tadabbur/quran/${surahId}/${ayahNum}`,
          page_number: Number(r.pageNumber) || undefined,
        },
        r.savedAt,
        r.updatedAt
      );
    }

    // 2. Saved Hadiths
    for (const raw of readLegacyJsonArray(this.ls, 'lawaih_tadabbur_saved_hadiths_v1')) {
      const r = raw as Record<string, any>;
      if (!r?.id) continue;
      const slug = String(r.bookSlug || 'sahih-bukhari');
      const num = String(r.hadithNumber || '');
      addItem(
        'hadith',
        String(r.id),
        'bookmark',
        {
          title: `${r.bookTitle || slug} ${num}`.trim(),
          subtitle: r.grading ? `${r.chapterTitle ? `${r.chapterTitle} · ` : ''}${r.grading}` : r.chapterTitle,
          excerpt: truncateClean(r.arabicSnippet || r.translationSnippet, 160),
          deep_link: num
            ? `/tadabbur/hadith/${encodeURIComponent(slug)}/${encodeURIComponent(num)}`
            : `/tadabbur/hadith/book/${encodeURIComponent(slug)}`,
        },
        r.savedAt,
        r.updatedAt
      );
    }

    // 3. Saved Hanafi Fiqh / Masail
    for (const raw of readLegacyJsonArray(this.ls, 'lawaih_tadabbur_saved_masail_v1')) {
      const r = raw as Record<string, any>;
      if (!r?.id) continue;
      const catSlug = String(r.categorySlug || 'salah');
      addItem(
        'fiqh',
        String(r.id),
        'bookmark',
        {
          title: truncateClean(r.title, 180) || 'Hanafi Ruling',
          subtitle: r.citationLabel || r.categoryLabel,
          excerpt: truncateClean(r.shortAnswer, 160),
          deep_link: `/tadabbur/fiqh/${encodeURIComponent(catSlug)}?masla=${encodeURIComponent(String(r.id))}`,
          page_number: Number(r.pdfPageIndex) || undefined,
        },
        r.savedAt,
        r.updatedAt
      );
    }

    // 4. Saved Virtual Clips
    for (const rawId of readLegacyJsonArray(this.ls, 'taffarus_saved_virtual_clips_v1')) {
      const cid = String(rawId || '').trim();
      if (!cid) continue;
      addItem('clip', cid, 'save', {
        title: 'Saved Clip',
        deep_link: `/clips/${encodeURIComponent(cid)}`,
      });
    }

    // 5. Social Corner Posters (Saved & Liked)
    for (const rawId of readLegacyJsonArray(this.ls, 'taffarus_social_saved_v1')) {
      const pid = String(rawId || '').trim();
      if (!pid) continue;
      addItem('poster', pid, 'save', {
        title: 'Saved Poster',
        deep_link: `/social-corner?post=${encodeURIComponent(pid)}`,
      });
    }
    for (const rawId of readLegacyJsonArray(this.ls, 'taffarus_social_liked_v1')) {
      const pid = String(rawId || '').trim();
      if (!pid) continue;
      addItem('poster', pid, 'like', {
        title: 'Liked Poster',
        deep_link: `/social-corner?post=${encodeURIComponent(pid)}`,
      });
    }

    // 6. Legacy collection items (`lawaih_collection_items_v1`)
    for (const raw of readLegacyJsonArray(this.ls, 'lawaih_collection_items_v1')) {
      const r = raw as Record<string, any>;
      if (!r?.entity_id) continue;
      const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const typeMap: Record<string, VaultEntityType> = {
        track: 'track',
        book: 'book',
        clip: 'clip',
      };
      const entityType = typeMap[String(r.entity_type)] || null;
      if (!entityType) continue;
      const relation: VaultRelation = r.bucket === 'liked_track' ? 'like' : 'save';
      addItem(
        entityType,
        String(r.entity_id),
        relation,
        {
          title: truncateClean(meta.title, 180) || String(r.entity_id),
          subtitle: truncateClean(meta.subtitle || meta.reciter_name || meta.author, 140) || undefined,
          thumbnail_url: typeof meta.cover_url === 'string' ? meta.cover_url : undefined,
          deep_link: defaultDeepLinkForEntity(entityType, String(r.entity_id)),
        },
        r.saved_at,
        r.saved_at
      );
    }

    // 7. Legacy Book Progress (`lawaih_book_progress_v1`)
    const bookProgressObj = readLegacyJsonObject(this.ls, 'lawaih_book_progress_v1');
    if (bookProgressObj) {
      for (const [bookId, rawVal] of Object.entries(bookProgressObj)) {
        const bp = rawVal as Record<string, any>;
        if (!bp || typeof bp !== 'object') continue;
        const lastPage = Number(bp.lastPage) || 1;
        addItem(
          'book_page',
          `${bookId}:last`,
          'last_read',
          {
            title: truncateClean(bp.title, 180) || `Book · Page ${lastPage}`,
            subtitle: `Page ${lastPage}`,
            deep_link: `/book/${encodeURIComponent(bookId)}?page=${lastPage}`,
            page_number: lastPage,
          },
          bp.updatedAt,
          bp.updatedAt
        );
        if (Array.isArray(bp.bookmarks)) {
          for (const page of bp.bookmarks) {
            const pgNum = Number(page);
            if (!Number.isFinite(pgNum) || pgNum < 1) continue;
            addItem(
              'book_page',
              `${bookId}:p:${Math.floor(pgNum)}`,
              'bookmark',
              {
                title: truncateClean(bp.title, 180) || 'Book Bookmark',
                subtitle: `Page ${Math.floor(pgNum)}`,
                deep_link: `/book/${encodeURIComponent(bookId)}?page=${Math.floor(pgNum)}`,
                page_number: Math.floor(pgNum),
              },
              bp.updatedAt,
              bp.updatedAt
            );
          }
        }
      }
    }

    // 8. Unified Tadabbur reading positions (`tadabbur_unified_reading_progress_v1`)
    const unifiedProgress = readLegacyJsonObject(this.ls, 'tadabbur_unified_reading_progress_v1');
    if (unifiedProgress?.positions && typeof unifiedProgress.positions === 'object') {
      const moduleToType: Record<string, VaultEntityType> = {
        quran: 'ayah',
        ahadith: 'hadith',
        fiqh: 'fiqh',
        ibadah: 'dua',
        names: 'baby_name',
        books: 'book_page',
      };
      for (const [mod, rawPos] of Object.entries(unifiedProgress.positions as Record<string, any>)) {
        const mapped = moduleToType[mod];
        if (!mapped || !rawPos?.route) continue;
        addItem(
          mapped,
          `last_read:${mod}`,
          'last_read',
          {
            title: truncateClean(rawPos.title, 180) || mod,
            subtitle: truncateClean(rawPos.subtitle, 140) || undefined,
            deep_link: String(rawPos.route),
            page_number: Number(rawPos.pageNumber) || undefined,
          },
          rawPos.updatedAt,
          rawPos.updatedAt
        );
      }
    }

    // 9. Async IndexedDB legacy stores (web runtime only: Names shortlist, Saved Duas, localforage liked tracks & playlists)
    if (typeof window !== 'undefined' && window.indexedDB && this.useIndexedDb) {
      const shortlist = await idbReadStoreKey<{ boy?: string[]; girl?: string[]; updatedAtIso?: string }>(
        'lawaih_tadabbur_names_v1',
        'shortlist',
        'user_shortlist_v1'
      );
      if (shortlist) {
        for (const id of [...(shortlist.boy || []), ...(shortlist.girl || [])]) {
          addItem(
            'baby_name',
            String(id),
            'save',
            {
              title: String(id).replace(/[-_]+/g, ' '),
              subtitle: shortlist.boy?.includes(id) ? 'Boy Name' : 'Girl Name',
              deep_link: `/tadabbur/names?id=${encodeURIComponent(String(id))}`,
            },
            shortlist.updatedAtIso,
            shortlist.updatedAtIso
          );
        }
      }

      const savedDuaIds = await idbReadStoreKey<string[]>(
        'lawaih_tadabbur_ibadah_v1',
        'saved_duas',
        'saved_dua_ids'
      );
      if (Array.isArray(savedDuaIds)) {
        for (const id of savedDuaIds) {
          addItem('dua', String(id), 'bookmark', {
            title: String(id).replace(/[-_]+/g, ' '),
            subtitle: 'Saved Dua',
            deep_link: `/tadabbur/ibadah?dua=${encodeURIComponent(String(id))}`,
          });
        }
      }

      const legacyLikedIds = await idbReadStoreKey<string[]>(
        'lawaih_user_data',
        'library_state',
        'liked_track_ids'
      );
      if (Array.isArray(legacyLikedIds)) {
        for (const tid of legacyLikedIds) {
          if (typeof tid !== 'string' || !tid.trim()) continue;
          addItem('track', tid, 'like', {
            title: 'Liked Track',
            deep_link: `/track/${encodeURIComponent(tid)}`,
          });
        }
      }

      const legacyPlaylists = await idbReadStoreKey<
        Array<{ id?: string; name?: string; description?: string; trackIds?: string[]; createdAt?: number }>
      >('lawaih_user_data', 'library_state', 'custom_playlists');
      if (Array.isArray(legacyPlaylists)) {
        for (const pl of legacyPlaylists) {
          if (!pl?.name) continue;
          const colId =
            pl.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pl.id)
              ? pl.id
              : generateUuidV4();
          if (this.collectionsMap.has(colId)) continue;
          const createdIso = pl.createdAt ? new Date(pl.createdAt).toISOString() : nowIso;
          const cleanCol = sanitizeVaultCollection({
            id: colId,
            name: pl.name,
            description: pl.description,
            created_at: createdIso,
            updated_at: createdIso,
            deleted_at: null,
          });
          if (!cleanCol) continue;
          this.collectionsMap.set(cleanCol.id, cleanCol);
          newCols.push(cleanCol);
          for (const tid of pl.trackIds || []) {
            if (!tid) continue;
            const cleanCi = sanitizeVaultCollectionItem({
              collection_id: cleanCol.id,
              entity_type: 'track',
              entity_id: tid,
              added_at: createdIso,
              updated_at: createdIso,
              deleted_at: null,
            });
            if (cleanCi) {
              this.collectionItemsMap.set(
                makeCollectionItemKey(cleanCi.collection_id, cleanCi.entity_type, cleanCi.entity_id),
                cleanCi
              );
              newColItems.push(cleanCi);
            }
          }
        }
      }
    }

    this.meta = {
      ...this.meta,
      legacy_migrated_v1: true,
      dirty: this.meta.dirty || newItems.length > 0 || newCols.length > 0 || newColItems.length > 0,
    };

    await this.writeTransactionAtomic({
      items: newItems,
      collections: newCols,
      collectionItems: newColItems,
      meta: this.meta,
    });

    if (newItems.length > 0 || newCols.length > 0 || newColItems.length > 0) {
      this.emit(true);
      this.scheduleDebouncedPush();
    }
    return newItems.length;
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): VaultSnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const allItems = Array.from(this.itemsMap.values()).sort(
      (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)
    );
    const items = allItems.filter((i) => i.deleted_at === null);
    const collections = Array.from(this.collectionsMap.values())
      .filter((c) => c.deleted_at === null)
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const collectionItems = Array.from(this.collectionItemsMap.values()).filter(
      (ci) => ci.deleted_at === null
    );
    this.cachedSnapshot = {
      version: this.version,
      hydrated: this.hydrated,
      items,
      allItems,
      collections,
      collectionItems,
      summary: computeVaultSummary(allItems, Array.from(this.collectionsMap.values())),
      meta: { ...this.meta },
    };
    return this.cachedSnapshot;
  };

  public isSaved(
    entityType: VaultEntityType,
    entityId: string,
    relation: VaultRelation
  ): boolean {
    const rec = this.itemsMap.get(makeVaultItemKey(entityType, entityId, relation));
    return Boolean(rec && rec.deleted_at === null);
  }

  public getItem(
    entityType: VaultEntityType,
    entityId: string,
    relation: VaultRelation
  ): VaultItem | null {
    const rec = this.itemsMap.get(makeVaultItemKey(entityType, entityId, relation));
    return rec && rec.deleted_at === null ? rec : null;
  }

  /**
   * Optimistic zero-latency toggle (<5ms memory + IndexedDB queue).
   * Writes tombstones (`deleted_at`) when un-saving so deletions never resurrect on sync.
   */
  public toggleVaultItem(
    entityType: VaultEntityType,
    entityId: string,
    relation: VaultRelation,
    snapshot: Partial<VaultItemSnapshot> & { title: string }
  ): boolean {
    const key = makeVaultItemKey(entityType, entityId, relation);
    const existing = this.itemsMap.get(key);
    const nowIso = this.nowIso();

    const currentlySaved = Boolean(existing && existing.deleted_at === null);
    const nextSaved = !currentlySaved;

    const cleanSnapshot =
      sanitizeSnapshot(
        {
          ...snapshot,
          deep_link: snapshot.deep_link || defaultDeepLinkForEntity(entityType, entityId, snapshot.page_number),
        },
        entityType,
        entityId
      ) || {
        title: truncateClean(snapshot.title, 180) || entityId,
        deep_link: defaultDeepLinkForEntity(entityType, entityId, snapshot.page_number),
      };

    const nextItem: VaultItem = {
      entity_type: entityType,
      entity_id: entityId,
      relation,
      snapshot: currentlySaved && existing ? existing.snapshot : cleanSnapshot,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
      deleted_at: nextSaved ? null : nowIso,
    };

    this.itemsMap.set(key, nextItem);
    this.meta = {
      ...this.meta,
      dirty: true,
      sync_status: this.authSession ? (this.isOnlineFn() ? 'idle' : 'offline') : 'guest_local',
    };
    this.emit(false);
    void this.writeTransactionAtomic({ items: [nextItem], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return nextSaved;
  }

  /**
   * Upsert an active item (e.g. `last_read` reading position or enriching snapshot metadata).
   */
  public upsertVaultItem(
    entityType: VaultEntityType,
    entityId: string,
    relation: VaultRelation,
    snapshot: Partial<VaultItemSnapshot> & { title: string }
  ): VaultItem | null {
    const cleanSnap = sanitizeSnapshot(
      {
        ...snapshot,
        deep_link: snapshot.deep_link || defaultDeepLinkForEntity(entityType, entityId, snapshot.page_number),
      },
      entityType,
      entityId
    );
    if (!cleanSnap) return null;
    const key = makeVaultItemKey(entityType, entityId, relation);
    const existing = this.itemsMap.get(key);
    const nowIso = this.nowIso();
    const nextItem: VaultItem = {
      entity_type: entityType,
      entity_id: entityId,
      relation,
      snapshot: cleanSnap,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    this.itemsMap.set(key, nextItem);
    this.meta = {
      ...this.meta,
      dirty: true,
      sync_status: this.authSession ? (this.isOnlineFn() ? 'idle' : 'offline') : 'guest_local',
    };
    this.emit(false);
    void this.writeTransactionAtomic({ items: [nextItem], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return nextItem;
  }

  /**
   * Soft-deletes a vault item using a `deleted_at` tombstone.
   */
  public removeVaultItem(
    entityType: VaultEntityType,
    entityId: string,
    relation: VaultRelation
  ): VaultItem | null {
    const key = makeVaultItemKey(entityType, entityId, relation);
    const existing = this.itemsMap.get(key);
    if (!existing || existing.deleted_at !== null) return null;
    const nowIso = this.nowIso();
    const tombstoned: VaultItem = {
      ...existing,
      updated_at: nowIso,
      deleted_at: nowIso,
    };
    this.itemsMap.set(key, tombstoned);
    this.meta = {
      ...this.meta,
      dirty: true,
      sync_status: this.authSession ? (this.isOnlineFn() ? 'idle' : 'offline') : 'guest_local',
    };
    this.emit(false);
    void this.writeTransactionAtomic({ items: [tombstoned], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return existing;
  }

  public createCollection(name: string, description?: string): VaultCollection {
    const nowIso = this.nowIso();
    const cleanName = truncateClean(name, 60) || 'Untitled Collection';
    const cleanDesc = truncateClean(description, 120) || undefined;
    const col: VaultCollection = {
      id: generateUuidV4(),
      name: cleanName,
      ...(cleanDesc ? { description: cleanDesc } : {}),
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    this.collectionsMap.set(col.id, col);
    this.meta = { ...this.meta, dirty: true };
    this.emit(false);
    void this.writeTransactionAtomic({ collections: [col], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return col;
  }

  public renameCollection(id: string, name: string, description?: string): VaultCollection | null {
    const existing = this.collectionsMap.get(id);
    if (!existing || existing.deleted_at !== null) return null;
    const cleanName = truncateClean(name, 60);
    if (!cleanName) return null;
    const cleanDesc = description === undefined ? existing.description : truncateClean(description, 120) || undefined;
    const next: VaultCollection = {
      ...existing,
      name: cleanName,
      ...(cleanDesc ? { description: cleanDesc } : { description: undefined }),
      updated_at: this.nowIso(),
    };
    this.collectionsMap.set(id, next);
    this.meta = { ...this.meta, dirty: true };
    this.emit(false);
    void this.writeTransactionAtomic({ collections: [next], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return next;
  }

  public deleteCollection(id: string): boolean {
    const existing = this.collectionsMap.get(id);
    if (!existing || existing.deleted_at !== null) return false;
    const nowIso = this.nowIso();
    const tombCol: VaultCollection = {
      ...existing,
      updated_at: nowIso,
      deleted_at: nowIso,
    };
    this.collectionsMap.set(id, tombCol);
    const updatedLinks: VaultCollectionItem[] = [];
    for (const [key, ci] of this.collectionItemsMap.entries()) {
      if (ci.collection_id === id && ci.deleted_at === null) {
        const tombCi: VaultCollectionItem = { ...ci, updated_at: nowIso, deleted_at: nowIso };
        this.collectionItemsMap.set(key, tombCi);
        updatedLinks.push(tombCi);
      }
    }
    this.meta = { ...this.meta, dirty: true };
    this.emit(false);
    void this.writeTransactionAtomic({
      collections: [tombCol],
      collectionItems: updatedLinks,
      meta: this.meta,
    }, true);
    this.scheduleDebouncedPush();
    return true;
  }

  public addItemToCollection(
    collectionId: string,
    entityType: VaultEntityType,
    entityId: string
  ): boolean {
    const col = this.collectionsMap.get(collectionId);
    if (!col || col.deleted_at !== null) return false;
    const key = makeCollectionItemKey(collectionId, entityType, entityId);
    const existing = this.collectionItemsMap.get(key);
    const nowIso = this.nowIso();
    const next: VaultCollectionItem = {
      collection_id: collectionId,
      entity_type: entityType,
      entity_id: entityId,
      added_at: existing?.added_at || nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    this.collectionItemsMap.set(key, next);
    this.meta = { ...this.meta, dirty: true };
    this.emit(false);
    void this.writeTransactionAtomic({ collectionItems: [next], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return true;
  }

  public removeItemFromCollection(
    collectionId: string,
    entityType: VaultEntityType,
    entityId: string
  ): boolean {
    const key = makeCollectionItemKey(collectionId, entityType, entityId);
    const existing = this.collectionItemsMap.get(key);
    if (!existing || existing.deleted_at !== null) return false;
    const nowIso = this.nowIso();
    const tomb: VaultCollectionItem = {
      ...existing,
      updated_at: nowIso,
      deleted_at: nowIso,
    };
    this.collectionItemsMap.set(key, tomb);
    this.meta = { ...this.meta, dirty: true };
    this.emit(false);
    void this.writeTransactionAtomic({ collectionItems: [tomb], meta: this.meta }, true);
    this.scheduleDebouncedPush();
    return true;
  }

  public getCollectionMembers(collectionId: string): VaultItem[] {
    const activeEntities = new Set<string>();
    for (const ci of this.collectionItemsMap.values()) {
      if (ci.collection_id === collectionId && ci.deleted_at === null) {
        activeEntities.add(makeVaultEntityKey(ci.entity_type, ci.entity_id));
      }
    }
    if (activeEntities.size === 0) return [];
    const seen = new Set<string>();
    const out: VaultItem[] = [];
    for (const item of this.itemsMap.values()) {
      if (item.deleted_at !== null) continue;
      const eKey = makeVaultEntityKey(item.entity_type, item.entity_id);
      if (activeEntities.has(eKey) && !seen.has(eKey)) {
        seen.add(eKey);
        out.push(item);
      }
    }
    return out.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }

  public getCollectionsForEntity(entityType: VaultEntityType, entityId: string): string[] {
    const out: string[] = [];
    for (const ci of this.collectionItemsMap.values()) {
      if (
        ci.deleted_at === null &&
        ci.entity_type === entityType &&
        ci.entity_id === entityId
      ) {
        const col = this.collectionsMap.get(ci.collection_id);
        if (col && col.deleted_at === null) out.push(col.id);
      }
    }
    return out;
  }

  public getActivePayload(): VaultBackupPayload {
    return {
      items: Array.from(this.itemsMap.values()).filter((i) => i.deleted_at === null),
      collections: Array.from(this.collectionsMap.values()).filter((c) => c.deleted_at === null),
      collection_items: Array.from(this.collectionItemsMap.values()).filter(
        (ci) => ci.deleted_at === null
      ),
    };
  }

  public getFullSyncPayload(): VaultBackupPayload {
    return {
      items: Array.from(this.itemsMap.values()),
      collections: Array.from(this.collectionsMap.values()),
      collection_items: Array.from(this.collectionItemsMap.values()),
    };
  }

  /**
   * Executes Import Merge or Replace inside a single atomic IndexedDB transaction.
   * When signed in, immediately pushes to cloud (`replaceAll` accordingly).
   */
  public async applyImport(
    payload: VaultBackupPayload,
    mode: 'merge' | 'replace'
  ): Promise<{ totalActive: number }> {
    const nowIso = this.nowIso();

    if (mode === 'replace') {
      const incomingItemKeys = new Set(
        payload.items.map((i) => makeVaultItemKey(i.entity_type, i.entity_id, i.relation))
      );
      const incomingColIds = new Set(payload.collections.map((c) => c.id));
      const incomingCiKeys = new Set(
        payload.collection_items.map((ci) =>
          makeCollectionItemKey(ci.collection_id, ci.entity_type, ci.entity_id)
        )
      );

      for (const [k, existing] of this.itemsMap.entries()) {
        if (!incomingItemKeys.has(k) && existing.deleted_at === null) {
          this.itemsMap.set(k, { ...existing, updated_at: nowIso, deleted_at: nowIso });
        }
      }
      for (const [id, existing] of this.collectionsMap.entries()) {
        if (!incomingColIds.has(id) && existing.deleted_at === null) {
          this.collectionsMap.set(id, { ...existing, updated_at: nowIso, deleted_at: nowIso });
        }
      }
      for (const [k, existing] of this.collectionItemsMap.entries()) {
        if (!incomingCiKeys.has(k) && existing.deleted_at === null) {
          this.collectionItemsMap.set(k, { ...existing, updated_at: nowIso, deleted_at: nowIso });
        }
      }

      for (const item of payload.items) {
        this.itemsMap.set(makeVaultItemKey(item.entity_type, item.entity_id, item.relation), {
          ...item,
          deleted_at: null,
          updated_at: nowIso,
        });
      }
      for (const col of payload.collections) {
        this.collectionsMap.set(col.id, { ...col, deleted_at: null, updated_at: nowIso });
      }
      for (const ci of payload.collection_items) {
        this.collectionItemsMap.set(
          makeCollectionItemKey(ci.collection_id, ci.entity_type, ci.entity_id),
          { ...ci, deleted_at: null, updated_at: nowIso }
        );
      }
    } else {
      for (const item of payload.items) {
        const k = makeVaultItemKey(item.entity_type, item.entity_id, item.relation);
        const existing = this.itemsMap.get(k);
        if (!existing || existing.deleted_at !== null) {
          this.itemsMap.set(k, { ...item, deleted_at: null });
        } else {
          this.itemsMap.set(k, pickLwwRecord(existing, item));
        }
      }
      for (const col of payload.collections) {
        const existing = this.collectionsMap.get(col.id);
        if (!existing || existing.deleted_at !== null) {
          this.collectionsMap.set(col.id, { ...col, deleted_at: null });
        } else {
          this.collectionsMap.set(col.id, pickLwwRecord(existing, col));
        }
      }
      for (const ci of payload.collection_items) {
        const k = makeCollectionItemKey(ci.collection_id, ci.entity_type, ci.entity_id);
        const existing = this.collectionItemsMap.get(k);
        if (!existing || existing.deleted_at !== null) {
          this.collectionItemsMap.set(k, { ...ci, deleted_at: null });
        } else {
          this.collectionItemsMap.set(k, pickLwwRecord(existing, ci));
        }
      }
    }

    this.meta = {
      ...this.meta,
      dirty: true,
    };

    await this.writeTransactionAtomic({
      items: Array.from(this.itemsMap.values()),
      collections: Array.from(this.collectionsMap.values()),
      collectionItems: Array.from(this.collectionItemsMap.values()),
      meta: this.meta,
    }, true);
    this.emit(false);

    if (this.authSession) {
      await this.pushAllNow({ replaceAll: mode === 'replace' });
    }

    const activeCount = Array.from(this.itemsMap.values()).filter(
      (i) => i.deleted_at === null
    ).length;
    return { totalActive: activeCount };
  }

  /**
   * Simulates clearing all local storage (used by automated backup restore verification).
   */
  public async clearAllLocalForReset(): Promise<void> {
    this.itemsMap.clear();
    this.collectionsMap.clear();
    this.collectionItemsMap.clear();
    this.meta = createEmptyMeta();
    if (this.ls) {
      try {
        this.ls.removeItem(VAULT_FALLBACK_LS_KEY);
      } catch {
        // ignore
      }
    }
    if (this.useIndexedDb) {
      const db = await this.openDb();
      if (db) {
        db.close();
        this.dbPromise = null;
        await idbDeleteDbIfExists();
      }
    }
    this.emit(true);
  }

  public attachRealtimeClient(client: VaultRealtimeLike | null): void {
    if (this.realtimeClient === client) return;
    this.teardownRealtime();
    this.realtimeClient = client;
    if (this.authSession) {
      this.subscribeRealtime(this.authSession.userId);
    }
  }

  private subscribeRealtime(userId: string): void {
    if (!this.realtimeClient) return;
    this.teardownRealtime();
    try {
      this.realtimeSub = this.realtimeClient
        .channel(`taffarus-vault-${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'user_vault_items',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            void this.pullDeltaIfSignedIn();
          }
        )
        .subscribe();
    } catch {
      this.realtimeSub = null;
    }
  }

  private teardownRealtime(): void {
    if (this.realtimeSub && this.realtimeClient?.removeChannel) {
      try {
        void this.realtimeClient.removeChannel(this.realtimeSub);
      } catch {
        // ignore teardown errors
      }
    }
    this.realtimeSub = null;
  }

  /**
   * Handles guest <-> auth transitions safely:
   *  - `null -> user` (same or fresh guest): union-merges local items into cloud (`replace_all = false`),
   *    then pulls full cloud state and applies LWW merge into IndexedDB.
   *  - `Account A -> Account B`: resets local cache before pulling B so private vaults never cross-contaminate.
   *  - `user -> null`: detaches Realtime and clears sync cursor while keeping local snapshot safe.
   */
  public async bindAuthSession(session: VaultAuthSession | null): Promise<void> {
    await this.hydrate();
    const prevBound = this.meta.bound_user_id;

    if (!session) {
      this.teardownRealtime();
      this.authSession = null;
      this.meta = {
        ...this.meta,
        bound_user_id: null,
        last_synced_at: null,
        sync_status: 'guest_local',
        last_error: null,
      };
      await this.writeTransactionAtomic({ meta: this.meta });
      this.emit(false);
      return;
    }

    const isAccountSwitch = Boolean(prevBound && prevBound !== session.userId);
    this.authSession = session;

    if (isAccountSwitch) {
      this.itemsMap.clear();
      this.collectionsMap.clear();
      this.collectionItemsMap.clear();
      this.meta = {
        ...createEmptyMeta(),
        legacy_migrated_v1: true,
        bound_user_id: session.userId,
        sync_status: 'syncing',
      };
      await this.writeTransactionAtomic({ clearAllFirst: true, meta: this.meta });
      this.emit(false);
    }

    this.subscribeRealtime(session.userId);
    await this.syncNow({ forceFullPull: prevBound !== session.userId });
  }

  private scheduleDebouncedPush(): void {
    if (!this.authSession) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.flushDirtyNow();
    }, this.debounceMs);
  }

  private applyRemotePull(remote: VaultSyncPullResult): boolean {
    let changed = false;
    for (const raw of remote.items || []) {
      const clean = sanitizeVaultItem(raw);
      if (!clean) continue;
      const key = makeVaultItemKey(clean.entity_type, clean.entity_id, clean.relation);
      const prev = this.itemsMap.get(key);
      const winner = pickLwwRecord(prev, clean);
      if (!prev || winner !== prev) {
        this.itemsMap.set(key, winner);
        changed = true;
      }
    }
    for (const raw of remote.collections || []) {
      const clean = sanitizeVaultCollection(raw);
      if (!clean) continue;
      const prev = this.collectionsMap.get(clean.id);
      const winner = pickLwwRecord(prev, clean);
      if (!prev || winner !== prev) {
        this.collectionsMap.set(clean.id, winner);
        changed = true;
      }
    }
    for (const raw of remote.collection_items || []) {
      const clean = sanitizeVaultCollectionItem(raw);
      if (!clean) continue;
      const key = makeCollectionItemKey(clean.collection_id, clean.entity_type, clean.entity_id);
      const prev = this.collectionItemsMap.get(key);
      const winner = pickLwwRecord(prev, clean);
      if (!prev || winner !== prev) {
        this.collectionItemsMap.set(key, winner);
        changed = true;
      }
    }
    return changed;
  }

  public async pushAllNow(options: { replaceAll?: boolean; keepalive?: boolean } = {}): Promise<void> {
    if (!this.authSession) return;
    if (!this.isOnlineFn()) {
      this.meta = { ...this.meta, sync_status: 'offline' };
      this.emit(false);
      return;
    }
    const session = this.authSession;
    this.meta = { ...this.meta, sync_status: 'syncing', last_error: null };
    this.emit(false);
    try {
      const res = await this.transport.push(this.getFullSyncPayload(), {
        replaceAll: Boolean(options.replaceAll),
        accessToken: session.accessToken,
        keepalive: options.keepalive,
      });
      this.meta = {
        ...this.meta,
        bound_user_id: session.userId,
        last_synced_at: res.server_time || this.nowIso(),
        dirty: false,
        sync_status: 'synced',
        last_error: null,
      };
      await this.writeTransactionAtomic({ meta: this.meta });
      this.emit(false);
    } catch (err: any) {
      this.meta = {
        ...this.meta,
        sync_status: this.isOnlineFn() ? 'error' : 'offline',
        last_error: err?.message || 'Sync error',
      };
      await this.writeTransactionAtomic({ meta: this.meta });
      this.emit(false);
    }
  }

  public async flushDirtyNow(options: { keepalive?: boolean } = {}): Promise<void> {
    if (this.pushTimer) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    if (!this.authSession || !this.meta.dirty) return;
    await this.pushAllNow({ keepalive: options.keepalive });
  }

  public async pullDeltaIfSignedIn(): Promise<void> {
    if (!this.authSession || !this.isOnlineFn()) return;
    if (this.syncInFlight) return this.syncInFlight;
    const session = this.authSession;
    const task = (async () => {
      try {
        const pulled = await this.transport.pull({
          since: this.meta.last_synced_at,
          accessToken: session.accessToken,
        });
        const changed = this.applyRemotePull(pulled);
        this.meta = {
          ...this.meta,
          bound_user_id: session.userId,
          last_synced_at: pulled.server_time || this.nowIso(),
          sync_status: 'synced',
          last_error: null,
        };
        await this.writeTransactionAtomic({
          ...(changed
            ? {
                items: Array.from(this.itemsMap.values()),
                collections: Array.from(this.collectionsMap.values()),
                collectionItems: Array.from(this.collectionItemsMap.values()),
              }
            : {}),
          meta: this.meta,
        });
        this.emit(changed);
      } catch {
        this.meta = {
          ...this.meta,
          sync_status: this.isOnlineFn() ? 'error' : 'offline',
        };
        this.emit(false);
      }
    })();
    this.syncInFlight = task.finally(() => {
      this.syncInFlight = null;
    });
    return this.syncInFlight;
  }

  public async syncNow(options: { forceFullPull?: boolean } = {}): Promise<void> {
    if (!this.authSession) return;
    if (!this.isOnlineFn()) {
      this.meta = { ...this.meta, sync_status: 'offline' };
      this.emit(false);
      return;
    }
    if (this.syncInFlight) return this.syncInFlight;
    const session = this.authSession;

    const task = (async () => {
      this.meta = { ...this.meta, sync_status: 'syncing', last_error: null };
      this.emit(false);
      try {
        // 1. Push local items first (union merge, replace_all = false) so guest saves survive
        const pushRes = await this.transport.push(this.getFullSyncPayload(), {
          replaceAll: false,
          accessToken: session.accessToken,
        });
        // 2. Pull full cloud snapshot (or delta) and LWW merge into local IndexedDB
        const pullSince = options.forceFullPull ? null : this.meta.last_synced_at;
        const pulled = await this.transport.pull({
          since: pullSince,
          accessToken: session.accessToken,
        });
        this.applyRemotePull(pulled);
        this.meta = {
          ...this.meta,
          bound_user_id: session.userId,
          last_synced_at: pulled.server_time || pushRes.server_time || this.nowIso(),
          dirty: false,
          sync_status: 'synced',
          last_error: null,
        };
        await this.writeTransactionAtomic({
          items: Array.from(this.itemsMap.values()),
          collections: Array.from(this.collectionsMap.values()),
          collectionItems: Array.from(this.collectionItemsMap.values()),
          meta: this.meta,
        });
        this.emit(true);
      } catch (err: any) {
        this.meta = {
          ...this.meta,
          sync_status: this.isOnlineFn() ? 'error' : 'offline',
          last_error: err?.message || 'Sync error',
        };
        await this.writeTransactionAtomic({ meta: this.meta });
        this.emit(false);
      }
    })();

    this.syncInFlight = task.finally(() => {
      this.syncInFlight = null;
    });
    return this.syncInFlight;
  }

  public dispose(): void {
    if (this.pushTimer) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    this.teardownRealtime();
    try {
      this.channel?.close();
    } catch {
      // ignore
    }
    this.listeners.clear();
  }
}

export const vaultStore = new UniversalVaultStore();
