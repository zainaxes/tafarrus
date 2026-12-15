#!/usr/bin/env node
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const dist = path.resolve(__dirname, '..', 'dist');
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const shots = process.env.TOOLS_STUDIO_SHOTS || '';
if (shots) fs.mkdirSync(shots, { recursive: true });

const SCHOLAR_UUID = '11111111-1111-4111-8111-111111111111';
const USER_UUID = '22222222-2222-4222-8222-222222222222';
const REJ_TRACK_UUID = '33333333-3333-4333-8333-333333333333';
const LIVE_TRACK_UUID = '44444444-4444-4444-8444-444444444444';

function makeValidWavBuffer(durationSec = 1) {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  buf.fill(128, 44);
  return buf;
}

const snapshot = {
  categories: [{ id: 'c1', name: 'Quran', slug: 'quran', track_count: 1, is_active: true }],
  reciters: [
    {
      id: SCHOLAR_UUID,
      name: 'Qari Test Scholar',
      slug: 'qari-test-scholar',
      bio: 'Verified Qari',
      avatar_url: '',
      is_verified_sunni: true,
      verified_badge: true,
      is_active: true,
    },
  ],
  tracks: [
    {
      id: LIVE_TRACK_UUID,
      title: 'Surah Al-Fatihah',
      category_id: 'c1',
      category_slug: 'quran',
      category: { id: 'c1', name: 'Quran', slug: 'quran', is_active: true },
      reciter_id: SCHOLAR_UUID,
      reciter: { id: SCHOLAR_UUID, name: 'Qari Test Scholar', slug: 'qari-test-scholar', is_verified_sunni: true, is_active: true },
      duration_sec: 120,
      audio_64k_url: 'https://cdn.taffarus.com/q1.mp3',
      surah_number: 1,
      status: 'published',
      is_active: true,
      is_featured: true,
      is_verified: true,
      created_at: '2026-12-01T00:00:00.000Z',
    },
  ],
  books: [],
  authors: [],
  homeSections: [],
  liveStreams: [],
  moderationRules: [],
  fetchedAt: Date.now(),
};

