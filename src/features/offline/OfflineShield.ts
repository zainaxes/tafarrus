/**
 * Masjid & Travel Offline Shield (`OfflineShield.ts`)
 *
 * Pure TypeScript (zero top-level react-native import so `bun test` runs cleanly).
 *
 * Silent pre-caching (only when online AND `!navigator.connection?.saveData`):
 *  - Active Quran Surah + next Surah (surah + 1) in active contentLanguage
 *  - Surah Al-Kahf (18), Surah Yaseen (36), and Surah Al-Mulk (67)
 *  - Morning, Evening, and Sleeping Azkar text packs
 *  - Active Book chapter (current + next chapter)
 *
 * Uses Cache Storage (`taffarus-offline-shield-v1`) on Web/Tauri with IndexedDB/localStorage metadata index.
 * `clearOfflineMediaCache()` removes ONLY cached offline media blobs — NEVER deletes VaultStore bookmarks!
 */

export const OFFLINE_CACHE_NAME = 'taffarus-offline-shield-v1';
export const OFFLINE_META_LS_KEY = 'taffarus_offline_shield_meta_v1';
export const ESSENTIAL_SURAHS: readonly number[] = [18, 36, 67];

export interface OfflineShieldItemMeta {
  id: string; // e.g. 'surah:18:en', 'track:<id>', 'book:<id>:ch:1', 'azkar:morning'
  kind: 'surah' | 'azkar' | 'book' | 'track';
  title: string;
  url: string;
  bytes: number;
  cachedAt: number;
}

export interface OfflineShieldMetaMap {
  items: Record<string, OfflineShieldItemMeta>;
  lastPrecacheAt: number | null;
}

export function shouldAllowAutoPrecache(options?: {
  online?: boolean;
  saveData?: boolean;
}): boolean {
  const isOnline =
    typeof options?.online === 'boolean'
      ? options.online
      : typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;
  if (!isOnline) return false;

  if (typeof options?.saveData === 'boolean') {
    return !options.saveData;
  }

  if (typeof navigator !== 'undefined') {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData === true) return false;
  }
  return true;
}

