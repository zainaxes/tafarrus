import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { claimAudioFocus, releaseAudioFocus } from '../../src/services/audioFocus.ts';
import { alignedText, exactWordWindow, matchTafseer } from '../../src/modules/tadabbur/quran/readerAlignment.ts';

import { needsBukhariRepair, sectionEntries, sectionIndex, unassignedNumbers, usesFirstChapter } from '../../src/modules/tadabbur/hadith/bukhariSections.ts';
import { displayBookTitle, displayRecordingTitle, isDirectoryProfile } from '../../shared/catalogPresentation.js';

const load = createRequire(import.meta.url);
const stateFile = path.resolve('docs/tadabbur-rebuild/state.json');
const archive = process.env.TADABBUR_ARCHIVE || (existsSync(stateFile) && load(stateFile).archive);
if (!archive) throw new Error('Set TADABBUR_ARCHIVE to the local archive directory to run the data checks.');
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
const token2 = {id: '1:1:2',position:2,text_uthmani:''};
const verse = {surah:1,ayah:1,key:'1:1',words:[token,token2]};
const timing = {verse_key:'1:1',audio_url:'test',segments:[
  {word_position:1,start_ms:10,end_ms:450},{word_position:2,start_ms:390,end_ms:850},
]};
assert.equal(exactWordWindow(timing,verse,token)?.endMs,390);
assert.equal(exactWordWindow(timing,verse,token2)?.startMs,390);
assert.equal(exactWordWindow(timing,verse,token2)?.endMs,850);
assert.equal(exactWordWindow({...timing,verse_key:'1:2'},verse,token),null);
assert.equal(exactWordWindow({...timing,segments:[...timing.segments,{word_position:1,start_ms:10,end_ms:300}]},verse,token),null);
assert.equal(exactWordWindow({...timing,segments:[{word_position:1,start_ms:-5,end_ms:300}]},verse,token),null);
assert.equal(exactWordWindow({...timing,segments:[{word_position:1,start_ms:10,end_ms:30}]},verse,token),null);
assert.equal(exactWordWindow(timing,verse,{...token,id:'1:1:999'}),null);
assert(!isDirectoryProfile('Sir Arthur Conan Doyle', 'sir-arthur-conan-doyle'));
assert(!isDirectoryProfile('Islamic Ringtones', null));
assert(isDirectoryProfile('عبد الباسط عبد الصمد', null));
assert.equal(displayBookTitle('fatawa-razawiyya-jild-1-part-1.pdf'), 'Fatawa Razawiyya Jild 1 Part 1');
assert.equal(displayBookTitle('Al-Fatiha'), 'Al-Fatiha');
assert.equal(displayRecordingTitle('Recitation ll Mecca ||'), 'Recitation · Mecca');

