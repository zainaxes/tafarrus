/**
 * Taffarus Phase 4 / AUD-REL-001 — "Taffarus Connect" Cross-Device Handoff & Remote Control Client
 *
 * Deterministic Connection State Machine:
 *   IDLE -> CONNECTING -> OPEN | BACKOFF | PERMANENTLY_DISABLED
 *
 * Hardening Guarantees (AUD-REL-001):
 *  - Auto-connect is strictly gated behind `EXPO_PUBLIC_ENABLE_CONNECT_WS === 'true'` (default `false`),
 *    emitting ZERO `/api/connect/ws` requests on page load when disabled.
 *  - When enabled, a 404/410 preflight response OR 3 consecutive pre-open closes immediately
 *    transitions the client to `PERMANENTLY_DISABLED` for the session with zero console noise
 *    and zero further timers.
 *  - Transient drops AFTER a successful `onopen` apply capped exponential backoff with jitter
 *    (`2s -> 4s -> 8s -> 16s`, max 5 retries) and pause automatically while
 *    `document.visibilityState === 'hidden'` or `!navigator.onLine`.
 */

import { Platform } from 'react-native';
import { telemetryService } from './telemetryService';
import { getApiOrigin } from '../platform/detect';

export type ConnectConnectionState =
  | 'IDLE'
  | 'CONNECTING'
  | 'OPEN'
  | 'BACKOFF'
  | 'PERMANENTLY_DISABLED';

export interface ConnectDevice {
  id: string;
  name: string;
  type: 'web' | 'android' | 'ios' | 'desktop';
  last_seen_ms: number;
}

export interface ConnectPlaybackSnapshot {
  active_device_id: string | null;
  devices: ConnectDevice[];
  track_id: string | null;
  track_meta?: Record<string, unknown> | null;
  position_ms: number;
  is_playing: boolean;
  playback_rate: number;
  queue_ids: string[];
  server_ts_ms: number;
}

export type RemoteCommandType =
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'seek'
  | 'volume'
  | 'playback_rate';

export interface ConnectHandlers {
  onPauseLocal?: () => void;
  onStartAtPosition?: (payload: {
    track_id: string | null;
    track_meta?: Record<string, unknown> | null;
    position_ms: number;
    is_playing: boolean;
    playback_rate: number;
    queue_ids: string[];
  }) => void;
  onRemoteCommand?: (cmd: RemoteCommandType, value: unknown) => void;
}

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((ev?: any) => void) | null;
  onmessage: ((ev: { data: any }) => void) | null;
  onclose: ((ev?: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev?: any) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectServiceDeps {
  /** Override feature flag (`EXPO_PUBLIC_ENABLE_CONNECT_WS === 'true'`). */
  enabled?: boolean;
  /** Override platform web check (defaults to `Platform.OS === 'web'`). */
  isWeb?: () => boolean;
  /** Custom WebSocket factory for testing. */
  createWebSocket?: (url: string) => WebSocketLike;
  /** Optional HTTP preflight probe returning HTTP status (404/410 trips PERMANENTLY_DISABLED). */
  probeEndpoint?: (httpUrl: string) => Promise<number | null>;
  /** Override online check (`navigator.onLine`). */
  isOnline?: () => boolean;
  /** Override visibility check (`document.visibilityState === 'hidden'`). */
  isHidden?: () => boolean;
  /** Override WS URL builder. */
  buildUrls?: (
    userId: string,
    device: { id: string; name: string; type: ConnectDevice['type'] }
  ) => { wsUrl: string; httpProbeUrl: string };
  /** Override user ID lookup. */
  getUserId?: () => string;
  /** Deterministic timer & RNG injection for unit tests. */
  setTimeoutFn?: (fn: () => void, ms: number) => any;
  clearTimeoutFn?: (id: any) => void;
  setIntervalFn?: (fn: () => void, ms: number) => any;
  clearIntervalFn?: (id: any) => void;
  randomFn?: () => number;
}

const WS_CONNECTING = 0;
const WS_OPEN = 1;

const DEVICE_ID_KEY = 'lawaih_connect_device_id_v1';
const API_BASE = getApiOrigin();

export const CONNECT_BASE_BACKOFF_MS = 2000;
export const CONNECT_MAX_BACKOFF_MS = 16000;
export const CONNECT_MAX_TRANSIENT_RETRIES = 5;
export const CONNECT_MAX_PRE_OPEN_FAILURES = 3;

export function isConnectWsFeatureEnabled(): boolean {
  try {
    return (
      typeof process !== 'undefined' &&
      typeof process.env !== 'undefined' &&
      process.env.EXPO_PUBLIC_ENABLE_CONNECT_WS === 'true'
    );
  } catch {
    return false;
  }
}

/**
 * Computes capped exponential backoff with ±25% jitter (`2s -> 4s -> 8s -> 16s`).
 */
export function computeConnectBackoffMs(
  attemptNumber: number,
  randomFn: () => number = Math.random
): number {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const exp = Math.min(
    CONNECT_MAX_BACKOFF_MS,
    CONNECT_BASE_BACKOFF_MS * Math.pow(2, safeAttempt - 1)
  );
  const r = Math.max(0, Math.min(1, randomFn()));
  const jitterMultiplier = 0.75 + r * 0.5; // [0.75, 1.25]
  return Math.round(exp * jitterMultiplier);
}

function detectDeviceMeta(): { id: string; name: string; type: ConnectDevice['type'] } {
  let id = '';
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try {
      id = localStorage.getItem(DEVICE_ID_KEY) || '';
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem(DEVICE_ID_KEY, id);
      }
    } catch {
      id = `dev_web_${Math.random().toString(36).slice(2, 8)}`;
    }
  } else {
    id = `dev_${Platform.OS}_${Math.random().toString(36).slice(2, 8)}`;
  }

  if (Platform.OS === 'android') return { id, name: 'Android Phone', type: 'android' };
  if (Platform.OS === 'ios') return { id, name: 'iPhone / iPad', type: 'ios' };

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Safari/i.test(ua)
        ? 'Safari'
        : /Firefox/i.test(ua)
          ? 'Firefox'
          : 'Browser';
  return {
    id,
    name: `${browser} ${isMobile ? 'Mobile' : 'Desktop'}`,
    type: isMobile ? (/iPhone|iPad/i.test(ua) ? 'ios' : 'android') : 'web',
  };
}

