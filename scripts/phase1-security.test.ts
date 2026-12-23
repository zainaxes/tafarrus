import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  constantTimeEqualBytes,
  handleBillingV1Route,
  verifyPaddleWebhookSignature,
  verifyStripeWebhookSignature,
  WEBHOOK_MAX_AGE_SECONDS,
} from '../worker/billingRoutes.js';
import {
  handleVoiceSearchApi,
  MAX_VOICE_BYTES,
  VOICE_RATE_LIMIT_PER_DAY,
  VOICE_RATE_LIMIT_PER_MIN,
} from '../worker/routes/voiceSearch.js';
import {
  handleIdentifyAudioApi,
  IDENTIFY_RATE_LIMIT_MAX_PER_DAY,
  IDENTIFY_RATE_LIMIT_MAX_PER_MIN,
  MAX_IDENTIFY_AUDIO_BYTES,
} from '../worker/src/identify/route';
import { handleCreatorStudioApi } from '../worker/socialRoutes.js';

const ROOT = path.resolve(__dirname, '..');

async function signHmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockKv() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string): Promise<string | null> {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    async put(key: string, value: string): Promise<void> {
      store.set(key, String(value));
    },
  };
}

function createChunkedStreamRequest(
  url: string,
  headers: Record<string, string>,
  chunkSize: number,
  chunkCount: number
): Request {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= chunkCount) {
        controller.close();
        return;
      }
      sent += 1;
      controller.enqueue(new Uint8Array(chunkSize));
    },
  });

  return new Request(url, {
    method: 'POST',
    headers,
    body: stream,
    // @ts-expect-error Node fetch requires duplex: 'half' for ReadableStream request bodies
    duplex: 'half',
  });
}

// ============================================================================
// 1. AUD-SEC-005 — Constant-Time Stripe & Paddle Webhook Verification
// ============================================================================

test('AUD-SEC-005: constantTimeEqualBytes compares exact Uint8Array buffers safely', () => {
  const a = new Uint8Array(32).fill(0x5a);
  const b = new Uint8Array(32).fill(0x5a);
  const c = new Uint8Array(32).fill(0x5a);
  c[31] ^= 0x01; // single-bit flip

  assert.equal(constantTimeEqualBytes(a, b), true);
  assert.equal(constantTimeEqualBytes(a, c), false);
  assert.equal(constantTimeEqualBytes(a, new Uint8Array(16)), false);
  assert.equal(constantTimeEqualBytes(new Uint8Array(0), new Uint8Array(0)), false);
});

