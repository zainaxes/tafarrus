/**
 * Taffarus Clips v2 — 0ms IndexedDB History Restore, Seen-Clip View Ring Buffer,
 * and Atomic Idempotent Like Toggle Controller (Pillars 5 & 6).
 */

import { getApiOrigin } from '../../../platform/detect';
import type { ClipItem } from './ClipFeedEngine';

export interface PersistedClipFeedState {
  feedClipIds: string[];
  clipsById: Record<string, ClipItem>;
  activeIndex: number;
  cursor: { cursor_score: number; cursor_id: string } | null;
  savedAt: number;
}

export interface SeenViewRecord {
  clip_id: string;
  watched_ms: number;
  completed: boolean;
}

const DB_NAME = 'taffarus_clips_v2_db';
const DB_VERSION = 1;
const STORE_FEED = 'feed_state';
const STORE_SEEN = 'seen_views';
const DEVICE_ID_KEY = 'taffarus_guest_actor_id_v1';
const MAX_SEEN_RING = 300;
const MIN_VIEW_MS = 2500;

function openClipsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FEED)) db.createObjectStore(STORE_FEED);
      if (!db.objectStoreNames.contains(STORE_SEEN)) db.createObjectStore(STORE_SEEN);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export function getOrCreateGuestActorId(): string {
  if (typeof localStorage === 'undefined') return 'guest_anon';
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'guest_anon';
  }
}

export async function saveClipFeedState(state: PersistedClipFeedState): Promise<void> {
  const db = await openClipsDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FEED, 'readwrite');
      tx.objectStore(STORE_FEED).put(state, 'latest');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // non-fatal
  }
}

export async function loadClipFeedState(): Promise<PersistedClipFeedState | null> {
  const db = await openClipsDb();
  if (!db) return null;
  try {
    return await new Promise<PersistedClipFeedState | null>((resolve) => {
      const tx = db.transaction(STORE_FEED, 'readonly');
      const req = tx.objectStore(STORE_FEED).get('latest');
      req.onsuccess = () => resolve((req.result as PersistedClipFeedState) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Tracks seen clips (>= 2500ms) and flushes every 5 swipes + visibilitychange/pagehide.
 */
export class SeenClipViewSync {
  private buffer: SeenViewRecord[] = [];
  private swipesSinceFlush = 0;
  private flushing = false;
  private readonly seenSet = new Set<string>();

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void this.flush(true);
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        void this.flush(true);
      });
    }
  }

  record(clipId: string, watchedMs: number, completed = false): void {
    if (!clipId || watchedMs < MIN_VIEW_MS) return;
    if (this.seenSet.has(clipId) && !completed) return;
    this.seenSet.add(clipId);
    if (this.seenSet.size > MAX_SEEN_RING) {
      const oldest = this.seenSet.values().next().value;
      if (oldest) this.seenSet.delete(oldest);
    }
    this.buffer.push({ clip_id: clipId, watched_ms: Math.round(watchedMs), completed });
    this.swipesSinceFlush += 1;
    if (this.swipesSinceFlush >= 5) {
      void this.flush(false);
    }
  }

  async flush(useBeacon: boolean, accessToken?: string | null): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;
    this.flushing = true;
    const batch = this.buffer.splice(0, 100);
    this.swipesSinceFlush = 0;

    const url = `${getApiOrigin()}/api/clips/views`;
    const payload = JSON.stringify({
      device_id: getOrCreateGuestActorId(),
      views: batch,
    });

    try {
      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const queued = navigator.sendBeacon(
          url,
          new Blob([payload], { type: 'application/json' })
        );
        if (queued) return;
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Device-Id': getOrCreateGuestActorId(),
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(url, { method: 'POST', headers, body: payload, keepalive: useBeacon });
      if (!res.ok) {
        this.buffer.unshift(...batch);
      }
    } catch {
      this.buffer.unshift(...batch);
    } finally {
      this.flushing = false;
    }
  }
}

/**
 * Atomic Idempotent Like Toggle Controller:
 * - Strictly toggles liked: true (+1) <-> false (-1)
 * - Coalesces/locks spam-taps per clip_id so 20 rapid taps NEVER emit +2/+3/+4
 * - Double-tap calls with `forceLike: true` (strictly like-only, idempotent)
 */
export class AtomicClipLikeController {
  private readonly inFlight = new Map<string, Promise<{ liked: boolean; likesCount: number }>>();
  private readonly localState = new Map<string, { liked: boolean; likesCount: number }>();

  public getState(clipId: string, fallbackLiked: boolean, fallbackCount: number) {
    return this.localState.get(clipId) ?? { liked: fallbackLiked, likesCount: fallbackCount };
  }

  public async toggle(params: {
    clipId: string;
    currentLiked: boolean;
    currentCount: number;
    forceLike?: boolean;
    accessToken?: string | null;
    onOptimistic?: (liked: boolean, likesCount: number) => void;
  }): Promise<{ liked: boolean; likesCount: number }> {
    const existing = this.inFlight.get(params.clipId);
    if (existing) return existing;

    const current = this.getState(params.clipId, params.currentLiked, params.currentCount);
    const nextLiked = params.forceLike ? true : !current.liked;
    const delta = nextLiked === current.liked ? 0 : (nextLiked ? 1 : -1);
    const optimisticCount = Math.max(0, current.likesCount + delta);

    this.localState.set(params.clipId, { liked: nextLiked, likesCount: optimisticCount });
    params.onOptimistic?.(nextLiked, optimisticCount);

    if (params.forceLike && current.liked) {
      return { liked: true, likesCount: current.likesCount };
    }

    const promise = (async () => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Device-Id': getOrCreateGuestActorId(),
        };
        if (params.accessToken) headers.Authorization = `Bearer ${params.accessToken}`;
        const res = await fetch(`${getApiOrigin()}/api/clips/like`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            clip_id: params.clipId,
            force_like: Boolean(params.forceLike),
            device_id: getOrCreateGuestActorId(),
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const reconciled = {
          liked: Boolean(data?.liked),
          likesCount: Math.max(0, Number(data?.likesCount ?? optimisticCount)),
        };
        this.localState.set(params.clipId, reconciled);
        params.onOptimistic?.(reconciled.liked, reconciled.likesCount);
        return reconciled;
      } catch {
        // Keep optimistic state bounded to strictly +/-1 (never drift)
        return { liked: nextLiked, likesCount: optimisticCount };
      } finally {
        this.inFlight.delete(params.clipId);
      }
    })();

    this.inFlight.set(params.clipId, promise);
    return promise;
  }
}
