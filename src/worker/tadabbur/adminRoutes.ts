import { readValidatedJsonObject, tadabburError, tadabburJson, verifyAdminBearerToken } from './cors';
import type { TadabburWorkerEnv } from './types';

/**
 * POST /api/tadabbur/admin/corpus-bump
 * Requires Authorization: Bearer ${TADABBUR_ADMIN_TOKEN}.
 * Atomically increments corpus_version in corpus_meta so all KV search caches
 * auto-invalidate after any new R2 book ingestion.
 */
export async function handleAdminCorpusBump(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  const auth = await verifyAdminBearerToken(request, env);
  if (!auth.ok) {
    return tadabburError(request, env, auth.status, auth.code, auth.message);
  }

  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const row = await env.TADABBUR_DB.prepare(
    `INSERT INTO corpus_meta (key, value, updated_at)
     VALUES ('corpus_version', '2', unixepoch())
     ON CONFLICT(key) DO UPDATE SET
       value = CAST(COALESCE(CAST(corpus_meta.value AS INTEGER), 1) + 1 AS TEXT),
       updated_at = unixepoch()
     RETURNING value, updated_at`
  ).first<{ value?: string; updated_at?: number }>();

  const nextVersion = String(row?.value || '2');
  const updatedAt = Number(row?.updated_at || Math.floor(Date.now() / 1000));

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      corpus_version: nextVersion,
      updated_at: updatedAt,
    },
    { status: 200, cacheControl: 'no-store' }
  );
}

/**
 * GET /api/tadabbur/admin/seo/review-queue
 * Lists pending Hadith family merge candidates (`needs_review`), unindexed Topic Hubs,
 * and recent background SEO job runs.
 */
export async function handleAdminSeoReviewQueue(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  const auth = await verifyAdminBearerToken(request, env);
  if (!auth.ok) {
    return tadabburError(request, env, auth.status, auth.code, auth.message);
  }
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const [edgesRes, topicsRes, jobsRes] = await Promise.all([
    env.TADABBUR_DB.prepare(
      `SELECT e.hadith_a_id, e.hadith_b_id, e.jaccard_score, e.match_type, e.review_status,
              a.text_english AS a_en, b.text_english AS b_en
       FROM hadith_similarity_edges e
       LEFT JOIN hadith_entries a ON a.id = e.hadith_a_id
       LEFT JOIN hadith_entries b ON b.id = e.hadith_b_id
       WHERE e.review_status = 'needs_review'
       ORDER BY e.jaccard_score DESC
       LIMIT 30`
    ).all().catch(() => ({ results: [] })),
    env.TADABBUR_DB.prepare(
      `SELECT id, slug, category_group, title_en, editorial_status, is_indexable, is_manual_lock
       FROM topic_hubs
       ORDER BY is_indexable ASC, id ASC
       LIMIT 50`
    ).all().catch(() => ({ results: [] })),
    env.TADABBUR_DB.prepare(
      `SELECT id, job_name, model_version, status, items_processed, items_failed, started_at, finished_at
       FROM seo_job_runs
       ORDER BY id DESC
       LIMIT 15`
    ).all().catch(() => ({ results: [] })),
  ]);

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      similarity_edges: edgesRes.results || [],
      topic_hubs: topicsRes.results || [],
      job_runs: jobsRes.results || [],
    },
    { cacheControl: 'no-store' }
  );
}

/**
 * POST /api/tadabbur/admin/seo/hadith-edge
 * Approves or splits a candidate Hadith family edge (`approved` | `rejected_split`)
 * and marks reviewed entries so automatic runs preserve editorial decisions.
 */
export async function handleAdminHadithEdgeReview(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  const auth = await verifyAdminBearerToken(request, env);
  if (!auth.ok) {
    return tadabburError(request, env, auth.status, auth.code, auth.message);
  }
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const bodyRes = await readValidatedJsonObject(request);
  if (!bodyRes.ok) {
    return tadabburError(request, env, bodyRes.status, bodyRes.code, bodyRes.message);
  }

  const aId = String(bodyRes.data.hadith_a_id || '').trim();
  const bId = String(bodyRes.data.hadith_b_id || '').trim();
  const decision = String(bodyRes.data.decision || '').trim();
  if (!aId || !bId || (decision !== 'approved' && decision !== 'rejected_split')) {
    return tadabburError(
      request,
      env,
      400,
      'INVALID_PAYLOAD',
      "hadith_a_id, hadith_b_id, and decision ('approved' | 'rejected_split') are required."
    );
  }

  const [first, second] = aId < bId ? [aId, bId] : [bId, aId];
  await env.TADABBUR_DB.prepare(
    `UPDATE hadith_similarity_edges
     SET review_status = ?, reviewed_by = 'admin', reviewed_at = unixepoch()
     WHERE hadith_a_id = ? AND hadith_b_id = ?`
  )
    .bind(decision, first, second)
    .run();

  if (decision === 'rejected_split') {
    await env.TADABBUR_DB.prepare(
      `UPDATE hadith_entries
       SET canonical_role = 'standalone', family_id = NULL, is_manual_lock = 1, updated_at = unixepoch()
       WHERE id = ?`
    )
      .bind(second)
      .run();
  }

  return tadabburJson(
    request,
    env,
    { ok: true, hadith_a_id: first, hadith_b_id: second, review_status: decision },
    { cacheControl: 'no-store' }
  );
}

/**
 * POST /api/tadabbur/admin/seo/topic-hub
 * Updates editorial status, indexability, aliases, or manual lock on a Topic Hub.
 */
export async function handleAdminTopicHubUpdate(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  const auth = await verifyAdminBearerToken(request, env);
  if (!auth.ok) {
    return tadabburError(request, env, auth.status, auth.code, auth.message);
  }
  if (!env.TADABBUR_DB) {
    return tadabburError(request, env, 503, 'DB_UNAVAILABLE', 'TADABBUR_DB binding is unavailable.');
  }

  const bodyRes = await readValidatedJsonObject(request);
  if (!bodyRes.ok) {
    return tadabburError(request, env, bodyRes.status, bodyRes.code, bodyRes.message);
  }

  const slug = String(bodyRes.data.slug || '').trim().toLowerCase();
  if (!slug) {
    return tadabburError(request, env, 400, 'INVALID_SLUG', 'slug is required.');
  }

  const editorialStatus =
    bodyRes.data.editorial_status === 'approved' ||
    bodyRes.data.editorial_status === 'reviewed' ||
    bodyRes.data.editorial_status === 'draft'
      ? bodyRes.data.editorial_status
      : 'reviewed';
  const isIndexable = bodyRes.data.is_indexable ? 1 : 0;
  const isManualLock = bodyRes.data.is_manual_lock === false ? 0 : 1;

  await env.TADABBUR_DB.prepare(
    `UPDATE topic_hubs
     SET editorial_status = ?, is_indexable = ?, is_manual_lock = ?, last_meaningful_at = unixepoch()
     WHERE slug = ?`
  )
    .bind(editorialStatus, isIndexable, isManualLock, slug)
    .run();

  return tadabburJson(
    request,
    env,
    { ok: true, slug, editorial_status: editorialStatus, is_indexable: Boolean(isIndexable) },
    { cacheControl: 'no-store' }
  );
}
