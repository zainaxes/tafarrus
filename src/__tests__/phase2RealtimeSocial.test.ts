import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  RealtimeSocialStore,
  formatCompactCount,
} from '../store/realtimeSocialStore';
import {
  RealtimeHub,
  computeReconnectBackoffMs,
  countDeduplicatedPresenceVisitors,
  type BroadcastChannelLike,
  type RealtimeChannelLike,
  type RealtimeSupabaseLike,
} from '../services/realtimeHub';
import {
  EngagementClient,
  OFFLINE_MUTATIONS_KEY,
  type EngagementSession,
} from '../services/engagementClient';
import type { StorageLike } from '../utils/pendingAuthIntent';

// ============================================================================
// TEST HARNESS UTILITIES
// ============================================================================

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.map.entries());
  }
}

class MockBroadcastBus {
  private peers = new Set<MockBroadcastChannel>();
  createChannel(): BroadcastChannelLike {
    const ch = new MockBroadcastChannel(this);
    this.peers.add(ch);
    return ch;
  }
  dispatch(sender: MockBroadcastChannel, msg: unknown): void {
    for (const peer of this.peers) {
      if (peer !== sender && peer.onmessage) {
        peer.onmessage({ data: structuredClone(msg) });
      }
    }
  }
  remove(ch: MockBroadcastChannel): void {
    this.peers.delete(ch);
  }
}

class MockBroadcastChannel implements BroadcastChannelLike {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor(private readonly bus: MockBroadcastBus) {}
  postMessage(msg: unknown): void {
    this.bus.dispatch(this, msg);
  }
  close(): void {
    this.bus.remove(this);
  }
}

interface MockChannelRecord {
  name: string;
  handlers: Array<{ type: string; filter: any; cb: (payload: any) => void }>;
  subscribeCb?: (status: string, err?: any) => void;
  presenceStateData: Record<string, Array<Record<string, unknown>>>;
  trackedPayloads: Array<Record<string, unknown>>;
  removed: boolean;
}

