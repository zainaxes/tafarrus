import { pg } from '../tadabbur-v2/source-access.mjs';
import { run } from './connection.mjs';
import { readFileSync } from 'node:fs';

const publicTables = "SELECT tablename AS name FROM pg_tables WHERE schemaname='public' ORDER BY 1";
const columns = "SELECT table_name n, column_name c, udt_name t FROM information_schema.columns WHERE table_schema='public' ORDER BY ordinal_position";
const identifier = v => {
  if (!/^[a-z][a-z_0-9]*$/.test(v)) throw Error();
  return '"' + v + '"';
};
function counts(names) {
  return names.map(n => "SELECT '" + n + "' AS n, count(*)::int AS c FROM public." + identifier(n)).join(' UNION ALL ');
}

// Hash sorted multisets of whole source rows on the two servers. No individual hashes,
// identifiers, private records or dump files leave the servers during this audit.
function digest(name, fields, source, detail=false) {
  const list = fields.map(({ c,t }) => {
    const col = identifier(c);
    if (t === 'numeric') return 'trim_scale(' + col + ') AS ' + col;
    if (name === 'user_taste_profiles' && c === 'format_calibration_ratios') {
      return "coalesce((SELECT jsonb_object_agg(k, CASE WHEN jsonb_typeof(v)='number' THEN " +
        "to_jsonb(trim_scale(v::numeric)) ELSE v END) FROM jsonb_each(" + col + ") e(k,v))," + col + ") AS " + col;
    }
    if (t === 'vector') return (source ? col + '::text::jsonb' : 'to_jsonb(' + col + ')') + ' AS ' + col;
    return col;
  });
  if (detail) {
    const key = {chart_snapshots:'chart_key,period,country_code,entity_type,entity_id',user_taste_profiles:'user_id'}[name] || 'id';
    return "SELECT " + fields.map(({c}) => "encode(sha256(convert_to(string_agg(coalesce(to_jsonb(" +
      identifier(c) + ")::text,'null'),chr(10) ORDER BY " + key + "),'UTF8')),'hex') AS " + identifier(c)).join(',') +
      ' FROM (SELECT ' + list.join(',') + ' FROM public.' + identifier(name) + ') p';
  }
  return "SELECT encode(sha256(convert_to(string_agg(h,'' ORDER BY h COLLATE \"C\"),'UTF8')),'hex') AS h FROM " +
    "(SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') AS h FROM (SELECT " +
    list.join(',') + ' FROM public.' + identifier(name) + ') p) d';
}

await run(async db => {
  const y = async sql => (await db.query(sql)).rows;
  const [src, dst] = await Promise.all([pg(publicTables),y(publicTables)]);
  const names = src.map(r=>r.name);
  const tables = new Set(dst.map(r=>r.name));
  const d1 = JSON.parse(readFileSync('backups/tadabbur-archive-20261218-211034/d1-counts.json'));
  const core = Object.keys(d1).filter(n=>n!=='d1_migrations' && !n.includes('_fts'));
  const [a,b] = await Promise.all([pg(counts(names)), y(counts([...names,...core].filter(n=>tables.has(n))))]);
  const target = new Map(b.map(({n,c})=>[n,c]));
  const missing = a.filter(r=>!tables.has(r.n) && r.c);
  const drift = a.filter(r=>tables.has(r.n) && target.get(r.n)!==r.c);
  const legacy = core.filter(n=>d1[n]!==target.get(n));
  const empty = a.filter(r=>!tables.has(r.n) && !r.c);
  console.log({sourceTables:a.length, populated:a.filter(r=>r.c).length, sourceRows:a.reduce((s,r)=>s+r.c,0),
    missing, drift, absentEmpty:empty.length, d1ContentTables:core.length, d1CountMismatch:legacy});
  let failures = missing.length + drift.length + legacy.length;
  if (process.argv.includes('--content')) {
    const fields = await pg(columns);
    const filter = process.argv.find(k=>k.startsWith('--only='))?.slice(7).split(',');
    let checked = 0;
    for (const {n,c} of a) {
      if (!c || target.get(n)!==c || (filter && !filter.includes(n))) continue;
      const cols = fields.filter(f=>f.n===n);
      console.log('Checking',n,c);
      const [s,t] = await Promise.all([pg(digest(n,cols,true)),y(digest(n,cols,false))]);
      if (!s[0]?.h || s[0].h!==t[0]?.h) {
        console.log('Different content',n);
        if (process.argv.includes('--fields')) {
          const [u,v] = await Promise.all([pg(digest(n,cols,true,true)),y(digest(n,cols,false,true))]);
          console.log('Fields', cols.filter(({c})=>u[0][c]!==v[0][c]).map(f=>f.c));
        }
        failures++;
      } else checked++;
    }
    console.log({matchedPopulatedTables:checked});
    if (filter && checked!==filter.length) failures++;
  }
  if (failures) process.exitCode=1;
});
