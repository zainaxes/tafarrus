import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {ListObjectsV2Command} from '@aws-sdk/client-s3';
import {bucket,s3,d1,d1Schema,pg,publicTables,reason} from './source-access.mjs';

const [, ,root,step] = process.argv;
if (!/^backups\/tadabbur-archive-\d{8}-\d{6}$/.test(root)) throw new Error('Invalid archive');
const secrets = Object.entries(process.env).filter(([key,val])=>/TOKEN|SECRET|PASSWORD|ACCESS_KEY|API_KEY|ROLE_KEY|ANON_KEY/i.test(key) && val.length>6).map(([,val])=>val);
function save(file,data) {
  const value = JSON.stringify(data);
  if (secrets.some(secret=>value.includes(secret)) || /(?:[?&](?:X-Amz-Signature|access_token|api_key)=|-----BEGIN [\w ]*PRIVATE KEY-----|eyJ[\w-]{12,}\.[\w-]{12,}\.)/i.test(value)) throw new Error('Sensitive content');
  writeFileSync(root+'/'+file+'.part',value,{flag:'w'});
  renameSync(root+'/'+file+'.part',root+'/'+file);
}
function load(file) {return JSON.parse(readFileSync(root+'/'+file,'utf8'))}

async function inventory() {
  let token;
  const items=[];
  do {
    const result=await s3.send(new ListObjectsV2Command({Bucket:bucket,ContinuationToken:token}));
    items.push(...result.Contents);
    token=result.NextContinuationToken;
    if(result.IsTruncated && !token) throw new Error('Incomplete listing');
    if (items.length%10000===0) console.log(items.length);
  } while (token);
  if (!items.length || new Set(items.map(i=>i.Key)).size!==items.length) throw new Error('Invalid inventory');
  save('r2.json',items);
  const groups={};
  for(const {Key,Size} of items){
    const tag=Key.split('/')[0];
    const group=groups[tag]??={n:0,bytes:0};
    group.n++;group.bytes+=Size;
  }
  console.log('R2',items.length,items.reduce((sum,i)=>sum+i.Size,0),'bytes',Object.entries(groups).filter(([,g])=>g.n>3).slice(0,40));
}
async function counts() {
  const schema=await d1(d1Schema);
  save('d1-schema.json',schema);
  const tables=schema.filter(t=>t.type==='table' && t.name!=='_cf_KV').map(t=>t.name);
  const data={};
  await pool(tables,4,async name=>{
    // Legacy quran_fts declares ayah_key while its external content uses id.
    // The FTS5 docsize table holds one row per indexed document.
    const target=name==='quran_fts'?'quran_fts_docsize':name;
    try {data[name]=(await d1('SELECT count(*) AS n FROM "'+target+'"'))[0].n}
    catch(e){console.log(name,reason(e));process.exitCode=1}
  });
  console.log(data);
  save('d1-counts.json',data);
}
async function pgCounts() {
  const tables=(await pg(publicTables)).map(t=>t.name);
  const sql=tables.map(t=>"SELECT '"+t+"' AS name,count(*) AS n FROM public."+t).join(' UNION ALL ');
  const counts=Object.fromEntries((await pg(sql)).map(({name,n})=>[name,Number(n)]));
  console.log(counts);
  save('pg-counts.json',counts);
}
import {GetObjectCommand} from '@aws-sdk/client-s3';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const hash=(buf,algo='sha256')=>createHash(algo).update(buf).digest('hex');
async function pool(items,concurrency,run) {
  let index=0;
  const tasks=Array.from({length:concurrency},async()=>{
    while(index<items.length) {const i=index++;await run(items[i],i)}
  });
  await Promise.all(tasks);
}
async function objects() {
  mkdirSync(root+'/objects',{recursive:true});
  const items=load('r2.json').filter(item=>!process.argv[4] || item.Key.startsWith(process.argv[4]));
  if (!items.length) throw new Error('Empty selection');
  const failed=[];
  let done=0;
  await pool(items,12,async({Key,ETag,Size},i)=>{
    const path='objects/'+hash(Key);
    try {
      if (existsSync(root+'/'+path+'.json')) {
        const meta=load(path+'.json');
        if (meta.ETag===ETag && hash(readFileSync(root+'/'+path))===meta.sha256) {done++;return}
      }
      const obj=await s3.send(new GetObjectCommand({Bucket:bucket,Key,IfMatch:ETag}));
      const buf=Buffer.from(await obj.Body.transformToByteArray());
      const md5=ETag.replaceAll('"','');
      if (buf.length!==Size || ETag!==obj.ETag || (/^[a-f0-9]{32}$/.test(md5) && hash(buf,'md5')!==md5)) throw new Error('Object mismatch');
      const plain=buf[0]===31 && buf[1]===139 ? gunzipSync(buf) : buf;
      if (secrets.some(key=>plain.includes(key))) throw new Error('Sensitive content');
      writeFileSync(root+'/'+path,buf);
      save(path+'.json',{Key,ETag,Size,sha256:hash(buf),metadata:obj.Metadata,contentType:obj.ContentType,contentEncoding:obj.ContentEncoding,cacheControl:obj.CacheControl,contentDisposition:obj.ContentDisposition,lastModified:obj.LastModified});
      if (++done%250===0) console.log('R2 verified transfers',done);
    } catch(e) {
      failed.push(i);
      if(failed.length<=5) console.log(i,reason(e),e.stack?.split('\n')[1]);
    }
  });
  console.log({done,failures:failed.length});
  if(failed.length) process.exitCode=1;
}
async function postgres() {
  const expected=load('pg-counts.json');
  mkdirSync(root+'/supabase',{recursive:true});
  await pool(Object.entries(expected),3,async([name,n])=>{
    if (!/^(?:books|authors|quran_verses|tadabbur_[a-z_]+)$/.test(name)) throw new Error('Unknown table');
    const privateTable=/^tadabbur_(user_|mistake|reviewer)/.test(name);
    const rows=[];
    const order=name==='quran_verses'?'verse_key':'id';
    if(n && !['books','authors','quran_verses'].includes(name)) throw new Error('Check new records before export');
    const batchSize=500;
    for(let i=0;i<n;i+=batchSize) {
      const file='private/'+name+'-'+i+'.json';
      if(!existsSync(root+'/'+file)){
        const sql='SELECT * FROM public.'+name+' ORDER BY '+order+' LIMIT '+batchSize+' OFFSET '+i;
        for(let attempt=0;attempt<5;attempt++){
          try {
            const page=await pg(sql);
            if(page.length!==Math.min(batchSize,n-i)) throw new Error('Invalid page');
            save(file,page);
            console.log(name,i+page.length);
            break;
          } catch(e) {
            console.log(name,i,reason(e));
            if(attempt===4) throw e;
            await new Promise(resolve=>setTimeout(resolve,5000*(attempt+1)));
          }
        }
      }
      rows.push(...load(file));
    }
    if(rows.length!==n || new Set(rows.map(r=>r[order])).size!==n) throw new Error('Count mismatch');
    if(name==='books'){
      const identity=rows.map(({id,uploaded_by,uploader_user_id})=>({id,uploaded_by,uploader_user_id}));
      save('private/book-attribution.json',identity);
      for(const r of rows){delete r.uploaded_by;delete r.uploader_user_id}
    }
    save((privateTable?'private/':'supabase/')+name+'.json',rows);
    if(n)console.log(name,rows.length);
  });
}
import { DatabaseSync } from 'node:sqlite';
async function exportSql() {
  const schema=load('d1-schema.json');
  const sizes=load('d1-counts.json');
  const sqlite=new DatabaseSync(':memory:');
  const tables=schema.filter(t=>t.type==='table' && t.name!=='_cf_KV');
  if(tables.some(t=>!Number.isInteger(sizes[t.name]))) throw new Error('Incomplete counts');
  const ddl=tables.filter(t=>!/_fts_(config|idx|data|docsize)$/.test(t.name)).map(t=>t.sql+';');
  sqlite.exec(ddl.join('\n'));
  mkdirSync(root+'/pages',{recursive:true});
  const jobs=[];
  for(const {name,sql} of tables){
    if(/CREATE VIRTUAL TABLE/i.test(sql)) continue;
    const fields=sqlite.prepare('PRAGMA table_info("'+name+'")').all().map(r=>'"'+r.name+'"');
    const without=/WITHOUT ROWID/.test(sql);
    if(!without)fields.unshift('rowid');
    const order=without?(name.endsWith('_idx')?'segid, term':'k'):'rowid';
    const columns=fields.map(c=>'quote('+c+')').join("||','||");
    const prefix=(name.includes('_fts_')?'INSERT OR REPLACE':'INSERT')+' INTO "'+name+'"('+fields.join(',')+') VALUES(';
    const pageSize=name.endsWith('_data')?150:name.endsWith('_docsize')?4000:500;
    for(let offset=0;offset<sizes[name];offset+=pageSize){
      const count=Math.min(sizes[name]-offset,pageSize);
      const query='SELECT '+columns+' AS cells FROM "'+name+'" ORDER BY '+order+' LIMIT '+count+' OFFSET '+offset;
      jobs.push({query,count,prefix,file:'pages/'+name+'-'+offset+'.json'});
    }
  }
  let done=0;
  const failed=[];
  await pool(jobs,4,async ({query,count,file})=>{
    try {
      if(!existsSync(root+'/'+file)){
        const data=await d1(query);
        if(data.length!==count || data.some(r=>typeof r.cells!=='string')) throw new Error('Invalid page');
        save(file,data.map(r=>r.cells));
      }
      if(++done%50===0) console.log('D1 pages',done,jobs.length);
    } catch(e){
      if(failed.length<5) console.log(file,reason(e));
      failed.push(file);
    }
  });
  if(failed.length) {console.log('Failed pages',failed.length);process.exitCode=1;return}
  const parts=['PRAGMA foreign_keys=OFF;','BEGIN;',...ddl];
  for(const job of jobs){
    const page=load(job.file);
    if(page.length!==job.count) throw new Error('Short page');
    parts.push(...page.map(row=>job.prefix+row+');'));
  }
  for(const t of schema.filter(t=>t.type!=='table' && t.sql)) parts.push(t.sql+';');
  parts.push('COMMIT;','PRAGMA foreign_keys=ON;');
  writeFileSync(root+'/d1.sql',parts.join('\n'));
  console.log('Saved D1',tables.length,jobs.length);
}
import {cf} from './source-access.mjs';
async function indexes() {
  const sequences=await d1('SELECT name,seq FROM sqlite_sequence ORDER BY name');
  save('sequences.json',sequences);
  const kv='/storage/kv/namespaces/d73ab8e68ec8401192a7c00a48764f97/keys?limit=1000';
  const cache=[];
  let cursor='';
  do {
    const page=await cf(kv+'&cursor='+encodeURIComponent(cursor));
    cache.push(...page.result.filter(k=>/^(hadith|masail|quran_wbw_v3|tadabbur):/.test(k.name)));
    cursor=page.result_info?.cursor;
  } while(cursor);
  save('cache-keys.json',cache);
  for(const name of ['hadith','masail']){
    const index='/vectorize/v2/indexes/tadabbur-'+name+'-vec';
    const info=(await cf(index+'/info')).result;
    const ids=[];
    let next='';
    while(ids.length<info.vectorCount){
      const result=(await cf(index+'/list?count=1000'+(next?'&cursor='+encodeURIComponent(next):''))).result;
      ids.push(...result.vectors.map(v=>v.id));
      if(!result.isTruncated)break;
      if(!result.nextCursor || result.nextCursor===next) throw new Error('Invalid cursor');
      next=result.nextCursor;
    }
    if(new Set(ids).size!==info.vectorCount || ids.length!==info.vectorCount) throw new Error('Vector drift');
    save('vectors-'+name+'.json',{info,ids});
    console.log(name,ids.length);
  }
}
async function sharedBooks(){
  const records=load('supabase/books.json');
  const keys=new Set();
  for(const row of records) {
    for(const value of [row.pdf_url,row.cover_url,row.epub_or_text_url]){
      if(!value || !value.startsWith('https://taffarusmain.taffarus.com/books/')) continue;
      keys.add(decodeURIComponent(new URL(value).pathname.slice(1)));
    }
  }
  let token;
  const objects=[];
  do {
    const page=await s3.send(new ListObjectsV2Command({Bucket:'taffarus',Prefix:'books/',ContinuationToken:token}));
    objects.push(...(page.Contents||[]));
    token=page.NextContinuationToken;
    if(page.IsTruncated && !token) throw new Error('Incomplete listing');
  } while(token);
  const existing=new Set(objects.map(i=>i.Key));
  const missing=[...keys].filter(key=>!existing.has(key));
  save('shared-books.json',{bucket:'taffarus',objects,missing});
  console.log('Shared book assets',objects.length,'bytes',objects.reduce((s,i)=>s+i.Size,0),'referenced',keys.size,'unresolved',missing.length);
}
const actions={inventory,counts,pgCounts,objects,postgres,exportSql,indexes,sharedBooks};
try {await actions[step]()} catch(e) {console.error(step,reason(e),e.stack?.split('\n').find(l=>l.includes('backup.mjs')));process.exitCode=1}
