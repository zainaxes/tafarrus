import {run} from './connection.mjs';
import {pg} from '../tadabbur-v2/source-access.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const apply=process.argv.includes('--apply');
await run(async db=>{
  await db.query('BEGIN');
  try {
    for(const file of ['007_catalog','008_access']){
      console.log('Installing',file);
      await db.query(readFileSync(new URL('./'+file+'.sql',import.meta.url),'utf8'));
    }
    const rel='taffarus_bibliography.waqfeya_20261218';
    const query="SELECT count(*)::int n,encode(sha256(convert_to(string_agg(to_jsonb(w)::text,chr(10) ORDER BY id),'UTF8')),'hex') AS h FROM "+rel+" w";
    const [expected]=await pg(query);
    if ((await db.query(query)).rows[0].h!==expected.h){
      for(let i=0;i<expected.n;i+=800){
        const rows=await pg('SELECT id,credit,fingerprint,source,index_sha256 FROM '+rel+' ORDER BY id LIMIT 800 OFFSET '+i);
        assert.equal(rows.length,Math.min(expected.n-i,800));
        await db.query('INSERT INTO '+rel+' SELECT * FROM jsonb_populate_recordset(NULL::'+rel+',$1) ON CONFLICT DO NOTHING',[JSON.stringify(rows)]);
      }
    }
    assert.deepEqual((await db.query(query)).rows[0],expected);
    console.log('Credits matched',expected.n);
    for(const domain of ['authors','reciters','books','tracks','live_streams']){
      const sql="SELECT count(*)::int n,encode(sha256(convert_to(string_agg(id::text,',' ORDER BY id),'UTF8')),'hex') AS h FROM ";
      const v='public_verified_'+domain;
      const [src]=await pg(sql+'public.'+v);
      const target=(await db.query(sql+'taffarus_api.'+v)).rows[0];
      console.log(domain,src.n,target.n,src.h===target.h);
      assert.deepEqual(src,target);
    }
    for(const type of ['books','tracks']) await db.query('SELECT * FROM taffarus_api.search_'+type+"_paginated(p_query=>'quran',p_limit=>3)");
    await db.query(apply?'COMMIT':'ROLLBACK');
    console.log(apply?'Committed':'Rehearsal passed');
  } catch(error){
    console.error('Database check stopped at',error.position,error.routine);
    await db.query('ROLLBACK');throw error;
  }
});
