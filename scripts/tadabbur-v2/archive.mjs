import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const seal = JSON.parse(readFileSync('docs/tadabbur-rebuild/SOURCE_REGISTRY.json'));
const file = path => readFileSync(seal.archive + '/' + path);
const raw = file('SOURCE_REGISTRY.json');
assert.equal(hash(raw),seal.registry_sha256);
export const registry = JSON.parse(raw);
export const objects = new Map(registry.objects.map(o=>[o.key,o]));
assert.equal(objects.size,seal.r2_count);
export function read(key) {
  const entry = objects.get(key);
  assert.ok(entry);
  const buf = file(entry.file);
  assert.equal(entry.size,buf.length);
  assert.equal(hash(buf),entry.sha256);
  return JSON.parse(buf[0]===31 ? gunzipSync(buf) : buf);
}
export function sources() {
  const result = [];
  for (const o of objects.values()) {
    assert.equal(hash(file(o.file)),o.sha256);
    const quarantined = o.key.startsWith('quran/core/') && read(o.key).sourceMode !== 'production';
    result.push({source_id:o.key,domain:o.domain,bucket:registry.bucket,object_key:o.key,
      bytes:o.size,etag:o.etag,sha256:o.sha256,provenance:{file:o.file},quarantined});
  }
  for (const o of registry.shared_books.objects) result.push({
    source_id:'main/'+o.Key,domain:'book',bucket:registry.shared_books.bucket,object_key:o.Key,
    bytes:o.Size,etag:o.ETag,provenance:{mode:'reference'},quarantined:false
  });
  for (const ref of registry.references) {
    const id = hash(JSON.stringify(ref));
    result.push({source_id:'reference/'+id,domain:ref.domain,provenance:ref,
      quarantined:true});
  }
  for (const [domain,relation] of Object.entries({quran:'quran_verses',name:'names_entries',book:'books'})) {
    result.push({source_id:'db/'+relation,domain,provenance:{relation,archive:seal.archive,
      registry_sha256:seal.registry_sha256},quarantined:false});
  }
  return result;
}
export function document(domain,id,edition,key,locator,body,metadata={},sha) {
  assert.ok(objects.has(key) || key.startsWith('db/'));
  assert.ok(!key.startsWith('quran/core/'));
  assert.ok(body?.trim() || (body===null && sha));
  if (body && sha) assert.equal(hash(body),sha);
  return {canonical_id:domain+':'+id,domain,edition_id:edition,source_id:key,locator,body,
    metadata,content_sha256:sha || hash(body)};
}
export function masail() {
  const editions = new Map(), docs = [], ids = new Set();
  for (const key of objects.keys()) {
    if (!/^tadabbur\/masail\/books\/[^/]+\/idx\/\d+\.json$/.test(key)) continue;
    for (const item of read(key)) {
      const {book_slug,language,verbatim_text,content_sha256,pdf_ref,id,...extra} = item;
      assert.ok(objects.has(pdf_ref.r2_key) && pdf_ref.r2_key.endsWith('.pdf'));
      const prefix = book_slug+'-v'+pdf_ref.volume+'-p'+pdf_ref.printed_page+'-m';
      assert.ok(id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length)) && pdf_ref.pdf_page_index>0);
      const canonical = book_slug+':v'+pdf_ref.volume+':p'+pdf_ref.printed_page+':m'+id.slice(prefix.length);
      assert.ok(!ids.has(canonical));
      ids.add(canonical);
      const edition = 'masail.'+book_slug;
      const {book_title_en,book_title_ur,book_author_en,book_author_ur,book_priority,...metadata} = extra;
      const row = {edition_id:edition,domain:'masail',kind:'verbatim',lang:language,title:book_title_en,
        metadata:{book_title_ur,book_author_en,book_author_ur,book_priority}};
      if (editions.has(edition)) assert.deepEqual(row,editions.get(edition));
      editions.set(edition,row);
      // The original verification_status is retained as source metadata only.
      docs.push(document('masail',canonical,edition,key,{id,...pdf_ref},verbatim_text,metadata,content_sha256));
    }
  }
  assert.equal(docs.length,read('tadabbur/masail/manifest.json').total_published);
  return {editions:[...editions.values()],docs};
}
