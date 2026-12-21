import { pg } from '../tadabbur-v2/source-access.mjs';
import { readFileSync } from 'node:fs';
import { run } from './connection.mjs';

const tables = ['course_waitlist','lamhat_clips','rec_model_configs','user_profiles','user_recap_snapshots'];
const apply = process.argv.includes('--apply');
await run(async db => {
  await db.query('BEGIN');
  try {
    await db.query(readFileSync(new URL('./003_recovered_tables.sql',import.meta.url),'utf8'));
    for (const name of tables) {
      const from = ' FROM public.' + name + ' x';
      const [{n}] = await pg('SELECT count(*)::int n' + from);
      let added = 0;
      for (let offset = 0; offset < n; offset += 200) {
        // The text representation keeps exact timestamps, JSON numbers and bigint counters.
        const rows = await pg('SELECT to_jsonb(x)::text AS payload' + from + ' ORDER BY id LIMIT 200 OFFSET ' + offset);
        if (rows.length !== Math.min(200,n-offset)) throw Error();
        const result = await db.query('INSERT INTO public.' + name +
          ' SELECT * FROM jsonb_populate_recordset(NULL::public.' + name +
          ', $1::jsonb) ON CONFLICT (id) DO NOTHING', ['[' + rows.map(r=>r.payload).join(',') + ']']);
        added += result.rowCount;
      }
      const check = "SELECT count(*)::int n,encode(sha256(convert_to(string_agg(to_jsonb(x)::text,chr(10) ORDER BY id),'UTF8')),'hex') AS h" + from;
      const [a] = await pg(check);
      const {rows:[b]} = await db.query(check);
      console.log(name,{rows:n, added, equal:a.h===b.h && a.n===n && b.n===n});
      if (a.h!==b.h || a.n!==n || b.n!==n || !a.h) throw Error();
    }
    await db.query(apply ? 'COMMIT' : 'ROLLBACK');
    console.log(apply ? 'Committed' : 'Rehearsal rolled back');
  } catch (error) {
    await db.query('ROLLBACK').catch(()=>{});
    throw error;
  }
});
