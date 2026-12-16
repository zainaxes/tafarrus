/**
 * Taffarus Phase 3 — Batched Telemetry Transport (`POST /api/telemetry/batch`)
 *
 * Guarantees:
 *  - ZERO per-tick or per-card-render network calls.
 *  - Queues events in memory and flushes every 10s, at 25 queued events, or immediately
 *    on `visibilitychange === 'hidden'` / `pagehide` via `navigator.sendBeacon`
 *    (with `fetch(..., { keepalive: true })` fallback).
 */

import type { TelemetryBatchEvent } from '../../shared/telemetry';
import { getVisitorId } from './identity';

function resolveDefaultApiOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('taffarus.com') || host.endsWith('tafarrus.com')) {
      return 'https://taffarus.com';
    }
    return window.location.origin;
  }
  return 'https://taffarus.com';
}

export const TELEMETRY_FLUSH_INTERVAL_MS = 10_000;
export const TELEMETRY_MAX_QUEUE_BATCH = 25;
export const TELEMETRY_HARD_MAX_BATCH = 50;

export interface TelemetryBatcherDeps {
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  sendBeaconImpl?: (url: string, data: BodyInit) => boolean;
  getVisitorId?: () => string;
  getAccessToken?: () => Promise<string | null>;
  flushIntervalMs?: number;
  maxQueueSize?: number;
}

async function defaultGetAccessToken(): Promise<string | null> {
  try {
    const { creatorSupabase } = await import('../services/creatorService');
    const { data } = await creatorSupabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export class TelemetryBatcher {
  private readonly apiBaseUrl: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly sendBeaconImpl: ((url: string, data: BodyInit) => boolean) | null;
  private readonly getVisitorIdFn: () => string;
  private readonly getAccessTokenFn: () => Promise<string | null>;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;

  private queue: TelemetryBatchEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private lifecycleBound = false;
  private cachedToken: string | null = null;

  constructor(deps: TelemetryBatcherDeps = {}) {
    this.apiBaseUrl = deps.apiBaseUrl ?? null;
    this.fetchImpl = deps.fetchImpl ?? ((...args) => fetch(...args));
    this.sendBeaconImpl =
      deps.sendBeaconImpl !== undefined
        ? deps.sendBeaconImpl
        : typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
        ? (url, data) => navigator.sendBeacon(url, data)
        : null;
    this.getVisitorIdFn = deps.getVisitorId ?? (() => getVisitorId());
    this.getAccessTokenFn = deps.getAccessToken ?? defaultGetAccessToken;
    this.flushIntervalMs = deps.flushIntervalMs ?? TELEMETRY_FLUSH_INTERVAL_MS;
    this.maxQueueSize = Math.min(
      TELEMETRY_HARD_MAX_BATCH,
      Math.max(1, deps.maxQueueSize ?? TELEMETRY_MAX_QUEUE_BATCH)
    );
  }

  private resolveEndpoint(): string {
    const base = (this.apiBaseUrl ?? resolveDefaultApiOrigin()).replace(/\/+$/, '');
    return `${base}/api/telemetry/batch`;
  }

  bindPageLifecycle(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;

    const flushBeacon = () => {
      void this.flush({ useBeacon: true });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushBeacon();
        }
      });
    }
    window.addEventListener('pagehide', flushBeacon);
  }

  setCachedAccessToken(token: string | null): void {
    this.cachedToken = token;
  }

  enqueue(event: TelemetryBatchEvent): void {
    this.queue.push(event);
    if (this.queue.length >= this.maxQueueSize) {
      this.clearTimer();
      void this.flush({ useBeacon: false });
      return;
    }
    this.scheduleFlush();
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush({ useBeacon: false });
    }, this.flushIntervalMs);
  }

  private clearTimer(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  async flush(opts: { useBeacon?: boolean } = {}): Promise<number> {
    this.clearTimer();
    if (this.queue.length === 0) return 0;

    const batch = this.queue.splice(0, TELEMETRY_HARD_MAX_BATCH);
    const payload = JSON.stringify({
      visitor_id: this.getVisitorIdFn(),
      events: batch,
    });
    const endpoint = this.resolveEndpoint();

    if (opts.useBeacon && this.sendBeaconImpl) {
      try {
        const blob =
          typeof Blob !== 'undefined'
            ? new Blob([payload], { type: 'application/json' })
            : payload;
        const sent = this.sendBeaconImpl(endpoint, blob);
        if (sent) return batch.length;
      } catch {
        // fallback to keepalive fetch below
      }
    }

    const token = this.cachedToken ?? (opts.useBeacon ? null : await this.getAccessTokenFn().catch(() => null));
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: payload,
        keepalive: true,
      });
      if (!res.ok && res.status >= 500 && this.queue.length < 200) {
        // Requeue once on transient 5xx
        this.queue.unshift(...batch);
        this.scheduleFlush();
        return 0;
      }
      return batch.length;
    } catch {
      // Transient drop: keep bounded buffer if not during unload
      if (!opts.useBeacon && this.queue.length < 200) {
        this.queue.unshift(...batch);
      }
      return 0;
    }
  }

  destroy(): void {
    this.clearTimer();
    this.queue = [];
  }
}

export const telemetryBatcher = new TelemetryBatcher();