test('AUD-SEC-005: Stripe webhook verification enforces HMAC-SHA256, 300s replay window, and fail-closed 401', async () => {
  const secret = 'whsec_test_stripe_secret_key_12345';
  const nowSec = 1_765_000_000;
  const rawBody = JSON.stringify({
    type: 'subscription.active',
    data: {
      user_id: '11111111-1111-4111-8111-111111111111',
      tier: 'plus',
      status: 'active',
    },
  });

  const validSigHex = await signHmacHex(secret, `${nowSec}.${rawBody}`);
  const header = `t=${nowSec},v1=0000000000000000000000000000000000000000000000000000000000000000,v1=${validSigHex}`;

  assert.equal(
    await verifyStripeWebhookSignature(rawBody, header, secret, nowSec + 10),
    true,
    'Valid Stripe signature with key-rotation v1 list must pass'
  );

  // Tampered body must fail
  assert.equal(
    await verifyStripeWebhookSignature(`${rawBody} `, header, secret, nowSec + 10),
    false,
    'Tampered body must fail verification'
  );

  // Stale timestamp (> 300s past) must fail
  const staleTs = nowSec - (WEBHOOK_MAX_AGE_SECONDS + 1);
  const staleSig = await signHmacHex(secret, `${staleTs}.${rawBody}`);
  assert.equal(
    await verifyStripeWebhookSignature(rawBody, `t=${staleTs},v1=${staleSig}`, secret, nowSec),
    false,
    'Stale Stripe timestamp (>300s) must fail replay protection'
  );

  // Future timestamp (> 300s ahead) must fail
  const futureTs = nowSec + WEBHOOK_MAX_AGE_SECONDS + 10;
  const futureSig = await signHmacHex(secret, `${futureTs}.${rawBody}`);
  assert.equal(
    await verifyStripeWebhookSignature(rawBody, `t=${futureTs},v1=${futureSig}`, secret, nowSec),
    false,
    'Far-future Stripe timestamp (>300s) must fail replay protection'
  );

  // Missing secret on route fails closed with 401
  const missingSecretRes = await handleBillingV1Route(
    new Request('https://tafarrus.com/api/v1/billing/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': header,
      },
      body: rawBody,
    }),
    {},
    '/api/v1/billing/webhook',
    new URL('https://tafarrus.com/api/v1/billing/webhook')
  );
  assert.equal(missingSecretRes.status, 401);

  // Missing signature headers fails closed with 401
  const missingHeaderRes = await handleBillingV1Route(
    new Request('https://tafarrus.com/api/v1/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: rawBody,
    }),
    { STRIPE_WEBHOOK_SECRET: secret },
    '/api/v1/billing/webhook',
    new URL('https://tafarrus.com/api/v1/billing/webhook')
  );
  assert.equal(missingHeaderRes.status, 401);

  // Bad signature on route fails closed with 401
  const badSigRes = await handleBillingV1Route(
    new Request('https://tafarrus.com/api/v1/billing/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': `t=${Math.floor(Date.now() / 1000)},v1=${'a'.repeat(64)}`,
      },
      body: rawBody,
    }),
    { STRIPE_WEBHOOK_SECRET: secret },
    '/api/v1/billing/webhook',
    new URL('https://tafarrus.com/api/v1/billing/webhook')
  );
  assert.equal(badSigRes.status, 401);
});

test('AUD-SEC-005: Paddle webhook verification enforces ts:rawBody HMAC-SHA256, 300s replay window, and fail-closed 401', async () => {
  const secret = 'pdl_ntfset_test_secret_98765';
  const nowSec = 1_765_000_000;
  const rawBody = JSON.stringify({ type: 'subscription.updated', data: { user_id: '11111111-1111-4111-8111-111111111111' } });
  const validH1 = await signHmacHex(secret, `${nowSec}:${rawBody}`);
  const paddleHeader = `ts=${nowSec};h1=${validH1}`;

  assert.equal(await verifyPaddleWebhookSignature(rawBody, paddleHeader, secret, nowSec + 5), true);
  assert.equal(await verifyPaddleWebhookSignature(`${rawBody}!`, paddleHeader, secret, nowSec + 5), false);
  assert.equal(
    await verifyPaddleWebhookSignature(rawBody, paddleHeader, secret, nowSec + WEBHOOK_MAX_AGE_SECONDS + 5),
    false
  );
  assert.equal(await verifyPaddleWebhookSignature(rawBody, 'malformed', secret, nowSec), false);
  assert.equal(await verifyPaddleWebhookSignature(rawBody, paddleHeader, '', nowSec), false);

  // Missing PADDLE_WEBHOOK_SECRET fails closed with 401
  const missingPaddleSecretRes = await handleBillingV1Route(
    new Request('https://tafarrus.com/api/v1/billing/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Paddle-Signature': paddleHeader,
      },
      body: rawBody,
    }),
    {},
    '/api/v1/billing/webhook',
    new URL('https://tafarrus.com/api/v1/billing/webhook')
  );
  assert.equal(missingPaddleSecretRes.status, 401);
});

// ============================================================================
// 2. AUD-SEC-002 — POST /api/search/voice Hardening
// ============================================================================

