/**
 * Taffarus Phase 2 — Supabase Realtime Subscription Multiplexer, Presence & Cross-Tab Sync
 *
 * Guarantees:
 *  - ZERO polling intervals (`setInterval`) while Realtime is connected.
 *  - Reference-counted channel sharing (`track:counters:{trackId}`) with 5-second grace
 *    unsubscription so rapid navigation never churns WebSocket channels.
 *  - Deduplicated live presence (`track:presence:{trackId}`) joined only while actively
 *    viewing/playing a track.
 *  - Exponential backoff (`1s -> 2s -> 4s -> 8s -> 16s -> max 30s`) on disconnect, plus
 *    single batched counter reconciliation on reconnect.
 *  - Instant `<5ms` cross-tab sync via `BroadcastChannel('taffarus_social_sync')`.
 */

import { useEffect } from 'react';
import { REALTIME_CHANNELS } from '../../shared/telemetry';
import {
  RealtimeSocialStore,
  TrackMetricsPatch,
  TrackRowCounterInput,
  realtimeSocialStore,
} from '../store/realtimeSocialStore';

export const SOCIAL_BROADCAST_CHANNEL_NAME = 'taffarus_social_sync';
export const DEFAULT_UNSUBSCRIBE_GRACE_MS = 5_000;
export const BASE_RECONNECT_BACKOFF_MS = 1_000;
export const MAX_RECONNECT_BACKOFF_MS = 30_000;

const VISITOR_ID_STORAGE_KEY = 'taffarus_visitor_id_v1';

export type CrossTabSocialPayload =
  | {
      type: 'like_sync';
      trackId: string;
      liked: boolean;
      likesCount: number;
      versionTimestamp: number;
    }
  | {
      type: 'save_sync';
      trackId: string;
      saved: boolean;
      collectionName: string | null;
      savesCount: number;
      versionTimestamp: number;
    }
  | {
      type: 'follow_sync';
      creatorId: string;
      following: boolean;
      followersCount: number;
      versionTimestamp: number;
    }
  | {
      type: 'share_sync';
      trackId: string;
      sharesCount: number;
      versionTimestamp: number;
    }
  | {
      type: 'metrics_patch';
      trackId: string;
      patch: TrackMetricsPatch;
      versionTimestamp: number;
    };

export type CrossTabSocialMessage = CrossTabSocialPayload & {
  senderTabId: string;
};

export interface RealtimeChannelLike {
  on: (type: string, filter: any, callback: (payload: any) => void) => RealtimeChannelLike;
  subscribe: (callback?: (status: string, err?: any) => void) => RealtimeChannelLike;
  unsubscribe?: () => Promise<any> | any;
  track?: (payload: Record<string, unknown>) => Promise<any> | any;
  untrack?: () => Promise<any> | any;
  presenceState?: () => Record<string, Array<Record<string, unknown>>>;
}

export interface RealtimeSupabaseLike {
  channel: (name: string, opts?: Record<string, unknown>) => RealtimeChannelLike;
  removeChannel: (channel: RealtimeChannelLike) => Promise<any> | any;
  from: (table: string) => any;
}

export interface BroadcastChannelLike {
  postMessage: (msg: unknown) => void;
  close: () => void;
  onmessage: ((event: any) => void) | null;
}

interface CounterChannelEntry {
  trackId: string;
  channelName: string;
  refCount: number;
  attaching: boolean;
  channel: RealtimeChannelLike | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  backoffAttempt: number;
  wasDisconnected: boolean;
}

interface PresenceChannelEntry {
  trackId: string;
  channelName: string;
  refCount: number;
  attaching: boolean;
  channel: RealtimeChannelLike | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
}

export function computeReconnectBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(MAX_RECONNECT_BACKOFF_MS, BASE_RECONNECT_BACKOFF_MS * Math.pow(2, safeAttempt));
}

export function countDeduplicatedPresenceVisitors(
  state: Record<string, Array<Record<string, unknown>>> | null | undefined
): number {
  if (!state || typeof state !== 'object') return 0;
  const uniqueVisitors = new Set<string>();
  for (const [presenceKey, metas] of Object.entries(state)) {
    if (!Array.isArray(metas) || metas.length === 0) {
      if (presenceKey) uniqueVisitors.add(presenceKey);
      continue;
    }
    for (const meta of metas) {
      const vid =
        typeof meta?.visitor_id === 'string' && meta.visitor_id.trim()
          ? meta.visitor_id.trim()
          : presenceKey;
      if (vid) uniqueVisitors.add(vid);
    }
  }
  return uniqueVisitors.size;
}

function generateId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

let cachedVisitorId: string | null = null;

