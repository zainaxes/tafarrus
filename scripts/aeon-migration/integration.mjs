import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {run} from './connection.mjs';

// Bundle real Worker handlers with one transaction-bound database client. No production
// bindings or real user credentials enter the test bundle. Unexpected network calls fail.
const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {handleTadabburWorkerRequest as corpus} from './src/worker/tadabbur/index.ts';
    export {handleTadabburNamesRequest as names} from './worker/routes/tadabburNames.ts';
    export {aeonCorpus} from './worker/aeonCorpus.js';
    export {handleLibraryV1Route as library} from './worker/libraryRoutes.js';
    export {requireAuth} from './worker/authMiddleware.js';
    export {aeonRest} from './worker/aeonRest.js';`},
  format:'esm',platform:'node',bundle:true,write:false,
  plugins:[{name:'transaction',setup(b){
    b.onLoad({filter:/aeonClient\.js$/},()=>({contents:`
      export const withAeonClient=(env,fn)=>fn(env.client);
      export const aeonQuery=(env,q,p)=>env.client.query(q,p);`}));
  }}],
});
const api=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
await run(async db=>{
  const a=randomUUID(),b=randomUUID(),track=randomUUID();
  let actor=a;
  const realFetch=globalThis.fetch;
  const failures=[];
  const operations=[];
  const env={DATABASE_PRIMARY:'aeon',SUPABASE_URL:'https://auth.invalid',SUPABASE_ANON_KEY:'test',
    client:{async query(sql,params){
      if(sql==='BEGIN')return db.query('SAVEPOINT request_scope');
      if(sql==='COMMIT'){
        await db.query('RESET ROLE');
        return db.query('RELEASE SAVEPOINT request_scope');
      }
      if(sql==='ROLLBACK')return db.query('ROLLBACK TO SAVEPOINT request_scope');
      try { return await db.query(sql,params); }
      catch(e){ operations.push(e.code);throw e; }
    }}};
  env.TADABBUR_DB=api.aeonCorpus(env);
  const req=(path,data,method)=>new Request('https://taffarus.com'+path,{
    method:method||(data?'POST':'GET'),headers:{Authorization:'Bearer test.identity.signature','Content-Type':'application/json'},
    body:data?JSON.stringify(data):undefined});
  const lib=async(path,data,method)=>{
    const r=req('/api/v1/me/'+path,data,method);
    return api.library(r,env,new URL(r.url).pathname,new URL(r.url));
  };
  async function test(label,work) {
    await db.query('SAVEPOINT scenario');
    operations.length=0;
    try { await work();assert.equal(operations.length,0);console.log('PASS',label); }
    catch(e) { failures.push(label);console.log('FAIL',label,e.code||e.name,operations,
      typeof e.actual==='number'?e.actual:'');await db.query('ROLLBACK TO SAVEPOINT scenario'); }
    await db.query('RELEASE SAVEPOINT scenario');
  }
  await db.query('BEGIN');
  try {
    globalThis.fetch=async url=>{
      if(url!=='https://auth.invalid/auth/v1/user')throw Error('Unexpected network request');
      return actor?Response.json({id:actor,user_metadata:{role:'admin'}}):new Response(null,{status:401});
    };
    await db.query("INSERT INTO public.user_profiles(id,role) VALUES ($1,'listener'),($2,'creator')",[a,b]);
    await test('auth and database roles',async()=>{
      assert.equal((await api.requireAuth(new Request('https://taffarus.com'),env)).response.status,401);
      actor=null;assert.equal((await api.requireAuth(req('/'),env)).response.status,401);
      actor=a;assert.equal((await api.requireAuth(req('/'),env,['admin'])).response.status,403);
      actor=b;assert.equal((await api.requireAuth(req('/'),env,['creator'])).ok,true);
      actor=a;
    });
    await test('cross-account profile isolation',async()=>{
      const user={...env,AEON_SUBJECT:a};
      const r=await api.aeonRest(user,'user_profiles?select=id',{},'member');
      assert.equal(r.status,200);assert.deepEqual(await r.json(),[{id:a}]);
      const other=await api.aeonRest(user,'user_profiles?id=eq.'+b,{method:'PATCH',body:JSON.stringify({display_name:'test'})},'member');
      assert.deepEqual(await other.json(),[]);
      const escalation=await api.aeonRest(user,'user_profiles?id=eq.'+a,{method:'PATCH',body:JSON.stringify({role:'admin'})},'member');
      assert.equal(escalation.status,403);assert.equal(operations.pop(),'42501');
    });
    await test('playlist privacy',async()=>{
      actor=a;
      const create=await lib('playlists',{title:'Temporary check'});
      assert.ok(create.ok);const list=await (await lib('playlists')).json();
      assert.equal(list.data.length,1);const id=list.data[0].id;
      actor=b;assert.equal((await (await lib('playlists')).json()).data.length,0);
      const r=await api.aeonRest({...env,AEON_SUBJECT:b},'playlist_tracks',{method:'POST',body:JSON.stringify({playlist_id:id,track_id:track})},'member');
      assert.equal(r.status,403);assert.equal(operations.pop(),'42501');
      actor=a;
    });
    await test('public catalog boundary',async()=>{
      for(const path of ['user_profiles','tracks','creator_auth_secrets','rpc/delete_user_account_cascade']){
        assert.equal((await api.aeonRest(env,path,{},'public')).status,403);
      }
      for(const table of ['public_verified_tracks','public_verified_reciters','public_verified_books','public_verified_live_streams','public_verified_authors','home_sections','categories','remote_app_config']){
        const result=await api.aeonRest(env,table+'?limit=1',{},'public');
        assert.equal(result.status,200);assert.equal((await result.json()).length,1);
      }
    });
    for(const name of ['tracks','books'])await test('search '+name,async()=>{
      const result=await api.aeonRest(env,'rpc/search_'+name+'_paginated',{method:'POST',body:JSON.stringify({p_query:'quran',p_limit:5})},'public');
      assert.equal(result.status,200);assert.ok((await result.json()).length>0);
    });
    for(const path of ['names/search?q=Ali','names/by-letter?letter=A','hadith/meta','hadith/editions','masail/categories','masail/books','topics','v2/context?canonical_id=hadith:bukhari:1&edition_id=ar_bukhari','v2/tafsir?surah=1&edition_id=en-al-jalalayn','v2/search?q=2:255','hadith/translations/search','search/unified']){
      await test(path,async()=>{
        const r=req('/api/tadabbur/'+path,path.endsWith('search')||path.endsWith('unified')?{query:'prayer',q:'prayer'}:undefined);
        const res=await (path.startsWith('names/')?api.names:api.corpus)(r,env);
        assert.equal(res.status,200);
        if(path==='hadith/translations/search')assert.ok((await res.json()).results.length);
      });
    }
  }finally{
    globalThis.fetch=realFetch;
    await db.query('ROLLBACK');
  }
  assert.equal((await db.query('SELECT count(*)::int n FROM public.user_profiles WHERE id IN ($1,$2)',[a,b])).rows[0].n,0);
  console.log('Rollback verified. Failed tests',failures.length);
  assert.equal(failures.length,0);
});