function createMockSupabase(reconcileRows: Array<Record<string, any>> = []) {
  const channels: MockChannelRecord[] = [];
  const reconcileQueries: string[][] = [];

  const client: RealtimeSupabaseLike = {
    channel(name: string) {
      const rec: MockChannelRecord = {
        name,
        handlers: [],
        presenceStateData: {},
        trackedPayloads: [],
        removed: false,
      };
      channels.push(rec);

      const ch: RealtimeChannelLike = {
        on(type, filter, cb) {
          rec.handlers.push({ type, filter, cb });
          return ch;
        },
        subscribe(cb) {
          rec.subscribeCb = cb;
          if (cb) cb('SUBSCRIBED');
          return ch;
        },
        async track(payload) {
          rec.trackedPayloads.push(payload);
        },
        async untrack() {},
        presenceState() {
          return rec.presenceStateData;
        },
      };
      return ch;
    },
    async removeChannel(ch: RealtimeChannelLike) {
      const idx = channels.findIndex((c) => !c.removed);
      if (idx !== -1) channels[idx].removed = true;
      void ch;
    },
    from(table: string) {
      assert.equal(table, 'tracks');
      return {
        select() {
          return {
            async in(_col: string, ids: string[]) {
              reconcileQueries.push([...ids]);
              const data = reconcileRows.filter((r) => ids.includes(r.id));
              return { data, error: null };
            },
          };
        },
      };
    },
  };

  return { client, channels, reconcileQueries };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================================
// PHASE 2 ACCEPTANCE TESTS
// ============================================================================

describe('Phase 2 — Normalized Real-Time Social Store (Isolation & Version Guard)', () => {
  it('Criterion #4: updating trackA triggers ZERO re-render notifications on sibling trackB', () => {
    const store = new RealtimeSocialStore();
    let trackAFires = 0;
    let trackBFires = 0;
    let trackALikeFires = 0;
    let trackBLikeFires = 0;

    const unsubA = store.subscribeTrackMetrics('track-a', () => {
      trackAFires += 1;
    });
    const unsubB = store.subscribeTrackMetrics('track-b', () => {
      trackBFires += 1;
    });
    const unsubLikeA = store.subscribeTrackLike('track-a', () => {
      trackALikeFires += 1;
    });
    const unsubLikeB = store.subscribeTrackLike('track-b', () => {
      trackBLikeFires += 1;
    });

    store.mergeTrackMetrics('track-a', { views: 150, likes: 12 }, 1000);
    store.setTrackLikeState('track-a', true, { delta: 1, versionTimestamp: 2000 });
    store.setTrackSaveState('track-a', true, 'Favorites', { delta: 1, versionTimestamp: 3000 });
    store.setConcurrentListeners('track-a', 9);

    assert.ok(trackAFires >= 3, 'trackA metric subscriber should fire');
    assert.equal(trackBFires, 0, 'sibling trackB metric subscriber MUST fire 0 times');
    assert.equal(trackALikeFires, 1, 'trackA like subscriber should fire once');
    assert.equal(trackBLikeFires, 0, 'sibling trackB like subscriber MUST fire 0 times');
    assert.equal(store.getTrackMetrics('track-a').likes, 13);
    assert.equal(store.getTrackMetrics('track-b').likes, 0);

    unsubA();
    unsubB();
    unsubLikeA();
    unsubLikeB();
  });

  it('rejects stale feed snapshots after a newer Realtime counter update', () => {
    const store = new RealtimeSocialStore();
    // Newer realtime update at t=5000
    store.mergeTrackRow(
      {
        id: 'track-1',
        views_count: 520,
        likes_count: 42,
        saves_count: 11,
        shares_count: 7,
      },
      { isRealtime: true, versionTimestamp: 5000 }
    );

    // Older cached feed response at t=4000 must NOT regress counts
    store.mergeTrackRow(
      {
        id: 'track-1',
        views_count: 500,
        likes_count: 40,
        saves_count: 10,
        shares_count: 5,
      },
      { isRealtime: false, versionTimestamp: 4000 }
    );

    const metrics = store.getTrackMetrics('track-1');
    assert.equal(metrics.views, 520);
    assert.equal(metrics.likes, 42);
    assert.equal(metrics.saves, 11);
    assert.equal(metrics.shares, 7);
  });

  it('formats compact counts accurately and never allows negative counts', () => {
    assert.equal(formatCompactCount(0), '0');
    assert.equal(formatCompactCount(999), '999');
    assert.equal(formatCompactCount(1200), '1.2K');
    assert.equal(formatCompactCount(10000), '10K');
    assert.equal(formatCompactCount(4_800_000), '4.8M');
    assert.equal(formatCompactCount(-50), '0');

    const store = new RealtimeSocialStore();
    store.setTrackLikeState('track-zero', false, { delta: -10 });
    assert.equal(store.getTrackMetrics('track-zero').likes, 0);
  });
});

describe('Phase 2 — Realtime Multiplexer, Presence, Backoff & Cross-Tab Sync', () => {
  it('Criterion #1: Like/Save/Follow in Tab A updates Tab B in <500ms without page refresh', async () => {
    const bus = new MockBroadcastBus();
    const storeA = new RealtimeSocialStore();
    const storeB = new RealtimeSocialStore();

    storeA.mergeTrackMetrics('track-sync', { likes: 10, saves: 3 }, 100);
    storeB.mergeTrackMetrics('track-sync', { likes: 10, saves: 3 }, 100);
    storeA.setCreatorFollowState('creator-7', false, { authoritativeCount: 25, versionTimestamp: 100 });
    storeB.setCreatorFollowState('creator-7', false, { authoritativeCount: 25, versionTimestamp: 100 });

    const hubA = new RealtimeHub({
      store: storeA,
      createBroadcastChannel: () => bus.createChannel(),
      tabId: 'tab-a',
    });
    const hubB = new RealtimeHub({
      store: storeB,
      createBroadcastChannel: () => bus.createChannel(),
      tabId: 'tab-b',
    });

    const mockFetch: typeof fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/engage/like')) {
        return new Response(
          JSON.stringify({ ok: true, track_id: 'track-sync', liked: true, likes_count: 11 }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/engage/save')) {
        return new Response(
          JSON.stringify({
            ok: true,
            track_id: 'track-sync',
            saved: true,
            saves_count: 4,
            collection_name: 'Saved',
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/engage/follow')) {
        return new Response(
          JSON.stringify({ ok: true, creator_id: 'creator-7', following: true, followers_count: 26 }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }) as typeof fetch;

    const session: EngagementSession = { accessToken: 'tok-1', userId: 'user-1' };
    const clientA = new EngagementClient({
      store: storeA,
      hub: hubA,
      fetchImpl: mockFetch,
      apiBaseUrl: 'https://api.taffarus.com',
      getSession: async () => session,
      isOnline: () => true,
      localStorage: new MemoryStorage(),
      sessionStorage: new MemoryStorage(),
      idbStore: null,
    });

    const t0 = Date.now();
    await clientA.toggleLike('track-sync');
    await clientA.toggleSave('track-sync');
    await clientA.toggleFollow('creator-7');
    const elapsedMs = Date.now() - t0;

    assert.ok(elapsedMs < 500, `Cross-tab sync should complete in <500ms (got ${elapsedMs}ms)`);
    assert.equal(storeB.isTrackLiked('track-sync'), true);
    assert.equal(storeB.getTrackMetrics('track-sync').likes, 11);
    assert.equal(storeB.getTrackSaved('track-sync').saved, true);
    assert.equal(storeB.getTrackMetrics('track-sync').saves, 4);
    assert.equal(storeB.getCreatorFollowSnapshot('creator-7').following, true);
    assert.equal(storeB.getCreatorFollowSnapshot('creator-7').followersCount, 26);

    await hubA.destroy();
    await hubB.destroy();
  });

  it('multiplexes one channel per track, honors unsubscribe grace period, deduplicates presence, and batches reconnect reconciliation', async () => {
    const store = new RealtimeSocialStore();
    const { client, channels, reconcileQueries } = createMockSupabase([
      {
        id: 'track-m1',
        views_count: 900,
        likes_count: 77,
        saves_count: 22,
        shares_count: 14,
        comments_count: 5,
        watch_time_seconds: 12000,
      },
    ]);

    const hub = new RealtimeHub({
      store,
      client,
      graceMs: 35,
      createBroadcastChannel: () => null,
    });

    // Two components subscribe to the same track -> ONLY ONE Supabase channel created
    const unsub1 = hub.subscribeTrackCounters('track-m1');
    const unsub2 = hub.subscribeTrackCounters('track-m1');
    await sleep(5);

    assert.equal(channels.length, 1);
    assert.equal(channels[0].name, 'track:counters:track-m1');
    assert.equal(hub.getCounterRefCount('track-m1'), 2);

    // Push a postgres_changes UPDATE event
    channels[0].handlers[0].cb({
      new: {
        id: 'track-m1',
        views_count: 850,
        likes_count: 70,
        saves_count: 20,
        shares_count: 12,
      },
    });
    assert.equal(store.getTrackMetrics('track-m1').views, 850);
    assert.equal(store.getTrackMetrics('track-m1').likes, 70);

    // Reconcile active counters in ONE batched query
    const reconciled = await hub.reconcileActiveTrackCounters();
    assert.equal(reconciled, 1);
    assert.equal(reconcileQueries.length, 1);
    assert.deepEqual(reconcileQueries[0], ['track-m1']);
    assert.equal(store.getTrackMetrics('track-m1').views, 900);
    assert.equal(store.getTrackMetrics('track-m1').likes, 77);

    // Unsubscribe both, then immediately re-subscribe before grace expires -> channel stays alive
    unsub1();
    unsub2();
    assert.equal(hub.getCounterRefCount('track-m1'), 0);
    await sleep(10);
    const unsub3 = hub.subscribeTrackCounters('track-m1');
    assert.equal(hub.getCounterRefCount('track-m1'), 1);
    await sleep(40);
    assert.equal(hub.getActiveCounterChannelCount(), 1, 'grace timer must be canceled on re-subscribe');

    // Now fully unsubscribe and let grace expire
    unsub3();
    await sleep(55);
    assert.equal(hub.getActiveCounterChannelCount(), 0);

    // Presence deduplication by visitor_id
    const deduped = countDeduplicatedPresenceVisitors({
      'vis-1': [
        { visitor_id: 'vis-1', joined_at: '2026-12-15T00:00:00Z' },
        { visitor_id: 'vis-1', joined_at: '2026-12-15T00:00:05Z' },
      ],
      'vis-2-tab-a': [{ visitor_id: 'vis-2' }],
      'vis-2-tab-b': [{ visitor_id: 'vis-2' }],
      'vis-3': [{ visitor_id: 'vis-3' }],
    });
    assert.equal(deduped, 3);

    // Exponential backoff progression capped at 30s
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5, 6].map((n) => computeReconnectBackoffMs(n)),
      [1000, 2000, 4000, 8000, 16000, 30000, 30000]
    );

    await hub.destroy();
  });
});

describe('Phase 2 — Optimistic Mutations, Offline Queue, 10x Rapid-Click & Guest Intent', () => {
  it('Criterion #2: offline Like & Save persist in taffarus_offline_mutations and replay ONCE in FIFO order on reconnect', async () => {
    const store = new RealtimeSocialStore();
    const hub = new RealtimeHub({ store, createBroadcastChannel: () => null });
    const local = new MemoryStorage();
    const sessionStorage = new MemoryStorage();
    let online = false;

    store.mergeTrackMetrics('track-off', { likes: 5, saves: 2 }, 100);

    const serverCalls: string[] = [];
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      serverCalls.push(url);
      if (url.endsWith('/api/engage/like')) {
        return new Response(
          JSON.stringify({ ok: true, track_id: 'track-off', liked: true, likes_count: 6 }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/engage/save')) {
        return new Response(
          JSON.stringify({
            ok: true,
            track_id: 'track-off',
            saved: true,
            saves_count: 3,
            collection_name: 'Ramadan',
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }) as typeof fetch;

    const client = new EngagementClient({
      store,
      hub,
      fetchImpl: mockFetch,
      apiBaseUrl: 'https://api.taffarus.com',
      getSession: async () => ({ accessToken: 'tok-off', userId: 'u-off' }),
      isOnline: () => online,
      localStorage: local,
      sessionStorage,
      idbStore: null,
    });

    const r1 = await client.toggleLike('track-off');
    const r2 = await client.toggleSave('track-off', 'Ramadan');
    assert.equal(r1.queuedOffline, true);
    assert.equal(r2.queuedOffline, true);
    assert.equal(serverCalls.length, 0);

    // Persisted under `taffarus_offline_mutations`
    const persistedRaw = local.getItem(OFFLINE_MUTATIONS_KEY);
    assert.ok(persistedRaw);
    const persisted = JSON.parse(persistedRaw!);
    assert.equal(persisted.length, 2);
    assert.equal(persisted[0].type, 'like');
    assert.equal(persisted[1].type, 'save');

    // Optimistic state reflected immediately while offline
    assert.equal(store.isTrackLiked('track-off'), true);
    assert.equal(store.getTrackMetrics('track-off').likes, 6);
    assert.equal(store.getTrackSaved('track-off').saved, true);
    assert.equal(store.getTrackMetrics('track-off').saves, 3);

    // Reconnect and replay once
    online = true;
    const replayed = await client.flushOfflineMutationQueue();
    assert.equal(replayed, 2);
    assert.deepEqual(serverCalls, [
      'https://api.taffarus.com/api/engage/like',
      'https://api.taffarus.com/api/engage/save',
    ]);
    assert.equal(local.getItem(OFFLINE_MUTATIONS_KEY), null);

    // Second flush is a clean no-op
    const replayedAgain = await client.flushOfflineMutationQueue();
    assert.equal(replayedAgain, 0);
    assert.equal(serverCalls.length, 2);

    await hub.destroy();
  });

  it('Criterion #3: rapidly clicking Like 10 times (and 9 times) never produces negative counts or desyncs from Postgres', async () => {
    // Simulate authoritative Postgres table state
    let dbLiked = false;
    let dbLikesCount = 0;
    let minObservedClientCount = Infinity;

    const store = new RealtimeSocialStore();
    store.mergeTrackMetrics('track-rapid', { likes: 0 }, 100);
    store.subscribeTrackMetrics('track-rapid', () => {
      const current = store.getTrackMetrics('track-rapid').likes;
      if (current < minObservedClientCount) minObservedClientCount = current;
    });

    const hub = new RealtimeHub({ store, createBroadcastChannel: () => null });
    let serverRequestCount = 0;

    const mockFetch: typeof fetch = (async () => {
      serverRequestCount += 1;
      await sleep(15); // Realistic async network latency
      dbLiked = !dbLiked;
      dbLikesCount = Math.max(0, dbLikesCount + (dbLiked ? 1 : -1));
      return new Response(
        JSON.stringify({
          ok: true,
          track_id: 'track-rapid',
          liked: dbLiked,
          likes_count: dbLikesCount,
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const client = new EngagementClient({
      store,
      hub,
      fetchImpl: mockFetch,
      apiBaseUrl: 'https://api.taffarus.com',
      getSession: async () => ({ accessToken: 'tok-rapid', userId: 'u-rapid' }),
      isOnline: () => true,
      localStorage: new MemoryStorage(),
      sessionStorage: new MemoryStorage(),
      idbStore: null,
    });

    // 10 rapid taps (even -> net unliked, count 0)
    const tenPromises: Array<Promise<unknown>> = [];
    for (let i = 0; i < 10; i += 1) {
      tenPromises.push(client.toggleLike('track-rapid'));
    }
    await Promise.all(tenPromises);

    assert.ok(minObservedClientCount >= 0, 'likes count must NEVER go negative');
    assert.equal(store.isTrackLiked('track-rapid'), dbLiked, 'client liked state must match Postgres after 10 taps');
    assert.equal(store.getTrackMetrics('track-rapid').likes, dbLikesCount, 'client likes count must match Postgres after 10 taps');
    assert.equal(dbLiked, false);
    assert.equal(dbLikesCount, 0);
    assert.ok(serverRequestCount <= 3, `coalescing should avoid spamming 10 RPCs (sent ${serverRequestCount})`);

    // Now 9 rapid taps (odd -> net liked, count 1)
    const ninePromises: Array<Promise<unknown>> = [];
    for (let i = 0; i < 9; i += 1) {
      ninePromises.push(client.toggleLike('track-rapid'));
    }
    await Promise.all(ninePromises);

    assert.ok(minObservedClientCount >= 0, 'likes count must NEVER go negative');
    assert.equal(store.isTrackLiked('track-rapid'), true);
    assert.equal(store.getTrackMetrics('track-rapid').likes, 1);
    assert.equal(dbLiked, true);
    assert.equal(dbLikesCount, 1);

    await hub.destroy();
  });

  it('reverts optimistic state and shows compact error toast with Retry on server error (no silent swallowing)', async () => {
    const store = new RealtimeSocialStore();
    store.mergeTrackMetrics('track-err', { likes: 4 }, 100);
    const hub = new RealtimeHub({ store, createBroadcastChannel: () => null });

    let shouldFail = true;
    const mockFetch: typeof fetch = (async () => {
      if (shouldFail) {
        return new Response(JSON.stringify({ ok: false, error: 'Database unavailable' }), {
          status: 500,
        });
      }
      return new Response(
        JSON.stringify({ ok: true, track_id: 'track-err', liked: true, likes_count: 5 }),
        { status: 200 }
      );
    }) as typeof fetch;

    const client = new EngagementClient({
      store,
      hub,
      fetchImpl: mockFetch,
      apiBaseUrl: 'https://api.taffarus.com',
      getSession: async () => ({ accessToken: 'tok-err', userId: 'u-err' }),
      isOnline: () => true,
      localStorage: new MemoryStorage(),
      sessionStorage: new MemoryStorage(),
      idbStore: null,
    });

    const failed = await client.toggleLike('track-err');
    assert.equal(failed.ok, false);
    assert.equal(store.isTrackLiked('track-err'), false, 'optimistic like must roll back');
    assert.equal(store.getTrackMetrics('track-err').likes, 4, 'optimistic count must roll back');

    const toast = store.getActiveToast();
    assert.ok(toast, 'error toast must be surfaced');
    assert.equal(typeof toast?.onRetry, 'function');

    // Trigger retry after server recovers
    shouldFail = false;
    toast!.onRetry!();
    await sleep(20);
    assert.equal(store.isTrackLiked('track-err'), true);
    assert.equal(store.getTrackMetrics('track-err').likes, 5);

    await hub.destroy();
  });

  it('Criterion #5: guest click on Save / Follow preserves intent and executes immediately after sign-in', async () => {
    const store = new RealtimeSocialStore();
    const hub = new RealtimeHub({ store, createBroadcastChannel: () => null });
    const sessionStorage = new MemoryStorage();

    let currentSession: EngagementSession | null = null;
    const authPrompts: string[] = [];
    const serverCalls: Array<{ url: string; body: any }> = [];

    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      serverCalls.push({ url, body });
      if (url.endsWith('/api/engage/save')) {
        return new Response(
          JSON.stringify({
            ok: true,
            track_id: body.track_id,
            saved: true,
            saves_count: 1,
            collection_name: body.collection_name || 'Saved',
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/engage/follow')) {
        return new Response(
          JSON.stringify({
            ok: true,
            creator_id: body.creator_id,
            following: true,
            followers_count: 1,
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }) as typeof fetch;

    const client = new EngagementClient({
      store,
      hub,
      fetchImpl: mockFetch,
      apiBaseUrl: 'https://api.taffarus.com',
      getSession: async () => currentSession,
      isOnline: () => true,
      openAuth: (mode) => authPrompts.push(mode),
      localStorage: new MemoryStorage(),
      sessionStorage,
      idbStore: null,
    });

    // 1. Guest clicks Save
    const saveGuest = await client.toggleSave('track-guest-1', 'Tafsir');
    assert.equal(saveGuest.deferredToAuth, true);
    assert.equal(authPrompts.length, 1);
    assert.equal(serverCalls.length, 0);

    // User authenticates -> pending save executes automatically
    currentSession = { accessToken: 'tok-now', userId: 'u-now' };
    const execSave = await client.executePendingSocialAuthIntent();
    assert.equal(execSave.executed, true);
    assert.equal(execSave.type, 'save_track');
    assert.equal(execSave.entityId, 'track-guest-1');
    assert.equal(store.getTrackSaved('track-guest-1').saved, true);
    assert.equal(store.getTrackSaved('track-guest-1').collectionName, 'Tafsir');

    // 2. Guest clicks Follow
    currentSession = null;
    const followGuest = await client.toggleFollow('creator-guest-9');
    assert.equal(followGuest.deferredToAuth, true);
    assert.equal(authPrompts.length, 2);

    // User authenticates -> pending follow executes automatically
    currentSession = { accessToken: 'tok-now-2', userId: 'u-now' };
    const execFollow = await client.executePendingSocialAuthIntent();
    assert.equal(execFollow.executed, true);
    assert.equal(execFollow.type, 'follow_creator');
    assert.equal(execFollow.entityId, 'creator-guest-9');
    assert.equal(store.getCreatorFollowSnapshot('creator-guest-9').following, true);

    await hub.destroy();
  });
});

describe('Phase 2 — Architectural Guardrails (Zero Polling)', () => {
  it('contains ZERO setInterval polling calls across Phase 2 store, hub, and engagement client', () => {
    const files = [
      'src/store/realtimeSocialStore.ts',
      'src/services/realtimeHub.ts',
      'src/services/engagementClient.ts',
    ];
    for (const relPath of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.equal(
        /\bsetInterval\s*\(/.test(content),
        false,
        `${relPath} must not contain polling setInterval()`
      );
    }
  });
});
