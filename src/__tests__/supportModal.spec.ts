import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import worker from '../../worker/index.js';
import {
  TIER_1_COUNTRIES,
  resolveSupportPricingTier,
} from '../../worker/routes/supportTier.js';
import {
  SUPPORT_COOLDOWN_MS,
  SUPPORT_STORAGE_KEYS,
  StorageLike,
  canShowSupportModal,
  getInteractionCount,
  getVisitDays,
  hasPassedEngagementGate,
  isInSupportCooldown,
  markSupportModalShown,
  markUserAsSupporter,
  recordSupportInteraction,
  recordSupportVisitDay,
} from '../features/support/supportModalState';
import {
  DEFAULT_SUPPORT_TIER,
  resolveSupportCheckoutUrl,
} from '../features/support/supportConfig';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
  };
}

const makeRequest = (
  path = '/api/support-tier',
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

describe('Support modal pricing tier endpoint (/api/support-tier)', () => {
  it('maps every Tier 1 country to $3/$5 one-time and $5/$10 monthly', () => {
    for (const code of TIER_1_COUNTRIES) {
      const tier = resolveSupportPricingTier(code);
      expect(tier.tier).toBe('tier1');
      expect(tier.countryCode).toBe(code);
      expect(tier.currency).toBe('USD');
      expect(tier.onetimeOptions).toEqual(['$3', '$5']);
      expect(tier.monthlyOptions).toEqual(['$5/mo', '$10/mo']);
      expect(tier.onetimePrice).toBe('$3');
      expect(tier.monthlyPrice).toBe('$5/mo');
    }
  });

  it('maps PK to local PKR pricing and other Tier 2 / unknown countries to gentle USD fallback', () => {
    const pk = resolveSupportPricingTier('PK');
    expect(pk.tier).toBe('tier2');
    expect(pk.region).toBe('pk');
    expect(pk.currency).toBe('PKR');
    expect(pk.monthlyPrice).toBe('Rs. 300/mo');
    expect(pk.onetimePrice).toBe('Rs. 300');

    for (const code of ['IN', 'BD', 'EG', 'MY']) {
      const t = resolveSupportPricingTier(code);
      expect(t.tier).toBe('tier2');
      expect(t.region).toBe('intl');
      expect(t.currency).toBe('USD');
      expect(t.onetimeOptions).toEqual(['$1', '$2']);
      expect(t.monthlyOptions).toEqual(['$2/mo', '$4/mo']);
    }

    for (const code of ['', 'XX', 'T1', 'PAK']) {
      const t = resolveSupportPricingTier(code);
      expect(t.tier).toBe('tier2');
      expect(t.countryCode).toBeNull();
      expect(t.region).toBe('unknown');
      expect(t.currency).toBe('USD');
    }
  });

  it('serves /api/support-tier through the Worker with strict no-store and Vary headers', async () => {
    const resUs = await worker.fetch(
      makeRequest('/api/support-tier?country=PK', {
        cfCountry: 'US',
        headers: { 'Accept-Language': 'ur-PK,ur;q=0.9' },
      }),
      { ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } },
      { waitUntil() {} }
    );
    expect(resUs.status).toBe(200);
    expect(resUs.headers.get('cache-control')).toBe(
      'private, no-store, no-cache, must-revalidate, max-age=0'
    );
    expect(resUs.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
    expect(resUs.headers.get('vary')).toBe('CF-IPCountry');
    const usJson = await resUs.json();
    expect(usJson.tier).toBe('tier1');
    expect(usJson.countryCode).toBe('US');

    // Fallback to CF-IPCountry when request.cf.country is absent
    const resPk = await worker.fetch(
      makeRequest('/api/support-tier', { headers: { 'cf-ipcountry': 'PK' } }),
      { ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } },
      { waitUntil() {} }
    );
    const pkJson = await resPk.json();
    expect(pkJson.countryCode).toBe('PK');
    expect(pkJson.monthlyPrice).toBe('Rs. 300/mo');

    // Explicit cf.country=XX does not fall back to conflicting header
    const resXx = await worker.fetch(
      makeRequest('/api/support-tier', {
        cfCountry: 'XX',
        headers: { 'cf-ipcountry': 'US' },
      }),
      { ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } },
      { waitUntil() {} }
    );
    const xxJson = await resXx.json();
    expect(xxJson.countryCode).toBeNull();
    expect(xxJson.tier).toBe('tier2');

    // HEAD returns empty body with matching headers
    const headRes = await worker.fetch(
      makeRequest('/api/support-tier', { cfCountry: 'GB', method: 'HEAD' }),
      { ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } },
      { waitUntil() {} }
    );
    expect(headRes.status).toBe(200);
    expect(await headRes.text()).toBe('');
    expect(headRes.headers.get('vary')).toBe('CF-IPCountry');
  });
});

