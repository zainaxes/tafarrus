/**
 * Smooth Volume Fade & Auto-Pause on Local Adhan Guard.
 *
 * - Pure TypeScript (zero react-native imports so `bun test` executes cleanly).
 * - Smooth 6-second ramp down on Adhan using `requestAnimationFrame` on Web/Tauri
 *   (or interval/step-down fallback on native / headless environments).
 * - Restores internal volume AFTER pausing so subsequent manual Play is never muted.
 * - Cancels any pending Sleep Timer before pausing (no double-rewind).
 * - NEVER auto-resumes after Adhan.
 */

import type { PrayerKey } from '../notifications/types';

export const ADHAN_FADE_DURATION_MS = 6000;
export const AUTO_PAUSE_ADHAN_STORAGE_KEY = 'taffarus_auto_pause_adhan_v1';

const PRAYER_LABELS: Record<PrayerKey, string> = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

export interface FadeOutOptions {
  fromVolume: number;
  durationMs: number;
  setVolume: (nextVol: number) => void;
  onPause: () => void | Promise<void>;
  restoreVolume: (targetVol: number) => void;
  onTick?: (currentVol: number, progress: number) => void;
  stepIntervalMs?: number;
}

export interface ActiveFadeHandle {
  cancel: () => void;
  promise: Promise<boolean>; // true = completed fade & paused, false = cancelled
}

/**
 * Deterministic volume ramp helper shared by AdhanAudioGuard (6s) and SleepTimerEngine (8s).
 */
export function runSmoothVolumeFadeOut(options: FadeOutOptions): ActiveFadeHandle {
  const {
    fromVolume,
    durationMs,
    setVolume,
    onPause,
    restoreVolume,
    onTick,
    stepIntervalMs = 50,
  } = options;

  const safeStartVol = Math.max(0, Math.min(1, Number.isFinite(fromVolume) ? fromVolume : 1));
  const safeDurationMs = Math.max(0, durationMs);

  let cancelled = false;
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let resolvePromise!: (done: boolean) => void;

  const promise = new Promise<boolean>((resolve) => {
    resolvePromise = resolve;
  });

  const cleanup = () => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const finishPauseAndRestore = async () => {
    if (cancelled) {
      resolvePromise(false);
      return;
    }
    setVolume(0);
    onTick?.(0, 1);
    try {
      await onPause();
    } finally {
      // Restore internal target volume so next manual Play starts cleanly at user volume
      restoreVolume(safeStartVol);
    }
    resolvePromise(true);
  };

  if (safeDurationMs === 0 || safeStartVol <= 0.001) {
    void finishPauseAndRestore();
    return {
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        cleanup();
        restoreVolume(safeStartVol);
        resolvePromise(false);
      },
      promise,
    };
  }

  const startMs = Date.now();
  const useRaf =
    typeof window !== 'undefined' &&
    typeof requestAnimationFrame === 'function' &&
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible';

  const step = () => {
    if (cancelled) {
      resolvePromise(false);
      return;
    }
    const elapsed = Date.now() - startMs;
    const progress = Math.min(1, elapsed / safeDurationMs);
    // Gentle ease-out curve feels natural to the ear
    const factor = 1 - progress;
    const nextVol = Math.max(0, safeStartVol * factor * factor);
    setVolume(nextVol);
    onTick?.(nextVol, progress);

    if (progress >= 1) {
      cleanup();
      void finishPauseAndRestore();
      return;
    }

    if (useRaf) {
      rafId = requestAnimationFrame(step);
    } else {
      timerId = setTimeout(step, stepIntervalMs);
    }
  };

  if (useRaf) {
    rafId = requestAnimationFrame(step);
  } else {
    timerId = setTimeout(step, stepIntervalMs);
  }

  return {
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      cleanup();
      restoreVolume(safeStartVol);
      resolvePromise(false);
    },
    promise,
  };
}

export interface AdhanWindowMatch {
  prayer: PrayerKey;
  label: string;
  adhanTime: Date;
  minuteKey: string;
}

export function formatAdhanPausedToast(prayer: PrayerKey): string {
  return `Paused for ${PRAYER_LABELS[prayer] || prayer} Adhan`;
}

