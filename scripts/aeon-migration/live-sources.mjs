import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { bucket, d1, s3 } from '../tadabbur-v2/source-access.mjs';
import { registry } from '../tadabbur-v2/archive.mjs';
import { run } from './connection.mjs';

async function contents(Bucket, Prefix) {
  let ContinuationToken;
  const all=new Map();
  do {
    const page=await s3.send(new ListObjectsV2Command({Bucket,Prefix,ContinuationToken}));
    for (const item of page.Contents || []) all.set(item.Key,item);
    ContinuationToken=page.NextContinuationToken;
  } while (ContinuationToken);
  return all;
}
function compare(live,rows) {
  let missing=0,changed=0;
  for (const {Key,ETag,Size} of rows) {
    const obj=live.get(Key);
    if (!obj) missing++;
    else if (obj.Size!==Size || obj.ETag!==ETag) changed++;
  }
  console.log('Object comparison',{expected:rows.length,missing,changed});
  if (missing || changed) process.exitCode=1;
}
await run(async db=>{
  const [corpus,main,audio,uploads] = await Promise.all([contents(bucket),contents('taffarus','books/'),
    contents('lawaih-updates','audio/'),contents('lawaih-updates','uploads/')]);
  const archive = JSON.parse(readFileSync('docs/tadabbur-rebuild/SOURCE_REGISTRY.json')).archive;
  const r2 = JSON.parse(readFileSync(archive+'/r2.json'));
  compare(corpus,r2);
  compare(main,registry.shared_books.objects);
  console.log('Additional corpus keys',Array.from(corpus.keys()).filter(k=>!r2.some(i=>i.Key===k)).length);
  const {rows} = await db.query("SELECT r2_hot_key FROM public.tracks WHERE storage_provider='r2'");
  // streamProxy.js reads r2_hot_key from LAWAIH_R2. MAIN_R2 holds a separate historical catalog.
  const hot = new Map([...audio,...uploads]);
  const missing=rows.filter(r=>!hot.get(r.r2_hot_key)?.Size);
  console.log('R2 tracks',{total:rows.length,missingOrEmpty:missing.length});
  if (missing.length) process.exitCode=1;
  const {rows:links}=await db.query(`SELECT
    (SELECT count(*) FROM public.tracks WHERE coalesce(nullif(audio_64k_url,''),nullif(audio_320k_url,''),
      nullif(video_480p_url,''),nullif(video_720p_url,''),nullif(video_url,''),nullif(r2_hot_key,''),nullif(ia_identifier,'')) IS NULL) AS tracks_without_source,
    (SELECT count(*) FROM public.books WHERE coalesce(nullif(pdf_url,''),nullif(epub_or_text_url,''),
      nullif(ia_identifier,''),nullif(r2_hot_key,'')) IS NULL) AS books_without_source,
    (SELECT count(*) FROM public.tracks t LEFT JOIN public.books b ON t.related_book_id=b.id
      WHERE t.related_book_id IS NOT NULL AND b.id IS NULL) AS broken_book_links`);
  console.log(links[0]);
  for (const n of Object.values(links[0])) assert.equal(Number(n),0);
  const counts=registry.d1.counts;
  const names=Object.keys(counts).filter(n=>!n.includes('_fts') && n!=='d1_migrations');
  assert.ok(names.every(n=>/^[a-z_]+$/.test(n)));
  const live = [];
  for (let i=0;i<names.length;i+=5) {
    live.push(...await d1(names.slice(i,i+5).map(n=>"SELECT '"+n+"' AS name,count(*) AS n FROM "+n).join(' UNION ALL ')));
  }
  const diff = live.filter(i=>i.n!==counts[i.name]);
  console.log('Live D1 content',{tables:live.length,differences:diff});
  assert.equal(live.length,names.length);
  assert.equal(diff.length,0);
});
