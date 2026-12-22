import worker from '../worker/index.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { onRequest } from '../functions/_middleware.js';
import { onRequestGet } from '../functions/sitemap.xml.js';

const creator = 'https://creator.taffarus.com';
const main = 'https://taffarus.com';
const about = main + '/about';
const player = creator + '/marketing/web-player/';
const next = async () => new Response('static page', { headers: { 'Content-Type':'text/html' } });
const env = { ASSETS: { fetch: next } };

test('legacy About and Events bookmarks reach their canonical page in one hop', async () => {
  for (const host of [main, creator]) {
    const links = new Map([
      ['/about-us', about], ['/marketing/about-us', about],
      ['/events', player], ['/marketing/events', player], ['/marketing/listen', player],
    ]);
    if (host === creator) {
      links.set('/listen', player);
      links.set('/about', about);
    }
    for (const [alias, target] of links) {
      for (const suffix of ['', '/', '/index.html']) {
        for (const method of ['GET', 'HEAD']) {
          const request = new Request(host + alias + suffix + '?from=footer', { method });
          const result = await onRequest({ request, next, env });
          const edge = await worker.fetch(request, env, { waitUntil() {} });
          assert.equal(edge.status, 301, request.url);
          assert.equal(edge.headers.get('location'), target + '?from=footer');
          assert.equal(result.status, 301, request.url);
          assert.equal(result.headers.get('location'), target + '?from=footer');
        }
      }
    }
  }
});

test('creator sitemap and menus point directly at current destinations', async () => {
  const request = new Request(creator + '/sitemap.xml');
  const xml = await (await onRequestGet({ request, env })).text();
  assert.ok(xml.includes(player));
  assert.doesNotMatch(xml, /marketing\/(events|about-us)/);
  const marketingHtml = fs.readFileSync('public/marketing/index.html', 'utf8');
  assert.ok(marketingHtml.includes('href="' + about + '"'));
  assert.ok(marketingHtml.includes('href="/marketing/web-player/"'));
  const legalNoticeHtml = fs.readFileSync('public/marketing/legal-notice/index.html', 'utf8');
  assert.ok(legalNoticeHtml.includes('https://taffarus.com/terms'));
  assert.ok(!legalNoticeHtml.includes('Advertising cookies'));
  const legalRedirect = await worker.fetch(new Request(creator + '/marketing/legal-notice/'), env, { waitUntil() {} });
  assert.equal(legalRedirect.status, 301);
  assert.equal(legalRedirect.headers.get('location'), main + '/terms');
  const res = await onRequest({ request: new Request(player), env, next });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'static page');
});
