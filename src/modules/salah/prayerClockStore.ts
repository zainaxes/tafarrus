/**
 * Single Shared Minute-Aligned Prayer Countdown Clock Store.
 *
 * Drives BOTH the `/tadabbur` Salah Tools summary card AND the open Salah Tools drawer
 * via `useSyncExternalStore`, ticking cleanly on the exact minute boundary so there is
 * guaranteed 0-minute discrepancy between card and drawer.
 */

import { useSyncExternalStore } from 'react';

const MINUTE_MS = 60_000;

function floorToMinute(ms: number): number {
  return Math.floor(ms / MINUTE_MS) * MINUTE_MS;
}

const listeners = new Set<() => void>();
let currentMinuteMs: number = floorToMinute(Date.now());
let timerId: ReturnType<typeof setTimeout> | null = null;
let domBound = false;

function emitIfChanged(force = false): void {
  const next = floorToMinute(Date.now());
  if (force || next !== currentMinuteMs) {
    currentMinuteMs = next;
    listeners.forEach((cb) => cb());
  }
}

function scheduleNextMinuteTick(): void {
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
  if (listeners.size === 0) return;
  const delay = MINUTE_MS - (Date.now() % MINUTE_MS) + 25;
  timerId = setTimeout(() => {
    timerId = null;
    emitIfChanged(false);
    scheduleNextMinuteTick();
  }, Math.max(25, delay));
}

function handleVisibilityOrFocus(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  emitIfChanged(false);
  scheduleNextMinuteTick();
}

function bindDomListeners(): void {
  if (domBound || typeof window === 'undefined') return;
  domBound = true;
  window.addEventListener('focus', handleVisibilityOrFocus);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);
}

function unbindDomListeners(): void {
  if (!domBound || typeof window === 'undefined') return;
  domBound = false;
  window.removeEventListener('focus', handleVisibilityOrFocus);
  document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
}

export function subscribePrayerClock(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    emitIfChanged(false);
    bindDomListeners();
    scheduleNextMinuteTick();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      unbindDomListeners();
    }
  };
}

export function getPrayerClockMinuteMs(): number {
  const nowMin = floorToMinute(Date.now());
  if (listeners.size === 0 && nowMin !== currentMinuteMs) {
    currentMinuteMs = nowMin;
  }
  return currentMinuteMs;
}

export function getServerPrayerClockMinuteMs(): number {
  return currentMinuteMs;
}

export function usePrayerMinuteClock(): number {
  return useSyncExternalStore(
    subscribePrayerClock,
    getPrayerClockMinuteMs,
    getServerPrayerClockMinuteMs
  );
}

/**
 * Shared countdown formatter used by both `/tadabbur` Salah Tools card and SalahScreen.
 * Uses identical minute-difference math so card and drawer never disagree.
 */
export function formatSharedPrayerCountdown(
  nextPrayerTime: Date,
  nowMs: number,
  language: string = 'en',
  formatNumber: (n: number | string) => string = (n) => String(n)
): { totalMinutes: number; hours: number; minutes: number; text: string } {
  const diffMin = Math.max(
    1,
    Math.ceil((nextPrayerTime.getTime() - nowMs) / MINUTE_MS)
  );
  const hours = Math.floor(diffMin / 60);
  const minutes = diffMin % 60;

  if (language === 'ur') {
    const parts = [
      hours > 0 ? `${formatNumber(hours)} گھنٹے` : '',
      minutes > 0 || hours === 0 ? `${formatNumber(minutes)} منٹ` : '',
    ].filter(Boolean);
    return { totalMinutes: diffMin, hours, minutes, text: parts.join(' ') };
  }
  if (language === 'ar') {
    const parts = [
      hours > 0 ? `${formatNumber(hours)} س` : '',
      minutes > 0 || hours === 0 ? `${formatNumber(minutes)} د` : '',
    ].filter(Boolean);
    return { totalMinutes: diffMin, hours, minutes, text: parts.join(' ') };
  }
  const parts = [
    hours > 0 ? `${hours}h` : '',
    minutes > 0 || hours === 0 ? `${minutes}m` : '',
  ].filter(Boolean);
  return { totalMinutes: diffMin, hours, minutes, text: parts.join(' ') };
}
