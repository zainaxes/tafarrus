import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { onRequest as middlewareOnRequest } from '../functions/_middleware.js';
import { onRequest as releasesOnRequest } from '../functions/releases/latest.json.js';
import { onRequest as sbProxyOnRequest } from '../functions/api/sb/[[path]].js';
import { onRequest as adminProxyOnRequest } from '../functions/api/admin/[[path]].js';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');

function createMockAssetsEnv() {
  return {
    ASSETS: {
      async fetch(req: Request) {
        const url = new URL(req.url);
        let rel = url.pathname.replace(/^\/+/, '');
        if (!rel || rel.endsWith('/')) rel = `${rel}index.html`;
        const full = path.join(PUBLIC_DIR, rel);
        if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
          return new Response('<html><body>SPA Fallback</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
        const ext = path.extname(full).toLowerCase();
        const ct =
          ext === '.html'
            ? 'text/html; charset=utf-8'
            : ext === '.json'
              ? 'application/json; charset=utf-8'
              : ext === '.js'
                ? 'application/javascript; charset=utf-8'
                : ext === '.css'
                  ? 'text/css; charset=utf-8'
                  : 'application/octet-stream';
        return new Response(fs.readFileSync(full), {
          status: 200,
          headers: { 'Content-Type': ct },
        });
      },
    },
  };
}

function assertAllSixSecurityHeaders(res: Response, label: string, allowFrameEmbed = false) {
  const hsts = res.headers.get('strict-transport-security') || '';
  const csp = res.headers.get('content-security-policy') || '';
  const xfo = res.headers.get('x-frame-options');
  const xcto = res.headers.get('x-content-type-options') || '';
  const rp = res.headers.get('referrer-policy') || '';
  const pp = res.headers.get('permissions-policy') || '';

  assert.match(hsts, /max-age=31536000/, `${label}: missing HSTS`);
  assert.ok(csp.includes("default-src 'self'"), `${label}: missing CSP`);
  assert.equal(xcto, 'nosniff', `${label}: missing X-Content-Type-Options`);
  assert.equal(rp, 'strict-origin-when-cross-origin', `${label}: missing Referrer-Policy`);
  assert.ok(pp.includes('camera=(self)'), `${label}: Permissions-Policy must allow same-origin camera`);

  if (allowFrameEmbed) {
    assert.equal(xfo, null, `${label}: embed route must omit X-Frame-Options`);
    assert.ok(csp.includes('frame-ancestors *'), `${label}: embed route must allow framing`);
  } else {
    assert.equal(xfo, 'SAMEORIGIN', `${label}: missing X-Frame-Options`);
    assert.ok(csp.includes("frame-ancestors 'self'"), `${label}: CSP must restrict frame-ancestors`);
  }
}

test('DEF-02: public/_headers enforces all 6 global security headers and embed override', () => {
  const raw = fs.readFileSync(path.join(PUBLIC_DIR, '_headers'), 'utf8');
  assert.match(raw, /Strict-Transport-Security:\s*max-age=31536000/);
  assert.match(raw, /Content-Security-Policy:\s*default-src 'self'/);
  assert.match(raw, /X-Frame-Options:\s*SAMEORIGIN/);
  assert.match(raw, /X-Content-Type-Options:\s*nosniff/);
  assert.match(raw, /Referrer-Policy:\s*strict-origin-when-cross-origin/);
  assert.match(raw, /Permissions-Policy:\s*camera=\(self\)/);
  assert.match(raw, /\/embed\/\*/);
});

test('DEF-02: _middleware.js emits all 6 security headers across both domains and marketing pages', async () => {
  const env = createMockAssetsEnv();
  const routes = [
    'https://taffarus.com/',
    'https://creator.taffarus.com/',
    'https://creator.taffarus.com/marketing/about-us/',
    'https://creator.taffarus.com/marketing/events/',
    'https://creator.taffarus.com/marketing/legal-notice/',
    'https://creator.taffarus.com/dashboard',
    'https://taffarus.com/index.html',
    'https://creator.taffarus.com/index.html',
  ];

  for (const url of routes) {
    const req = new Request(url, { method: 'GET' });
    const res = await middlewareOnRequest({
      request: req,
      env,
      next: () => env.ASSETS.fetch(req),
    });
    assertAllSixSecurityHeaders(res, url, false);
    if (url.endsWith('/index.html')) {
      assert.equal(res.status, 301, `${url} should 301 redirect to /`);
      assert.ok((res.headers.get('location') || '').endsWith('/'));
    }
  }

  // Embed route framing exception
  const embedReq = new Request('https://taffarus.com/embed/track/demo', { method: 'GET' });
  const embedRes = await middlewareOnRequest({
    request: embedReq,
    env,
    next: () => env.ASSETS.fetch(embedReq),
  });
  assertAllSixSecurityHeaders(embedRes, 'embed route', true);

  // Internal scratch files blocked
  const scratchReq = new Request('https://taffarus.com/assets/aistudio/88index_7c5d957d.html', { method: 'GET' });
  const scratchRes = await middlewareOnRequest({
    request: scratchReq,
    env,
    next: () => env.ASSETS.fetch(scratchReq),
  });
  assert.equal(scratchRes.status, 404);
});

test('DEF-01: /releases/latest.json and missing .json routes return strict JSON with verified APK URL', async () => {
  const staticManifest = JSON.parse(
    fs.readFileSync(path.join(PUBLIC_DIR, 'releases', 'latest.json'), 'utf8')
  );
  assert.ok(staticManifest.version);
  assert.ok(staticManifest.android?.apk_url);
  assert.doesNotMatch(
    staticManifest.android.apk_url,
    /\/releases\/latest\/download\/Taffarus-Android\.apk$/i
  );

  const env = createMockAssetsEnv();
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: 'offline test mock' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;
  let res: Response;
  try {
    res = await releasesOnRequest({
      request: new Request('https://taffarus.com/releases/latest.json', { method: 'GET' }),
      env,
      waitUntil: () => {},
    });
  } finally {
    globalThis.fetch = prevFetch;
  }
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/json/i);
  const body = await res.json();
  assert.ok(body.version);
  assert.ok(body.android?.apk_url);
  assert.doesNotMatch(
    body.android.apk_url,
    /\/releases\/latest\/download\/Taffarus-Android\.apk$/i
  );

  // Missing .json returns JSON 404 (never HTML or text/plain)
  const missingJsonReq = new Request('https://taffarus.com/releases/nonexistent.json');
  const missingRes = await middlewareOnRequest({
    request: missingJsonReq,
    env,
    next: () => env.ASSETS.fetch(missingJsonReq),
  });
  assert.equal(missingRes.status, 404);
  assert.match(missingRes.headers.get('content-type') || '', /application\/json/i);
  const missingBody = await missingRes.json();
  assert.equal(missingBody.ok, false);

  // Workflow artifact consistency
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/release-multiplatform.yml'), 'utf8');
  assert.ok(!wf.includes('name: lawaih-android'), 'Workflow must not reference legacy lawaih-android artifact');
  assert.ok(wf.includes('Taffarus-Android.apk'), 'Workflow must publish Taffarus-Android.apk');
});

