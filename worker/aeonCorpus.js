import { aeonQuery } from './aeonClient.js';

// Only the Worker's fixed SQL templates enter this adapter. Request values are always bound.
const indexes = {
  names_fts:['names_entries','n'], hadith_translations_fts:['hadith_translations','t'],
  hadith_fts:['hadith_entries','e'], masail_fts:['masail_entries','e'],
  quran_fts:['quran_ayahs_index','q'], topic_hubs_fts:['topic_hubs','t'],
  media_segments_fts:['media_segments_index','m'],
};

export function corpusStatement(template, bindings) {
  const params = bindings.slice();
  let n=0;
  let sql = template.replace(/\?/g,()=>'$'+(++n))
    .replaceAll('unixepoch()', 'floor(extract(epoch from now()))::bigint')
    .replaceAll('CAST(e.hadith_number AS REAL)', "nullif(substring(e.hadith_number from '^[0-9]+[.]?[0-9]*'),'')::real");
  if (n!==params.length) throw Error('Invalid corpus parameter count');
  const match = sql.match(/(\w+_fts) MATCH \$(\d+)/);
  if (match) {
    const [,index,pos] = match;
    const [table,alias] = indexes[index];
    const literal = String(params[Number(pos)-1]);
    const isOr = literal.includes(' OR ');
    const rawWords = literal.match(/[\p{L}\p{M}\p{N}]+/gu)?.filter(t=>t!=='OR' && t!=='AND' && t!=='NOT') || [];
    const stripMarks = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/[ىیئ]/g, 'ي')
        .replace(/ے/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/[ةہھۀ]/g, 'ه')
        .replace(/ک/g, 'ك')
        .replace(/[^\p{L}\p{N}]/gu, '')
        .trim();
    const words = [];
    const seen = new Set();
    for (const rw of rawWords) {
      const clean = stripMarks(rw);
      if (clean.length >= 2 && !seen.has(clean)) {
        seen.add(clean);
        words.push(clean);
      }
      if (words.length >= 16) break;
    }
    params[Number(pos)-1] = words.length > 0 ? words.map(w=>w+':*').join(isOr?' | ':' & ') : 'islam:*';
    const vector = index==='topic_hubs_fts' ? "to_tsvector('simple',concat_ws(' ',t.title_en,t.title_ur,t.aliases_search))" :
      index==='media_segments_fts' ? "to_tsvector('simple',concat_ws(' ',m.track_title,m.chapter_title,m.segment_text))" : alias+'.search_tsv';
    const query = "to_tsquery('simple',$"+pos+")";
    const join = new RegExp('FROM '+index+'(?: f)?\\s+(?:INNER )?JOIN '+table+' '+alias+' ON '+alias+'\\.(?:id|rowid) = (?:f|'+index+')\\.rowid','i');
    if (!join.test(sql)) throw Error('Unknown search template');
    sql = sql.replace(join,'FROM '+table+' '+alias)
      .replace(match[0],vector+' @@ '+query)
      .replaceAll('bm25('+index+')','(-ts_rank('+vector+','+query+'))');
  }
  return {sql,params};
}

export function aeonCorpus(env, query=aeonQuery) {
  function prepare(template,bindings=[]) {
    async function execute() {
      const {sql,params}=corpusStatement(template,bindings);
      try {
        const {rows,fields,rowCount} = await query(env,sql,params);
        const ints = fields.filter(f=>f.dataTypeID===20);
        for(const row of rows) for(const f of ints) {
          const value = row[f.name];
          if(value!=null && Number.isSafeInteger(Number(value))) row[f.name]=Number(value);
        }
        return {success:true,results:rows,meta:{changes:rowCount}};
      } catch {
        throw Error('Aeon corpus query failed');
      }
    }
    return {
      bind:(...args)=>prepare(template,args),
      first:async()=> (await execute()).results[0] ?? null,
      all:execute,run:execute,
    };
  }
  return {prepare:template=>prepare(template)};
}
