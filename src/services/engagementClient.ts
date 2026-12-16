/**
 * Taffarus Phase 2 — Optimistic Engagement Client, Offline Mutation Queue & Guest Intent
 *
 * Guarantees:
 *  - Immediate (<16ms) optimistic updates with per-entity serialized coalescing so rapid
 *    repeated clicks (e.g., 10 taps in 2s) NEVER produce negative counts or desync Postgres.
 *  - Offline FIFO persistence (`taffarus_offline_mutations` in IndexedDB + localStorage mirror)
 *    with automatic replay on `online` event.
 *  - Guest intent preservation in `sessionStorage` (`like_track`, `save_track`, `follow_creator`),
 *    opening auth and auto-executing immediately after sign-in.
 *  - Zero silent failure swallowing: non-network failures revert optimistic state and show a
 *    compact 1-line monochrome error toast with `Retry`.
 */

import type {
  RecordShareResponse,
  ShareChannel,
  ToggleDislikeResponse,
  ToggleFollowResponse,
  ToggleLikeResponse,
  ToggleSaveResponse,
  TrafficSource,
} from '../../shared/telemetry';
import { getApiOrigin } from '../platform/detect';
import { createIdbStore, type IdStore } from './idbStore';
import {
  RealtimeSocialStore,
  realtimeSocialStore,
} from '../store/realtimeSocialStore';
import { RealtimeHub, realtimeHub } from './realtimeHub';
import {
  consumePendingAuthIntent,
  savePendingAuthIntent,
  type StorageLike,
} from '../utils/pendingAuthIntent';

export const OFFLINE_MUTATIONS_KEY = 'taffarus_offline_mutations';

export type OfflineMutationType = 'like' | 'save' | 'follow' | 'share';

export interface OfflineMutationItem {
  idempotencyKey: string;
  type: OfflineMutationType;
  entityId: string;
  collectionName?: string;
  channel?: ShareChannel;
  trafficSource?: TrafficSource;
  expectedState?: boolean;
  createdAt: number;
}

export interface EngagementSession {
  accessToken: string;
  userId: string;
}

export interface EngagementClientDeps {
  store?: RealtimeSocialStore;
  hub?: RealtimeHub;
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  getSession?: () => Promise<EngagementSession | null>;
  isOnline?: () => boolean;
  openAuth?: (mode: 'signin' | 'signup') => void;
  localStorage?: StorageLike | null;
  sessionStorage?: StorageLike | null;
  idbStore?: IdStore | null;
}

export interface EngagementResult<T> {
  ok: boolean;
  queuedOffline?: boolean;
  deferredToAuth?: boolean;
  data?: T;
  error?: string;
}

interface EntityCoordinator {
  desiredState: boolean;
  lastConfirmedState: boolean;
  rollbackCount: number;
  collectionName?: string;
  running: Promise<EngagementResult<any>> | null;
}

let registeredAuthOpener: ((mode: 'signin' | 'signup') => void) | null = null;

export function registerAuthPromptOpener(
  opener: ((mode: 'signin' | 'signup') => void) | null
): void {
  registeredAuthOpener = opener;
}

function makeIdempotencyKey(type: OfflineMutationType, entityId: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${type}:${entityId}:${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${type}:${entityId}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

function defaultGetLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage as StorageLike;
    }
  } catch {
    // ignore
  }
  return null;
}

function defaultGetSessionStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
      return (globalThis as any).sessionStorage as StorageLike;
    }
  } catch {
    // ignore
  }
  return null;
}

function defaultIsOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

async function defaultGetAuthSession(): Promise<EngagementSession | null> {
  try {
    const { creatorSupabase } = await import('./creatorService');
    const { data } = await creatorSupabase.auth.getSession();
    const session = data?.session;
    if (session?.access_token && session?.user?.id) {
      return { accessToken: session.access_token, userId: session.user.id };
    }
  } catch {
    // fall through
  }
  try {
    const { supabase } = await import('./supabaseClient');
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (session?.access_token && session?.user?.id) {
      return { accessToken: session.access_token, userId: session.user.id };
    }
  } catch {
    // ignore
  }
  return null;
}

