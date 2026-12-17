import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { onRequestGet as index } from '../functions/sitemap.xml.js';
import { onRequestGet as shard, onRequestHead as head } from '../functions/sitemaps/[part].js';
import { buildRouteSeo } from '../functions/middleware/seoSsr.js';
import { buildQuranAssets } from './build-quran-ssr.cjs';

const origin = 'https://taffarus.com';
const context = (part: string, env = {}) => ({
  request: new Request(origin + '/sitemaps/' + part), params: { part }, env,
});
const locations = (xml: string) => Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);

async function withFetch(fn: any, work: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  try { await work(); } finally { globalThis.fetch = original; }
}

test('a failed intermediate page never publishes a partial catalog or a false HEAD success', async () => {
  let failures = 0;
  const full = Array.from({ length: 1000 }, (_, i) => ({ id: String(i) }));
  await withFetch((url: string) => {
    const offset = new URL(url).searchParams.get('offset');
    if (offset === '0') return Response.json(full);
    failures++;
    return new Response(null, { status: 503 });
  }, async () => {
    const response = await shard(context('books-1.xml'));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(failures, 2);
    const probe = await head(context('books-1.xml'));
    assert.equal(probe.status, 503);
    assert.equal(await probe.text(), '');
  });
});

test('track retries recover with deterministic ordering and no gaps', async () => {
  let attempts = 0;
  await withFetch((url: string) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('order'), 'id.asc');
    if (params.get('offset') === '0') {
      if (!attempts++) return new Response(null, { status: 503 });
      return Response.json(Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })));
    }
    return Response.json([{ id: '1000' }]);
  }, async () => {
    const result = await shard(context('tracks-1.xml'));
    assert.equal(result.status, 200);
    const urls = locations(await result.text());
    assert.equal(new Set(urls).size, 1001);
    assert.equal(urls.at(-1), origin + '/track/1000');
  });
});

test('only empty author templates are omitted, a biography or published book is sufficient', async () => {
  await withFetch((url: string) => Response.json(url.includes('public_verified_authors') ? [
    { slug: 'sample-author', bio: 'Official Lawaih archive profile for Sample Author.', public_verified_books: [{ count: 0 }] },
    { slug: 'published-author', public_verified_books: [{ count: 1 }] },
    { slug: 'author-biography', bio: 'A historian of Lahore and its libraries.', public_verified_books: [{ count: 0 }] },
  ] : []), async () => {
    const urls = locations(await (await shard(context('scholars.xml'))).text());
    assert.deepEqual(urls, [origin + '/scholar/published-author', origin + '/scholar/author-biography']);
  });
});

test('all 6,236 reader references have unique canonical pages and original three-language text', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taffarus-quran-'));
  try {
    buildQuranAssets(dir);
    const env = { ASSETS: { fetch: async (req: Request) => {
      const file = path.join(dir, new URL(req.url).pathname);
      return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
    } } };
    const urls = locations(await (await shard(context('quran-ayahs.xml', env))).text());
    assert.equal(urls.length, 6236);
    assert.equal(new Set(urls).size, 6236);
    const source = require('../public/tadabbur-data/quran-kanzuliman-all.json');
    const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let n = 0;
    for (const { surah, ayahs } of source.surahs) {
      const chapter = await buildRouteSeo(new URL(origin + '/quran/' + surah), env);
      for (const verse of ayahs) {
        const route = '/quran/' + surah + '/' + verse.a;
        assert.equal(urls[n++], origin + route);
        assert.ok(chapter.bodyHtml.includes('href="' + route + '"'), route);
        const seo = await buildRouteSeo(new URL(origin + route), env);
        assert.equal(seo.canonical, origin + route);
        assert.equal(seo.status, 200);
        assert.equal(seo.noindex, false);
        for (const text of [verse.ar, verse.en, verse.ur]) {
          assert.ok(seo.bodyHtml.includes(escape(text).replace(/'/g, '&#39;').replace(/"/g, '&quot;')), route);
        }
      }
    }
    assert.equal((await buildRouteSeo(new URL(origin + '/quran/2/287'), env)).status, 404);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('do not advertise absent topic or verse data, even with a bound but empty database', async () => {
  const env = { TADABBUR_DB: { prepare: () => ({ all: async () => ({ results: [] }) }) } };
  await withFetch(() => new Response(null, { headers: { 'Content-Range': '*/10744' } }), async () => {
    const xml = await (await index({ env, request: new Request(origin + '/sitemap.xml') })).text();
    assert.doesNotMatch(xml, /topics.xml|quran-ayahs.xml/);
    assert.match(xml, /books-2.xml/);
    assert.match(xml, /quran-surahs.xml/);
  });
});
