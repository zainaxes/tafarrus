/**
 * Taffarus Zero-AI Deterministic Clip Feed Engine (Phase 2)
 *
 * Framework-agnostic state machine managing:
 *  - Infinite sliding queue with dedupe & 5-ahead prefetch
 *  - LocalClipBrain persistence (LRU max 500) for guests & authenticated users
 *  - 7-day half-life exponential time decay matching PostgreSQL RPCs
 *  - Instant-skip queue purge + 30-swipe creator cooldown + 14-day track suppression
 *  - Dynamic Part k+1 injection at currentIndex + 3 (or +4) on >=85% watch / loop / high-intent
 *  - Hard anti-clumping diversity scheduler (`enforceDiversityAndSpacing`)
 *  - Batched signal sync (every 5 swipes / 15s / sendBeacon on unload) + guest-to-auth merge
 */

export type ClipRankBucket =
  | 'exploit'
  | 'explore'
  | 'diverse'
  | 'continuation'
  | 'following'
  | 'recycle';

export type ClipFeedTab = 'for_you' | 'following';

export interface ClipItem {
  clip_id: string;
  clip_key?: string;
  track_id: string;
  creator_id: string;
  creator_name: string;
  creator_avatar: string | null;
  creator_slug?: string | null;
  is_following: boolean;
  title: string;
  category: string;
  part_number: number;
  total_parts: number;
  start_sec: number;
  end_sec: number;
  duration_ms: number;
  media_url: string;
  media_mode?: 'audio' | 'video';
  backdrop_url: string | null;
  backdrop_type: 'image' | 'video';
  backdrop_id?: string;
  lyrics_url: string | null;
  has_next_part: boolean;
  next_part_clip_id: string | null;
  likes_count: number;
  comments_count: number;
  is_liked: boolean;
  is_saved: boolean;
  rank_bucket: ClipRankBucket;
  is_recycled?: boolean;
  rank_score?: number;
  track_duration_sec?: number;
  surah_number?: number | null;
  // Backward-compatible properties consumed by lyrics/backdrop/handoff helpers
  clip_start_sec?: number;
  clip_end_sec?: number;
  audio_url?: string;
  r2_audio_url?: string;
  video_url?: string | null;
  video_poster_url?: string | null;
  artwork_url?: string | null;
  reciter_id?: string | null;
  reciter_name?: string;
  reciter_slug?: string | null;
  reciter_avatar_url?: string | null;
  category_slug?: string;
  duration_sec?: number;
  clip_source?: 'virtual_extract' | 'native_clip';
  source_track_id?: string | null;
  deep_link?: string;
  lyrics_slice?: {
    track_id: string;
    language?: string | null;
    script?: string | null;
    is_rtl?: boolean;
    sync_type?: 'word' | 'line';
    lines: Array<{
      start: number;
      end: number;
      text: string;
      tr?: string | null;
      translation?: string;
      translationEn?: string;
      words?: Array<{ word: string; start: number; end: number }>;
    }>;
  } | null;
}

export interface ClipSignalEvent {
  clip_id: string;
  track_id: string;
  creator_id: string;
  category: string;
  part_number: number;
  duration_ms: number;
  watch_ms: number;
  watch_pct: number;
  loop_count: number;
  liked?: boolean;
  saved?: boolean;
  shared?: boolean;
  clicked_full?: boolean;
  followed_creator?: boolean;
  not_interested?: boolean;
}

export interface ScoreEntry {
  score: number;
  consecutiveSkips: number;
  updatedAt: number;
}

export interface LocalClipBrain {
  creatorScores: Record<string, ScoreEntry>;
  categoryScores: Record<string, ScoreEntry>;
  seenClipIds: string[];
  sessionCreatorCooldowns: Record<string, number>;
  suppressedTrackIds: Record<string, number>;
  pendingSignals: ClipSignalEvent[];
}

export interface ClipFeedRequest {
  tab: ClipFeedTab;
  category: string | null;
  contentLanguage: string | null;
  excludeClipIds: string[];
  cooldownCreatorIds: string[];
  followedCreatorIds?: string[];
  limit: number;
  userId: string | null;
  accessToken: string | null;
}

export interface ClipFeedEngineDeps {
  fetchFeed: (req: ClipFeedRequest) => Promise<ClipItem[]>;
  fetchClipById: (clipId: string, userId: string | null, accessToken: string | null) => Promise<ClipItem | null>;
  sendSignalsBatch: (
    events: ClipSignalEvent[],
    userId: string | null,
    accessToken: string | null,
    useBeacon: boolean
  ) => Promise<boolean>;
  storage?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
  now?: () => number;
  storageKey?: string;
  initialLimit?: number;
  pageLimit?: number;
  prefetchThreshold?: number;
  flushSwipeThreshold?: number;
  flushIntervalMs?: number;
}

export interface ClipFeedSnapshot {
  tab: ClipFeedTab;
  categoryFilter: string | null;
  contentLanguage: string | null;
  queue: ClipItem[];
  currentIndex: number;
  isFetching: boolean;
  isInitialLoading: boolean;
  error: string | null;
  pendingSignalCount: number;
  totalSwipes: number;
  lastInjectedPartClipId: string | null;
  version: number;
}

export interface DiversityOptions {
  explicitCategoryFilter?: string | null;
  sessionCreatorCooldowns?: Record<string, number>;
  creatorScores?: Record<string, ScoreEntry>;
  categoryScores?: Record<string, ScoreEntry>;
  baseSlotIndex?: number;
  nowMs?: number;
}