function isNetworkFailureError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  const msg = String((err as Error)?.message || '').toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('load failed')
  );
}

export class EngagementClient {
  private readonly store: RealtimeSocialStore;
  private readonly hub: RealtimeHub;
  private readonly fetchImpl: typeof fetch;
  private readonly apiBaseUrl: string | null;
  private readonly getSessionFn: () => Promise<EngagementSession | null>;
  private readonly isOnlineFn: () => boolean;
  private readonly openAuthOverride?: (mode: 'signin' | 'signup') => void;
  private readonly localStorageRef: StorageLike | null;
  private readonly sessionStorageRef: StorageLike | null;
  private readonly idbStore: IdStore | null;

  private readonly coordinators = new Map<string, EntityCoordinator>();
  private flushInFlight: Promise<number> | null = null;
  private onlineBound = false;

  constructor(deps: EngagementClientDeps = {}) {
    this.store = deps.store ?? realtimeSocialStore;
    this.hub = deps.hub ?? realtimeHub;
    this.fetchImpl = deps.fetchImpl ?? ((...args) => fetch(...args));
    this.apiBaseUrl = deps.apiBaseUrl ?? null;
    this.getSessionFn = deps.getSession ?? defaultGetAuthSession;
    this.isOnlineFn = deps.isOnline ?? defaultIsOnline;
    this.openAuthOverride = deps.openAuth;
    this.localStorageRef =
      deps.localStorage !== undefined ? deps.localStorage : defaultGetLocalStorage();
    this.sessionStorageRef =
      deps.sessionStorage !== undefined ? deps.sessionStorage : defaultGetSessionStorage();
    this.idbStore =
      deps.idbStore !== undefined
        ? deps.idbStore
        : createIdbStore(OFFLINE_MUTATIONS_KEY, 'mutations');
  }

  private resolveApiBase(): string {
    if (this.apiBaseUrl !== null) return this.apiBaseUrl.replace(/\/+$/, '');
    return getApiOrigin().replace(/\/+$/, '');
  }

  private openAuthPrompt(mode: 'signin' | 'signup' = 'signin'): void {
    if (this.openAuthOverride) {
      this.openAuthOverride(mode);
    } else if (registeredAuthOpener) {
      registeredAuthOpener(mode);
    }
  }

  bindOnlineReplayListener(): void {
    if (this.onlineBound) return;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    this.onlineBound = true;
    window.addEventListener('online', () => {
      void this.flushOfflineMutationQueue();
    });
  }

  // --------------------------------------------------------------------------
  // OFFLINE MUTATION QUEUE (`taffarus_offline_mutations`)
  // --------------------------------------------------------------------------

  async readOfflineQueue(): Promise<OfflineMutationItem[]> {
    // Prefer synchronous localStorage mirror when populated, fallback to IndexedDB
    if (this.localStorageRef) {
      try {
        const raw = this.localStorageRef.getItem(OFFLINE_MUTATIONS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed as OfflineMutationItem[];
        }
      } catch {
        // fallback to IDB
      }
    }
    if (this.idbStore) {
      try {
        const idbItems = await this.idbStore.getItem<OfflineMutationItem[]>('fifo');
        if (Array.isArray(idbItems)) return idbItems;
      } catch {
        // ignore
      }
    }
    return [];
  }

  private async writeOfflineQueue(items: OfflineMutationItem[]): Promise<void> {
    if (this.localStorageRef) {
      try {
        if (items.length === 0) {
          this.localStorageRef.removeItem(OFFLINE_MUTATIONS_KEY);
        } else {
          this.localStorageRef.setItem(OFFLINE_MUTATIONS_KEY, JSON.stringify(items));
        }
      } catch {
        // ignore quota errors
      }
    }
    if (this.idbStore) {
      try {
        if (items.length === 0) {
          await this.idbStore.removeItem('fifo');
        } else {
          await this.idbStore.setItem('fifo', items);
        }
      } catch {
        // ignore IDB errors
      }
    }
  }

