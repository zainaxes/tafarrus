/**
 * Taffarus Tadabbur — Interactive Daily Tasbeeh / Repeat Counters for Ibadah Azkar
 *
 * Pure deterministic counter persistence keyed by local Fajr day (resets cleanly
 * after local Fajr, default 05:00 local time). Zero network writes, instant offline.
 */

const COUNTERS_STORAGE_KEY = 'taffarus_ibadah_repeat_counters_v1';

interface CounterStorePayload {
  dayKey: string;
  counts: Record<string, number>;
}

/**
 * Computes the logical Ibadah day key (rolls over at local 05:00 / Fajr boundary
 * so night/pre-Fajr Azkar remain aligned with the user's current worship day).
 */
export function getLocalFajrDayKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime());
  if (shifted.getHours() < 5) {
    shifted.setDate(shifted.getDate() - 1);
  }
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, '0');
  const d = String(shifted.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readCounterStore(dayKey: string): CounterStorePayload {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { dayKey, counts: {} };
  }
  try {
    const raw = window.localStorage.getItem(COUNTERS_STORAGE_KEY);
    if (!raw) return { dayKey, counts: {} };
    const parsed = JSON.parse(raw) as CounterStorePayload;
    if (!parsed || parsed.dayKey !== dayKey || !parsed.counts) {
      return { dayKey, counts: {} };
    }
    return parsed;
  } catch {
    return { dayKey, counts: {} };
  }
}

function writeCounterStore(payload: CounterStorePayload): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(COUNTERS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAllIbadahRepeatCounts(dayKey: string = getLocalFajrDayKey()): Record<string, number> {
  return { ...readCounterStore(dayKey).counts };
}

export function incrementIbadahRepeatCount(
  duaId: string,
  target: number,
  dayKey: string = getLocalFajrDayKey()
): Record<string, number> {
  const store = readCounterStore(dayKey);
  const current = store.counts[duaId] ?? 0;
  const next = Math.min(Math.max(1, target), current + 1);
  const updated: CounterStorePayload = {
    dayKey,
    counts: {
      ...store.counts,
      [duaId]: next,
    },
  };
  writeCounterStore(updated);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(next >= target ? [12, 30, 16] : 10);
    }
  } catch {
    // ignore unsupported vibration API
  }
  return updated.counts;
}

export function resetIbadahRepeatCount(
  duaId: string,
  dayKey: string = getLocalFajrDayKey()
): Record<string, number> {
  const store = readCounterStore(dayKey);
  const nextCounts = { ...store.counts };
  delete nextCounts[duaId];
  const updated: CounterStorePayload = {
    dayKey,
    counts: nextCounts,
  };
  writeCounterStore(updated);
  return nextCounts;
}

/**
 * Returns true if the string is predominantly Latin/English (needs `dir="ltr"`
 * + `unicodeBidi: 'isolate'` inside RTL views so trailing `.` doesn't flip left).
 */
export function isLatinScriptText(raw: string | null | undefined): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  const hasArabic = /[\u0600-\u06FF]/.test(s);
  const hasLatin = /[A-Za-z]/.test(s);
  return hasLatin && !hasArabic;
}
