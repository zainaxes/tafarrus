import { escapeHtml } from '../middleware/seoSsr.js';

const size = 200;
const origin = 'https://taffarus.com';

export async function catalogue(request, config, ctx) {
  const { pathname } = new URL(request.url);
  const match = /^\/catalogue\/(books|tracks)\/([1-9]\d{0,3})$/.exec(pathname);
  const missing = () => new Response('Catalogue page not found', { status: 404 });
  if (!match) return missing();
  const [, kind, number] = match;
  const page = Number(number);
  const start = (page - 1) * size;
  const books = kind === 'books';
  const credit = books ? 'author_name' : 'reciter_name';
  const label = books ? 'Books' : 'Audio recordings';
  const cache = globalThis.caches?.default;
  const key = new Request(origin + pathname);
  const hit = await cache?.match(key);
  if (hit) return request.method === 'HEAD' ? new Response(null, hit) : hit;
  let items, total;
  try {
    const api = new URL(config.url + '/rest/v1/public_verified_' + kind);
    api.search = new URLSearchParams({
      select: 'id,title,' + credit, order: books ? 'title.asc,id.asc' : 'id.asc',
      offset: String(start), limit: String(size),
    });
    const res = await fetch(api, {
      headers: { apikey: config.key, Authorization: 'Bearer ' + config.key, Prefer: 'count=exact' },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 416) return missing();
    const count = res.headers.get('Content-Range')?.match(/\/(\d+)$/);
    if (!res.ok || !count) throw Error('Missing catalogue count');
    total = Number(count[1]);
    items = await res.json();
    if (start >= total) return missing();
    if (!Array.isArray(items) || items.length !== Math.min(size, total - start) ||
        items.some(item => !item?.id)) throw Error('Incomplete catalogue');
  } catch {
    return new Response('Catalogue temporarily unavailable', {
      status: 503, headers: { 'Retry-After': '300', 'Cache-Control': 'no-store' },
    });
  }
  const pages = Math.ceil(total / size);
  const links = Array.from({ length: pages }, (_, i) => i + 1).map(n =>
    n === page ? '<strong aria-current="page">' + n + '</strong>' :
      '<a href="/catalogue/' + kind + '/' + n + '">' + n + '</a>'
  ).join(' ');
  const list = items.map(item =>
    '<li><a dir="auto" href="/' + (books ? 'book' : 'track') + '/' + encodeURIComponent(item.id) + '">' +
    escapeHtml(item.title || (books ? 'Book' : 'Recording')) + '</a> <small dir="auto">' +
    escapeHtml(item[credit]) + '</small></li>'
  ).join('');
  const title = label + ' · Page ' + page + ' · Taffarus';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="canonical" href="${origin + pathname}">
<style>body{max-width:60rem;margin:auto;padding:2rem 5%;font:18px/1.7 system-ui;color:#163930;background:#fcfbf5}a{color:#076554}nav{display:flex;flex-wrap:wrap;gap:.4rem 1rem}li{padding:.65rem;border-bottom:1px solid #deded1;overflow-wrap:anywhere}small{display:block;color:#50605c}ol{padding-left:3rem}strong{background:#16483a;color:white;padding:0 .45rem}</style></head>
<body><nav><a href="/">Taffarus</a><a href="/catalogue/books/1">Books</a><a href="/catalogue/tracks/1">Audio recordings</a></nav>
<main><h1>${label}</h1><p>${start + 1}–${start + items.length} of ${total} · Sorted by title</p>
<nav aria-label="Pages">${links}</nav><ol start="${start + 1}">${list}</ol>
<nav aria-label="More pages">${links}</nav></main></body></html>`;
  const response = new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=900',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  } });
  if (cache) ctx.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  return request.method === 'HEAD' ? new Response(null, response) : response;
}