  private async enqueueOfflineMutation(item: OfflineMutationItem): Promise<void> {
    const queue = await this.readOfflineQueue();
    // For reversible toggle mutations (`like`, `save`, `follow`), two toggles on the same
    // entity while offline cancel each other out cleanly so reconnect sends minimal net ops.
    if (item.type === 'like' || item.type === 'save' || item.type === 'follow') {
      const existingIdx = queue.findIndex(
        (q) => q.type === item.type && q.entityId === item.entityId
      );
      if (existingIdx !== -1) {
        queue.splice(existingIdx, 1);
        await this.writeOfflineQueue(queue);
        return;
      }
    }
    queue.push(item);
    await this.writeOfflineQueue(queue);
  }

  // --------------------------------------------------------------------------
  // OPTIMISTIC LIKE / SAVE / FOLLOW / SHARE
  // --------------------------------------------------------------------------

  async toggleLike(trackId: string): Promise<EngagementResult<ToggleLikeResponse>> {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return { ok: false, error: 'Invalid track ID' };

    const session = await this.getSessionFn();
    if (!session) {
      savePendingAuthIntent(
        { type: 'like_track', trackId: cleanId, entityId: cleanId },
        this.sessionStorageRef
      );
      this.openAuthPrompt('signin');
      return { ok: false, deferredToAuth: true };
    }

    const prevLiked = this.store.isTrackLiked(cleanId);
    const prevCount = this.store.getTrackMetrics(cleanId).likes;
    const nextLiked = !prevLiked;
    const delta = nextLiked ? 1 : -1;

    // Step 1: Immediate optimistic state (<16ms) + cross-tab broadcast
    const optimistic = this.store.setTrackLikeState(cleanId, nextLiked, { delta });
    this.hub.broadcast({
      type: 'like_sync',
      trackId: cleanId,
      liked: optimistic.liked,
      likesCount: optimistic.likesCount,
      versionTimestamp: Date.now(),
    });

    // Step 2: Offline queue if offline
    if (!this.isOnlineFn()) {
      await this.enqueueOfflineMutation({
        idempotencyKey: makeIdempotencyKey('like', cleanId),
        type: 'like',
        entityId: cleanId,
        expectedState: nextLiked,
        createdAt: Date.now(),
      });
      return {
        ok: true,
        queuedOffline: true,
        data: { ok: true, track_id: cleanId, liked: optimistic.liked, likes_count: optimistic.likesCount },
      };
    }

    // Step 3: Per-entity serialized coalescing so rapid double-taps never race or desync
    return this.runSerializedToggle({
      key: `like:${cleanId}`,
      initialConfirmedState: prevLiked,
      initialRollbackCount: prevCount,
      desiredState: nextLiked,
      executeServerToggle: async () => this.postEngageLike(cleanId, session.accessToken),
      onServerSuccess: (data) => {
        this.store.setTrackLikeState(cleanId, data.liked, {
          authoritativeCount: data.likes_count,
          versionTimestamp: Date.now(),
        });
        this.hub.broadcast({
          type: 'like_sync',
          trackId: cleanId,
          liked: data.liked,
          likesCount: data.likes_count,
          versionTimestamp: Date.now(),
        });
        return data.liked;
      },
      onNetworkDrop: async (targetState) => {
        await this.enqueueOfflineMutation({
          idempotencyKey: makeIdempotencyKey('like', cleanId),
          type: 'like',
          entityId: cleanId,
          expectedState: targetState,
          createdAt: Date.now(),
        });
      },
      onRollback: (confirmedState, rollbackCount) => {
        this.store.setTrackLikeState(cleanId, confirmedState, {
          authoritativeCount: rollbackCount,
          versionTimestamp: Date.now(),
        });
        this.hub.broadcast({
          type: 'like_sync',
          trackId: cleanId,
          liked: confirmedState,
          likesCount: rollbackCount,
          versionTimestamp: Date.now(),
        });
        this.store.showErrorToast('Could not update like', () => {
          void this.toggleLike(cleanId);
        });
      },
    });
  }

