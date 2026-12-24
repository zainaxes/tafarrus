import { withAeonClient } from './aeonClient.js';

export const primary = env => env?.DATABASE_PRIMARY === 'aeon';
const views = new Set(['public_verified_tracks','public_verified_reciters','public_verified_books',
  'public_verified_live_streams','public_verified_authors']);
const catalog = new Map([
  ['categories','is_active'],['home_sections','is_active'],['remote_app_config',"id='default'"],
  ['moderation_rules','is_active'],['article_categories','true'],['articles','is_verified_sunni']
]);
const searches = new Set(['rpc/search_books_paginated','rpc/search_tracks_paginated']);
const setReturning=new Set(['hybrid_search_personalized','match_imported_items','get_unembedded_tracks','fanout_candidates_v2','get_recommendation_candidates']);
const workerRpc=new Set([...setReturning,...('accept_blend_invite acquire_lyrics_lock release_lyrics_lock '+
  'compute_track_hook_start compute_user_recap record_lamhat_clip_metric seed_user_taste_from_onboarding '+
  'synthesize_imported_taste_vector update_user_vectors_v2 update_shelf_bandit_reward rpc_ingest_telemetry_batch '+
  'get_category_browse_feed heal_track_duration compute_monthly_scholar_payouts '+
  'recompute_track_cooccurrence recompute_track_highlights').split(' ')]);
const authenticatedRpc=new Set(('rpc_toggle_like rpc_toggle_dislike rpc_toggle_save rpc_toggle_follow '+
  'rpc_get_studio_overview rpc_get_creator_audience rpc_get_track_analytics rpc_get_latest_track_benchmark '+
  'rpc_compare_tracks rpc_get_studio_content_analytics rpc_get_studio_audience_analytics '+
  'get_creator_diagnostics').split(' '));
const member = new Set(['user_profiles','user_saved_tracks','user_playlists','playlist_tracks',
  'user_playback_state','user_push_tokens','user_subscriptions','user_notifications','user_recap_snapshots','user_blocks']);
const internal = new Set(('tracks reciters releases authors books badge_tiers chart_snapshots clips lamhat_clips '+
  'track_lyrics track_rewind_heatmaps track_metrics_daily track_metrics_minutely track_comments track_likes '+
  'track_saves track_shares track_geo_daily track_traffic_daily track_retention_buckets creator_profiles '+
  'creator_follows creator_submitted_lyrics creator_blocked_users creator_audience_hourly_heatmap creator_device_lang_daily '+
  'creator_analytics_daily listener_profiles playlists playlist_items profile_follows user_collection_items user_events '+
  'user_taste_profiles user_track_memory user_notifications playback_sessions impression_logs item_cooccurrence '+
  'item_embeddings moderation_rules content_reports experiments experiment_metrics_daily system_alerts user_subscriptions '+
  'course_waitlist rec_model_configs admin_audit_logs blend_invites blend_playlists halqah_rooms public_playlists '+
  'scholar_patronage_txns scholar_payout_ledger explore_tags remote_rss_feeds live_streams import_jobs quran_verses '+
  'actor_seen_items blocked_media_hashes play_events search_events shelf_bandit_stats telemetry_events '+
  'track_bandit_stats track_moment_heatmap trending_topics track_cooccurrence track_rec_metadata item_quality_metrics '+
  'user_blocks ugc_terms_acceptances').split(' '));
const reserved = new Set(['select','order','limit','offset','on_conflict']);
const ops = new Map([['eq','='],['neq','IS DISTINCT FROM'],['gt','>'],['lt','<'],['gte','>='],['lte','<='],
  ['ilike','ILIKE'],['like','LIKE'],['cs','@>']]);
function bad(status=400) { throw Object.assign(Error('Invalid database operation'),{status}); }
function ident(name) {
  if (typeof name!=='string' || !/^[a-z][a-z0-9_]{0,62}$/.test(name)) bad();
  return '"'+name+'"';
}
function splitList(text) {
  const parts=[];
  let depth=0,start=0;
  for(let i=0;i<text.length;i++){
    if(text[i]==='(') depth++;
    if(text[i]===')') depth--;
    if(depth<0 || depth>2) bad();
    if(!depth && text[i]===','){parts.push(text.slice(start,i));start=i+1;}
  }
  if(depth) bad();
  parts.push(text.slice(start));
  if(parts.length>1000) bad();
  return parts;
}
function inner(text) {
  if(!text.startsWith('(')||!text.endsWith(')')) bad();
  return text.slice(1,-1);
}
function projection(text,table) {
  return splitList(text).map(field=>{
    field=field.trim();
    if(field==='*')return 'a.*';
    if(table==='user_playlists' && field==='playlist_tracks(track_id,position)')
      return "(SELECT coalesce(json_agg(json_build_object('track_id',p.track_id,'position',p.position) ORDER BY p.position),'[]') FROM public.playlist_tracks p WHERE p.playlist_id=a.id) AS playlist_tracks";
    return 'a.'+ident(field);
  }).join(',');
}

