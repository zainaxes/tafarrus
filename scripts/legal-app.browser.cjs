// Run against the production web export. No requests leave the browser.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.LEGAL_SCREENSHOTS;
(async () => {
  assert.ok(fs.existsSync(path.join(dist, 'appearance.js')), 'Run bun run build first');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    await ctx.routeWebSocket('**/*', () => {});
    const csp = fs.readFileSync(path.join(dist, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
    const attempts = [];
    const serve = route => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.url() === 'https://formsubmit.co/ajax/contact@taffarus.com') {
        attempts.push(req.postDataJSON());
        return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: attempts.length === 1
          ? { success: false, message: 'Request rejected' } : { success: true } });
      }
      if (url.origin !== base || req.method() !== 'GET') return route.abort();
      const file = path.resolve(dist, req.isNavigationRequest() ? 'index.html' : '.' + url.pathname);
      if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return route.fulfill({ path: file, headers: req.isNavigationRequest() ? { "Content-Security-Policy": csp } : {} });
      }
      return route.fulfill({ status: 503, json: {} });
    };
    await ctx.route('**/*', serve);
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);

    page.on('console',m=>{if(m.text().includes('formsubmit.co')) console.log(m.text().slice(0,125))});
    for (const route of ['privacy','terms','dmca','contact']) {
      await page.setViewportSize({width:390,height:820});
      await page.goto(base+'/'+route);
      await page.locator('h1').first().waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const article = page.locator('article.legal-document');
      await article.waitFor();
      assert.equal(await article.locator('nav a[aria-current]').getAttribute('href'), '/'+route);
      assert.ok(await article.locator('section p a[href^="mailto:"]').count());
      for (const width of [320,390,768,1280]) {
        await page.setViewportSize({ width, height: 820 });
        for (const mode of ['light','dark']) {
          const toggle = page.locator('.taffarus-theme-toggle');
          await page.waitForFunction(m => document.documentElement.dataset.theme === m, mode);
          assert.ok(await article.evaluate(e=>e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth), route + ' ' + width);
          if (shots) await page.screenshot({path:path.join(shots,['after','app',route,width,mode].join('-')+'.png')});
          await toggle.click();
        }
      }
      console.log(route,await page.locator('h1').first().innerText(),await page.locator('section p a').count());
    }
    await page.setViewportSize({width:390,height:820});
    await page.fill('input[name="name"]','Local test');
    await page.fill('input[name="email"]','test@example.org');
    await page.fill('textarea[name="message"]','Test draft');
    await page.locator('form button[type="submit"]').click();
    await page.getByRole('alert').filter({hasText:/failed|rejected|try again|send|fetch/i}).first().waitFor();
    assert.equal(attempts.length,1);
    assert.equal(await page.getByLabel('Your message').inputValue(), 'Test draft');
    await page.locator('form button[type="submit"]').click();
    await page.getByText('Message sent',{exact:true}).waitFor();
    assert.equal(attempts.length,2);
    assert.equal(attempts[1].Message,'Test draft');
    await page.getByRole('button',{name:'Send another'}).click();
    assert.equal(await page.getByLabel('Your message').inputValue(),'');
    await page.getByRole('navigation',{name:'Legal and contact'}).getByText('Privacy').click();
    await page.getByRole('heading',{name:'Privacy Policy',exact:true}).waitFor();
    console.log('PASS in-app links, layout, both themes, rejected request, draft retry, success and new message');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
