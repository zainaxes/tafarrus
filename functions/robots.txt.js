/**
 * Cloudflare Pages Function: GET /robots.txt
 * Hostname-aware robots policy for taffarus.com and creator.taffarus.com.
 */
export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const isCreator = host.startsWith('creator.') || host.startsWith('creators.');

  const body = isCreator
    ? [
        'User-agent: *',
        'Allow: /',
        'Allow: /marketing/',
        'Allow: /get-started',
        'Allow: /access',
        'Allow: /publishing',
        'Allow: /guide',
        'Allow: /support',
        'Disallow: /dashboard',
        'Disallow: /admin',
        'Disallow: /login',
        'Disallow: /onboarding',
        'Disallow: /upload',
        'Disallow: /content',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        'Sitemap: https://creator.taffarus.com/sitemap.xml',
        '',
      ].join('\n')
    : [
        'User-agent: *',
        'Allow: /',
        'Allow: /explore',
        'Allow: /clips',
        'Allow: /books',
        'Allow: /book/',
        'Allow: /scholars',
        'Allow: /scholar/',
        'Allow: /quran',
        'Allow: /hadith',
        'Allow: /topics',
        'Allow: /verify',
        'Allow: /naats',
        'Allow: /bayans',
        'Allow: /azkar',
        'Allow: /nasheeds',
        'Allow: /radios',
        'Allow: /track/',
        'Allow: /about',
        'Allow: /privacy',
        'Allow: /terms',
        'Allow: /dmca',
        'Allow: /contact',
        'Disallow: /library',
        'Disallow: /liked',
        'Disallow: /offline',
        'Disallow: /settings',
        'Disallow: /search',
        'Disallow: /verify?*',
        'Disallow: /*?*sort=',
        'Disallow: /*?*filter=',
        'Disallow: /*?*page=',
        'Disallow: /*?*q=',
        'Disallow: /*?*utm_',
        'Disallow: /collection/tracks',
        'Disallow: /collection/playlists',
        'Disallow: /collection/books',
        'Disallow: /api/',
        '',
        '# Opt out of foundation-model training while staying visible in Search & AI Search',
        'User-agent: GPTBot',
        'Disallow: /',
        '',
        'User-agent: ClaudeBot',
        'Disallow: /',
        '',
        'User-agent: CCBot',
        'Disallow: /',
        '',
        'User-agent: Google-Extended',
        'Disallow: /',
        '',
        'User-agent: Bytespider',
        'Disallow: /',
        '',
        'Sitemap: https://taffarus.com/sitemap.xml',
        '',
      ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequestHead(context) {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
}
