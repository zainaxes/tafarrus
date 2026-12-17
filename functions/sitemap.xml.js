import { quranCounts } from './middleware/quranAssets.js';
/**
 * Cloudflare Pages Function: GET /sitemap.xml
 * Serves a paginated <sitemapindex> on taffarus.com covering 100% of verified books, tracks, and scholars,
 * and a dedicated creator sitemap on creator.taffarus.com.
 */

const DEFAULT_SUPABASE_URL = 'https://nnfziizfwyicqfddckyk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5uZnppaXpmd3lpY3FmZGRja3lrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzOTg2MDcsImV4cCI6MjExMTk3NDYwN30.TULRK4Z_kQVaKJEQ-15wSEK8pKHiDcK0mrNSUBT2brg';

const SITEMAP_SHARD_SIZE = 10000;

function xmlEscape(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildUrlEntry(loc, lastmod, changefreq, priority) {
  return [
    '  <url>',
    `    <loc>${xmlEscape(loc)}</loc>`,
    lastmod ? `    <lastmod>${xmlEscape(lastmod)}</lastmod>` : '',
    changefreq ? `    <changefreq>${changefreq}</changefreq>` : '',
    priority ? `    <priority>${priority}</priority>` : '',
    '  </url>',
  ]
    .filter(Boolean)
    .join('\n');
}

async function fetchExactRowCount(env, table, fallbackCount) {
  const base = (env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL;
  const key = (env && env.SUPABASE_ANON_KEY) || DEFAULT_SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${base}/rest/v1/${table}?select=id`, {
      method: 'HEAD',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'count=exact',
      },
    });
    const range = res.headers.get('content-range') || '';
    const match = range.match(/\/(\d+)$/);
    if (match) {
      const count = Number.parseInt(match[1], 10);
      if (Number.isFinite(count) && count >= 0) return count;
    }
  } catch {
    // ignore and use fallback
  }
  return fallbackCount;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const isCreator = host.startsWith('creator.') || host.startsWith('creators.');
  const today = new Date().toISOString().slice(0, 10);

  if (isCreator) {
    const origin = 'https://creator.taffarus.com';
    const creatorPages = [
      { path: '/', freq: 'weekly', prio: '1.0' },
      { path: '/marketing/web-player/', freq: 'weekly', prio: '0.9' },
      { path: '/marketing/legal-notice/', freq: 'monthly', prio: '0.5' },
      { path: '/get-started', freq: 'monthly', prio: '0.8' },
      { path: '/access', freq: 'monthly', prio: '0.8' },
      { path: '/publishing', freq: 'monthly', prio: '0.75' },
      { path: '/guide', freq: 'monthly', prio: '0.75' },
      { path: '/support', freq: 'monthly', prio: '0.65' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...creatorPages.map((p) => buildUrlEntry(`${origin}${p.path}`, today, p.freq, p.prio)),
      '</urlset>',
      '',
    ].join('\n');

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const origin = 'https://taffarus.com';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`${origin}/__sitemap_v7/index.xml`, { method: 'GET' });
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    } catch {
      // ignore cache errors
    }
  }

  const eligible = async sql => {
    if (!env?.TADABBUR_DB) return false;
    const rows = await env.TADABBUR_DB.prepare(sql).all().catch(() => null);
    return Boolean(rows?.results?.length);
  };
  const [booksCount, tracksCount, bundled, hasAyahs, hasTopics] = await Promise.all([
    fetchExactRowCount(env, 'public_verified_books', 10744),
    fetchExactRowCount(env, 'public_verified_tracks', 3245),
    quranCounts(env),
    eligible('SELECT 1 FROM quran_ayahs_index WHERE seo_tier = 1 LIMIT 1'),
    eligible('SELECT 1 FROM topic_hubs WHERE is_indexable = 1 LIMIT 1'),
  ]);

  const bookShards = Math.ceil(booksCount / SITEMAP_SHARD_SIZE);
  const trackShards = Math.ceil(tracksCount / SITEMAP_SHARD_SIZE);

  const sitemapUrls = [
    `${origin}/sitemaps/static.xml`,
    `${origin}/sitemaps/scholars.xml`,
    `${origin}/sitemaps/quran-surahs.xml`,
  ];
  if (bundled || hasAyahs) sitemapUrls.push(`${origin}/sitemaps/quran-ayahs.xml`);
  if (hasTopics) sitemapUrls.push(`${origin}/sitemaps/topics.xml`);
  if (env?.TADABBUR_DB) {
    try {
      const hadithCounts = await env.TADABBUR_DB.prepare(
        `SELECT he.book_slug, count(*) AS cnt
         FROM hadith_entries he
         JOIN hadith_families hf ON hf.primary_hadith_id = he.id
         WHERE he.canonical_role = 'primary' AND hf.seo_tier = 1 AND he.verification_status = 'published'
         GROUP BY he.book_slug
         ORDER BY he.book_slug ASC`
      ).all();
      for (const row of hadithCounts?.results || []) {
        const shards = Math.max(1, Math.ceil(Number(row.cnt || 0) / SITEMAP_SHARD_SIZE));
        for (let s = 1; s <= shards; s += 1) {
          sitemapUrls.push(`${origin}/sitemaps/hadith-${encodeURIComponent(row.book_slug)}-${s}.xml`);
        }
      }
    } catch {
      // Non-fatal if D1 is not bound in static tests
    }
  }
  for (let i = 1; i <= trackShards; i += 1) {
    sitemapUrls.push(`${origin}/sitemaps/tracks-${i}.xml`);
  }
  for (let i = 1; i <= bookShards; i += 1) {
    sitemapUrls.push(`${origin}/sitemaps/books-${i}.xml`);
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapUrls.map(
      (loc) =>
        `  <sitemap>\n    <loc>${xmlEscape(loc)}</loc>\n  </sitemap>`
    ),
    '</sitemapindex>',
    '',
  ].join('\n');

  const response = new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (cache && typeof context.waitUntil === 'function') {
    context.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

export async function onRequestHead(context) {
  const response = await onRequestGet(context);
  return new Response(null, { status: response.status, headers: response.headers });
}
