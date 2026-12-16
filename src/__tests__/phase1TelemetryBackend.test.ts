import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  APP_SURFACES,
  DEVICE_TYPES,
  REALTIME_CHANNELS,
  SHARE_CHANNELS,
  STUDIO_DATE_RANGES,
  TELEMETRY_MAX_BATCH_SIZE,
  TRAFFIC_SOURCES,
  computeViewQualificationThreshold,
} from '../../shared/telemetry.ts';

import {
  computeDailyVisitorHash,
  handleTelemetryStudioRoutes,
  isBotUserAgent,
  parseDeviceAndOs,
  resetTelemetryRateLimits,
} from '../../worker/routes/telemetryStudio.js';

const REPO_ROOT = path.resolve(process.cwd());
const MIGRATION_PATH = path.join(
  REPO_ROOT,
  'supabase/migrations/20261215_realtime_analytics_and_social.sql'
);
const WORKER_ROUTE_PATH = path.join(REPO_ROOT, 'worker/routes/telemetryStudio.js');

const CREATOR_A = '11111111-1111-4111-8111-111111111111';
const CREATOR_B = '22222222-2222-4222-8222-222222222222';
const TRACK_1 = '33333333-3333-4333-8333-333333333333';
const SESSION_1 = '44444444-4444-4444-8444-444444444444';
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signaturepart';

const TEST_ENV = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  TELEMETRY_IP_SALT: 'unit-test-salt-secret',
};

