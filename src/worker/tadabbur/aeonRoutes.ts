import { aeonQuery } from '../../../worker/aeonClient.js';
import { checkRateLimit } from '../../../worker/rateLimit.js';
import { buildTadabburCorsHeaders, tadabburError, tadabburJson } from './cors';
import type { TadabburWorkerEnv } from './types';

type Query = (sql: string, params: string[]) => Promise<Record<string, unknown>[]>;
const editionPattern = /^[A-Za-z0-9._-]{1,96}$/;
const narrationPattern = /^hadith:[a-z0-9_-]{1,64}:[0-9][a-z0-9.]{0,20}$/;

export const contextSQL = `
  SELECT p.source_verified,p.identity_verified,p.integrity_verified,p.rights_verified,p.scholarly_reviewed,
    EXISTS(SELECT 1 FROM tadabbur.published_documents WHERE canonical_id=$1 AND edition_id=$2) AS released,
    (SELECT c.body FROM tadabbur.published_documents c JOIN tadabbur.editions e USING(edition_id)
     WHERE c.canonical_id=$1 AND e.kind='commentary' AND c.locator->>'for_edition_id'=$2
     ORDER BY c.edition_id LIMIT 1) AS commentary,
    (SELECT jsonb_agg(DISTINCT l.target_id) FROM tadabbur.entity_links l
     JOIN tadabbur.published_documents t ON t.canonical_id=l.target_id
     WHERE l.source_id=$1 AND l.reviewed) AS related
  FROM tadabbur.verification_passports p WHERE p.canonical_id=$1 AND p.edition_id=$2`;

export const tafsirSQL = `
  SELECT d.canonical_id, d.content_sha256, d.locator->>'first' AS first, d.locator->>'last' AS last,
    d.scholarly_reviewed, d.rights_verified
  FROM tadabbur.reader_documents d JOIN tadabbur.editions e USING(edition_id)
  WHERE e.kind='tafsir' AND d.edition_id=$2 AND d.canonical_id LIKE ('quran:'||$1||':%')
  ORDER BY d.canonical_id`;

export const searchSQL = `
  WITH terms AS (SELECT plainto_tsquery('simple',public.taffarus_norm_text($1)) q)
  SELECT d.canonical_id,d.edition_id,e.lang,d.version,d.content_sha256,
    d.scholarly_reviewed,d.rights_verified,
    left(coalesce(d.body,h.text_display),480) AS excerpt
  FROM tadabbur.reader_documents d JOIN tadabbur.editions e USING (edition_id)
  CROSS JOIN terms
  LEFT JOIN public.hadith_translations h ON d.domain='hadith'
    AND h.edition_id=d.edition_id AND 'hadith:'||h.canonical_id=d.canonical_id
    AND encode(sha256(convert_to(h.text_display,'UTF8')),'hex')=d.content_sha256
  WHERE ($2='' OR e.lang=$2) AND (d.body IS NOT NULL OR h.text_display IS NOT NULL)
    AND (d.canonical_id=$1 OR to_tsvector('simple',public.taffarus_norm_text(d.body)) @@ terms.q OR h.search_tsv @@ terms.q)
  ORDER BY (d.canonical_id=$1) DESC, d.canonical_id,d.edition_id LIMIT 20`;

function link(id: string) {
  if (/^quran:\d{1,3}:\d{1,3}$/.test(id) || narrationPattern.test(id)) {
    return [{canonical_id:id,title:id,href:'/'+id.replaceAll(':','/')}];
  }
  if (/^masail:[a-z0-9_-]+:v\d+:p\d+:m\d+$/.test(id)) {
    return [{canonical_id:id,title:id,href:'/fiqh/'+id.slice(7).replaceAll(':','-')}];
  }
  return [];
}

export async function handleAeonRoute(request: Request, env: TadabburWorkerEnv, path: string,
  query: Query = async (sql,params) => (await aeonQuery(env,sql,params)).rows) {
  const error = (status:number,code:string,msg:string) => tadabburError(request,env,status,code,msg);
  if (request.method!=='GET') return error(405,'METHOD_NOT_ALLOWED','Use GET.');
  const rate = checkRateLimit(request,{bucket:'tadabbur_v2',maxRequests:60,windowMs:60_000});
  if (rate.response) {
    const headers = new Headers(rate.response.headers);
    for (const [k,v] of Object.entries(buildTadabburCorsHeaders(request,env))) headers.set(k,v);
    return new Response(rate.response.body,{status:429,headers});
  }
  const params = new URL(request.url).searchParams;
  const edition = params.get('edition_id') || '';
  const id = params.get('canonical_id') || '';
  const send = (data:unknown) => tadabburJson(request,env,data);
  try {
    if (path==='/api/tadabbur/v2/context') {
      if (!editionPattern.test(edition) || !narrationPattern.test(id)) return error(400,'BAD_REFERENCE','An exact narration and edition are required.');
      const [r] = await query(contextSQL,[id,edition]);
      const passport = {
        source_verified:r?.source_verified===true, identity_verified:r?.identity_verified===true,
        integrity_verified:r?.integrity_verified===true, rights_verified:r?.rights_verified===true,
        scholarly_reviewed:r?.scholarly_reviewed===true,
      };
      const approved = r?.released===true && Object.values(passport).every(Boolean);
      return send({canonical_id:id,edition_id:edition,passport,
        commentary:approved && typeof r.commentary==='string'?r.commentary:null,
        links:approved && Array.isArray(r.related)?r.related.flatMap(link):[]});
    }
    if (path==='/api/tadabbur/v2/tafsir') {
      const surah = params.get('surah') || '';
      if (!editionPattern.test(edition) || !/^[1-9]\d{0,2}$/.test(surah) || Number(surah)>114)
        return error(400,'BAD_REFERENCE','An exact Surah and edition are required.');
      return send({surah:Number(surah),edition_id:edition,entries:await query(tafsirSQL,[surah,edition])});
    }
    if (path==='/api/tadabbur/v2/search') {
      const q = params.get('q')?.trim() || '';
      const lang = params.get('lang') || '';
      if (!q || q.length>160 || (lang && !/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(lang)))
        return error(400,'BAD_QUERY','Check the query and language.');
      const ref = q.match(/^([1-9]\d{0,2}):([1-9]\d{0,2})$/);
      const hadith = q.match(/^([a-z][a-z0-9_-]{1,63})\s+(\d+[a-z]?)$/i);
      const key = ref?'quran:'+q:hadith?'hadith:'+hadith[1].toLowerCase()+':'+hadith[2].toLowerCase():q;
      return send({results:await query(searchSQL,[key,lang])});
    }
    return error(404,'NOT_FOUND','Unknown corpus endpoint.');
  } catch {
    return error(503,'CORPUS_UNAVAILABLE','The corpus is temporarily unavailable. Please retry.');
  }
}