  async toggleSave(
    trackId: string,
    collectionName: string = 'Saved'
  ): Promise<EngagementResult<ToggleSaveResponse>> {
    const cleanId = String(trackId || '').trim();
    const cleanCollection = (collectionName || 'Saved').trim().slice(0, 64) || 'Saved';
    if (!cleanId) return { ok: false, error: 'Invalid track ID' };

    const session = await this.getSessionFn();
    if (!session) {
      savePendingAuthIntent(
        {
          type: 'save_track',
          trackId: cleanId,
          entityId: cleanId,
          collectionName: cleanCollection,
        },
        this.sessionStorageRef
      );
      this.openAuthPrompt('signin');
      return { ok: false, deferredToAuth: true };
    }

    const prevSavedSnap = this.store.getTrackSaved(cleanId);
    const prevCount = this.store.getTrackMetrics(cleanId).saves;
    const nextSaved = !prevSavedSnap.saved;
    const delta = nextSaved ? 1 : -1;

    const optimistic = this.store.setTrackSaveState(cleanId, nextSaved, cleanCollection, { delta });
    this.hub.broadcast({
      type: 'save_sync',
      trackId: cleanId,
      saved: optimistic.saved,
      collectionName: optimistic.collectionName,
      savesCount: optimistic.savesCount,
      versionTimestamp: Date.now(),
    });

    if (!this.isOnlineFn()) {
      await this.enqueueOfflineMutation({
        idempotencyKey: makeIdempotencyKey('save', cleanId),
        type: 'save',
        entityId: cleanId,
        collectionName: cleanCollection,
        expectedState: nextSaved,
        createdAt: Date.now(),
      });
      return {
        ok: true,
        queuedOffline: true,
        data: {
          ok: true,
          track_id: cleanId,
          saved: optimistic.saved,
          saves_count: optimistic.savesCount,
          collection_name: cleanCollection,
        },
      };
    }

    return this.runSerializedToggle({
      key: `save:${cleanId}`,
      initialConfirmedState: prevSavedSnap.saved,
      initialRollbackCount: prevCount,
      desiredState: nextSaved,
      collectionName: cleanCollection,
      executeServerToggle: async () =>
        this.postEngageSave(cleanId, cleanCollection, session.accessToken),
      onServerSuccess: (data) => {
        this.store.setTrackSaveState(cleanId, data.saved, data.collection_name || cleanCollection, {
          authoritativeCount: data.saves_count,
          versionTimestamp: Date.now(),
        });
        this.hub.broadcast({
          type: 'save_sync',
          trackId: cleanId,
          saved: data.saved,
          collectionName: data.saved ? data.collection_name || cleanCollection : null,
          savesCount: data.saves_count,
          versionTimestamp: Date.now(),
        });
        return data.saved;
      },
      onNetworkDrop: async (targetState) => {
        await this.enqueueOfflineMutation({
          idempotencyKey: makeIdempotencyKey('save', cleanId),
          type: 'save',
          entityId: cleanId,
          collectionName: cleanCollection,
          expectedState: targetState,
          createdAt: Date.now(),
        });
      },
      onRollback: (confirmedState, rollbackCount) => {
        this.store.setTrackSaveState(
          cleanId,
          confirmedState,
          prevSavedSnap.collectionName || cleanCollection,
          {
            authoritativeCount: rollbackCount,
            versionTimestamp: Date.now(),
          }
        );
        this.hub.broadcast({
          type: 'save_sync',
          trackId: cleanId,
          saved: confirmedState,
          collectionName: confirmedState ? prevSavedSnap.collectionName || cleanCollection : null,
          savesCount: rollbackCount,
          versionTimestamp: Date.now(),
        });
        this.store.showErrorToast('Could not update save', () => {
          void this.toggleSave(cleanId, cleanCollection);
        });
      },
    });
  }

