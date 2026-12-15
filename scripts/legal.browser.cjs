// Run against public or the production export. Local assets only.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const dir = path.resolve(__dirname, '..', process.env.LEGAL_DIR || 'public');
const base = 'http://localhost:8142';
const shots = process.env.LEGAL_SCREENSHOTS;
const baseline = process.env.BASELINE;
const pages = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/') return route.fulfill({ path: path.join(dir, 'index.html') });
      const file = path.resolve(dir, '.' + url.pathname + (/^\/(terms|privacy)$/.test(url.pathname) ? '.html' : ''));
      if (file.startsWith(dir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({ path: file });
      return route.fulfill({ status: 404, body: '' });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const route of pages.length ? pages : ['privacy','terms']) {
      for (const width of baseline ? [390] : [320,390,768,1280]) {
        await page.setViewportSize({ width, height: 820 });
        for (const mode of ['light','dark']) {
          await page.goto(base + '/' + route);
          await page.evaluate(m => localStorage.setItem('taffarus_theme_mode', m), mode);
          await page.reload();
          if (shots) await page.screenshot({ path: path.join(shots, [baseline ? 'before' : 'after',route,width,mode].join('-') + '.png') });
          if (baseline) {
            console.log(route,mode,await page.evaluate(()=>[getComputedStyle(document.body).backgroundColor,document.querySelector('.table-wrap')?.tabIndex,document.querySelector('.brand').innerText]));
            continue;
          }
          const dark = mode === 'dark';
          const next = dark ? 'light' : 'dark';
          assert.deepEqual(await page.evaluate(() => [
            document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor,
            document.documentElement.scrollWidth, document.querySelector('.brand img').naturalWidth,
            document.querySelector('nav [aria-current]').pathname,
            document.querySelector('footer a').pathname,
            [...document.querySelectorAll('main a')].every(a => getComputedStyle(a).textDecorationLine === 'underline'),
            document.querySelector('time').dateTime,
          ]), [mode, dark ? 'rgb(15, 15, 16)' : 'rgb(244, 244, 242)', width, 512, '/' + route, '/', true, '2026-12-11']);
          const button = page.getByRole('button',{ name: 'Switch to ' + next + ' theme' });
          await button.focus();
          await page.keyboard.press('Enter');
          assert.equal(await page.evaluate(()=>localStorage.getItem('taffarus_theme_mode')),next);
          await page.keyboard.press('Space');
          assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),mode);
          if (route === 'privacy' && width === 320) {
            const table = page.getByRole('region', { name: 'Services and their purposes' });
            await table.focus();
            assert.equal(await table.evaluate(e=>getComputedStyle(e).outlineWidth),'2px');
            await page.keyboard.press('ArrowRight');
            await page.waitForFunction(()=>document.querySelector('.table-wrap').scrollLeft>0);
          }
        }
      }
      if (baseline) continue;
      await page.goto(base + '/' + route + '#section-4');
      await page.waitForFunction(() => window.scrollY > 100);
      await page.getByRole('link',{name:'Return to Taffarus'}).click();
      assert.equal(page.url(),base + '/');
      await page.route('**/appearance.js', r => r.abort());
      await page.goto(base + '/' + route);
      assert.equal(await page.locator('section').count(), route === 'terms' ? 7 : 8);
      assert.equal(await page.locator('.theme').isVisible(),false);
      await page.unroute('**/appearance.js');
      console.log('PASS', route, 'both themes at four widths, keyboard, deep link, return and script fallback');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
