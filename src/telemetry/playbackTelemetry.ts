/**
 * Taffarus Phase 3 — Playback Heartbeat & 100-Bucket Retention Engine
 *
 * Guarantees:
 *  - Active watch-time accumulator capped at `<= 2s` per wall-clock tick; ignores paused,
 *    ended, buffering (`readyState < 3`), muted-at-0 with 0 rate, or idle stalls.
 *  - 100-Bucket Retention Tracker (buckets 0..99):
 *      - `seenBuckets: Set<number>` -> emits `unique_reached` ONCE per bucket per session.
 *      - `bucketHits: Map<number, number>` -> increments on natural entry AND when user seeks
 *        backward to replay a segment (`total_hits` spikes for "Most Replayed" curve).
 *  - Flushes `playback_heartbeat` + delta `retention_buckets` every 10s of active playback,
 *    on pause, track change, ended, and `visibilitychange === 'hidden'` / `pagehide` via `sendBeacon`.
 */

import type {
  PlaybackMode,
  RetentionBucketDelta,
  TrafficSource,
} from '../../shared/telemetry';
import {
  createPlaybackSessionId,
  detectAppSurface,
  extractReferrerDomain,
  readDualLanguages,
} from './identity';
import { TelemetryBatcher, telemetryBatcher } from './telemetryBatcher';
import { impressionTracker } from './useImpressionTracker';

export const HEARTBEAT_INTERVAL_SEC = 10;
export const MAX_TICK_WALL_DELTA_SEC = 2;

export interface PlaybackStartInput {
  trackId: string;
  durationSec: number;
  trafficSource?: TrafficSource;
  referrerDomain?: string;
  playbackMode?: PlaybackMode;
  searchQuery?: string;
  sourceTrackId?: string;
  sourcePlaylistId?: string;
  sourcePlaylistName?: string;
  thumbnailVariantId?: string;
}

export interface PlaybackTickSample {
  trackId: string;
  currentTimeSec: number;
  durationSec: number;
  paused: boolean;
  ended: boolean;
  readyState: number;
  volume?: number;
  muted?: boolean;
  playbackRate?: number;
  playbackMode?: PlaybackMode;
  nowMs?: number;
}

interface ActivePlaybackSession {
  sessionId: string;
  trackId: string;
  trafficSource: TrafficSource;
  playbackMode: PlaybackMode;
  durationSec: number;
  lastTickWallMs: number | null;
  pendingWatchSec: number;
  totalWatchSec: number;
  lastPositionSec: number;
  lastBucket: number | null;
  completedSent: boolean;
  earlySkipSent: boolean;
  seenBuckets: Set<number>;
  pendingUniqueBuckets: Set<number>;
  pendingBucketHits: Map<number, number>;
  lifecycleBound: boolean;
}

export function detectPlaybackMode(explicitMode?: PlaybackMode): PlaybackMode {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (explicitMode) return explicitMode;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return 'background';
  return 'audio';
}

export function isEarlySkipSession(totalWatchSec: number, durationSec: number): boolean {
  if (totalWatchSec <= 0) return false;
  if (durationSec > 0 && durationSec < 200) {
    return totalWatchSec < durationSec * 0.15;
  }
  return totalWatchSec < 30;
}