type Listener = (snapshot: ConnectPlaybackSnapshot, connected: boolean) => void;
type StateListener = (state: ConnectConnectionState) => void;

export class LawaihConnectService {
  private ws: WebSocketLike | null = null;
  private device = detectDeviceMeta();
  private snapshot: ConnectPlaybackSnapshot = {
    active_device_id: null,
    devices: [],
    track_id: null,
    position_ms: 0,
    is_playing: false,
    playback_rate: 1.0,
    queue_ids: [],
    server_ts_ms: Date.now(),
  };
  private connectionState: ConnectConnectionState = 'IDLE';
  private clockOffsetMs = 0;
  private reconnectTimer: any = null;
  private pingTimer: any = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<StateListener>();
  private handlers: ConnectHandlers = {};
  private started = false;
  private connectEpoch = 0;

  // State machine counters
  private consecutivePreOpenFailures = 0;
  private transientRetryCount = 0;
  private hasEverOpened = false;
  private pendingResumeReconnect = false;
  private lifecycleAttached = false;

  private readonly deps: ConnectServiceDeps;

  constructor(deps: ConnectServiceDeps = {}) {
    this.deps = deps;
  }

  private isFeatureEnabled(): boolean {
    if (typeof this.deps.enabled === 'boolean') return this.deps.enabled;
    return isConnectWsFeatureEnabled();
  }

  private isWebEnv(): boolean {
    if (this.deps.isWeb) return this.deps.isWeb();
    return Platform.OS === 'web' && typeof window !== 'undefined';
  }

  private isOnlineNow(): boolean {
    if (this.deps.isOnline) return this.deps.isOnline();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return true;
  }

  private isHiddenNow(): boolean {
    if (this.deps.isHidden) return this.deps.isHidden();
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return true;
    return false;
  }

  private setTimeoutSafe(fn: () => void, ms: number): any {
    return (this.deps.setTimeoutFn ?? setTimeout)(fn, ms);
  }

  private clearTimeoutSafe(id: any): void {
    (this.deps.clearTimeoutFn ?? clearTimeout)(id);
  }

  private setIntervalSafe(fn: () => void, ms: number): any {
    return (this.deps.setIntervalFn ?? setInterval)(fn, ms);
  }

  private clearIntervalSafe(id: any): void {
    (this.deps.clearIntervalFn ?? clearInterval)(id);
  }

