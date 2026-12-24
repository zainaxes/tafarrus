/**
 * Taffarus Phase 15 — Automated IndexNow Verification Key & Batch Flush Worker
 * (`worker/routes/indexnowWorker.js`)
 *
 * - Serves `/{INDEXNOW_KEY}.txt` verification response when `env.INDEXNOW_KEY` is configured.
 * - Flushes `indexnow_queue` (`status = 'pending'`, up to 10,000 URLs) ONLY when
 *   `env.ENABLE_INDEXNOW === '1'` so local dev & automated tests never emit external pings.
 */

const SITE_HOST = 'taffarus.com';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_BATCH = 10000;

export function handleIndexNowKeyFile(request, env) {
  const key = typeof env?.INDEXNOW_KEY === 'string' ? env.INDEXNOW_KEY.trim() : '';
  if (!key || key.length < 8) return null;
  const url = new URL(request.url);
  if (url.pathname === `/${key}.txt`) {
    return new Response(key, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return null;
}

export async function flushIndexNowQueue(env) {
  if (env?.ENABLE_INDEXNOW !== '1' || !env?.TADABBUR_DB || !env?.INDEXNOW_KEY) {
    return { skipped: true, reason: 'ENABLE_INDEXNOW!=1 or missing bindings' };
  }

  const key = String(env.INDEXNOW_KEY).trim();
  const keyLocation = `https://${SITE_HOST}/${key}.txt`;

  const pendingRes = await env.TADABBUR_DB.prepare(
    `SELECT url FROM indexnow_queue WHERE status = 'pending' AND attempts < 5 ORDER BY queued_at ASC LIMIT ?`
  )
    .bind(MAX_BATCH)
    .all();

  const rows = Array.isArray(pendingRes?.results) ? pendingRes.results : [];
  if (rows.length === 0) {
    return { sent: 0 };
  }

  const validUrls = [];
  const invalidUrls = [];
  for (const r of rows) {
    try {
      const parsed = new URL(String(r.url));
      if (parsed.protocol === 'https:' && parsed.hostname === SITE_HOST) {
        validUrls.push(parsed.toString());
      } else {
        invalidUrls.push(String(r.url));
      }
    } catch {
      invalidUrls.push(String(r.url));
    }
  }

  const runChunkedUpdate = async (urls, buildSql, extraParams) => {
    const CHUNK = 100;
    for (let i = 0; i < urls.length; i += CHUNK) {
      const slice = urls.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(', ');
      await env.TADABBUR_DB.prepare(buildSql(placeholders))
        .bind(...extraParams, ...slice)
        .run();
    }
  };

  if (invalidUrls.length > 0) {
    await runChunkedUpdate(
      invalidUrls,
      (ph) => `UPDATE indexnow_queue SET status = 'failed', last_http = 422 WHERE url IN (${ph})`,
      []
    );
  }

  if (validUrls.length === 0) {
    return { sent: 0, invalid: invalidUrls.length };
  }

  const payload = {
    host: SITE_HOST,
    key,
    keyLocation,
    urlList: validUrls,
  };

  const resp = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });

  const nowTs = Math.floor(Date.now() / 1000);
  if (resp.status === 200 || resp.status === 202) {
    await runChunkedUpdate(
      validUrls,
      (ph) => `UPDATE indexnow_queue SET status = 'sent', last_http = ?, sent_at = ? WHERE url IN (${ph})`,
      [resp.status, nowTs]
    );
    return { sent: validUrls.length, status: resp.status };
  }

  await runChunkedUpdate(
    validUrls,
    (ph) =>
      `UPDATE indexnow_queue
       SET attempts = attempts + 1,
           last_http = ?,
           status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END
       WHERE url IN (${ph})`,
    [resp.status]
  );
  return { sent: 0, status: resp.status };
}
