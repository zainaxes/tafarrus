const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const base = 'http://localhost:8142';
const shots = process.env.RECOVERY_SCREENSHOTS;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const ctx = await browser.newContext({ serviceWorkers:'block', viewport:{width:390,height:820} });
    await ctx.routeWebSocket('**/*',()=>{});
    let profileAttempts=0;
    await ctx.route('**/*', r=>{
      const u = new URL(r.request().url());
      if(u.pathname.startsWith('/api/blend/')) return r.fulfill({json:{ok:true,status:'expired',invite:{creator_name:'Private creator',invite_token:'expired123'}}});
      if(u.pathname.endsWith('/api/profiles/retryme') && profileAttempts++===0) return r.fulfill({status:503,json:{}});
      if(u.pathname.includes('/api/profiles/')) return r.fulfill({status:404,json:{error:'Profile not found'}});
      if (u.origin !== base) return r.abort();
      const file = path.resolve(dist, '.' + (r.request().isNavigationRequest() ? '/index.html' :
        u.pathname.endsWith('/') ? u.pathname+'index.html' : u.pathname));
      if (file.startsWith(dist+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return r.fulfill({path:file});
      return r.fulfill({status:404,body:''});
    });
    const page=await ctx.newPage();
    page.setDefaultTimeout(25000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));

    for(const [id,route] of Object.entries({
      page:'/invalid-link-'+ 'x'.repeat(90), profile:'/profile/hidden123',
      invite:'/blend/expired123', track:'/track/removed123',
    })) {
      await page.goto(base+route);
      const headline={page:'Page not found',profile:'Profile unavailable',invite:'Invite expired',track:'Recording unavailable'}[id];
      await page.getByRole('heading',{name:headline,exact:true}).waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(),/expired123|Private creator|hidden123|removed123|invalid-link-/);
      assert.doesNotMatch(await page.title(),/expired123|hidden123/);
      for (const mode of ['light','dark']) {
        await page.waitForFunction(m=>document.documentElement.dataset.theme===m,mode);
        if(shots)await page.screenshot({path:path.join(shots,'after-'+id+'-'+mode+'.png')});
        await page.locator('.taffarus-theme-toggle').click();
      }
      if(id==='page'){
        await page.getByRole('searchbox',{name:'Search Taffarus catalog'}).fill('Quran & Hadith');
        await page.getByRole('searchbox',{name:'Search Taffarus catalog'}).press('Enter');
        await page.waitForURL('**/search?*');
        assert.equal(new URL(page.url()).searchParams.get('q'),'Quran & Hadith');
      }
      if(id==='invite') {
        await page.getByRole('button',{name:'Create a Blend',exact:true}).click();
        assert.equal(new URL(page.url()).pathname,'/blend');
      }
      console.log('PASS',id,headline);
    }
    await page.goto(base+'/profile/retryme');
    await page.getByRole('button',{name:'Try again',exact:true}).first().click();
    await page.getByRole('button',{name:'Open profiles',exact:true}).waitFor();
    assert.equal(profileAttempts,2);
    await page.goto(base+'/bad%xx');
    await page.getByRole('heading',{name:'Page not found'}).waitFor();
    console.log('PASS malformed URL and retry after profile outage');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
