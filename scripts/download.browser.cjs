// Intercept all traffic. The optional gh release view inventory never triggers downloads.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.DOWNLOAD_SCREENSHOTS;
const assets = process.env.RELEASE_INVENTORY ? JSON.parse(fs.readFileSync(process.env.RELEASE_INVENTORY,'utf8')).assets :
  ['Android.apk','app-setup.exe','universal.dmg','app.AppImage','app.AppImage.sig'].map(name => ({
    url:'https://github.com/zainaxes/tafarrus/releases/download/v1.2.3/'+name,name,size:3500000,
  }));
const downloads = {};
for (const [id, extension] of Object.entries({ android:'.apk', macos:'.dmg', windows:'setup.exe',linux:'.AppImage' })) {
  const {url,size} = assets.find(a=>a.name.endsWith(extension));
  downloads[id]={url,bytes:size,version:url.split('/').at(-2).slice(1),signatureUrl:assets.find(a=>a.url===url+'.sig')?.url};
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const [id,ua,touches,width] of [
      ['ios','iPhone',5,390],['ios','Macintosh',5,820],['android','Linux Android',5,320],
      ['windows','Windows NT 10.0',0,1280],['linux','Linux x86_64',0,390],['macos','Macintosh',0,1280],['web','unknown',0,390],
    ]) {
      const ctx = await browser.newContext({ serviceWorkers:'block', userAgent:'Mozilla/5.0 ('+ua+')', viewport:{width,height:844} });
      await ctx.addInitScript(n=>Object.defineProperty(navigator,'maxTouchPoints',{value:n}),touches);
      await ctx.routeWebSocket('**/*',()=>{});
      let fail = id==='web';
      await ctx.route('**/*',r=>{
        const u = new URL(r.request().url());
        if (u.origin!==base) return r.abort();
        if (u.pathname==='/releases/latest.json') return r.fulfill(fail?{status:503,json:{}}:{json:{downloads}});
        const file = path.resolve(dist, '.'+(u.pathname==='/download'?'/index.html':u.pathname));
        if (file.startsWith(dist+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return r.fulfill({path:file});
        return r.fulfill({status:404,body:''});
      });
      const page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(6000);
      await page.goto(base+'/download');
      if (fail) {
        await page.getByText('Installer details unavailable').waitFor();
        assert.equal(await page.locator('.installer').count(),0);
        fail=false;
        await page.locator('.downloads').getByText('Try again').click();
      }
      await page.locator('.installer').first().waitFor();
      assert.equal(await page.locator('[data-platform]').first().getAttribute('data-platform'),id);
      assert.equal(await page.locator('.installer').count(),4);
      for(const [key,file] of Object.entries(downloads)){
        const row=page.locator('.installer[data-platform="'+key+'"]');
        assert.ok((await row.innerText()).includes((file.bytes/1e6).toFixed(1)+' MB'));
        assert.equal(await row.locator('a').first().getAttribute('href'),file.url);
        assert.equal(await row.locator('a').count(),file.signatureUrl?2:1);
        if(file.signatureUrl)assert.equal(await row.locator('a').last().getAttribute('href'),file.signatureUrl);
      }
      for (const mode of ['light','dark']) {
        await page.waitForFunction(m=>document.documentElement.dataset.theme===m,mode);
        assert.ok(await page.locator('.downloads').evaluate(e=>e.scrollWidth<=e.clientWidth));
        if(shots)await page.screenshot({path:path.join(shots,[id,width,mode].join('-')+'.png')});
        await page.locator('.taffarus-theme-toggle').click();
      }
      assert.deepEqual(errors,[]);
      console.log('PASS',ua,width,id);
      await ctx.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
