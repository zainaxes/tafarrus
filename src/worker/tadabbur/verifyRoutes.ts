import { readValidatedJsonObject, tadabburError, tadabburJson } from './cors';
import {
  buildSafeFts5Query,
  clampInt,
  computeWordOverlapSimilarity,
  detectHadithCitation,
  detectQuranCitation,
  embedTextBgeM3,
  normalizeArabicSearchWorker,
  normalizeHadithBookSlug,
  reciprocalRankFusion,
  RRF_K,
  sanitizeSlug,
  stripWhatsAppForwardNoise,
} from './searchUtils';
import type {
  TadabburWorkerEnv,
  VerifyMatchItem,
  VerifyResponseDto,
  VerifyVerdictCategory,
} from './types';

function formatBookDisplayName(bookSlug: string): string {
  const map: Record<string, string> = {
    'sahih-bukhari': 'Sahih al-Bukhari',
    'sahih-muslim': 'Sahih Muslim',
    'sunan-abi-dawud': 'Sunan Abi Dawud',
    'jami-tirmidhi': 'Jami at-Tirmidhi',
    'sunan-nasai': "Sunan an-Nasa'i",
    'sunan-ibn-majah': 'Sunan Ibn Majah',
  };
  return map[bookSlug] || bookSlug;
}

function buildWhatsAppReply(item: VerifyMatchItem, verdict: VerifyVerdictCategory): string {
  const url = `https://taffarus.com${item.canonical_url}`;
  if (item.entity_type === 'quran_ayah') {
    return `Quran Reference (${item.reference_label}):\n“${(item.text_english || item.text_arabic).slice(0, 260)}”\nRead Arabic, Kanz-ul-Iman Urdu & Tafsir: ${url}`;
  }
  const gradeNote = item.classical_grade
    ? `${item.classical_grade}${item.classical_grader ? ` — ${item.classical_grader}` : ''}`
    : 'Grade not listed classically';
  if (verdict === 'possible_paraphrase' || verdict === 'related_narration') {
    return `Related Reference via Taffarus (${item.reference_label} · ${gradeNote}):\nNote: Wording differs from exact phrasing — review full source:\n${url}`;
  }
  return `Verified Reference via Taffarus: ${item.reference_label} (${gradeNote})\n“${(item.text_english || item.text_arabic).slice(0, 240)}”\nArabic, Urdu & chains: ${url}`;
}

/**
 * POST /api/tadabbur/verify
 * Responsible WhatsApp Hadith & Quran Ayah Reference Verifier.
 * - Never classifies unfound quotes as "fabricated".
 * - Never labels paraphrases as verbatim authentic matches.
 * - Displays documented classical Sunni grading separately from search confidence.
 */
