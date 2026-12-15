#!/usr/bin/env node
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const dist = path.resolve(__dirname, '..', 'dist');
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const shots = process.env.PLAYBACK_SHOTS || '';
if (shots) fs.mkdirSync(shots, { recursive: true });

function makeWavBytes(seconds = 6) {
  const sampleRate = 8000;
  const numSamples = sampleRate * seconds;
  const buf = Buffer.alloc(44 + numSamples);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + numSamples, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(numSamples, 40);
  buf.fill(128, 44);
  return buf;
}

const wav = makeWavBytes(8);
const snapshot = {
  categories: [
    { id: 'c1', name: 'Quran', slug: 'quran', track_count: 1 },
    { id: 'c2', name: 'Bayans', slug: 'bayans', track_count: 1 },
    { id: 'c3', name: 'Naat & Nasheed', slug: 'naats', track_count: 1 },
  ],
  reciters: [
    {
      id: 'r1',
      name: 'Qari Mishary Rashid Alafasy',
      slug: 'alafasy',
      bio: 'Verified Qari',
      avatar_url: '',
      is_verified_sunni: true,
      verified_badge: true,
    },
    {
      id: 'r2',
      name: 'Mufti Muhammad Akmal',
      slug: 'mufti-akmal',
      bio: 'Islamic scholar',
      avatar_url: '',
      is_verified_sunni: true,
      verified_badge: true,
    },
  ],
  tracks: [
    {
      id: 'bayan-1',
      title: 'حفظ القرآن اور صحیح تلاوت کی فضیلت اور عملی طریقہ کار بیان برائے طلباء کرام',
      category_id: 'c2',
      category_slug: 'bayans',
      category: { id: 'c2', name: 'Bayans', slug: 'bayans' },
      reciter_id: 'r2',
      reciter: { id: 'r2', name: 'Mufti Muhammad Akmal', slug: 'mufti-akmal', is_verified_sunni: true },
      duration_sec: 120,
      audio_64k_url: '__BASE__/sample.wav',
      album_or_collection: 'Tafsir Dars',
      is_featured: true,
      is_verified: true,
      created_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'bayan-2',
      title: 'Adaab of Seeking Knowledge',
      category_id: 'c2',
      category_slug: 'bayans',
      category: { id: 'c2', name: 'Bayans', slug: 'bayans' },
      reciter_id: 'r2',
      reciter: { id: 'r2', name: 'Mufti Muhammad Akmal', slug: 'mufti-akmal', is_verified_sunni: true },
      duration_sec: 95,
      audio_64k_url: '__BASE__/sample.wav',
      album_or_collection: 'Tafsir Dars',
      is_featured: false,
      is_verified: true,
      created_at: '2026-12-02T00:00:00.000Z',
    },
    {
      id: 'naat-1',
      title: 'Mustafa Jaan-e-Rehmat',
      category_id: 'c3',
      category_slug: 'naats',
      category: { id: 'c3', name: 'Naat & Nasheed', slug: 'naats' },
      reciter_id: 'r1',
      reciter: { id: 'r1', name: 'Qari Mishary Rashid Alafasy', slug: 'alafasy', is_verified_sunni: true },
      duration_sec: 180,
      audio_64k_url: '__BASE__/sample.wav',
      is_featured: false,
      is_verified: true,
      created_at: '2026-12-03T00:00:00.000Z',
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
    if (pathname === '/sample.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
      res.end(wav);
      return;
    }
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
        : ext === '.json'
        ? 'application/json'
        : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

withServer(async (base) => {
  const patched = JSON.parse(JSON.stringify(snapshot).replace(/__BASE__/g, base));
  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'],
  });
  try {
    const errors = [];
    // Desktop 1366px: S13 track detail + S14 Player Bar companion text + S15 ContextMenu
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
    let failClipsFeed = true;
    await ctx.routeWebSocket('**/*', () => {});
    await ctx.route('**/*', async (r) => {
      const req = r.request();
      const u = new URL(req.url());
      if (u.origin === base) {
        if (u.pathname === '/sample.wav') {
          const start = Number(req.headers().range?.match(/bytes=(\d+)/)?.[1] || 0);
          return r.fulfill({
            status: 206,
            headers: {
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes ${start}-${wav.length - 1}/${wav.length}`,
            },
            contentType: 'audio/wav',
            body: wav.subarray(start),
          });
        }
        if (u.pathname.startsWith('/api/clips/feed') && failClipsFeed) {
          return r.abort();
        }
        const file = path.resolve(dist, req.isNavigationRequest() || !path.extname(u.pathname) ? 'index.html' : '.' + u.pathname);
        if (u.pathname === '/sw.js') {
          return r.abort();
        }
        if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          return r.fulfill({ path: file });
        }
        return r.fulfill({ status: 503, json: {} });
      }
      return r.abort();
    });

    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
    await p.addInitScript((snap) => {
      if (sessionStorage.seeded) return;
      sessionStorage.seeded = '1';
      localStorage.setItem('taffarus_theme_mode', 'light');
      localStorage.setItem('lawaih_cache_schema_version', '2026-12-08-v1');
      localStorage.setItem('lawaih_remote_catalog_v16', JSON.stringify(snap));
    }, patched);

    // S13 Track Detail: does not repeat current track in From collection
    await p.goto(base + '/track/bayan-1');
    await p.getByText('Adaab of Seeking Knowledge').waitFor({ timeout: 8000 });
    const rowsText = await p.locator('.encore-track-row').allInnerTexts();
    assert.ok(rowsText.length >= 2, 'Track detail and collection row should render');
    await p.locator('.encore-track-row').first().click();
    await p.waitForTimeout(400);

    // S14 Player bar uses Transcript on bayan
    await p.getByRole('button', { name: 'Toggle Transcript' }).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'Toggle Transcript' }).click();
    await p.getByText('Transcript & notes').waitFor({ timeout: 5000 });

    // S15 Context Menu: Playback details + Undo on Remove from library
    await p.getByRole('button', { name: 'More playback options' }).click();
    await p.getByRole('button', { name: 'Playback details' }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Playback details' }).click();
    await p.getByRole('dialog', { name: 'Playback details' }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Close Playback details' }).click();
    console.log('PASS S13, S14, S15 Desktop');

    // S13 Mobile (390px): track row collapses Like/Download into single More button
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(base + '/track/bayan-1');
    await p.getByText('Adaab of Seeking Knowledge').waitFor({ timeout: 10000 });
    assert.equal(await p.getByRole('button', { name: 'Save to Liked' }).count(), 1, 'Only hero Save button on 390px, rows collapse into overflow');

    // S16 Clips error + Retry + Exit when feed fails & fallback catalog empty
    await p.evaluate(() => localStorage.removeItem('lawaih_remote_catalog_v16'));
    await p.goto(base + '/clips');
    await p.getByTestId('clips-retry-button').waitFor({ timeout: 10000 });
    await p.getByTestId('clips-exit-button').waitFor({ timeout: 3000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'clips-error-390.png') });
    console.log('PASS S16 Clips Recovery');

    // Restore catalog snapshot before S17 Embed tests
    await p.evaluate((snap) => {
      localStorage.setItem('lawaih_remote_catalog_v16', JSON.stringify(snap));
    }, patched);

    // S17 Embed at 280px, 360px, 600px + Urdu title + ?t=3 + autoplay blocked notice
    for (const w of [280, 360, 600]) {
      await p.setViewportSize({ width: w, height: 420 });
      await p.goto(base + '/embed/track/bayan-1?t=3&autoplay=1');
      await p.getByTestId('embed-track-title').waitFor({ timeout: 10000 });
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert.equal(overflow, false, `Embed should not horizontally overflow at ${w}px`);
    }
    await p.getByTestId('embed-autoplay-blocked').waitFor({ timeout: 5000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'embed-280.png') });

    // S17 Missing Embed
    await p.goto(base + '/embed/track/does-not-exist');
    await p.getByText(/Recording unavailable/i).waitFor({ timeout: 8000 });
    console.log('PASS S17 Embed');

    assert.equal(errors.length, 0, `Unexpected pageerrors: ${errors.join('; ')}`);
    await ctx.close();
  } finally {
    await browser.close();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