const DEFAULT_STORAGE_KEY = 'taffarus_local_clip_brain_v2';
const MAX_BRAIN_ENTRIES = 500;
const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
const TRACK_SUPPRESS_MS = 14 * 24 * 60 * 60 * 1000;
const NOT_INTERESTED_COOLDOWN_SWIPES = 9999;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function decayClipAffinityScore(score: number, updatedAtMs: number, nowMs: number): number {
  const ageMs = Math.max(0, nowMs - updatedAtMs);
  return score * Math.exp((-Math.LN2 * ageMs) / HALF_LIFE_MS);
}

function pruneScoreRecord(record: Record<string, ScoreEntry>, maxEntries = MAX_BRAIN_ENTRIES): Record<string, ScoreEntry> {
  const keys = Object.keys(record);
  if (keys.length <= maxEntries) return record;
  const sorted = keys.sort((a, b) => (record[a]?.updatedAt || 0) - (record[b]?.updatedAt || 0));
  const next: Record<string, ScoreEntry> = {};
  for (const key of sorted.slice(keys.length - maxEntries)) {
    next[key] = record[key];
  }
  return next;
}

function pruneTimestampRecord(
  record: Record<string, number>,
  nowMs: number,
  maxEntries = MAX_BRAIN_ENTRIES,
  dropExpired = false
): Record<string, number> {
  const entries = Object.entries(record).filter(([, v]) => !dropExpired || v > nowMs);
  if (entries.length <= maxEntries) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => a[1] - b[1]);
  return Object.fromEntries(entries.slice(entries.length - maxEntries));
}

function createEmptyBrain(): LocalClipBrain {
  return {
    creatorScores: {},
    categoryScores: {},
    seenClipIds: [],
    sessionCreatorCooldowns: {},
    suppressedTrackIds: {},
    pendingSignals: [],
  };
}

function getDefaultStorage(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } | undefined {
  if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) return undefined;
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function computeSignalDeltas(ev: ClipSignalEvent): {
  creatorDelta: number;
  categoryDelta: number;
  isInstantSkip: boolean;
  isEarlyDrop: boolean;
  isSolidWatch: boolean;
  isCompleted: boolean;
  suppressTrack: boolean;
  clearCooldown: boolean;
} {
  const isInstantSkip = ev.watch_ms < 3000 || ev.watch_pct < 10;
  const isEarlyDrop = !isInstantSkip && ev.watch_pct >= 10 && ev.watch_pct < 45 && ev.watch_ms >= 3000;
  const isSolidWatch = ev.watch_pct >= 45 && ev.watch_pct < 85;
  const isCompleted = ev.watch_pct >= 85;

  let creatorDelta = 0;
  let categoryDelta = 0;
  let suppressTrack = false;
  let clearCooldown = false;

  if (isInstantSkip) {
    creatorDelta -= 15;
    categoryDelta -= 4;
    suppressTrack = true;
  } else if (isEarlyDrop) {
    creatorDelta -= 3;
  } else if (isSolidWatch) {
    creatorDelta += 6;
    categoryDelta += 3;
    clearCooldown = true;
  } else if (isCompleted) {
    creatorDelta += 18;
    categoryDelta += 8;
    clearCooldown = true;
  }

  if (ev.loop_count >= 1) {
    creatorDelta += 6 * Math.min(ev.loop_count, 3);
    categoryDelta += 3;
  }
  if (ev.liked) {
    creatorDelta += 12;
    categoryDelta += 5;
  }
  if (ev.saved) {
    creatorDelta += 18;
    categoryDelta += 7;
  }
  if (ev.shared) {
    creatorDelta += 25;
    categoryDelta += 10;
  }
  if (ev.clicked_full) {
    creatorDelta += 30;
    categoryDelta += 12;
  }
  if (ev.followed_creator) {
    creatorDelta += 40;
    categoryDelta += 10;
  }
  if (ev.not_interested) {
    creatorDelta -= 45;
    categoryDelta -= 10;
    suppressTrack = true;
    clearCooldown = false;
  }

  return {
    creatorDelta,
    categoryDelta,
    isInstantSkip,
    isEarlyDrop,
    isSolidWatch,
    isCompleted,
    suppressTrack,
    clearCooldown,
  };
}

/**
 * Greedy anti-clumping & diversity scheduler.
 * Guarantees:
 *  - MIN_CREATOR_GAP = 4 when >= 5 unique creators exist, otherwise Math.max(1, uniqueCreators - 1)
 *  - MIN_TRACK_GAP = 3
 *  - MAX_SAME_CATEGORY_STREAK = 2 (unless user selected an explicit category filter)
 *  - Respects sessionCreatorCooldowns[creator_id] <= slotIndex
 *  - Progressive relaxation order: category_streak -> track_gap -> creator_gap 3 -> 2 -> 1 -> cooldowns
 *    Never emits gap === 0 unless literally 1 unique creator exists in the pool.
 */