  async toggleFollow(creatorId: string): Promise<EngagementResult<ToggleFollowResponse>> {
    const cleanId = String(creatorId || '').trim();
    if (!cleanId) return { ok: false, error: 'Invalid creator ID' };

    const session = await this.getSessionFn();
    if (!session) {
      savePendingAuthIntent(
        { type: 'follow_creator', entityId: cleanId, trackId: cleanId },
        this.sessionStorageRef
      );
      this.openAuthPrompt('signin');
      return { ok: false, deferredToAuth: true };
    }

    if (session.userId === cleanId) {
      return { ok: false, error: 'Cannot follow yourself' };
    }

    const prevSnap = this.store.getCreatorFollowSnapshot(cleanId);
    const nextFollowing = !prevSnap.following;
    const delta = nextFollowing ? 1 : -1;

    const optimistic = this.store.setCreatorFollowState(cleanId, nextFollowing, { delta });
    this.hub.broadcast({
      type: 'follow_sync',
      creatorId: cleanId,
      following: optimistic.following,
      followersCount: optimistic.followersCount,
      versionTimestamp: Date.now(),
    });

    if (!this.isOnlineFn()) {
      await this.enqueueOfflineMutation({
        idempotencyKey: makeIdempotencyKey('follow', cleanId),
        type: 'follow',
        entityId: cleanId,
        expectedState: nextFollowing,
        createdAt: Date.now(),
      });
      return {
        ok: true,
        queuedOffline: true,
        data: {
          ok: true,
          creator_id: cleanId,
          following: optimistic.following,
          followers_count: optimistic.followersCount,
        },
      };
    }

    return this.runSerializedToggle({
      key: `follow:${cleanId}`,
      initialConfirmedState: prevSnap.following,
      initialRollbackCount: prevSnap.followersCount,
      desiredState: nextFollowing,
      executeServerToggle: async () => this.postEngageFollow(cleanId, session.accessToken),
      onServerSuccess: (data) => {
        this.store.setCreatorFollowState(cleanId, data.following, {
          authoritativeCount: data.followers_count,
          versionTimestamp: Date.now(),
        });
        this.hub.broadcast({
          type: 'follow_sync',
          creatorId: cleanId,
          following: data.following,
          followersCount: data.followers_count,
          versionTimestamp: Date.now(),
        });
        return data.following;
      },
      onNetworkDrop: async (targetState) => {
        await this.enqueueOfflineMutation({
          idempotencyKey: makeIdempotencyKey('follow', cleanId),
          type: 'follow',
          entityId: cleanId,
          expectedState: targetState,
          createdAt: Date.now(),
        });
      },
      onRollback: (confirmedState, rollbackCount) => {
        this.store.setCreatorFollowState(cleanId, confirmedState, {
          authoritativeCount: rollbackCount,
          versionTimestamp: Date.now(),
        });
        this.hub.broadcast({
          type: 'follow_sync',
          creatorId: cleanId,
          following: confirmedState,
          followersCount: rollbackCount,
          versionTimestamp: Date.now(),
        });
        this.store.showErrorToast('Could not update follow', () => {
          void this.toggleFollow(cleanId);
        });
      },
    });
  }