export function readAutoPauseOnAdhanPref(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(AUTO_PAUSE_ADHAN_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function writeAutoPauseOnAdhanPref(enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(AUTO_PAUSE_ADHAN_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore quota errors
  }
}

export function buildAdhanMinuteKey(prayer: PrayerKey, adhanTime: Date): string {
  const isoDay = adhanTime.toISOString().slice(0, 10);
  const h = String(adhanTime.getHours()).padStart(2, '0');
  const m = String(adhanTime.getMinutes()).padStart(2, '0');
  return `${isoDay}-${h}:${m}-${prayer}`;
}

/**
 * Checks whether `now` has arrived within the 90-second window starting at an enabled Adhan time.
 */
export function matchDueAdhan(
  now: Date,
  prayerTimes: Partial<Record<PrayerKey, Date>>,
  windowMs = 90_000
): AdhanWindowMatch | null {
  const nowMs = now.getTime();
  const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  for (const prayer of keys) {
    const t = prayerTimes[prayer];
    if (!(t instanceof Date) || Number.isNaN(t.getTime())) continue;
    const delta = nowMs - t.getTime();
    if (delta >= 0 && delta <= windowMs) {
      return {
        prayer,
        label: PRAYER_LABELS[prayer],
        adhanTime: t,
        minuteKey: buildAdhanMinuteKey(prayer, t),
      };
    }
  }
  return null;
}

/**
 * Computes the next upcoming Adhan time strictly after `now`.
 */
export function findNextUpcomingAdhan(
  now: Date,
  todayTimes: Partial<Record<PrayerKey, Date>>,
  tomorrowFajr?: Date | null
): { prayer: PrayerKey; label: string; adhanTime: Date } | null {
  const nowMs = now.getTime();
  const keys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  for (const prayer of keys) {
    const t = todayTimes[prayer];
    if (t instanceof Date && !Number.isNaN(t.getTime()) && t.getTime() > nowMs) {
      return { prayer, label: PRAYER_LABELS[prayer], adhanTime: t };
    }
  }
  if (tomorrowFajr instanceof Date && !Number.isNaN(tomorrowFajr.getTime()) && tomorrowFajr.getTime() > nowMs) {
    return { prayer: 'fajr', label: PRAYER_LABELS.fajr, adhanTime: tomorrowFajr };
  }
  return null;
}

type ToastListener = (message: string) => void;
type PrefListener = (enabled: boolean) => void;

export class AdhanAudioGuard {
  private enabled: boolean;
  private lastPausedKey: string | null = null;
  private activeFade: ActiveFadeHandle | null = null;
  private toastListeners = new Set<ToastListener>();
  private prefListeners = new Set<PrefListener>();

  constructor(initialEnabled?: boolean) {
    this.enabled = typeof initialEnabled === 'boolean' ? initialEnabled : readAutoPauseOnAdhanPref();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = Boolean(next);
    writeAutoPauseOnAdhanPref(this.enabled);
    if (!this.enabled) {
      this.cancelActiveFade();
    }
    this.prefListeners.forEach((fn) => fn(this.enabled));
  }

  public subscribePref(listener: PrefListener): () => void {
    this.prefListeners.add(listener);
    listener(this.enabled);
    return () => {
      this.prefListeners.delete(listener);
    };
  }

  public subscribeToast(listener: ToastListener): () => void {
    this.toastListeners.add(listener);
    return () => {
      this.toastListeners.delete(listener);
    };
  }

  public isFading(): boolean {
    return this.activeFade !== null;
  }

  public cancelActiveFade(): void {
    if (this.activeFade) {
      const handle = this.activeFade;
      this.activeFade = null;
      handle.cancel();
    }
  }

  /**
   * Executes the respectful 6-second Adhan pause once per prayer minute key.
   * Cancels any active Sleep Timer first so there is never a double-rewind.
   */
  public triggerAdhanPause(args: {
    match: AdhanWindowMatch;
    isPlaying: boolean;
    fromVolume: number;
    durationMs?: number;
    cancelSleepTimer: () => void;
    setVolume: (vol: number) => void;
    pausePlayback: () => void | Promise<void>;
    restoreVolume: (vol: number) => void;
  }): ActiveFadeHandle | null {
    if (!this.enabled || !args.isPlaying) return null;
    if (this.lastPausedKey === args.match.minuteKey || this.activeFade) return null;

    this.lastPausedKey = args.match.minuteKey;
    // Cancel pending Sleep Timer immediately so it won't also rewind -30s later
    args.cancelSleepTimer();

    const handle = runSmoothVolumeFadeOut({
      fromVolume: args.fromVolume,
      durationMs: args.durationMs ?? ADHAN_FADE_DURATION_MS,
      setVolume: args.setVolume,
      onPause: args.pausePlayback,
      restoreVolume: args.restoreVolume,
    });
    this.activeFade = handle;

    void handle.promise.then((completed) => {
      if (this.activeFade === handle) {
        this.activeFade = null;
      }
      if (completed) {
        const msg = formatAdhanPausedToast(args.match.prayer);
        this.toastListeners.forEach((fn) => fn(msg));
      }
    });

    return handle;
  }

  public resetLastPausedKey(): void {
    this.lastPausedKey = null;
  }
}

export const adhanAudioGuard = new AdhanAudioGuard();