export async function handleVerifyQuote(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const bodyResult = await readValidatedJsonObject(request);
  if (!bodyResult.ok) {
    return tadabburError(request, env, bodyResult.status, bodyResult.code, bodyResult.message);
  }

  const rawQuote = typeof bodyResult.data.quote === 'string' ? bodyResult.data.quote : '';
  if (rawQuote.trim().length < 3 || rawQuote.length > 2000) {
    return tadabburError(
      request,
      env,
      400,
      'INVALID_QUOTE',
      'Paste between 3 and 2000 characters (a reference, Arabic quote, or translation).'
    );
  }

  const { cleaned, arabicSpan } = stripWhatsAppForwardNoise(rawQuote);
  if (cleaned.length < 3) {
    return tadabburError(
      request,
      env,
      400,
      'INVALID_QUOTE',
      'Could not extract searchable text after removing formatting noise.'
    );
  }

  const limitationsNote =
    'Automated search assists reference lookup across indexed Ahl-us-Sunnah collections. Absence from this corpus does not prove fabrication, and paraphrase matches should be verified directly against the full text or with a qualified scholar.';

  // Fast Path 1: Direct Quran citation ("2:255", "Quran 2:255")
  const quranRef = detectQuranCitation(cleaned);
  if (quranRef) {
    const row = await env.TADABBUR_DB.prepare(
      `SELECT q.id, q.surah_number, q.ayah_number, q.text_uthmani, q.text_en, q.text_ur,
              q.narrative_title_en, s.name_en AS surah_name
       FROM quran_ayahs_index q
       LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
       WHERE q.id = ?
       LIMIT 1`
    )
      .bind(quranRef.key)
      .first<{
        id: string;
        surah_number: number;
        ayah_number: number;
        text_uthmani: string;
        text_en: string;
        text_ur: string | null;
        narrative_title_en: string | null;
        surah_name: string | null;
      }>();

    if (row) {
      const item: VerifyMatchItem = {
        entity_type: 'quran_ayah',
        canonical_id: row.id,
        canonical_url: `/quran/${row.surah_number}/${row.ayah_number}`,
        reference_label: `Surah ${row.surah_name || row.surah_number} (${row.surah_number}:${row.ayah_number})`,
        narrative_title: row.narrative_title_en,
        text_arabic: row.text_uthmani,
        text_english: row.text_en,
        text_urdu: row.text_ur,
        classical_grade: null,
        classical_grader: null,
        similarity_score: 1.0,
      };
      const payload: VerifyResponseDto = {
        ok: true,
        verdict: 'exact_reference_match',
        confidence_label: 'Exact Quran Reference',
        summary: `Matched ${item.reference_label} directly.`,
        limitations_note: limitationsNote,
        cleaned_query: cleaned,
        matches: [item],
        whatsapp_reply: buildWhatsAppReply(item, 'exact_reference_match'),
      };
      return tadabburJson(request, env, payload, { cacheControl: 'no-store' });
    }
  }

  // Fast Path 2: Direct Hadith citation ("Bukhari 6116", "Sahih Muslim 2564")
  const hadithRef = detectHadithCitation(cleaned);
  if (hadithRef) {
    const row = await env.TADABBUR_DB.prepare(
      `SELECT e.id, e.book_slug, e.hadith_number, e.text_arabic, e.matn_ar, e.text_english,
              e.text_urdu, e.classical_grade, e.classical_grader, e.narrative_title_en,
              e.canonical_role, lead.book_slug AS lead_book_slug, lead.hadith_number AS lead_num
       FROM hadith_entries e
       LEFT JOIN hadith_families hf ON hf.id = e.family_id
       LEFT JOIN hadith_entries lead ON lead.id = hf.primary_hadith_id
       WHERE e.book_slug = ? AND e.hadith_number_int = ?
         AND e.verification_status = 'published'
       ORDER BY CASE WHEN e.hadith_number = ? THEN 0 ELSE 1 END
       LIMIT 1`
    )
      .bind(hadithRef.book_slug, hadithRef.hadith_number_int, String(hadithRef.hadith_number_int))
      .first<{
        id: string;
        book_slug: string;
        hadith_number: string;
        text_arabic: string;
        matn_ar: string | null;
        text_english: string | null;
        text_urdu: string | null;
        classical_grade: 'Sahih' | 'Hasan' | 'Daif' | null;
        classical_grader: string | null;
        narrative_title_en: string | null;
        canonical_role: string | null;
        lead_book_slug: string | null;
        lead_num: string | null;
      }>();

    if (row) {
      const canonicalUrl = `/hadith/${encodeURIComponent(row.book_slug)}/${encodeURIComponent(row.hadith_number)}`;
      const familyUrl =
        row.lead_book_slug && row.lead_num
          ? `/hadith/${encodeURIComponent(row.lead_book_slug)}/${encodeURIComponent(row.lead_num)}`
          : null;
      const item: VerifyMatchItem = {
        entity_type: 'hadith_entry',
        canonical_id: row.id,
        canonical_url: canonicalUrl,
        reference_label: `${formatBookDisplayName(row.book_slug)} ${row.hadith_number}`,
        narrative_title: row.narrative_title_en,
        text_arabic: row.matn_ar || row.text_arabic,
        text_english: row.text_english,
        text_urdu: row.text_urdu,
        classical_grade: row.classical_grade,
        classical_grader: row.classical_grader,
        similarity_score: 1.0,
        is_primary_family_lead: row.canonical_role === 'primary' || row.canonical_role === 'standalone',
        canonical_family_url: familyUrl,
      };
      const payload: VerifyResponseDto = {
        ok: true,
        verdict: 'exact_reference_match',
        confidence_label: 'Exact Hadith Reference',
        summary: `Matched ${item.reference_label} directly.${
          row.classical_grade
            ? ` Documented grade: ${row.classical_grade}${row.classical_grader ? ` (${row.classical_grader})` : ''}.`
            : ' Classical grading not specified in entry.'
        }`,
        limitations_note: limitationsNote,
        cleaned_query: cleaned,
        matches: [item],
        whatsapp_reply: buildWhatsAppReply(item, 'exact_reference_match'),
      };
      return tadabburJson(request, env, payload, { cacheControl: 'no-store' });
    }
  }

  // Hybrid Search Path: Parallel Arabic normalized match + D1 FTS5 + Vectorize RRF
  const arNorm = arabicSpan ? normalizeArabicSearchWorker(arabicSpan) : '';
  const ftsQuery = buildSafeFts5Query(cleaned);

  const [quranFtsRows, hadithFtsRows, arHadithRows, vecEmbedding] = await Promise.all([
    ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT q.id, q.surah_number, q.ayah_number, q.text_uthmani, q.text_en, q.text_ur,
                  q.narrative_title_en, s.name_en AS surah_name
           FROM quran_fts f
           JOIN quran_ayahs_index q ON q.rowid = f.rowid
           LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
           WHERE quran_fts MATCH ?
           ORDER BY bm25(quran_fts)
           LIMIT 10`
        )
          .bind(ftsQuery)
          .all<{
            id: string;
            surah_number: number;
            ayah_number: number;
            text_uthmani: string;
            text_en: string;
            text_ur: string | null;
            narrative_title_en: string | null;
            surah_name: string | null;
          }>()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT e.id, e.book_slug, e.hadith_number, e.text_arabic, e.matn_ar, e.text_english,
                  e.text_urdu, e.classical_grade, e.classical_grader, e.narrative_title_en, e.canonical_role
           FROM hadith_fts f
           JOIN hadith_entries e ON e.rowid = f.rowid
           WHERE hadith_fts MATCH ? AND e.verification_status = 'published'
           ORDER BY bm25(hadith_fts)
           LIMIT 15`
        )
          .bind(ftsQuery)
          .all<{
            id: string;
            book_slug: string;
            hadith_number: string;
            text_arabic: string;
            matn_ar: string | null;
            text_english: string | null;
            text_urdu: string | null;
            classical_grade: 'Sahih' | 'Hasan' | 'Daif' | null;
            classical_grader: string | null;
            narrative_title_en: string | null;
            canonical_role: string | null;
          }>()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    (() => {
      if (arNorm.length < 6) return Promise.resolve({ results: [] });
      const arWords = arNorm
        .split(/\s+/)
        .filter((w) => w.length >= 3)
        .sort((a, b) => b.length - a.length)
        .slice(0, 3);
      const tokenClauses = arWords.map(() => 'matn_ar_norm LIKE ?').join(' AND ');
      const whereClause = tokenClauses
        ? `(matn_ar_norm LIKE ? OR (${tokenClauses}))`
        : 'matn_ar_norm LIKE ?';
      const binds = tokenClauses
        ? [`%${arNorm.slice(0, 120)}%`, ...arWords.map((w) => `%${w}%`)]
        : [`%${arNorm.slice(0, 120)}%`];
      return env.TADABBUR_DB!.prepare(
        `SELECT id, book_slug, hadith_number, text_arabic, matn_ar, text_english,
                text_urdu, classical_grade, classical_grader, narrative_title_en, canonical_role
         FROM hadith_entries
         WHERE ${whereClause} AND verification_status = 'published'
         LIMIT 5`
      )
        .bind(...binds)
        .all<{
          id: string;
          book_slug: string;
          hadith_number: string;
          text_arabic: string;
          matn_ar: string | null;
          text_english: string | null;
          text_urdu: string | null;
          classical_grade: 'Sahih' | 'Hasan' | 'Daif' | null;
          classical_grader: string | null;
          narrative_title_en: string | null;
          canonical_role: string | null;
        }>()
        .catch(() => ({ results: [] }));
    })(),
    embedTextBgeM3(env.AI, cleaned),
  ]);

  const vectorHadithIds: string[] = [];
  const vectorScoreById = new Map<string, number>();
  if (vecEmbedding && env.HADITH_VEC) {
    try {
      const vecRes = await env.HADITH_VEC.query(vecEmbedding, {
        topK: 15,
        filter: { status: 'published' },
      });
      for (const m of vecRes.matches || []) {
        vectorHadithIds.push(m.id);
        vectorScoreById.set(m.id, m.score);
      }
    } catch {
      // Fall back to lexical RRF when Vectorize is unavailable
    }
  }

  // Fetch missing Vectorize hits from D1
  const existingHadithIds = new Set<string>([
    ...(hadithFtsRows.results || []).map((r) => r.id),
    ...(arHadithRows.results || []).map((r) => r.id),
  ]);
  const missingVecIds = vectorHadithIds.filter((id) => !existingHadithIds.has(id)).slice(0, 10);
  const extraVecRows: Array<{
    id: string;
    book_slug: string;
    hadith_number: string;
    text_arabic: string;
    matn_ar: string | null;
    text_english: string | null;
    text_urdu: string | null;
    classical_grade: 'Sahih' | 'Hasan' | 'Daif' | null;
    classical_grader: string | null;
    narrative_title_en: string | null;
    canonical_role: string | null;
  }> = [];
  if (missingVecIds.length > 0) {
    const placeholders = missingVecIds.map(() => '?').join(', ');
    const fetched = await env.TADABBUR_DB.prepare(
      `SELECT id, book_slug, hadith_number, text_arabic, matn_ar, text_english,
              text_urdu, classical_grade, classical_grader, narrative_title_en, canonical_role
       FROM hadith_entries
       WHERE id IN (${placeholders}) AND verification_status = 'published'`
    )
      .bind(...missingVecIds)
      .all<typeof extraVecRows[number]>()
      .catch(() => ({ results: [] }));
    extraVecRows.push(...(fetched.results || []));
  }

  // Fuse candidates using RRF + compute lexical overlap similarity
  const candidateItems = new Map<string, VerifyMatchItem>();

  for (const q of quranFtsRows.results || []) {
    const overlap = Math.max(
      computeWordOverlapSimilarity(cleaned, q.text_en || ''),
      computeWordOverlapSimilarity(cleaned, q.text_ur || ''),
      arNorm ? computeWordOverlapSimilarity(arNorm, q.text_uthmani) : 0
    );
    candidateItems.set(`quran:${q.id}`, {
      entity_type: 'quran_ayah',
      canonical_id: q.id,
      canonical_url: `/quran/${q.surah_number}/${q.ayah_number}`,
      reference_label: `Surah ${q.surah_name || q.surah_number} (${q.surah_number}:${q.ayah_number})`,
      narrative_title: q.narrative_title_en,
      text_arabic: q.text_uthmani,
      text_english: q.text_en,
      text_urdu: q.text_ur,
      classical_grade: null,
      classical_grader: null,
      similarity_score: Number(overlap.toFixed(3)),
    });
  }

  const allHadithRows = [
    ...(arHadithRows.results || []),
    ...(hadithFtsRows.results || []),
    ...extraVecRows,
  ];
  for (const h of allHadithRows) {
    if (candidateItems.has(`hadith:${h.id}`)) continue;
    const lexOverlap = Math.max(
      computeWordOverlapSimilarity(cleaned, h.text_english || ''),
      computeWordOverlapSimilarity(cleaned, h.text_urdu || ''),
      arNorm ? computeWordOverlapSimilarity(arNorm, h.matn_ar || h.text_arabic) : 0
    );
    const vecSim = vectorScoreById.get(h.id) ?? 0;
    const sim = Math.max(lexOverlap, vecSim);
    candidateItems.set(`hadith:${h.id}`, {
      entity_type: 'hadith_entry',
      canonical_id: h.id,
      canonical_url: `/hadith/${encodeURIComponent(h.book_slug)}/${encodeURIComponent(h.hadith_number)}`,
      reference_label: `${formatBookDisplayName(h.book_slug)} ${h.hadith_number}`,
      narrative_title: h.narrative_title_en,
      text_arabic: h.matn_ar || h.text_arabic,
      text_english: h.text_english,
      text_urdu: h.text_urdu,
      classical_grade: h.classical_grade,
      classical_grader: h.classical_grader,
      similarity_score: Number(sim.toFixed(3)),
      is_primary_family_lead: h.canonical_role === 'primary' || h.canonical_role === 'standalone',
    });
  }

  const rrfRanked = reciprocalRankFusion(
    [
      { ids: (arHadithRows.results || []).map((r) => `hadith:${r.id}`), weight: 1.4 },
      { ids: (quranFtsRows.results || []).map((r) => `quran:${r.id}`), weight: 1.0 },
      { ids: (hadithFtsRows.results || []).map((r) => `hadith:${r.id}`), weight: 1.0 },
      { ids: vectorHadithIds.map((id) => `hadith:${id}`), weight: 1.1 },
    ],
    RRF_K
  );

  const orderedMatches = rrfRanked
    .map((r) => candidateItems.get(r.id))
    .filter((item): item is VerifyMatchItem => Boolean(item))
    .sort((a, b) => b.similarity_score - a.similarity_score)
    .slice(0, 5);

  const top = orderedMatches[0] ?? null;

  let verdict: VerifyVerdictCategory = 'no_reliable_match_found';
  let confidenceLabel = 'No Reliable Match Found';
  let summary =
    'No reliable wording match was found in Taffarus’s indexed Quran and Hadith collections. This does not prove the quote is fabricated—please consult a qualified scholar or share the original source citation.';

  if (top && top.similarity_score >= 0.72) {
    if (orderedMatches.length > 1 && orderedMatches[1].similarity_score >= 0.72 && orderedMatches[0].entity_type === orderedMatches[1].entity_type) {
      verdict = 'multiple_possible_matches';
      confidenceLabel = 'Multiple Possible Matches';
      summary = `Found multiple closely matching sources (top: ${top.reference_label}). Compare the exact narrations below.`;
    } else {
      verdict = 'strong_textual_match';
      confidenceLabel = 'Strong Textual Match';
      summary = `Closely matches ${top.reference_label} (${Math.round(top.similarity_score * 100)}% textual overlap).`;
    }
  } else if (top && top.similarity_score >= 0.45) {
    verdict = 'possible_paraphrase';
    confidenceLabel = 'Possible Paraphrase';
    summary = `Partial or paraphrased similarity to ${top.reference_label}. Verify the exact wording before quoting verbatim.`;
  } else if (top && top.similarity_score >= 0.30) {
    verdict = 'related_narration';
    confidenceLabel = 'Related Narration (Low Wording Overlap)';
    summary = `Only broad thematic overlap found (closest candidate: ${top.reference_label}). Requires scholarly review if verifying an exact quote.`;
  }

  const returnMatches = verdict === 'no_reliable_match_found' ? [] : orderedMatches;
  const payload: VerifyResponseDto = {
    ok: true,
    verdict,
    confidence_label: confidenceLabel,
    summary,
    limitations_note: limitationsNote,
    cleaned_query: cleaned,
    matches: returnMatches,
    whatsapp_reply: top && returnMatches.length > 0 ? buildWhatsAppReply(top, verdict) : undefined,
  };

  return tadabburJson(request, env, payload, { cacheControl: 'no-store' });
}

