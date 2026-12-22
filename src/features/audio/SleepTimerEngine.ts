/**
 * Respectful Sleep Timer Engine — Zero-AI, 8-second Fade + `-30s` Auto-Rewind.
 *
 * - Presets: 10, 15, 30, 45, 60 min, 'end_of_track', null (Off).
 * - Fades volume smoothly over 8 seconds before pausing (never hard-cuts Quran/Naat).
 * - Auto-rewinds -30 seconds (clamped >= 0) so the listener resumes cleanly at the missed ayah/sentence.
 * - Skips fade and rewind when `End of Track` completes naturally.
 * - Restores internal volume AFTER pause so the next Play is never stuck at 0.
 */

import { runSmoothVolumeFadeOut, type ActiveFadeHandle } from './AdhanAudioGuard';

export type SleepTimerOption = 10 | 15 | 30 | 45 | 60 | 'end_of_track' | null;

export const SLEEP_TIMER_PRESETS: ReadonlyArray<{ label: string; value: SleepTimerOption }> = [
  { label: '10 min', value: 10 },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '60 min', value: 60 },
  { label: 'End of Track', value: 'end_of_track' },
  { label: 'Off', value: null },
];

export const SLEEP_FADE_DURATION_MS = 8000;
export const SLEEP_AUTO_REWIND_SEC = 30;

export function computeSafeResumeSec(
  pausedAtSec: number,
  reason: 'timer' | 'end_of_track'
): number {
  const safePos = Math.max(0, Number.isFinite(pausedAtSec) ? pausedAtSec : 0);
  if (reason === 'end_of_track') return Math.round(safePos);
  return Math.max(0, Math.round(safePos - SLEEP_AUTO_REWIND_SEC));
}

export function formatSleepCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface SleepTimerSnapshot {
  endsAt: number | null;
  endOfTrack: boolean;
  isFading: boolean;
  remainingMs: number;
}

export interface SleepExpireCallbacks {
  getVolume: () => number;
  getPositionSec: () => number;
  setVolume: (vol: number) => void;
  restoreVolume: (vol: number) => void;
  seekToSec: (sec: number) => void | Promise<void>;
  pausePlayback: () => void | Promise<void>;
  persistResumeSec: (safeResumeSec: number) => void | Promise<void>;
  onStateChange?: (snap: SleepTimerSnapshot) => void;
  fadeDurationMs?: number;
}

export class SleepTimerEngine {
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private endsAt: number | null = null;
  private endOfTrack = false;
  private activeFade: ActiveFadeHandle | null = null;
  private callbacks: SleepExpireCallbacks | null = null;

  public bind(callbacks: SleepExpireCallbacks): void {
    this.callbacks = callbacks;
  }

  public getSnapshot(nowMs = Date.now()): SleepTimerSnapshot {
    const remainingMs = this.endsAt ? Math.max(0, this.endsAt - nowMs) : 0;
    return {
      endsAt: this.endsAt,
      endOfTrack: this.endOfTrack,
      isFading: this.activeFade !== null,
      remainingMs,
    };
  }

  public cancel(): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    if (this.activeFade !== null) {
      const h = this.activeFade;
      this.activeFade = null;
      h.cancel();
    }
    this.endsAt = null;
    this.endOfTrack = false;
    this.callbacks?.onStateChange?.(this.getSnapshot());
  }

  /**
   * Arms sleep timer for `durationMs` milliseconds (or `end_of_track`, or `null` to turn off).
   * Accepting exact milliseconds allows deterministic testing without fake minutes.
   */
  public armDurationMs(durationMs: number | 'end_of_track' | null, customFadeMs?: number): void {
    this.cancel();
    if (durationMs === null) return;
    if (durationMs === 'end_of_track') {
      this.endOfTrack = true;
      this.callbacks?.onStateChange?.(this.getSnapshot());
      return;
    }
    const safeMs = Math.max(0, durationMs);
    const fadeMs = Math.min(safeMs, customFadeMs ?? this.callbacks?.fadeDurationMs ?? SLEEP_FADE_DURATION_MS);
    this.endsAt = Date.now() + safeMs;
    this.callbacks?.onStateChange?.(this.getSnapshot());

    // Begin smooth 8s fade right before expiry so audio hits 0 exactly at endsAt
    const leadDelayMs = Math.max(0, safeMs - fadeMs);
    this.timeoutId = setTimeout(() => {
      this.timeoutId = null;
      void this.beginFadeAndExpire(fadeMs);
    }, leadDelayMs);
  }

  public armMinutes(option: SleepTimerOption): void {
    if (option === null) {
      this.armDurationMs(null);
      return;
    }
    if (option === 'end_of_track') {
      this.armDurationMs('end_of_track');
      return;
    }
    this.armDurationMs(option * 60 * 1000);
  }

  /**
   * Called by MediaEngine when a track completes naturally.
   * Returns true if Sleep Timer consumed the track end (should stop instead of advancing queue).
   */
  public handleNaturalTrackEnd(): boolean {
    if (!this.endOfTrack) return false;
    this.endOfTrack = false;
    this.endsAt = null;
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    // Natural end of track -> NO fade and NO -30s rewind
    this.callbacks?.onStateChange?.(this.getSnapshot());
    return true;
  }

  private async beginFadeAndExpire(fadeMs: number): Promise<void> {
    const cb = this.callbacks;
    if (!cb) {
      this.endsAt = null;
      return;
    }
    const startVol = cb.getVolume();
    const handle = runSmoothVolumeFadeOut({
      fromVolume: startVol,
      durationMs: fadeMs,
      setVolume: cb.setVolume,
      restoreVolume: cb.restoreVolume,
      onPause: async () => {
        const pausedAtSec = cb.getPositionSec();
        const safeResumeSec = computeSafeResumeSec(pausedAtSec, 'timer');
        await cb.pausePlayback();
        await cb.seekToSec(safeResumeSec);
        await cb.persistResumeSec(safeResumeSec);
      },
    });
    this.activeFade = handle;
    cb.onStateChange?.(this.getSnapshot());

    const done = await handle.promise;
    if (this.activeFade === handle) {
      this.activeFade = null;
    }
    if (done) {
      this.endsAt = null;
      this.endOfTrack = false;
    }
    cb.onStateChange?.(this.getSnapshot());
  }
}

export const sleepTimerEngine = new SleepTimerEngine();