export function enforceDiversityAndSpacing(
  existingTail: ClipItem[],
  incomingCandidates: ClipItem[],
  options: DiversityOptions = {}
): ClipItem[] {
  if (!incomingCandidates.length) return [];

  const nowMs = options.nowMs ?? Date.now();
  const baseSlot = options.baseSlotIndex ?? existingTail.length;
  const cooldowns = options.sessionCreatorCooldowns ?? {};
  const creatorScores = options.creatorScores ?? {};
  const categoryScores = options.categoryScores ?? {};
  const hasExplicitCat = Boolean(options.explicitCategoryFilter);

  const uniqueCreators = new Set<string>();
  for (const c of incomingCandidates) {
    if (c.creator_id) uniqueCreators.add(c.creator_id);
  }
  const uniqueCreatorCount = uniqueCreators.size;
  const targetCreatorGap = uniqueCreatorCount >= 5 ? 4 : Math.max(1, uniqueCreatorCount - 1);

  const scoreOf = (c: ClipItem): number => {
    const base = typeof c.rank_score === 'number' && Number.isFinite(c.rank_score) ? c.rank_score : 0;
    const cEntry = creatorScores[c.creator_id];
    const catEntry = categoryScores[c.category];
    const localCreator = cEntry ? decayClipAffinityScore(cEntry.score, cEntry.updatedAt, nowMs) : 0;
    const localCat = catEntry ? decayClipAffinityScore(catEntry.score, catEntry.updatedAt, nowMs) : 0;
    return base + 0.25 * localCreator + 0.1 * localCat;
  };

  // Deduplicate incoming against itself by clip_id while preserving highest score
  const byId = new Map<string, ClipItem>();
  for (const cand of incomingCandidates) {
    if (!cand?.clip_id) continue;
    const prev = byId.get(cand.clip_id);
    if (!prev || scoreOf(cand) > scoreOf(prev)) {
      byId.set(cand.clip_id, cand);
    }
  }

  const remaining = Array.from(byId.values()).sort((a, b) => scoreOf(b) - scoreOf(a));
  const remainingCreatorCounts = new Map<string, number>();
  for (const item of remaining) {
    remainingCreatorCounts.set(item.creator_id, (remainingCreatorCounts.get(item.creator_id) || 0) + 1);
  }
  const placed: ClipItem[] = [...existingTail];
  const output: ClipItem[] = [];

  const satisfies = (
    cand: ClipItem,
    slotIdx: number,
    creatorGap: number,
    trackGap: number,
    enforceCatStreak: boolean,
    enforceCooldown: boolean
  ): boolean => {
    if (enforceCooldown) {
      const unlockAt = cooldowns[cand.creator_id];
      if (typeof unlockAt === 'number' && unlockAt > slotIdx) {
        return false;
      }
    }

    if (creatorGap > 0) {
      const start = Math.max(0, placed.length - creatorGap);
      for (let i = start; i < placed.length; i += 1) {
        if (placed[i].creator_id && placed[i].creator_id === cand.creator_id) {
          return false;
        }
      }
    }

    if (trackGap > 0) {
      const start = Math.max(0, placed.length - trackGap);
      for (let i = start; i < placed.length; i += 1) {
        if (placed[i].track_id && placed[i].track_id === cand.track_id) {
          return false;
        }
      }
    }

    if (enforceCatStreak && !hasExplicitCat && placed.length >= 2) {
      const c1 = placed[placed.length - 1].category;
      const c2 = placed[placed.length - 2].category;
      if (c1 === cand.category && c2 === cand.category) {
        return false;
      }
    }

    return true;
  };

  while (remaining.length > 0) {
    const slotIdx = baseSlot + output.length;
    const attempts: Array<[number, number, boolean, boolean]> = [
      [targetCreatorGap, 3, true, true],
      [targetCreatorGap, 3, false, true],
      [targetCreatorGap, 1, false, true],
      [targetCreatorGap, 0, false, true],
    ];

    // Step down creator gap progressively down to 1 (never 0 unless only 1 creator exists!)
    for (let g = targetCreatorGap - 1; g >= 1; g -= 1) {
      attempts.push([g, 1, false, true]);
      attempts.push([g, 0, false, true]);
    }
    // Relax session cooldowns only if pool is otherwise deadlocked
    for (let g = Math.min(targetCreatorGap, 2); g >= 1; g -= 1) {
      attempts.push([g, 0, false, false]);
    }
    // Final unavoidable fallback (e.g. literally 1 creator left in pool)
    attempts.push([0, 0, false, false]);

    let pickIdx = -1;
    for (const [cg, tg, catCheck, cdCheck] of attempts) {
      let bestFreq = -1;
      for (let i = 0; i < remaining.length; i += 1) {
        if (!satisfies(remaining[i], slotIdx, cg, tg, catCheck, cdCheck)) continue;
        // Prefer creators with highest remaining count (when freq differs significantly) to prevent tail clumping,
        // while preserving score ordering among equally frequent eligible creators.
        const freq = remainingCreatorCounts.get(remaining[i].creator_id) || 0;
        if (pickIdx < 0 || freq > bestFreq) {
          bestFreq = freq;
          pickIdx = i;
        }
      }
      if (pickIdx >= 0) break;
    }

    if (pickIdx < 0) pickIdx = 0;
    const [picked] = remaining.splice(pickIdx, 1);
    remainingCreatorCounts.set(
      picked.creator_id,
      Math.max(0, (remainingCreatorCounts.get(picked.creator_id) || 1) - 1)
    );
    placed.push(picked);
    output.push(picked);
  }

  return output;
}

export class ClipFeedEngine {
  private readonly deps: ClipFeedEngineDeps;
  private readonly storageKey: string;
  private readonly initialLimit: number;
  private readonly pageLimit: number;
  private readonly prefetchThreshold: number;
  private readonly flushSwipeThreshold: number;
  private readonly flushIntervalMs: number;
  private readonly now: () => number;

  private listeners = new Set<() => void>();
  private brain: LocalClipBrain;
  private userId: string | null = null;
  private followedCreatorIds: string[] = [];
  private accessToken: string | null = null;
  private tab: ClipFeedTab = 'for_you';
  private categoryFilter: string | null = null;
  private contentLanguage: string | null = null;
  private queue: ClipItem[] = [];
  private queuedIdSet = new Set<string>();
  private currentIndex = 0;
  private isFetching = false;
  private isInitialLoading = false;
  private error: string | null = null;
  private totalSwipes = 0;
  private swipesSinceFlush = 0;
  private lastInjectedPartClipId: string | null = null;
  private version = 0;
  private fetchGeneration = 0;
  private flushInFlight = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private pendingPartInjections = new Set<string>();
  private snapshotCache: ClipFeedSnapshot;
  private cleanupListeners: (() => void) | null = null;

