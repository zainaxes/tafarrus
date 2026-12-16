/**
 * Taffarus Phase 2 — Normalized Real-Time Social Graph Store
 *
 * Architecture:
 *  - Backed by React `useSyncExternalStore` with strict per-entity listener maps
 *    so updating `trackA` triggers ZERO re-renders in sibling components watching `trackB`.
 *  - Monotonic `versionTimestamp` guard ensures feed/detail hydration snapshots NEVER
 *    overwrite newer Supabase Realtime or authoritative RPC updates.
 *  - Automatically resets user-scoped sets on sign-out / account switch via `sessionPurge`.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { registerSessionResetHandler } from '../utils/sessionPurge';

export interface TrackMetricsState {
  views: number;
  likes: number;
  saves: number;
  shares: number;
  comments: number;
  watchSeconds: number;
  concurrent: number;
  versionTimestamp: number;
}

export interface TrackMetricsPatch {
  views?: number;
  likes?: number;
  saves?: number;
  shares?: number;
  comments?: number;
  watchSeconds?: number;
  concurrent?: number;
}

export interface TrackRowCounterInput {
  id: string;
  views_count?: number | null;
  likes_count?: number | null;
  saves_count?: number | null;
  shares_count?: number | null;
  comments_count?: number | null;
  watch_time_seconds?: number | null;
  last_activity_at?: string | null;
}

export interface UserFollowEntry {
  notificationsEnabled: boolean;
}

export interface CreatorFollowSnapshot {
  following: boolean;
  notificationsEnabled: boolean;
  followersCount: number;
}

export interface TrackSavedSnapshot {
  saved: boolean;
  collectionName: string | null;
}

export interface SocialErrorToast {
  id: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export const EMPTY_TRACK_METRICS: Readonly<TrackMetricsState> = Object.freeze({
  views: 0,
  likes: 0,
  saves: 0,
  shares: 0,
  comments: 0,
  watchSeconds: 0,
  concurrent: 0,
  versionTimestamp: 0,
});

const EMPTY_SAVE_SNAPSHOT: Readonly<TrackSavedSnapshot> = Object.freeze({
  saved: false,
  collectionName: null,
});

type Listener = () => void;

function clampNonNegativeInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return Math.max(0, Math.floor(fallback));
  return Math.max(0, Math.floor(n));
}

function parseTimestamp(ts?: string | number | null): number {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return ts;
  if (typeof ts === 'string' && ts.trim()) {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export class RealtimeSocialStore {
  public readonly trackMetrics = new Map<string, TrackMetricsState>();
  public readonly userLikes = new Set<string>();
  public readonly userSaves = new Map<string, string>();
  public readonly userFollows = new Map<string, UserFollowEntry>();
  public readonly creatorFollowers = new Map<string, number>();

  private readonly creatorVersions = new Map<string, number>();
  private readonly creatorSnapshotCache = new Map<string, CreatorFollowSnapshot>();
  private readonly trackSaveSnapshotCache = new Map<string, TrackSavedSnapshot>();

  private readonly trackMetricListeners = new Map<string, Set<Listener>>();
  private readonly trackLikeListeners = new Map<string, Set<Listener>>();
  private readonly trackSaveListeners = new Map<string, Set<Listener>>();
  private readonly trackConcurrentListeners = new Map<string, Set<Listener>>();
  private readonly creatorListeners = new Map<string, Set<Listener>>();
  private readonly toastListeners = new Set<Listener>();

  private hydratedUserId: string | null = null;
  private hydratingPromise: Promise<void> | null = null;
  private activeToast: SocialErrorToast | null = null;
  private toastCounter = 0;

  // --------------------------------------------------------------------------
  // SUBSCRIPTION REGISTRIES (STRICT PER-ENTITY ISOLATION)
  // --------------------------------------------------------------------------

  private addEntityListener(map: Map<string, Set<Listener>>, id: string, listener: Listener): () => void {
    if (!id) return () => {};
    let set = map.get(id);
    if (!set) {
      set = new Set<Listener>();
      map.set(id, set);
    }
    set.add(listener);
    return () => {
      const current = map.get(id);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) map.delete(id);
    };
  }

  private emitEntity(map: Map<string, Set<Listener>>, id: string): void {
    const set = map.get(id);
    if (!set || set.size === 0) return;
    for (const listener of Array.from(set)) {
      listener();
    }
  }

  subscribeTrackMetrics(trackId: string, listener: Listener): () => void {
    return this.addEntityListener(this.trackMetricListeners, trackId, listener);
  }

  subscribeTrackLike(trackId: string, listener: Listener): () => void {
    return this.addEntityListener(this.trackLikeListeners, trackId, listener);
  }

  subscribeTrackSave(trackId: string, listener: Listener): () => void {
    return this.addEntityListener(this.trackSaveListeners, trackId, listener);
  }

  subscribeTrackConcurrent(trackId: string, listener: Listener): () => void {
    return this.addEntityListener(this.trackConcurrentListeners, trackId, listener);
  }

  subscribeCreator(creatorId: string, listener: Listener): () => void {
    return this.addEntityListener(this.creatorListeners, creatorId, listener);
  }

  subscribeToast(listener: Listener): () => void {
    this.toastListeners.add(listener);
    return () => {
      this.toastListeners.delete(listener);
    };
  }

  // --------------------------------------------------------------------------
  // SNAPSHOT GETTERS (REFERENTIALLY STABLE FOR useSyncExternalStore)
  // --------------------------------------------------------------------------

  getTrackMetrics(trackId: string): TrackMetricsState {
    if (!trackId) return EMPTY_TRACK_METRICS;
    return this.trackMetrics.get(trackId) ?? EMPTY_TRACK_METRICS;
  }

  isTrackLiked(trackId: string): boolean {
    if (!trackId) return false;
    return this.userLikes.has(trackId);
  }

  getTrackSaved(trackId: string): TrackSavedSnapshot {
    if (!trackId) return EMPTY_SAVE_SNAPSHOT;
    if (!this.userSaves.has(trackId)) return EMPTY_SAVE_SNAPSHOT;
    const collectionName = this.userSaves.get(trackId) ?? 'Saved';
    const cached = this.trackSaveSnapshotCache.get(trackId);
    if (cached && cached.saved && cached.collectionName === collectionName) {
      return cached;
    }
    const next: TrackSavedSnapshot = Object.freeze({ saved: true, collectionName });
    this.trackSaveSnapshotCache.set(trackId, next);
    return next;
  }

  getConcurrentListeners(trackId: string): number {
    if (!trackId) return 0;
    return this.trackMetrics.get(trackId)?.concurrent ?? 0;
  }

  getCreatorFollowSnapshot(creatorId: string): CreatorFollowSnapshot {
    const entry = creatorId ? this.userFollows.get(creatorId) : undefined;
    const following = Boolean(entry);
    const notificationsEnabled = Boolean(entry?.notificationsEnabled);
    const followersCount = creatorId ? (this.creatorFollowers.get(creatorId) ?? 0) : 0;

    const cached = this.creatorSnapshotCache.get(creatorId);
    if (
      cached &&
      cached.following === following &&
      cached.notificationsEnabled === notificationsEnabled &&
      cached.followersCount === followersCount
    ) {
      return cached;
    }
    const next: CreatorFollowSnapshot = Object.freeze({
      following,
      notificationsEnabled,
      followersCount,
    });
    if (creatorId) this.creatorSnapshotCache.set(creatorId, next);
    return next;
  }

  getActiveToast(): SocialErrorToast | null {
    return this.activeToast;
  }

  // --------------------------------------------------------------------------
  // MUTATION & HYDRATION METHODS (VERSION-GUARDED & FLOOR-CLAMPED)
  // --------------------------------------------------------------------------

  /**
   * Merge track metrics with monotonic `versionTimestamp` protection so stale
   * feed/detail responses NEVER overwrite newer Realtime or server RPC counts.
   */
  mergeTrackMetrics(
    trackId: string,
    patch: TrackMetricsPatch,
    versionTimestamp: number = Date.now(),
    opts: { force?: boolean } = {}
  ): TrackMetricsState {
    if (!trackId) return EMPTY_TRACK_METRICS;
    const prev = this.trackMetrics.get(trackId);
    const incomingVer = Math.max(1, Math.floor(versionTimestamp || Date.now()));

    if (prev && !opts.force && incomingVer < prev.versionTimestamp) {
      return prev;
    }

    const base = prev ?? EMPTY_TRACK_METRICS;
    const next: TrackMetricsState = Object.freeze({
      views: patch.views !== undefined ? clampNonNegativeInt(patch.views) : base.views,
      likes: patch.likes !== undefined ? clampNonNegativeInt(patch.likes) : base.likes,
      saves: patch.saves !== undefined ? clampNonNegativeInt(patch.saves) : base.saves,
      shares: patch.shares !== undefined ? clampNonNegativeInt(patch.shares) : base.shares,
      comments: patch.comments !== undefined ? clampNonNegativeInt(patch.comments) : base.comments,
      watchSeconds:
        patch.watchSeconds !== undefined
          ? clampNonNegativeInt(patch.watchSeconds)
          : base.watchSeconds,
      concurrent:
        patch.concurrent !== undefined ? clampNonNegativeInt(patch.concurrent) : base.concurrent,
      versionTimestamp: opts.force
        ? Math.max(incomingVer, base.versionTimestamp)
        : Math.max(incomingVer, base.versionTimestamp),
    });

    const metricsChanged =
      !prev ||
      next.views !== prev.views ||
      next.likes !== prev.likes ||
      next.saves !== prev.saves ||
      next.shares !== prev.shares ||
      next.comments !== prev.comments ||
      next.watchSeconds !== prev.watchSeconds ||
      next.concurrent !== prev.concurrent;

    const concurrentChanged = !prev || next.concurrent !== prev.concurrent;

    this.trackMetrics.set(trackId, next);
    if (metricsChanged) {
      this.emitEntity(this.trackMetricListeners, trackId);
    }
    if (concurrentChanged) {
      this.emitEntity(this.trackConcurrentListeners, trackId);
    }
    return next;
  }

  /**
   * Merge a Supabase `tracks` row (from feed, search, detail, or Realtime UPDATE)
   * without clobbering newer Realtime counters.
   */
  mergeTrackRow(
    row: TrackRowCounterInput,
    opts: { isRealtime?: boolean; versionTimestamp?: number } = {}
  ): TrackMetricsState {
    if (!row?.id) return EMPTY_TRACK_METRICS;
    const rowActivityTs = parseTimestamp(row.last_activity_at);
    const ver =
      opts.versionTimestamp ??
      (opts.isRealtime ? Math.max(Date.now(), rowActivityTs) : rowActivityTs || 1);

    const patch: TrackMetricsPatch = {};
    if (row.views_count !== undefined && row.views_count !== null) patch.views = row.views_count;
    if (row.likes_count !== undefined && row.likes_count !== null) patch.likes = row.likes_count;
    if (row.saves_count !== undefined && row.saves_count !== null) patch.saves = row.saves_count;
    if (row.shares_count !== undefined && row.shares_count !== null) patch.shares = row.shares_count;
    if (row.comments_count !== undefined && row.comments_count !== null) {
      patch.comments = row.comments_count;
    }
    if (row.watch_time_seconds !== undefined && row.watch_time_seconds !== null) {
      patch.watchSeconds = row.watch_time_seconds;
    }

    return this.mergeTrackMetrics(row.id, patch, ver, { force: Boolean(opts.isRealtime) });
  }

  mergeFeedTracks(rows: readonly TrackRowCounterInput[], snapshotTimestamp?: number): void {
    const ver = snapshotTimestamp ?? 1;
    for (const row of rows) {
      if (row?.id) {
        this.mergeTrackRow(row, { isRealtime: false, versionTimestamp: ver });
      }
    }
  }

  setConcurrentListeners(trackId: string, concurrent: number): void {
    if (!trackId) return;
    const prev = this.trackMetrics.get(trackId);
    const clean = clampNonNegativeInt(concurrent);
    if (prev && prev.concurrent === clean) return;
    const base = prev ?? EMPTY_TRACK_METRICS;
    const next: TrackMetricsState = Object.freeze({
      ...base,
      concurrent: clean,
    });
    this.trackMetrics.set(trackId, next);
    this.emitEntity(this.trackMetricListeners, trackId);
    this.emitEntity(this.trackConcurrentListeners, trackId);
  }

  /**
   * Apply an optimistic or authoritative like state + counter update.
   */
  setTrackLikeState(
    trackId: string,
    liked: boolean,
    opts: { delta?: number; authoritativeCount?: number; versionTimestamp?: number } = {}
  ): { liked: boolean; likesCount: number } {
    if (!trackId) return { liked: false, likesCount: 0 };
    const prevLiked = this.userLikes.has(trackId);
    if (liked) this.userLikes.add(trackId);
    else this.userLikes.delete(trackId);

    const prevMetrics = this.getTrackMetrics(trackId);
    const nextLikes =
      opts.authoritativeCount !== undefined
        ? clampNonNegativeInt(opts.authoritativeCount)
        : clampNonNegativeInt(prevMetrics.likes + (opts.delta ?? 0));

    this.mergeTrackMetrics(
      trackId,
      { likes: nextLikes },
      opts.versionTimestamp ?? Date.now(),
      { force: true }
    );

    if (prevLiked !== liked) {
      this.emitEntity(this.trackLikeListeners, trackId);
    }

    return { liked, likesCount: nextLikes };
  }

  /**
   * Apply an optimistic or authoritative save state + counter update.
   */
  setTrackSaveState(
    trackId: string,
    saved: boolean,
    collectionName: string = 'Saved',
    opts: { delta?: number; authoritativeCount?: number; versionTimestamp?: number } = {}
  ): { saved: boolean; savesCount: number; collectionName: string | null } {
    if (!trackId) return { saved: false, savesCount: 0, collectionName: null };
    const prevSaved = this.userSaves.has(trackId);
    const prevCollection = this.userSaves.get(trackId) ?? null;
    const cleanCollection = (collectionName || 'Saved').trim().slice(0, 64) || 'Saved';

    if (saved) {
      this.userSaves.set(trackId, cleanCollection);
    } else {
      this.userSaves.delete(trackId);
      this.trackSaveSnapshotCache.delete(trackId);
    }

    const prevMetrics = this.getTrackMetrics(trackId);
    const nextSaves =
      opts.authoritativeCount !== undefined
        ? clampNonNegativeInt(opts.authoritativeCount)
        : clampNonNegativeInt(prevMetrics.saves + (opts.delta ?? 0));

    this.mergeTrackMetrics(
      trackId,
      { saves: nextSaves },
      opts.versionTimestamp ?? Date.now(),
      { force: true }
    );

    if (prevSaved !== saved || prevCollection !== (saved ? cleanCollection : null)) {
      this.emitEntity(this.trackSaveListeners, trackId);
    }

    return { saved, savesCount: nextSaves, collectionName: saved ? cleanCollection : null };
  }

  /**
   * Apply an optimistic or authoritative share count update.
   */
  setTrackShareCount(
    trackId: string,
    opts: { delta?: number; authoritativeCount?: number; versionTimestamp?: number } = {}
  ): number {
    if (!trackId) return 0;
    const prevMetrics = this.getTrackMetrics(trackId);
    const nextShares =
      opts.authoritativeCount !== undefined
        ? clampNonNegativeInt(opts.authoritativeCount)
        : clampNonNegativeInt(prevMetrics.shares + (opts.delta ?? 0));

    this.mergeTrackMetrics(
      trackId,
      { shares: nextShares },
      opts.versionTimestamp ?? Date.now(),
      { force: true }
    );
    return nextShares;
  }

  /**
   * Merge creator follower count from profile/card payload (version-guarded).
   */
  mergeCreatorFollowers(
    creatorId: string,
    followersCount: number,
    versionTimestamp: number = 1,
    opts: { force?: boolean } = {}
  ): number {
    if (!creatorId) return 0;
    const prevVer = this.creatorVersions.get(creatorId) ?? 0;
    const incomingVer = Math.max(1, Math.floor(versionTimestamp || 1));
    if (!opts.force && incomingVer < prevVer) {
      return this.creatorFollowers.get(creatorId) ?? 0;
    }
    const clean = clampNonNegativeInt(followersCount);
    const prev = this.creatorFollowers.get(creatorId);
    this.creatorVersions.set(creatorId, Math.max(prevVer, incomingVer));
    this.creatorFollowers.set(creatorId, clean);
    if (prev !== clean) {
      this.creatorSnapshotCache.delete(creatorId);
      this.emitEntity(this.creatorListeners, creatorId);
    }
    return clean;
  }

  /**
   * Apply an optimistic or authoritative follow state + follower count update.
   */
  setCreatorFollowState(
    creatorId: string,
    following: boolean,
    opts: {
      notificationsEnabled?: boolean;
      delta?: number;
      authoritativeCount?: number;
      versionTimestamp?: number;
    } = {}
  ): CreatorFollowSnapshot {
    if (!creatorId) {
      return { following: false, notificationsEnabled: false, followersCount: 0 };
    }
    const prevEntry = this.userFollows.get(creatorId);
    const prevCount = this.creatorFollowers.get(creatorId) ?? 0;

    if (following) {
      this.userFollows.set(creatorId, {
        notificationsEnabled: opts.notificationsEnabled ?? prevEntry?.notificationsEnabled ?? true,
      });
    } else {
      this.userFollows.delete(creatorId);
    }

    const nextCount =
      opts.authoritativeCount !== undefined
        ? clampNonNegativeInt(opts.authoritativeCount)
        : clampNonNegativeInt(prevCount + (opts.delta ?? 0));

    this.creatorFollowers.set(creatorId, nextCount);
    this.creatorVersions.set(
      creatorId,
      Math.max(this.creatorVersions.get(creatorId) ?? 0, opts.versionTimestamp ?? Date.now())
    );
    this.creatorSnapshotCache.delete(creatorId);
    this.emitEntity(this.creatorListeners, creatorId);
    return this.getCreatorFollowSnapshot(creatorId);
  }

  // --------------------------------------------------------------------------
  // COMPACT MONOCHROME ERROR TOAST (WITH RETRY)
  // --------------------------------------------------------------------------

  showErrorToast(message: string, onRetry?: () => void, retryLabel: string = 'Retry'): string {
    this.toastCounter += 1;
    const id = `social-toast-${this.toastCounter}`;
    this.activeToast = Object.freeze({ id, message, retryLabel, onRetry });
    for (const listener of Array.from(this.toastListeners)) {
      listener();
    }
    return id;
  }

  dismissErrorToast(id?: string): void {
    if (!this.activeToast) return;
    if (id && this.activeToast.id !== id) return;
    this.activeToast = null;
    for (const listener of Array.from(this.toastListeners)) {
      listener();
    }
  }

  // --------------------------------------------------------------------------
  // AUTH HYDRATION & SESSION PURGE
  // --------------------------------------------------------------------------

  /**
   * Hydrate authenticated user's likes, saves, and follows once per sign-in
   * using indexed, bounded queries.
   */
  async hydrateUserSocialState(
    userId: string,
    supabaseClient?: {
      from: (table: string) => any;
    }
  ): Promise<void> {
    const cleanUid = String(userId || '').trim();
    if (!cleanUid) return;
    if (this.hydratedUserId === cleanUid) return;
    if (this.hydratingPromise) return this.hydratingPromise;

    this.hydratingPromise = (async () => {
      try {
        let client = supabaseClient;
        if (!client) {
          const mod = await import('../services/creatorService');
          client = mod.creatorSupabase;
        }
        if (!client) return;

        const [likesRes, savesRes, followsRes] = await Promise.all([
          client
            .from('track_likes')
            .select('track_id')
            .eq('user_id', cleanUid)
            .order('created_at', { ascending: false })
            .limit(1000),
          client
            .from('track_saves')
            .select('track_id, collection_name')
            .eq('user_id', cleanUid)
            .order('created_at', { ascending: false })
            .limit(1000),
          client
            .from('creator_follows')
            .select('creator_id')
            .eq('follower_id', cleanUid)
            .order('created_at', { ascending: false })
            .limit(500),
        ]);

        const touchedLikes = new Set<string>(this.userLikes);
        const touchedSaves = new Set<string>(this.userSaves.keys());
        const touchedCreators = new Set<string>(this.userFollows.keys());

        if (!likesRes?.error && Array.isArray(likesRes?.data)) {
          this.userLikes.clear();
          for (const row of likesRes.data) {
            if (row?.track_id) {
              this.userLikes.add(String(row.track_id));
              touchedLikes.add(String(row.track_id));
            }
          }
        }

        if (!savesRes?.error && Array.isArray(savesRes?.data)) {
          this.userSaves.clear();
          this.trackSaveSnapshotCache.clear();
          for (const row of savesRes.data) {
            if (row?.track_id) {
              this.userSaves.set(String(row.track_id), String(row.collection_name || 'Saved'));
              touchedSaves.add(String(row.track_id));
            }
          }
        }

        if (!followsRes?.error && Array.isArray(followsRes?.data)) {
          this.userFollows.clear();
          this.creatorSnapshotCache.clear();
          for (const row of followsRes.data) {
            if (row?.creator_id) {
              this.userFollows.set(String(row.creator_id), { notificationsEnabled: true });
              touchedCreators.add(String(row.creator_id));
            }
          }
        }

        this.hydratedUserId = cleanUid;

        for (const tid of touchedLikes) this.emitEntity(this.trackLikeListeners, tid);
        for (const tid of touchedSaves) this.emitEntity(this.trackSaveListeners, tid);
        for (const cid of touchedCreators) this.emitEntity(this.creatorListeners, cid);
      } finally {
        this.hydratingPromise = null;
      }
    })();

    return this.hydratingPromise;
  }

  /**
   * Clears all user-scoped social sets on sign-out / account switch while
   * keeping public track counters intact.
   */
  resetUserState(): void {
    const prevLikes = Array.from(this.userLikes);
    const prevSaves = Array.from(this.userSaves.keys());
    const prevFollows = Array.from(this.userFollows.keys());

    this.userLikes.clear();
    this.userSaves.clear();
    this.userFollows.clear();
    this.trackSaveSnapshotCache.clear();
    this.creatorSnapshotCache.clear();
    this.hydratedUserId = null;
    this.hydratingPromise = null;
    this.dismissErrorToast();

    for (const tid of prevLikes) this.emitEntity(this.trackLikeListeners, tid);
    for (const tid of prevSaves) this.emitEntity(this.trackSaveListeners, tid);
    for (const cid of prevFollows) this.emitEntity(this.creatorListeners, cid);
  }

  /**
   * Full reset (used exclusively in unit tests).
   */
  resetAllForTests(): void {
    this.resetUserState();
    this.trackMetrics.clear();
    this.creatorFollowers.clear();
    this.creatorVersions.clear();
  }
}

