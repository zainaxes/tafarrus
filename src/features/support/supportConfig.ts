export type SupportTierId = 'tier1' | 'tier2';
export type SupportRegion = 'pk' | 'intl' | 'unknown';
export type SupportCheckoutMode = 'monthly' | 'onetime';

export interface SupportPricingTier {
  countryCode: string | null;
  tier: SupportTierId;
  region: SupportRegion;
  currency: string;
  onetimeOptions: string[];
  onetimePrice: string;
  monthlyOptions: string[];
  monthlyPrice: string;
}

export const DEFAULT_SUPPORT_TIER: SupportPricingTier = {
  countryCode: null,
  tier: 'tier2',
  region: 'unknown',
  currency: 'USD',
  onetimeOptions: ['$1', '$2'],
  onetimePrice: '$1',
  monthlyOptions: ['$2/mo', '$4/mo'],
  monthlyPrice: '$2/mo',
};

/**
 * Plug in your Stripe, Buy Me a Coffee, Lemon Squeezy, or Patreon checkout URLs here.
 * Visitors in Pakistan route to the dedicated Bank Alfalah QR page (/donate?region=pk).
 */
export const SUPPORT_CHECKOUT_LINKS: Record<
  SupportCheckoutMode,
  { tier1: string; tier2Intl: string; pk: string }
> = {
  monthly: {
    tier1: 'https://www.patreon.com/c/taffarus',
    tier2Intl: 'https://www.patreon.com/c/taffarus',
    pk: '/donate?region=pk',
  },
  onetime: {
    tier1: 'https://www.patreon.com/c/taffarus',
    tier2Intl: 'https://www.patreon.com/c/taffarus',
    pk: '/donate?region=pk',
  },
};

export function resolveSupportCheckoutUrl(
  mode: SupportCheckoutMode,
  tier: SupportPricingTier
): string {
  const bucket = SUPPORT_CHECKOUT_LINKS[mode];
  if (tier.region === 'pk') return bucket.pk;
  return tier.tier === 'tier1' ? bucket.tier1 : bucket.tier2Intl;
}
