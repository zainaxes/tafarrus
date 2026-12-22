import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ClipFeedEngine,
  ClipItem,
  ClipSignalEvent,
  computeSignalDeltas,
  decayClipAffinityScore,
  enforceDiversityAndSpacing,
} from '../features/clips/engine/ClipFeedEngine';

function makeClip(overrides: Partial<ClipItem> & { clip_id: string; track_id: string; creator_id: string }): ClipItem {
  const part = overrides.part_number ?? 1;
  const total = overrides.total_parts ?? 3;
  return {
    creator_name: `Creator ${overrides.creator_id}`,
    creator_avatar: null,
    is_following: false,
    title: `Track ${overrides.track_id}`,
    category: 'quran',
    part_number: part,
    total_parts: total,
    start_sec: (part - 1) * 45,
    end_sec: part * 45,
    duration_ms: 45_000,
    media_url: `https://cdn.example.com/${overrides.track_id}.mp3`,
    backdrop_url: null,
    backdrop_type: 'image',
    lyrics_url: null,
    has_next_part: part < total,
    next_part_clip_id: part < total ? `${overrides.track_id}-p${part + 1}` : null,
    likes_count: 0,
    comments_count: 0,
    is_liked: false,
    is_saved: false,
    rank_bucket: 'exploit',
    rank_score: 50,
    ...overrides,
  };
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

function makeCatalogPool(creatorCount: number, tracksPerCreator = 4, partsPerTrack = 3): ClipItem[] {
  const cats = ['quran', 'bayan', 'naat', 'nasheed'];
  const items: ClipItem[] = [];
  for (let c = 0; c < creatorCount; c += 1) {
    for (let t = 0; t < tracksPerCreator; t += 1) {
      const tid = `track-c${c}-t${t}`;
      for (let p = 1; p <= partsPerTrack; p += 1) {
        items.push(
          makeClip({
            clip_id: `${tid}-p${p}`,
            track_id: tid,
            creator_id: `creator-${c}`,
            category: cats[(c + t) % cats.length],
            part_number: p,
            total_parts: partsPerTrack,
            rank_score: 100 - t * 2 - p,
          })
        );
      }
    }
  }
  return items;
}

test('1. 7-day half-life exponential decay halves positive and negative scores exactly every 7 days', () => {
  const t0 = 1_700_000_000_000;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  assert.ok(Math.abs(decayClipAffinityScore(100, t0, t0 + sevenDaysMs) - 50) < 1e-6);
  assert.ok(Math.abs(decayClipAffinityScore(-60, t0, t0 + sevenDaysMs) - -30) < 1e-6);
  assert.ok(Math.abs(decayClipAffinityScore(100, t0, t0 + sevenDaysMs * 2) - 25) < 1e-6);
});

test('2. computeSignalDeltas matches Phase 1 contract exactly', () => {
  const base: ClipSignalEvent = {
    clip_id: 'c1',
    track_id: 't1',
    creator_id: 'cr1',
    category: 'quran',
    part_number: 1,
    duration_ms: 45_000,
    watch_ms: 0,
    watch_pct: 0,
    loop_count: 0,
  };

  // Instant skip
  const skip = computeSignalDeltas({ ...base, watch_ms: 1500, watch_pct: 3.3 });
  assert.equal(skip.isInstantSkip, true);
  assert.equal(skip.creatorDelta, -15);
  assert.equal(skip.categoryDelta, -4);
  assert.equal(skip.suppressTrack, true);

  // Early drop
  const drop = computeSignalDeltas({ ...base, watch_ms: 10_000, watch_pct: 22 });
  assert.equal(drop.isEarlyDrop, true);
  assert.equal(drop.creatorDelta, -3);
  assert.equal(drop.categoryDelta, 0);

  // Solid watch
  const solid = computeSignalDeltas({ ...base, watch_ms: 25_000, watch_pct: 55 });
  assert.equal(solid.isSolidWatch, true);
  assert.equal(solid.creatorDelta, 6);
  assert.equal(solid.categoryDelta, 3);
  assert.equal(solid.clearCooldown, true);

  // Completed + 2 loops + liked + saved + shared + clicked_full + followed
  const mega = computeSignalDeltas({
    ...base,
    watch_ms: 42_000,
    watch_pct: 93,
    loop_count: 4, // capped at 3 * 6 = 18
    liked: true,
    saved: true,
    shared: true,
    clicked_full: true,
    followed_creator: true,
  });
  assert.equal(mega.creatorDelta, 18 + 18 + 12 + 18 + 25 + 30 + 40);
  assert.equal(mega.categoryDelta, 8 + 3 + 5 + 7 + 10 + 12 + 10);

  // Not interested
  const ni = computeSignalDeltas({ ...base, watch_ms: 5000, watch_pct: 12, not_interested: true });
  assert.equal(ni.creatorDelta, -3 - 45);
  assert.equal(ni.categoryDelta, -10);
  assert.equal(ni.suppressTrack, true);
  assert.equal(ni.clearCooldown, false);
});

test('3. enforceDiversityAndSpacing maintains gap >= 4 with >= 5 creators and never back-to-back with 2..4 creators', () => {
  // 8 creators: must have gap >= 4 (no creator repeats inside window of 5 consecutive slots)
  const pool8 = makeCatalogPool(8, 2, 1);
  const spaced8 = enforceDiversityAndSpacing([], pool8);
  assert.equal(spaced8.length, pool8.length);
  for (let i = 0; i < spaced8.length; i += 1) {
    for (let j = i + 1; j < Math.min(spaced8.length, i + 5); j += 1) {
      assert.notEqual(
        spaced8[i].creator_id,
        spaced8[j].creator_id,
        `Gap < 4 violation at ${i} and ${j}: ${spaced8[i].creator_id}`
      );
    }
  }

  // Small catalog: 3 creators -> never back-to-back!
  const pool3 = makeCatalogPool(3, 4, 1);
  const spaced3 = enforceDiversityAndSpacing([], pool3);
  for (let i = 1; i < spaced3.length; i += 1) {
    assert.notEqual(
      spaced3[i].creator_id,
      spaced3[i - 1].creator_id,
      `Back-to-back creator violation at ${i} with 3 creators`
    );
  }

  // Small catalog: 2 creators -> strictly alternating!
  const pool2 = makeCatalogPool(2, 4, 1);
  const spaced2 = enforceDiversityAndSpacing([], pool2);
  for (let i = 1; i < spaced2.length; i += 1) {
    assert.notEqual(
      spaced2[i].creator_id,
      spaced2[i - 1].creator_id,
      `Back-to-back creator violation at ${i} with 2 creators`
    );
  }
});

test('4. Infinite 50+ clip scroll triggers sliding prefetch at length-5, zero duplicates, zero adjacent creators', async () => {
  const fullCatalog = makeCatalogPool(12, 3, 2); // 72 clips across 12 creators
  const byId = new Map(fullCatalog.map((c) => [c.clip_id, c]));
  let fetchCalls = 0;

  const engine = new ClipFeedEngine({
    storage: makeMemoryStorage(),
    initialLimit: 20,
    pageLimit: 20,
    prefetchThreshold: 5,
    fetchFeed: async (req) => {
      fetchCalls += 1;
      const excl = new Set(req.excludeClipIds);
      const fresh = fullCatalog.filter((c) => !excl.has(c.clip_id));
      return fresh.slice(0, req.limit);
    },
    fetchClipById: async (id) => byId.get(id) ?? null,
    sendSignalsBatch: async () => true,
  });

  await engine.initialize();
  assert.equal(engine.getSnapshot().queue.length, 20);
  assert.equal(fetchCalls, 1);

  for (let i = 1; i <= 55; i += 1) {
    engine.onSwipeTo(i, { watchMs: 22_000 });
    // Flush microtasks so async prefetch completes seamlessly
    await new Promise((r) => setTimeout(r, 0));
  }

  const snap = engine.getSnapshot();
  assert.ok(snap.queue.length >= 56, `Expected >=56 queued clips, got ${snap.queue.length}`);
  assert.ok(fetchCalls >= 3, `Expected sliding prefetch fetches >=3, got ${fetchCalls}`);

  const slice50 = snap.queue.slice(0, 50);
  const uniqueIds = new Set(slice50.map((c) => c.clip_id));
  assert.equal(uniqueIds.size, 50, 'Zero duplicate clip_ids allowed in 50-clip window');
  for (let i = 1; i < slice50.length; i += 1) {
    assert.notEqual(
      slice50[i].creator_id,
      slice50[i - 1].creator_id,
      `Adjacent same creator at ${i}: ${slice50[i].creator_id}`
    );
  }
  engine.dispose();
});

test('5. Completion >=85% dynamically injects Part 2 at currentIndex + 3 (or +4), never immediately at +1', async () => {
  const part1 = makeClip({
    clip_id: 'track-multi-p1',
    track_id: 'track-multi',
    creator_id: 'creator-a',
    part_number: 1,
    total_parts: 3,
    has_next_part: true,
    next_part_clip_id: 'track-multi-p2',
    rank_score: 200,
  });
  const part2 = makeClip({
    clip_id: 'track-multi-p2',
    track_id: 'track-multi',
    creator_id: 'creator-a',
    part_number: 2,
    total_parts: 3,
    has_next_part: true,
    next_part_clip_id: 'track-multi-p3',
    rank_score: 180,
  });
  const fillers = makeCatalogPool(8, 1, 1).filter((c) => c.creator_id !== 'creator-a');

  const engine = new ClipFeedEngine({
    storage: makeMemoryStorage(),
    fetchFeed: async () => [part1, ...fillers],
    fetchClipById: async (id) => (id === part2.clip_id ? part2 : null),
    sendSignalsBatch: async () => true,
  });

  engine.seedQueue([part1, ...fillers]);
  assert.equal(engine.getSnapshot().queue[0].clip_id, part1.clip_id);
  // Watch Part 1 to 92% (41,400ms / 45,000ms) and swipe to index 1
  engine.onSwipeTo(1, { watchMs: 41_400 });
  await new Promise((r) => setTimeout(r, 15));

  const q = engine.getSnapshot().queue;
  const p2Idx = q.findIndex((c) => c.clip_id === part2.clip_id);
  // After swiping to currentIndex=1, target is currentIndex+3 (=4) or +4 (=5)
  assert.ok(p2Idx === 4 || p2Idx === 5, `Expected Part 2 spliced at index 4 or 5 (currentIndex+3/+4), got ${p2Idx}`);
  assert.notEqual(p2Idx, 1, 'Part 2 must never be spliced immediately at +1');
  assert.notEqual(p2Idx, 2, 'Part 2 must leave >=2 clips between Part 1 and Part 2');
  assert.notEqual(q[p2Idx - 1].creator_id, 'creator-a');
  assert.notEqual(q[p2Idx - 2].creator_id, 'creator-a');
  engine.dispose();
});

test('6. Instant skip (<2.5s) purges upcoming slots > currentIndex+1, suppresses track 14d, and cools down creator 30 swipes', async () => {
  const skippedCreator = 'creator-skip';
  const items: ClipItem[] = [
    makeClip({ clip_id: 's0', track_id: 't-skip-1', creator_id: skippedCreator, part_number: 1, total_parts: 3 }),
    makeClip({ clip_id: 's1', track_id: 't-other-1', creator_id: 'creator-b' }),
    makeClip({ clip_id: 's2', track_id: 't-skip-1', creator_id: skippedCreator, part_number: 2, total_parts: 3 }),
    makeClip({ clip_id: 's3', track_id: 't-skip-2', creator_id: skippedCreator, part_number: 1, total_parts: 2 }),
    makeClip({ clip_id: 's4', track_id: 't-other-2', creator_id: 'creator-c' }),
    makeClip({ clip_id: 's5', track_id: 't-other-3', creator_id: 'creator-d' }),
    makeClip({ clip_id: 's6', track_id: 't-other-4', creator_id: 'creator-e' }),
  ];

  const engine = new ClipFeedEngine({
    storage: makeMemoryStorage(),
    fetchFeed: async () => [],
    fetchClipById: async () => null,
    sendSignalsBatch: async () => true,
  });

  // Bypass spacing during seed so we explicitly place skippedCreator at slots 0, 2, 3
  engine.seedQueue([items[0], items[1], items[4], items[2], items[5], items[3], items[6]]);
  const beforeIdx = engine.getSnapshot().queue.findIndex((c) => c.clip_id === 's0');
  assert.equal(beforeIdx, 0);

  engine.onSwipeTo(1, { watchMs: 1200 }); // 1.2s instant skip!
  const afterQueue = engine.getSnapshot().queue;
  const remainingFromSkipped = afterQueue.slice(2).filter((c) => c.creator_id === skippedCreator);
  assert.equal(remainingFromSkipped.length, 0, 'Skipped creator must be purged from upcoming slots currentIndex+2..N');

  const brain = engine.getBrainSnapshot();
  assert.ok((brain.sessionCreatorCooldowns[skippedCreator] || 0) >= 30);
  assert.ok(brain.suppressedTrackIds['t-skip-1'] > Date.now());
  assert.equal(brain.creatorScores[skippedCreator].score, -15);
  engine.dispose();
});

test('7. Backgrounding/pause stops watchMs timer so hidden tabs never count as 100% watched', async () => {
  let fakeNow = 10_000;
  const engine = new ClipFeedEngine({
    storage: makeMemoryStorage(),
    now: () => fakeNow,
    fetchFeed: async () => [],
    fetchClipById: async () => null,
    sendSignalsBatch: async () => true,
  });

  engine.seedQueue([
    makeClip({ clip_id: 'p1', track_id: 'tr1', creator_id: 'cr1', has_next_part: true, next_part_clip_id: 'p2' }),
    makeClip({ clip_id: 'x1', track_id: 'tx1', creator_id: 'cr2' }),
  ]);

  fakeNow += 2000; // 2s watched in foreground
  engine.setAppBackgrounded(true);
  fakeNow += 120_000; // 2 minutes backgrounded!
  engine.setAppBackgrounded(false);
  fakeNow += 500; // 0.5s resumed
  assert.equal(engine.getCurrentWatchMs(), 2500);
  engine.dispose();
});

test('8. Guest-to-auth transition flushes pendingSignals ONCE without clearing queue or scroll position', async () => {
  const sentBatches: Array<{ userId: string | null; count: number }> = [];
  const engine = new ClipFeedEngine({
    storage: makeMemoryStorage(),
    flushSwipeThreshold: 10,
    flushIntervalMs: 60_000,
    fetchFeed: async () => [],
    fetchClipById: async () => null,
    sendSignalsBatch: async (events, userId) => {
      sentBatches.push({ userId, count: events.length });
      return true;
    },
  });

  const pool = makeCatalogPool(6, 2, 1);
  engine.seedQueue(pool);
  engine.onSwipeTo(1, { watchMs: 25_000 });
  engine.onSwipeTo(2, { watchMs: 30_000 });
  assert.equal(engine.getSnapshot().pendingSignalCount, 2);
  assert.equal(engine.getSnapshot().currentIndex, 2);

  engine.setAuthContext('11111111-1111-4111-8111-111111111111', 'tok.abc.def');
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(sentBatches.length, 1);
  assert.equal(sentBatches[0].userId, '11111111-1111-4111-8111-111111111111');
  assert.equal(sentBatches[0].count, 2);
  assert.equal(engine.getSnapshot().pendingSignalCount, 0);
  assert.equal(engine.getSnapshot().currentIndex, 2, 'Scroll position must be preserved on login');
  assert.equal(engine.getSnapshot().queue.length, pool.length);
  engine.dispose();
});