describe('Support modal engagement gate, 7-day cooldown, and bypass logic', () => {
  it('blocks brand-new visitors and unlocks at 3 distinct calendar days OR 3 interactions', () => {
    const store = makeMemoryStorage();
    const day1 = Date.UTC(2026, 11, 1, 12, 0);
    const day2 = Date.UTC(2026, 11, 2, 12, 0);
    const day3 = Date.UTC(2026, 11, 3, 12, 0);

    expect(canShowSupportModal({ now: day1, storage: store })).toBe(false);

    // Same day repeated does not count as multiple calendar days
    recordSupportVisitDay(day1, store);
    recordSupportVisitDay(day1 + 60_000, store);
    expect(getVisitDays(store).length).toBe(1);
    expect(hasPassedEngagementGate(store)).toBe(false);

    recordSupportVisitDay(day2, store);
    expect(getVisitDays(store).length).toBe(2);
    expect(hasPassedEngagementGate(store)).toBe(false);

    recordSupportVisitDay(day3, store);
    expect(getVisitDays(store).length).toBe(3);
    expect(canShowSupportModal({ now: day3, storage: store })).toBe(true);

    // Alternative path: 3 content interactions on a single day
    const store2 = makeMemoryStorage();
    recordSupportVisitDay(day1, store2);
    recordSupportInteraction(store2);
    recordSupportInteraction(store2);
    expect(getInteractionCount(store2)).toBe(2);
    expect(canShowSupportModal({ now: day1, storage: store2 })).toBe(false);
    recordSupportInteraction(store2);
    expect(getInteractionCount(store2)).toBe(3);
    expect(canShowSupportModal({ now: day1, storage: store2 })).toBe(true);
  });

  it('enforces the exact 7-day (604,800,000 ms) cooldown', () => {
    expect(SUPPORT_COOLDOWN_MS).toBe(604_800_000);
    const store = makeMemoryStorage();
    const t0 = Date.UTC(2026, 11, 1, 10, 0);
    recordSupportInteraction(store);
    recordSupportInteraction(store);
    recordSupportInteraction(store);

    markSupportModalShown(t0, store);
    expect(store.getItem(SUPPORT_STORAGE_KEYS.lastShown)).toBe(String(t0));
    expect(isInSupportCooldown(t0 + SUPPORT_COOLDOWN_MS - 1, store)).toBe(true);
    expect(canShowSupportModal({ now: t0 + SUPPORT_COOLDOWN_MS - 1, storage: store })).toBe(false);
    expect(isInSupportCooldown(t0 + SUPPORT_COOLDOWN_MS, store)).toBe(false);
    expect(canShowSupportModal({ now: t0 + SUPPORT_COOLDOWN_MS, storage: store })).toBe(true);
  });

  it('permanently suppresses for supporters and active logged-in members', () => {
    const store = makeMemoryStorage();
    recordSupportInteraction(store);
    recordSupportInteraction(store);
    recordSupportInteraction(store);

    // Logged-in active membership bypass
    expect(canShowSupportModal({ hasActiveMembership: true, storage: store })).toBe(false);
    expect(canShowSupportModal({ hasActiveMembership: false, storage: store })).toBe(true);

    // Manual "I already support Taffarus" bypass
    markUserAsSupporter(store);
    expect(store.getItem(SUPPORT_STORAGE_KEYS.isSupporter)).toBe('true');
    expect(canShowSupportModal({ hasActiveMembership: false, storage: store })).toBe(false);
  });

  it('contains exact copy, dull monochrome styling, accessible dialog, and region-aware checkout routing', () => {
    const modalSrc = readFileSync(resolve(process.cwd(), 'src/components/SupportModal.tsx'), 'utf8');
    const cssSrc = readFileSync(resolve(process.cwd(), 'src/features/support/supportModal.css'), 'utf8');

    expect(modalSrc).toContain('A quiet corner of the internet, kept alive by humans.');
    expect(modalSrc).toContain('In a web flooded with AI-generated noise, clickbait, and corporate algorithms');
    expect(modalSrc).toContain('Support Monthly ({selectedMonthly})');
    expect(modalSrc).toContain('Buy Us a Coffee ({selectedOnetime})');
    expect(modalSrc).toContain('Maybe next week');
    expect(modalSrc).toContain('I already support Taffarus');
    expect(modalSrc).toContain('100% independent. Zero AI slop. Cancel anytime.');
    expect(modalSrc).toContain('closedby');

    expect(cssSrc).toContain('#121212');
    expect(cssSrc).toContain('#1A1A1A');
    expect(cssSrc).toContain('#EAEAE6');
    expect(cssSrc).toContain('#F2F2EE');
    expect(cssSrc).toContain('#2E2E2E');
    expect(cssSrc).toContain('#D4D4CE');
    expect(cssSrc).toContain('overscroll-behavior: contain');

    expect(resolveSupportCheckoutUrl('monthly', { ...DEFAULT_SUPPORT_TIER, region: 'pk' })).toBe(
      '/donate?region=pk'
    );
    expect(
      resolveSupportCheckoutUrl('onetime', { ...DEFAULT_SUPPORT_TIER, tier: 'tier1', region: 'intl' })
    ).toBe('https://www.patreon.com/c/taffarus');
  });
});