export const realtimeSocialStore = new RealtimeSocialStore();

// Automatically clear user-scoped likes/saves/follows on sign-out or account switch
registerSessionResetHandler(() => {
  realtimeSocialStore.resetUserState();
});

// ============================================================================
// PER-ENTITY REACT HOOKS (ZERO CROSS-ENTITY RE-RENDERS)
// ============================================================================

export function useTrackMetrics(trackId: string): TrackMetricsState {
  const subscribe = useCallback(
    (onStoreChange: () => void) => realtimeSocialStore.subscribeTrackMetrics(trackId, onStoreChange),
    [trackId]
  );
  const getSnapshot = useCallback(
    () => realtimeSocialStore.getTrackMetrics(trackId),
    [trackId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useTrackLiked(trackId: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => realtimeSocialStore.subscribeTrackLike(trackId, onStoreChange),
    [trackId]
  );
  const getSnapshot = useCallback(
    () => realtimeSocialStore.isTrackLiked(trackId),
    [trackId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useTrackSaved(trackId: string): TrackSavedSnapshot {
  const subscribe = useCallback(
    (onStoreChange: () => void) => realtimeSocialStore.subscribeTrackSave(trackId, onStoreChange),
    [trackId]
  );
  const getSnapshot = useCallback(
    () => realtimeSocialStore.getTrackSaved(trackId),
    [trackId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useConcurrentListeners(trackId: string): number {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      realtimeSocialStore.subscribeTrackConcurrent(trackId, onStoreChange),
    [trackId]
  );
  const getSnapshot = useCallback(
    () => realtimeSocialStore.getConcurrentListeners(trackId),
    [trackId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useCreatorFollow(creatorId: string): CreatorFollowSnapshot {
  const subscribe = useCallback(
    (onStoreChange: () => void) => realtimeSocialStore.subscribeCreator(creatorId, onStoreChange),
    [creatorId]
  );
  const getSnapshot = useCallback(
    () => realtimeSocialStore.getCreatorFollowSnapshot(creatorId),
    [creatorId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useSocialErrorToast(): SocialErrorToast | null {
  const subscribe = useCallback(
    (onStoreChange: () => void) => realtimeSocialStore.subscribeToast(onStoreChange),
    []
  );
  const getSnapshot = useCallback(() => realtimeSocialStore.getActiveToast(), []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Compact counter formatter (`1.2K`, `4.8M`) paired with exact integer accessibility labels.
 */
export function formatCompactCount(count: number): string {
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const k = n / 1000;
    return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K`;
  }
  if (n < 1_000_000_000) {
    const m = n / 1_000_000;
    return `${m >= 100 ? Math.round(m) : Number(m.toFixed(1))}M`;
  }
  const b = n / 1_000_000_000;
  return `${Number(b.toFixed(1))}B`;
}
