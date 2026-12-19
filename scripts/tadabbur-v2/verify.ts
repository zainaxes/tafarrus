import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { claimAudioFocus, releaseAudioFocus } from '../../src/services/audioFocus.ts';
import { alignedText, exactWordWindow, matchTafseer } from '../../src/modules/tadabbur/quran/readerAlignment.ts';

const load = createRequire(import.meta.url);
const state = load('../../docs/tadabbur-rebuild/state.json');
const archive = process.env.TADABBUR_ARCHIVE || state.archive;
const data = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const objectPath = (key: string) => path.join(archive, 'objects', createHash('sha256').update(key).digest('hex'));

for (const file of ['src/styles/injectEncoreStyles.ts', 'web/index.html', 'public/index.html']) {
  assert.doesNotMatch(readFileSync(file, 'utf8'), /filter:\s*grayscale\(/);
}
assert.doesNotMatch(readFileSync('src/modules/tadabbur/hadith/hadithDataBridge.ts','utf8'), /offline_fallback|hadithFallbackCatalog/);
const owner = {}, word = {}, interrupted: string[] = [];
const playing = claimAudioFocus(owner, () => { interrupted.push('main'); releaseAudioFocus(owner); });
const speaking = claimAudioFocus(word, () => interrupted.push('reader'));
assert(!playing() && speaking());
claimAudioFocus(owner, () => {});
assert(!speaking());
releaseAudioFocus(owner);
assert.deepEqual(interrupted, ['main','reader']);

const span = { surah: 2, first: 1, last: 5, editionId: 'test', verified: true, text: 'fixture' };
for (const n of [0,1,2,3,4,5,6]) assert.equal(Boolean(matchTafseer([span],'test',2,n)), n >= 1 && n <= 5);
assert.equal(matchTafseer([span],'other',2,2), null);
assert.equal(matchTafseer([span],'test',1,2), null);
assert.equal(matchTafseer([{...span, verified:false}],'test',2,1), null);
const token = {id: '1:1:1',position:1,text_uthmani:''};
const verse = {surah:1,ayah:1,key:'1:1',words:[token]};
const timing = {verse_key:'1:1',audio_url:'test',segments:[
  {word_position:1,start_ms:10,end_ms:450},{word_position:2,start_ms:390,end_ms:850},
]};
assert.equal(exactWordWindow(timing,verse,token)?.endMs,390);
assert.equal(exactWordWindow({...timing,verse_key:'1:2'},verse,token),null);
let checked = 0;
for (const item of data(path.join(archive,'r2.json'))) {
  if (!item.Key.startsWith('quran/translations/')) continue;
  const file = objectPath(item.Key);
  const pack = JSON.parse(gunzipSync(readFileSync(file)).toString());
  const page = {edition:pack.editionId,surah:pack.surah,rows:pack.ayahs};
  for (const [number,text] of Object.entries(pack.ayahs)) {
    const record = {...verse, key: pack.surah + ':' + number,surah:pack.surah,ayah:Number(number)};
    assert.equal(alignedText(page,pack.editionId,record), String(text).trim());
    assert.equal(alignedText(page,pack.editionId,{...record,ayah:record.ayah+1}), '');
    assert.equal(alignedText(page,pack.editionId+'-other',record), '');
    checked++;
  }
}
assert(checked>0);
console.log('Verified audio focus, timing bounds, Tafseer ranges, media CSS and',checked,'translation rows');

async function browserTest() {
  const {chromium} = load('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  try {
    const dist = path.resolve('dist');
    const base = 'http://127.0.0.1:47999';
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.routeWebSocket('**/*', () => {});
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const key = url.pathname.replace(/^\/(api\/r2-tadabbur\/)?/, '');
      if (key.startsWith('quran/') && existsSync(objectPath(key))) {
        return route.fulfill({body:readFileSync(objectPath(key)),contentType:'application/octet-stream',
          headers:{'access-control-allow-origin':'*'}});
      }
      if (url.origin !== base) return route.abort();
      const file = path.resolve(dist,request.isNavigationRequest() ? 'index.html' : key);
      if (file.startsWith(dist+path.sep) && existsSync(file) && statSync(file).isFile()) return route.fulfill({path:file});
      return route.fulfill({status:404,json:{}});
    });
    const page=await context.newPage();
    page.on('pageerror',error=>console.error('Page error',error.name));
    page.setDefaultTimeout(10000);
    for (const width of [390,768,1280]) {
      await page.setViewportSize({width,height:844});
      await page.goto(base+'/quran/1');
      await page.getByTestId('quran-page-content').waitFor();
      const translation = page.getByTestId('quran-toggle-translation');
      const tafseer = page.getByTestId('quran-toggle-tafseer');
      for (const [tr,tf] of [[false,false],[true,false],[true,true]]) {
        for (const [button,target] of [[translation,tr],[tafseer,tf]]) {
          if ((await button.getAttribute('aria-pressed')==='true') !== target) await button.click();
        }
        if (tr) await page.getByTestId('quran-page-content').locator('[data-translation-for]').first().waitFor();
        if (tf) await page.getByTestId('classical-hashiya-panel').waitFor();
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForTimeout(300);
        if (process.env.TADABBUR_SHOTS) await page.screenshot({path:path.join(process.env.TADABBUR_SHOTS, 'reader-'+width+'-'+tr+'-'+tf+'.png')});
        const errors = await page.evaluate(()=>{
          const errors: string[]=[];
          const content=document.querySelector('[data-testid="quran-page-content"]')!;
          if (content.scrollWidth>content.clientWidth+1) errors.push('page width');
          for(const node of content.querySelectorAll<HTMLElement>('[data-translation-for]')) {
            if(node.dataset.translationFor !== node.closest<HTMLElement>('[data-canonical-id]')?.dataset.canonicalId) errors.push('wrong translation');
            if(node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1) errors.push('clipped translation');
          }
          return errors;
        });
        assert.deepEqual(errors,[]);
        console.log('Quran reader',width,tr,tf);
      }
    }
  } finally {await browser.close()}
}
if(process.argv.includes('--browser')) await browserTest();