test('DEF-03: creator.taffarus.com isolates PWA manifest and cleanup service worker from listener app', async () => {
  const env = createMockAssetsEnv();

  const creatorManifestRes = await middlewareOnRequest({
    request: new Request('https://creator.taffarus.com/manifest.json'),
    env,
    next: () => env.ASSETS.fetch(new Request('https://creator.taffarus.com/manifest.json')),
  });
  assert.equal(creatorManifestRes.status, 200);
  assert.match(creatorManifestRes.headers.get('content-type') || '', /application\/manifest\+json/i);
  const creatorManifest = await creatorManifestRes.json();
  assert.equal(creatorManifest.start_url, '/dashboard');
  assert.equal(creatorManifest.id, '/dashboard');
  assert.equal(creatorManifest.name, 'Taffarus Creator Studio');
  assert.ok(creatorManifest.short_name.length <= 12, 'short_name must be <= 12 chars');

  const creatorSwRes = await middlewareOnRequest({
    request: new Request('https://creator.taffarus.com/sw.js'),
    env,
    next: () => env.ASSETS.fetch(new Request('https://creator.taffarus.com/sw.js')),
  });
  assert.equal(creatorSwRes.status, 200);
  const creatorSwText = await creatorSwRes.text();
  assert.ok(creatorSwText.includes('self.registration.unregister()'));
  assert.ok(!creatorSwText.includes('STATIC_ASSETS'));

  const mainManifestRes = await middlewareOnRequest({
    request: new Request('https://taffarus.com/manifest.json'),
    env,
    next: () => env.ASSETS.fetch(new Request('https://taffarus.com/manifest.json')),
  });
  assert.equal(mainManifestRes.status, 200);
  const mainManifest = await mainManifestRes.json();
  assert.equal(mainManifest.start_url, '/');
});