async function withServer(fn) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const target = path.resolve(dist, '.' + pathname);
    const filePath =
      target.startsWith(dist + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile()
        ? target
        : path.join(dist, 'index.html');
    const ext = path.extname(filePath);
    const type =
      ext === '.html'
        ? 'text/html; charset=utf-8'
        : ext === '.js'
        ? 'application/javascript; charset=utf-8'
        : ext === '.css'
        ? 'text/css'
        : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const { port } = server.address();
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

async function attachMocks(page, origin, opts = {}) {
  const state = {
    signedIn: Boolean(opts.signedIn),
    uploads: [
      {
        id: REJ_TRACK_UUID,
        title: 'Draft Naat Needs Fix',
        category_slug: 'naat',
        cover_url: null,
        duration_sec: 90,
        media_type: 'audio',
        clip_source: 'virtual_extract',
        moderation_status: 'rejected',
        moderation_reason: 'Clarify attribution in title before review',
        hot_play_count: 0,
        created_at: '2026-12-10T00:00:00.000Z',
      },
      {
        id: LIVE_TRACK_UUID,
        title: 'Verified Bayan Clip',
        category_slug: 'bayans',
        cover_url: null,
        duration_sec: 140,
        media_type: 'audio',
        clip_source: 'virtual_extract',
        moderation_status: 'published',
        moderation_reason: null,
        hot_play_count: 42,
        created_at: '2026-12-11T00:00:00.000Z',
      },
    ],
    uploadInitAttempt: 0,
    patchBodies: [],
    deletedIds: [],
  };

  await page.addInitScript(({ snap, userId, isSignedIn }) => {
    localStorage.setItem('lawaih_cache_schema_version', '2026-12-08-v1');
    localStorage.setItem('lawaih_remote_catalog_v16', JSON.stringify(snap));
    if (isSignedIn) {
      const storageKey = 'lawaih-creator-auth-v1';
      const nowSec = Math.floor(Date.now() / 1000);
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          access_token: 'mock-access-token',
          refresh_token: 'mock-refresh-token',
          expires_in: 3600,
          expires_at: nowSec + 3600,
          token_type: 'bearer',
          user: {
            id: userId,
            aud: 'authenticated',
            role: 'authenticated',
            email: 'tester@taffarus.org',
            user_metadata: { full_name: 'Test Creator' },
          },
        })
      );
    }
  }, { snap: snapshot, userId: USER_UUID, isSignedIn: Boolean(opts.signedIn) });

  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const u = new URL(url);
    const local = url.startsWith(origin);

    if (local && u.pathname === '/sw.js') {
      return route.abort();
    }

    if (u.pathname === '/api/catalog-snapshot') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snapshot) });
    }

    if (u.pathname === '/api/uploads/mine') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, data: { items: state.uploads } }),
      });
    }

    if (u.pathname.startsWith('/api/uploads/init')) {
      state.uploadInitAttempt += 1;
      if (state.uploadInitAttempt === 1) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, error: 'Simulated upload server outage' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          data: {
            upload_id: '55555555-5555-4555-8555-555555555555',
            r2_key: `uploads/${USER_UUID}/mock.wav`,
            upload_url: '/api/uploads/part?key=mock',
            media_type: 'audio',
          },
        }),
      });
    }

    if (u.pathname.startsWith('/api/uploads/part')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, data: { r2_key: `uploads/${USER_UUID}/mock.wav` } }),
      });
    }

    if (u.pathname === '/api/uploads/commit') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          data: {
            track: {
              id: '66666666-6666-4666-8666-666666666666',
              moderation_status: 'scanning',
              moderation_reason: null,
            },
          },
        }),
      });
    }

    if (u.pathname.startsWith('/api/uploads/') && route.request().method() === 'PATCH') {
      const id = decodeURIComponent(u.pathname.split('/').pop() || '');
      const body = JSON.parse(route.request().postData() || '{}');
      state.patchBodies.push({ id, body });
      state.uploads = state.uploads.map((item) =>
        item.id === id
          ? {
              ...item,
              title: body.title || item.title,
              category_slug: body.category_slug || item.category_slug,
              moderation_status: body.resubmit ? 'scanning' : item.moderation_status,
              moderation_reason: body.resubmit ? null : item.moderation_reason,
            }
          : item
      );
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, data: { track: state.uploads.find((x) => x.id === id) } }),
      });
    }

    if (u.pathname.startsWith('/api/uploads/') && route.request().method() === 'DELETE') {
      const id = decodeURIComponent(u.pathname.split('/').pop() || '');
      state.deletedIds.push(id);
      state.uploads = state.uploads.filter((x) => x.id !== id);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    }

    if (u.pathname === '/api/studio/diagnostics') {
      const authHeader = route.request().headers()['authorization'] || '';
      if (!authHeader.startsWith('Bearer ')) {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Unauthorized' }) });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          algorithmic_tier: 2,
          summary: {
            total_plays: 420,
            avg_save_rate: 0.25,
            avg_completion_rate: 0.72,
            avg_early_skip_rate: 0.08,
            avg_lamhat_conversion_rate: 0.14,
          },
          tracks: [
            {
              track_id: LIVE_TRACK_UUID,
              title: 'Verified Bayan Clip',
              category_slug: 'bayans',
              duration_sec: 180,
              total_plays: 320,
              save_rate: 0.3,
              completion_rate: 0.75,
              early_skip_rate: 0.06,
              lamhat_conversion_rate: 0.15,
              top_hook_sec: 30,
              top_hook_rewinds: 18,
              rewind_buckets: [
                { bucket_sec: 0, rewind_count: 2 },
                { bucket_sec: 15, rewind_count: 5 },
                { bucket_sec: 30, rewind_count: 18 },
                { bucket_sec: 45, rewind_count: 6 },
              ],
            },
            {
              track_id: REJ_TRACK_UUID,
              title: 'Quiet Lecture No Replays',
              category_slug: 'bayans',
              duration_sec: 200,
              total_plays: 100,
              save_rate: 0.1,
              completion_rate: 0.6,
              early_skip_rate: 0.12,
              lamhat_conversion_rate: 0.05,
              top_hook_sec: 0,
              top_hook_rewinds: 0,
              rewind_buckets: [],
            },
          ],
        }),
      });
    }

    if (u.pathname === '/api/v1/creator/payouts') {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'Role restricted to verified Creators' }),
      });
    }

    if (u.hostname.includes('supabase.co')) {
      if (u.pathname.endsWith('/auth/v1/user')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ id: USER_UUID, email: 'tester@taffarus.org', aud: 'authenticated', role: 'authenticated' }),
        });
      }
      if (u.pathname.endsWith('/auth/v1/recover')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      if (u.pathname.includes('/rest/v1/creator_profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: USER_UUID,
            display_name: 'Test Creator',
            slug: 'test-creator',
            bio: 'Verified archivist',
            avatar_url: null,
            banner_url: null,
          }),
        });
      }
      if (u.pathname.includes('/rest/v1/reciters')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(snapshot.reciters),
        });
      }
      if (u.pathname.includes('/rest/v1/tracks')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(snapshot.tracks),
        });
      }
      if (u.pathname.includes('/rest/v1/categories')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(snapshot.categories),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }

    if (!local) return route.abort();
    return route.continue();
  });

  return state;
}

