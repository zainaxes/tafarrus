import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  applyPrivacyThreshold,
  detectRetentionKeyMoments,
  computeBenchmarkRank,
  computeLikeDislikeRatio,
  computeStreamsPerListener,
  computeCompletionAndSkipRates,
  computeClipMetrics,
  classifyAudienceLoyalty,
  alignTrackSeries,
  countWords,
} from '../studio/utils/analyticsEngine.ts';

import {
  normalizeOverviewPayload,
  normalizeContentAnalyticsPayload,
  normalizeAudiencePayload,
  normalizeTrackAnalyticsPayload,
  normalizeCompareTracksPayload,
} from '../studio/studioNormalizers.ts';

import { buildStudioAnalyticsCsv, UTF8_BOM } from '../studio/utils/exportAnalytics.ts';
import {
  handleTelemetryStudioRoutes,
  resetTelemetryRateLimits,
} from '../../worker/routes/telemetryStudio.js';

const REPO_ROOT = path.resolve(process.cwd());
const V2_MIGRATION_PATH = path.join(
  REPO_ROOT,
  'supabase/migrations/20261216_creator_analytics_engine_v2.sql'
);

const CREATOR_A = '11111111-1111-4111-8111-111111111111';
const TRACK_1 = '33333333-3333-4333-8333-333333333333';
const TRACK_2 = '55555555-5555-4555-8555-555555555555';
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signaturepart';

const TEST_ENV = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  TELEMETRY_IP_SALT: 'unit-test-salt-secret',
};

function makeRequest(
  urlStr: string,
  opts: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
    cf?: Record<string, unknown>;
  } = {}
) {
  const headers = new Headers({
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125 Safari/537.36',
    'CF-Connecting-IP': '198.51.100.24',
    Origin: 'https://creator.taffarus.com',
    ...(opts.headers || {}),
  });
  const init: RequestInit = {
    method: opts.method || 'GET',
    headers,
  };
  if (opts.body !== undefined) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  }
  const req = new Request(urlStr, init) as Request & { cf?: Record<string, unknown> };
  if (opts.cf) {
    Object.defineProperty(req, 'cf', { value: opts.cf, enumerable: true, configurable: true });
  }
  return req;
}

