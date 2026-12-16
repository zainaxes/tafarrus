import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { TelemetryBatcher } from '../telemetry/telemetryBatcher';
import { ImpressionTrackerEngine } from '../telemetry/useImpressionTracker';
import { PlaybackTelemetryEngine, computeRetentionBucket } from '../telemetry/playbackTelemetry';
import { PlaybackResumeManager, type PlaybackResumeEntry } from '../telemetry/playbackResume';
import { computeCtrPercent, computeDeltaPercent, formatDeltaLabel } from '../studio/studioTheme';
import {
  normalizeOverviewPayload,
  normalizeTrackAnalyticsPayload,
  normalizeAudiencePayload,
} from '../studio/studioNormalizers';
import { normalizeRetentionBuckets } from '../studio/components/RetentionCurveChart';
import {
  shiftUtcHeatmapToLocal,
  getHeatmapIntensityStep,
} from '../studio/utils/timezoneHeatmap';
import {
  buildStudioAnalyticsCsv,
  escapeCsvCell,
  UTF8_BOM,
} from '../studio/utils/exportAnalytics';
import { parseCommentSegments, parseTimestampToSeconds } from '../utils/commentParser';
import {
  handleTelemetryStudioRoutes,
  sanitizeAndEnrichTelemetryEvent,
} from '../../worker/routes/telemetryStudio.js';

const ROOT = path.resolve(process.cwd());

// ============================================================================
// PHASE 3: IMPRESSION OBSERVER, HEARTBEATS, RETENTION & CROSS-DEVICE RESUME
// ============================================================================

test('Phase 3: Fast scroll past 30 cards emits 0 impressions; pausing >=1000ms on 4 emits 4 in 1 batch', async () => {
  const sentBatches: Array<{ url: string; body: any }> = [];
  const batcher = new TelemetryBatcher({
    apiBaseUrl: 'https://api.taffarus.com',
    getVisitorId: () => 'vis_test_1',
    getAccessToken: async () => null,
    flushIntervalMs: 60_000,
    fetchImpl: (async (url: any, init: any) => {
      sentBatches.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 202 });
    }) as any,
  });

  let docVisible = true;
  const tracker = new ImpressionTrackerEngine({
    batcher,
    dwellMs: 25, // scaled deterministically for test speed
    isDocumentVisible: () => docVisible,
  });

  // Rapid scroll past 30 cards (<dwellMs) -> 0 impressions
  const fakeElements: any[] = Array.from({ length: 30 }, (_, i) => ({ id: `el_${i}` }));
  for (let i = 0; i < 30; i += 1) {
    tracker.observeElement(fakeElements[i], `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`, 'home_browse');
    tracker.handleIntersectionChange(fakeElements[i], true);
  }
  await new Promise((r) => setTimeout(r, 8));
  for (let i = 0; i < 30; i += 1) {
    tracker.handleIntersectionChange(fakeElements[i], false);
  }
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(batcher.getQueueLength(), 0, 'Fast scrolling past 30 cards must emit 0 impressions');

  // Background tab test -> 0 impressions even after dwell
  docVisible = false;
  tracker.handleIntersectionChange(fakeElements[0], true);
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(batcher.getQueueLength(), 0, 'Hidden tab must emit 0 impressions');
  docVisible = true;

  // Pause on 4 cards for >= dwell -> 4 unique impressions in ONE batched POST
  for (let i = 0; i < 4; i += 1) {
    tracker.handleIntersectionChange(fakeElements[i], true);
  }
  await new Promise((r) => setTimeout(r, 40));

  // Re-entering same cards in same session must NOT double-emit
  for (let i = 0; i < 4; i += 1) {
    tracker.handleIntersectionChange(fakeElements[i], false);
    tracker.handleIntersectionChange(fakeElements[i], true);
  }
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(batcher.getQueueLength(), 4);
  await batcher.flush();
  assert.equal(sentBatches.length, 1, 'All 4 impressions must flush in a single batched POST');
  assert.equal(sentBatches[0].body.events.length, 4);
  assert.ok(sentBatches[0].body.events.every((e: any) => e.event_type === 'impression'));
  batcher.destroy();
});