/**
 * POST /api/tadabbur/search/unified
 * Unified multilingual hybrid search across Quran Ayahs, Canonical Hadith Families,
 * Curated Topic Hubs, and Bayan/Naat Media Segments.
 */
export async function handleUnifiedSearch(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const bodyResult = await readValidatedJsonObject(request);
  if (!bodyResult.ok) {
    return tadabburError(request, env, bodyResult.status, bodyResult.code, bodyResult.message);
  }

  const query = typeof bodyResult.data.query === 'string' ? bodyResult.data.query.trim().slice(0, 300) : '';
  const limit = clampInt(bodyResult.data.limit, 10, 1, 30);
  if (!query) {
    return tadabburError(request, env, 400, 'MISSING_QUERY', 'query is required.');
  }

  const quranDirect = detectQuranCitation(query);
  const hadithDirect = detectHadithCitation(query);
  const ftsQuery = buildSafeFts5Query(query);

  const [topicsRes, quranRes, hadithRes, mediaRes] = await Promise.all([
    ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT t.id, t.slug, t.title_en, t.title_ur, t.aeo_answer_en, t.is_indexable
           FROM topic_hubs_fts f
           JOIN topic_hubs t ON t.id = f.rowid
           WHERE topic_hubs_fts MATCH ?
           ORDER BY t.is_indexable DESC, bm25(topic_hubs_fts)
           LIMIT ?`
        )
          .bind(ftsQuery, Math.min(limit, 8))
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    quranDirect
      ? env.TADABBUR_DB.prepare(
          `SELECT q.id, q.surah_number, q.ayah_number, q.text_uthmani, q.text_en, q.text_ur, s.name_en AS surah_name
           FROM quran_ayahs_index q
           LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
           WHERE q.id = ? LIMIT 1`
        )
          .bind(quranDirect.key)
          .all()
          .catch(() => ({ results: [] }))
      : ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT q.id, q.surah_number, q.ayah_number, q.text_uthmani, q.text_en, q.text_ur, s.name_en AS surah_name
           FROM quran_fts f
           JOIN quran_ayahs_index q ON q.rowid = f.rowid
           LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
           WHERE quran_fts MATCH ?
           ORDER BY bm25(quran_fts)
           LIMIT ?`
        )
          .bind(ftsQuery, limit)
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    hadithDirect
      ? env.TADABBUR_DB.prepare(
          `SELECT e.id, e.book_slug, e.hadith_number, e.text_arabic, e.matn_ar, e.text_english, e.text_urdu,
                  e.classical_grade, e.classical_grader, e.narrative_title_en, e.canonical_role
           FROM hadith_entries e
           WHERE e.book_slug = ? AND e.hadith_number_int = ? AND e.verification_status = 'published'
           LIMIT 3`
        )
          .bind(hadithDirect.book_slug, hadithDirect.hadith_number_int)
          .all()
          .catch(() => ({ results: [] }))
      : ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT e.id, e.book_slug, e.hadith_number, e.text_arabic, e.matn_ar, e.text_english, e.text_urdu,
                  e.classical_grade, e.classical_grader, e.narrative_title_en, e.canonical_role
           FROM hadith_fts f
           JOIN hadith_entries e ON e.rowid = f.rowid
           WHERE hadith_fts MATCH ? AND e.verification_status = 'published'
           ORDER BY CASE WHEN e.canonical_role = 'primary' THEN 0 ELSE 1 END, bm25(hadith_fts)
           LIMIT ?`
        )
          .bind(ftsQuery, limit)
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    ftsQuery
      ? env.TADABBUR_DB.prepare(
          `SELECT m.track_id, m.media_type, m.track_title, m.speaker_name, m.speaker_slug,
                  m.start_sec, m.chapter_title, substr(m.segment_text, 1, 240) AS snippet
           FROM media_segments_fts f
           JOIN media_segments_index m ON m.id = f.rowid
           WHERE media_segments_fts MATCH ? AND m.rights_verified = 1
           ORDER BY bm25(media_segments_fts)
           LIMIT ?`
        )
          .bind(ftsQuery, Math.min(limit, 8))
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
  ]);

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      query,
      topics: topicsRes.results || [],
      quran: quranRes.results || [],
      hadiths: hadithRes.results || [],
      media: mediaRes.results || [],
    },
    { cacheControl: 'public, max-age=120' }
  );
}

/**
 * GET /api/tadabbur/topics
 * Lists curated Topic Hubs grouped by category_group.
 */
export async function handleTopicsList(
  request: Request,
  env: TadabburWorkerEnv,
  url: URL
): Promise<Response> {
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }
  const onlyIndexable = url.searchParams.get('all') !== '1';
  const rows = await env.TADABBUR_DB.prepare(
    `SELECT id, slug, category_group, intent_type, title_en, title_ur, title_ar,
            aeo_answer_en, editorial_status, is_indexable, last_meaningful_at
     FROM topic_hubs
     ${onlyIndexable ? "WHERE is_indexable = 1 OR editorial_status IN ('reviewed', 'approved')" : ''}
     ORDER BY is_indexable DESC, category_group ASC, title_en ASC`
  )
    .all()
    .catch(() => ({ results: [] }));

  return tadabburJson(request, env, { ok: true, topics: rows.results || [] }, { cacheControl: 'public, max-age=300' });
}

/**
 * GET /api/tadabbur/topics/:slug
 * Returns full Topic Hub with precomputed linked Ayahs, Hadiths, Media Segments, and Masail.
 */
export async function handleTopicHubDetail(
  request: Request,
  env: TadabburWorkerEnv,
  rawSlug: string
): Promise<Response> {
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }
  const slug = sanitizeSlug(rawSlug);
  if (!slug) {
    return tadabburError(request, env, 400, 'INVALID_SLUG', 'Invalid topic slug.');
  }

  const hub = await env.TADABBUR_DB.prepare(
    `SELECT id, slug, category_group, intent_type, title_en, title_ur, title_ar,
            aliases_json, aeo_answer_en, aeo_answer_ur, editorial_status,
            is_indexable, last_meaningful_at
     FROM topic_hubs WHERE slug = ? LIMIT 1`
  )
    .bind(slug)
    .first<Record<string, unknown>>();

  if (!hub) {
    return tadabburError(request, env, 404, 'TOPIC_NOT_FOUND', 'Topic hub not found.');
  }

  const [ayahsRes, hadithsRes, mediaRes] = await Promise.all([
    env.TADABBUR_DB.prepare(
      `SELECT l.relevance_score, l.is_featured, l.contextual_note_en,
              q.id AS ayah_key, q.surah_number, q.ayah_number, q.text_uthmani,
              q.text_en, q.text_ur, s.name_en AS surah_name
       FROM topic_hub_links l
       JOIN quran_ayahs_index q ON q.id = l.ayah_key
       LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
       WHERE l.hub_id = ?
       ORDER BY l.is_featured DESC, l.relevance_score DESC
       LIMIT 12`
    )
      .bind(hub.id)
      .all()
      .catch(() => ({ results: [] })),
    env.TADABBUR_DB.prepare(
      `SELECT l.relevance_score, l.is_featured, l.contextual_note_en,
              hf.id AS family_id, hf.narrative_title_en,
              he.id AS hadith_id, he.book_slug, he.hadith_number, he.text_arabic,
              he.matn_ar, he.text_english, he.text_urdu, he.classical_grade, he.classical_grader
       FROM topic_hub_links l
       JOIN hadith_families hf ON hf.id = l.hadith_family_id
       JOIN hadith_entries he ON he.id = hf.primary_hadith_id
       WHERE l.hub_id = ? AND he.verification_status = 'published'
       ORDER BY l.is_featured DESC,
                CASE he.classical_grade WHEN 'Sahih' THEN 0 WHEN 'Hasan' THEN 1 ELSE 2 END,
                l.relevance_score DESC
       LIMIT 15`
    )
      .bind(hub.id)
      .all()
      .catch(() => ({ results: [] })),
    env.TADABBUR_DB.prepare(
      `SELECT l.relevance_score, l.track_id, l.track_segment_start_sec, l.contextual_note_en,
              m.media_type, m.track_title, m.speaker_name, m.speaker_slug, m.chapter_title,
              substr(m.segment_text, 1, 220) AS snippet
       FROM topic_hub_links l
       LEFT JOIN media_segments_index m ON m.track_id = l.track_id
         AND m.start_sec = coalesce(l.track_segment_start_sec, m.start_sec)
       WHERE l.hub_id = ? AND l.track_id IS NOT NULL
       ORDER BY l.is_featured DESC, l.relevance_score DESC
       LIMIT 10`
    )
      .bind(hub.id)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      hub,
      ayahs: ayahsRes.results || [],
      hadiths: hadithsRes.results || [],
      media: mediaRes.results || [],
    },
    { cacheControl: 'public, max-age=300' }
  );
}

/**
 * GET /api/tadabbur/hadith/canonical-page/:book/:number
 * Resolves canonical primary lead, other narration chains, linked Quran Ayahs,
 * Topic Hubs, and Bayan segments for the NavBoost Single-Hadith view.
 */
export async function handleHadithCanonicalPage(
  request: Request,
  env: TadabburWorkerEnv,
  rawBook: string,
  rawNumber: string
): Promise<Response> {
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }
  const bookSlug = normalizeHadithBookSlug(rawBook);
  const numClean = String(rawNumber || '').trim();
  if (!bookSlug || !numClean) {
    return tadabburError(request, env, 400, 'INVALID_REF', 'Invalid hadith book or number.');
  }

  const entry = await env.TADABBUR_DB.prepare(
    `SELECT e.*, b.title_en AS book_title_en, b.title_ur AS book_title_ur, b.title_ar AS book_title_ar,
            c.chapter_number AS chapter_number, c.title_en AS chapter_title_en
     FROM hadith_entries e
     LEFT JOIN hadith_books b ON b.slug = e.book_slug
     LEFT JOIN hadith_chapters c ON c.id = e.chapter_id
     WHERE e.book_slug = ? AND lower(e.hadith_number) = lower(?)
       AND e.verification_status = 'published'
     LIMIT 1`
  )
    .bind(bookSlug, numClean)
    .first<Record<string, unknown>>();

  if (!entry) {
    return tadabburError(request, env, 404, 'HADITH_NOT_FOUND', 'Hadith not found.');
  }

  const famId = entry.family_id ? Number(entry.family_id) : null;
  const [chainsRes, topicsRes, ayahsRes, mediaRes] = await Promise.all([
    famId
      ? env.TADABBUR_DB.prepare(
          `SELECT e.id, e.book_slug, b.title_en AS book_title_en, e.hadith_number,
                  e.canonical_role, e.classical_grade, e.classical_grader, e.narrator_en
           FROM hadith_entries e
           LEFT JOIN hadith_books b ON b.slug = e.book_slug
           WHERE e.family_id = ? AND e.id != ? AND e.verification_status = 'published'
           ORDER BY CASE e.canonical_role WHEN 'primary' THEN 0 WHEN 'duplicate_chain' THEN 1 ELSE 2 END, e.hadith_number_int ASC
           LIMIT 20`
        )
          .bind(famId, entry.id)
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    famId
      ? env.TADABBUR_DB.prepare(
          `SELECT t.slug, t.title_en, t.title_ur, l.contextual_note_en
           FROM topic_hub_links l
           JOIN topic_hubs t ON t.id = l.hub_id
           WHERE l.hadith_family_id = ? AND (t.is_indexable = 1 OR t.editorial_status IN ('reviewed', 'approved'))
           ORDER BY l.relevance_score DESC
           LIMIT 5`
        )
          .bind(famId)
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    famId
      ? env.TADABBUR_DB.prepare(
          `SELECT q.id AS ayah_key, q.surah_number, q.ayah_number, q.text_uthmani, q.text_en, s.name_en AS surah_name
           FROM entity_citations ec
           JOIN quran_ayahs_index q ON q.id = ec.target_id
           LEFT JOIN quran_surahs_index s ON s.surah_number = q.surah_number
           WHERE ec.source_type = 'hadith_family' AND ec.source_id = ? AND ec.target_type = 'ayah'
           LIMIT 5`
        )
          .bind(String(famId))
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
    famId
      ? env.TADABBUR_DB.prepare(
          `SELECT ec.source_id AS track_id, ec.start_sec, m.track_title, m.speaker_name, m.chapter_title
           FROM entity_citations ec
           LEFT JOIN media_segments_index m ON m.track_id = ec.source_id AND m.start_sec = coalesce(ec.start_sec, m.start_sec)
           WHERE ec.target_type = 'hadith_family' AND ec.target_id = ? AND ec.source_type IN ('media_segment', 'track')
           LIMIT 5`
        )
          .bind(String(famId))
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
  ]);

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      entry,
      other_chains: chainsRes.results || [],
      topics: topicsRes.results || [],
      related_ayahs: ayahsRes.results || [],
      related_media: mediaRes.results || [],
    },
    { cacheControl: 'public, max-age=300' }
  );
}
