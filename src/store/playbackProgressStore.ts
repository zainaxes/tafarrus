/**
 * AUD-PERF-001 — Lightweight, zero-dependency external playback progress store.
 *
 * Isolates high-frequency playback ticks (`positionMillis`, `durationMillis`,
 * `bufferedMillis`, `isBuffering`) out of the root `LawaihContext` so 250ms–1s
 * progress updates ONLY re-render player progress bars, synced lyrics/Mushaf
 * highlighters, and timestamp displays — never Home, Explore, Sidebar, Library,
 * or Search trees.
 */

import { useSyncExternalStore } from 'react';

export interface PlaybackProgressSnapshot {
  positionMillis: number;
  durationMillis: number;
  bufferedMillis: number;
  isBuffering: boolean;
}

const INITIAL_PROGRESS_SNAPSHOT: PlaybackProgressSnapshot = Object.freeze({
  positionMillis: 0,
  durationMillis: 0,
  bufferedMillis: 0,
  isBuffering: false,
});

const SERVER_PROGRESS_SNAPSHOT: PlaybackProgressSnapshot = INITIAL_PROGRESS_SNAPSHOT;

let currentSnapshot: PlaybackProgressSnapshot = INITIAL_PROGRESS_SNAPSHOT;
const listeners = new Set<() => void>();

function normalizeMillis(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function notifyListeners(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Isolate individual subscriber errors so ticks never stall sibling UI
    }
  });
}

export function getSnapshot(): PlaybackProgressSnapshot {
  return currentSnapshot;
}

export function getServerSnapshot(): PlaybackProgressSnapshot {
  return SERVER_PROGRESS_SNAPSHOT;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPlaybackProgress(
  partial: Partial<PlaybackProgressSnapshot>
): void {
  if (!partial || typeof partial !== 'object') return;

  const nextPos =
    partial.positionMillis !== undefined
      ? normalizeMillis(partial.positionMillis, currentSnapshot.positionMillis)
      : currentSnapshot.positionMillis;
  const nextDur =
    partial.durationMillis !== undefined
      ? normalizeMillis(partial.durationMillis, currentSnapshot.durationMillis)
      : currentSnapshot.durationMillis;
  const nextBuf =
    partial.bufferedMillis !== undefined
      ? normalizeMillis(partial.bufferedMillis, currentSnapshot.bufferedMillis)
      : currentSnapshot.bufferedMillis;
  const nextBufFlag =
    partial.isBuffering !== undefined
      ? Boolean(partial.isBuffering)
      : currentSnapshot.isBuffering;

  if (
    Object.is(nextPos, currentSnapshot.positionMillis) &&
    Object.is(nextDur, currentSnapshot.durationMillis) &&
    Object.is(nextBuf, currentSnapshot.bufferedMillis) &&
    Object.is(nextBufFlag, currentSnapshot.isBuffering)
  ) {
    return;
  }

  currentSnapshot = {
    positionMillis: nextPos,
    durationMillis: nextDur,
    bufferedMillis: nextBuf,
    isBuffering: nextBufFlag,
  };
  notifyListeners();
}

export function resetPlaybackProgress(): void {
  if (
    currentSnapshot.positionMillis === 0 &&
    currentSnapshot.durationMillis === 0 &&
    currentSnapshot.bufferedMillis === 0 &&
    currentSnapshot.isBuffering === false
  ) {
    return;
  }
  currentSnapshot = INITIAL_PROGRESS_SNAPSHOT;
  notifyListeners();
}

/**
 * Full high-frequency playback progress snapshot (`positionMillis`,
 * `durationMillis`, `bufferedMillis`, `isBuffering`).
 */
export function usePlaybackProgress(): PlaybackProgressSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function getPositionSecondsSnapshot(): number {
  return Math.floor(currentSnapshot.positionMillis / 1000);
}

function getServerPositionSecondsSnapshot(): number {
  return 0;
}

/**
 * Coarse 1-second playback position hook (`Math.floor(positionMillis / 1000)`).
 * Because `useSyncExternalStore` compares primitives with `Object.is`, displays
 * that only render `mm:ss` will skip intermediate sub-second ticks.
 */
export function usePlaybackPositionSeconds(): number {
  return useSyncExternalStore(
    subscribe,
    getPositionSecondsSnapshot,
    getServerPositionSecondsSnapshot
  );
}

export const playbackProgressStore = {
  getSnapshot,
  getServerSnapshot,
  subscribe,
  setPlaybackProgress,
  resetPlaybackProgress,
};