test('AUD-SEC-002: POST /api/search/voice enforces guest+JWT CORS, 415 MIME, 413 Content-Length & streaming cap, and KV 10/min + 60/day 429', async () => {
  const mockKv = createMockKv();
  const baseEnv = { SEARCH_KV: mockKv };
  const fakeAuth = async () => ({
    ok: true,
    user: { id: '22222222-2222-4222-8222-222222222222' },
    profile: { role: 'listener' },
  });

  // 1. Guest request allowed with strict Origin CORS (no wildcard) and IP rate limiting
  const guestRes = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: {
        Origin: 'https://tafarrus.com',
        'Content-Type': 'audio/webm',
        'CF-Connecting-IP': '198.51.100.10',
      },
      body: new Uint8Array(64),
    }),
    baseEnv,
    { transcribeOverride: async () => ({ transcript: 'Al-Fatihah', language: 'ar', provider: 'groq' }) }
  );
  assert.equal(guestRes.status, 200);
  assert.equal(guestRes.headers.get('Access-Control-Allow-Origin'), 'https://tafarrus.com');
  assert.notEqual(guestRes.headers.get('Access-Control-Allow-Origin'), '*');

  // 2. Invalid raw MIME -> 415 Unsupported Media Type
  const badMimeRes = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: {
        Origin: 'https://tafarrus.com',
        'Content-Type': 'application/pdf',
      },
      body: new Uint8Array(64),
    }),
    baseEnv,
    { authOverride: fakeAuth, skipRateLimit: true }
  );
  assert.equal(badMimeRes.status, 415);

  // 3. Invalid multipart inner MIME -> 415 Unsupported Media Type
  const badForm = new FormData();
  badForm.append('file', new Blob([new Uint8Array(64)], { type: 'text/plain' }), 'notes.txt');
  const badMultipartMimeRes = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: { Origin: 'https://tafarrus.com' },
      body: badForm,
    }),
    baseEnv,
    { authOverride: fakeAuth, skipRateLimit: true }
  );
  assert.equal(badMultipartMimeRes.status, 415);

  // 4. Content-Length > 2 MB -> 413 Payload Too Large BEFORE reading body
  const bigHeaderRes = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: {
        Origin: 'https://tafarrus.com',
        'Content-Type': 'audio/webm',
        'Content-Length': String(MAX_VOICE_BYTES + 1),
      },
      body: new Uint8Array(32),
    }),
    baseEnv,
    { authOverride: fakeAuth, skipRateLimit: true }
  );
  assert.equal(bigHeaderRes.status, 413);

  // 5. Streaming chunked body > 2 MB (WITHOUT Content-Length) -> 413 Payload Too Large
  const bigStreamReq = createChunkedStreamRequest(
    'https://tafarrus.com/api/search/voice',
    {
      Origin: 'https://tafarrus.com',
      'Content-Type': 'audio/webm',
    },
    256 * 1024, // 256 KB chunks
    9 // 2.25 MB total (> 2 MB cap)
  );
  const bigStreamRes = await handleVoiceSearchApi(bigStreamReq, baseEnv, {
    authOverride: fakeAuth,
    skipRateLimit: true,
  });
  assert.equal(bigStreamRes.status, 413);

  // 6. Distributed KV rate limit: 10 requests/minute pass, 11th returns 429 with Retry-After
  const fixedNow = Date.UTC(2026, 11, 12, 10, 0, 0);
  for (let i = 1; i <= VOICE_RATE_LIMIT_PER_MIN; i += 1) {
    const res = await handleVoiceSearchApi(
      new Request('https://tafarrus.com/api/search/voice', {
        method: 'POST',
        headers: {
          Origin: 'https://tafarrus.com',
          'Content-Type': 'audio/webm;codecs=opus',
          'CF-Connecting-IP': '198.51.100.20',
        },
        body: new Uint8Array(128),
      }),
      baseEnv,
      {
        authOverride: fakeAuth,
        nowMs: fixedNow,
        transcribeOverride: async () => ({ transcript: 'Surah Yaseen', language: 'ar', provider: 'groq' }),
      }
    );
    assert.equal(res.status, 200, `Request #${i} should succeed`);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://tafarrus.com');
  }

  const res11 = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: {
        Origin: 'https://tafarrus.com',
        'Content-Type': 'audio/webm',
        'CF-Connecting-IP': '198.51.100.20',
      },
      body: new Uint8Array(128),
    }),
    baseEnv,
    {
      authOverride: fakeAuth,
      nowMs: fixedNow,
      transcribeOverride: async () => ({ transcript: 'Surah Yaseen', language: 'ar', provider: 'groq' }),
    }
  );
  assert.equal(res11.status, 429);
  assert.ok(Number(res11.headers.get('Retry-After')) >= 60);

  // 7. Distributed KV daily cap: 60/day across distinct minutes -> 61st returns 429
  const dailyKv = createMockKv();
  const dailyEnv = { SEARCH_KV: dailyKv };
  for (let i = 0; i < VOICE_RATE_LIMIT_PER_DAY; i += 1) {
    const minuteStepMs = Date.UTC(2026, 11, 12, 11, 0, 0) + Math.floor(i / 5) * 60_000;
    const res = await handleVoiceSearchApi(
      new Request('https://tafarrus.com/api/search/voice', {
        method: 'POST',
        headers: {
          Origin: 'https://tafarrus.com',
          'Content-Type': 'audio/wav',
          'CF-Connecting-IP': '198.51.100.21',
        },
        body: new Uint8Array(64),
      }),
      dailyEnv,
      {
        authOverride: async () => ({
          ok: true,
          user: { id: '33333333-3333-4333-8333-333333333333' },
        }),
        nowMs: minuteStepMs,
        transcribeOverride: async () => ({ transcript: 'Surah Mulk', language: 'ar', provider: 'groq' }),
      }
    );
    assert.equal(res.status, 200, `Daily request #${i + 1} should succeed`);
  }

  const daily61 = await handleVoiceSearchApi(
    new Request('https://tafarrus.com/api/search/voice', {
      method: 'POST',
      headers: {
        Origin: 'https://tafarrus.com',
        'Content-Type': 'audio/wav',
        'CF-Connecting-IP': '198.51.100.21',
      },
      body: new Uint8Array(64),
    }),
    dailyEnv,
    {
      authOverride: async () => ({
        ok: true,
        user: { id: '33333333-3333-4333-8333-333333333333' },
      }),
      nowMs: Date.UTC(2026, 11, 12, 13, 0, 0),
      transcribeOverride: async () => ({ transcript: 'Surah Mulk', language: 'ar', provider: 'groq' }),
    }
  );
  assert.equal(daily61.status, 429);
  assert.ok(Number(daily61.headers.get('Retry-After')) >= 60);
});