  // Active foreground playback watch-time tracker (paused during pause/buffer/hidden)
  private activeTimerClipId: string | null = null;
  private activeTimerRunningSince: number | null = null;
  private activeAccumWatchMs = 0;
  private activeLoopCount = 0;
  private activeActions: {
    liked?: boolean;
    saved?: boolean;
    shared?: boolean;
    clicked_full?: boolean;
    followed_creator?: boolean;
    not_interested?: boolean;
  } = {};
  private isPaused = false;
  private isBuffering = false;
  private isBackgrounded = false;

  constructor(deps: ClipFeedEngineDeps) {
    this.deps = deps;
    this.storageKey = deps.storageKey ?? DEFAULT_STORAGE_KEY;
    this.initialLimit = deps.initialLimit ?? 25;
    this.pageLimit = deps.pageLimit ?? 20;
    this.prefetchThreshold = deps.prefetchThreshold ?? 5;
    this.flushSwipeThreshold = deps.flushSwipeThreshold ?? 5;
    this.flushIntervalMs = deps.flushIntervalMs ?? 15_000;
    this.now = deps.now ?? (() => Date.now());
    this.brain = this.loadBrain();
    this.snapshotCache = this.buildSnapshot();
    this.attachLifecycleListeners();
  }

  private getStorage() {
    return this.deps.storage ?? getDefaultStorage();
  }

  private loadBrain(): LocalClipBrain {
    const store = this.getStorage();
    if (!store) return createEmptyBrain();
    try {
      const raw = store.getItem(this.storageKey);
      if (!raw) return createEmptyBrain();
      const parsed = JSON.parse(raw) as Partial<LocalClipBrain>;
      const nowMs = this.now();
      return {
        creatorScores: pruneScoreRecord(parsed.creatorScores && typeof parsed.creatorScores === 'object' ? parsed.creatorScores : {}),
        categoryScores: pruneScoreRecord(parsed.categoryScores && typeof parsed.categoryScores === 'object' ? parsed.categoryScores : {}),
        seenClipIds: Array.isArray(parsed.seenClipIds) ? parsed.seenClipIds.slice(-MAX_BRAIN_ENTRIES).map(String) : [],
        sessionCreatorCooldowns: {},
        suppressedTrackIds: pruneTimestampRecord(
          parsed.suppressedTrackIds && typeof parsed.suppressedTrackIds === 'object' ? parsed.suppressedTrackIds : {},
          nowMs,
          MAX_BRAIN_ENTRIES,
          true
        ),
        pendingSignals: Array.isArray(parsed.pendingSignals) ? parsed.pendingSignals.slice(-MAX_BRAIN_ENTRIES) : [],
      };
    } catch {
      return createEmptyBrain();
    }
  }

  private persistBrain(): void {
    const store = this.getStorage();
    if (!store) return;
    const nowMs = this.now();
    this.brain.creatorScores = pruneScoreRecord(this.brain.creatorScores);
    this.brain.categoryScores = pruneScoreRecord(this.brain.categoryScores);
    if (this.brain.seenClipIds.length > MAX_BRAIN_ENTRIES) {
      this.brain.seenClipIds = this.brain.seenClipIds.slice(-MAX_BRAIN_ENTRIES);
    }
    this.brain.sessionCreatorCooldowns = pruneTimestampRecord(this.brain.sessionCreatorCooldowns, 0, MAX_BRAIN_ENTRIES, false);
    this.brain.suppressedTrackIds = pruneTimestampRecord(this.brain.suppressedTrackIds, nowMs, MAX_BRAIN_ENTRIES, true);
    if (this.brain.pendingSignals.length > MAX_BRAIN_ENTRIES) {
      this.brain.pendingSignals = this.brain.pendingSignals.slice(-MAX_BRAIN_ENTRIES);
    }
    try {
      store.setItem(this.storageKey, JSON.stringify(this.brain));
    } catch {
      // Ignore storage quota errors
    }
  }

  private buildSnapshot(): ClipFeedSnapshot {
    return {
      tab: this.tab,
      categoryFilter: this.categoryFilter,
      contentLanguage: this.contentLanguage,
      queue: this.queue,
      currentIndex: this.currentIndex,
      isFetching: this.isFetching,
      isInitialLoading: this.isInitialLoading,
      error: this.error,
      pendingSignalCount: this.brain.pendingSignals.length,
      totalSwipes: this.totalSwipes,
      lastInjectedPartClipId: this.lastInjectedPartClipId,
      version: this.version,
    };
  }

  private emit(): void {
    this.version += 1;
    this.snapshotCache = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): ClipFeedSnapshot => this.snapshotCache;

  public getBrainSnapshot(): LocalClipBrain {
    return {
      creatorScores: { ...this.brain.creatorScores },
      categoryScores: { ...this.brain.categoryScores },
      seenClipIds: [...this.brain.seenClipIds],
      sessionCreatorCooldowns: { ...this.brain.sessionCreatorCooldowns },
      suppressedTrackIds: { ...this.brain.suppressedTrackIds },
      pendingSignals: [...this.brain.pendingSignals],
    };
  }

