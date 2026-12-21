/**
 * Taffarus — YugabyteDB Aeon Serverless Postgres (via Cloudflare Hyperdrive) Client Helper
 *
 * Uses the official Cloudflare Workers + Hyperdrive + `pg` (nodejs_compat) pattern:
 *  - Creates a lightweight `Client` per request pointing to `env.AEON_DB.connectionString`
 *    (Hyperdrive maintains the warm TLS verify-full connection pool to Aeon in europe-west1).
 *  - Never hardcodes credentials, never logs connection strings, always closes cleanly.
 *  - Vector similarity remains in Cloudflare Vectorize (`MASAIL_VEC`, `HADITH_VEC`).
 */
import { Client } from 'pg';

export function hasAeonBinding(env) {
  return Boolean(env && env.AEON_DB && env.AEON_DB.connectionString);
}

/**
 * Execute a callback with a pooled Hyperdrive Postgres client.
 * Guarantees `client.end()` even on errors.
 */
export async function withAeonClient(env, fn, { statementTimeoutMs = 10_000 } = {}) {
  if (!hasAeonBinding(env)) {
    throw new Error('AEON_DB Hyperdrive binding is not configured');
  }
  const client = new Client({
    connectionString: env.AEON_DB.connectionString,
    statement_timeout: statementTimeoutMs,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    try {
      await client.end();
    } catch {
      // Ignore close errors after response is computed
    }
  }
}

/**
 * Convenience helper for parameterized single queries through Hyperdrive.
 */
export async function aeonQuery(env, text, params = [], opts = {}) {
  return withAeonClient(env, (client) => client.query(text, params), opts);
}

/**
 * Full-text search helper across Hadith translations (Arabic/English/Turkish),
 * normalized via `public.taffarus_norm_text()` + GIN `search_tsv` index.
 */
export async function searchHadithTranslationsAeon(env, query, { lang = null, limit = 20, offset = 0 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const tsConfig = lang === 'ar' ? 'arabic' : lang === 'en' ? 'english' : 'simple';

  const sql = lang
    ? `SELECT id, canonical_id, book_slug, hadith_number, edition_id, lang, chapter_id, chapter_title, narrator, text_display,
              ts_rank(search_tsv, websearch_to_tsquery($2::regconfig, public.taffarus_norm_text($1))) AS rank
       FROM public.hadith_translations
       WHERE lang = $3
         AND search_tsv @@ websearch_to_tsquery($2::regconfig, public.taffarus_norm_text($1))
       ORDER BY rank DESC
       LIMIT $4 OFFSET $5;`
    : `SELECT id, canonical_id, book_slug, hadith_number, edition_id, lang, chapter_id, chapter_title, narrator, text_display,
              ts_rank(search_tsv, plainto_tsquery('simple', public.taffarus_norm_text($1))) AS rank
       FROM public.hadith_translations
       WHERE search_tsv @@ plainto_tsquery('simple', public.taffarus_norm_text($1))
       ORDER BY rank DESC
       LIMIT $2 OFFSET $3;`;

  const params = lang ? [q, tsConfig, lang, safeLimit, safeOffset] : [q, safeLimit, safeOffset];
  const res = await aeonQuery(env, sql, params);
  return res.rows;
}

/**
 * Full-text search helper across Fiqh Masail (Arabic/Urdu/English),
 * normalized via `public.taffarus_norm_text()` + GIN `search_tsv` index.
 */
export async function searchMasailAeon(env, query, { categorySlug = null, limit = 20, offset = 0 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const sql = categorySlug
    ? `SELECT id, book_slug, language, category_slug, subcategory_slug, title_en, title_ur, ruling_tag, short_answer_en, short_answer_ur,
              ts_rank(search_tsv, plainto_tsquery('simple', public.taffarus_norm_text($1))) AS rank
       FROM public.masail_entries
       WHERE verification_status = 'published'
         AND category_slug = $2
         AND search_tsv @@ plainto_tsquery('simple', public.taffarus_norm_text($1))
       ORDER BY rank DESC
       LIMIT $3 OFFSET $4;`
    : `SELECT id, book_slug, language, category_slug, subcategory_slug, title_en, title_ur, ruling_tag, short_answer_en, short_answer_ur,
              ts_rank(search_tsv, plainto_tsquery('simple', public.taffarus_norm_text($1))) AS rank
       FROM public.masail_entries
       WHERE verification_status = 'published'
         AND search_tsv @@ plainto_tsquery('simple', public.taffarus_norm_text($1))
       ORDER BY rank DESC
       LIMIT $2 OFFSET $3;`;

  const params = categorySlug ? [q, categorySlug, safeLimit, safeOffset] : [q, safeLimit, safeOffset];
  const res = await aeonQuery(env, sql, params);
  return res.rows;
}