export function computeRetentionBucket(currentTimeSec: number, durationSec: number): number | null {
  if (!Number.isFinite(currentTimeSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  const ratio = Math.max(0, Math.min(0.999999, currentTimeSec / durationSec));
  return Math.max(0, Math.min(99, Math.floor(ratio * 100)));
}

export class PlaybackTelemetryEngine {
  private readonly batcher: TelemetryBatcher;
  private readonly nowFn: () => number;
  private active: ActivePlaybackSession | null = null;
  private unloadBound = false;

  constructor(opts: { batcher?: TelemetryBatcher; now?: () => number } = {}) {
    this.batcher = opts.batcher ?? telemetryBatcher;
    this.nowFn = opts.now ?? (() => Date.now());
  }

  private bindUnloadFlush(): void {
    if (this.unloadBound || typeof window === 'undefined') return;
    this.unloadBound = true;
    this.batcher.bindPageLifecycle();

    const handleHidden = () => {
      this.flushActiveSession({ useBeacon: true, reason: 'unload' });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') handleHidden();
      });
    }
    window.addEventListener('pagehide', handleHidden);
  }

  startSession(input: PlaybackStartInput): string {
    const cleanId = String(input.trackId || '').trim();
    if (!cleanId) return '';

    // Flush previous session cleanly on track change (capturing early_skip if abandoned quickly)
    const previousTrackId = this.active?.trackId;
    if (this.active) {
      const earlySkip =
        !this.active.completedSent &&
        !this.active.earlySkipSent &&
        isEarlySkipSession(this.active.totalWatchSec, this.active.durationSec);
      this.flushActiveSession({ useBeacon: false, reason: 'track_change', markEarlySkip: earlySkip });
    }

    this.bindUnloadFlush();

    const sessionId = createPlaybackSessionId();
    const trafficSource =
      input.trafficSource ?? impressionTracker.consumeLaunchTrafficSource(cleanId, 'direct');
    const durationSec = Math.max(0, Math.round(Number(input.durationSec) || 0));
    const { appLanguage, contentLanguage } = readDualLanguages();
    const playbackMode = detectPlaybackMode(input.playbackMode);

    this.active = {
      sessionId,
      trackId: cleanId,
      trafficSource,
      playbackMode,
      durationSec,
      lastTickWallMs: null,
      pendingWatchSec: 0,
      totalWatchSec: 0,
      lastPositionSec: 0,
      lastBucket: null,
      completedSent: false,
      earlySkipSent: false,
      seenBuckets: new Set<number>(),
      pendingUniqueBuckets: new Set<number>(),
      pendingBucketHits: new Map<number, number>(),
      lifecycleBound: true,
    };

    this.batcher.enqueue({
      event_type: 'playback_start',
      track_id: cleanId,
      session_id: sessionId,
      traffic_source: trafficSource,
      referrer_domain: input.referrerDomain ?? extractReferrerDomain(),
      track_duration_seconds: durationSec,
      app_surface: detectAppSurface(),
      playback_mode: playbackMode,
      app_language: appLanguage,
      content_language: contentLanguage,
      search_query: input.searchQuery,
      source_track_id: input.sourceTrackId ?? (trafficSource === 'up_next' ? previousTrackId : undefined),
      source_playlist_id: input.sourcePlaylistId,
      source_playlist_name: input.sourcePlaylistName,
      thumbnail_variant_id: input.thumbnailVariantId,
    });

    return sessionId;
  }

  /**
   * Called from media engine timer / playback loop (never triggers React renders).
   */
  tick(sample: PlaybackTickSample): void {
    if (!this.active || this.active.trackId !== sample.trackId) return;

    const nowMs = sample.nowMs ?? this.nowFn();
    const rate = sample.playbackRate ?? 1;
    const isEffectivelyStopped =
      sample.paused ||
      sample.ended ||
      sample.readyState < 3 ||
      rate <= 0 ||
      (sample.muted && (sample.volume ?? 0) === 0 && rate === 0);

    if (sample.durationSec > 0) {
      this.active.durationSec = Math.round(sample.durationSec);
    }

    if (isEffectivelyStopped) {
      this.active.lastTickWallMs = null;
      return;
    }

    // Wall-clock active seconds accumulation (capped at <= 2s per tick to block clock jumps)
    if (this.active.lastTickWallMs !== null) {
      const rawDeltaSec = Math.max(0, (nowMs - this.active.lastTickWallMs) / 1000);
      const clampedDelta = Math.min(MAX_TICK_WALL_DELTA_SEC, rawDeltaSec);
      if (clampedDelta > 0) {
        this.active.pendingWatchSec += clampedDelta;
        this.active.totalWatchSec += clampedDelta;
      }
    }
    this.active.lastTickWallMs = nowMs;

    // 100-Bucket Retention + Replay Spike tracking
    const currentPos = Math.max(0, Number(sample.currentTimeSec) || 0);
    const bucket = computeRetentionBucket(currentPos, this.active.durationSec);
    const jumpedBackward = currentPos + 1.5 < this.active.lastPositionSec;

    if (bucket !== null) {
      const enteredNewBucket = bucket !== this.active.lastBucket || jumpedBackward;
      if (enteredNewBucket) {
        if (!this.active.seenBuckets.has(bucket)) {
          this.active.seenBuckets.add(bucket);
          this.active.pendingUniqueBuckets.add(bucket);
        }
        const prevHits = this.active.pendingBucketHits.get(bucket) ?? 0;
        this.active.pendingBucketHits.set(bucket, prevHits + 1);
        this.active.lastBucket = bucket;
      }
    }

    this.active.lastPositionSec = currentPos;

    if (this.active.pendingWatchSec >= HEARTBEAT_INTERVAL_SEC) {
      this.emitHeartbeatAndRetention({ flushNow: false, useBeacon: false });
    }
  }

  /**
   * Explicit backward seek notification so immediate replays within the same bucket
   * or across buckets are captured accurately.
   */
  recordSeek(trackId: string, toTimeSec: number): void {
    if (!this.active || this.active.trackId !== trackId) return;
    if (toTimeSec + 1 < this.active.lastPositionSec) {
      this.active.lastBucket = null; // allow re-hitting bucket on replay
    }
    this.active.lastPositionSec = Math.max(0, toTimeSec);
    this.active.lastTickWallMs = null;
  }

  onPause(trackId?: string): void {
    if (!this.active) return;
    if (trackId && this.active.trackId !== trackId) return;
    this.active.lastTickWallMs = null;
    this.flushActiveSession({ useBeacon: false, reason: 'pause' });
  }

  onEnded(trackId?: string): void {
    if (!this.active) return;
    if (trackId && this.active.trackId !== trackId) return;
    // Mark final bucket 99 if track genuinely finished
    if (this.active.durationSec > 0 && !this.active.seenBuckets.has(99)) {
      this.active.seenBuckets.add(99);
      this.active.pendingUniqueBuckets.add(99);
      this.active.pendingBucketHits.set(99, (this.active.pendingBucketHits.get(99) ?? 0) + 1);
    }
    this.active.lastTickWallMs = null;
    this.flushActiveSession({ useBeacon: false, reason: 'ended' });
    this.active = null;
  }

  flushActiveSession(opts: { useBeacon?: boolean; reason?: string; markEarlySkip?: boolean } = {}): void {
    if (!this.active) return;
    this.emitHeartbeatAndRetention({
      flushNow: true,
      useBeacon: Boolean(opts.useBeacon),
      markEarlySkip: Boolean(opts.markEarlySkip),
    });
  }

  private emitHeartbeatAndRetention(opts: {
    flushNow: boolean;
    useBeacon: boolean;
    markEarlySkip?: boolean;
  }): void {
    if (!this.active) return;

    const watchDeltaSec = Math.floor(this.active.pendingWatchSec);
    const reachedCompletion =
      !this.active.completedSent &&
      this.active.durationSec > 0 &&
      this.active.lastPositionSec >= this.active.durationSec * 0.9;
    const shouldSendEarlySkip = Boolean(opts.markEarlySkip) && !this.active.earlySkipSent;

    if (watchDeltaSec > 0 || reachedCompletion || shouldSendEarlySkip) {
      this.active.pendingWatchSec = Math.max(0, this.active.pendingWatchSec - watchDeltaSec);
      if (reachedCompletion) this.active.completedSent = true;
      if (shouldSendEarlySkip) this.active.earlySkipSent = true;
      const { appLanguage, contentLanguage } = readDualLanguages();
      this.batcher.enqueue({
        event_type: 'playback_heartbeat',
        track_id: this.active.trackId,
        session_id: this.active.sessionId,
        watch_delta_seconds: watchDeltaSec,
        position_seconds: Math.round(this.active.lastPositionSec),
        track_duration_seconds: this.active.durationSec,
        traffic_source: this.active.trafficSource,
        app_surface: detectAppSurface(),
        playback_mode: detectPlaybackMode(this.active.playbackMode),
        completed: reachedCompletion,
        early_skip: shouldSendEarlySkip,
        app_language: appLanguage,
        content_language: contentLanguage,
      });
    }

    if (this.active.pendingBucketHits.size > 0 || this.active.pendingUniqueBuckets.size > 0) {
      const bucketIndices = new Set<number>([
        ...this.active.pendingBucketHits.keys(),
        ...this.active.pendingUniqueBuckets.keys(),
      ]);
      const buckets: RetentionBucketDelta[] = Array.from(bucketIndices)
        .sort((a, b) => a - b)
        .map((bucket) => ({
          bucket,
          unique_reached: this.active!.pendingUniqueBuckets.has(bucket) ? 1 : 0,
          hits: Math.max(1, this.active!.pendingBucketHits.get(bucket) ?? 1),
        }));

      this.active.pendingUniqueBuckets.clear();
      this.active.pendingBucketHits.clear();

      // Chunk in groups of 20 to satisfy server validation cap
      for (let i = 0; i < buckets.length; i += 20) {
        this.batcher.enqueue({
          event_type: 'retention_buckets',
          track_id: this.active.trackId,
          session_id: this.active.sessionId,
          buckets: buckets.slice(i, i + 20),
        });
      }
    }

    if (opts.flushNow) {
      void this.batcher.flush({ useBeacon: opts.useBeacon });
    }
  }

  getActiveSessionSnapshot(): {
    sessionId: string;
    trackId: string;
    totalWatchSec: number;
    seenBucketsCount: number;
  } | null {
    if (!this.active) return null;
    return {
      sessionId: this.active.sessionId,
      trackId: this.active.trackId,
      totalWatchSec: this.active.totalWatchSec,
      seenBucketsCount: this.active.seenBuckets.size,
    };
  }
}