  private attachLifecycleListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.hidden) {
        this.setAppBackgrounded(true);
        void this.flushSignals(true);
      } else {
        this.setAppBackgrounded(false);
      }
    };
    const onPageHide = () => {
      this.pauseWatchTimer();
      void this.flushSignals(true);
    };
    const onOnline = () => {
      this.retryAttempt = 0;
      if (this.brain.pendingSignals.length > 0) {
        void this.flushSignals(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    this.cleanupListeners = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onOnline);
    };
  }

  public dispose(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.cleanupListeners?.();
    this.cleanupListeners = null;
    this.listeners.clear();
  }

  // -------------------- Watch-Time Tracking --------------------
  private startWatchTimer(clipId: string): void {
    this.activeTimerClipId = clipId;
    this.activeAccumWatchMs = 0;
    this.activeLoopCount = 0;
    this.activeActions = {};
    this.activeTimerRunningSince =
      !this.isPaused && !this.isBuffering && !this.isBackgrounded ? this.now() : null;
  }

  private pauseWatchTimer(): void {
    if (this.activeTimerRunningSince !== null) {
      this.activeAccumWatchMs += Math.max(0, this.now() - this.activeTimerRunningSince);
      this.activeTimerRunningSince = null;
    }
  }

  private resumeWatchTimer(): void {
    if (
      this.activeTimerClipId &&
      this.activeTimerRunningSince === null &&
      !this.isPaused &&
      !this.isBuffering &&
      !this.isBackgrounded
    ) {
      this.activeTimerRunningSince = this.now();
    }
  }

  public getCurrentWatchMs(): number {
    const running =
      this.activeTimerRunningSince !== null ? Math.max(0, this.now() - this.activeTimerRunningSince) : 0;
    return Math.round(this.activeAccumWatchMs + running);
  }

  public setPlaybackPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) this.pauseWatchTimer();
    else this.resumeWatchTimer();
  }

  public setPlaybackBuffering(buffering: boolean): void {
    this.isBuffering = buffering;
    if (buffering) this.pauseWatchTimer();
    else this.resumeWatchTimer();
  }

  public setAppBackgrounded(backgrounded: boolean): void {
    this.isBackgrounded = backgrounded;
    if (backgrounded) this.pauseWatchTimer();
    else this.resumeWatchTimer();
  }

  public recordLoop(): void {
    this.activeLoopCount += 1;
    const clip = this.queue[this.currentIndex];
    if (clip) {
      this.applyImmediateBoost(clip, { loop: true });
      void this.maybeInjectNextPart(clip, this.currentIndex);
    }
  }

  public recordAction(
    clipId: string,
    action: 'liked' | 'saved' | 'shared' | 'clicked_full' | 'followed_creator' | 'not_interested'
  ): void {
    if (this.activeTimerClipId === clipId) {
      this.activeActions[action] = true;
    }
    const idx = this.queue.findIndex((c) => c.clip_id === clipId);
    const clip = idx >= 0 ? this.queue[idx] : null;
    if (!clip) return;

    if (action === 'liked') {
      this.queue = this.queue.map((c) => (c.clip_id === clipId ? { ...c, is_liked: true, likes_count: c.likes_count + 1 } : c));
    } else if (action === 'saved') {
      this.queue = this.queue.map((c) => (c.clip_id === clipId ? { ...c, is_saved: true } : c));
    } else if (action === 'followed_creator') {
      this.queue = this.queue.map((c) => (c.creator_id === clip.creator_id ? { ...c, is_following: true } : c));
    } else if (action === 'not_interested') {
      const watchMs = this.activeTimerClipId === clipId ? this.getCurrentWatchMs() : 0;
      const ev: ClipSignalEvent = {
        clip_id: clip.clip_id,
        track_id: clip.track_id,
        creator_id: clip.creator_id,
        category: clip.category,
        part_number: clip.part_number,
        duration_ms: clip.duration_ms,
        watch_ms: watchMs,
        watch_pct: (watchMs / Math.max(1000, clip.duration_ms)) * 100,
        loop_count: 0,
        not_interested: true,
      };
      this.enqueueSignal(ev);
      this.applyLocalSignalReaction(clip, ev, idx);
      this.emit();
      void this.flushSignals(false);
      this.maybePrefetch();
      return;
    }

    this.applyImmediateBoost(clip, { [action]: true });
    if (action === 'liked' || action === 'saved' || action === 'shared') {
      void this.maybeInjectNextPart(clip, idx);
    }
    this.emit();
  }

  private applyImmediateBoost(
    clip: ClipItem,
    flags: Partial<Pick<ClipSignalEvent, 'liked' | 'saved' | 'shared' | 'clicked_full' | 'followed_creator'>> & {
      loop?: boolean;
    }
  ): void {
    const nowMs = this.now();
    const fakeEvent: ClipSignalEvent = {
      clip_id: clip.clip_id,
      track_id: clip.track_id,
      creator_id: clip.creator_id,
      category: clip.category,
      part_number: clip.part_number,
      duration_ms: clip.duration_ms,
      watch_ms: Math.round(clip.duration_ms * 0.5),
      watch_pct: 50,
      loop_count: flags.loop ? 1 : 0,
      liked: flags.liked,
      saved: flags.saved,
      shared: flags.shared,
      clicked_full: flags.clicked_full,
      followed_creator: flags.followed_creator,
    };
    const { creatorDelta, categoryDelta } = computeSignalDeltas(fakeEvent);
    this.updateScore('creatorScores', clip.creator_id, creatorDelta, false, nowMs);
    this.updateScore('categoryScores', clip.category, categoryDelta, false, nowMs);
    this.persistBrain();
  }

  private updateScore(
    bucket: 'creatorScores' | 'categoryScores',
    key: string,
    delta: number,
    isInstantSkip: boolean,
    nowMs: number
  ): void {
    if (!key) return;
    const existing = this.brain[bucket][key];
    const base = existing ? decayClipAffinityScore(existing.score, existing.updatedAt, nowMs) : 0;
    const nextScore = clamp(base + delta, -100, 200);
    const nextSkips = isInstantSkip ? (existing?.consecutiveSkips || 0) + 1 : 0;
    this.brain[bucket][key] = {
      score: nextScore,
      consecutiveSkips: nextSkips,
      updatedAt: nowMs,
    };
  }

  // -------------------- Guest-to-Auth Merge --------------------
  public setFollowedCreatorIds(ids: string[]): void {
    this.followedCreatorIds = Array.from(
      new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
  }

  public setAuthContext(userId: string | null, accessToken: string | null): void {
    const prevUserId = this.userId;
    this.userId = userId;
    this.accessToken = accessToken;
    // Guest-to-auth transition: flush accumulated guest signals ONCE without resetting queue or scroll position
    if (!prevUserId && userId && this.brain.pendingSignals.length > 0) {
      void this.flushSignals(false);
    }
  }

  public seedQueue(items: ClipItem[], tab: ClipFeedTab = 'for_you', categoryFilter: string | null = null): void {
    this.tab = tab;
    this.categoryFilter = categoryFilter;
    const spaced = enforceDiversityAndSpacing([], items, {
      explicitCategoryFilter: categoryFilter,
      sessionCreatorCooldowns: this.brain.sessionCreatorCooldowns,
      creatorScores: this.brain.creatorScores,
      categoryScores: this.brain.categoryScores,
      baseSlotIndex: 0,
      nowMs: this.now(),
    });
    this.queue = spaced;
    this.queuedIdSet = new Set(spaced.map((c) => c.clip_id));
    this.currentIndex = 0;
    this.isInitialLoading = false;
    this.error = null;
    if (spaced[0]) {
      this.startWatchTimer(spaced[0].clip_id);
      this.markSeen(spaced[0].clip_id);
    }
    this.emit();
    this.maybePrefetch();
  }

  public async initialize(options: {
    tab?: ClipFeedTab;
    categoryFilter?: string | null;
    contentLanguage?: string | null;
    seedClip?: ClipItem | null;
    forceReset?: boolean;
  } = {}): Promise<void> {
    const nextTab = options.tab ?? this.tab;
    const nextCat = options.categoryFilter !== undefined ? options.categoryFilter : this.categoryFilter;
    const nextLang = options.contentLanguage !== undefined ? options.contentLanguage : this.contentLanguage;

    this.tab = nextTab;
    this.categoryFilter = nextCat;
    this.contentLanguage = nextLang;

    if (!options.forceReset && this.queue.length > 0) {
      this.emit();
      return;
    }

    const gen = ++this.fetchGeneration;
    this.queue = [];
    this.queuedIdSet.clear();
    this.currentIndex = 0;
    this.isInitialLoading = true;
    this.isFetching = true;
    this.error = null;
    this.emit();

    try {
      const incoming = await this.deps.fetchFeed({
        tab: this.tab,
        category: this.categoryFilter,
        contentLanguage: this.contentLanguage,
        excludeClipIds: this.getExcludeIdsForRequest(),
        cooldownCreatorIds: this.getActiveCooldownCreators(0),
        followedCreatorIds: this.followedCreatorIds,
        limit: this.initialLimit,
        userId: this.userId,
        accessToken: this.accessToken,
      });

      if (gen !== this.fetchGeneration) return;

      let pool = incoming.filter((c) => c && c.clip_id);
      if (options.seedClip && options.seedClip.clip_id) {
        pool = [options.seedClip, ...pool.filter((c) => c.clip_id !== options.seedClip!.clip_id)];
      }
      const spaced = enforceDiversityAndSpacing(
        options.seedClip ? [options.seedClip] : [],
        options.seedClip ? pool.slice(1) : pool,
        {
          explicitCategoryFilter: this.categoryFilter,
          sessionCreatorCooldowns: this.brain.sessionCreatorCooldowns,
          creatorScores: this.brain.creatorScores,
          categoryScores: this.brain.categoryScores,
          baseSlotIndex: options.seedClip ? 1 : 0,
          nowMs: this.now(),
        }
      );
      this.queue = options.seedClip ? [options.seedClip, ...spaced] : spaced;
      this.queuedIdSet = new Set(this.queue.map((c) => c.clip_id));
      this.currentIndex = 0;
      if (this.queue[0]) {
        this.startWatchTimer(this.queue[0].clip_id);
        this.markSeen(this.queue[0].clip_id);
      }
    } catch (err) {
      if (gen !== this.fetchGeneration) return;
      this.error = err instanceof Error ? err.message : 'Unable to load clips';
    } finally {
      if (gen === this.fetchGeneration) {
        this.isFetching = false;
        this.isInitialLoading = false;
        this.emit();
        this.maybePrefetch();
      }
    }
  }

  public async switchTab(tab: ClipFeedTab): Promise<void> {
    if (tab === this.tab && this.queue.length > 0) return;
    await this.initialize({ tab, forceReset: true });
  }

  public async setCategoryFilter(category: string | null): Promise<void> {
    const normalized = category && category !== 'all' ? category : null;
    if (normalized === this.categoryFilter && this.queue.length > 0) return;
    await this.initialize({ categoryFilter: normalized, forceReset: true });
  }

  private markSeen(clipId: string): void {
    const existingIdx = this.brain.seenClipIds.indexOf(clipId);
    if (existingIdx >= 0) {
      this.brain.seenClipIds.splice(existingIdx, 1);
    }
    this.brain.seenClipIds.push(clipId);
    if (this.brain.seenClipIds.length > MAX_BRAIN_ENTRIES) {
      this.brain.seenClipIds = this.brain.seenClipIds.slice(-MAX_BRAIN_ENTRIES);
    }
  }

  private getExcludeIdsForRequest(): string[] {
    const combined = new Set<string>([...this.queuedIdSet, ...this.brain.seenClipIds]);
    return Array.from(combined).slice(-MAX_BRAIN_ENTRIES);
  }

  private getActiveCooldownCreators(slotIndex: number): string[] {
    const out: string[] = [];
    for (const [creatorId, unlockAt] of Object.entries(this.brain.sessionCreatorCooldowns)) {
      if (unlockAt > slotIndex) out.push(creatorId);
    }
    return out;
  }

  private isTrackSuppressed(trackId: string, nowMs: number): boolean {
    const exp = this.brain.suppressedTrackIds[trackId];
    return typeof exp === 'number' && exp > nowMs;
  }

  private enqueueSignal(ev: ClipSignalEvent): void {
    this.brain.pendingSignals.push(ev);
    if (this.brain.pendingSignals.length > MAX_BRAIN_ENTRIES) {
      this.brain.pendingSignals = this.brain.pendingSignals.slice(-MAX_BRAIN_ENTRIES);
    }
    this.persistBrain();
    this.scheduleFlushTimer();
  }

  private scheduleFlushTimer(): void {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushSignals(false);
    }, this.flushIntervalMs);
  }

  public async flushSignals(useBeacon = false): Promise<boolean> {
    if (this.brain.pendingSignals.length === 0) return true;
    if (this.flushInFlight && !useBeacon) return false;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    const batch = this.brain.pendingSignals.slice(0, 100);
    this.flushInFlight = !useBeacon;
    try {
      const ok = await this.deps.sendSignalsBatch(batch, this.userId, this.accessToken, useBeacon);
      if (ok) {
        this.brain.pendingSignals = this.brain.pendingSignals.slice(batch.length);
        this.swipesSinceFlush = 0;
        this.retryAttempt = 0;
        this.persistBrain();
        this.emit();
        return true;
      }
      this.scheduleRetry();
      return false;
    } catch {
      this.scheduleRetry();
      return false;
    } finally {
      if (!useBeacon) this.flushInFlight = false;
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer || this.brain.pendingSignals.length === 0) return;
    const delayMs = Math.min(60_000, 2000 * Math.pow(2, this.retryAttempt));
    this.retryAttempt = Math.min(this.retryAttempt + 1, 6);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flushSignals(false);
    }, delayMs);
  }

  private applyLocalSignalReaction(clip: ClipItem, ev: ClipSignalEvent, fromIndex: number): void {
    const nowMs = this.now();
    const d = computeSignalDeltas(ev);

    this.updateScore('creatorScores', clip.creator_id, d.creatorDelta, d.isInstantSkip, nowMs);
    this.updateScore('categoryScores', clip.category, d.categoryDelta, false, nowMs);

    if (ev.not_interested) {
      this.brain.sessionCreatorCooldowns[clip.creator_id] = fromIndex + NOT_INTERESTED_COOLDOWN_SWIPES;
      this.brain.suppressedTrackIds[clip.track_id] = nowMs + TRACK_SUPPRESS_MS;
      this.purgeUpcoming(fromIndex + 1, clip.creator_id, clip.track_id);
    } else if (d.isInstantSkip) {
      // Case A — Instant Skip: block creator for next 30 swipes + suppress track 14 days + purge queue[>fromIndex+1]
      this.brain.sessionCreatorCooldowns[clip.creator_id] = fromIndex + 30;
      this.brain.suppressedTrackIds[clip.track_id] = nowMs + TRACK_SUPPRESS_MS;
      this.purgeUpcoming(fromIndex + 1, clip.creator_id, clip.track_id);
    } else if (d.isEarlyDrop) {
      // Case B — Early Drop
      this.brain.sessionCreatorCooldowns[clip.creator_id] = Math.max(
        this.brain.sessionCreatorCooldowns[clip.creator_id] || 0,
        fromIndex + 10
      );
    } else if (d.isSolidWatch) {
      // Case C — Solid Watch
      this.brain.sessionCreatorCooldowns[clip.creator_id] = Math.max(
        this.brain.sessionCreatorCooldowns[clip.creator_id] || 0,
        fromIndex + 5
      );
    }

    this.persistBrain();
  }

  /**
   * Purges upcoming unseen clips matching `creatorId` or `trackId` strictly after `preserveUpToIndex`
   * (leaving `currentIndex + 1` untouched if already pre-rendered/snapping for zero visual glitch).
   */
  private purgeUpcoming(preserveUpToIndex: number, creatorId: string, trackId: string): void {
    const keep: ClipItem[] = [];
    const nextIds = new Set<string>();
    for (let i = 0; i < this.queue.length; i += 1) {
      const item = this.queue[i];
      if (i <= preserveUpToIndex || (item.creator_id !== creatorId && item.track_id !== trackId)) {
        keep.push(item);
        nextIds.add(item.clip_id);
      }
    }
    this.queue = keep;
    this.queuedIdSet = nextIds;
  }

  /**
   * Dynamic Next-Part Injection: splices `Part k+1` at `anchorIndex + 3` (or `+4` if creator spacing requires),
   * never immediately at `currentIndex + 1`.
   */
  public async maybeInjectNextPart(clip: ClipItem, anchorIndex: number): Promise<boolean> {
    if (!clip.has_next_part || !clip.next_part_clip_id) return false;
    const nextId = clip.next_part_clip_id;
    const nowMs = this.now();
    if (this.isTrackSuppressed(clip.track_id, nowMs)) return false;
    if (this.brain.seenClipIds.includes(nextId)) return false;
    if (this.queuedIdSet.has(nextId)) return false;
    if (this.pendingPartInjections.has(nextId)) return false;

    this.pendingPartInjections.add(nextId);
    try {
      const nextClip = await this.deps.fetchClipById(nextId, this.userId, this.accessToken);
      if (!nextClip || !nextClip.clip_id) return false;
      if (this.queuedIdSet.has(nextClip.clip_id) || this.brain.seenClipIds.includes(nextClip.clip_id)) {
        return false;
      }
      if (this.isTrackSuppressed(nextClip.track_id, this.now())) return false;

      // Target splice slot: anchorIndex + 3 (leaving at least 2 clips in between), or +4/+5 if needed for creator spacing
      const minIdx = Math.max(this.currentIndex + 3, anchorIndex + 3);
      let targetIdx = Math.min(this.queue.length, minIdx);
      for (let probe = minIdx; probe <= Math.min(this.queue.length, minIdx + 4); probe += 1) {
        const prev = this.queue[probe - 1];
        const prev2 = this.queue[probe - 2];
        const next = this.queue[probe];
        const creatorConflict =
          (prev && prev.creator_id === nextClip.creator_id) ||
          (prev2 && prev2.creator_id === nextClip.creator_id) ||
          (next && next.creator_id === nextClip.creator_id);
        if (!creatorConflict) {
          targetIdx = probe;
          break;
        }
      }

      const injected: ClipItem = { ...nextClip, rank_bucket: 'continuation' };
      const nextQueue = [...this.queue];
      nextQueue.splice(targetIdx, 0, injected);
      this.queue = nextQueue;
      this.queuedIdSet.add(injected.clip_id);
      this.lastInjectedPartClipId = injected.clip_id;
      this.emit();
      return true;
    } catch {
      return false;
    } finally {
      this.pendingPartInjections.delete(nextId);
    }
  }

  public onSwipeTo(targetIndex: number, explicitStats?: { watchMs?: number; loopCount?: number }): void {
    const clampedTarget = Math.max(0, Math.min(this.queue.length - 1, targetIndex));
    if (clampedTarget === this.currentIndex && !explicitStats) return;

    const fromIndex = this.currentIndex;
    const prevClip = this.queue[fromIndex] || null;
    const nextClip = this.queue[clampedTarget] || null;

    if (prevClip && clampedTarget !== fromIndex) {
      const watchMs = explicitStats?.watchMs ?? this.getCurrentWatchMs();
      const loopCount = explicitStats?.loopCount ?? this.activeLoopCount;
      const durationMs = Math.max(1000, prevClip.duration_ms || 45_000);
      const watchPct = (watchMs / durationMs) * 100;

      const ev: ClipSignalEvent = {
        clip_id: prevClip.clip_id,
        track_id: prevClip.track_id,
        creator_id: prevClip.creator_id,
        category: prevClip.category,
        part_number: prevClip.part_number,
        duration_ms: durationMs,
        watch_ms: Math.round(watchMs),
        watch_pct: Number(watchPct.toFixed(2)),
        loop_count: loopCount,
        ...this.activeActions,
      };

      this.enqueueSignal(ev);
      this.applyLocalSignalReaction(prevClip, ev, fromIndex);

      const d = computeSignalDeltas(ev);
      const shouldInjectPart =
        !d.isInstantSkip &&
        !ev.not_interested &&
        (d.isCompleted || loopCount >= 1 || Boolean(ev.liked || ev.saved || ev.shared));
      if (shouldInjectPart) {
        void this.maybeInjectNextPart(prevClip, fromIndex);
      }

      this.totalSwipes += 1;
      this.swipesSinceFlush += 1;
      if (this.swipesSinceFlush >= this.flushSwipeThreshold) {
        void this.flushSignals(false);
      }
    }

    // Recompute clamped target after potential live purge (only removes indices > fromIndex + 1)
    const safeTarget = Math.max(0, Math.min(this.queue.length - 1, clampedTarget));
    this.currentIndex = safeTarget;

    const activeNow = this.queue[safeTarget] || nextClip;
    if (activeNow) {
      this.markSeen(activeNow.clip_id);
      this.startWatchTimer(activeNow.clip_id);
      this.persistBrain();
    }

    this.emit();
    this.maybePrefetch();
  }

  public maybePrefetch(): void {
    if (this.isFetching || this.queue.length === 0) return;
    if (this.currentIndex >= this.queue.length - this.prefetchThreshold) {
      void this.fetchMore();
    }
  }

  public async fetchMore(): Promise<number> {
    if (this.isFetching) return 0;
    const gen = this.fetchGeneration;
    this.isFetching = true;
    this.emit();
    try {
      const incoming = await this.deps.fetchFeed({
        tab: this.tab,
        category: this.categoryFilter,
        contentLanguage: this.contentLanguage,
        excludeClipIds: this.getExcludeIdsForRequest(),
        cooldownCreatorIds: this.getActiveCooldownCreators(this.queue.length),
        followedCreatorIds: this.followedCreatorIds,
        limit: this.pageLimit,
        userId: this.userId,
        accessToken: this.accessToken,
      });
      if (gen !== this.fetchGeneration) return 0;

      const nowMs = this.now();
      const filtered = incoming.filter((c) => {
        if (!c || !c.clip_id) return false;
        if (this.queuedIdSet.has(c.clip_id)) return false;
        if (!c.is_recycled && this.isTrackSuppressed(c.track_id, nowMs)) return false;
        return true;
      });

      const candidates = filtered.length > 0 ? filtered : incoming.filter((c) => c && c.clip_id && !this.queuedIdSet.has(c.clip_id));
      if (!candidates.length) return 0;

      const tail = this.queue.slice(-6);
      const spaced = enforceDiversityAndSpacing(tail, candidates, {
        explicitCategoryFilter: this.categoryFilter,
        sessionCreatorCooldowns: this.brain.sessionCreatorCooldowns,
        creatorScores: this.brain.creatorScores,
        categoryScores: this.brain.categoryScores,
        baseSlotIndex: this.queue.length,
        nowMs,
      });

      this.queue = [...this.queue, ...spaced];
      for (const item of spaced) {
        this.queuedIdSet.add(item.clip_id);
      }
      return spaced.length;
    } catch {
      return 0;
    } finally {
      if (gen === this.fetchGeneration) {
        this.isFetching = false;
        this.emit();
      }
    }
  }
}