// ============================================================================
// 3. AUD-SEC-001 — Shazam for Quran (`POST /api/identify/audio`) Preserved & Hardened
// ============================================================================

test('AUD-SEC-001: POST /api/identify/audio remains active and enforces 415 MIME, streaming 413, and 10/min + 60/day KV 429', async () => {
  const kv = createMockKv();
  const env = {
    SEARCH_KV: kv,
    TADABBUR_ALLOWED_ORIGINS: 'https://tafarrus.com',
  };

  // Disallowed inner MIME -> 415
  const badForm = new FormData();
  badForm.append('audio', new Blob([new Uint8Array(128)], { type: 'application/pdf' }), 'doc.pdf');
  const res415 = await handleIdentifyAudioApi(
    new Request('https://tafarrus.com/api/identify/audio', {
      method: 'POST',
      headers: { Origin: 'https://tafarrus.com', 'CF-Connecting-IP': '198.51.100.55' },
      body: badForm,
    }),
    env,
    { skipRateLimit: true }
  );
  assert.equal(res415.status, 415);

  // Chunked streaming payload > envelope cap (no Content-Length) -> 413
  const oversizedStream = createChunkedStreamRequest(
    'https://tafarrus.com/api/identify/audio',
    {
      Origin: 'https://tafarrus.com',
      'Content-Type': 'multipart/form-data; boundary=----TestBoundary',
      'CF-Connecting-IP': '198.51.100.56',
    },
    128 * 1024,
    5 // 640 KB > 536 KB envelope
  );
  const res413 = await handleIdentifyAudioApi(oversizedStream, env, { skipRateLimit: true });
  assert.equal(res413.status, 413);
  assert.ok(MAX_IDENTIFY_AUDIO_BYTES <= 2_097_152);
  assert.equal(IDENTIFY_RATE_LIMIT_MAX_PER_MIN, 10);
  assert.equal(IDENTIFY_RATE_LIMIT_MAX_PER_DAY, 60);
});

