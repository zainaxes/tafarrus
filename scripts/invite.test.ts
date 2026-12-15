import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBlendApi } from '../worker/socialRoutes.js';

const env = { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture', SUPABASE_URL:'https://fixture.invalid' };
function request(action='lookup') {
  const path = '/api/blend/' + (action === 'lookup' ? 'test-token' : action);
  return handleBlendApi(new Request('https://fixture.invalid'+path,action === 'lookup'?{}:{
    method:'POST',body:JSON.stringify({userId:'test-user',invite_token:'test-token'}),
  }),env,path);
}

test('missing, expired and failed invite reads return no names, playlists or fabricated results',async()=>{
  const original=globalThis.fetch;
  try {
    for(const [status,code] of [['expired',410],['missing',404],['offline',503]] as const) {
      const calls:string[]=[];
      globalThis.fetch=(async (url:string)=>{
        calls.push(url);
        if (url.endsWith('/rpc/accept_blend_invite')) return Response.json({status},{status:status==='offline'?503:200});
        return Response.json(status==='missing'?[]:[{status,creator_name:'Hidden name'}],{status:status==='offline'?503:200});
      }) as typeof fetch;
      for (const action of ['lookup','accept']) {
        const res=await request(action);
        assert.equal(res.status,code);
        assert.doesNotMatch(await res.text(),/Hidden name|test-token|harmony_pct/);
      }
      assert.equal(calls.length,2);
      if(status==='offline') assert.equal((await request('invite')).status,503);
    }
  } finally {globalThis.fetch=original;}
});

test('pending invites can be accepted and accepted playlists reopened',async()=>{
  const original=globalThis.fetch;
  let status='pending';
  try {
    globalThis.fetch=(async(url:string,init:RequestInit)=>{
      if (url.endsWith('/rpc/accept_blend_invite')) {
        if (status === 'accepted') return Response.json({status});
        status='accepted';
        return Response.json({status:'created',blend:{id:'demo',tracks:[]}});
      }
      if (url.includes('blend_playlists?')) return Response.json([{track_entries:[{title:'Test'}]}]);
      assert.equal(init.method, 'GET');
      return Response.json([{status,creator_name:'Example',creator_user_id:'creator-id'}]);
    }) as typeof fetch;
    assert.equal((await (await request()).json()).invite.creator_name,'Example');
    assert.equal((await request('accept')).status,200);
    assert.equal((await (await request()).json()).blend.tracks[0].title,'Test');
    assert.equal((await request('accept')).status,409);
  } finally {globalThis.fetch=original;}
});