export function statement(path,method,headers,body,scope) {
  if(path.length>32000) bad();
  const cut=path.indexOf('?');
  const table=cut<0?path:path.slice(0,cut);
  const params=new URLSearchParams(cut<0?'':path.slice(cut+1));
  const read=method==='GET'||method==='HEAD';
  const values=[];
  const bind=v=>{values.push(v);return '$'+values.length;};
  if(table.startsWith('rpc/') && !searches.has(table)){
    const name=table.slice(4);
    if(scope!=='service')bad(403);
    if(!workerRpc.has(name)&&!authenticatedRpc.has(name))bad(501);
    if(method!=='POST'||!body||Array.isArray(body))bad();
    const args=Object.entries(body).map(([k,v])=>{
      if(!k.startsWith('p_'))bad();
      if(k==='p_events'||k==='p_items')v=JSON.stringify(v);
      if(k==='p_query_embedding'&&typeof v==='string')v=JSON.parse(v);
      return ident(k)+'=>'+bind(v);
    });
    const call='taffarus_api.'+ident(name)+'('+args.join(',')+')';
    const scalar=!setReturning.has(name);
    return {text:scalar?'SELECT '+call+' AS result':'SELECT * FROM '+call,values,scalar,authenticated:authenticatedRpc.has(name)};
  }
  if(searches.has(table)){
    if(method!=='POST' || !body || Array.isArray(body)) bad();
    const args=Object.entries(body).map(([k,v])=>{
      if(!/^p_(query|cursor_created_at|cursor_id|limit|language|subject|category_slug|reciter_id)$/.test(k)) bad();
      return ident(k)+'=>'+bind(v);
    });
    return {text:'SELECT * FROM taffarus_api.'+ident(table.slice(4))+'('+args.join(',')+')',values};
  }
  if(scope==='public' && (!read || (!views.has(table)&&!catalog.has(table)))) bad(403);
  if(scope==='member' && !member.has(table)) bad(403);
  if(scope==='service' && !internal.has(table) && !member.has(table) && !catalog.has(table) && !views.has(table)) bad(501);
  if(views.has(table)&&!read) bad(403);
  const from=(views.has(table)?'taffarus_api.':'public.')+ident(table);
  const filters=[];
  if(scope==='public' && catalog.has(table)) filters.push(catalog.get(table));
  function predicate(key,expr) {
    const name='a.'+ident(key);
    const pos=expr.indexOf('.');
    if(pos<1) bad();
    const op=expr.slice(0,pos), v=expr.slice(pos+1);
    if(op==='in')return name+' IN ('+splitList(inner(v)).map(x=>bind(x.replace(/^"|"$/g,''))).join(',')+')';
    if(op==='is'||op==='not'){
      if(!/^(is\.)?(true|false|null)$/.test(v))bad();
      return name+' IS '+(op==='not'?'NOT ':'')+v.replace(/^is\./,'');
    }
    if(!ops.has(op))bad();
    return name+' '+ops.get(op)+' '+bind(op.endsWith('like')?v.replaceAll('*','%'):v);
  }
  for(const [key,expr] of params){
    if(reserved.has(key))continue;
    if(key==='or'||key==='and'){
      const clauses=splitList(inner(expr)).map(v=>{
        const first=v.indexOf('.');
        if(first<1)bad();
        return predicate(v.slice(0,first),v.slice(first+1));
      });
      filters.push('('+clauses.join(key==='or'?' OR ':' AND ')+')');
    }else filters.push(predicate(key,expr));
  }
  const where=filters.length?' WHERE '+filters.join(' AND '):'';
  const returning=projection(params.get('select')||'*',table);
  let text,countSql=null,countValues=null;
  if(read){
    countSql='SELECT count(*)::bigint AS total FROM '+from+' a'+where;
    countValues=values.slice();
    text='SELECT '+returning+' FROM '+from+' a'+where;
    if(params.get('order'))text+=' ORDER BY '+params.get('order').split(',').map(s=>{
      const [col,...mods]=s.split('.');
      if(!/^(?:(?:asc|desc)\.?\b)?(?:nullsfirst|nullslast)?$/.test(mods.join('.')))bad();
      return 'a.'+ident(col)+' '+mods.join(' ').replace('nulls','nulls ');
    }).join(',');
    const limit=Number(params.get('limit')??1000),offset=Number(params.get('offset')??0);
    if(!Number.isSafeInteger(limit)||!Number.isSafeInteger(offset)||limit<0||offset<0)bad();
    text+=' LIMIT '+bind(Math.min(1000,limit))+' OFFSET '+bind(offset);
  }else if(method==='DELETE'){
    if(!where)bad();
    text='DELETE FROM '+from+' a'+where+' RETURNING '+returning;
  }else if(method==='POST'||method==='PATCH'){
    const rows=Array.isArray(body)?body:[body];
    if(!rows.length||rows.length>2000||!rows[0])bad();
    const cols=Object.keys(rows[0]).sort();
    if(!cols.length||rows.some(r=>Object.keys(r).sort().join(',')!==cols.join(',')))bad();
    const list=cols.map(ident).join(',');
    if(method==='POST'){
      if(where)bad();
      text='INSERT INTO '+from+' AS a ('+list+') SELECT '+list+' FROM jsonb_populate_recordset(NULL::'+from+','+bind(JSON.stringify(rows))+'::jsonb)';
      const conflict=params.get('on_conflict')?.split(',')||[];
      const prefer=headers.get('prefer')||'';
      if(prefer.includes('ignore-duplicates'))text+=' ON CONFLICT DO NOTHING';
      else if(prefer.includes('merge-duplicates')||conflict.length){
        const keys=conflict.length?conflict:['id'];
        const update=cols.filter(k=>!keys.includes(k)).map(k=>ident(k)+'=excluded.'+ident(k));
        text+=' ON CONFLICT ('+keys.map(ident).join(',')+') DO '+(update.length?'UPDATE SET '+update.join(','):'NOTHING');
      }
    }else{
      if(!where||rows.length!==1)bad();
      text='UPDATE '+from+' AS a SET ('+list+')=(SELECT '+list+' FROM jsonb_populate_record(NULL::'+from+','+bind(JSON.stringify(rows[0]))+'::jsonb))'+where;
    }
    text+=' RETURNING '+returning;
  }else bad(405);
  return {text,values,countSql,countValues};
}