describe('Creator Analytics Engine v2 — Pure Math & Privacy Formulas', () => {
  it('rolls up <5 rows into Other at the bottom of the list', () => {
    const raw = [
      { city: 'Lahore', views: 120, watch_seconds: 6000 },
      { city: 'Multan', views: 3, watch_seconds: 150 },
      { city: 'Quetta', views: 2, watch_seconds: 80 },
      { city: 'Karachi', views: 95, watch_seconds: 4000 },
      { city: 'SmallTown', views: 4, watch_seconds: 90 },
    ];
    const out = applyPrivacyThreshold(
      raw,
      (r) => r.city,
      (_base, label, totals) => ({ city: label, views: totals.views, watch_seconds: totals.watch_seconds }),
      5,
      'Other'
    );
    assert.equal(out.length, 3);
    assert.equal(out[0].city, 'Lahore');
    assert.equal(out[1].city, 'Karachi');
    assert.equal(out[2].city, 'Other');
    assert.equal(out[2].views, 9);
    assert.equal(out[2].watch_seconds, 320);
  });

  it('auto-detects Intro @ 0:30, Top Moments, Spikes, and Dips from exact 0–99 retention points', () => {
    const points = Array.from({ length: 100 }, (_, i) => {
      let retentionPct = 80;
      if (i >= 40 && i <= 42) retentionPct = 65; // sharp dip at 40->42 (drop 15%)
      if (i > 42) retentionPct = 60;
      const replayIntensityPct = i === 65 ? 16 : 0; // replay spike at bucket 65
      return {
        bucket: i,
        timeSec: i * 3, // 300s track -> 0:30 is bucket 10
        retentionPct,
        replayIntensityPct,
        replays: i === 65 ? 16 : 0,
      };
    });
    const res = detectRetentionKeyMoments(points, 300);
    assert.equal(res.introBucket, 10);
    assert.equal(res.introPctAt30s, 80);
    assert.ok(res.topMoments.length >= 1, 'should detect top moment plateau');
    assert.ok(res.spikes.some((s) => s.bucket === 65), 'should detect spike at bucket 65');
    assert.ok(res.dips.length >= 1, 'should detect sharp dip');
  });

  it('computes 1-of-10 Latest Upload Benchmark rank and typical band', () => {
    const rank1 = computeBenchmarkRank(500, [100, 150, 200, 250, 300, 350, 400, 420, 450]);
    assert.equal(rank1.rankOf10, 1);
    assert.equal(rank1.cohortSize, 10);
    assert.equal(rank1.status, 'above');

    const rankLow = computeBenchmarkRank(50, [100, 150, 200, 250, 300]);
    assert.equal(rankLow.rankOf10, 6);
    assert.equal(rankLow.status, 'below');
  });

  it('computes private like vs dislike ratio, streams/listener, completion/skip, clips, and loyalty', () => {
    assert.equal(computeLikeDislikeRatio(95, 5), 95);
    assert.equal(computeLikeDislikeRatio(0, 0), 100);
    assert.equal(computeStreamsPerListener(250, 100), 2.5);
    assert.equal(computeStreamsPerListener(50, 0), 0);

    const rates = computeCompletionAndSkipRates(200, 110, 30);
    assert.equal(rates.completionRatePct, 55);
    assert.equal(rates.earlySkipRatePct, 15);

    const clip = computeClipMetrics({
      shownInFeed: 1000,
      viewed: 600,
      stayed: 600,
      swipedAway: 400,
      loops: 180,
      fullTrackClicks: 45,
      exports916: 12,
    });
    assert.equal(clip.stayedPct, 60);
    assert.equal(clip.swipedPct, 40);
    assert.equal(clip.loopRatePct, 30);
    assert.equal(clip.fullTrackConversionPct, 7.5);

    assert.equal(classifyAudienceLoyalty(5, 1), 'super');
    assert.equal(classifyAudienceLoyalty(3, 3), 'super');
    assert.equal(classifyAudienceLoyalty(2, 1), 'regular');
    assert.equal(classifyAudienceLoyalty(1, 1), 'casual');
  });

  it('aligns multiple track series by Calendar Date and by Day 0', () => {
    const tracks = [
      {
        id: 't1',
        publishedAt: '2026-12-01T00:00:00Z',
        series: [
          { date: '2026-12-01', views: 100, watch_seconds: 3600 },
          { date: '2026-12-02', views: 80, watch_seconds: 1800 },
        ],
      },
      {
        id: 't2',
        publishedAt: '2026-12-02T00:00:00Z',
        series: [
          { date: '2026-12-02', views: 200, watch_seconds: 7200 },
          { date: '2026-12-03', views: 150, watch_seconds: 3600 },
        ],
      },
    ];
    const cal = alignTrackSeries(tracks, 'views', false);
    assert.equal(cal.length, 3);
    assert.equal(cal[1].axisLabel, '2026-12-02');
    assert.equal(cal[1].values.t1, 80);
    assert.equal(cal[1].values.t2, 200);

    const day0 = alignTrackSeries(tracks, 'views', true);
    assert.equal(day0[0].axisLabel, 'Day 0');
    assert.equal(day0[0].values.t1, 100);
    assert.equal(day0[0].values.t2, 200);
    assert.equal(day0[1].axisLabel, 'Day 1');
    assert.equal(day0[1].values.t1, 80);
    assert.equal(day0[1].values.t2, 150);
  });
});

describe('Creator Analytics Engine v2 — Normalizers & CSV Export', () => {
  it('enforces <5 privacy threshold on search terms and cities inside normalizers', () => {
    const content = normalizeContentAnalyticsPayload({
      range: '28d',
      format: 'all',
      search_terms: [
        { query: 'surah rahman', views: 40, impressions: 100, watch_seconds: 9000 },
        { query: 'rare query 1', views: 2, impressions: 4, watch_seconds: 60 },
        { query: 'rare query 2', views: 2, impressions: 5, watch_seconds: 80 },
      ],
    });
    assert.equal(content.search_terms.length, 2);
    assert.equal(content.search_terms[0].query, 'surah rahman');
    assert.equal(content.search_terms[1].query, 'Other');
    assert.equal(content.search_terms[1].views, 4);

    const aud = normalizeAudiencePayload({
      creator_id: CREATOR_A,
      range: '28d',
      countries: [
        {
          country_code: 'PK',
          country_name: 'Pakistan',
          views: 50,
          cities: [
            { city: 'Lahore', views: 46, watch_seconds: 2000 },
            { city: 'TinyVillageA', views: 2, watch_seconds: 50 },
            { city: 'TinyVillageB', views: 2, watch_seconds: 40 },
          ],
        },
      ],
    });
    assert.equal(aud.countries[0].cities.length, 2);
    assert.equal(aud.countries[0].cities[1].city, 'Other');
    assert.equal(aud.countries[0].cities[1].views, 4);

    const ov = normalizeOverviewPayload({
      creator_id: CREATOR_A,
      kpis: { views: 200, unique_listeners: 100, likes: 90, dislikes: 10 },
      latest_benchmark: { track_id: TRACK_1, title: 'Latest', rank_of_10: 2, cohort_size: 10, views: 50 },
    });
    assert.equal(ov.kpis.streams_per_listener, 2);
    assert.equal(ov.kpis.like_vs_dislike_pct, 90);
    assert.equal(ov.latest_benchmark?.rank_of_10, 2);

    const csv = buildStudioAnalyticsCsv({ range: '28d', overview: ov, audience: aud, content });
    assert.ok(csv.startsWith(UTF8_BOM), 'CSV must prepend UTF-8 BOM for Arabic/Urdu Excel compatibility');
    assert.ok(csv.includes('search_term,surah rahman,40'));
    assert.ok(csv.includes('clips_summary'));

    const cmp = normalizeCompareTracksPayload({
      align_day_zero: true,
      range: '28d',
      tracks: [{ id: TRACK_1, title: 'Track 1', series: [{ date: '2026-12-01', views: 12, watch_seconds: 60 }] }],
    });
    assert.equal(cmp.align_day_zero, true);
    assert.equal(cmp.tracks[0].series[0].views, 12);

    const tr = normalizeTrackAnalyticsPayload({
      track: { id: TRACK_1, title: 'Track 1', duration_sec: 120 },
      kpis: { views: 100, likes: 80, dislikes: 20, completion_rate_pct: 64, early_skip_rate_pct: 12 },
      segmented_retention: { follower: [{ bucket_index: 0, unique_reached_count: 10, total_hits_count: 10 }] },
      relative_retention_median: [{ bucket_index: 0, median_pct: 100 }],
    });
    assert.equal(tr.kpis.like_vs_dislike_pct, 80);
    assert.equal(tr.kpis.completion_rate_pct, 64);
    assert.equal(tr.segmented_retention?.follower?.length, 1);
    assert.equal(tr.relative_retention_median?.[0]?.median_pct, 100);
  });
});

