import assert from 'node:assert/strict';
import { checkHadith } from './catalog.mjs';
import { hash, masail, sources } from './archive.mjs';
import { quran, ibadah, halal } from './packs.mjs';

// Verify a deterministic sorted aggregate without writing private records locally.
function digest(rows) {
  return hash(rows.sort().join('\n'));
}
export async function verifyAll(db) {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const query = async sql => (await db.query(sql)).rows;
  const [{total,artifacts,fixtures}] = await query(`SELECT count(*)::int total,
    count(sha256)::int artifacts,count(*) FILTER(WHERE source_id LIKE 'quran/core/%' AND quarantined)::int fixtures
    FROM tadabbur.sources`);
  const [{additional}] = await query("SELECT count(*)::int additional FROM tadabbur.sources WHERE provenance->>'ingestion'='localized-edition'");
  assert.equal(total,sources().length+additional);
  assert.equal(artifacts,3852+additional);
  assert.equal(fixtures,114);
  await checkHadith(db);
  const proof = await query(`SELECT domain,count(*)::int n,count(distinct canonical_id)::int ids,
      count(distinct edition_id)::int editions,
      encode(sha256(convert_to(string_agg(k,chr(10) ORDER BY k COLLATE "C"),'UTF8')),'hex') AS digest
    FROM (SELECT domain, canonical_id, edition_id, canonical_id||'|'||edition_id||'|'||source_id||'|'||
      coalesce(encode(sha256(convert_to(body,'UTF8')),'hex'),content_sha256) AS k
      FROM tadabbur.documents WHERE edition_id NOT IN (
        SELECT edition_id FROM tadabbur.editions WHERE metadata->>'ingestion'='localized-edition'
      )) t GROUP BY domain ORDER BY domain`);
  const counts = {name:47805,book:10793,hadith:84134};
  for (const [domain,n] of Object.entries(counts)) assert.equal(proof.find(r=>r.domain===domain)?.n,n);
  for (const get of [ibadah,halal,masail,quran]) {
    const {docs} = get();
    const row = proof.find(r=>r.domain===get.name);
    assert.equal(row?.n,docs.length);
    const keys = docs.map(d=>[d.canonical_id,d.edition_id,d.source_id,d.content_sha256].join('|'));
    assert.equal(row.digest,digest(keys));
    console.log('Exact archive match',row.domain,docs.length);
  }
  const [checks] = await query(`SELECT
    (SELECT count(*) FROM tadabbur.documents d JOIN tadabbur.editions e USING(edition_id)
      WHERE e.metadata->>'ingestion'='localized-edition' AND (d.source_id IS DISTINCT FROM e.metadata->>'source_id'
        OR d.content_sha256 IS DISTINCT FROM encode(sha256(convert_to(d.body,'UTF8')),'hex'))) AS invalid_additions,
    (SELECT count(*) FROM tadabbur.documents d LEFT JOIN tadabbur.verification_passports p
      USING(canonical_id,edition_id,content_sha256) WHERE p.canonical_id IS NULL) AS missing_passports,
    (SELECT count(*) FROM tadabbur.documents d JOIN tadabbur.sources s USING (source_id) WHERE s.quarantined) AS quarantined_links,
    (SELECT count(*) FROM tadabbur.entities e WHERE NOT EXISTS
      (SELECT 1 FROM tadabbur.documents d WHERE d.canonical_id=e.canonical_id)) AS orphans,
    (SELECT count(*) FROM tadabbur.documents d LEFT JOIN tadabbur.sources s ON s.source_id=d.locator->>'r2_key'
      WHERE d.domain='masail' AND d.source_id LIKE 'tadabbur/masail/%' AND (s.sha256 IS NULL OR coalesce((d.locator->>'pdf_page_index')::int,0)<1)) AS invalid_pdf,
    (SELECT count(*) FROM tadabbur.documents d LEFT JOIN public.hadith_translations t
      ON t.canonical_id=d.locator->>'canonical_id' AND t.edition_id=d.edition_id
      WHERE d.domain='hadith' AND d.source_id LIKE 'hadith/v1/live/packs/%' AND (d.canonical_id IS DISTINCT FROM 'hadith:'||t.canonical_id OR
        d.content_sha256 IS DISTINCT FROM encode(sha256(convert_to(t.text_display,'UTF8')),'hex'))) AS mismatched_hadith,
    (SELECT count(*) FROM tadabbur.documents d LEFT JOIN public.quran_verses v
      ON d.canonical_id='quran:'||v.verse_key WHERE d.edition_id='quran-uthmani'
      AND v.text_uthmani IS DISTINCT FROM d.body) AS mismatched_arabic,
    (SELECT count(*) FROM tadabbur.published_documents WHERE metadata->>'source_disagreement'='true') AS published_conflicts`);
  console.table(proof.map(({digest,...row})=>row));
  console.log(checks);
  for (const count of Object.values(checks)) assert.equal(Number(count),0);
  console.log('Publication',await query('SELECT count(*) FROM tadabbur.published_documents'));
  console.log('Passport evidence',await query(`SELECT count(*) AS passports,
    count(*) FILTER (WHERE integrity_verified) AS integrity,
    count(*) FILTER (WHERE rights_verified) AS rights,
    count(*) FILTER (WHERE scholarly_reviewed) AS scholarly_review
    FROM tadabbur.verification_passports`));
  await db.query('COMMIT');
}
