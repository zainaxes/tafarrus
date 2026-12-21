import {run} from './connection.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

await run(async db=>{
  await db.query('BEGIN');
  try {
    for(const file of ['010_defaults','010_runtime','011_functions']){
      const sql=readFileSync(new URL('./'+file+'.sql',import.meta.url),'utf8');
      console.log('Checking',file);
      try {await db.query(sql);}
      catch(e){console.log('At line',sql.slice(0,Number(e.position||1)-1).split('\n').length,e.routine);throw e;}
    }
    const {rows:[r]}=await db.query(`SELECT taffarus_api.mean_vec(a) AS m,
      taffarus_api.cosine_distance('{1,0}','{0,1}') AS d FROM (VALUES ('{1,0}'::real[]),('{0,1}'::real[])) t(a)`);
    assert.deepEqual(r.m,[0.5,0.5]);assert.equal(r.d,1);
    const apply=process.argv.includes('--apply');
    await db.query(apply?'COMMIT':'ROLLBACK');
    console.log(apply?'Committed':'Rolled back');
  }catch(e){await db.query('ROLLBACK');throw e;}
});