  async recordShare(
    trackId: string,
    shareChannel: ShareChannel,
    trafficSource: TrafficSource = 'direct'
  ): Promise<EngagementResult<RecordShareResponse>> {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return { ok: false, error: 'Invalid track ID' };

    const prevCount = this.store.getTrackMetrics(cleanId).shares;
    const optimisticCount = this.store.setTrackShareCount(cleanId, { delta: 1 });
    this.hub.broadcast({
      type: 'share_sync',
      trackId: cleanId,
      sharesCount: optimisticCount,
      versionTimestamp: Date.now(),
    });

    if (!this.isOnlineFn()) {
      await this.enqueueOfflineMutation({
        idempotencyKey: makeIdempotencyKey('share', cleanId),
        type: 'share',
        entityId: cleanId,
        channel: shareChannel,
        trafficSource,
        createdAt: Date.now(),
      });
      return {
        ok: true,
        queuedOffline: true,
        data: { ok: true, track_id: cleanId, channel: shareChannel, shares_count: optimisticCount },
      };
    }

    const session = await this.getSessionFn();
    try {
      const data = await this.postEngageShare(
        cleanId,
        shareChannel,
        trafficSource,
        session?.accessToken
      );
      this.store.setTrackShareCount(cleanId, {
        authoritativeCount: data.shares_count,
        versionTimestamp: Date.now(),
      });
      this.hub.broadcast({
        type: 'share_sync',
        trackId: cleanId,
        sharesCount: data.shares_count,
        versionTimestamp: Date.now(),
      });
      return { ok: true, data };
    } catch (err) {
      if (isNetworkFailureError(err)) {
        await this.enqueueOfflineMutation({
          idempotencyKey: makeIdempotencyKey('share', cleanId),
          type: 'share',
          entityId: cleanId,
          channel: shareChannel,
          trafficSource,
          createdAt: Date.now(),
        });
        return {
          ok: true,
          queuedOffline: true,
          data: { ok: true, track_id: cleanId, channel: shareChannel, shares_count: optimisticCount },
        };
      }
      this.store.setTrackShareCount(cleanId, {
        authoritativeCount: prevCount,
        versionTimestamp: Date.now(),
      });
      this.store.showErrorToast('Could not record share', () => {
        void this.recordShare(cleanId, shareChannel, trafficSource);
      });
      return { ok: false, error: (err as Error)?.message || 'Share failed' };
    }
  }

  // --------------------------------------------------------------------------
  // SERIALIZED PER-ENTITY TOGGLE COORDINATOR (10x RAPID-CLICK PROOF)
  // --------------------------------------------------------------------------

  private async runSerializedToggle<T>(params: {
    key: string;
    initialConfirmedState: boolean;
    initialRollbackCount: number;
    desiredState: boolean;
    collectionName?: string;
    executeServerToggle: () => Promise<T>;
    onServerSuccess: (data: T) => boolean;
    onNetworkDrop: (targetState: boolean) => Promise<void>;
    onRollback: (confirmedState: boolean, rollbackCount: number) => void;
  }): Promise<EngagementResult<T>> {
    const existing = this.coordinators.get(params.key);
    if (existing) {
      // Another toggle is already in flight: just update target state and await the coordinator!
      existing.desiredState = params.desiredState;
      if (params.collectionName) existing.collectionName = params.collectionName;
      return existing.running ?? { ok: true };
    }

    const coord: EntityCoordinator = {
      desiredState: params.desiredState,
      lastConfirmedState: params.initialConfirmedState,
      rollbackCount: params.initialRollbackCount,
      collectionName: params.collectionName,
      running: null,
    };

    const runLoop = async (): Promise<EngagementResult<T>> => {
      let lastData: T | undefined;
      try {
        // Loop until server state matches latest user desiredState (max 2 iterations normally)
        let safety = 0;
        while (coord.lastConfirmedState !== coord.desiredState && safety < 6) {
          safety += 1;
          const data = await params.executeServerToggle();
          lastData = data;
          const serverState = params.onServerSuccess(data);
          coord.lastConfirmedState = serverState;
          if (serverState === coord.desiredState) {
            return { ok: true, data };
          }
        }
        return { ok: true, data: lastData };
      } catch (err) {
        if (isNetworkFailureError(err)) {
          if (coord.lastConfirmedState !== coord.desiredState) {
            await params.onNetworkDrop(coord.desiredState);
          }
          return { ok: true, queuedOffline: true };
        }
        params.onRollback(coord.lastConfirmedState, coord.rollbackCount);
        return { ok: false, error: (err as Error)?.message || 'Action failed' };
      } finally {
        this.coordinators.delete(params.key);
      }
    };

    coord.running = runLoop();
    this.coordinators.set(params.key, coord);
    return coord.running;
  }

