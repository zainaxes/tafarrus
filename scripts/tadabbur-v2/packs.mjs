import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { document, hash, objects, read } from './archive.mjs';

function verseMap() {
  const seal = JSON.parse(readFileSync('docs/tadabbur-rebuild/SOURCE_REGISTRY.json'));
  const path = 'supabase/quran_verses.json';
  const sums = readFileSync(seal.archive+'/SHA256SUMS.txt','utf8');
  assert.equal(hash(sums),'364401a7416cb1b017aabbd94bcf7e5d9e3ac984c610598a8f1d1e56f6d0268a');
  const bytes = readFileSync(seal.archive+'/'+path);
  assert.ok(sums.split(/\r?\n/).includes(hash(bytes)+'  '+path));
  const verses = new Map(JSON.parse(bytes).map(v=>[v.verse_key,v]));
  assert.equal(verses.size,6236);
  return verses;
}

export function quran() {
  const verses = verseMap();
  const docs = [], editions = new Map(), seen = new Map();
  const original = 'quran-uthmani';
  const compare = {'en.ahmedraza':'translation_en_kanzuliman','ur.kanzuliman':'translation_ur_kanzuliman'};
  editions.set(original,{edition_id:original,domain:'quran',lang:'ar',kind:'original',direction:'rtl',metadata:{}});
  for (const [id,v] of verses) {
    assert.equal(id,v.surah_number+':'+v.ayah_number);
    docs.push(document('quran',id,original,'db/quran_verses',{verse_key:id},v.text_uthmani));
  }
  for (const key of objects.keys()) {
    const part = key.match(/^quran\/(tafsir|translations)\/([^/]+)\/(\d+)\.json\.gz$/);
    if (!part) continue;
    const [ ,folder,edition,surah] = part;
    const p = read(key);
    assert.equal(p.slug || p.editionId,edition);
    assert.equal(String(p.surah),surah);
    const tafsir = folder==='tafsir';
    const row = {edition_id:edition,domain:'quran',kind:tafsir?'tafsir':'translation',lang:p.lang,
      direction:['ar','ur','dv','fa','he','ps'].includes(p.lang)?'rtl':'ltr',metadata:{}};
    if (editions.has(edition)) assert.deepEqual(row,editions.get(edition));
    editions.set(edition,row);
    if (!seen.has(edition)) seen.set(edition,new Set());
    for (const [ayah,text] of Object.entries(p.ayahs)) {
      const id = surah+':'+ayah;
      assert.ok(verses.has(id) && text.trim() && !seen.get(edition).has(id));
      seen.get(edition).add(id);
      // Tafsir stays in its checksummed R2 pack. Absent keys are never synthesized.
      const conflict = Object.hasOwn(compare,edition) && text!==verses.get(id)[compare[edition]];
      if (conflict) console.log('Review source difference',edition,id);
      docs.push(document('quran',id,edition,key,{ayah},tafsir?null:text,
        conflict?{source_disagreement:true,alternate:'db/quran_verses'}:{},hash(text)));
    }
  }
  for (const [edition,ids] of seen) if (editions.get(edition).kind==='translation') assert.equal(ids.size,verses.size);
  return {editions:[...editions.values()],docs};
}

export function ibadah() {
  const verses = verseMap();
  const key = 'tadabbur/ibadah/ibadah_pack_v1.json';
  const pack = read(key);
  const edition = 'ibadah.'+pack.version;
  const docs = [];
  for (const [group,kind] of [['duas','dua'],['guides','guide']]) {
    for (const row of pack[group]) {
      assert.ok(row.id && row.title && (kind==='guide'?row.variants:(row.arabic?.trim() || row.quranPointers?.length) && row.citation));
      for (const {surah,fromAyah,toAyah} of row.quranPointers || []) {
        assert.ok([surah,fromAyah,toAyah].every(Number.isInteger) && fromAyah<=toAyah);
        assert.ok(verses.has(surah+':'+fromAyah) && verses.has(surah+':'+toAyah));
      }
      docs.push(document('ibadah',kind+':'+row.id,edition,key,{group,id:row.id},JSON.stringify(row)));
    }
  }
  return {editions:[{edition_id:edition,domain:'ibadah',kind:'pack',lang:'mul',metadata:{}}],docs};
}

export function halal() {
  const key = 'halal-scanner/halal_boycott_pack_v1.json.gz';
  const pack = read(key);
  const edition = 'halal.'+pack.version;
  const docs = [];
  for (const group of ['eCodes','ingredientRules','fiqhGuides']) {
    for (const row of pack[group]) {
      const id = row.code || row.id;
      assert.ok(id);
      docs.push(document('halal',group+':'+id,edition,key,{group,id},JSON.stringify(row)));
    }
  }
  return {editions:[{edition_id:edition,domain:'halal',kind:'pack',lang:'mul',metadata:{}}],docs};
}