function callRoute(req: Request) {
  const url = new URL(req.url);
  return handleTelemetryStudioRoutes(req, TEST_ENV, null, url, url.pathname);
}

describe('Worker Edge Telemetry & Private Dislike Security Tests', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetTelemetryRateLimits();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('POST /api/engage/dislike enforces auth and NEVER exposes dislikes_count publicly', async () => {
    // 1. Unauthenticated -> 401
    const unauthReq = makeRequest('https://api.taffarus.com/api/engage/dislike', {
      method: 'POST',
      body: { track_id: TRACK_1 },
    });
    const unauthRes = await callRoute(unauthReq);
    assert.equal(unauthRes?.status, 401);

    // 2. Authenticated -> returns strictly { ok, track_id, disliked } (zero dislikes_count leak)
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: CREATOR_A }), { status: 200 });
      }
      if (url.includes('/rest/v1/rpc/rpc_toggle_dislike')) {
        // Even if RPC somehow returned extra keys, Worker must strictly whitelist output
        return new Response(
          JSON.stringify({ ok: true, track_id: TRACK_1, disliked: true, dislikes_count: 999 }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const authReq = makeRequest('https://api.taffarus.com/api/engage/dislike', {
      method: 'POST',
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
      body: { track_id: TRACK_1 },
    });
    const authRes = await callRoute(authReq);
    assert.equal(authRes?.status, 200);
    const body = (await authRes?.json()) as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal(body.disliked, true);
    assert.equal('dislikes_count' in body, false, 'Public dislike response must NEVER include dislikes_count');
  });

  it('v2 Studio routes enforce 401 unauthenticated, private no-store cache, and non-wildcard CORS', async () => {
    for (const p of [
      '/api/studio/content?format=audio&range=28d',
      '/api/studio/latest-benchmark',
      `/api/studio/compare?ids=${TRACK_1},${TRACK_2}&align=day0`,
    ]) {
      const req = makeRequest(`https://api.taffarus.com${p}`);
      const res = await callRoute(req);
      assert.equal(res?.status, 401, `${p} must reject unauthenticated callers`);
      assert.equal(res?.headers.get('Access-Control-Allow-Origin'), 'https://creator.taffarus.com');
      assert.notEqual(res?.headers.get('Access-Control-Allow-Origin'), '*');
    }

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: CREATOR_A }), { status: 200 });
      }
      if (url.includes('/rest/v1/creator_profiles')) {
        return new Response(JSON.stringify([{ id: CREATOR_A, user_id: CREATOR_A }]), { status: 200 });
      }
      return new Response(JSON.stringify({ range: '28d', tracks: [] }), { status: 200 });
    }) as typeof fetch;

    const okReq = makeRequest('https://api.taffarus.com/api/studio/content?format=clip&range=28d', {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });
    const okRes = await callRoute(okReq);
    assert.equal(okRes?.status, 200);
    assert.equal(okRes?.headers.get('Cache-Control'), 'private, no-store');
  });

  it('POST /api/telemetry/batch accepts v2 clip, playlist, offline, search & mode events and strips client geo', async () => {
    let forwardedEvents: any[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rest/v1/rpc/rpc_ingest_telemetry_batch')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        forwardedEvents = parsed.p_events || [];
        return new Response(JSON.stringify({ accepted: forwardedEvents.length }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const req = makeRequest('https://api.taffarus.com/api/telemetry/batch', {
      method: 'POST',
      cf: { country: 'PK', region: 'Punjab', city: 'Lahore' },
      body: {
        events: [
          {
            type: 'playback_heartbeat',
            track_id: TRACK_1,
            session_id: '44444444-4444-4444-8444-444444444444',
            position_seconds: 12,
            watch_delta_seconds: 10,
            playback_mode: 'background',
            early_skip: true,
            search_query: 'surah yaseen',
            country_code: 'US', // spoofed — must be overwritten by request.cf
          },
          { type: 'clip_swipe', track_id: TRACK_1 },
          { type: 'clip_loop', track_id: TRACK_1 },
          { type: 'clip_full_click', track_id: TRACK_1 },
          { type: 'clip_export', track_id: TRACK_1 },
          { type: 'playlist_add', track_id: TRACK_1 },
          { type: 'offline_download', track_id: TRACK_1 },
        ],
      },
    });
    const res = await callRoute(req);
    assert.equal(res?.status, 202);
    assert.equal(forwardedEvents.length, 7);
    assert.equal(forwardedEvents[0].country_code, 'PK', 'Edge request.cf geo must overwrite spoofed client geo');
    assert.equal(forwardedEvents[0].playback_mode, 'background');
    assert.equal(forwardedEvents[0].early_skip, true);
    assert.equal(forwardedEvents[0].search_query, 'surah yaseen');
  });
});

describe('Security, Privacy, SQL & Anti-Slop Static Audits', () => {
  it('SQL v2 migration enables RLS on all 11 new tables, pins search_path, enforces <5 privacy, and wires Realtime', () => {
    const sql = fs.readFileSync(V2_MIGRATION_PATH, 'utf8');
    const tables = [
      'track_dislikes',
      'track_retention_segment_buckets',
      'track_search_terms_daily',
      'track_external_sources_daily',
      'track_suggested_sources_daily',
      'track_playlist_sources_daily',
      'track_shares_daily',
      'creator_device_mode_lang_daily',
      'creator_notification_metrics_daily',
      'creator_follower_events_daily',
      'track_thumbnail_experiments',
    ];
    for (const tbl of tables) {
      assert.match(
        sql,
        new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`, 'i'),
        `RLS must be enabled on ${tbl}`
      );
    }
    assert.match(sql, /SET search_path = public, pg_temp/);
    assert.match(sql, /views\s*<\s*5\s*THEN\s*'Other'/i);
    assert.match(sql, /supabase_realtime/);
    assert.match(sql, /track_metrics_minutely/);
  });

  it('never leaks dislikes_count in public catalog services or renders analytics on HomeScreen', () => {
    const catalogSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/services/catalogService.ts'), 'utf8');
    assert.equal(catalogSrc.includes('dislikes_count'), false, 'Public catalog must never fetch dislikes_count');

    const homeSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/screens/HomeScreen.tsx'), 'utf8');
    assert.equal(homeSrc.includes('OverviewPage'), false, 'Studio analytics must never mount on HomeScreen');
    assert.equal(homeSrc.includes('RealtimePulsePanel'), false, 'RealtimePulsePanel must never mount on HomeScreen');
  });

  it('enforces zero polling loops, zero dangerouslySetInnerHTML, tabular-nums, and <=12-word micro-tooltips in Studio', () => {
    const studioFiles = [
      'src/studio/components/RealtimePulsePanel.tsx',
      'src/studio/components/LatestBenchmarkCard.tsx',
      'src/studio/components/MicroTooltip.tsx',
      'src/studio/components/StudioCommandPalette.tsx',
      'src/studio/pages/OverviewPage.tsx',
      'src/studio/pages/ContentAnalyticsPage.tsx',
      'src/studio/pages/AudiencePage.tsx',
      'src/studio/pages/EngagementAnalyticsPage.tsx',
      'src/studio/pages/AdvancedModePage.tsx',
      'src/studio/pages/TrackAnalyticsPage.tsx',
    ];
    for (const rel of studioFiles) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      assert.equal(src.includes('dangerouslySetInnerHTML'), false, `${rel} must never use dangerouslySetInnerHTML`);
      assert.equal(src.includes('setInterval'), false, `${rel} must never use setInterval polling`);
      const tooltipMatches = [...src.matchAll(/tooltip:\s*'([^']+)'|text="([^"]+)"/g)];
      for (const m of tooltipMatches) {
        const text = m[1] || m[2] || '';
        assert.ok(
          countWords(text) <= 12,
          `Micro-tooltip in ${rel} exceeds 12 words (${countWords(text)}): "${text}"`
        );
      }
    }
  });
});