  // --------------------------------------------------------------------------
  // FIFO OFFLINE REPLAY & POST-LOGIN GUEST INTENT EXECUTION
  // --------------------------------------------------------------------------

  async flushOfflineMutationQueue(): Promise<number> {
    if (!this.isOnlineFn()) return 0;
    if (this.flushInFlight) return this.flushInFlight;

    this.flushInFlight = (async () => {
      const queue = await this.readOfflineQueue();
      if (queue.length === 0) return 0;

      const session = await this.getSessionFn();
      const remaining: OfflineMutationItem[] = [];
      let replayed = 0;
      const seenKeys = new Set<string>();

      for (let i = 0; i < queue.length; i += 1) {
        const item = queue[i];
        if (!item?.idempotencyKey || seenKeys.has(item.idempotencyKey)) continue;
        seenKeys.add(item.idempotencyKey);

        if (item.type !== 'share' && !session) {
          remaining.push(item);
          continue;
        }

        try {
          if (item.type === 'like' && session) {
            const data = await this.postEngageLike(item.entityId, session.accessToken);
            this.store.setTrackLikeState(item.entityId, data.liked, {
              authoritativeCount: data.likes_count,
              versionTimestamp: Date.now(),
            });
            this.hub.broadcast({
              type: 'like_sync',
              trackId: item.entityId,
              liked: data.liked,
              likesCount: data.likes_count,
              versionTimestamp: Date.now(),
            });
            replayed += 1;
          } else if (item.type === 'save' && session) {
            const col = item.collectionName || 'Saved';
            const data = await this.postEngageSave(item.entityId, col, session.accessToken);
            this.store.setTrackSaveState(item.entityId, data.saved, data.collection_name || col, {
              authoritativeCount: data.saves_count,
              versionTimestamp: Date.now(),
            });
            this.hub.broadcast({
              type: 'save_sync',
              trackId: item.entityId,
              saved: data.saved,
              collectionName: data.saved ? data.collection_name || col : null,
              savesCount: data.saves_count,
              versionTimestamp: Date.now(),
            });
            replayed += 1;
          } else if (item.type === 'follow' && session) {
            const data = await this.postEngageFollow(item.entityId, session.accessToken);
            this.store.setCreatorFollowState(item.entityId, data.following, {
              authoritativeCount: data.followers_count,
              versionTimestamp: Date.now(),
            });
            this.hub.broadcast({
              type: 'follow_sync',
              creatorId: item.entityId,
              following: data.following,
              followersCount: data.followers_count,
              versionTimestamp: Date.now(),
            });
            replayed += 1;
          } else if (item.type === 'share') {
            const data = await this.postEngageShare(
              item.entityId,
              item.channel || 'copy_link',
              item.trafficSource || 'direct',
              session?.accessToken
            );
            this.store.setTrackShareCount(item.entityId, {
              authoritativeCount: data.shares_count,
              versionTimestamp: Date.now(),
            });
            replayed += 1;
          }
        } catch (err) {
          if (isNetworkFailureError(err) || !this.isOnlineFn()) {
            remaining.push(item, ...queue.slice(i + 1));
            break;
          }
          // Non-network failure during replay: surface retry toast and move on
          this.store.showErrorToast('Failed to sync saved action', () => {
            void this.flushOfflineMutationQueue();
          });
        }
      }

      await this.writeOfflineQueue(remaining);
      return replayed;
    })().finally(() => {
      this.flushInFlight = null;
    });

    return this.flushInFlight;
  }

