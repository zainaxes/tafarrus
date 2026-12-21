import { run } from '../aeon-migration/connection.mjs';
import { sources, masail } from './archive.mjs';
import { quran, ibadah, halal } from './packs.mjs';
import { catalog } from './catalog.mjs';
import { verifyAll } from './verify-aeon.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const mode = process.argv[2];
const apply = process.argv.includes('--apply');

// Replays can append data. Divergent payloads and duplicate source identities abort
// the transaction instead of replacing a previously imported record.
async function load(db, table, rows, keys) {
  assert.ok(['sources','editions','documents'].includes(table));
  const relation = 'tadabbur.' + table;
  let added = 0;
  for (let offset=0; offset<rows.length; offset+=800) {
    const batch = rows.slice(offset,offset+800);
    const json = JSON.stringify(batch);
    const input = 'jsonb_populate_recordset(NULL::' + relation + ', $1::jsonb)';
    if (table==='documents') {
      await db.query('INSERT INTO tadabbur.entities (canonical_id,domain) SELECT id,split_part(id,\':\',1) FROM '+
        'unnest($1::text[]) AS t(id) ON CONFLICT DO NOTHING',[batch.map(row=>row.canonical_id)]);
    }
    const {rowCount} = await db.query('INSERT INTO '+relation+' SELECT * FROM '+input+' ON CONFLICT DO NOTHING',[json]);
    added += rowCount;
    if (rowCount!==batch.length) {
      const result = await db.query('SELECT count(*)::int n FROM '+input+' x JOIN '+relation+
        ' y USING ('+keys+') WHERE to_jsonb(x)=to_jsonb(y)',[json]);
      assert.equal(result.rows[0].n,batch.length);
    }
    if (offset%8000===0) console.log(table,offset+batch.length,'/',rows.length);
  }
  console.log(table,{added,matched:rows.length-added});
}

await run(async db => {
  if (mode==='verify-all') return verifyAll(db);
  const work = {sources,masail,quran,ibadah,halal};
  if (!Object.hasOwn(work,mode) && mode!=='catalog') throw Error();
  const data = mode==='catalog'?null:work[mode]();
  await db.query('BEGIN');
  try {
    if (mode==='catalog') {
      await catalog(db);
    } else if (mode==='sources') {
      await db.query(readFileSync(new URL('../aeon-migration/004_tadabbur.sql',import.meta.url),'utf8'));
      await load(db,'sources',data,'source_id');
    } else {
      await load(db,'editions',data.editions,'edition_id');
      await load(db,'documents',data.docs,'canonical_id,edition_id');
    }
    await db.query(apply?'COMMIT':'ROLLBACK');
    console.log(mode,apply?'committed':'rehearsal rolled back');
  } catch (err) {
    await db.query('ROLLBACK').catch(()=>{});
    throw err;
  }
});
