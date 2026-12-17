const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8143';
const shots = process.env.DISCOVERY_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

const categories = [
  { id: 'cat-q', name: 'Quran', slug: 'quran', is_active: true },
  { id: 'cat-b', name: 'Bayans', slug: 'bayans', is_active: true },
  { id: 'cat-a', name: 'Azkar', slug: 'azkar', is_active: true },
  { id: 'cat-r', name: '24/7 Live Radios', slug: 'radios', is_active: true },
];
const reciters = [
  {
    id: 'rec-1',
    name: 'Shaykh Muhammad ibn Abdul-Wahhab Al-Hanafi Al-Qadri',
    slug: 'shaykh-qadri',
    verified_badge: true,
    is_active: true,
  },
  {
    id: 'rec-2',
    name: 'Qari Mishary Rashid Alafasy',
    slug: 'mishary-alafasy',
    verified_badge: true,
    is_active: true,
  },
];
const tracks = [
  {
    id: 'tr-1',
    title: 'Surah Al-Fatihah',
    category: categories[0],
    category_slug: 'quran',
    category_id: 'cat-q',
    reciter: reciters[1],
    reciter_id: 'rec-2',
    album_or_collection: 'Complete Mushaf Alafasy',
    cover_url: null,
    duration_sec: 120,
    audio_64k_url: base + '/sample.wav',
    status: 'published',
    surah_number: 1,
    media_type: 'audio',
    is_active: true,
  },
  {
    id: 'tr-2',
    title: 'Surah Al-Baqarah',
    category: categories[0],
    category_slug: 'quran',
    category_id: 'cat-q',
    reciter: reciters[1],
    reciter_id: 'rec-2',
    album_or_collection: 'Complete Mushaf Alafasy',
    cover_url: null,
    duration_sec: 300,
    audio_64k_url: base + '/sample.wav',
    status: 'published',
    surah_number: 2,
    media_type: 'audio',
    is_active: true,
  },
  {
    id: 'tr-3',
    title: 'Morning Azkar (Sabah)',
    category: categories[2],
    category_slug: 'azkar',
    category_id: 'cat-a',
    reciter: reciters[0],
    reciter_id: 'rec-1',
    album_or_collection: 'Daily Adhkar Collection',
    cover_url: '/categories/dua-ramzan.webp',
    duration_sec: 240,
    audio_64k_url: base + '/sample.wav',
    status: 'published',
    media_type: 'audio',
    is_active: true,
  },
  {
    id: 'tr-4',
    title: 'Evening Azkar (Masaa)',
    category: categories[2],
    category_slug: 'azkar',
    category_id: 'cat-a',
    reciter: reciters[0],
    reciter_id: 'rec-1',
    album_or_collection: 'Daily Adhkar Collection',
    cover_url: '/categories/dua-ramzan.webp',
    duration_sec: 260,
    audio_64k_url: base + '/sample.wav',
    status: 'published',
    media_type: 'audio',
    is_active: true,
  },
];
const liveStreams = [
  {
    id: 'makkah',
    title: 'Makkah Haram Live',
    subtitle: '24/7 Masjid al-Haram',
    stream_url: base + '/sample.wav',
    cover_url: '/categories/haramain-hajj.webp',
  },
];

const snapshot = {
  categories,
  tracks,
  reciters,
  authors: [],
  books: [],
  liveStreams,
  homeSections: [],
  moderationRules: [],
  appConfig: {},
  updatedAt: Date.now(),
};

