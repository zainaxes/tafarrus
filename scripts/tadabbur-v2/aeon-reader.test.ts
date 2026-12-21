import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleAeonRoute } from '../../src/worker/tadabbur/aeonRoutes';
import { verifyTafsirPage } from '../../src/modules/tadabbur/quran/verifiedTafsir';
import { matchTafseer } from '../../src/modules/tadabbur/quran/readerAlignment';

const route = (path:string,query:Parameters<typeof handleAeonRoute>[3]) => {
  const url = new URL('https://taffarus.com/api/tadabbur/v2/'+path);
  return handleAeonRoute(new Request(url),{},url.pathname,query);
};
const context = 'context?canonical_id=hadith:bukhari:1&edition_id=ar_bukhari';
const flags = {source_verified:true,identity_verified:true,integrity_verified:true,
  rights_verified:true,scholarly_reviewed:true,released:true};
for (const axis of Object.keys(flags)) {
  const response = await route(context,async (_,params)=>{
    assert.deepEqual(params,['hadith:bukhari:1','ar_bukhari']);
    return [{...flags,[axis]:false,commentary:'test',related:['quran:1:1']}];
  });
  const body = await response.json();
  assert.equal(body.commentary,null);
  assert.deepEqual(body.links,[]);
}
const valid = await route(context,async()=>[{...flags,commentary:'test',related:['quran:1:1','https://invalid.invalid']}]);
const result = await valid.json();
assert.equal(result.commentary,'test');
assert.equal(result.links.length,1);
assert.equal((await route(context+'%27',async()=>[])).status,400);
assert.equal((await route('tafsir?surah=115&edition_id=test',async()=>[])).status,400);
assert.equal((await route(context,async()=>{throw Error()})).status,503);
for (const [q,id] of [['2:255','quran:2:255'],['Bukhari 1','hadith:bukhari:1']]) {
  const response = await route('search?q='+encodeURIComponent(q),async (_,params)=>{
    assert.equal(params[0],id);
    return [];
  });
  assert.equal(response.status,200);
}
const text = 'alignment test';
const entry = {canonical_id:'quran:2:2',first:'1',last:'5',content_sha256:createHash('sha256').update(text).digest('hex')};
const page = {edition_id:'test',surah:2,entries:[entry]};
const blocks = await verifyTafsirPage('test',2,{2:text},page);
assert.equal(blocks.length,1);
assert.equal(matchTafseer(blocks,'test',2,2)?.last,5);
assert.equal(matchTafseer(blocks,'test',2,1),null);
assert.equal(matchTafseer(blocks,'test',2,3),null);
assert.equal((await verifyTafsirPage('test',2,{2:text+'!'},page)).length,0);
assert.equal((await verifyTafsirPage('test',2,{3:text},page)).length,0);
await assert.rejects(verifyTafsirPage('other',2,{2:text},page));
console.log('Passed passport, release, exact citation, outage, hash and Tafsir range checks.');
