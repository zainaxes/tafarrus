import { SECURITY_HEADERS } from '../middleware/edgeSecurity.js';

export const TIER_1_COUNTRIES = Object.freeze(
  new Set([
    'US',
    'GB',
    'CA',
    'AU',
    'DE',
    'FR',
    'NL',
    'SE',
    'CH',
    'NO',
    'DK',
    'AE',
    'SA',
    'QA',
    'SG',
    'JP',
  ])
);

export const SUPPORT_TIER_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Cloudflare-CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  Vary: 'CF-IPCountry',
  ...SECURITY_HEADERS,
});

function normalizeCountryCode(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  if (code === 'XX' || code === 'T1') return '';
  return code;
}

/**
 * Resolves the visitor's country strictly from trusted Cloudflare edge metadata.
 * Never inspects Accept-Language, device fingerprints, query params, or stores IPs.
 */
export function readTrustedCountryCode(request) {
  const hasCfCountry =
    request?.cf &&
    typeof request.cf === 'object' &&
    Object.prototype.hasOwnProperty.call(request.cf, 'country') &&
    request.cf.country != null &&
    String(request.cf.country).trim() !== '';

  return hasCfCountry
    ? normalizeCountryCode(request.cf.country)
    : normalizeCountryCode(request?.headers?.get?.('cf-ipcountry'));
}

/**
 * Computes privacy-safe, country-based supporter pricing tier metadata.
 */
export function resolveSupportPricingTier(countryCodeRaw) {
  const countryCode = normalizeCountryCode(countryCodeRaw);

  if (countryCode && TIER_1_COUNTRIES.has(countryCode)) {
    return {
      countryCode,
      tier: 'tier1',
      region: 'intl',
      currency: 'USD',
      onetimeOptions: ['$3', '$5'],
      onetimePrice: '$3',
      monthlyOptions: ['$5/mo', '$10/mo'],
      monthlyPrice: '$5/mo',
    };
  }

  if (countryCode === 'PK') {
    return {
      countryCode: 'PK',
      tier: 'tier2',
      region: 'pk',
      currency: 'PKR',
      onetimeOptions: ['Rs. 300', 'Rs. 500'],
      onetimePrice: 'Rs. 300',
      monthlyOptions: ['Rs. 300/mo', 'Rs. 500/mo'],
      monthlyPrice: 'Rs. 300/mo',
    };
  }

  return {
    countryCode: countryCode || null,
    tier: 'tier2',
    region: countryCode ? 'intl' : 'unknown',
    currency: 'USD',
    onetimeOptions: ['$1', '$2'],
    onetimePrice: '$1',
    monthlyOptions: ['$2/mo', '$4/mo'],
    monthlyPrice: '$2/mo',
  };
}

/**
 * Handles GET/HEAD /api/support-tier.
 */
export function handleSupportTierRoute(request) {
  const countryCode = readTrustedCountryCode(request);
  const payload = resolveSupportPricingTier(countryCode);
  return new Response(
    request.method === 'HEAD' ? null : JSON.stringify(payload),
    {
      status: 200,
      headers: SUPPORT_TIER_HEADERS,
    }
  );
}
