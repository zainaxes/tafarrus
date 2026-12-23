export const DAROOD_GOAL = 1_000_000_000;
export const DAROOD_DAILY_LIMIT = 33;

const FALLBACK_COUNTRY_NAMES: Record<string, string> = {
  PK: 'Pakistan',
  IN: 'India',
  BD: 'Bangladesh',
  ID: 'Indonesia',
  MY: 'Malaysia',
  TR: 'Turkey',
  SA: 'Saudi Arabia',
  AE: 'United Arab Emirates',
  QA: 'Qatar',
  KW: 'Kuwait',
  OM: 'Oman',
  BH: 'Bahrain',
  JO: 'Jordan',
  IQ: 'Iraq',
  SY: 'Syria',
  PS: 'Palestine',
  LB: 'Lebanon',
  YE: 'Yemen',
  EG: 'Egypt',
  MA: 'Morocco',
  DZ: 'Algeria',
  TN: 'Tunisia',
  LY: 'Libya',
  SD: 'Sudan',
  SO: 'Somalia',
  NG: 'Nigeria',
  GH: 'Ghana',
  SN: 'Senegal',
  KE: 'Kenya',
  TZ: 'Tanzania',
  ZA: 'South Africa',
  ET: 'Ethiopia',
  IR: 'Iran',
  AF: 'Afghanistan',
  UZ: 'Uzbekistan',
  KZ: 'Kazakhstan',
  AZ: 'Azerbaijan',
  TJ: 'Tajikistan',
  KG: 'Kyrgyzstan',
  TM: 'Turkmenistan',
  BA: 'Bosnia & Herzegovina',
  AL: 'Albania',
  LK: 'Sri Lanka',
  MV: 'Maldives',
  SG: 'Singapore',
  BN: 'Brunei',
  PH: 'Philippines',
  TH: 'Thailand',
  CN: 'China',
  JP: 'Japan',
  GB: 'United Kingdom',
  US: 'United States',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  BE: 'Belgium',
  IT: 'Italy',
  ES: 'Spain',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  CH: 'Switzerland',
  AT: 'Austria',
  RU: 'Russia',
  UA: 'Ukraine',
  BR: 'Brazil',
};

let regionDisplayNames: Intl.DisplayNames | null = null;
try {
  if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
    regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
  }
} catch {
  regionDisplayNames = null;
}

/**
 * Always resolves a human-readable country name — never returns raw ISO-2 codes like "PK" or "IN".
 */
export function getCountryName(rawCode: string): string {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code || code === 'XX') return 'Other Regions';
  if (FALLBACK_COUNTRY_NAMES[code]) return FALLBACK_COUNTRY_NAMES[code];
  if (regionDisplayNames) {
    try {
      const resolved = regionDisplayNames.of(code);
      if (resolved && resolved.toUpperCase() !== code) return resolved;
    } catch {
      // ignore invalid region codes
    }
  }
  return 'Other Regions';
}

export function getPktDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Date(date.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
  }
}

export function formatCompactDarood(value: number): string {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  if (n >= 1_000_000_000) {
    const b = n / 1_000_000_000;
    return `${b >= 10 ? b.toFixed(1) : b.toFixed(2).replace(/\.00$/, '')}B`;
  }
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m >= 100 ? Math.round(m) : m >= 10 ? m.toFixed(1).replace(/\.0$/, '') : m.toFixed(2).replace(/0$/, '').replace(/\.$/, '')}M`;
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return `${k >= 100 ? Math.round(k) : k >= 10 ? k.toFixed(1).replace(/\.0$/, '') : k.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return n.toLocaleString('en-US');
}

export function formatExactDarood(value: number): string {
  return Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('en-US');
}
