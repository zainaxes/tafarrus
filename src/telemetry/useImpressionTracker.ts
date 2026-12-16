/**
 * Taffarus Phase 3 — Viewport Impression Observer (>=50% for >=1000ms) & Click Attribution
 *
 * Guarantees:
 *  - Shared singleton IntersectionObserver (`threshold: 0.5`).
 *  - Emits ONE impression per browsing session per `(track_id, traffic_source)` ONLY after
 *    remaining >=50% visible for >=1000ms while `document.visibilityState === 'visible'`.
 *  - Fast scrolling past cards cancels timers and emits 0 impressions.
 *  - Clicking a tracked card emits a `click` event with the exact same `traffic_source`
 *    and stores deterministic launch attribution for `playback_start`.
 */

import { useCallback, useEffect, useRef } from 'react';
import type { TrafficSource } from '../../shared/telemetry';
import { detectAppSurface, readDualLanguages } from './identity';
import { TelemetryBatcher, telemetryBatcher } from './telemetryBatcher';

export const IMPRESSION_DWELL_MS = 1_000;
export const IMPRESSION_VISIBILITY_THRESHOLD = 0.5;

interface ObservedCardMeta {
  trackId: string;
  trafficSource: TrafficSource;
  dwellTimer: ReturnType<typeof setTimeout> | null;
}

export class ImpressionTrackerEngine {
  private readonly batcher: TelemetryBatcher;
  private readonly dwellMs: number;
  private readonly isDocumentVisibleFn: () => boolean;

  private readonly emittedKeys = new Set<string>();
  private readonly observedElements = new Map<Element, ObservedCardMeta>();
  private readonly pendingLaunchAttribution = new Map<
    string,
    { trafficSource: TrafficSource; clickedAt: number }
  >();
  private observer: IntersectionObserver | null = null;
  private visibilityBound = false;

  constructor(opts: {
    batcher?: TelemetryBatcher;
    dwellMs?: number;
    isDocumentVisible?: () => boolean;
  } = {}) {
    this.batcher = opts.batcher ?? telemetryBatcher;
    this.dwellMs = opts.dwellMs ?? IMPRESSION_DWELL_MS;
    this.isDocumentVisibleFn =
      opts.isDocumentVisible ??
      (() => (typeof document === 'undefined' ? true : document.visibilityState === 'visible'));
  }

  private ensureObserver(): IntersectionObserver | null {
    if (this.observer) return this.observer;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return null;
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          this.handleIntersectionChange(
            entry.target,
            entry.isIntersecting && entry.intersectionRatio >= IMPRESSION_VISIBILITY_THRESHOLD
          );
        }
      },
      { threshold: [IMPRESSION_VISIBILITY_THRESHOLD] }
    );

    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') {
          this.cancelAllPendingTimers();
        }
      });
    }

    return this.observer;
  }

  private cancelAllPendingTimers(): void {
    for (const meta of this.observedElements.values()) {
      if (meta.dwellTimer !== null) {
        clearTimeout(meta.dwellTimer);
        meta.dwellTimer = null;
      }
    }
  }

  observeElement(el: Element, trackId: string, trafficSource: TrafficSource): () => void {
    const cleanId = String(trackId || '').trim();
    if (!el || !cleanId) return () => {};

    const meta: ObservedCardMeta = {
      trackId: cleanId,
      trafficSource,
      dwellTimer: null,
    };
    this.observedElements.set(el, meta);
    const obs = this.ensureObserver();
    obs?.observe(el);

    return () => {
      const existing = this.observedElements.get(el);
      if (existing?.dwellTimer !== null && existing?.dwellTimer !== undefined) {
        clearTimeout(existing.dwellTimer);
      }
      this.observedElements.delete(el);
      this.observer?.unobserve(el);
    };
  }

  /**
   * Exposed for both IntersectionObserver callback and deterministic unit tests.
   */
  handleIntersectionChange(el: Element, isQualifyingVisible: boolean): void {
    const meta = this.observedElements.get(el);
    if (!meta) return;

    const dedupeKey = `${meta.trackId}::${meta.trafficSource}`;
    if (this.emittedKeys.has(dedupeKey)) {
      if (meta.dwellTimer !== null) {
        clearTimeout(meta.dwellTimer);
        meta.dwellTimer = null;
      }
      return;
    }

    if (!isQualifyingVisible || !this.isDocumentVisibleFn()) {
      if (meta.dwellTimer !== null) {
        clearTimeout(meta.dwellTimer);
        meta.dwellTimer = null;
      }
      return;
    }

    if (meta.dwellTimer !== null) return;

    meta.dwellTimer = setTimeout(() => {
      meta.dwellTimer = null;
      if (!this.observedElements.has(el)) return;
      if (!this.isDocumentVisibleFn()) return;
      if (this.emittedKeys.has(dedupeKey)) return;

      this.emittedKeys.add(dedupeKey);
      const { appLanguage, contentLanguage } = readDualLanguages();
      this.batcher.enqueue({
        event_type: 'impression',
        track_id: meta.trackId,
        traffic_source: meta.trafficSource,
        app_surface: detectAppSurface(),
        app_language: appLanguage,
        content_language: contentLanguage,
      });
    }, this.dwellMs);
  }

  recordCardClick(trackId: string, trafficSource: TrafficSource): void {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return;

    this.pendingLaunchAttribution.set(cleanId, {
      trafficSource,
      clickedAt: Date.now(),
    });

    const { appLanguage, contentLanguage } = readDualLanguages();
    this.batcher.enqueue({
      event_type: 'click',
      track_id: cleanId,
      traffic_source: trafficSource,
      app_surface: detectAppSurface(),
      app_language: appLanguage,
      content_language: contentLanguage,
    });
  }

  consumeLaunchTrafficSource(trackId: string, fallback: TrafficSource = 'direct'): TrafficSource {
    const entry = this.pendingLaunchAttribution.get(trackId);
    if (!entry) return fallback;
    this.pendingLaunchAttribution.delete(trackId);
    // Only attribute if clicked within the last 60 seconds
    if (Date.now() - entry.clickedAt <= 60_000) {
      return entry.trafficSource;
    }
    return fallback;
  }

  resetSession(): void {
    this.cancelAllPendingTimers();
    this.emittedKeys.clear();
    this.pendingLaunchAttribution.clear();
  }
}

export const impressionTracker = new ImpressionTrackerEngine();

export function useImpressionTracker(
  trackId?: string | null,
  trafficSource: TrafficSource = 'home_browse'
) {
  const elementRef = useRef<any>(null);

  useEffect(() => {
    const el = elementRef.current;
    const cleanId = String(trackId || '').trim();
    if (!el || !cleanId || typeof Element === 'undefined' || !(el instanceof Element)) {
      return;
    }
    return impressionTracker.observeElement(el, cleanId, trafficSource);
  }, [trackId, trafficSource]);

  const onTrackClick = useCallback(() => {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return;
    impressionTracker.recordCardClick(cleanId, trafficSource);
  }, [trackId, trafficSource]);

  return { ref: elementRef, onTrackClick };
}
