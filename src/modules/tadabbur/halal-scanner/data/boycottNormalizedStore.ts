import rawDataset from './boycottNormalized.json';

export interface NormalizedBoycottParent {
  id: string;
  name: string;
  hq: string;
  tier: number;
  link_type: string;
  reason: string;
  source_url: string;
}

export interface NormalizedBoycottBrand {
  id: string;
  name: string;
  parent_id: string;
  logo_url: string;
  alternatives_pk: string[];
  alternatives_intl: string[];
  tier: number;
  is_famous: boolean;
}

export interface GtinCacheEntry {
  brand_id: string;
  name: string;
  prefix?: boolean;
}

export interface NormalizedBoycottDataset {
  version: string;
  parents: Record<string, NormalizedBoycottParent>;
  brands: NormalizedBoycottBrand[];
  gtin_cache: Record<string, GtinCacheEntry>;
}

const GTIN_LOCAL_KEY = 'taffarus_gtin_cache_v1';
const ETAG_KEY = 'taffarus_boycott_etag_v1';
const LAST_SYNC_KEY = 'taffarus_boycott_sync_ts_v1';
const WEEKLY_MS = 7 * 24 * 60 * 60 * 1000;
const TFP_REMOTE_URL =
  'https://raw.githubusercontent.com/TechForPalestine/boycott-israeli-consumer-goods-dataset/main/output/json/data.json';

const BUNDLED_DATASET = rawDataset as NormalizedBoycottDataset;

function normalizeMatchToken(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSlug(s: string): string {
  return normalizeMatchToken(s).replace(/\s+/g, '');
}

export function getNormalizedBoycottDataset(): NormalizedBoycottDataset {
  return BUNDLED_DATASET;
}

export function getParentReason(parentId: string): string {
  return BUNDLED_DATASET.parents[parentId]?.reason || '';
}

function loadLocalGtinCache(): Record<string, GtinCacheEntry> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(GTIN_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function cacheBarcodeMapping(barcode: string, brandId: string, name: string): void {
  const digits = String(barcode || '').replace(/\D+/g, '');
  if (digits.length < 8) return;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const current = loadLocalGtinCache();
    current[digits] = { brand_id: brandId, name, prefix: false };
    window.localStorage.setItem(GTIN_LOCAL_KEY, JSON.stringify(current));
  } catch {
    // Quota or private mode — fail silently
  }
}

export interface NormalizedBoycottMatch {
  brand: NormalizedBoycottBrand;
  reason: string;
  isIsraeli729?: boolean;
}

export function findNormalizedBrandById(id?: string | null): NormalizedBoycottBrand | null {
  if (!id) return null;
  const exact = BUNDLED_DATASET.brands.find((b) => b.id === id);
  if (exact) return exact;
  const norm = normalizeSlug(id);
  return (
    BUNDLED_DATASET.brands.find(
      (b) => normalizeSlug(b.id) === norm || normalizeSlug(b.name) === norm
    ) || null
  );
}

export function findNormalizedBrandForMatch(input: {
  barcode?: string | null;
  brand?: string | null;
  productName?: string | null;
}): NormalizedBoycottMatch | null {
  const digits = String(input.barcode || '').replace(/\D+/g, '');

  // Layer 1: Exact barcode or GS1 prefix check from local gtin_cache (100% offline)
  if (digits.length >= 8) {
    if (digits.startsWith('729')) {
      return {
        brand: {
          id: 'gs1-729',
          name: input.brand?.trim() || 'GS1 Israel (729)',
          parent_id: 'gs1-729',
          logo_url: '',
          alternatives_pk: [],
          alternatives_intl: [],
          tier: 1,
          is_famous: true,
        },
        reason: 'Barcode prefix 729 is registered to Israel (GS1 Israel).',
        isIsraeli729: true,
      };
    }

    const mergedCache: Record<string, GtinCacheEntry> = {
      ...BUNDLED_DATASET.gtin_cache,
      ...loadLocalGtinCache(),
    };
    const exact = mergedCache[digits];
    if (exact?.brand_id) {
      const b = findNormalizedBrandById(exact.brand_id);
      if (b) {
        return { brand: b, reason: getParentReason(b.parent_id) };
      }
    }
    for (const prefixLen of [7, 6, 5, 4]) {
      if (digits.length >= prefixLen) {
        const hit = mergedCache[digits.slice(0, prefixLen)];
        if (hit?.prefix && hit.brand_id) {
          const b = findNormalizedBrandById(hit.brand_id);
          if (b) {
            return { brand: b, reason: getParentReason(b.parent_id) };
          }
        }
      }
    }
  }

  // Layer 2: Match brand / product name against all 861 normalized offline brands
  const hayRaw = [input.brand || '', input.productName || ''].filter(Boolean).join(' ');
  const haySpace = normalizeMatchToken(hayRaw);
  const haySlug = normalizeSlug(hayRaw);
  if (!haySpace) return null;

  for (const b of BUNDLED_DATASET.brands) {
    const bSpace = normalizeMatchToken(b.name);
    const bSlug = normalizeSlug(b.name);
    if (!bSlug || bSlug.length < 2) continue;

    let hit = false;
    if (bSlug.length <= 3) {
      const re = new RegExp(`(?:^|\\s)${bSpace.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`, 'i');
      hit = re.test(haySpace);
    } else {
      hit = haySpace.includes(bSpace) || haySlug.includes(bSlug);
    }

    if (hit) {
      // Cache newly matched barcode silently for instant future offline lookup
      if (digits.length >= 8) {
        cacheBarcodeMapping(digits, b.id, b.name);
      }
      return {
        brand: b,
        reason: getParentReason(b.parent_id),
      };
    }
  }

  return null;
}

/**
 * Silent weekly background HTTP ETag check against the canonical TechForPalestine dataset.
 * Never shows popups or interrupts the user; works 100% silently when online.
 */
export async function checkWeeklyBoycottSync(): Promise<void> {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    const lastTs = Number(window.localStorage.getItem(LAST_SYNC_KEY) || '0');
    if (lastTs > 0 && Date.now() - lastTs < WEEKLY_MS) return;

    const prevEtag = window.localStorage.getItem(ETAG_KEY) || '';
    const res = await fetch(TFP_REMOTE_URL, {
      method: 'HEAD',
      headers: prevEtag ? { 'If-None-Match': prevEtag } : undefined,
    });
    window.localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
    const nextEtag = res.headers?.get('etag');
    if (nextEtag) {
      window.localStorage.setItem(ETAG_KEY, nextEtag);
    }
  } catch {
    // Silent background check — never interrupt user
  }
}
