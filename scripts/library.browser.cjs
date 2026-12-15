#!/usr/bin/env node
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const dist = path.resolve(__dirname, '..', 'dist');
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const shots = process.env.LIBRARY_SHOTS || '';
if (shots) fs.mkdirSync(shots, { recursive: true });

const snapshot = {
  categories: [
    { id: 'c1', name: 'Quran', slug: 'quran', track_count: 2 },
    { id: 'c2', name: 'Bayans', slug: 'bayans', track_count: 1 },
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
  ],
  tracks: [
    {
      id: 'q1',
      title: 'Surah Al-Fatihah',
      category_id: 'c1',
      category_slug: 'quran',
      category: { id: 'c1', name: 'Quran', slug: 'quran' },
      reciter_id: 'r1',
      reciter: { id: 'r1', name: 'Qari Mishary Rashid Alafasy', slug: 'alafasy', is_verified_sunni: true },
      duration_sec: 120,
      audio_64k_url: 'https://cdn.taffarus.com/q1.mp3',
      surah_number: 1,
      is_featured: true,
      is_verified: true,
      created_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'q18',
      title: 'Surah Al-Kahf',
      category_id: 'c1',
      category_slug: 'quran',
      category: { id: 'c1', name: 'Quran', slug: 'quran' },
      reciter_id: 'r1',
      reciter: { id: 'r1', name: 'Qari Mishary Rashid Alafasy', slug: 'alafasy', is_verified_sunni: true },
      duration_sec: 1800,
      audio_64k_url: 'https://cdn.taffarus.com/q18.mp3',
      surah_number: 18,
      is_featured: false,
      is_verified: true,
      created_at: '2026-12-02T00:00:00.000Z',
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
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

withServer(async (base) => {
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.routeWebSocket('**/*', () => {});
    await ctx.route('**/*', async (r) => {
      const req = r.request();
      const u = new URL(req.url());
      if (u.origin === base) {
        if (u.pathname === '/sw.js') return r.abort();
        if (u.pathname === '/api/recap/monthly') {
          return r.fulfill({ status: 404, json: { error: 'Not found' } });
        }
        const file = path.resolve(dist, req.isNavigationRequest() || !path.extname(u.pathname) ? 'index.html' : '.' + u.pathname);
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
    }, snapshot);

    // S18 & S19 Library tabs + storage breakdown
    await p.goto(base + '/library');
    await p.getByRole('button', { name: /Tracks \(0\)/ }).waitFor({ timeout: 8000 });
    await p.getByRole('button', { name: /Playlists \(0\)/ }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: /Following \(0\)/ }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: /Downloads \(0\)/ }).waitFor({ timeout: 3000 });
    await p.getByTestId('library-storage-summary').waitFor({ timeout: 3000 });
    assert.match(await p.getByTestId('library-storage-summary').innerText(), /This app:/);
    if (shots) await p.screenshot({ path: path.join(shots, 'library-390.png') });
    console.log('PASS S18 & S19 Library');

    // S20 New playlist -> Add tracks + Rename Cancel
    await p.getByRole('button', { name: 'New playlist' }).click();
    await p.getByRole('button', { name: 'Add tracks' }).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'Rename' }).click();
    await p.getByRole('button', { name: 'Cancel' }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Cancel' }).click();
    console.log('PASS S20 Playlist');

    // S21 Importer: tracklist review with Duplicate & Missing detection
    await p.goto(base + '/library');
    await p.getByRole('button', { name: 'Import' }).click();
    await p.getByRole('button', { name: /Paste tracklist/i }).click();
    await p.fill('#migration-text-input', 'Surah Al-Fatihah\nSurah Al-Fatihah\nCompletelyUnknownXYZItem999');
    await p.getByRole('button', { name: 'Match to Taffarus catalog' }).click();
    await p.getByText(/duplicate/i).first().waitFor({ timeout: 6000 });
    await p.getByText(/missing/i).first().waitFor({ timeout: 3000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'importer-review-390.png') });
    await p.getByRole('button', { name: 'Close importer' }).click();
    console.log('PASS S21 Importer');

    // S22 Halqah vs Blend clarity & guest notice
    await p.goto(base + '/halqah');
    await p.getByText('Listen together now').waitFor({ timeout: 5000 });
    await p.getByTestId('halqah-guest-notice').waitFor({ timeout: 3000 });
    await p.goto(base + '/blend');
    await p.getByText('Make a shared playlist').waitFor({ timeout: 5000 });
    await p.getByTestId('blend-guest-notice').waitFor({ timeout: 3000 });
    console.log('PASS S22 Halqah & Blend');

    // S23 Recap: suppresses invented time when no measured listening seconds exist, shows real minutes when present
    await p.goto(base + '/recap');
    await p.getByTestId('recap-empty-state').waitFor({ timeout: 6000 });
    assert.equal(await p.getByRole('button', { name: 'Save image' }).count(), 0, 'Must suppress time export when unmeasured');

    await p.evaluate(() => {
      localStorage.setItem('taffarus_measured_listen_v1', JSON.stringify({
        totalSeconds: 195,
        quranSeconds: 195,
        lectureSeconds: 0,
        naatSeconds: 0,
        tracks: {
          q1: {
            trackId: 'q1',
            title: 'Surah Al-Fatihah',
            reciterName: 'Qari Mishary Rashid Alafasy',
            reciterAvatar: null,
            coverUrl: null,
            categorySlug: 'quran',
            seconds: 195,
            lastPlayedAt: Date.now(),
          },
        },
      }));
    });
    await p.reload();
    await p.getByText('3 minutes').waitFor({ timeout: 6000 });
    await p.getByText('Measured listening time').waitFor({ timeout: 3000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'recap-measured-390.png') });
    console.log('PASS S23 Recap');

    assert.equal(errors.length, 0, `Unexpected pageerrors: ${errors.join('; ')}`);
    await ctx.close();
  } finally {
    await browser.close();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