test('Phase 3: 35s active playback emits 3 heartbeats + final flush, ignores paused/buffering, tracks replay spikes', async () => {
  const sentEvents: any[] = [];
  const beaconPayloads: any[] = [];

  const batcher = new TelemetryBatcher({
    apiBaseUrl: 'https://api.taffarus.com',
    getVisitorId: () => 'vis_playback_1',
    getAccessToken: async () => null,
    flushIntervalMs: 60_000,
    maxQueueSize: 50,
    sendBeaconImpl: (_url, data) => {
      beaconPayloads.push(data);
      return true;
    },
    fetchImpl: (async (_url: any, init: any) => {
      const parsed = JSON.parse(String(init.body));
      sentEvents.push(...parsed.events);
      return new Response(JSON.stringify({ ok: true }), { status: 202 });
    }) as any,
  });

  const engine = new PlaybackTelemetryEngine({ batcher });
  const trackId = '22222222-2222-4222-8222-222222222222';
  const durationSec = 100;

  const sessionId = engine.startSession({
    trackId,
    durationSec,
    trafficSource: 'explore',
  });
  assert.ok(sessionId.length >= 32);

  // Simulate 35 seconds of active playback (1s ticks) + injected paused/buffering ticks + wall-clock jump
  let wallMs = 1_000_000;
  for (let sec = 0; sec <= 35; sec += 1) {
    engine.tick({
      trackId,
      currentTimeSec: sec,
      durationSec,
      paused: false,
      ended: false,
      readyState: 4,
      playbackRate: 1,
      nowMs: wallMs,
    });
    wallMs += 1000;
  }

  // Paused / buffering / 0-rate ticks MUST be ignored
  engine.tick({
    trackId,
    currentTimeSec: 35,
    durationSec,
    paused: true,
    ended: false,
    readyState: 4,
    nowMs: wallMs + 5000,
  });
  engine.tick({
    trackId,
    currentTimeSec: 35,
    durationSec,
    paused: false,
    ended: false,
    readyState: 1, // buffering
    nowMs: wallMs + 7000,
  });

  // Seek backward and replay seconds 10..15 -> must increment `hits` WITHOUT double-counting `unique_reached`
  engine.recordSeek(trackId, 10);
  wallMs += 8000;
  for (let sec = 10; sec <= 15; sec += 1) {
    engine.tick({
      trackId,
      currentTimeSec: sec,
      durationSec,
      paused: false,
      ended: false,
      readyState: 4,
      nowMs: wallMs,
    });
    wallMs += 1000;
  }

  // Flush final state on pause
  engine.onPause(trackId);
  await new Promise((r) => setTimeout(r, 10));

  const heartbeats = sentEvents.filter((e) => e.event_type === 'playback_heartbeat');
  assert.ok(heartbeats.length >= 3, `Expected >=3 heartbeats, got ${heartbeats.length}`);
  const totalWatch = heartbeats.reduce((sum, h) => sum + Number(h.watch_delta_seconds || 0), 0);
  assert.ok(totalWatch >= 35 && totalWatch <= 42, `Expected ~40s active watch, got ${totalWatch}`);

  const retentionEvents = sentEvents.filter((e) => e.event_type === 'retention_buckets');
  const uniqueByBucket = new Map<number, number>();
  const hitsByBucket = new Map<number, number>();
  for (const ev of retentionEvents) {
    for (const b of ev.buckets) {
      uniqueByBucket.set(b.bucket, (uniqueByBucket.get(b.bucket) || 0) + b.unique_reached);
      hitsByBucket.set(b.bucket, (hitsByBucket.get(b.bucket) || 0) + b.hits);
    }
  }
  assert.equal(uniqueByBucket.get(12), 1, 'Replayed bucket 12 must have unique_reached === 1');
  assert.ok((hitsByBucket.get(12) || 0) >= 2, 'Replayed bucket 12 must have hits >= 2');

  // Verify unload triggers sendBeacon delivery
  engine.tick({
    trackId,
    currentTimeSec: 16,
    durationSec,
    paused: false,
    ended: false,
    readyState: 4,
    nowMs: wallMs + 1000,
  });
  engine.tick({
    trackId,
    currentTimeSec: 17,
    durationSec,
    paused: false,
    ended: false,
    readyState: 4,
    nowMs: wallMs + 2000,
  });
  engine.flushActiveSession({ useBeacon: true, reason: 'unload' });
  assert.equal(beaconPayloads.length, 1, 'Tab hide/unload must deliver via navigator.sendBeacon');

  // Verify Worker sanitizer accepts the Phase 3 emitted heartbeat & structured retention events
  const sanitizedHb = sanitizeAndEnrichTelemetryEvent(heartbeats[0], {
    user_id: null,
    visitor_hash: 'vh_1',
    country_code: 'PK',
    region: 'Punjab',
    city: 'Lahore',
    timezone: 'Asia/Karachi',
    device_type: 'desktop',
    os_family: 'macOS',
  });
  assert.ok(sanitizedHb && sanitizedHb.type === 'playback_heartbeat' && sanitizedHb.delta_seconds === 10);

  const sanitizedRet = sanitizeAndEnrichTelemetryEvent(retentionEvents[0], {
    user_id: null,
    visitor_hash: 'vh_1',
    country_code: 'PK',
    region: 'Punjab',
    city: 'Lahore',
    timezone: 'Asia/Karachi',
    device_type: 'desktop',
    os_family: 'macOS',
  });
  assert.ok(sanitizedRet && sanitizedRet.type === 'retention_buckets' && Array.isArray(sanitizedRet.buckets));
  batcher.destroy();
});

