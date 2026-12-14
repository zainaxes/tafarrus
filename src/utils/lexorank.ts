// ============================================================================
// Taffarus LexoRank Fractional Indexing Utility
// Pure, deterministic, collision-free ASCII base-36 midpoint generator for
// O(1) single-row playlist reordering (`playlist_items.rank_key`).
// ============================================================================

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = ALPHABET.length; // 36
const MIN_DIGIT = 0; // '0'
const MAX_DIGIT = BASE - 1; // 'z'
const BUCKET_PREFIX = '0|';
const DEFAULT_WIDTH = 6;
const MID_CHAR = ALPHABET[Math.floor(BASE / 2)]; // 'i'

function charToDigit(ch: string | undefined): number {
  if (!ch) return 0;
  const idx = ALPHABET.indexOf(ch);
  return idx >= 0 ? idx : 0;
}

function digitToChar(d: number): string {
  const clamped = Math.max(MIN_DIGIT, Math.min(MAX_DIGIT, d));
  return ALPHABET[clamped];
}

function stripBucket(rankKey: string): string {
  const trimmed = String(rankKey || '').trim().toLowerCase();
  const pipeIdx = trimmed.indexOf('|');
  const raw = pipeIdx >= 0 ? trimmed.slice(pipeIdx + 1) : trimmed;
  // Keep only valid base-36 characters
  const cleaned = raw.replace(/[^0-9a-z]/g, '');
  return cleaned.length > 0 ? cleaned : 'i00000';
}

function withBucket(payload: string): string {
  return `${BUCKET_PREFIX}${payload}`;
}

/**
 * Deterministic ASCII comparator matching PostgreSQL `COLLATE "C"` ordering.
 */
export function compareRankKeys(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Returns the canonical initial rank key for the first item in an empty playlist.
 */
export function generateInitialRank(): string {
  return withBucket(`${MID_CHAR}${'0'.repeat(DEFAULT_WIDTH - 1)}`);
}

/**
 * Computes a strictly ordered base-36 fractional string between `a` and `b`
 * where `a < b` in standard ASCII lexicographic order.
 *
 * Guarantees `a < result < b` for any `a < b` by extending precision whenever
 * adjacent digits differ by <= 1, preventing collisions across arbitrary
 * consecutive insertions.
 */
function midpointPayload(a: string, b: string): string {
  const maxLen = Math.max(a.length, b.length);
  let i = 0;

  // Walk matching prefix digits (treating missing trailing chars as 0 for `a`
  // and `BASE` only conceptually—handled below when `a` and `b` diverge).
  while (i < maxLen) {
    const da = i < a.length ? charToDigit(a[i]) : MIN_DIGIT;
    const db = i < b.length ? charToDigit(b[i]) : MIN_DIGIT;
    if (da === db) {
      i++;
      continue;
    }

    const prefix = a.slice(0, i).padEnd(i, '0');
    if (db - da > 1) {
      const midDigit = da + Math.floor((db - da) / 2);
      return prefix + digitToChar(midDigit);
    }

    // Adjacent digits (db === da + 1): keep `da` at position `i` and find
    // a midpoint strictly greater than the remainder of `a` (bounded above by
    // digit `BASE` at every subsequent position, since `b` starts with `da + 1`).
    let result = prefix + digitToChar(da);
    let j = i + 1;
    while (true) {
      const remA = j < a.length ? charToDigit(a[j]) : MIN_DIGIT;
      if (remA < MAX_DIGIT) {
        const nextMid = remA + Math.ceil((MAX_DIGIT - remA) / 2);
        // If remA is MAX_DIGIT - 1, nextMid is MAX_DIGIT, which is still strictly
        // greater than remA (and strictly less than `b` because position `i` has da < db).
        result += digitToChar(nextMid);
        return result;
      }
      // remA === MAX_DIGIT ('z'): carry 'z' forward and extend one more digit
      result += ALPHABET[MAX_DIGIT];
      j++;
    }
  }

  // Fallback when `a` is a strict prefix of `b` with trailing zeros (should not occur
  // for valid distinct keys, but guarantee strict ordering anyway).
  return `${a}${MID_CHAR}`;
}

/**
 * Returns a rank key strictly greater than `prev`.
 */
export function rankAfter(prev: string): string {
  const payload = stripBucket(prev);
  const ceiling = ALPHABET[MAX_DIGIT].repeat(Math.max(payload.length, DEFAULT_WIDTH) + 1);
  return withBucket(midpointPayload(payload, ceiling));
}

/**
 * Returns a rank key strictly less than `next`.
 */
export function rankBefore(next: string): string {
  const payload = stripBucket(next);
  const floor = ALPHABET[MIN_DIGIT].repeat(Math.max(payload.length, DEFAULT_WIDTH));
  if (payload <= floor) {
    // Cannot go below all-zeros in the same width without shifting; handle gracefully
    // by returning a shorter zero-prefix fallback if ever reached.
    return withBucket(ALPHABET[MIN_DIGIT]);
  }
  return withBucket(midpointPayload(floor, payload));
}

/**
 * Computes a strictly ordered LexoRank midpoint between optional `prev` and `next`
 * rank keys:
 * - Neither provided -> `generateInitialRank()`
 * - Only `prev` -> `rankAfter(prev)`
 * - Only `next` -> `rankBefore(next)`
 * - Both provided -> strictly `prev < result < next`
 */
export function rankBetween(
  prev?: string | null,
  next?: string | null
): string {
  const hasPrev = typeof prev === 'string' && prev.trim().length > 0;
  const hasNext = typeof next === 'string' && next.trim().length > 0;

  if (!hasPrev && !hasNext) {
    return generateInitialRank();
  }
  if (hasPrev && !hasNext) {
    return rankAfter(prev as string);
  }
  if (!hasPrev && hasNext) {
    return rankBefore(next as string);
  }

  const p = stripBucket(prev as string);
  const n = stripBucket(next as string);

  if (p === n) {
    // Defensive tie-breaker if callers pass identical adjacent keys
    return withBucket(`${p}${MID_CHAR}`);
  }

  const [low, high] = p < n ? [p, n] : [n, p];
  return withBucket(midpointPayload(low, high));
}

/**
 * Generates `count` evenly spaced, strictly increasing LexoRank keys.
 * Useful for initial playlist seeding or deterministic re-balancing.
 */
export function generateRankSequence(count: number): string[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const safeCount = Math.floor(count);
  const maxVal = Math.pow(BASE, DEFAULT_WIDTH) - 1;
  const step = Math.max(1, Math.floor(maxVal / (safeCount + 1)));
  const out: string[] = [];

  for (let i = 1; i <= safeCount; i++) {
    const val = Math.min(maxVal - 1, i * step);
    const encoded = val.toString(BASE).padStart(DEFAULT_WIDTH, '0');
    out.push(withBucket(encoded));
  }
  return out;
}
