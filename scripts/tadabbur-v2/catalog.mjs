import { objects, read, hash } from './archive.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export async function checkHadith(db) {
  // Compare every (edition, canonical ID, exact UTF-8 text) against the sealed packs.
  const {rows} = await db.query(`SELECT edition_id,encode(sha256(convert_to(
      string_agg(canonical_id||':'||encode(sha256(convert_to(text_display,'UTF8')),'hex'),
        chr(10) ORDER BY canonical_id COLLATE "C"),'UTF8')),'hex') AS digest
    FROM public.hadith_translations GROUP BY edition_id`);
  const remote = new Map(rows.map(r=>[r.edition_id,r.digest]));
  let total=0;
  for (const key of objects.keys()) {
    if (!key.startsWith('hadith/v1/live/packs/')) continue;
    const pack = read(key);
    const items = pack.hadiths.map(item=>{
      assert.equal(item.canonical_id,pack.book_slug+':'+item.hadith_number);
      assert.ok(item.text_display.trim());
      return [item.canonical_id,hash(item.text_display)];
    });
    items.sort(([a],[b])=>a<b?-1:a>b?1:0);
    const digest = hash(items.map(([id,sha])=>id+':'+sha).join('\n'));
    if (remote.get(pack.edition_id)!==digest) console.log('Check edition',pack.edition_id);
    assert.equal(remote.get(pack.edition_id),digest);
    remote.delete(pack.edition_id);
    total+=items.length;
  }
  assert.equal(remote.size,0);
  console.log('Exact Hadith matches',total);
}

export async function catalog(db) {
  await checkHadith(db);
  await db.query(readFileSync(new URL('../aeon-migration/005_catalog.sql',import.meta.url),'utf8'));
  console.log((await db.query("SELECT domain,count(*) AS docs FROM tadabbur.documents GROUP BY domain")).rows);
}
