import { addEdition, editionInput } from './edition.mjs';
import { hash, read } from './archive.mjs';
import assert from 'node:assert/strict';

export async function rehearse(db,load) {
  const key = 'quran/translations/ur.kanzuliman/1.json.gz';
  const original = read(key);
  const id = 'test.ur.kanzuliman.1';
  const pack = {
    domain:'quran',edition_id:id,lang:original.lang,direction:'rtl',kind:'translation',
    title:original.editionId,publisher:'Taffarus archive rehearsal',
    source_url:'https://tadabburstorage.taffarus.com/'+key,
    entries:Object.entries(original.ayahs).map(([n,body])=>({canonical_id:'quran:1:'+n,body,sha256:hash(body)}))
  };
  const encode = data=>Buffer.from(JSON.stringify(data));
  const parse = data=>editionInput(encode(data),hash(encode(data)));
  assert.throws(()=>editionInput(encode(pack),'0'.repeat(64)));
  assert.throws(()=>parse({...pack,entries:[pack.entries[0],pack.entries[0]]}));
  assert.throws(()=>parse({...pack,entries:[{...pack.entries[0],sha256:'0'.repeat(64)}]}));
  const count = async table=>(await db.query('SELECT count(*)::int n FROM tadabbur.'+table+' WHERE edition_id=$1',[id])).rows[0].n;
  assert.equal(await count('editions'),0);
  await db.query('BEGIN');
  try {
    await assert.rejects(addEdition(db,parse({...pack,entries:[{...pack.entries[0],canonical_id:'quran:1:999'}]}),load),{code:'ERR_ASSERTION'});
    await addEdition(db,parse(pack),load);
    await addEdition(db,parse(pack),load);
    assert.equal(await count('documents'),7);
    assert.equal(await count('verification_passports'),7);
    assert.equal(await count('published_documents'),0);
  } finally {
    await db.query('ROLLBACK');
  }
  assert.equal(await count('editions'),0);
  console.log('Edition test passed. Seven authentic rows replayed without duplication. Rollback verified.');
}
