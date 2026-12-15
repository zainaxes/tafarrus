const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.ABOUT_SCREENSHOTS;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const ctx = await browser.newContext({ serviceWorkers:'block', viewport:{width:390,height:820} });
    await ctx.routeWebSocket('**/*',()=>{});
    await ctx.route('**/*', r=>{
      const u = new URL(r.request().url());
      if (u.origin !== base) return r.abort();
      const file = path.resolve(dist, '.' + (u.pathname === '/about' ? '/index.html' :
        u.pathname.endsWith('/') ? u.pathname+'index.html' : u.pathname));
      if (file.startsWith(dist+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return r.fulfill({path:file});
      return r.fulfill({status:404,body:''});
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.stack?.slice(0,190) || e.message));
    for (const route of ['/about','/marketing/web-player/']) {
      await page.goto(base+route);
      await page.locator('h1').first().waitFor({state:'attached'});
      await page.evaluate(()=>document.fonts.ready);
      const app = route === '/about';
      assert.equal(await page.title(),app ? 'About Taffarus · ZainAxes' : 'Listen on Taffarus · Web player');
      const container = page.locator(app ? '.about-taffarus' : 'main');
      await container.waitFor();
      for (const width of [320,390,768,1280]) {
        await page.setViewportSize({width,height:820});
        for (const mode of ['light','dark']) {
          const toggle = page.getByRole('button',{name:'Switch to '+(mode==='light'?'dark':'light')+' theme'});
          await toggle.waitFor();
          await page.mouse.move(0,200);
          assert.ok(await container.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
          if (shots) await page.screenshot({path:path.join(shots,['after',app?'about':'player',width,mode].join('-')+'.png')});
          await toggle.click();
        }
      }
      if (app) {
        await page.getByRole('link',{name:'Send a correction'}).click();
        await page.locator('article.legal-document h1').waitFor();
        assert.equal(new URL(page.url()).pathname,'/contact');
      } else {
        assert.equal(await page.locator('.open-player').getAttribute('href'),'https://taffarus.com/');
        assert.equal(await page.getByRole('link',{name:'About',exact:true}).getAttribute('href'),'https://taffarus.com/about');
      }
      console.log('PASS',route,'title, links and both themes at 4 widths');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
