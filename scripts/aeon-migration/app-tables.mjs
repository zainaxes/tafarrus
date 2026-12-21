import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pg } from '../tadabbur-v2/source-access.mjs';
import { run } from './connection.mjs';

const sql = readFileSync(new URL('./006_empty_application_tables.sql',import.meta.url),'utf8');
const tables = [...sql.matchAll(/^CREATE TABLE public\.([a-z_0-9]+) \(/gm)].map(match=>match[1]);
const apply = process.argv.includes('--apply');
assert.equal(tables.length,20);
assert.equal(new Set(tables).size,tables.length);
const counts = tables.map(n=>"SELECT '"+n+"' n, count(*)::int c FROM public."+n).join(' UNION ALL ');
const cols = "SELECT table_name n,column_name c,udt_name t,is_nullable l FROM information_schema.columns WHERE table_schema='public' and table_name IN ('"+
  tables.join("','")+"') ORDER BY table_name,ordinal_position";

await run(async db=>{
  const source = await pg(counts);
  assert.equal(source.length,tables.length);
  assert.ok(source.every(r=>r.c===0));
  const expected = (await pg(cols)).map(row=>row.t==='vector'?{...row,t:'_float4'}:row);
  assert.equal(expected.length,173);
  await db.query('BEGIN');
  try {
    const present = (await db.query(cols)).rows;
    if (present.length===0) await db.query(sql);
    assert.deepEqual((await db.query(cols)).rows,expected);
    const access = await db.query(`SELECT count(*)::int n FROM pg_class
      WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[]) AND relrowsecurity
      AND NOT has_table_privilege('public',oid,'SELECT,INSERT,UPDATE,DELETE')`,[tables]);
    assert.equal(access.rows[0].n,tables.length);
    assert.ok((await db.query(counts)).rows.every(r=>r.c===0));
    console.log({tables:tables.length,columns:expected.length,restricted:access.rows[0].n,existing:present.length});
    await db.query(apply?'COMMIT':'ROLLBACK');
    console.log(apply?'Committed':'Checked and rolled back');
  } catch (err) {
    await db.query('ROLLBACK').catch(()=>{});
    throw err;
  }
});