export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildEssentialSurahList(activeSurah?: number | null): number[] {
  const set = new Set<number>(ESSENTIAL_SURAHS);
  if (typeof activeSurah === 'number' && activeSurah >= 1 && activeSurah <= 114) {
    set.add(activeSurah);
    if (activeSurah < 114) set.add(activeSurah + 1);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export interface PrecacheTarget {
  id: string;
  kind: OfflineShieldItemMeta['kind'];
  title: string;
  url: string;
}

export function buildEssentialPrecacheTargets(args: {
  contentLanguage?: string;
  activeSurah?: number | null;
  activeBook?: { bookId: string; title: string; chapterUrl?: string; nextChapterUrl?: string; chapterIndex?: number } | null;
}): PrecacheTarget[] {
  const lang = String(args.contentLanguage || 'en').trim().toLowerCase() || 'en';
  const surahs = buildEssentialSurahList(args.activeSurah);
  const targets: PrecacheTarget[] = surahs.map((s) => ({
    id: `surah:${s}:${lang}`,
    kind: 'surah',
    title: s === 18 ? 'Surah Al-Kahf' : s === 36 ? 'Surah Yaseen' : s === 67 ? 'Surah Al-Mulk' : `Surah ${s}`,
    url: `/api/quran/surah/${s}?lang=${encodeURIComponent(lang)}`,
  }));

  for (const pack of ['morning', 'evening', 'sleeping'] as const) {
    targets.push({
      id: `azkar:${pack}:${lang}`,
      kind: 'azkar',
      title: `${pack[0].toUpperCase()}${pack.slice(1)} Azkar`,
      url: `/data/azkar/${pack}.json`,
    });
  }

  if (args.activeBook?.chapterUrl) {
    const ch = args.activeBook.chapterIndex ?? 1;
    targets.push({
      id: `book:${args.activeBook.bookId}:ch:${ch}`,
      kind: 'book',
      title: `${args.activeBook.title} (Ch. ${ch})`,
      url: args.activeBook.chapterUrl,
    });
  }
  if (args.activeBook?.nextChapterUrl) {
    const nextCh = (args.activeBook.chapterIndex ?? 1) + 1;
    targets.push({
      id: `book:${args.activeBook.bookId}:ch:${nextCh}`,
      kind: 'book',
      title: `${args.activeBook.title} (Ch. ${nextCh})`,
      url: args.activeBook.nextChapterUrl,
    });
  }

  return targets;
}

type OfflineListener = (meta: OfflineShieldMetaMap) => void;

class OfflineShieldService {
  private meta: OfflineShieldMetaMap = { items: {}, lastPrecacheAt: null };
  private listeners = new Set<OfflineListener>();
  private hydrated = false;

  private hydrate() {
    if (this.hydrated) return;
    this.hydrated = true;
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(OFFLINE_META_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OfflineShieldMetaMap>;
        if (parsed && typeof parsed.items === 'object' && parsed.items) {
          this.meta = {
            items: parsed.items,
            lastPrecacheAt: typeof parsed.lastPrecacheAt === 'number' ? parsed.lastPrecacheAt : null,
          };
        }
      }
    } catch {
      // ignore corrupted offline meta
    }
  }

  private persist() {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(OFFLINE_META_LS_KEY, JSON.stringify(this.meta));
      } catch {
        // ignore quota errors
      }
    }
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  public getSnapshot(): OfflineShieldMetaMap {
    this.hydrate();
    return {
      items: { ...this.meta.items },
      lastPrecacheAt: this.meta.lastPrecacheAt,
    };
  }

  public getTotalCachedBytes(): number {
    this.hydrate();
    let total = 0;
    for (const item of Object.values(this.meta.items)) {
      total += Number(item.bytes) || 0;
    }
    return total;
  }

  public getItem(id: string): OfflineShieldItemMeta | null {
    this.hydrate();
    return this.meta.items[id] || null;
  }

  public isCached(id: string): boolean {
    return Boolean(this.getItem(id));
  }

  public subscribe(listener: OfflineListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async saveAssetForOffline(target: PrecacheTarget): Promise<{ ok: boolean; bytes: number }> {
    this.hydrate();
    if (typeof window === 'undefined' || typeof caches === 'undefined' || typeof fetch === 'undefined') {
      return { ok: false, bytes: 0 };
    }
    try {
      const resp = await fetch(target.url, { credentials: 'same-origin' });
      if (!resp.ok) return { ok: false, bytes: 0 };
      const clone = resp.clone();
      const buf = await clone.arrayBuffer();
      const bytes = buf.byteLength;
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.put(target.url, resp);
      this.meta.items[target.id] = {
        id: target.id,
        kind: target.kind,
        title: target.title,
        url: target.url,
        bytes,
        cachedAt: Date.now(),
      };
      this.persist();
      return { ok: true, bytes };
    } catch {
      return { ok: false, bytes: 0 };
    }
  }

  public async removeAsset(id: string): Promise<void> {
    this.hydrate();
    const existing = this.meta.items[id];
    if (!existing) return;
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(OFFLINE_CACHE_NAME);
        await cache.delete(existing.url);
      } catch {
        // ignore cache delete error
      }
    }
    delete this.meta.items[id];
    this.persist();
  }

  /**
   * Silent Masjid & Travel pre-cacher.
   * Respects `navigator.connection.saveData === true` strictly.
   */
  public async precacheEssentials(args: {
    contentLanguage?: string;
    activeSurah?: number | null;
    activeBook?: { bookId: string; title: string; chapterUrl?: string; nextChapterUrl?: string; chapterIndex?: number } | null;
    forceCheck?: boolean;
  }): Promise<{ skipped: boolean; reason?: string; cachedCount: number }> {
    this.hydrate();
    if (!shouldAllowAutoPrecache()) {
      return { skipped: true, reason: 'offline_or_save_data', cachedCount: 0 };
    }
    const now = Date.now();
    if (!args.forceCheck && this.meta.lastPrecacheAt && now - this.meta.lastPrecacheAt < 6 * 3600_000) {
      return { skipped: true, reason: 'recent', cachedCount: 0 };
    }
    const targets = buildEssentialPrecacheTargets(args);
    let cachedCount = 0;
    for (const target of targets) {
      if (this.meta.items[target.id]) continue;
      const res = await this.saveAssetForOffline(target);
      if (res.ok) cachedCount += 1;
    }
    this.meta.lastPrecacheAt = now;
    this.persist();
    return { skipped: false, cachedCount };
  }

  /**
   * Clears ONLY cached offline media blobs.
   * NEVER touches VaultStore bookmarks, likes, reading positions, or collections.
   */
  public async clearOfflineMediaCache(): Promise<number> {
    this.hydrate();
    const removedBytes = this.getTotalCachedBytes();
    if (typeof caches !== 'undefined') {
      try {
        await caches.delete(OFFLINE_CACHE_NAME);
      } catch {
        // ignore
      }
    }
    this.meta = { items: {}, lastPrecacheAt: null };
    this.persist();
    return removedBytes;
  }

  public recordMetaForTest(item: OfflineShieldItemMeta): void {
    this.hydrate();
    this.meta.items[item.id] = item;
    this.persist();
  }
}

export const offlineShield = new OfflineShieldService();