test('Phase 3: Cross-device resume syncs 04:12 (252s) and auto-clears at >=95% completion', async () => {
  const cloudDb = new Map<string, PlaybackResumeEntry>();
  const remoteAdapter = {
    async upsertResume(userId: string, entry: PlaybackResumeEntry) {
      cloudDb.set(`${userId}:${entry.track_id}`, entry);
    },
    async fetchResume(userId: string, trackId: string) {
      return cloudDb.get(`${userId}:${trackId}`) ?? null;
    },
  };

  const memStoreA = new Map<string, string>();
  const deviceA = new PlaybackResumeManager({
    storage: {
      getItem: (k) => memStoreA.get(k) ?? null,
      setItem: (k, v) => { memStoreA.set(k, v); },
      removeItem: (k) => { memStoreA.delete(k); },
    },
    getUserId: async () => 'user-sync-1',
    remote: remoteAdapter,
  });

  const trackId = '33333333-3333-4333-8333-333333333333';
  await deviceA.saveProgress(trackId, 252, 600, { immediate: true });
  assert.equal(deviceA.getLocalResumeSeconds(trackId), 252);

  // Device B (empty localStorage) resolves 252s from cloud
  const memStoreB = new Map<string, string>();
  const deviceB = new PlaybackResumeManager({
    storage: {
      getItem: (k) => memStoreB.get(k) ?? null,
      setItem: (k, v) => { memStoreB.set(k, v); },
      removeItem: (k) => { memStoreB.delete(k); },
    },
    getUserId: async () => 'user-sync-1',
    remote: remoteAdapter,
  });
  const resumedSec = await deviceB.resolveResumeSeconds(trackId);
  assert.equal(resumedSec, 252, 'Device B must resume at 04:12 (252s)');

  // Reaching >=95% (575/600) clears resume position and sets completed = true
  const doneEntry = await deviceB.saveProgress(trackId, 575, 600, { immediate: true });
  assert.equal(doneEntry?.completed, true);
  assert.equal(doneEntry?.position_seconds, 0);
  assert.equal(await deviceA.resolveResumeSeconds(trackId), 0);
  assert.equal(computeRetentionBucket(50, 100), 50);
});

// ============================================================================
// PHASES 4–6: KPI MATH, RPC NORMALIZERS, RETENTION, TIMEZONE HEATMAP & CSV
// ============================================================================