async function scopedQuery(client,subject,sql,values,memberRole) {
  if(!/^[0-9a-f-]{36}$/i.test(subject))bad(401);
  await client.query('BEGIN');
  try {
    if(memberRole) await client.query("SET LOCAL ROLE taffarus_member");
    await client.query("SELECT set_config('app.subject',$1,true)",[subject]);
    const result=await client.query(sql,values);
    await client.query('COMMIT');
    return result;
  } catch(e){await client.query('ROLLBACK');throw e;}
}

export async function aeonRest(env,path,init={},scope='service'){
  try{
    const method=init.method||'GET';
    const read=method==='GET'||method==='HEAD';
    const headers=new Headers(init.headers);
    const body=init.body?JSON.parse(init.body):null;
    const {text,values,scalar,authenticated,countSql,countValues}=statement(path,method,headers,body,scope);
    if(authenticated && (!env.AEON_RPC_USER || (body.p_user_id && body.p_user_id!==env.AEON_RPC_USER)))bad(403);
    const countExact=read && !scalar && Boolean(countSql) && (headers.get('prefer')||'').includes('count=exact');
    const exec=client=>scope==='member'||authenticated
      ?scopedQuery(client,authenticated?env.AEON_RPC_USER:env.AEON_SUBJECT,text,values,!authenticated):client.query(text,values);
    let result,totalCount=null;
    if(countExact){
      [result,totalCount]=await withAeonClient(env,async client=>{
        const mainRes=await exec(client);
        const cntRes=await (scope==='member'||authenticated
          ?scopedQuery(client,authenticated?env.AEON_RPC_USER:env.AEON_SUBJECT,countSql,countValues,!authenticated):client.query(countSql,countValues));
        return [mainRes,Number(cntRes.rows[0]?.total??0)];
      });
    }else{
      result=await withAeonClient(env,exec);
    }
    if(scalar)return Response.json(result.rows[0].result??null,{headers:{'cache-control':'no-store'}});
    const single=headers.get('accept')?.includes('application/vnd.pgrst.object+json');
    if(single&&result.rows.length!==1)bad(406);
    const minimal=headers.get('prefer')?.includes('return=minimal');
    const respHeaders={'cache-control':'no-store'};
    if(totalCount!==null){
      const rangeStart=Number(new URLSearchParams(path.includes('?')?path.slice(path.indexOf('?')+1):'').get('offset')??0);
      const len=result.rows.length;
      respHeaders['content-range']=len>0?`${rangeStart}-${rangeStart+len-1}/${totalCount}`:`*/${totalCount}`;
    }
    if(minimal || method==='HEAD')return new Response(null,{status:minimal?204:200,headers:respHeaders});
    return Response.json(single?result.rows[0]:result.rows,{headers:respHeaders});
  }catch(e){
    const status=e.status||(e.code==='42501'?403:e.code==='23505'?409:e.code?.startsWith('22')?400:503);
    return Response.json({code:'DATABASE_REQUEST_FAILED',message:'Database request unavailable'},{status});
  }
}
export function databaseFetch(env,url,init={}){
  if(!primary(env))return fetch(url,init);
  const marker='/rest/v1/';
  const pos=url.indexOf(marker);
  if(pos<0)throw Error('Expected a database path');
  return aeonRest(env,url.slice(pos+marker.length),init,env.AEON_SUBJECT?'member':'service');
}