(async () => {
  await withServer(async (origin) => {
    const browser = await chromium.launch({
      executablePath: CHROMIUM_PATH,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const pageErrors = [];

    try {
      // 1. S35-S37 Daily Tools + S38 Guest Account + S41 Guest Studio Gate (390px)
      const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const guestPage = await guestCtx.newPage();
      guestPage.on('pageerror', (e) => pageErrors.push(e.message));
      await attachMocks(guestPage, origin, { signedIn: false });

      // S35 Salah & Qibla
      await guestPage.goto(`${origin}/tools/salah`, { waitUntil: 'domcontentloaded' });
      await guestPage.getByLabel(/Change location, current/i).waitFor({ timeout: 15000 });
      await guestPage.goto(`${origin}/tools/qibla`, { waitUntil: 'domcontentloaded' });
      await guestPage.getByTestId('qibla-calibration-note').waitFor({ timeout: 15000 });

      // S36 Hijri
      await guestPage.goto(`${origin}/tools/hijri`, { waitUntil: 'domcontentloaded' });
      await guestPage.locator('text=/Local date adjustment/i').first().waitFor({ timeout: 15000 });
      const hijriBody = await guestPage.innerText('body');
      assert.ok(!hijriBody.includes('gold-marked'), 'Hijri screen should not rely on gold-marked prose');
      if (shots) await guestPage.screenshot({ path: path.join(shots, 'hijri-390.png') });

      // S37 Tasbih debounce & reset cancel
      await guestPage.goto(`${origin}/tools/tasbih`, { waitUntil: 'domcontentloaded' });
      const tapBtn = guestPage.getByLabel(/Increment tasbih count/i);
      await tapBtn.waitFor({ timeout: 15000 });
      await tapBtn.click();
      await tapBtn.click(); // fast bounce < 120ms ignored
      await guestPage.waitForTimeout(150);
      await tapBtn.click();
      const countText = await guestPage.locator('body').innerText();
      assert.ok(countText.includes('2\n/ 33') || countText.includes('2\n'), `Expected debounced count 2, got excerpt: ${countText.slice(0, 220)}`);
      await guestPage.getByRole('button', { name: /Enable quiet mode/i }).waitFor({ timeout: 5000 });
      await guestPage.getByText('Reset').click();
      await guestPage.getByRole('button', { name: /Cancel reset/i }).waitFor({ timeout: 5000 });
      console.log('PASS S35-S37 Daily Tools');

      // S38 Account Sign-in Cancellation + Inline Validation + Password Recovery
      await guestPage.goto(`${origin}/profile?error=access_denied`, { waitUntil: 'domcontentloaded' });
      await guestPage.locator('text=Sign-in was cancelled').waitFor({ timeout: 15000 });
      await guestPage.getByLabel('Email').fill('bad-email');
      await guestPage.getByRole('button', { name: /Sign In with Password/i }).click();
      await guestPage.locator('text=Enter a valid email address.').waitFor({ timeout: 5000 });
      await guestPage.getByLabel('Email').fill('listener@taffarus.org');
      await guestPage.getByTestId('profile-forgot-password-btn').click();
      await guestPage.locator('text=/Password recovery link sent to listener@taffarus.org/').waitFor({ timeout: 5000 });

      // S41 Guest Gate in Creator Studio
      await guestPage.goto(`${origin}/studio`, { waitUntil: 'domcontentloaded' });
      await guestPage.getByTestId('studio-auth-gate').waitFor({ timeout: 15000 });
      assert.equal(await guestPage.getByTestId('studio-clip-publisher').count(), 0);
      if (shots) await guestPage.screenshot({ path: path.join(shots, 'studio-guest-390.png') });
      console.log('PASS S38 Guest & S41 Studio Gate');
      await guestCtx.close();

      // 2. Signed-in S39 Upload, S40 My Uploads, S41 Creator Studio
      const authCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const authPage = await authCtx.newPage();
      authPage.on('pageerror', (e) => pageErrors.push(e.message));
      const mockState = await attachMocks(authPage, origin, { signedIn: true });

      // S39 Upload format rejection, draft persistence & retry
      await authPage.goto(`${origin}/upload`, { waitUntil: 'domcontentloaded' });
      await authPage.getByTestId('upload-route-books-btn').waitFor({ timeout: 15000 });
      const submitBtn = authPage.getByTestId('upload-submit-button');
      assert.ok((await submitBtn.innerText()).includes('Submit for review'));

      // Reject PDF & suggest book portal
      await authPage.getByTestId('upload-file-input').setInputFiles({
        name: 'kitab.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n'),
      });
      await authPage.getByTestId('upload-error-banner').waitFor({ timeout: 5000 });

      // Select valid WAV -> fail once -> keep metadata & retry -> succeed
      await authPage.getByTestId('upload-file-input').setInputFiles({
        name: 'tilawat-sample.wav',
        mimeType: 'audio/wav',
        buffer: makeValidWavBuffer(1),
      });
      await authPage.getByLabel('Title').fill('Tilawat Draft Persistence');
      await submitBtn.click();
      await authPage.getByTestId('upload-retry-button').waitFor({ timeout: 8000 });
      assert.equal(await authPage.getByLabel('Title').inputValue(), 'Tilawat Draft Persistence');
      await authPage.getByTestId('upload-retry-button').click();
      await authPage.locator('text=Submitted for moderation review').waitFor({ timeout: 8000 });
      if (shots) await authPage.screenshot({ path: path.join(shots, 'upload-390.png') });
      console.log('PASS S39 Upload Validation, Draft & Retry');

      // S40 My Uploads: rejection reason, unsaved edit guard, focus restore, Fix & resubmit, Delete in More
      await authPage.goto(`${origin}/profile`, { waitUntil: 'domcontentloaded' });
      await authPage.getByTestId(`upload-rejection-reason-${REJ_TRACK_UUID}`).waitFor({ timeout: 15000 });

      // Delete must not be shown outside More menu
      assert.equal(await authPage.getByTestId(`upload-delete-${LIVE_TRACK_UUID}`).count(), 0);
      await authPage.getByTestId(`upload-more-${LIVE_TRACK_UUID}`).click();
      await authPage.getByTestId(`upload-delete-${LIVE_TRACK_UUID}`).click();
      await authPage.getByTestId('upload-delete-cancel-btn').click();
      // Cancel delete -> confirm not deleted
      assert.equal(mockState.deletedIds.length, 0);

      // Edit unsaved-change protection + Discard
      await authPage.getByTestId(`upload-edit-${LIVE_TRACK_UUID}`).click();
      await authPage.getByLabel('Upload title').fill('Modified Unsaved Title');
      await authPage.getByTestId('upload-edit-cancel-btn').click();
      await authPage.getByTestId('upload-discard-confirm').waitFor({ timeout: 5000 });
      await authPage.getByTestId('upload-discard-confirm-btn').click();
      const focusedTestId = await authPage.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      assert.equal(focusedTestId, `upload-edit-${LIVE_TRACK_UUID}`);

      // Fix and resubmit rejected item
      await authPage.getByTestId(`upload-fix-resubmit-${REJ_TRACK_UUID}`).click();
      await authPage.getByLabel('Upload title').fill('Corrected Attributed Naat');
      await authPage.getByTestId('upload-edit-save-btn').click();
      await authPage.getByTestId('profile-toast').waitFor({ timeout: 5000 });
      assert.ok(mockState.patchBodies.some((p) => p.id === REJ_TRACK_UUID && p.body.resubmit === true));
      if (shots) await authPage.screenshot({ path: path.join(shots, 'profile-uploads-390.png') });
      console.log('PASS S40 My Uploads & Moderation Resubmit');

      // S41 Creator Studio signed-in analytics, clip gating, no synthetic bars, restricted payout
      await authPage.setViewportSize({ width: 1280, height: 800 });
      await authPage.goto(`${origin}/studio`, { waitUntil: 'domcontentloaded' });
      await authPage.getByTestId('studio-clip-select-prompt').waitFor({ timeout: 15000 });
      assert.equal(await authPage.getByTestId('studio-clip-publisher').count(), 0);

      // Track without rewind_buckets -> no synthetic bars
      await authPage.getByTestId(`studio-release-${REJ_TRACK_UUID}`).click();
      await authPage.getByTestId('studio-no-replay-buckets').waitFor({ timeout: 5000 });
      assert.equal(await authPage.getByTestId('studio-rewind-chart').count(), 0);

      // Track with real rewind_buckets -> real normalized bars <= 100%
      await authPage.getByTestId(`studio-release-${LIVE_TRACK_UUID}`).click();
      await authPage.getByTestId('studio-rewind-chart').waitFor({ timeout: 5000 });
      const maxBarRatio = await authPage.evaluate(() => {
        const chart = document.querySelector('[data-testid="studio-rewind-chart"]');
        if (!chart) return 0;
        const chartHeight = chart.getBoundingClientRect().height;
        const bars = Array.from(chart.querySelectorAll('button'));
        return Math.max(...bars.map((b) => b.getBoundingClientRect().height / chartHeight));
      });
      assert.ok(maxBarRatio > 0 && maxBarRatio <= 1.01, `Expected bounded chart ratio, got ${maxBarRatio}`);

      // Payouts restricted state
      await authPage.getByRole('button', { name: 'Payouts' }).click();
      await authPage.getByTestId('studio-payout-restricted').waitFor({ timeout: 5000 });
      if (shots) await authPage.screenshot({ path: path.join(shots, 'studio-signed-in-1280.png') });
      console.log('PASS S41 Creator Studio Analytics & Payouts');
      await authCtx.close();

      assert.equal(pageErrors.length, 0, `Unexpected pageerrors: ${pageErrors.join(' | ')}`);
    } finally {
      await browser.close();
    }
  });
})();
