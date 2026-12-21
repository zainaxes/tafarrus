import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { hash } from './archive.mjs';

export function editionInput(path, expected) {
  assert.match(expected || '',/^[0-9a-f]{64}$/);
  const bytes = Buffer.isBuffer(path)?path:readFileSync(path);
  assert.equal(hash(bytes),expected);
  const {domain,edition_id,lang,direction,kind,title,publisher,source_url,entries} = JSON.parse(bytes);
  assert.ok(['quran','hadith','masail','ibadah','name','book','halal'].includes(domain));
  assert.match(edition_id,/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,95}$/);
  assert.ok(['translation','tafsir','commentary','transliteration'].includes(kind));
  assert.ok(kind!=='tafsir' || domain==='quran');
  assert.match(lang,/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/);
  assert.ok(['rtl','ltr'].includes(direction));
  assert.ok(title.trim() && publisher.trim() && Array.isArray(entries) && entries.length);
  const url = new URL(source_url);
  assert.ok(url.protocol==='https:' && !url.search && !url.hash && !url.username && !url.password);
  const source_id = 'edition/'+expected;
  const ids = new Set();
  const docs = entries.map(({canonical_id,body,sha256,for_edition_id})=>{
    assert.ok(typeof canonical_id==='string' && canonical_id.startsWith(domain+':') && !ids.has(canonical_id));
    ids.add(canonical_id);
    assert.ok(typeof body==='string' && body.trim() && !body.includes('\0'));
    assert.equal(hash(body),sha256);
    const locator = {canonical_id};
    if (kind==='commentary') {
      assert.match(for_edition_id,/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,95}$/);
      locator.for_edition_id=for_edition_id;
    }
    return {canonical_id,domain,edition_id,source_id,locator,body,content_sha256:sha256,metadata:{}};
  });
  return {
    sources:[{source_id,domain,sha256:expected,bytes:bytes.length,quarantined:false,
      provenance:{publisher,source_url,ingestion:'localized-edition'}}],
    editions:[{domain,edition_id,kind,lang,direction,title,metadata:{publisher,source_id,ingestion:'localized-edition'}}],
    docs
  };
}

export async function addEdition(db,data,load) {
  const edition = data.editions[0];
  // Confirm every reference before allowing the common loader to insert any rows.
  for (let i=0;i<data.docs.length;i+=1000) {
    const batch = data.docs.slice(i,i+1000);
    const {rows:[{n}]} = await db.query(`SELECT count(*)::int n FROM jsonb_to_recordset($1::jsonb)
      AS x(canonical_id text, locator jsonb) JOIN tadabbur.entities e USING(canonical_id)
      WHERE e.domain=$2 AND (NOT (x.locator ? 'for_edition_id') OR EXISTS (
        SELECT FROM tadabbur.documents d WHERE d.canonical_id=x.canonical_id
        AND d.edition_id=x.locator->>'for_edition_id'))`,[JSON.stringify(batch.map(({canonical_id,locator})=>({canonical_id,locator}))),edition.domain]);
    assert.equal(n,batch.length);
  }
  await load(db,'sources',data.sources,'source_id');
  await load(db,'editions',data.editions,'edition_id');
  await load(db,'documents',data.docs,'canonical_id,edition_id');
  await db.query(`INSERT INTO tadabbur.verification_passports
    (canonical_id,edition_id,content_sha256,integrity_verified,evidence)
    SELECT canonical_id,edition_id,content_sha256,true,jsonb_build_object('integrity_scope','stored_text'::text)
    FROM tadabbur.documents WHERE edition_id=$1 ON CONFLICT DO NOTHING`,[edition.edition_id]);
  const {rows:[result]} = await db.query(`SELECT count(*)::int n FROM tadabbur.documents d
    JOIN tadabbur.verification_passports p USING(canonical_id,edition_id,content_sha256)
    WHERE d.edition_id=$1 AND p.integrity_verified AND d.source_id=$2`,[edition.edition_id,data.sources[0].source_id]);
  assert.equal(result.n,data.docs.length);
}
