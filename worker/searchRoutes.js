/**
 * Taffarus Forgiving Global Search — Cloudflare Worker Edge API (`GET /api/search`)
 *
 * Pure YugabyteDB YSQL `pg_trgm` via Hyperdrive (`withAeonClient`):
 *  - ZERO AI / LLM calls
 *  - ZERO Supabase client / SQL
 *  - Roman-Urdu phonetic folding + Zero-Tashkeel Arabic + Instant Top-Hit Card
 *  - Edge cache: `Cache-Control: public, max-age=30`
 */

import { hasAeonBinding, withAeonClient } from './aeonClient.js';

const ARABIC_MARKS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F]/g;

export function normalizeTaffarusText(input) {
  if (!input) return '';
  return String(input)
    .toLowerCase()
    .replace(ARABIC_MARKS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىیئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[ةۀہھ]/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function foldRomanPhonetics(input) {
  return normalizeTaffarusText(input)
    .replace(/aa+/g, 'a')
    .replace(/(ee|ii)+/g, 'i')
    .replace(/(oo|uu)+/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/\bkahaf\b|\bkahif\b/g, 'kahf')
    .replace(/\bmulak\b/g, 'mulk')
    .replace(/\bbukari\b/g, 'bukhari')
    .replace(/\btirmizi\b/g, 'tirmidhi')
    .replace(/\brizak\b/g, 'rizq')
    .replace(/\bsabar\b/g, 'sabr')
    .replace(/\bnikkah\b/g, 'nikah')
    .replace(/\bqabar\b/g, 'qabr')
    .replace(/\bramzan\b|\bramazan\b/g, 'ramadan')
    .replace(/\bjuma\b|\bjumma\b/g, 'jummah')
    .replace(/\bwuzu\b/g, 'wudu')
    .replace(/\bbaqra\b/g, 'baqarah')
    .replace(/\bwaqia\b/g, 'waqiah')
    .replace(/\brehman\b/g, 'rahman')
    .replace(/\bdarood\b/g, 'durood')
    .replace(/\bastaghfar\b/g, 'istighfar')
    .replace(/\bnamaz\b/g, 'salah')
    .replace(/\s+/g, ' ')
    .trim();
}

const TOPIC_MAP = [
  { aliases: ['ghussa', 'gussa', 'ghazab', 'غصہ'], expand: ['anger', 'ghussa', '6116'] },
  { aliases: ['sabr', 'sabar', 'صبر'], expand: ['patience', 'sabr'] },
  { aliases: ['rizq', 'rizak', 'rozi', 'رزق'], expand: ['rizq', 'sustenance'] },
  { aliases: ['maa baap', 'walidain', 'والدین'], expand: ['parents', 'walidain'] },
  { aliases: ['nikah', 'nikkah', 'نکاح'], expand: ['nikah', 'marriage'] },
  { aliases: ['qabar', 'qabr', 'قبر'], expand: ['grave', 'qabr'] },
  { aliases: ['ramzan', 'ramazan', 'رمضان'], expand: ['ramadan', 'fasting'] },
  { aliases: ['jummah', 'juma', 'jumma', 'جمعہ'], expand: ['jummah', 'friday', 'kahf'] },
  { aliases: ['namaz', 'salah', 'نماز'], expand: ['salah', 'namaz', 'prayer'] },
  { aliases: ['wudu', 'wuzu', 'وضو'], expand: ['wudu', 'ablution'] },
  { aliases: ['bukari', 'bukhari', 'بخاری'], expand: ['bukhari'] },
];

const TOP_HIT_RULES = [
  { pats: ['ayatul kursi', 'ayat ul kursi', 'ayat al kursi', 'آية الكرسي', 'آیت الکرسی'], hit: { entity_type: 'quran', entity_id: 'surah:2:ayah:255', title_ar: 'آيَةُ الْكُرْسِيّ', title_en: 'Ayatul Kursi', subtitle: 'Surah Al-Baqarah · 2:255', read_path: '/tadabbur/quran/2?ayah=255', listen_query: 'Al-Baqarah' } },
  { pats: ['kahf', 'kahaf', 'kahif', 'الكهف', 'کہف'], hit: { entity_type: 'quran', entity_id: 'surah:18', title_ar: 'سُورَةُ الْكَهْف', title_en: 'Surah Al-Kahf', subtitle: 'Surah 18 · الکہف', read_path: '/tadabbur/quran/18', listen_query: 'Al-Kahf' } },
  { pats: ['mulk', 'mulak', 'الملك', 'ملک'], hit: { entity_type: 'quran', entity_id: 'surah:67', title_ar: 'سُورَةُ الْمُلْك', title_en: 'Surah Al-Mulk', subtitle: 'Surah 67 · الملک', read_path: '/tadabbur/quran/67', listen_query: 'Al-Mulk' } },
  { pats: ['yaseen', 'yasin', 'ya sin', 'يس', 'یس'], hit: { entity_type: 'quran', entity_id: 'surah:36', title_ar: 'سُورَةُ يٰسٓ', title_en: 'Surah Ya-Sin', subtitle: 'Surah 36 · یٰسٓ', read_path: '/tadabbur/quran/36', listen_query: 'Ya-Sin' } },
  { pats: ['rahman', 'rehman', 'الرحمن'], hit: { entity_type: 'quran', entity_id: 'surah:55', title_ar: 'سُورَةُ الرَّحْمٰن', title_en: 'Surah Ar-Rahman', subtitle: 'Surah 55 · الرحمٰن', read_path: '/tadabbur/quran/55', listen_query: 'Ar-Rahman' } },
  { pats: ['waqiah', 'waqia', 'الواقعة', 'واقعہ'], hit: { entity_type: 'quran', entity_id: 'surah:56', title_ar: 'سُورَةُ الْوَاقِعَة', title_en: 'Surah Al-Waqiah', subtitle: 'Surah 56 · الواقعہ', read_path: '/tadabbur/quran/56', listen_query: 'Al-Waqiah' } },
  { pats: ['fatiha', 'fatihah', 'alhamd', 'الفاتحة', 'فاتحہ'], hit: { entity_type: 'quran', entity_id: 'surah:1', title_ar: 'سُورَةُ الْفَاتِحَة', title_en: 'Surah Al-Fatihah', subtitle: 'Surah 1 · الفاتحہ', read_path: '/tadabbur/quran/1', listen_query: 'Al-Fatihah' } },
  { pats: ['baqarah', 'baqra', 'البقرة', 'بقرہ'], hit: { entity_type: 'quran', entity_id: 'surah:2', title_ar: 'سُورَةُ الْبَقَرَة', title_en: 'Surah Al-Baqarah', subtitle: 'Surah 2 · البقرہ', read_path: '/tadabbur/quran/2', listen_query: 'Al-Baqarah' } },
  { pats: ['ikhlas', 'qul huwallah', 'الاخلاص'], hit: { entity_type: 'quran', entity_id: 'surah:112', title_ar: 'سُورَةُ الْإِخْلَاص', title_en: 'Surah Al-Ikhlas', subtitle: 'Surah 112 · الاخلاص', read_path: '/tadabbur/quran/112', listen_query: 'Al-Ikhlas' } },
  { pats: ['dua qunoot', 'qunoot', 'qunut', 'دعاء القنوت'], hit: { entity_type: 'dua', entity_id: 'dua:qunoot', title_ar: 'دُعَاءُ الْقُنُوت', title_en: 'Dua al-Qunoot', subtitle: 'Witr Prayer Supplication', read_path: '/tadabbur/ibadah?tab=duas' } },
  { pats: ['sone ki dua', 'sleeping dua', 'سونے کی دعا'], hit: { entity_type: 'dua', entity_id: 'dua:sleeping', title_ar: 'أَذْكَارُ النَّوْم', title_en: 'Sleeping Duas', subtitle: 'Sunnah bedtime supplications', read_path: '/tadabbur/ibadah?tab=sleeping' } },
  { pats: ['subah sham azkar', 'morning azkar', 'صبح کے اذکار'], hit: { entity_type: 'dua', entity_id: 'dua:morning-azkar', title_ar: 'أَذْكَارُ الصَّبَاح', title_en: 'Morning Azkar', subtitle: 'Daily protection & remembrance', read_path: '/tadabbur/ibadah?tab=morning' } },
  { pats: ['durood', 'darood', 'salawat', 'درود'], hit: { entity_type: 'dua', entity_id: 'dua:durood', title_ar: 'الصَّلَاةُ عَلَى النَّبِيّ ﷺ', title_en: 'Durood & Salawat', subtitle: 'Blessings upon the Prophet ﷺ', read_path: '/tadabbur/ibadah?tab=durood' } },
];

export function resolveTopHitEdge(rawQuery) {
  const norm = normalizeTaffarusText(rawQuery).replace(/^(surah|sura|surat|سوره|سورة)\s+/i, '').replace(/^(al|an|ar|as|ash|at|az)\s+/i, '').trim();
  const folded = foldRomanPhonetics(rawQuery).replace(/^(surah|sura|surat)\s+/i, '').replace(/^(al|an|ar|as|ash|at|az)\s+/i, '').trim();
  if (!norm) return null;
  for (const r of TOP_HIT_RULES) {
    for (const p of r.pats) {
      const pn = normalizeTaffarusText(p);
      if (norm === pn || folded === pn || (norm.length >= 5 && norm.includes(pn))) {
        return r.hit;
      }
    }
  }
  return null;
}

const VALID_TYPE_MAP = {
  all: null,
  quran: ['track', 'dua'],
  hadith: ['hadith'],
  audio: ['track'],
  clips: ['clip'],
  books: ['book'],
  creators: ['creator'],
  posters: ['poster'],
};

function expandSearchNorms(rawQuery) {
  const norm = normalizeTaffarusText(rawQuery);
  const folded = foldRomanPhonetics(rawQuery);
  const out = new Set([norm, folded].filter(Boolean));
  const stripped = folded.replace(/^(surah|sura|surat)\s+/i, '').trim();
  if (stripped && stripped.length >= 3) out.add(stripped);
  const topHit = resolveTopHitEdge(rawQuery);
  if (topHit?.listen_query) {
    out.add(normalizeTaffarusText(topHit.listen_query));
    out.add(foldRomanPhonetics(topHit.listen_query).replace(/^al\s+/, ''));
  }
  for (const t of TOPIC_MAP) {
    if (t.aliases.some((a) => norm.includes(normalizeTaffarusText(a)) || folded.includes(a))) {
      for (const e of t.expand) out.add(e);
    }
  }
  return Array.from(out).filter((s) => s.length >= 3).slice(0, 6);
}

/**
 * Shared YSQL trigram search executor (usable directly from Worker or live Node verification scripts).
 */
export async function executeForgivingSearchYsql(client, { q, type = 'all', lang = null, limit = 25 }) {
  const startedAt = Date.now();
  const norm = normalizeTaffarusText(q);
  const folded = foldRomanPhonetics(q);
  if (!norm) {
    return { top_hit: null, results_by_type: {}, total_count: 0, query_ms: Date.now() - startedAt };
  }

  const topHit = resolveTopHitEdge(q);
  const allowedTypes = VALID_TYPE_MAP[String(type || 'all').toLowerCase()] || null;
  const expansions = expandSearchNorms(q);
  const strippedFolded = folded.replace(/^(surah|sura|surat)\s+/i, '').trim();
  const primaryQuery = strippedFolded || folded || norm;
  const prefixNorm = `${primaryQuery}%`;
  const cappedLimit = Math.max(1, Math.min(60, Number(limit) || 25));

  // Build direct OR clauses so pg_trgm GIN index (`idx_search_docs_trgm`) executes a Bitmap Index Scan (< 80ms)
  // rather than a Seq Scan caused by `% ANY(ARRAY[...])`.
  const safeTerms = (expansions.length > 0 ? expansions : [primaryQuery]).slice(0, 4);
  const orParts = ['search_text_norm % $1'];
  const params = [primaryQuery, prefixNorm, lang || ''];
  for (const term of safeTerms) {
    if (term && term.length >= 3) {
      params.push(`%${term}%`);
      orParts.push(`search_text_norm LIKE $${params.length}`);
    }
  }
  let typeClause = '';
  if (allowedTypes && allowedTypes.length > 0) {
    params.push(allowedTypes);
    typeClause = `AND entity_type = ANY($${params.length}::text[])`;
  }
  params.push(cappedLimit);

  const res = await client.query(
    `SELECT
       entity_type,
       entity_id,
       title,
       subtitle,
       content_language,
       thumbnail_url,
       deep_link,
       popularity_score,
       (
         (GREATEST(similarity(search_text_norm, $1), 0) * 60.0)
         + (CASE WHEN search_text_norm LIKE $2 THEN 35.0 ELSE 0.0 END)
         + (CASE WHEN $3 <> '' AND content_language = $3 THEN 10.0 ELSE 0.0 END)
         + LEAST(COALESCE(popularity_score, 0) * 0.1, 15.0)
       ) AS rank
     FROM public.search_index_documents
     WHERE (${orParts.join(' OR ')})
     ${typeClause}
     ORDER BY rank DESC, popularity_score DESC
     LIMIT $${params.length}`,
    params
  );

  const resultsByType = {
    quran: [],
    hadith: [],
    audio: [],
    clips: [],
    books: [],
    creators: [],
    posters: [],
    duas: [],
    fiqh: [],
  };

  const POISONED_THUMB_SUBTITLE_RE = /^(al ameen library|saud al shuraim|qari khushi muhammad al-azhari|abdur-rahman as-sudais)$/i;
  const POISONED_AVATAR_RE = /(42f3cdfd-a342-4d59-9857-4a1beeb84a23|683cba06-405a-40b3-97b5-c61beeddf946|3d21de6f-e7bb-47e5-9334-446434c2e599)/i;

  for (const rawRow of res.rows) {
    const thumb = rawRow.thumbnail_url;
    const poisonedThumb =
      typeof thumb === 'string' &&
      (POISONED_AVATAR_RE.test(thumb) ||
        (/cdn\.taffarus\.com\/thumbnails\//i.test(thumb) &&
          POISONED_THUMB_SUBTITLE_RE.test(String(rawRow.subtitle || '').trim())));
    const row = poisonedThumb ? { ...rawRow, thumbnail_url: null } : rawRow;
    if (row.entity_type === 'track') resultsByType.audio.push(row);
    else if (row.entity_type === 'clip') resultsByType.clips.push(row);
    else if (row.entity_type === 'book') resultsByType.books.push(row);
    else if (row.entity_type === 'creator') resultsByType.creators.push(row);
    else if (row.entity_type === 'hadith') resultsByType.hadith.push(row);
    else if (row.entity_type === 'poster') resultsByType.posters.push(row);
    else if (row.entity_type === 'dua') resultsByType.duas.push(row);
    else if (row.entity_type === 'fiqh') resultsByType.fiqh.push(row);
  }

  return {
    top_hit: topHit,
    results_by_type: resultsByType,
    total_count: res.rows.length,
    query_ms: Date.now() - startedAt,
  };
}

export async function handleForgivingSearchApi(request, env, url) {
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
  const type = String(url.searchParams.get('type') || 'all').trim().toLowerCase();
  const lang = String(url.searchParams.get('lang') || '').trim().toLowerCase() || null;
  const limit = Number(url.searchParams.get('limit') || 25);

  if (!q) {
    return new Response(
      JSON.stringify({ ok: true, top_hit: null, results_by_type: {}, total_count: 0, query_ms: 0 }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=30',
        },
      }
    );
  }

  if (!hasAeonBinding(env)) {
    return new Response(
      JSON.stringify({
        ok: true,
        top_hit: resolveTopHitEdge(q),
        results_by_type: {},
        total_count: 0,
        query_ms: 1,
        source: 'edge_canonical_only',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=30',
        },
      }
    );
  }

  try {
    const payload = await withAeonClient(env, (client) =>
      executeForgivingSearchYsql(client, { q, type, lang, limit })
    );
    return new Response(JSON.stringify({ ok: true, ...payload }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=30',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: true,
        top_hit: resolveTopHitEdge(q),
        results_by_type: {},
        total_count: 0,
        query_ms: 0,
        error: 'Search index temporarily unavailable',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}