export function getOrCreateVisitorId(): string {
  if (cachedVisitorId) return cachedVisitorId;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(VISITOR_ID_STORAGE_KEY);
      if (existing && existing.trim()) {
        cachedVisitorId = existing.trim();
        return cachedVisitorId;
      }
      const created = generateId('vis');
      window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, created);
      cachedVisitorId = created;
      return created;
    }
  } catch {
    // Private mode / non-DOM runtime
  }
  cachedVisitorId = generateId('vis');
  return cachedVisitorId;
}

export function getVisitorShortRef(): string {
  const full = getOrCreateVisitorId().replace(/^vis_/, '');
  return full.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'guest';
}

export interface RealtimeHubOptions {
  store?: RealtimeSocialStore;
  client?: RealtimeSupabaseLike | null;
  graceMs?: number;
  createBroadcastChannel?: (name: string) => BroadcastChannelLike | null;
  tabId?: string;
}

export class RealtimeHub {
  private readonly store: RealtimeSocialStore;
  private readonly graceMs: number;
  private readonly tabId: string;
  private readonly counterChannels = new Map<string, CounterChannelEntry>();
  private readonly presenceChannels = new Map<string, PresenceChannelEntry>();

  private injectedClient: RealtimeSupabaseLike | null;
  private resolvedClientPromise: Promise<RealtimeSupabaseLike | null> | null = null;
  private broadcastChannel: BroadcastChannelLike | null = null;
  private onlineListenerBound = false;
  private reconcileTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: RealtimeHubOptions = {}) {
    this.store = opts.store ?? realtimeSocialStore;
    this.injectedClient = opts.client ?? null;
    this.graceMs = opts.graceMs ?? DEFAULT_UNSUBSCRIBE_GRACE_MS;
    this.tabId = opts.tabId ?? generateId('tab');
    this.initBroadcastChannel(opts.createBroadcastChannel);
    this.bindOnlineListener();
  }

  private initBroadcastChannel(
    factory?: (name: string) => BroadcastChannelLike | null
  ): void {
    try {
      if (factory) {
        this.broadcastChannel = factory(SOCIAL_BROADCAST_CHANNEL_NAME);
      } else if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
        this.broadcastChannel = new BroadcastChannel(SOCIAL_BROADCAST_CHANNEL_NAME);
      }
      if (this.broadcastChannel) {
        this.broadcastChannel.onmessage = (event) => {
          this.handleIncomingBroadcast(event?.data);
        };
      }
    } catch {
      this.broadcastChannel = null;
    }
  }

  private bindOnlineListener(): void {
    if (this.onlineListenerBound) return;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    this.onlineListenerBound = true;
    window.addEventListener('online', () => {
      void this.reconcileActiveTrackCounters();
    });
  }

  private async getClient(): Promise<RealtimeSupabaseLike | null> {
    if (this.injectedClient) return this.injectedClient;
    if (!this.resolvedClientPromise) {
      this.resolvedClientPromise = import('./supabaseClient')
        .then((m) => (m?.supabase as unknown as RealtimeSupabaseLike) ?? null)
        .catch(() => null);
    }
    return this.resolvedClientPromise;
  }

  // --------------------------------------------------------------------------
  // CROSS-TAB BROADCAST SYNC (<5ms)
  // --------------------------------------------------------------------------

  broadcast(message: CrossTabSocialPayload): void {
    if (!this.broadcastChannel) return;
    try {
      this.broadcastChannel.postMessage({
        ...message,
        senderTabId: this.tabId,
      });
    } catch {
      // Ignore closed channel errors
    }
  }

  private handleIncomingBroadcast(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as CrossTabSocialMessage;
    if (!msg.type || msg.senderTabId === this.tabId) return;

    if (msg.type === 'like_sync') {
      this.store.setTrackLikeState(msg.trackId, msg.liked, {
        authoritativeCount: msg.likesCount,
        versionTimestamp: msg.versionTimestamp,
      });
    } else if (msg.type === 'save_sync') {
      this.store.setTrackSaveState(msg.trackId, msg.saved, msg.collectionName ?? 'Saved', {
        authoritativeCount: msg.savesCount,
        versionTimestamp: msg.versionTimestamp,
      });
    } else if (msg.type === 'follow_sync') {
      this.store.setCreatorFollowState(msg.creatorId, msg.following, {
        authoritativeCount: msg.followersCount,
        versionTimestamp: msg.versionTimestamp,
      });
    } else if (msg.type === 'share_sync') {
      this.store.setTrackShareCount(msg.trackId, {
        authoritativeCount: msg.sharesCount,
        versionTimestamp: msg.versionTimestamp,
      });
    } else if (msg.type === 'metrics_patch') {
      this.store.mergeTrackMetrics(msg.trackId, msg.patch, msg.versionTimestamp, { force: false });
    }
  }

  // --------------------------------------------------------------------------
  // REFERENCE-COUNTED TRACK COUNTER CHANNEL (`track:counters:{trackId}`)
  // --------------------------------------------------------------------------

  subscribeTrackCounters(trackId: string): () => void {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return () => {};

    let entry = this.counterChannels.get(cleanId);
    if (!entry) {
      entry = {
        trackId: cleanId,
        channelName: REALTIME_CHANNELS.trackCounters(cleanId),
        refCount: 0,
        attaching: false,
        channel: null,
        graceTimer: null,
        reconnectTimer: null,
        backoffAttempt: 0,
        wasDisconnected: false,
      };
      this.counterChannels.set(cleanId, entry);
    }

    if (entry.graceTimer) {
      clearTimeout(entry.graceTimer);
      entry.graceTimer = null;
    }

    entry.refCount += 1;
    if (!entry.channel && !entry.attaching && !entry.reconnectTimer) {
      entry.attaching = true;
      void this.attachCounterChannel(entry);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.counterChannels.get(cleanId);
      if (!current) return;
      current.refCount = Math.max(0, current.refCount - 1);
      if (current.refCount === 0 && !current.graceTimer) {
        current.graceTimer = setTimeout(() => {
          current.graceTimer = null;
          if (current.refCount === 0) {
            void this.teardownCounterChannel(current);
          }
        }, this.graceMs);
      }
    };
  }

  private async attachCounterChannel(entry: CounterChannelEntry): Promise<void> {
    try {
      if (entry.refCount <= 0) return;
      const client = await this.getClient();
      if (!client || entry.refCount <= 0 || entry.channel) return;

    const ch = client
      .channel(entry.channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tracks',
          filter: `id=eq.${entry.trackId}`,
        },
        (payload: { new?: TrackRowCounterInput }) => {
          if (payload?.new?.id) {
            const updated = this.store.mergeTrackRow(payload.new, { isRealtime: true });
            this.broadcast({
              type: 'metrics_patch',
              trackId: entry.trackId,
              patch: {
                views: updated.views,
                likes: updated.likes,
                saves: updated.saves,
                shares: updated.shares,
                comments: updated.comments,
                watchSeconds: updated.watchSeconds,
              },
              versionTimestamp: updated.versionTimestamp,
            });
          }
        }
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          const needsReconcile = entry.wasDisconnected;
          entry.backoffAttempt = 0;
          entry.wasDisconnected = false;
          if (needsReconcile) {
            this.scheduleBatchedReconcile();
          }
        } else if (
          (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') &&
          entry.refCount > 0
        ) {
          entry.wasDisconnected = true;
          this.scheduleCounterReconnect(entry);
        }
      });

    entry.channel = ch;
    } finally {
      entry.attaching = false;
    }
  }

  private scheduleCounterReconnect(entry: CounterChannelEntry): void {
    if (entry.reconnectTimer || entry.refCount <= 0) return;
    const delayMs = computeReconnectBackoffMs(entry.backoffAttempt);
    entry.backoffAttempt += 1;

    const oldChannel = entry.channel;
    entry.channel = null;
    if (oldChannel) {
      void this.getClient().then((client) => client?.removeChannel(oldChannel));
    }

    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null;
      if (entry.refCount > 0 && !entry.channel && !entry.attaching) {
        entry.attaching = true;
        void this.attachCounterChannel(entry);
      }
    }, delayMs);
  }

  private async teardownCounterChannel(entry: CounterChannelEntry): Promise<void> {
    if (entry.graceTimer) {
      clearTimeout(entry.graceTimer);
      entry.graceTimer = null;
    }
    if (entry.reconnectTimer) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    const ch = entry.channel;
    entry.channel = null;
    this.counterChannels.delete(entry.trackId);
    if (ch) {
      const client = await this.getClient();
      if (client) {
        await Promise.resolve(client.removeChannel(ch)).catch(() => {});
      }
    }
  }

  private scheduleBatchedReconcile(): void {
    if (this.reconcileTimer) return;
    this.reconcileTimer = setTimeout(() => {
      this.reconcileTimer = null;
      void this.reconcileActiveTrackCounters();
    }, 150);
  }

  /**
   * Reconciles all active watched track counters in ONE batched query on reconnect.
   */
  async reconcileActiveTrackCounters(): Promise<number> {
    const activeIds = Array.from(this.counterChannels.values())
      .filter((e) => e.refCount > 0)
      .map((e) => e.trackId);
    if (activeIds.length === 0) return 0;

    const client = await this.getClient();
    if (!client) return 0;

    try {
      const { data, error } = await client
        .from('tracks')
        .select(
          'id,views_count,likes_count,saves_count,shares_count,comments_count,watch_time_seconds,last_activity_at'
        )
        .in('id', activeIds);

      if (error || !Array.isArray(data)) return 0;
      const nowTs = Date.now();
      for (const row of data as TrackRowCounterInput[]) {
        if (row?.id) {
          this.store.mergeTrackRow(row, { isRealtime: true, versionTimestamp: nowTs });
        }
      }
      return data.length;
    } catch {
      return 0;
    }
  }

  // --------------------------------------------------------------------------
  // PRESENCE CHANNEL (`track:presence:{trackId}`)
  // --------------------------------------------------------------------------

  joinTrackPresence(trackId: string, visitorId: string = getOrCreateVisitorId()): () => void {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return () => {};

    let entry = this.presenceChannels.get(cleanId);
    if (!entry) {
      entry = {
        trackId: cleanId,
        channelName: REALTIME_CHANNELS.trackPresence(cleanId),
        refCount: 0,
        attaching: false,
        channel: null,
        graceTimer: null,
      };
      this.presenceChannels.set(cleanId, entry);
    }

    if (entry.graceTimer) {
      clearTimeout(entry.graceTimer);
      entry.graceTimer = null;
    }

    entry.refCount += 1;
    if (!entry.channel && !entry.attaching) {
      entry.attaching = true;
      void this.attachPresenceChannel(entry, visitorId);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.presenceChannels.get(cleanId);
      if (!current) return;
      current.refCount = Math.max(0, current.refCount - 1);
      if (current.refCount === 0 && !current.graceTimer) {
        current.graceTimer = setTimeout(() => {
          current.graceTimer = null;
          if (current.refCount === 0) {
            void this.teardownPresenceChannel(current);
          }
        }, Math.min(this.graceMs, 1500));
      }
    };
  }

  private async attachPresenceChannel(entry: PresenceChannelEntry, visitorId: string): Promise<void> {
    try {
      if (entry.refCount <= 0) return;
      const client = await this.getClient();
      if (!client || entry.refCount <= 0 || entry.channel) return;

      const ch = client.channel(entry.channelName, {
        config: { presence: { key: visitorId } },
      });

      const syncCount = () => {
        const state = typeof ch.presenceState === 'function' ? ch.presenceState() : {};
        const count = countDeduplicatedPresenceVisitors(state);
        this.store.setConcurrentListeners(entry.trackId, count);
      };

      ch.on('presence', { event: 'sync' }, syncCount)
        .on('presence', { event: 'join' }, syncCount)
        .on('presence', { event: 'leave' }, syncCount)
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED' && typeof ch.track === 'function') {
            void Promise.resolve(
              ch.track({
                visitor_id: visitorId,
                joined_at: new Date().toISOString(),
              })
            ).catch(() => {});
          }
        });

      entry.channel = ch;
    } finally {
      entry.attaching = false;
    }
  }

  private async teardownPresenceChannel(entry: PresenceChannelEntry): Promise<void> {
    if (entry.graceTimer) {
      clearTimeout(entry.graceTimer);
      entry.graceTimer = null;
    }
    const ch = entry.channel;
    entry.channel = null;
    this.presenceChannels.delete(entry.trackId);
    this.store.setConcurrentListeners(entry.trackId, 0);
    if (ch) {
      if (typeof ch.untrack === 'function') {
        await Promise.resolve(ch.untrack()).catch(() => {});
      }
      const client = await this.getClient();
      if (client) {
        await Promise.resolve(client.removeChannel(ch)).catch(() => {});
      }
    }
  }

  getActiveCounterChannelCount(): number {
    return this.counterChannels.size;
  }

  getCounterRefCount(trackId: string): number {
    return this.counterChannels.get(trackId)?.refCount ?? 0;
  }

  async destroy(): Promise<void> {
    if (this.reconcileTimer) {
      clearTimeout(this.reconcileTimer);
      this.reconcileTimer = null;
    }
    await Promise.all([
      ...Array.from(this.counterChannels.values()).map((e) => this.teardownCounterChannel(e)),
      ...Array.from(this.presenceChannels.values()).map((e) => this.teardownPresenceChannel(e)),
    ]);
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // ignore
      }
      this.broadcastChannel = null;
    }
  }
}

export const realtimeHub = new RealtimeHub();

// ============================================================================
// REACT LIFECYCLE HOOKS
// ============================================================================

export function useTrackRealtimeCounters(trackId?: string | null): void {
  useEffect(() => {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return;
    return realtimeHub.subscribeTrackCounters(cleanId);
  }, [trackId]);
}

export function useTrackPresence(trackId?: string | null, active: boolean = true): void {
  useEffect(() => {
    const cleanId = String(trackId || '').trim();
    if (!cleanId || !active) return;
    return realtimeHub.joinTrackPresence(cleanId);
  }, [trackId, active]);
}