const wav = Buffer.alloc(44 + 120 * 8000, 128);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32);
wav.writeUInt16LE(8, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--mute-audio'],
  });
  try {
    const ctx = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    const errors = [];
    let delayCharts = false;
    let failBooksSearch = false;
    let coursePostMode = 'network_error';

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
              'Content-Range': 'bytes ' + start + '-' + (wav.length - 1) + '/' + wav.length,
            },
            contentType: 'audio/wav',
            body: wav.subarray(start),
          });
        }
        if (u.pathname === '/api/explore/charts') {
          if (delayCharts) await new Promise((res) => setTimeout(res, 700));
          return r.abort();
        }
        if (u.pathname === '/api/tadabbur/search/unified') {
          return r.fulfill({ status: 200, json: { topics: [], quran: [], hadiths: [], media: [] } });
        }
        const file = path.resolve(dist, req.isNavigationRequest() ? 'index.html' : '.' + u.pathname);
        if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          return r.fulfill({ path: file });
        }
        return r.fulfill({ status: 503, json: {} });
      }
      if (u.hostname.endsWith('.supabase.co')) {
        if (u.pathname.endsWith('/public_verified_reciters') && u.searchParams.has('slug')) {
          return r.fulfill({ json: [] });
        }
        if (u.pathname.endsWith('/public_verified_authors') && u.searchParams.has('slug')) {
          const slug = u.searchParams.get('slug').slice(3);
          return r.fulfill({ json: [{ id: 'author-' + slug, name: slug.replaceAll('-', ' '), slug }] });
        }
        if (u.pathname.endsWith('/public_verified_books') && u.searchParams.has('author_id')) {
          const author_id = u.searchParams.get('author_id').slice(3);
          return r.fulfill({ json: author_id === 'author-example-author' ? [
            { id: 'published-book', title: 'A guide to study', author_id, language: 'English' },
          ] : [] });
        }
        if (u.pathname.includes('course_waitlist')) {
          if (coursePostMode === 'duplicate') {
            return r.fulfill({
              status: 409,
              json: { code: '23505', message: 'duplicate key value violates unique constraint' },
            });
          }
          if (coursePostMode === 'ok') {
            return r.fulfill({ status: 201, json: {} });
          }
          return r.abort();
        }
        if (failBooksSearch && u.pathname.includes('books')) {
          return r.abort();
        }
        return r.abort();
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

    // S02 Explore (390px)
    await p.goto(base + '/explore');
    await p.getByTestId('explore-release-card').first().waitFor({ timeout: 10000 });
    const releaseBox = await p.getByTestId('explore-release-card').first().boundingBox();
    const waitlistBox = await p.getByTestId('explore-courses-waitlist').boundingBox();
    assert.ok(releaseBox && waitlistBox && releaseBox.y < waitlistBox.y, 'Release should appear before Courses waitlist');
    assert.ok(releaseBox.y < 600, `Playable release should be above the fold at 390px (y=${releaseBox.y})`);
    await p.getByTestId('release-fallback-cover').first().waitFor({ timeout: 3000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'explore-390.png') });
    console.log('PASS S02 Explore');

    // S04 Charts
    await p.goto(base + '/explore/charts');
    await p.getByTestId('explore-charts-meta').waitFor({ timeout: 8000 });
    const metaText = await p.getByTestId('explore-charts-meta').innerText();
    assert.match(metaText, /Scope:/i);
    assert.match(metaText, /Ranked by/i);
    delayCharts = true;
    await p.getByRole('button', { name: 'monthly', exact: true }).click();
    await p.getByTestId('explore-charts-updating').waitFor({ timeout: 3000 });
    assert.ok((await p.locator('body').innerText()).includes('Surah Al-Fatihah'), 'Previous chart stays visible while updating');
    delayCharts = false;
    console.log('PASS S04 Charts');

    // S05 Moods
    await p.goto(base + '/explore/moods');
    await p.getByText('Listening goals').waitFor({ timeout: 5000 });
    await p.getByText('Islamic occasions').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: /Ramadan/i }).click();
    await p.waitForTimeout(300);
    await p.goto(base + '/explore/moods');
    await p.getByText('Listening goals').waitFor({ timeout: 5000 });
    const selectedCount = await p.locator('[data-selected="true"]').count();
    assert.ok(selectedCount >= 1, 'Selected mood should persist on return');
    console.log('PASS S05 Moods');

    // S06 Courses
    await p.goto(base + '/courses');
    await p.getByText('Get an email when courses open').waitFor({ timeout: 5000 });
    await p.getByTestId('courses-sample-syllabus').waitFor({ timeout: 3000 });
    const bodyCourses = await p.locator('body').innerText();
    assert.ok(!bodyCourses.includes('Launching in v1.1'), 'Should not promise unverified v1.1 window');
    await p.fill('#courses-waitlist-email', 'reader@example.com');
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByTestId('courses-waitlist-error').waitFor({ timeout: 5000 });
    assert.equal(await p.inputValue('#courses-waitlist-email'), 'reader@example.com');
    coursePostMode = 'duplicate';
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByTestId('courses-waitlist-status').waitFor({ timeout: 5000 });
    assert.match(await p.getByTestId('courses-waitlist-status').innerText(), /already on the list/i);
    console.log('PASS S06 Courses');

    // S07 & S08 Search
    failBooksSearch = true;
    await p.goto(base + '/search');
    await p.getByPlaceholder('Search audio, books and references…').waitFor({ timeout: 5000 });
    await p.getByTestId('search-examples').waitFor({ timeout: 3000 });
    await p.fill('input[placeholder="Search audio, books and references…"]', 'Bukhari 6116');
    await p.getByTestId('search-bukhari-shortcut').waitFor({ timeout: 5000 });
    assert.match(await p.getByTestId('search-bukhari-shortcut').innerText(), /Sahih al-Bukhari #6116/);
    try {
      await p.getByTestId('retry-books-button').waitFor({ timeout: 6000 });
    } catch (e) {
      console.log('SEARCH STATUS:', await p.getByTestId('search-source-status').innerText().catch(() => 'none'));
      console.log('BODY:', (await p.locator('body').innerText()).slice(0, 600));
      throw e;
    }
    assert.equal(await p.inputValue('input[placeholder="Search audio, books and references…"]'), 'Bukhari 6116');
    if (shots) await p.screenshot({ path: path.join(shots, 'search-390.png') });
    console.log('PASS S07 & S08 Search');

    // S09 Scholars
    await p.goto(base + '/scholars');
    await p.getByTestId('scholars-verification-basis').waitFor({ timeout: 5000 });
    assert.equal(await p.getByTestId('scholars-clear-filters').count(), 0, 'Clear should be hidden when no filters active');
    console.log('PASS S09 Scholars');

    for (const slug of ['muhammad-faraz-attari', 'hafiz-asad-ali-qadri', 'example-author']) {
      await p.goto(base + '/scholar/' + slug);
      await p.getByRole('heading', { name: slug.replaceAll('-', ' '), exact: true }).waitFor({ timeout: 7000 });
      if (slug === 'example-author') {
        await p.locator('a[href="/book/published-book"]').waitFor({ timeout: 5000 });
      } else {
        await p.getByText(/No books by this author/).waitFor({ timeout: 5000 });
      }
      assert.doesNotMatch(await p.locator('body').innerText(), /Scholar profile not found/i);
    }
    console.log('PASS author deep links with and without published books');

    // S10 Quran & S12 Live Radio
    await p.goto(base + '/quran');
    await p.getByTestId('quran-audio-read-tadabbur').waitFor({ timeout: 5000 });
    assert.match(await p.locator('body').innerText(), /114-Surah canon/);
    await p.goto(base + '/radios');
    await p.getByText('Makkah Haram Live').first().waitFor({ timeout: 5000 });
    assert.equal(await p.getByText('LIVE', { exact: true }).count(), 0, 'Should not claim LIVE before connecting');
    if (shots) await p.screenshot({ path: path.join(shots, 'radios-390.png') });
    console.log('PASS S10 Quran & S12 Live Radio');

    assert.equal(errors.length, 0, `Unexpected pageerrors: ${errors.join('; ')}`);
    await ctx.close();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
