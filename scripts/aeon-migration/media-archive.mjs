import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { run } from './connection.mjs';

const digest = b=>createHash('sha256').update(b).digest('hex');
const sealed = 'b36cf147ef54e0ae24af1a76a9161a94bab546c2384db019ee3a96aa6f53671f';
const apply = process.argv.includes('--apply');
const verify = process.argv.includes('--verify');
const fields = {
  tracks:['id','external_id','title','reciter_id','category_id','category_slug','reciter_slug','audio_64k_url','audio_320k_url','cover_url','video_480p_url','video_720p_url','duration_sec'],
  hardcoded_tracks:['id','title','slug','scholar_id','scholar_slug','audio_url','duration_sec','suggested_category_slug'],
  reciters:['id','name','slug','avatar_url'],
  hardcoded_reciters:['id','name','slug','category','language'],
  categories:['id','name','slug'],
  live_streams:['id','title','slug','category','stream_url'],
};

function inventory() {
  const bytes = readFileSync('backups/audio_sources_backup.json.gz');
  assert.equal(digest(bytes),sealed);
  const backup = JSON.parse(gunzipSync(bytes));
  const rows = [];
  for (const [kind,keys] of Object.entries(fields)) {
    // Preserve source positions even if multiple seed files reused the same ID.
    for (const [position,row] of backup[kind].entries()) {
      const source = {};
      for (const field of keys) {
        const value = row[field];
        if (value==null || value==='') continue;
        assert.ok(typeof value==='string' || typeof value==='number');
        // Never copy signed URLs or credentials. Unexported fields stay in the untouched original.
        if (field.endsWith('url') && (!/^https?:\/\//i.test(value) || /[?#@]/.test(value))) continue;
        source[field]=value;
      }
      if (kind==='tracks') assert.ok(source.audio_64k_url && source.audio_320k_url);
      const payload=JSON.stringify(source);
      assert.ok(!/(?:eyJ[\w-]{12,}\.|-----BEGIN|Bearer\s|(?:token|secret|password)=)/i.test(payload));
      rows.push({kind,position,payload,sha:digest(payload)});
    }
  }
  return rows;
}
await run(async db => {
  const rows = inventory();
  console.log('Source inventory',rows.length);
  await db.query(verify?'BEGIN READ ONLY':'BEGIN');
  try {
    if (!verify) {
      await db.query(`CREATE SCHEMA IF NOT EXISTS media_archive;
        REVOKE ALL ON SCHEMA media_archive FROM PUBLIC;
        CREATE TABLE IF NOT EXISTS media_archive.original_sources (
          archive_sha256 text NOT NULL, kind text NOT NULL, position int NOT NULL,
          payload text NOT NULL, sha text NOT NULL, PRIMARY KEY(archive_sha256,kind,position),
          CHECK (sha=encode(sha256(convert_to(payload,'UTF8')),'hex')),
          CHECK (jsonb_typeof(payload::jsonb)='object'));
        REVOKE ALL ON media_archive.original_sources FROM PUBLIC;
        ALTER TABLE media_archive.original_sources ENABLE ROW LEVEL SECURITY;`);
      for (let i=0;i<rows.length;i+=1250) {
        const batch = JSON.stringify(rows.slice(i,i+1250));
        await db.query(`INSERT INTO media_archive.original_sources
          SELECT $1,kind,position,payload,sha FROM jsonb_to_recordset($2::jsonb)
          AS i(kind text,position int,payload text,sha text) ON CONFLICT DO NOTHING`,[sealed,batch]);
      }
    }
    const {rows:counts} = await db.query(`SELECT kind,count(*)::int n,
      encode(sha256(convert_to(string_agg(encode(sha256(convert_to(payload,'UTF8')),'hex'),'' ORDER BY position),'UTF8')),'hex') AS sha
      FROM media_archive.original_sources WHERE archive_sha256=$1 GROUP BY kind`,[sealed]);
    assert.equal(counts.length,Object.keys(fields).length);
    for (const {kind,n,sha} of counts) {
      const local=rows.filter(row=>row.kind===kind);
      assert.equal(local.length,n);
      assert.equal(digest(local.map(row=>row.sha).join('')),sha);
      console.log(kind,n,'matched');
    }
    const {rows:matches}=await db.query(`WITH live AS
      (SELECT audio_64k_url AS url FROM public.tracks UNION SELECT audio_320k_url FROM public.tracks),
      old AS (SELECT payload::jsonb AS item FROM media_archive.original_sources WHERE kind='tracks' AND archive_sha256=$1)
      SELECT count(*)::int AS archive_rows,count(*) FILTER (WHERE item->>'audio_64k_url' IN (SELECT url FROM live)
        OR item->>'audio_320k_url' IN (SELECT url FROM live))::int AS exact_url_matches FROM old`,[sealed]);
    console.log(matches);
    await db.query(apply && !verify?'COMMIT':'ROLLBACK');
    console.log(verify?'Read-back passed':apply?'Committed':'Rehearsal rolled back');
  } catch (e) {
    await db.query('ROLLBACK').catch(()=>{});
    throw e;
  }
});