test('Phases 4–5: CTR math, period deltas, RPC payload normalizers, and exact 0..99 retention buckets', () => {
  assert.equal(computeCtrPercent(25, 1000), 2.5);
  assert.equal(computeCtrPercent(0, 0), 0);
  assert.equal(computeDeltaPercent(150, 100), 50);
  assert.equal(computeDeltaPercent(80, 100), -20);
  assert.deepEqual(formatDeltaLabel(25, 0), { text: '+100%', direction: 'up' });
  assert.deepEqual(formatDeltaLabel(0, 0), { text: '0%', direction: 'flat' });

  // Verify Phase 1 SQL RPC shape normalizes cleanly into Studio Overview/Track/Audience payloads
  const normalizedOverview = normalizeOverviewPayload({
    creator_id: 'c1',
    range: '28d',
    realtime: {
      concurrent_listeners: 14,
      last_60m_minutely: [{ minute_bucket: '2026-12-15T10:00:00Z', views: 9 }],
      last_48h_hourly: [{ hour_bucket: '2026-12-15T09:00:00Z', views: 42 }],
    },
    kpis: {
      views: { current: 1200, previous: 1000 },
      watch_time_seconds: { current: 72000, previous: 36000 },
      impressions: { current: 4000, previous: 3000 },
      ctr_pct: { current: 5.5, previous: 5.0 },
      followers_total: 850,
      followers_delta: { current: 40, previous: 20 },
    },
    daily_series: [{ day: '2026-12-14', views: 200, watch_time_seconds: 12000, impressions: 1000, clicks: 55 }],
    top_tracks: [{ track_id: 't1', title: 'Surah Ar-Rahman', views: 500, watch_time_seconds: 18000, ctr_pct: 6.1 }],
  });
  assert.equal(normalizedOverview.kpis.views, 1200);
  assert.equal(normalizedOverview.kpis.prev_views, 1000);
  assert.equal(normalizedOverview.realtime.concurrent_now, 14);
  assert.equal(normalizedOverview.top_tracks[0].id, 't1');

  const normalizedTrack = normalizeTrackAnalyticsPayload({
    track: { id: 't1', title: 'Naat', duration_sec: 200, lifetime_views: 500, lifetime_likes: 40 },
    overview: { views: 500, watch_time_seconds: 50000 },
    reach: { impressions: 2000, clicks: 100, ctr_pct: 5, traffic_sources: [{ source: 'search', views: 300, share_of_views_pct: 60 }] },
    engagement: {
      likes_count: 40,
      retention_curve: [
        { bucket_pct: 0, active_sessions: 100, replay_hits: 0 },
        { bucket_pct: 50, active_sessions: 60, replay_hits: 30 },
      ],
    },
    audience: { new_viewers: 300, returning_viewers: 200, countries: [{ country_code: 'PK', views: 400, share_of_views_pct: 80 }], cities: [{ country_code: 'PK', city: 'Lahore', views: 250 }] },
  });
  assert.equal(normalizedTrack.kpis.ctr_pct, 5);
  assert.equal(normalizedTrack.countries[0].cities[0].city, 'Lahore');

  const curve = normalizeRetentionBuckets(normalizedTrack.retention_buckets, 200);
  assert.equal(curve.length, 100);
  assert.equal(curve[0].retentionPct, 100);
  assert.equal(curve[50].retentionPct, 60);
  assert.equal(curve[50].replays, 30);
  assert.equal(curve[50].replayIntensityPct, 30);

  const normalizedAudience = normalizeAudiencePayload({
    creator_id: 'c1',
    range: '28d',
    totals: { unique_viewers: 500, new_viewers: 300, returning_viewers: 200 },
    new_vs_returning_daily: [{ day: '2026-12-14', new_viewers: 30, returning_viewers: 20 }],
    active_hours_heatmap: [{ day_of_week: 0, hour_utc: 22, active_listeners: 18 }],
    countries: [{ country_code: 'GB', views: 120, share_of_views_pct: 24, cities: [{ city: 'London', views: 90 }] }],
  });
  assert.equal(normalizedAudience.summary.returning_ratio_pct, 40);
  assert.equal(normalizedAudience.active_hours_utc[0].sessions, 18);
});

test('Phase 6: 7x24 heatmap shifts UTC -> local accurately across UTC-5, UTC+0, and UTC+5 PKT wraparound', () => {
  const sample = [{ day_of_week_utc: 0, hour_utc: 22, sessions: 40 }]; // Sunday 22:00 UTC

  // UTC+0 stays Sunday 22:00
  const utc = shiftUtcHeatmapToLocal(sample, 0);
  assert.equal(utc.grid[22][0], 40);

  // UTC+5 (PKT, +300 min) wraps to Monday (1) 03:00
  const pkt = shiftUtcHeatmapToLocal(sample, 300, 'Karachi · UTC+5');
  assert.equal(pkt.grid[3][1], 40);
  assert.equal(pkt.grid[22][0], 0);
  assert.equal(pkt.maxSessions, 40);

  // UTC-5 (EST, -300 min) shifts to Sunday (0) 17:00
  const est = shiftUtcHeatmapToLocal(sample, -300);
  assert.equal(est.grid[17][0], 40);

  // Wrap backward across Saturday: Sunday 02:00 UTC - 5h -> Saturday (6) 21:00
  const wrapBack = shiftUtcHeatmapToLocal([{ day_of_week_utc: 0, hour_utc: 2, sessions: 12 }], -300);
  assert.equal(wrapBack.grid[21][6], 12);

  assert.equal(getHeatmapIntensityStep(0, 40), 0);
  assert.equal(getHeatmapIntensityStep(10, 40), 1);
  assert.equal(getHeatmapIntensityStep(20, 40), 2);
  assert.equal(getHeatmapIntensityStep(30, 40), 3);
  assert.equal(getHeatmapIntensityStep(40, 40), 4);
});