function makeRequest(urlStr: string, opts: {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  cf?: Record<string, unknown>;
} = {}) {
  const headers = new Headers({
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
    'CF-Connecting-IP': '203.0.113.42',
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

describe('Phase 1 Shared Telemetry & Realtime Contracts', () => {
  it('defines exact Supabase Realtime channel naming conventions', () => {
    assert.equal(REALTIME_CHANNELS.trackCounters(TRACK_1), `track:counters:${TRACK_1}`);
    assert.equal(REALTIME_CHANNELS.trackPresence(TRACK_1), `track:presence:${TRACK_1}`);
    assert.equal(REALTIME_CHANNELS.studioRealtime(CREATOR_A), `studio:realtime:${CREATOR_A}`);
    assert.equal(REALTIME_CHANNELS.userNotifications(CREATOR_A), `user:notifications:${CREATOR_A}`);
  });

  it('computes authoritative view qualification threshold LEAST(10, GREATEST(3, floor(duration * 0.25)))', () => {
    assert.equal(computeViewQualificationThreshold(0), 3);
    assert.equal(computeViewQualificationThreshold(8), 3);
    assert.equal(computeViewQualificationThreshold(24), 6);
    assert.equal(computeViewQualificationThreshold(40), 10);
    assert.equal(computeViewQualificationThreshold(3600), 10);
  });

  it('exports complete enumerations for traffic sources, share channels, devices, surfaces, and ranges', () => {
    assert.equal(TELEMETRY_MAX_BATCH_SIZE, 50);
    assert.equal(TRAFFIC_SOURCES.length, 10);
    assert.equal(SHARE_CHANNELS.length, 8);
    assert.equal(DEVICE_TYPES.length, 6);
    assert.equal(APP_SURFACES.length, 4);
    assert.deepEqual([...STUDIO_DATE_RANGES], ['7d', '28d', '90d', '365d', 'lifetime']);
  });
});

describe('Phase 1 Supabase SQL Migration — Idempotency, RLS & Atomic RPC Proofs', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

  it('is wrapped in a transaction and uses IF NOT EXISTS for every CREATE TABLE and CREATE INDEX', () => {
    assert.match(sql, /\bBEGIN;/);
    assert.match(sql, /\bCOMMIT;/);
    const bareTables = sql.match(/CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/gi);
    assert.equal(bareTables, null, 'All CREATE TABLE statements must use IF NOT EXISTS');
    const bareIndexes = sql.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS)/gi);
    assert.equal(bareIndexes, null, 'All CREATE INDEX statements must use IF NOT EXISTS');
  });

  it('enables Row-Level Security and defines policies on EVERY newly created table', () => {
    const requiredTables = [
      'track_likes',
      'track_saves',
      'track_shares',
      'creator_follows',
      'track_comments',
      'user_notifications',
      'playback_sessions',
      'track_retention_buckets',
      'track_metrics_minutely',
      'track_metrics_daily',
      'track_geo_daily',
      'track_traffic_daily',
      'creator_audience_hourly_heatmap',
      'creator_device_lang_daily',
    ];
    for (const tbl of requiredTables) {
      assert.match(
        sql,
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${tbl}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY;`, 'i'),
        `Missing ENABLE ROW LEVEL SECURITY on public.${tbl}`
      );
      assert.match(
        sql,
        new RegExp(`CREATE\\s+POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${tbl}\\b`, 'i'),
        `Missing RLS policy on public.${tbl}`
      );
    }
  });

  it('hardens every SECURITY DEFINER function with SET search_path = public, pg_temp', () => {
    const sqlNoComments = sql.replace(/--[^\n]*/g, '');
    const definerMatches = [...sqlNoComments.matchAll(/SECURITY\s+DEFINER[\s\S]{0,80}/gi)];
    assert.ok(definerMatches.length >= 10, 'Expected all Phase 1 RPCs and triggers to be SECURITY DEFINER');
    for (const m of definerMatches) {
      assert.match(
        m[0],
        /SET\s+search_path\s*=\s*public,\s*pg_temp/i,
        `SECURITY DEFINER function missing fixed search_path: ${m[0]}`
      );
    }
  });

  it('restricts ingestion and maintenance RPCs strictly to service_role and uses race-safe toggles', () => {
    assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.rpc_ingest_telemetry_batch\(JSONB\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated;/i);
    assert.match(sql, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.rpc_ingest_telemetry_batch\(JSONB\)\s+TO\s+service_role;/i);
    assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.rpc_prune_telemetry_maintenance\(\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated;/i);

    assert.match(sql, /LEAST\(10,\s*GREATEST\(3,\s*FLOOR\(v_duration_sec\s*\*\s*0\.25\)::INTEGER\)\)/i);
    assert.match(sql, /INTERVAL\s+'30 minutes'/i);
    assert.match(sql, /pg_advisory_xact_lock\(hashtext\('like:'/i);
    assert.match(sql, /pg_advisory_xact_lock\(hashtext\('save:'/i);
    assert.match(sql, /pg_advisory_xact_lock\(hashtext\('follow:'/i);
    assert.match(sql, /GREATEST\(0,\s*likes_count\s*\+\s*v_delta\)/i);
    assert.match(sql, /GREATEST\(0,\s*saves_count\s*\+\s*v_delta\)/i);
  });

  it('adds ONLY the 4 required tables to supabase_realtime idempotently and guards pg_cron', () => {
    assert.match(sql, /pg_publication_tables/i);
    assert.match(sql, /'tracks',\s*'track_metrics_minutely',\s*'track_comments',\s*'user_notifications'/s);
    assert.match(sql, /pg_extension\s+WHERE\s+extname\s*=\s*'pg_cron'/i);
  });
});

describe('Phase 1 Cloudflare Worker Edge Routes — Ingestion, Engagement & Studio Security', () => {
  const originalFetch = globalThis.fetch;
  let capturedCalls: Array<{ url: string; method: string; body: unknown }> = [];

  beforeEach(() => {
    resetTelemetryRateLimits();
    capturedCalls = [];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('contains zero @supabase/supabase-js imports inside worker/routes/telemetryStudio.js', () => {
    const src = fs.readFileSync(WORKER_ROUTE_PATH, 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(codeOnly, /@supabase\/supabase-js/);
  });

  it('hashes IPs with daily rotating salt and identifies bots / mobile devices accurately', async () => {
    const req = makeRequest('https://taffarus.com/api/telemetry/batch', {
      headers: { 'CF-Connecting-IP': '198.51.100.7' },
    });
    const hashDay1 = await computeDailyVisitorHash(req, TEST_ENV, new Date('2026-12-15T10:00:00Z'));
    const hashDay2 = await computeDailyVisitorHash(req, TEST_ENV, new Date('2026-12-16T10:00:00Z'));
    assert.ok(hashDay1.startsWith('v1_'));
    assert.notEqual(hashDay1, hashDay2, 'Daily salt rotation must change hash across UTC days');
    assert.ok(!hashDay1.includes('198.51.100.7'));

    assert.equal(isBotUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)'), true);
    assert.equal(isBotUserAgent('Mozilla/5.0 HeadlessChrome/120.0.0.0'), true);
    assert.equal(isBotUserAgent('curl/8.4.0'), true);
    assert.equal(isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), false);

    const parsed = parseDeviceAndOs(req);
    assert.equal(parsed.device_type, 'mobile');
    assert.equal(parsed.os_family, 'android');
  });

  it('POST /api/telemetry/batch enriches from request.cf, strips client geo/IP, clamps deltas, and executes ONE RPC', async () => {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      capturedCalls.push({ url, method: init?.method || 'GET', body });
      return new Response(JSON.stringify({ ok: true, processed: 2, skipped: 0, views_awarded: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const waited: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waited.push(p) };
    const req = makeRequest('https://taffarus.com/api/telemetry/batch', {
      method: 'POST',
      headers: {
        Origin: 'https://taffarus.com',
        'CF-Connecting-IP': '203.0.113.42',
      },
      cf: { country: 'PK', region: 'Punjab', city: 'Lahore', timezone: 'Asia/Karachi' },
      body: {
        events: [
          {
            type: 'impression',
            track_id: TRACK_1,
            traffic_source: 'home_browse',
            // Attempted client spoofing — MUST be stripped/overridden by edge
            country_code: 'US',
            city: 'SpoofCity',
            visitor_hash: 'spoofed-hash',
            user_id: CREATOR_B,
            created_at: '1999-01-01T00:00:00Z',
          },
          {
            type: 'playback_heartbeat',
            track_id: TRACK_1,
            session_id: SESSION_1,
            delta_seconds: 9999, // Attempted watch-time inflation — MUST clamp to 30
            position_seconds: 15,
          },
        ],
      },
    });

    const url = new URL(req.url);
    const res = await handleTelemetryStudioRoutes(req, TEST_ENV, ctx, url, url.pathname);
    assert.ok(res);
    assert.equal(res.status, 202);
    const data = await res.json();
    assert.deepEqual(data, { ok: true, accepted: 2, dropped: 0 });

    await Promise.all(waited);
    assert.equal(capturedCalls.length, 1, 'Must issue exactly ONE PostgREST RPC call per batch');
    assert.ok(capturedCalls[0].url.endsWith('/rest/v1/rpc/rpc_ingest_telemetry_batch'));

    const sent = (capturedCalls[0].body as { p_events: Array<Record<string, unknown>> }).p_events;
    assert.equal(sent.length, 2);
    assert.equal(sent[0].country_code, 'PK');
    assert.equal(sent[0].region, 'Punjab');
    assert.equal(sent[0].city, 'Lahore');
    assert.equal(sent[0].timezone, 'Asia/Karachi');
    assert.equal(sent[0].user_id, null);
    assert.notEqual(sent[0].visitor_hash, 'spoofed-hash');
    assert.equal(sent[1].delta_seconds, 30);
    assert.ok(!JSON.stringify(sent).includes('203.0.113.42'), 'Raw IP must never be forwarded to Postgres');
    assert.ok(!JSON.stringify(sent).includes('SpoofCity'));
  });

  it('POST /api/telemetry/batch drops bot User-Agents without hitting Supabase and rejects >50 events', async () => {
    globalThis.fetch = (async () => {
      throw new Error('Supabase must not be called for bots or oversized batches');
    }) as typeof fetch;

    const botReq = makeRequest('https://taffarus.com/api/telemetry/batch', {
      method: 'POST',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      body: { events: [{ type: 'impression', track_id: TRACK_1 }] },
    });
    const botRes = await handleTelemetryStudioRoutes(
      botReq,
      TEST_ENV,
      {},
      new URL(botReq.url),
      '/api/telemetry/batch'
    );
    assert.equal(botRes?.status, 202);
    const botData = await botRes?.json();
    assert.equal(botData.bot_filtered, true);
    assert.equal(botData.accepted, 0);

    const oversizedEvents = Array.from({ length: 51 }, () => ({
      type: 'impression',
      track_id: TRACK_1,
    }));
    const overReq = makeRequest('https://taffarus.com/api/telemetry/batch', {
      method: 'POST',
      body: { events: oversizedEvents },
    });
    const overRes = await handleTelemetryStudioRoutes(
      overReq,
      TEST_ENV,
      {},
      new URL(overReq.url),
      '/api/telemetry/batch'
    );
    assert.equal(overRes?.status, 400);
  });

  it('POST /api/telemetry/batch enforces sliding-window rate limit per IP hash (429)', async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, processed: 1 }), { status: 200 })) as typeof fetch;

    let lastStatus = 0;
    let retryAfter: string | null = null;
    for (let i = 0; i < 121; i += 1) {
      const req = makeRequest('https://taffarus.com/api/telemetry/batch', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '198.51.100.99' },
        body: { events: [{ type: 'impression', track_id: TRACK_1 }] },
      });
      const res = await handleTelemetryStudioRoutes(
        req,
        TEST_ENV,
        { waitUntil: () => {} },
        new URL(req.url),
        '/api/telemetry/batch'
      );
      lastStatus = res?.status || 0;
      retryAfter = res?.headers.get('Retry-After') || null;
    }
    assert.equal(lastStatus, 429);
    assert.ok(Number(retryAfter) >= 1);
  });

  it('POST /api/engage/* rejects unauthenticated mutations (401), blocks self-follow (400), and enforces private CORS', async () => {
    const unauthLike = makeRequest('https://taffarus.com/api/engage/like', {
      method: 'POST',
      body: { track_id: TRACK_1 },
    });
    const res401 = await handleTelemetryStudioRoutes(
      unauthLike,
      TEST_ENV,
      {},
      new URL(unauthLike.url),
      '/api/engage/like'
    );
    assert.equal(res401?.status, 401);
    assert.equal(res401?.headers.get('Cache-Control'), 'private, no-store');
    assert.notEqual(res401?.headers.get('Access-Control-Allow-Origin'), '*');

    // Authenticated self-follow must fail with 400
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: CREATOR_A, email: 'a@taffarus.com' }), { status: 200 });
      }
      if (url.includes('user_profiles')) {
        return new Response(JSON.stringify([{ id: CREATOR_A, role: 'creator' }]), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const selfFollow = makeRequest('https://taffarus.com/api/engage/follow', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FAKE_JWT}`,
        Origin: 'https://taffarus.com',
      },
      body: { creator_id: CREATOR_A },
    });
    const res400 = await handleTelemetryStudioRoutes(
      selfFollow,
      TEST_ENV,
      {},
      new URL(selfFollow.url),
      '/api/engage/follow'
    );
    assert.equal(res400?.status, 400);
    assert.equal(res400?.headers.get('Access-Control-Allow-Origin'), 'https://taffarus.com');
  });

  it('GET /api/studio/* enforces creator ownership (403 on IDOR), private no-store cache, and no wildcard CORS', async () => {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      capturedCalls.push({ url, method: init?.method || 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: CREATOR_A, email: 'creatorA@taffarus.com' }), { status: 200 });
      }
      if (url.includes('user_profiles')) {
        return new Response(JSON.stringify([{ id: CREATOR_A, role: 'creator', verified_scholar_id: null }]), { status: 200 });
      }
      if (url.includes('creator_profiles')) {
        return new Response(JSON.stringify([{ id: CREATOR_A, role: 'creator', is_banned: false, linked_reciter_id: null }]), { status: 200 });
      }
      if (url.includes('/rest/v1/tracks?')) {
        return new Response(JSON.stringify([{ id: TRACK_1, creator_id: CREATOR_B, uploaded_by: CREATOR_B, reciter_id: CREATOR_B }]), { status: 200 });
      }
      if (url.includes('/rest/v1/rpc/rpc_get_studio_overview')) {
        return new Response(JSON.stringify({ ok: true, creator_id: CREATOR_A, range: '28d' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    // 1. Unauthenticated overview -> 401
    const unauthOverview = makeRequest('https://creator.taffarus.com/api/studio/overview');
    const r401 = await handleTelemetryStudioRoutes(
      unauthOverview,
      TEST_ENV,
      {},
      new URL(unauthOverview.url),
      '/api/studio/overview'
    );
    assert.equal(r401?.status, 401);
    assert.equal(r401?.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(r401?.headers.get('Access-Control-Allow-Origin'), null);

    // 2. Cross-creator overview IDOR (Creator A requesting Creator B) -> 403
    const idorOverview = makeRequest(`https://creator.taffarus.com/api/studio/overview?creatorId=${CREATOR_B}`, {
      headers: {
        Authorization: `Bearer ${FAKE_JWT}`,
        Origin: 'https://evil.example',
      },
    });
    const r403 = await handleTelemetryStudioRoutes(
      idorOverview,
      TEST_ENV,
      {},
      new URL(idorOverview.url),
      '/api/studio/overview'
    );
    assert.equal(r403?.status, 403);
    assert.equal(r403?.headers.get('Access-Control-Allow-Origin'), null);

    // 3. Cross-creator track analytics IDOR (Track 1 owned by Creator B) -> 403
    const idorTrack = makeRequest(`https://creator.taffarus.com/api/studio/tracks/${TRACK_1}/analytics?range=7d`, {
      headers: {
        Authorization: `Bearer ${FAKE_JWT}`,
        Origin: 'https://creator.taffarus.com',
      },
    });
    const rTrack403 = await handleTelemetryStudioRoutes(
      idorTrack,
      TEST_ENV,
      {},
      new URL(idorTrack.url),
      `/api/studio/tracks/${TRACK_1}/analytics`
    );
    assert.equal(rTrack403?.status, 403);

    // 4. Legitimate Creator A overview -> 200 with strict headers & explicit origin
    const ownOverview = makeRequest(`https://creator.taffarus.com/api/studio/overview?range=28d`, {
      headers: {
        Authorization: `Bearer ${FAKE_JWT}`,
        Origin: 'https://creator.taffarus.com',
      },
    });
    const r200 = await handleTelemetryStudioRoutes(
      ownOverview,
      TEST_ENV,
      {},
      new URL(ownOverview.url),
      '/api/studio/overview'
    );
    assert.equal(r200?.status, 200);
    assert.equal(r200?.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(r200?.headers.get('Access-Control-Allow-Origin'), 'https://creator.taffarus.com');
    const overviewPayload = await r200?.json();
    assert.equal(overviewPayload.creator_id, CREATOR_A);
  });
});