  /**
   * Executes any guest Like/Save/Follow action saved before opening sign-in.
   */
  async executePendingSocialAuthIntent(): Promise<{
    executed: boolean;
    type?: string;
    entityId?: string;
  }> {
    const session = await this.getSessionFn();
    if (!session) return { executed: false };

    const intent = consumePendingAuthIntent(this.sessionStorageRef);
    if (!intent) return { executed: false };

    const entityId = intent.entityId || intent.trackId;
    if (!entityId) return { executed: false };

    if (intent.type === 'like_track') {
      if (!this.store.isTrackLiked(entityId)) {
        await this.toggleLike(entityId);
      }
      return { executed: true, type: intent.type, entityId };
    }
    if (intent.type === 'save_track') {
      if (!this.store.getTrackSaved(entityId).saved) {
        await this.toggleSave(entityId, intent.collectionName || 'Saved');
      }
      return { executed: true, type: intent.type, entityId };
    }
    if (intent.type === 'follow_creator') {
      if (!this.store.getCreatorFollowSnapshot(entityId).following) {
        await this.toggleFollow(entityId);
      }
      return { executed: true, type: intent.type, entityId };
    }
    return { executed: false };
  }

  // --------------------------------------------------------------------------
  // LOW-LEVEL WORKER FETCH CALLS
  // --------------------------------------------------------------------------

  private async postJson<T>(
    path: string,
    payload: Record<string, unknown>,
    accessToken?: string
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await this.fetchImpl(`${this.resolveApiBase()}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok || !body?.ok) {
      throw new Error(body?.error || `Request failed (${res.status})`);
    }
    return body as T;
  }

  private postEngageLike(trackId: string, accessToken: string): Promise<ToggleLikeResponse> {
    return this.postJson<ToggleLikeResponse>('/api/engage/like', { track_id: trackId }, accessToken);
  }

  private postEngageSave(
    trackId: string,
    collectionName: string,
    accessToken: string
  ): Promise<ToggleSaveResponse> {
    return this.postJson<ToggleSaveResponse>(
      '/api/engage/save',
      { track_id: trackId, collection_name: collectionName },
      accessToken
    );
  }

  private postEngageFollow(creatorId: string, accessToken: string): Promise<ToggleFollowResponse> {
    return this.postJson<ToggleFollowResponse>(
      '/api/engage/follow',
      { creator_id: creatorId },
      accessToken
    );
  }

  /**
   * Private listener dislike toggle — NEVER returns or exposes public dislike counts.
   */
  async toggleDislike(trackId: string): Promise<EngagementResult<ToggleDislikeResponse>> {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return { ok: false, error: 'Invalid track ID' };
    const session = await this.getSessionFn();
    if (!session) {
      this.openAuthPrompt('signin');
      return { ok: false, deferredToAuth: true };
    }
    try {
      const data = await this.postJson<ToggleDislikeResponse>(
        '/api/engage/dislike',
        { track_id: cleanId },
        session.accessToken
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: (err as Error)?.message || 'Could not update feedback' };
    }
  }

  private postEngageShare(
    trackId: string,
    channel: ShareChannel,
    trafficSource: TrafficSource,
    accessToken?: string
  ): Promise<RecordShareResponse> {
    return this.postJson<RecordShareResponse>(
      '/api/engage/share',
      { track_id: trackId, channel, traffic_source: trafficSource },
      accessToken
    );
  }
}

export const engagementClient = new EngagementClient();

export const toggleLike = (trackId: string) => engagementClient.toggleLike(trackId);
export const toggleDislike = (trackId: string) => engagementClient.toggleDislike(trackId);
export const toggleSave = (trackId: string, collectionName?: string) =>
  engagementClient.toggleSave(trackId, collectionName);
export const toggleFollow = (creatorId: string) => engagementClient.toggleFollow(creatorId);
export const recordShare = (
  trackId: string,
  shareChannel: ShareChannel,
  trafficSource?: TrafficSource
) => engagementClient.recordShare(trackId, shareChannel, trafficSource);
export const flushOfflineMutationQueue = () => engagementClient.flushOfflineMutationQueue();
export const executePendingSocialAuthIntent = () =>
  engagementClient.executePendingSocialAuthIntent();
export const initEngagementOfflineSync = () => engagementClient.bindOnlineReplayListener();