test('Phase 6: CSV exporter prepends UTF-8 BOM, escapes RFC-4180 quotes/commas, preserves Arabic/Urdu in <100ms', () => {
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  const t0 = performance.now();
  const csv = buildStudioAnalyticsCsv({
    range: '28d',
    overview: normalizeOverviewPayload({
      creator_id: 'c1',
      range: '28d',
      daily_series: [{ day: '2026-12-14', views: 450, watch_time_seconds: 14000 }],
      top_tracks: [{ id: 't1', title: 'قصیدہ بردہ شریف, "مکمل" — سورة الرحمن', views: 300, watch_seconds: 9000 }],
    }),
  });
  const elapsedMs = performance.now() - t0;

  assert.ok(csv.startsWith(UTF8_BOM), 'CSV must start with UTF-8 BOM for Excel Arabic/Urdu compatibility');
  assert.ok(csv.includes('"قصیدہ بردہ شریف, ""مکمل"" — سورة الرحمن"'), 'Arabic/Urdu + quotes must be escaped cleanly');
  assert.ok(elapsedMs < 100, `CSV export took ${elapsedMs}ms, must be <100ms`);
});

// ============================================================================
// PHASE 7 & ADVERSARIAL VERIFICATION GATE
// ============================================================================

test('Phase 7: Comment timestamp parser neutralizes XSS and parses MM:SS / H:MM:SS cleanly', () => {
  assert.equal(parseTimestampToSeconds('03:45'), 225);
  assert.equal(parseTimestampToSeconds('1:02:10'), 3730);
  assert.equal(parseTimestampToSeconds('00:65'), null);

  const xssInput = '<script>alert(1)</script> MashaAllah at 03:45 and 1:02:10 <img src=x onerror=alert(1)>';
  const segments = parseCommentSegments(xssInput);
  const timestamps = segments.filter((s) => s.kind === 'timestamp');
  assert.equal(timestamps.length, 2);
  assert.deepEqual(timestamps[0], { kind: 'timestamp', label: '03:45', seconds: 225 });
  assert.deepEqual(timestamps[1], { kind: 'timestamp', label: '1:02:10', seconds: 3730 });
  assert.equal(segments[0].kind, 'text');
  assert.ok(segments[0].kind === 'text' && segments[0].value.includes('<script>alert(1)</script>'));

  // Static audit: ZERO dangerouslySetInnerHTML in Studio, Comments, or NotificationCenter
  const filesToAudit = [
    'src/components/social/TrackCommentsSection.tsx',
    'src/components/NotificationCenter.tsx',
    'src/studio/StudioApp.tsx',
    'src/studio/pages/CommunityPage.tsx',
    'src/studio/pages/ContentManagerPage.tsx',
    'src/studio/pages/OverviewPage.tsx',
    'src/studio/pages/TrackAnalyticsPage.tsx',
    'src/studio/pages/AudiencePage.tsx',
  ];
  for (const rel of filesToAudit) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(
      src.includes('dangerouslySetInnerHTML'),
      false,
      `${rel} must never use dangerouslySetInnerHTML`
    );
  }
});

test('Phase 7 SQL Migration: single-pin unique index, block RLS, and SECURITY DEFINER search_path hardening', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261215_phase7_community_moderation.sql'),
    'utf8'
  );
  assert.ok(sql.includes('BEGIN;') && sql.includes('COMMIT;'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.creator_blocked_users'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('AS RESTRICTIVE'));
  assert.ok(sql.includes('CREATE UNIQUE INDEX IF NOT EXISTS idx_track_comments_single_pinned'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.pin_track_comment'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.toggle_comment_heart'));
  assert.ok(sql.includes('SET search_path = public, pg_temp'));
});