export const playbackTelemetry = new PlaybackTelemetryEngine();

export function trackSearchClick(trackId: string, query: string, batcher = telemetryBatcher): void {
  const cleanId = String(trackId || '').trim();
  const cleanQ = String(query || '').trim().slice(0, 120);
  if (!cleanId || !cleanQ) return;
  const { appLanguage, contentLanguage } = readDualLanguages();
  batcher.enqueue({
    event_type: 'click',
    track_id: cleanId,
    traffic_source: 'search',
    search_query: cleanQ,
    app_surface: detectAppSurface(),
    app_language: appLanguage,
    content_language: contentLanguage,
  });
}

export function trackPlaylistAdd(
  trackId: string,
  playlistId?: string,
  playlistName?: string,
  batcher = telemetryBatcher
): void {
  const cleanId = String(trackId || '').trim();
  if (!cleanId) return;
  batcher.enqueue({
    event_type: 'playlist_add',
    track_id: cleanId,
    source_playlist_id: playlistId,
    source_playlist_name: playlistName,
    app_surface: detectAppSurface(),
  });
}

export function trackOfflineDownload(trackId: string, batcher = telemetryBatcher): void {
  const cleanId = String(trackId || '').trim();
  if (!cleanId) return;
  batcher.enqueue({
    event_type: 'offline_download',
    track_id: cleanId,
    app_surface: detectAppSurface(),
  });
}

export function trackClipEvent(
  eventType: 'clip_impression' | 'clip_view' | 'clip_swipe' | 'clip_loop' | 'clip_full_click' | 'clip_export',
  trackId: string,
  sessionId?: string,
  batcher = telemetryBatcher
): void {
  const cleanId = String(trackId || '').trim();
  if (!cleanId) return;
  batcher.enqueue({
    event_type: eventType,
    track_id: cleanId,
    session_id: sessionId,
    traffic_source: 'clips_feed',
    app_surface: detectAppSurface(),
  });
}

export function trackNotificationEvent(
  action: 'sent' | 'clicked' | 'watched',
  opts: { creatorId?: string; trackId?: string },
  batcher = telemetryBatcher
): void {
  if (!opts.creatorId && !opts.trackId) return;
  batcher.enqueue({
    event_type: 'notification_event',
    creator_id: opts.creatorId,
    track_id: opts.trackId,
    action,
  });
}

