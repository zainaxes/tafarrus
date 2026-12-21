import {run} from './connection.mjs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
await run(async db=>{
  const actor=randomUUID();
  const [{id,owner}]=(await db.query('SELECT id,taffarus_api.resolve_track_creator_id(id) AS owner FROM public.tracks WHERE reciter_id IS NOT NULL LIMIT 1')).rows;
  const cases=[
    ['get_category_browse_feed',['quran',5]],
    ['get_unembedded_tracks',[2]],
    ['compute_track_hook_start',[id]],
    ['acquire_lyrics_lock',[id]],
    ['rpc_toggle_like',[id,actor]],
    ['rpc_toggle_save',[id,'Saved',actor]],
    ['rpc_toggle_follow',[owner,actor]],
    ['rpc_toggle_dislike',[id,actor]],
    ['rpc_get_creator_audience',[owner,'28d'],owner],
    ['rpc_get_studio_overview',[owner,'28d'],owner],
    ['rpc_get_track_analytics',[id,'28d'],owner],
    ['rpc_get_studio_content_analytics',[owner],owner],
    ['rpc_get_studio_audience_analytics',[owner],owner],
    ['rpc_get_latest_track_benchmark',[owner],owner],
    ['rpc_compare_tracks',[owner,[id]],owner],
    ['rpc_get_studio_overview',[owner,'28d'],actor,'42501'],
    ['rpc_ingest_telemetry_batch',[JSON.stringify(['playback_start','playback_start','impression','click'].map(type=>({type,track_id:id,session_id:actor}))) ]],
    ['compute_user_recap',[actor,'monthly']],
    ['seed_user_taste_from_onboarding',[actor,[owner],['ur'],[]]],
    ['update_user_vectors_v2',[actor]],
    ['hybrid_search_personalized',['quran',null,actor,5]],
    ['match_imported_items',['[]']],
    ['synthesize_imported_taste_vector',[actor,[id]]],
    ['heal_track_duration',[id,321]],
    ['compute_monthly_scholar_payouts',['2026-12-01']],
    ['get_creator_diagnostics',[owner],owner],
    ['get_creator_diagnostics',[owner],actor,'42501'],
    ['recompute_track_cooccurrence',[45]],
    ['recompute_track_highlights',[]],
    ['get_recommendation_candidates',[actor,'home','morning',10]]
  ];
  let errors=0;
  for(const [name,args,subject=actor,denied] of cases){
    await db.query('BEGIN');
    try{
      await db.query("SELECT set_config('app.subject',$1,true)",[subject]);
      const sql='SELECT * FROM taffarus_api.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')';
      const result=await db.query(sql,args);
      assert.ok(!denied);
      if(name==='rpc_ingest_telemetry_batch')assert.equal((await db.query('SELECT count(*)::int n FROM public.playback_sessions WHERE session_id=$1',[actor])).rows[0].n,1);
      console.log('PASS',name,result.rowCount);
    }catch(e){
      if(denied && e.code===denied)console.log('PASS forbidden',name);
      else{
        const safe=e.message?.match(/^(?:column|relation|function|operator|field|record) [a-zA-Z_0-9" .(),\[\]]{1,100}/)?.[0];
        console.log('FAIL',name,e.code,e.routine,safe??'',e.where?.match(/line [0-9]+/)?.[0]||'');
        errors++;
      }
    }finally{await db.query('ROLLBACK');}
  }
  console.log('Rolled back',cases.length,'scenarios. Failures',errors);
  assert.equal(errors,0);
});
