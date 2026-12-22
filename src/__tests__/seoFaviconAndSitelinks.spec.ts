import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { handleSitemaps } from '../../worker/routes/legacySeo.js';
import { SITELINK_TARGETS } from '../../functions/middleware/seoSsr.js';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('SEO favicon cache-bust, /robots.txt, and sitelinks', () => {
  test('/robots.txt returns HTTP 200 for taffarus.com without ReferenceError', async () => {
    const res = await handleSitemaps('/robots.txt', {}, 'taffarus.com');
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    const body = await res!.text();
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Sitemap: https://taffarus.com/sitemap.xml');
  });

  test('/robots.txt returns HTTP 200 for creator.taffarus.com', async () => {
    const res = await handleSitemaps('/robots.txt', {}, 'creator.taffarus.com');
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    const body = await res!.text();
    expect(body).toContain('Sitemap: https://creator.taffarus.com/sitemap.xml');
  });

  test('HTML shells declare Google-recommended 96x96 and 192x192 cache-busted favicons', () => {
    for (const file of ['public/index.html', 'web/index.html', 'public/marketing/index.html']) {
      const html = read(file);
      expect(html).toContain('sizes="96x96" href="/favicon/favicon-96x96.png?v=taffarus2"');
      expect(html).toContain('sizes="192x192" href="/pwa-192x192.png?v=taffarus2"');
      expect(html).toContain('href="/favicon/favicon.ico?v=taffarus2"');
      expect(html).toContain('href="/apple-touch-icon.png?v=taffarus2"');
    }
  });

  test('SITELINK_TARGETS exposes 6 distinct described destinations and header nav links them', () => {
    expect(SITELINK_TARGETS.length).toBe(6);
    const urls = new Set(SITELINK_TARGETS.map((item) => item.url));
    expect(urls.size).toBe(6);
    for (const item of SITELINK_TARGETS) {
      expect(item.description && item.description.length > 20).toBe(true);
    }

    const ssr = read('functions/middleware/seoSsr.js');
    expect(ssr).toContain('aria-label="Key sections"');
    expect(ssr).toContain('href="/download"');
    expect(ssr).toContain('href="/search"');
    expect(ssr).toContain('href="${CREATOR_URL}/"');
  });
});