test('DEF-04 & DEF-05: marketing HTML pages are clean, consolidated, and free of template artifacts', () => {
  assert.ok(fs.existsSync(path.join(PUBLIC_DIR, 'marketing/assets/studio/studio-bundle.css')));
  for (const rel of [
    'marketing/index.html',
    'marketing/about-us/index.html',
    'marketing/events/index.html',
    'marketing/legal-notice/index.html',
  ]) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, rel), 'utf8');
    const stylesheets = html.match(/rel=["']stylesheet["']/gi) || [];
    const preloads = html.match(/rel=["']preload["'][^>]*as=["']style["']/gi) || [];
    assert.ok(stylesheets.length <= 2, `${rel} should have <= 2 stylesheets, got ${stylesheets.length}`);
    assert.equal(preloads.length, 0, `${rel} should have 0 redundant style preloads`);
    assert.doesNotMatch(html, /href=["'][^"']*index\.html/i, `${rel} still has relative index.html href`);
    assert.doesNotMatch(html, /godaddy/i, `${rel} still references godaddy`);
    assert.doesNotMatch(html, /logo-247/i, `${rel} still references logo-247`);
    assert.doesNotMatch(html, /creatorspc/i, `${rel} still references creatorspc`);
    assert.doesNotMatch(html, /incredibles-cookie-consent/i, `${rel} still references cookie plugin`);
  }

  const appShell = fs.readFileSync(path.join(ROOT, 'src/components/AppShell.tsx'), 'utf8');
  const lazyMatches = appShell.match(/lazyWithRetry\(/g) || [];
  assert.ok(lazyMatches.length >= 25, `AppShell should code-split >= 25 routes/modals, found ${lazyMatches.length}`);
});

test('Access Control & Proxy Hardening: /api/sb and /api/admin reject untrusted origins & path traversal', async () => {
  const evilOriginReq = new Request('https://taffarus.com/api/admin/users', {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example.com' },
  });
  const evilAdminRes = await adminProxyOnRequest({ request: evilOriginReq, params: { path: ['users'] } });
  assert.equal(evilAdminRes.status, 403);

  const validOriginReq = new Request('https://taffarus.com/api/admin/users', {
    method: 'OPTIONS',
    headers: { Origin: 'https://creator.taffarus.com' },
  });
  const validAdminRes = await adminProxyOnRequest({ request: validOriginReq, params: { path: ['users'] } });
  assert.equal(validAdminRes.status, 204);
  assert.equal(validAdminRes.headers.get('access-control-allow-origin'), 'https://creator.taffarus.com');

  const traversalRes = await sbProxyOnRequest({
    request: new Request('https://taffarus.com/api/sb/rest/v1/../../admin', {
      method: 'GET',
      headers: { Origin: 'https://taffarus.com' },
    }),
    params: { path: ['rest', 'v1', '..', '..', 'admin'] },
  });
  assert.equal(traversalRes.status, 400);

  const disallowedPrefixRes = await sbProxyOnRequest({
    request: new Request('https://taffarus.com/api/sb/internal/secret', {
      method: 'GET',
      headers: { Origin: 'https://taffarus.com' },
    }),
    params: { path: ['internal', 'secret'] },
  });
  assert.equal(disallowedPrefixRes.status, 400);
});
