import { DEFAULT_SUPPORT_TIER, SupportPricingTier } from './supportConfig';

export const SUPPORT_STORAGE_KEYS = Object.freeze({
  lastShown: 'taffarus_support_last_shown',
  isSupporter: 'taffarus_is_supporter',
  visitDays: 'taffarus_support_days',
  interactions: 'taffarus_support_interactions',
});

export const SUPPORT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 604,800,000 ms (7 full days)
export const SUPPORT_MIN_DAYS = 3;
export const SUPPORT_MIN_INTERACTIONS = 3;
export const SUPPORT_NATURAL_PAUSE_MS = 5000;
export const SUPPORT_SCROLL_THRESHOLD = 0.8;
export const SUPPORT_CONTENT_COMPLETED_EVENT = 'taffarus:content-completed';

const MAX_STORED_DAYS = 30;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getSafeStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // private browsing / blocked storage
  }
  return null;
}

function readJsonArray(storage: StorageLike | null, key: string): string[] {
  if (!storage) return [];
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch (err) {
    console.warn('[supportModal] storage read failed:', key, err);
    return [];
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch (err) {
    console.warn('[supportModal] corrupt stored value:', key, err);
    return [];
  }
}

export function toLocalCalendarDay(timestampMs = Date.now()): string {
  const d = new Date(timestampMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getVisitDays(storage?: StorageLike | null): string[] {
  return readJsonArray(getSafeStorage(storage), SUPPORT_STORAGE_KEYS.visitDays);
}

export function recordSupportVisitDay(
  now = Date.now(),
  storage?: StorageLike | null
): string[] {
  const store = getSafeStorage(storage);
  if (!store) return [];
  const today = toLocalCalendarDay(now);
  const existing = getVisitDays(store);
  if (existing.includes(today)) return existing;
  const next = [...existing, today].slice(-MAX_STORED_DAYS);
  try {
    store.setItem(SUPPORT_STORAGE_KEYS.visitDays, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function getInteractionCount(storage?: StorageLike | null): number {
  const store = getSafeStorage(storage);
  if (!store) return 0;
  try {
    const n = Number.parseInt(store.getItem(SUPPORT_STORAGE_KEYS.interactions) || '0', 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function recordSupportInteraction(storage?: StorageLike | null): number {
  const store = getSafeStorage(storage);
  const next = getInteractionCount(store) + 1;
  if (store) {
    try {
      store.setItem(SUPPORT_STORAGE_KEYS.interactions, String(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

/**
 * Call when a user finishes reading an article/chapter, watching a clip, or listening to a track.
 * Increments the engagement counter and notifies the SupportModal controller to wait for a natural pause.
 */
export function notifySupportContentInteraction(): number {
  const count = recordSupportInteraction();
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(SUPPORT_CONTENT_COMPLETED_EVENT, { detail: { count } }));
  }
  return count;
}

export function hasPassedEngagementGate(storage?: StorageLike | null): boolean {
  const store = getSafeStorage(storage);
  return (
    getVisitDays(store).length >= SUPPORT_MIN_DAYS ||
    getInteractionCount(store) >= SUPPORT_MIN_INTERACTIONS
  );
}

export function getLastShownTimestamp(storage?: StorageLike | null): number {
  const store = getSafeStorage(storage);
  if (!store) return 0;
  try {
    const ts = Number.parseInt(store.getItem(SUPPORT_STORAGE_KEYS.lastShown) || '0', 10);
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

export function isInSupportCooldown(
  now = Date.now(),
  storage?: StorageLike | null
): boolean {
  const last = getLastShownTimestamp(storage);
  if (last <= 0) return false;
  return now - last < SUPPORT_COOLDOWN_MS;
}

export function markSupportModalShown(
  now = Date.now(),
  storage?: StorageLike | null
): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(SUPPORT_STORAGE_KEYS.lastShown, String(now));
  } catch {
    // ignore quota errors
  }
}

export function isSupporterSuppressed(
  hasActiveMembership = false,
  storage?: StorageLike | null
): boolean {
  if (hasActiveMembership) return true;
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(SUPPORT_STORAGE_KEYS.isSupporter) === 'true';
  } catch {
    return false;
  }
}

export function markUserAsSupporter(storage?: StorageLike | null): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(SUPPORT_STORAGE_KEYS.isSupporter, 'true');
  } catch {
    // ignore quota errors
  }
}

export function canShowSupportModal(options: {
  hasActiveMembership?: boolean;
  now?: number;
  storage?: StorageLike | null;
} = {}): boolean {
  const { hasActiveMembership = false, now = Date.now(), storage } = options;
  if (isSupporterSuppressed(hasActiveMembership, storage)) return false;
  if (isInSupportCooldown(now, storage)) return false;
  return hasPassedEngagementGate(storage);
}

function isValidTierPayload(data: unknown): data is SupportPricingTier {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<SupportPricingTier>;
  return (
    (obj.tier === 'tier1' || obj.tier === 'tier2') &&
    typeof obj.onetimePrice === 'string' &&
    typeof obj.monthlyPrice === 'string' &&
    Array.isArray(obj.onetimeOptions) &&
    Array.isArray(obj.monthlyOptions)
  );
}

/**
 * Fetches country-based pricing tier from the Cloudflare Worker (/api/support-tier).
 * Never prompts for GPS or performs fingerprinting; safely falls back to Tier 2 USD.
 */
export async function fetchSupportPricingTier(
  apiOrigin = '',
  timeoutMs = 5000
): Promise<SupportPricingTier> {
  const base = apiOrigin.replace(/\/+$/, '');
  const endpoint = `${base}/api/support-tier`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller?.signal,
    });
    if (!res.ok) return DEFAULT_SUPPORT_TIER;
    const data = await res.json();
    return isValidTierPayload(data) ? data : DEFAULT_SUPPORT_TIER;
  } catch {
    return DEFAULT_SUPPORT_TIER;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
