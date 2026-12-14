/**
 * Pure constants and DOM/audio utilities extracted from TadabburQuranReader.tsx.
 */

import type { TadabburColorScheme } from '../tadabburState';

export interface TadabburQuranReaderProps {
  theme: TadabburColorScheme;
  basePath?: string;
  packBaseUrl?: string;
  initialSurah?: number;
  initialAyah?: number;
  initialPage?: number;
  fromReminder?: boolean;
  fromIdentify?: boolean;
  onPauseHostAudio?: () => Promise<void> | void;
  onOpenIdentify?: () => void;
}

export const ARABIC_FONT = "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif";
export const URDU_FONT = "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif";
export const SANS_FONT = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";

export const LONG_PRESS_MS = 350;
export const TOUCH_MOVE_SLOP_PX = 8;
export const MOUSE_DRAG_THRESHOLD_PX = 6;
export const DOUBLE_CLICK_WINDOW_MS = 260;
export const CURSOR_PERSIST_THROTTLE_MS = 1000;

/**
 * Smooth volume ramp helper (works across all CORS media streams without WebAudio tainting).
 */
export function rampAudioVolume(
  audio: HTMLAudioElement,
  fromVol: number,
  toVol: number,
  durationMs: number,
  onDone?: () => void
): () => void {
  const start = performance.now();
  let rafId: number | null = null;
  let cancelled = false;
  try {
    audio.volume = Math.max(0, Math.min(1, fromVol));
  } catch {
    // ignore readonly volume on Safari
  }
  const step = (now: number) => {
    if (cancelled) return;
    const t = durationMs <= 0 ? 1 : Math.min(1, (now - start) / durationMs);
    try {
      audio.volume = Math.max(0, Math.min(1, fromVol + (toVol - fromVol) * t));
    } catch {
      // ignore
    }
    if (t < 1) {
      rafId = requestAnimationFrame(step);
    } else {
      onDone?.();
    }
  };
  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}

export function findFlatIndexFromPoint(clientX: number, clientY: number): number | null {
  if (typeof document === 'undefined') return null;
  const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  const wordEl = el?.closest?.('[data-flat-idx]') as HTMLElement | null;
  if (!wordEl) return null;
  const raw = wordEl.getAttribute('data-flat-idx');
  if (raw === null) return null;
  const idx = Number.parseInt(raw, 10);
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}
