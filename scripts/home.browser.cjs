const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.HOME_SHOTS;
const before = !!process.env.BASELINE;
const live = !!process.env.LIVE_CATALOG;

if (shots) {
  fs.mkdirSync(shots, { recursive: true });
}

const categories = ['Quran', 'Bayans', 'Naats'].map((name, i) => ({
  id: 'cat' + i,
  name,
  slug: name.toLowerCase(),
  is_active: true,
}));
const titles = [
  'Surah Al-Fatihah',
  'The meaning of patience',
  'Ya Nabi Salam Alaika',
  'Surah Al-Mulk',
  'The life of Imam Ahmad Raza Khan',
  'Madine Ki Yaad',
  'Surah Yasin',
  'The blessings of Ramadan',
  'Mustafa Jaan-e-Rehmat',
  'Surah Al-Kahf',
  'Respect for parents',
  'Mera Dil Badal De',
];
const reciters = [
  'Mahmoud Khalil Al-Hussary',
  'Mufti Muhammad Akmal',
  'Owais Raza Qadri',
  'Abdul Basit',
  'Mufti Qasim Attari',
  'Junaid Jamshed',
].map((name, i) => ({ id: 'rec' + i, name, slug: 'reciter-' + i, is_active: true }));

const tracks = titles.map((title, i) => ({
  id: 'fixture' + i,
  title,
  category: categories[i % 3],
  category_slug: categories[i % 3].slug,
  category_id: categories[i % 3].id,
  reciter: reciters[i % 6],
  reciter_id: reciters[i % 6].id,
  album_or_collection: i % 3 === 0 ? 'Quran Tilawat' : '',
  cover_url: '/categories/' + ['quran-tilawat', 'bayan-lectures', 'naat-madinah'][i % 3] + '.webp',
  duration_sec: 360,
  audio_64k_url: base + '/sample.wav',
  status: 'published',
  is_featured: true,
  surah_number: i === 0 ? 1 : i === 3 ? 67 : i === 6 ? 36 : i === 9 ? 18 : null,
  media_type: 'audio',
  is_active: true,
}));

const snapshot = {
  categories,
  tracks,
  reciters,
  authors: [],
  books: [],
  liveStreams: [],
  homeSections: [],
  moderationRules: [],
  appConfig: {},
  updatedAt: Date.now(),
};

// Six minutes of silent PCM to verify real audio timing and resume without network access.
const wav = Buffer.alloc(44 + 360 * 8000, 128);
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
    const scenarios = live ? ['live'] : ['guest', 'returning', 'empty'];
    for (const scenario of scenarios) {
      for (const theme of live ? ['light'] : ['light', 'dark']) {
        const ctx = await browser.newContext({
          serviceWorkers: 'block',
          viewport: { width: 390, height: 844 },
          reducedMotion: 'reduce',
        });
        const errors = [];
        await ctx.routeWebSocket('**/*', () => {});
        await ctx.route('**/*', (r) => {
          const req = r.request();
          const u = new URL(req.url());
          if (
            live &&
            req.method() === 'GET' &&
            u.hostname.endsWith('.supabase.co') &&
            u.pathname.startsWith('/rest/v1/')
          ) {
            return r.continue();
          }
          if (u.origin !== base || req.method() !== 'GET') return r.abort();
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
          const file = path.resolve(dist, req.isNavigationRequest() ? 'index.html' : '.' + u.pathname);
          if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            return r.fulfill({ path: file });
          }
          return r.fulfill({ status: 503, json: {} });
        });

        const p = await ctx.newPage();
        p.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
        await p.addInitScript(
          ({ scenario, snapshot, theme }) => {
            if (sessionStorage.seeded) return;
            sessionStorage.seeded = '1';
            localStorage.setItem('taffarus_theme_mode', theme);
            localStorage.setItem('lawaih_cache_schema_version', '2026-12-08-v1');
            if (['guest', 'returning'].includes(scenario)) {
              localStorage.setItem('lawaih_remote_catalog_v16', JSON.stringify(snapshot));
            }
            if (scenario === 'returning') {
              const currentTrack = snapshot.tracks[1];
              localStorage.setItem('taffarus_last_played_v1', currentTrack.id);
              localStorage.setItem(
                'lawaih_player_state_v1',
                JSON.stringify({
                  currentTrack,
                  queue: snapshot.tracks,
                  queueIndex: 1,
                  positionSec: 83,
                  durationSec: 360,
                  sourceLabel: 'Bayans',
                })
              );
            }
          },
          { scenario, snapshot, theme }
        );

        await p.goto(base);
        await p.getByText('Naat & Nasheed', { exact: true }).first().waitFor({ timeout: 12000 });
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(live ? 9500 : 1200);
        const appliedTheme = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
        assert.equal(appliedTheme, theme, `Expected data-theme=${theme}, got ${appliedTheme}`);

        if (!before) {
          if (scenario === 'guest') {
            await p.getByTestId('home-starter-card').waitFor({ timeout: 5000 });
            const starterText = await p.getByTestId('home-starter-card').innerText();
            assert.match(starterText, /Start here/i);
            assert.match(starterText, /Surah Al-Fatihah/i);
            assert.match(starterText, /Listen/i);
            assert.match(starterText, /Read Surah/i);
          } else if (scenario === 'returning') {
            await p.getByTestId('home-resume-row').waitFor({ timeout: 5000 });
            const resumeText = await p.getByTestId('home-resume-row').innerText();
            assert.match(resumeText, /Continue listening/i);
            assert.match(resumeText, /The meaning of patience/i);
            assert.match(resumeText, /Mufti Muhammad Akmal/i);
            assert.match(resumeText, /1:23 of 6:00/);
            assert.match(resumeText, /4:37 left/);
            if (theme === 'light') {
              await p.getByTestId('home-resume-button').click();
              await p.waitForTimeout(400);
              await ctx.setOffline(true);
              await p.getByTestId('home-refresh-status').waitFor({ timeout: 5000 });
              assert.equal(await p.getByTestId('home-resume-row').isVisible(), true);
              await p.getByTestId('home-resume-button').click();
              await p.waitForTimeout(200);
              await ctx.setOffline(false);
            }
          } else if (scenario === 'empty') {
            await p.getByTestId('home-empty-state').waitFor({ timeout: 8000 });
            const emptyText = await p.getByTestId('home-empty-state').innerText();
            assert.match(emptyText, /Recordings unavailable|You are offline/i);
            assert.match(emptyText, /Retry/i);
            assert.match(emptyText, /Read Quran/i);
          }
        }

        const capture = async (label) => {
          if (shots) await p.screenshot({ path: path.join(shots, label + '.png') });
        };
        for (const width of [390, 1366]) {
          await p.setViewportSize({ width, height: 844 });
          await p.waitForTimeout(250);
          await capture([before ? 'before' : 'after', scenario, theme, width].join('-'));
        }
        assert.equal(errors.length, 0, `Unexpected pageerrors (${scenario}/${theme}): ${errors.join('; ')}`);
        console.log(`PASS ${scenario} (${theme})`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
