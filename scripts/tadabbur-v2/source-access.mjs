import { readFileSync } from 'node:fs';
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';

const env = process.env;
export const bucket = 'tadabbur-storage';
export const db = 'eb93ae9e-8b51-46a1-95c1-e36eaafcad68';
const project = new URL(env.SUPABASE_URL).hostname.split('.')[0];
const linked = JSON.parse(readFileSync('supabase/.temp/linked-project.json'));
if (!Object.values(linked).includes(project) || !/^[a-z]{20}$/.test(project)
    || env.CLOUDFLARE_D1_DATABASE_ID !== db || !/^[a-f0-9]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID)) {
  throw new Error('Unexpected project config');
}
export const s3 = new S3Client({
  region: 'auto', endpoint: 'https://' + env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com',
  credentials: {accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY},
  forcePathStyle: true, maxAttempts: 5,
});
export async function readApi(url, key, body) {
  for (let n = 0; n < 5; n++) {
    const response = await fetch(url, {
      redirect: 'error', method: body ? 'POST' : 'GET',
      headers: {Authorization: 'Bearer ' + key, 'Content-Type':'application/json'},
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(90000),
    });
    if (response.ok) return response.json();
    if (![429,500,502,503,504].includes(response.status) || n === 4)
      throw new Error('HTTP ' + response.status);
    await new Promise(resolve => setTimeout(resolve, 2000 * (n + 1)));
  }
}
export async function pg(query) {
  if (!/^\s*SELECT /i.test(query)) throw new Error('Read only');
  return readApi('https://api.supabase.com/v1/projects/' + project + '/database/query',
    env.SUPABASE_ACCESS_TOKEN, {query,read_only:true});
}
export async function cf(path,body) {
  return readApi('https://api.cloudflare.com/client/v4/accounts/' + env.CLOUDFLARE_ACCOUNT_ID + path,
    env.CLOUDFLARE_API_TOKEN,body);
}
export async function d1(sql) {
  if (!/^\s*SELECT /i.test(sql)) throw new Error('Read only');
  const response = await cf('/d1/database/' + db + '/query',{sql});
  return response.result[0].results;
}
export const publicTables = "SELECT tablename AS name FROM pg_tables WHERE schemaname='public' AND tablename ~* '(tadabbur|book|fiqh|ibadah|masail|quran|hadith|halal|islamic_name|^authors$)' order by 1";
export const d1Schema = "SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";
export function reason(e) {
  return /^(HTTP \d{3}|Read only)$/.test(e.message) ? e.message : [e.name,e.cause?.code,e.$metadata?.httpStatusCode].filter(Boolean).join(' ');
}
if (process.argv[2] === 'discover') {
  const probes = {
    supabase: async()=> (await pg(publicTables)).map(t=>t.name),
    cloudflare: async()=> (await d1(d1Schema)).filter(t=>t.type==='table').map(t=>t.name),
    vectorize: async()=> (await cf('/vectorize/v2/indexes')).result.filter(i=>i.name.startsWith('tadabbur')).map(i=>[i.name,i.config]),
    kv: async()=> (await cf('/storage/kv/namespaces/d73ab8e68ec8401192a7c00a48764f97/keys?limit=1000')).success,
    books: async()=> (await s3.send(new ListObjectsV2Command({Bucket:bucket,MaxKeys:10}))).KeyCount,
  };
  await Promise.all(Object.entries(probes).map(async ([name,test])=>{
    try {console.log(name,await test())} catch (e) {console.log(name,reason(e));process.exitCode=1}
  }));
}
