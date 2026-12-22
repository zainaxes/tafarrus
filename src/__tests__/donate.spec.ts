import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import worker from '../../worker/index.js';
import {
  BANK_ALFALAH_QR_PATH,
  PATREON_URL,
  detectDonationRegion,
  resolveDonationSelection,
} from '../../worker/routes/donate.js';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');
const donateTemplate = read('public/donate.html');

const makeEnv = () => ({
  ASSETS: {
    fetch: async (req: Request) => {
      const u = new URL(req.url);
      if (u.pathname === '/donate' || u.pathname === '/donate.html') {
        return new Response(donateTemplate, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Not found', { status: 404 });
    },
  },
});

const makeRequest = (
  path = '/donate',
  opts: { cfCountry?: string; headers?: Record<string, string>; method?: string } = {}
) => {
  const req = new Request(`https://taffarus.com${path}`, {
    method: opts.method || 'GET',
    headers: opts.headers,
  });
  if (opts.cfCountry !== undefined) {
    Object.defineProperty(req, 'cf', {
      value: { country: opts.cfCountry },
      configurable: true,
    });
  }
  return req;
};

describe('Donation page & geo-detection', () => {
  it('detects Pakistan, international, and unknown countries strictly from trusted edge signals', () => {
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'PK' }))).toBe('pk');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'pk' }))).toBe('pk');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'US' }))).toBe('intl');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'GB' }))).toBe('intl');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'SA' }))).toBe('intl');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'XX' }))).toBe('unknown');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'T1' }))).toBe('unknown');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: '' }))).toBe('unknown');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: 'PAK' }))).toBe('unknown');
    expect(detectDonationRegion(makeRequest('/donate', { cfCountry: '12' }))).toBe('unknown');

    // Fallback to CF-IPCountry when request.cf.country is absent
    expect(detectDonationRegion(makeRequest('/donate', { headers: { 'cf-ipcountry': 'PK' } }))).toBe('pk');
    expect(detectDonationRegion(makeRequest('/donate', { headers: { 'cf-ipcountry': 'DE' } }))).toBe('intl');
    expect(detectDonationRegion(makeRequest('/donate', { headers: { 'cf-ipcountry': 'XX' } }))).toBe('unknown');
    expect(detectDonationRegion(makeRequest('/donate', { headers: { 'cf-ipcountry': 'T1' } }))).toBe('unknown');

    // Explicit cf.country=XX must not fall back to a conflicting header
    expect(
      detectDonationRegion(
        makeRequest('/donate', { cfCountry: 'XX', headers: { 'cf-ipcountry': 'PK' } })
      )
    ).toBe('unknown');

    // Never trust browser language, client IP headers, or spoofed query params
    expect(
      detectDonationRegion(
        makeRequest('/donate?country=PK', {
          cfCountry: 'US',
          headers: { 'Accept-Language': 'ur-PK,ur;q=0.9', 'X-Forwarded-For': '39.32.0.1' },
        })
      )
    ).toBe('intl');
    expect(
      detectDonationRegion(
        makeRequest('/donate?country=PK', {
          headers: { 'Accept-Language': 'ur-PK,ur;q=0.9', 'CF-Connecting-IP': '39.32.0.1' },
        })
      )
    ).toBe('unknown');
  });

  it('serves only the Bank Alfalah QR option to visitors in Pakistan', async () => {
    const res = await worker.fetch(makeRequest('/donate', { cfCountry: 'PK' }), makeEnv(), { waitUntil() {} });
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain('data-donation-region="pk"');
    expect(html).toContain(BANK_ALFALAH_QR_PATH);
    expect(html).toContain('download="taffarus-bank-alfalah-qr.jpg"');
    expect(html).toContain('id="qr-dialog"');
    expect(html).toContain('command="show-modal"');
    expect(html).toContain('commandfor="qr-dialog"');
    expect(html).toContain('closedby="any"');
    expect(html).toContain('Bank Alfalah Limited');
    expect(html).toContain('ZAIN UL ABIDIN - 5026');
    expect(html).toContain('href="/donate?region=intl"');

    // Strict isolation: no Patreon anywhere in the Pakistan response
    expect(html.toLowerCase()).not.toContain('patreon');
    // No invented bank details
    expect(html).not.toMatch(/PK\d{2}[A-Z]{4}\d+/i);
    expect(html).not.toMatch(/\bRaast\b/i);
    expect(html).not.toMatch(/branch\s*code/i);
    expect(html).not.toContain('923215925249');
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it('serves only the Patreon option to visitors outside Pakistan', async () => {
    const res = await worker.fetch(makeRequest('/donate', { cfCountry: 'US' }), makeEnv(), { waitUntil() {} });
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain('data-donation-region="intl"');
    expect(html).toContain(`href="${PATREON_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="/donate?region=pk"');

    // Strict isolation: no Bank Alfalah or QR markup in the international response
    expect(html.toLowerCase()).not.toContain('alfalah');
    expect(html).not.toContain('bank-alfalah-qr');
    expect(html).not.toContain('5026');
    expect(html).not.toContain('qr-dialog');
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it('asks visitors to choose a region when the country is unknown', async () => {
    const res = await worker.fetch(makeRequest('/donate', { cfCountry: 'XX' }), makeEnv(), { waitUntil() {} });
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain('data-donation-region="unknown"');
    expect(html).toContain('href="/donate?region=pk"');
    expect(html).toContain('href="/donate?region=intl"');
    expect(html.toLowerCase()).not.toContain('patreon');
    expect(html.toLowerCase()).not.toContain('alfalah');
    expect(html).not.toContain('bank-alfalah-qr');
  });

  it('supports manual region override in both directions and ignores invalid overrides', async () => {
    const pkToIntl = await worker.fetch(
      makeRequest('/donate?region=intl', { cfCountry: 'PK' }),
      makeEnv(),
      { waitUntil() {} }
    );
    const pkToIntlHtml = await pkToIntl.text();
    expect(pkToIntlHtml).toContain('data-donation-region="intl"');
    expect(pkToIntlHtml).toContain(`href="${PATREON_URL}"`);
    expect(pkToIntlHtml).toContain('Use automatic detection');
    expect(pkToIntlHtml.toLowerCase()).not.toContain('alfalah');
    expect(pkToIntl.headers.get('x-robots-tag')).toBe('noindex, follow');

    const intlToPk = await worker.fetch(
      makeRequest('/donate?region=PK', { cfCountry: 'GB' }),
      makeEnv(),
      { waitUntil() {} }
    );
    const intlToPkHtml = await intlToPk.text();
    expect(intlToPkHtml).toContain('data-donation-region="pk"');
    expect(intlToPkHtml).toContain(BANK_ALFALAH_QR_PATH);
    expect(intlToPkHtml).toContain('Use automatic detection');
    expect(intlToPkHtml.toLowerCase()).not.toContain('patreon');
    expect(intlToPk.headers.get('x-robots-tag')).toBe('noindex, follow');

    const invalid = resolveDonationSelection(
      makeRequest('/donate?region=fr', { cfCountry: 'US' }),
      new URL('https://taffarus.com/donate?region=fr')
    );
    expect(invalid).toEqual({ region: 'intl', isManual: false });
  });

  it('sets strict non-caching and Vary headers so caches cannot mix countries', async () => {
    for (const req of [
      makeRequest('/donate', { cfCountry: 'PK' }),
      makeRequest('/donate/', { cfCountry: 'US' }),
      makeRequest('/donate?region=pk', { cfCountry: 'US' }),
      makeRequest('/donate', { cfCountry: 'PK', method: 'HEAD' }),
    ]) {
      const res = await worker.fetch(req, makeEnv(), { waitUntil() {} });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store, no-cache, must-revalidate, max-age=0');
      expect(res.headers.get('cdn-cache-control')).toBe('no-store');
      expect(res.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
      expect(res.headers.get('pragma')).toBe('no-cache');
      expect(res.headers.get('vary')).toBe('CF-IPCountry');
      if (req.method === 'HEAD') {
        expect(await res.text()).toBe('');
      }
    }

    const headersFile = read('public/_headers');
    expect(headersFile).toContain('/donate');
    expect(headersFile).toContain('Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0');
    expect(headersFile).toContain('Cloudflare-CDN-Cache-Control: no-store');
    expect(headersFile).toContain('Vary: CF-IPCountry');
    expect(headersFile).toContain('/images/bank-alfalah-qr.jpg');

    const sw = read('public/sw.js');
    expect(sw).toContain("url.pathname === '/donate'");
    expect(sw).toContain("url.pathname === '/images/bank-alfalah-qr.jpg'");
  });

  it('redirects /donate.html, /donation, and /donations to /donate while preserving query params', async () => {
    for (const path of ['/donate.html', '/donation', '/donations', '/donate.html?region=pk']) {
      const res = await worker.fetch(makeRequest(path, { cfCountry: 'PK' }), makeEnv(), { waitUntil() {} });
      expect(res.status).toBe(301);
      const expected = path.includes('?region=pk')
        ? 'https://taffarus.com/donate?region=pk'
        : 'https://taffarus.com/donate';
      expect(res.headers.get('location')).toBe(expected);
      expect(res.headers.get('cache-control')).toContain('no-store');
    }
  });

  it('stores the exact unmodified Bank Alfalah QR image and avoids payment collection or tracking', () => {
    const qrPath = resolve(process.cwd(), 'public/images/bank-alfalah-qr.jpg');
    expect(existsSync(qrPath)).toBe(true);
    const bytes = readFileSync(qrPath);
    expect(bytes.length).toBe(33483);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
    expect(bytes[2]).toBe(0xff);
    const sha256 = createHash('sha256').update(bytes).digest('hex').toUpperCase();
    expect(sha256).toBe('FC4D355F648CB64F296B3AF18CD78F5905B742C67D78C34D59C8C9F1DE56D149');

    const donateJs = read('public/donate.js');
    const routeJs = read('worker/routes/donate.js');
    for (const src of [donateTemplate, donateJs, routeJs]) {
      expect(src).not.toMatch(/<input[^>]*type=["'](?:text|number|email|tel|password)["']/i);
      expect(src).not.toMatch(/gtag|google-analytics|localStorage|sessionStorage|document\.cookie|Set-Cookie/i);
    }

    expect(read('src/components/AppFooter.tsx')).toContain("{ label: 'Donate', href: '/donate' }");
    expect(read('public/support.html')).toContain('href="/donate"');
    expect(read('worker/routes/legacySeo.js')).toContain("'/donate'");

    // Marketing site header and footer link directly to /donate
    const marketingHtml = read('public/marketing/index.html');
    const marketingMatches = marketingHtml.match(/href="https:\/\/taffarus\.com\/donate"/g) || [];
    expect(marketingMatches.length).toBeGreaterThanOrEqual(3); // desktop header, drawer nav, footer
    const webPlayerHtml = read('public/marketing/web-player/index.html');
    const webPlayerMatches = webPlayerHtml.match(/href="https:\/\/taffarus\.com\/donate"/g) || [];
    expect(webPlayerMatches.length).toBeGreaterThanOrEqual(2); // header + footer

    // Explicit Islamic compulsory-fund exclusion and team-distribution disclosure
    for (const doc of [donateTemplate, read('public/support.html')]) {
      expect(doc).toMatch(/Zakah/i);
      expect(doc).toMatch(/Ushr/i);
      expect(doc).toMatch(/Sadaqah-e-Wajibah/i);
      expect(doc).toMatch(/Kaffarah/i);
      expect(doc).toMatch(/Fidyah/i);
      expect(doc).toMatch(/Nazr/i);
      expect(doc).toMatch(/Sadaqat al-Fitr/i);
      expect(doc).toMatch(/distributed to the team/i);
    }
  });
});