  private transitionState(next: ConnectConnectionState) {
    if (this.connectionState === next) return;
    this.connectionState = next;
    this.stateListeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        // ignore
      }
    });
    this.emit();
  }

  private attachLifecycleListeners() {
    if (this.lifecycleAttached || !this.isWebEnv()) return;
    this.lifecycleAttached = true;

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.handleEnvironmentResume);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('online', this.handleEnvironmentResume);
      window.addEventListener('offline', this.handleEnvironmentPause);
    }
  }

  public handleEnvironmentPause = (): void => {
    if (this.connectionState === 'PERMANENTLY_DISABLED') return;
    if (this.reconnectTimer) {
      this.clearTimeoutSafe(this.reconnectTimer);
      this.reconnectTimer = null;
      this.pendingResumeReconnect = true;
    }
  };

  public handleEnvironmentResume = (): void => {
    if (this.connectionState === 'PERMANENTLY_DISABLED') return;
    if (this.isHiddenNow() || !this.isOnlineNow()) {
      this.handleEnvironmentPause();
      return;
    }
    if (this.pendingResumeReconnect && this.connectionState === 'BACKOFF') {
      this.pendingResumeReconnect = false;
      this.scheduleReconnect(false);
    }
  };

  public getState(): ConnectConnectionState {
    return this.connectionState;
  }

  public getDevice(): ConnectDevice {
    return { ...this.device, last_seen_ms: Date.now() };
  }

  public getSnapshot(): ConnectPlaybackSnapshot {
    return this.snapshot;
  }

  public isConnected(): boolean {
    return this.connectionState === 'OPEN';
  }

  public isThisDeviceActive(): boolean {
    return !this.snapshot.active_device_id || this.snapshot.active_device_id === this.device.id;
  }

  public setHandlers(handlers: ConnectHandlers) {
    this.handlers = handlers;
  }

  public subscribeState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.connectionState);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot, this.isConnected());
    // AUD-REL-001: Only auto-connect when the explicit feature flag is enabled
    if (!this.started && this.isFeatureEnabled()) {
      void this.connect();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const connected = this.isConnected();
    this.listeners.forEach((fn) => {
      try {
        fn(this.snapshot, connected);
      } catch {
        // ignore listener error
      }
    });
  }

  private clearTimers() {
    if (this.reconnectTimer) {
      this.clearTimeoutSafe(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      this.clearIntervalSafe(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private permanentlyDisable() {
    this.connectEpoch += 1;
    this.clearTimers();
    this.pendingResumeReconnect = false;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    this.transitionState('PERMANENTLY_DISABLED');
  }

  private buildConnectionUrls(): { wsUrl: string; httpProbeUrl: string } | null {
    const userId = this.deps.getUserId ? this.deps.getUserId() : telemetryService.getUserId();
    if (this.deps.buildUrls) {
      return this.deps.buildUrls(userId, this.device);
    }
    if (typeof window === 'undefined' || !window.location?.host) return null;
    const qs = `userId=${encodeURIComponent(userId)}&deviceId=${encodeURIComponent(
      this.device.id
    )}&deviceName=${encodeURIComponent(this.device.name)}&deviceType=${encodeURIComponent(
      this.device.type
    )}`;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const httpProto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return {
      wsUrl: `${proto}//${window.location.host}/api/connect/ws?${qs}`,
      httpProbeUrl: `${httpProto}//${window.location.host}/api/connect/ws?${qs}`,
    };
  }

  private async runPreflightProbe(httpProbeUrl: string): Promise<number | null> {
    if (this.deps.probeEndpoint) {
      try {
        return await this.deps.probeEndpoint(httpProbeUrl);
      } catch {
        return null;
      }
    }
    if (typeof fetch !== 'function') return null;
    try {
      const res = await fetch(httpProbeUrl, {
        method: 'HEAD',
        cache: 'no-store',
      });
      return res.status;
    } catch {
      return null;
    }
  }

  public async connect(): Promise<void> {
    // Gate behind explicit feature flag — ZERO network traffic when disabled
    if (!this.isFeatureEnabled()) return;
    if (this.connectionState === 'PERMANENTLY_DISABLED') return;
    if (!this.isWebEnv()) return;
    if (!this.deps.createWebSocket && typeof WebSocket === 'undefined') return;

    if (
      this.ws &&
      (this.ws.readyState === WS_OPEN || this.ws.readyState === WS_CONNECTING)
    ) {
      return;
    }

    this.attachLifecycleListeners();

    if (this.isHiddenNow() || !this.isOnlineNow()) {
      this.pendingResumeReconnect = true;
      if (this.connectionState === 'IDLE') {
        this.transitionState('BACKOFF');
      }
      return;
    }

    const urls = this.buildConnectionUrls();
    if (!urls) return;

    this.started = true;
    const myEpoch = ++this.connectEpoch;
    this.clearTimers();
    this.transitionState('CONNECTING');

    // Preflight probe catches 404/410 cleanly on first attempt without spamming WS upgrades
    if (!this.hasEverOpened) {
      const status = await this.runPreflightProbe(urls.httpProbeUrl);
      if (myEpoch !== this.connectEpoch || this.getState() === 'PERMANENTLY_DISABLED') {
        return;
      }
      if (status === 404 || status === 410) {
        this.permanentlyDisable();
        return;
      }
    }

    let openedThisAttempt = false;

    try {
      const ws = this.deps.createWebSocket
        ? this.deps.createWebSocket(urls.wsUrl)
        : (new WebSocket(urls.wsUrl) as unknown as WebSocketLike);
      this.ws = ws;

      ws.onopen = () => {
        if (myEpoch !== this.connectEpoch || this.ws !== ws) return;
        openedThisAttempt = true;
        this.hasEverOpened = true;
        this.consecutivePreOpenFailures = 0;
        this.transientRetryCount = 0;
        this.pendingResumeReconnect = false;
        this.transitionState('OPEN');
        this.send({ type: 'clock_ping', client_sent_ms: Date.now() });
        if (this.pingTimer) this.clearIntervalSafe(this.pingTimer);
        this.pingTimer = this.setIntervalSafe(() => {
          if (this.ws?.readyState === WS_OPEN) {
            this.send({ type: 'clock_ping', client_sent_ms: Date.now() });
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        if (myEpoch !== this.connectEpoch) return;
        try {
          const msg = JSON.parse(String(evt.data || '{}'));
          if (
            msg.type === 'clock_pong' &&
            typeof msg.client_sent_ms === 'number' &&
            typeof msg.server_ts_ms === 'number'
          ) {
            const recv = Date.now();
            const rtt = Math.max(0, recv - msg.client_sent_ms);
            this.clockOffsetMs = Math.round(msg.server_ts_ms + rtt / 2 - recv);
          } else if (msg.type === 'connect:state') {
            this.snapshot = {
              active_device_id: msg.active_device_id || null,
              devices: Array.isArray(msg.devices) ? msg.devices : [],
              track_id: msg.track_id || null,
              track_meta: msg.track_meta || null,
              position_ms: Number(msg.position_ms) || 0,
              is_playing: Boolean(msg.is_playing),
              playback_rate: Number(msg.playback_rate) || 1.0,
              queue_ids: Array.isArray(msg.queue_ids) ? msg.queue_ids : [],
              server_ts_ms: Number(msg.server_ts_ms) || Date.now(),
            };
            this.emit();
          } else if (msg.type === 'pause_local') {
            this.handlers.onPauseLocal?.();
          } else if (msg.type === 'start_at_position') {
            const estimatedServerNow = Date.now() + this.clockOffsetMs;
            const transitMs = Math.max(
              0,
              estimatedServerNow - (Number(msg.server_ts_ms) || estimatedServerNow)
            );
            const exactPosMs = msg.is_playing
              ? Math.round(
                  (Number(msg.position_ms) || 0) + transitMs * (Number(msg.playback_rate) || 1)
                )
              : Math.round(Number(msg.position_ms) || 0);
            this.handlers.onStartAtPosition?.({
              track_id: msg.track_id || null,
              track_meta: msg.track_meta || null,
              position_ms: exactPosMs,
              is_playing: Boolean(msg.is_playing),
              playback_rate: Number(msg.playback_rate) || 1.0,
              queue_ids: Array.isArray(msg.queue_ids) ? msg.queue_ids : [],
            });
          } else if (msg.type === 'remote_command' && msg.command) {
            this.handlers.onRemoteCommand?.(msg.command as RemoteCommandType, msg.value);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        if (myEpoch !== this.connectEpoch) return;
        this.ws = null;
        if (this.pingTimer) {
          this.clearIntervalSafe(this.pingTimer);
          this.pingTimer = null;
        }

        // Permanent 404/410 close codes or 3 consecutive immediate pre-open closes -> permanently disable
        const closeCode = typeof ev?.code === 'number' ? ev.code : 0;
        if (closeCode === 4404 || closeCode === 4410) {
          this.permanentlyDisable();
          return;
        }

        if (!openedThisAttempt) {
          this.consecutivePreOpenFailures += 1;
          if (!this.hasEverOpened && this.consecutivePreOpenFailures >= CONNECT_MAX_PRE_OPEN_FAILURES) {
            this.permanentlyDisable();
            return;
          }
        }

        this.scheduleReconnect(true);
      };

      ws.onerror = () => {
        // Silent close: avoid console noise; onclose drives state machine transition
        try {
          if (ws.readyState === WS_CONNECTING || ws.readyState === WS_OPEN) {
            ws.close();
          }
        } catch {
          // ignore
        }
      };
    } catch {
      this.consecutivePreOpenFailures += 1;
      if (!this.hasEverOpened && this.consecutivePreOpenFailures >= CONNECT_MAX_PRE_OPEN_FAILURES) {
        this.permanentlyDisable();
        return;
      }
      this.scheduleReconnect(true);
    }
  }

  private scheduleReconnect(incrementAttempt: boolean) {
    if (this.connectionState === 'PERMANENTLY_DISABLED') return;
    if (!this.isFeatureEnabled()) {
      this.transitionState('IDLE');
      return;
    }

    if (incrementAttempt && this.hasEverOpened) {
      this.transientRetryCount += 1;
      if (this.transientRetryCount > CONNECT_MAX_TRANSIENT_RETRIES) {
        this.clearTimers();
        this.pendingResumeReconnect = false;
        this.transitionState('IDLE');
        return;
      }
    }

    if (this.reconnectTimer) {
      this.clearTimeoutSafe(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.transitionState('BACKOFF');

    // Pause reconnect timer while tab is hidden or browser is offline
    if (this.isHiddenNow() || !this.isOnlineNow()) {
      this.pendingResumeReconnect = true;
      return;
    }

    const attemptIdx = this.hasEverOpened
      ? Math.max(1, this.transientRetryCount)
      : Math.max(1, this.consecutivePreOpenFailures);
    const delayMs = computeConnectBackoffMs(attemptIdx, this.deps.randomFn);

    this.reconnectTimer = this.setTimeoutSafe(() => {
      this.reconnectTimer = null;
      if (this.connectionState === 'PERMANENTLY_DISABLED') return;
      if (this.isHiddenNow() || !this.isOnlineNow()) {
        this.pendingResumeReconnect = true;
        return;
      }
      void this.connect();
    }, delayMs);
  }

  public disconnect() {
    this.connectEpoch += 1;
    this.clearTimers();
    this.pendingResumeReconnect = false;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    if (this.connectionState !== 'PERMANENTLY_DISABLED') {
      this.transitionState('IDLE');
    }
  }

  private send(payload: Record<string, unknown>) {
    if (this.connectionState !== 'OPEN') return;
    if (this.ws && this.ws.readyState === WS_OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore send errors
      }
    }
  }

  public reportPlaybackState(params: {
    trackId: string | null;
    trackMeta?: Record<string, unknown> | null;
    positionMs: number;
    isPlaying: boolean;
    playbackRate?: number;
    queueIds?: string[];
    claimActive?: boolean;
  }) {
    if (this.connectionState !== 'OPEN') return;
    this.send({
      type: 'state_update',
      track_id: params.trackId,
      track_meta: params.trackMeta || null,
      position_ms: Math.max(0, Math.round(params.positionMs)),
      is_playing: params.isPlaying,
      playback_rate: params.playbackRate ?? 1.0,
      queue_ids: (params.queueIds || []).slice(0, 50),
      claim_active: params.claimActive ?? false,
    });
  }

  public transferPlayback(targetDeviceId?: string, autoPlay = true) {
    this.send({
      type: 'transfer_playback',
      target_device_id: targetDeviceId || this.device.id,
      auto_play: autoPlay,
    });
  }

  public sendRemoteCommand(command: RemoteCommandType, value?: unknown) {
    this.send({
      type: 'remote_command',
      command,
      value: value ?? null,
    });
  }

  public async fetchColdStartState(): Promise<ConnectPlaybackSnapshot | null> {
    if (!this.isFeatureEnabled() || this.connectionState === 'PERMANENTLY_DISABLED') return null;
    if (!this.isOnlineNow()) return null;
    try {
      const userId = this.deps.getUserId ? this.deps.getUserId() : telemetryService.getUserId();
      const res = await fetch(`${API_BASE}/api/connect/state?userId=${encodeURIComponent(userId)}`);
      if (res.status === 404 || res.status === 410) {
        this.permanentlyDisable();
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json();
      return data?.state || null;
    } catch {
      return null;
    }
  }
}

export const connectService = new LawaihConnectService();