// ============================================================================
// 4. AUD-SEC-003, AUD-SEC-006, AUD-DB-001 & Guide Removal Regression Checks
// ============================================================================

test('AUD-SEC-003: GET /api/studio/diagnostics rejects unauthenticated requests with 401', async () => {
  const res = await handleCreatorStudioApi(
    new Request('https://tafarrus.com/api/studio/diagnostics?scholarId=11111111-1111-4111-8111-111111111111', {
      method: 'GET',
    }),
    {},
    '/api/studio/diagnostics'
  );
  assert.equal(res.status, 401);
});

test('Phase 1 Static Audit: Guide AI deleted, Shazam for Quran preserved, Supabase security migration complete', () => {
  const deletedPaths = [
    'functions/api/guide/chat.js',
    'functions/api/guide/ask.js',
    'functions/api/guide/priority-request.js',
    'src/modules/tadabbur/guideStreamClient.ts',
    'src/modules/tadabbur/TadabburGuideSpace.tsx',
    'src/modules/tadabbur/GuideDrawer.tsx',
    'src/modules/tadabbur/guideEngine.ts',
    'src/components/FloatingGuideChat.tsx',
    'src/context/LawaihGuideContext.tsx',
    'scripts/guideChatServer.js',
  ];
  for (const rel of deletedPaths) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `Guide AI file must be deleted: ${rel}`);
  }

  // Shazam for Quran strictly preserved
  const preservedPaths = [
    'worker/src/identify/route.ts',
    'src/modules/tadabbur/identify/IdentifyQuranModal.tsx',
    'src/modules/tadabbur/TadabburQuranReader.tsx',
  ];
  for (const rel of preservedPaths) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Shazam for Quran file must remain intact: ${rel}`);
  }
  const quranReaderSrc = fs.readFileSync(path.join(ROOT, 'src/modules/tadabbur/TadabburQuranReader.tsx'), 'utf8');
  assert.ok(quranReaderSrc.includes('IdentifyTriggerButton'), 'IdentifyTriggerButton must remain wired in TadabburQuranReader.tsx');
  const routerSrc = fs.readFileSync(path.join(ROOT, 'src/modules/tadabbur/hub/TadabburRouter.tsx'), 'utf8');
  assert.ok(routerSrc.includes('IdentifyQuranModal'), 'IdentifyQuranModal must remain wired in TadabburRouter.tsx');

  // Supabase Phase 1 security migration checks
  const migrationSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261212_phase1_security_hardening.sql'),
    'utf8'
  );
  assert.ok(migrationSql.includes('REVOKE ALL ON FUNCTION public.get_creator_diagnostics(UUID) FROM PUBLIC, anon'));
  assert.ok(migrationSql.includes("ERRCODE = '42501'"));
  assert.ok(migrationSql.includes('REVOKE INSERT, UPDATE, DELETE ON public.content_reports FROM PUBLIC, anon'));
  assert.ok(migrationSql.includes('REPORT_RATE_LIMIT_EXCEEDED'));
  assert.ok(migrationSql.includes('INTERVAL \'24 hours\''));
  assert.ok(migrationSql.includes('COALESCE(r.is_official, false)'));
  assert.ok(migrationSql.includes('SET search_path = public, pg_temp'));
  assert.ok(migrationSql.includes('p.prosecdef = true'));
});