const collection = 'tadabbur/hadith/sihah/sahih-bukhari/';
const chapters = data(objectPath(collection+'chapters.json'));
const narrations = data(objectPath(collection+'ch/sahih-bukhari-ch-1.json'));
assert(needsBukhariRepair(chapters.chapters));
assert(!needsBukhariRepair([{...chapters.chapters[0], hadith_count: 7}, ...chapters.chapters.slice(1)]));
const corrected = sectionIndex(chapters.chapters);
const sourceIds = new Set<string>();
const readerIds = new Set<string>();
for (const section of corrected) {
  const n = section.chapter_number;
  const own = n === 0 ? [] : data(objectPath(collection+'ch/'+section.id+'.json'));
  for (const row of own) sourceIds.add(row.id);
  const rows = sectionEntries(section, [...(n === 1 ? [] : own), ...(usesFirstChapter(n) ? narrations : [])]);
  assert.equal(rows.length, section.hadith_count, section.id);
  if (n === 1) assert.deepEqual(rows.map(row => Number(row.hadith_number)), [1,2,3,4,5,6,7]);
  if (n === 6) assert(rows.some(row => row.hadith_number === '299'));
  if (n === 0) assert.deepEqual(rows.map(row => Number(row.hadith_number)), unassignedNumbers);
  for (const row of rows) {
    assert(!readerIds.has(row.id), row.id);
    readerIds.add(row.id);
  }
}
assert.equal(sourceIds.size, 7580);
assert.deepEqual(readerIds, sourceIds);
console.log('Bukhari reader preserves all 7580 source IDs once, including six unassigned entries.');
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
    const dist = path.resolve(process.env.TAFFARUS_WEB_DIR || 'dist');
    const base = 'http://127.0.0.1:47999';
    const realAudio = process.argv.includes('--real-audio');
    const realWidths = new Set<number>();
    const chapter = narrations[0].chapter_id;
    // A silent timing fixture exercises browser playback without contacting a reciter service.
    const silence = Buffer.alloc(44 + 8 * 16000);
    silence.write('RIFF');
    silence.writeUInt32LE(silence.length - 8,4);
    silence.write('WAVEfmt ',8);
    silence.writeUInt32LE(16,16);
    silence.writeUInt16LE(1,20);
    silence.writeUInt16LE(1,22);
    silence.writeUInt32LE(8000,24);
    silence.writeUInt32LE(16000,28);
    silence.writeUInt16LE(2,32);
    silence.writeUInt16LE(16,34);
    silence.write('data',36);
    silence.writeUInt32LE(silence.length-44,40);
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.routeWebSocket('**/*', () => {});
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (realAudio && url.pathname.endsWith('/001001.mp3')) {
        if (url.protocol!=='https:' || !['verses.quran.com','everyayah.com'].includes(url.hostname)) return route.abort();
        return route.continue();
      }
      if (url.pathname==='/api/tadabbur/v2/tafsir') return route.fulfill({json:{
        edition_id:url.searchParams.get('edition_id'),surah:Number(url.searchParams.get('surah')),entries:[],
      }});
      if (url.pathname.endsWith('/001001.mp3')) return route.fulfill({
        body:silence,contentType:'audio/wav',headers:{'access-control-allow-origin':'*'}
      });
      if (url.pathname === '/api/tadabbur/hadith/book/sahih-bukhari/chapters')
        return route.fulfill({json:{ok:true,...chapters}});
      if (url.pathname === '/api/tadabbur/hadith/book/sahih-bukhari/chapter/'+chapter) {
        const page = Number(url.searchParams.get('page'));
        const limit = Number(url.searchParams.get('limit'));
        return route.fulfill({json:{ok:true,total_pages:Math.ceil(narrations.length/limit),
          results:narrations.slice((page-1)*limit,page*limit)}});
      }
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
    if (realAudio) page.on('response',res=>{
      if (res.ok() && new URL(res.url()).pathname.endsWith('/001001.mp3')) realWidths.add(page.viewportSize()!.width);
    });
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.__slices = [];
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.__slice = args;
        window.__slices.push(args);
        return start.apply(this,args);
      };
    });
    page.on('pageerror',error=>console.error('Page error',error.name));
    page.setDefaultTimeout(10000);
    const unexpectedFeeds: string[] = [];
    page.on('request', req => {
      const pathname = new URL(req.url()).pathname;
      if (['/api/feed/home','/api/clips/feed'].includes(pathname)) unexpectedFeeds.push(pathname);
    });
    await page.goto(base+'/tadabbur');
    await page.getByTestId('tadabbur-bookshelf').waitFor();
    assert.equal(await page.locator('.taffarus-theme-toggle:visible').count(), 1);
    assert.equal(await page.getByText('Select a recording').count(), 0);
    for (const width of [390,768,1280]) {
      await page.setViewportSize({width,height:844});
      await page.goto(base+'/quran/1');
      await page.getByTestId('classical-quran-reader-shell').waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.deepEqual(unexpectedFeeds, []);
      const clipped = await page.getByTestId('classical-reader-toggles').locator('button span').evaluateAll(
        items => items.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)
      );
      assert.deepEqual(clipped, [], 'Clipped reading controls at ' + width + 'px: ' + clipped);
      const translation = page.getByTestId('quran-toggle-translation');
      const tafseer = page.getByTestId('quran-toggle-tafseer');
      for (const [tr,tf] of [[false,false],[true,false],[true,true]]) {
        for (const [button,target] of [[translation,tr],[tafseer,tf]]) {
          if ((await button.getAttribute('aria-pressed')==='true') !== target) await button.click();
        }
        if (tr) await page.getByTestId('quran-study-scroll-stack').locator('[data-translation-for]').first().waitFor();
        if (!tr && !tf) {
          const banner = page.getByTestId('mushaf-surah-banner').first();
          await banner.waitFor();
          const title = (await banner.innerText()).replace(/\p{M}/gu, '');
          assert.equal(title.match(/سورة/g)?.length, 1, title);
        }
        if (tf) {
          await page.getByLabel('Tafseer edition').first().waitFor();
          await page.getByTestId('tafseer-status').filter({hasText:'unavailable'}).first().waitFor();
          assert.equal(await page.locator('[data-tafseer-ayah]').count(), 0, 'Unapproved Tafseer');
        }
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForTimeout(300);
        if (process.env.TADABBUR_SHOTS) await page.screenshot({path:path.join(process.env.TADABBUR_SHOTS, 'reader-'+width+'-'+tr+'-'+tf+'.png')});
        const errors = await page.evaluate(()=>{
          const errors: string[]=[];
          const content=document.querySelector('[data-testid="classical-quran-study-lane"], [data-testid="classical-quran-mushaf-lane"]')!;
          if (content.scrollWidth>content.clientWidth+1) errors.push('page width');
          for (const end of content.querySelectorAll<HTMLElement>('[data-mushaf-ending]')) {
            const rects = Array.from(end.getClientRects());
            if (rects.some(r => Math.abs(r.top - rects[0].top) > 5)) errors.push('orphan verse number');
          }
          for(const node of content.querySelectorAll<HTMLElement>('[data-translation-for]')) {
            if(node.dataset.translationFor !== node.closest<HTMLElement>('[data-canonical-id]')?.dataset.canonicalId) errors.push('wrong translation');
            if(node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1) errors.push('clipped translation');
          }
          return errors;
        });
        assert.deepEqual(errors,[]);
        console.log('Quran reader',width,tr,tf);
      }
      await page.evaluate(() => { window.__slice = null; window.__slices = []; });
      await page.getByTestId('quran-word-1:1-1').click();
      await page.waitForFunction(() => window.__slices.length >= 1);
      const [,offset,duration]=await page.evaluate(()=>window.__slices[0]);
      assert(offset >= 0.059 && offset + duration <= 0.611, 'Word 1 playback crossed its segment');
      await page.getByTestId('quran-word-1:1-2').click();
      await page.waitForFunction(() => window.__slices.length >= 2);
      const [,offset2,duration2]=await page.evaluate(()=>window.__slices[1]);
      assert(offset2 >= offset + duration - 0.005, 'Word 2 overlapped word 1 end');
      assert(duration2 >= 0.025 && duration2 < 2.0, 'Word 2 duration unbounded');
      await page.keyboard.press('Escape');
      await page.getByTestId('quran-toggle-recite').click();
      await page.locator('[data-reciting=true] [data-active-word=true]').first().waitFor();
      assert.equal(await page.getByTestId('quran-recitation-minibar').count(), 1);
      assert.equal(await page.getByText('Select a recording').count(), 0);
      if (realAudio) assert.ok(realWidths.has(width),'Real verse audio response missing');
      console.log('Word 1+2 and continuous playback',width,{offset,duration,offset2,duration2});

      await page.goto(base+'/tadabbur/hadith/book/sahih-bukhari/chapter/'+chapter);
      const hadith=page.getByTestId('hadith-page-content');
      await hadith.waitFor().catch(async error=>{
        console.log('Reader state',await page.locator('[data-testid]').evaluateAll(nodes=>nodes.slice(-8).map(el=>el.getAttribute('data-testid'))));
        throw error;
      });
      const toggle=page.getByTestId('hadith-toggle-translation');
      if (await toggle.getAttribute('aria-pressed')!=='true') await toggle.click();
      await hadith.locator('[data-translation-for]').first().waitFor();
      await page.getByTestId('hadith-toggle-sharh').click();
      await page.getByTestId('classical-hashiya-panel').waitFor();
      await page.waitForTimeout(350);
      const hadithCheck=await hadith.evaluate(el=>{
        const ids=[...el.querySelectorAll('article[data-canonical-id]')].map(a=>a.getAttribute('data-canonical-id'));
        const translations=[...el.querySelectorAll('[data-translation-for]')];
        return {
          noOverflow: el.scrollWidth<=el.clientWidth+1,
          articleCount: ids.length,
          uniqueIds: new Set(ids).size === ids.length,
          allAligned: translations.every(t=>t.getAttribute('data-translation-for')===t.closest('article')?.getAttribute('data-canonical-id')),
          allUnclipped: translations.every(t=>t.scrollWidth<=t.clientWidth+1 && t.scrollHeight<=t.clientHeight+1),
        };
      });
      assert(hadithCheck.noOverflow && hadithCheck.articleCount > 0 && hadithCheck.uniqueIds && hadithCheck.allAligned && hadithCheck.allUnclipped, JSON.stringify(hadithCheck));
      if (process.env.TADABBUR_SHOTS) await page.screenshot({path:path.join(process.env.TADABBUR_SHOTS,'hadith-'+width+'.png')});
      console.log('Hadith reader',width);
    }
  } finally {await browser.close()}
}
if(process.argv.includes('--browser')) await browserTest();