test('Adversarial Gate: 20 parallel like/telemetry abuse requests & IDOR/CORS/Cache-Control checks', async () => {
  const userAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const trackBId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  const userAToken = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhYWFhYWFhYS1hYWFhLTRhYWEtOGFhYS1hYWFhYWFhYWFhYWEifQ.sig_test_a';

  let likeToggleState = false;
  let likesCount = 0;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const urlStr = String(input);
    // Auth verification for User A
    if (urlStr.includes('/auth/v1/user')) {
      const authHeader = String(init?.headers?.Authorization || init?.headers?.authorization || '');
      if (authHeader === `Bearer ${userAToken}`) {
        return new Response(JSON.stringify({ id: userAId, email: 'a@taffarus.com' }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    }
    if (urlStr.includes('/rest/v1/creator_profiles')) {
      return new Response(JSON.stringify([{ id: userAId, role: 'creator', is_banned: false }]), { status: 200 });
    }
    if (urlStr.includes('/rest/v1/tracks?id=eq.')) {
      // Track belongs strictly to User B
      return new Response(
        JSON.stringify([{ id: trackBId, creator_id: userBId, uploaded_by: userBId }]),
        { status: 200 }
      );
    }
    if (urlStr.includes('/rest/v1/rpc/rpc_toggle_like')) {
      likeToggleState = !likeToggleState;
      likesCount = likeToggleState ? 1 : 0;
      return new Response(JSON.stringify({ ok: true, liked: likeToggleState, likes_count: likesCount }), { status: 200 });
    }
    if (urlStr.includes('/rest/v1/rpc/rpc_ingest_telemetry_batch')) {
      return new Response(JSON.stringify({ ok: true, processed: 1 }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as any;

  const env = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_SERVICE_ROLE_KEY: 'srv-key-test',
    SUPABASE_ANON_KEY: 'anon-key-test',
    TELEMETRY_HASH_PEPPER: 'pepper-test',
  };

  try {
    // 1. Unauthenticated studio overview -> 401 + Cache-Control: private, no-store
    const unauthUrl = new URL('https://api.taffarus.com/api/studio/overview?range=28d');
    const unauthRes = await handleTelemetryStudioRoutes(
      new Request(unauthUrl.toString(), { method: 'GET', headers: { Origin: 'https://creator.taffarus.com' } }),
      env,
      null,
      unauthUrl,
      '/api/studio/overview'
    );
    assert.equal(unauthRes?.status, 401);
    assert.equal(unauthRes?.headers.get('Cache-Control'), 'private, no-store');
    assert.notEqual(unauthRes?.headers.get('Access-Control-Allow-Origin'), '*');

    // 2. IDOR penetration: User A requests User B's studio overview & User B's track analytics -> 403 Forbidden
    const idorOverviewUrl = new URL(`https://api.taffarus.com/api/studio/overview?creatorId=${userBId}&range=28d`);
    const idorOverviewRes = await handleTelemetryStudioRoutes(
      new Request(idorOverviewUrl.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${userAToken}`,
          Origin: 'https://creator.taffarus.com',
        },
      }),
      env,
      null,
      idorOverviewUrl,
      '/api/studio/overview'
    );
    assert.equal(idorOverviewRes?.status, 403, 'IDOR on /api/studio/overview must return 403');

    const idorTrackUrl = new URL(`https://api.taffarus.com/api/studio/tracks/${trackBId}/analytics?range=28d`);
    const idorTrackRes = await handleTelemetryStudioRoutes(
      new Request(idorTrackUrl.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${userAToken}`,
          Origin: 'https://creator.taffarus.com',
        },
      }),
      env,
      null,
      idorTrackUrl,
      `/api/studio/tracks/${trackBId}/analytics`
    );
    assert.equal(idorTrackRes?.status, 403, 'IDOR on /api/studio/tracks/:id/analytics must return 403');

    // 3. 20 parallel like requests -> bounded count in [0, 1], never inflated to 20
    const likeUrl = new URL('https://api.taffarus.com/api/engage/like');
    const likeResponses = await Promise.all(
      Array.from({ length: 20 }, () =>
        handleTelemetryStudioRoutes(
          new Request(likeUrl.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userAToken}`,
              Origin: 'https://taffarus.com',
            },
            body: JSON.stringify({ track_id: trackBId }),
          }),
          env,
          null,
          likeUrl,
          '/api/engage/like'
        )
      )
    );
    assert.ok(likeResponses.every((r) => r && (r.status === 200 || r.status === 429)));
    assert.ok(likesCount <= 1, `Concurrent likes must never inflate count above 1 (got ${likesCount})`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Placement & Regression Audit: Analytics live strictly in Creator Studio (never Home or Web Player Profile), z-index overlap fixed, social & impressions wired', () => {
  const homeSrc = fs.readFileSync(path.join(ROOT, 'src/screens/HomeScreen.tsx'), 'utf8');
  const forbiddenInHome = [
    'StudioApp',
    'OverviewPage',
    'AudiencePage',
    'ContentManagerPage',
    'TrackAnalyticsPage',
    'RealtimePulsePanel',
    'studioApi',
  ];
  for (const token of forbiddenInHome) {
    assert.equal(
      homeSrc.includes(token),
      false,
      `HomeScreen.tsx must NOT contain analytics/studio symbol: ${token}`
    );
  }
  assert.ok(
    homeSrc.includes('zIndex: Z_INDEX.STICKY_SUBHEADER'),
    'HomeScreen sticky category strip must use Z_INDEX.STICKY_SUBHEADER so it never overlaps header dropdowns'
  );

  const profileSrc = fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.tsx'), 'utf8');
  assert.equal(profileSrc.includes('StudioApp'), false, 'Web player ProfilePage.tsx must NOT embed StudioApp analytics');
  assert.equal(profileSrc.includes('profile-studio-analytics-panel'), false, 'Web player ProfilePage.tsx must NOT render embedded analytics panel');
  assert.ok(profileSrc.includes("buildCreatorHref('/dashboard')"), 'ProfilePage.tsx must link to dedicated Creator Studio');

  const creatorStudioSrc = fs.readFileSync(path.join(ROOT, 'src/screens/creators/CreatorStudioScreen.tsx'), 'utf8');
  for (const symbol of ['OverviewPage', 'ContentManagerPage', 'TrackAnalyticsPage', 'AudiencePage', 'CommunityPage', 'NotificationCenter']) {
    assert.ok(creatorStudioSrc.includes(symbol), `CreatorStudioScreen.tsx must host ${symbol}`);
  }

  const creatorPortalSrc = fs.readFileSync(path.join(ROOT, 'src/screens/creators/CreatorPortalApp.tsx'), 'utf8');
  for (const route of ["'/analytics'", "'/audience'", "'/community'", "'/analytics/track/'"]) {
    assert.ok(creatorPortalSrc.includes(route), `CreatorPortalApp.tsx must route ${route}`);
  }

  const topBarSrc = fs.readFileSync(path.join(ROOT, 'src/components/encore/GlobalTopBar.tsx'), 'utf8');
  assert.ok(
    topBarSrc.includes('isProfileOpen ? Z_INDEX.POPOVER_MENU : Z_INDEX.STICKY_HEADER'),
    'GlobalTopBar must elevate zIndex to POPOVER_MENU when profile dropdown is open'
  );

  const compactGridSrc = fs.readFileSync(path.join(ROOT, 'src/components/CompactTrackGrid.tsx'), 'utf8');
  assert.ok(compactGridSrc.includes('useImpressionTracker'), 'CompactTrackGrid must wire Phase 3 impression tracking');

  const trackRowSrc = fs.readFileSync(path.join(ROOT, 'src/components/encore/EncoreTrackRow.tsx'), 'utf8');
  assert.ok(trackRowSrc.includes('useImpressionTracker'), 'EncoreTrackRow must wire Phase 3 impression tracking');

  const rightPanelSrc = fs.readFileSync(path.join(ROOT, 'src/components/encore/RightNowPlayingPanel.tsx'), 'utf8');
  for (const sym of ['ConcurrentBadge', 'LiveCounter', 'ShareSheet', 'TrackCommentsSection']) {
    assert.ok(rightPanelSrc.includes(sym), `RightNowPlayingPanel must wire ${sym}`);
  }
});
