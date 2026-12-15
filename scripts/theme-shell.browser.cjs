// Run against the production web export. No requests leave the browser.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.THEME_SCREENSHOTS;
const key = 'taffarus_theme_mode';
const paper = 'taffarus_classical_paper_theme_v1';
const toggle = '.taffarus-theme-toggle';

async function check(page, mode) {
  const label = mode === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  const button = page.getByRole('button', { name: label, exact: true });
  await button.waitFor();
  assert.equal(await button.count(), 1);
  const root = await page.evaluate(() => [
    document.documentElement.dataset.theme,
    getComputedStyle(document.documentElement).colorScheme,
    document.querySelector('meta[name="theme-color"]').content,
    getComputedStyle(document.body).backgroundColor,
  ]);
  const dark = mode === 'dark';
  assert.deepEqual(root, [
    mode, mode, dark ? '#0F0F10' : '#F4F4F2',
    dark ? 'rgb(15, 15, 16)' : 'rgb(244, 244, 242)',
  ]);
  const rect = await button.boundingBox();
  assert.ok(rect.width >= 44 && rect.height >= 44);
  assert.ok(await button.evaluate(el => {
    const r = el.getBoundingClientRect();
    const hit = (x, y) => el.contains(document.elementFromPoint(x, y));
    return hit(r.left + 3, r.top + r.height / 2) && hit(r.right - 3, r.top + r.height / 2);
  }), 'toggle hit area obstructed');
}

(async () => {
  assert.ok(fs.existsSync(path.join(dist, 'appearance.js')), 'Run bun run build first');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    await ctx.routeWebSocket('**/*', () => {});
    const serve = route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== base || req.method() !== 'GET') return route.abort();
      const file = path.resolve(dist, req.isNavigationRequest() ? 'index.html' : '.' + url.pathname);
      if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return route.fulfill({ path: file });
      }
      return route.fulfill({ status: 503, json: {} });
    };
    await ctx.route('**/*', serve);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(base + '/search');
    await check(page, 'light');
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
    const other = await ctx.newPage();
    await other.goto(base + '/library');
    await check(other, 'light');
    await page.bringToFront();
    for (const width of [320, 360, 375, 390, 412, 767, 768, 820, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      const header = page.getByTestId(width < 768 ? 'mobile-top-bar' : 'global-top-bar');
      await header.waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const mode of ['light', 'dark']) {
        await check(page, mode);
        const layout = await header.evaluate(el => {
          const children = [...el.querySelectorAll('button, a, input')]
            .map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
          return [el.scrollWidth, el.clientWidth, children.every(r => r.left >= 0 && r.right <= innerWidth + 0.5)];
        });
        assert.deepEqual(layout, [width, width, true], 'header bounds at ' + width + ' ' + JSON.stringify(layout));
        await page.mouse.move(0, 200);
        if (shots) await header.screenshot({ path: path.join(shots, width + '-' + mode + '.png') });
        await page.locator(toggle).click();
      }
    }
    console.log('PASS 11 widths × two themes, accessible labels and pointer targets');
    await page.locator(toggle).focus();
    await page.keyboard.press('Space');
    await check(other, 'dark');
    await check(page, 'dark');
    assert.ok(await page.locator(toggle).evaluate(e => document.activeElement === e));
    assert.equal(await page.locator(toggle).evaluate(e => getComputedStyle(e).transitionDuration), '0s');
    await page.keyboard.press('Enter');
    await check(other, 'light');
    await page.locator(toggle).click();
    await page.reload();
    await check(page, 'dark');
    console.log('PASS keyboard, focus, reduced motion, reload and second tab');
    const before = await ctx.newPage();
    await before.route('**/_expo/**/*.js', r => r.abort());
    await before.goto(base + '/search');
    assert.equal(await before.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(15, 15, 16)');
    await before.close();
    await page.evaluate(k => localStorage.removeItem(k), key);
    await check(other, 'light');
    await page.evaluate(k => localStorage.setItem(k, 'invalid'), key);
    await check(other, 'light');
    await page.evaluate(k => {
      localStorage.setItem(k, 'sepia');
      localStorage.setItem('tadabbur_language_selected', 'true');
      localStorage.setItem('tadabbur_language', 'en');
    }, paper);
    await page.goto(base + '/tadabbur/quran');
    await page.locator('[style*="--paper-bg:"]').first().waitFor();
    const color = () => page.locator('[style*="--paper-bg:"]').first().evaluate(el => el.style.getPropertyValue('--paper-bg'));
    const sepia = await color();
    await other.locator(toggle).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    assert.equal(await color(), sepia);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), paper), 'sepia');
    console.log('PASS early paint, preference reset and independent reader paper', sepia);
    assert.equal(sepia.trim(), '#EFE5D2');
    const restricted = await ctx.newPage();
    await restricted.addInitScript(themeKey => {
      for (const method of ['getItem', 'setItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (k, ...args) {
          if (k === themeKey) throw new DOMException('Disabled', 'SecurityError');
          return original.call(this, k, ...args);
        };
      }
    }, key);
    await restricted.goto(base + '/search');
    await check(restricted, 'light');
    await restricted.locator(toggle).click();
    await check(restricted, 'dark');
    await restricted.locator(toggle).click();
    await check(restricted, 'light');
    await check(other, 'dark');
    console.log('PASS in-memory switching with theme storage denied');
    const touch = await browser.newContext({
      viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    await touch.routeWebSocket('**/*', () => {});
    await touch.route('**/*', serve);
    const phone = await touch.newPage();
    phone.on('pageerror', e => errors.push(e.message));
    await phone.goto(base + '/search');
    await check(phone, 'light');
    await phone.locator(toggle).tap();
    await check(phone, 'dark');
    await phone.getByRole('button', { name: 'Account', exact: true }).tap();
    await phone.getByTestId('profile-dropdown-menu').waitFor();
    await touch.close();
    console.log('PASS emulated touch, default motion and adjacent account menu');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
