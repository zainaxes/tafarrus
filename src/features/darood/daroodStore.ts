import { Platform } from 'react-native';
import { getApiOrigin } from '../../platform/detect';
import { DAROOD_DAILY_LIMIT, DAROOD_GOAL, getPktDateKey } from './countryMeta';

export interface DaroodCountryRow {
  rank: number;
  countryCode: string;
  totalCount: number;
  movement: 'up' | 'down' | 'same';
}

export interface DaroodSnapshot {
  pktDate: string;
  count: number;
  syncedCount: number;
  globalTotal: number;
  goal: number;
  snapshotDatePkt: string;
  topCountries: DaroodCountryRow[];
  loaded: boolean;
  syncing: boolean;
}

const TAP_MIN_INTERVAL_MS = 250;
const IDLE_FLUSH_MS = 5000;

function lsKey(pktDate: string): string {
  return `taffarus_darood_${pktDate}`;
}

function readLocalProgress(pktDate: string): { count: number; syncedCount: number } {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { count: 0, syncedCount: 0 };
  }
  try {
    const raw = window.localStorage.getItem(lsKey(pktDate));
    if (!raw) return { count: 0, syncedCount: 0 };
    const parsed = JSON.parse(raw) as { count?: number; syncedCount?: number };
    const count = Math.max(0, Math.min(DAROOD_DAILY_LIMIT, Math.floor(Number(parsed?.count) || 0)));
    const syncedCount = Math.max(0, Math.min(count, Math.floor(Number(parsed?.syncedCount) || 0)));
    return { count, syncedCount };
  } catch {
    return { count: 0, syncedCount: 0 };
  }
}

function writeLocalProgress(pktDate: string, count: number, syncedCount: number): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(lsKey(pktDate), JSON.stringify({ count, syncedCount }));
  } catch {
    // ignore storage quota errors
  }
}

class DaroodCounterStore {
  private pktDate: string = getPktDateKey();
  private count = 0;
  private syncedCount = 0;
  private globalTotal = 0;
  private goal = DAROOD_GOAL;
  private snapshotDatePkt = this.pktDate;
  private topCountries: DaroodCountryRow[] = [];
  private loaded = false;
  private syncing = false;
  private inFlight = false;
  private lastTapAtMs = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private cachedSnap: DaroodSnapshot | null = null;
  private lifecycleBound = false;
  private summaryFetchedAtMs = 0;

  constructor() {
    const stored = readLocalProgress(this.pktDate);
    this.count = stored.count;
    this.syncedCount = stored.syncedCount;
  }

  private refreshPktDayIfNeeded(): void {
    const today = getPktDateKey();
    if (today !== this.pktDate) {
      this.pktDate = today;
      const stored = readLocalProgress(today);
      this.count = stored.count;
      this.syncedCount = stored.syncedCount;
      this.cachedSnap = null;
    }
  }

  private emit(): void {
    this.cachedSnap = null;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // isolate subscriber error
      }
    }
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.bindLifecycleListeners();
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): DaroodSnapshot => {
    if (this.cachedSnap) return this.cachedSnap;
    this.cachedSnap = {
      pktDate: this.pktDate,
      count: this.count,
      syncedCount: this.syncedCount,
      globalTotal: this.globalTotal,
      goal: this.goal,
      snapshotDatePkt: this.snapshotDatePkt,
      topCountries: this.topCountries,
      loaded: this.loaded,
      syncing: this.syncing,
    };
    return this.cachedSnap;
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound || Platform.OS !== 'web' || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void this.flush({ keepalive: true });
      }
    };
    const onPageHide = () => {
      void this.flush({ keepalive: true });
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
  }

  public async fetchSummary(force = false): Promise<void> {
    if (Platform.OS !== 'web') return;
    const now = Date.now();
    if (!force && this.loaded && now - this.summaryFetchedAtMs < 15_000) return;
    this.refreshPktDayIfNeeded();
    try {
      const origin = getApiOrigin();
      const res = await fetch(`${origin}/api/darood/summary`, { method: 'GET' });
      if (!res.ok) return;
      const data = await res.json();
      const pendingLocal = Math.max(0, this.count - this.syncedCount);
      const serverTotal = Math.max(0, Math.floor(Number(data?.globalTotal) || 0));
      this.globalTotal = Math.max(this.globalTotal, serverTotal + pendingLocal);
      this.goal = Math.max(1, Number(data?.goal) || DAROOD_GOAL);
      this.snapshotDatePkt = typeof data?.snapshotDatePkt === 'string' ? data.snapshotDatePkt : this.pktDate;
      this.topCountries = Array.isArray(data?.topCountries)
        ? data.topCountries.slice(0, 11).map((r: any, idx: number) => ({
            rank: Number(r?.rank) || idx + 1,
            countryCode: String(r?.countryCode || 'XX').toUpperCase(),
            totalCount: Math.max(0, Math.floor(Number(r?.totalCount) || 0)),
            movement: r?.movement === 'up' || r?.movement === 'down' ? r.movement : 'same',
          }))
        : [];
      this.loaded = true;
      this.summaryFetchedAtMs = now;
      this.emit();
    } catch {
      if (!this.loaded) {
        this.loaded = true;
        this.emit();
      }
    }
  }

  public tap(): boolean {
    this.refreshPktDayIfNeeded();
    if (this.count >= DAROOD_DAILY_LIMIT) return false;
    const now = Date.now();
    if (now - this.lastTapAtMs < TAP_MIN_INTERVAL_MS) return false;
    this.lastTapAtMs = now;

    this.count += 1;
    this.globalTotal += 1;
    writeLocalProgress(this.pktDate, this.count, this.syncedCount);
    this.emit();

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // ignore unsupported vibration
      }
    }

    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    if (this.count >= DAROOD_DAILY_LIMIT) {
      void this.flush();
    } else {
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null;
        void this.flush();
      }, IDLE_FLUSH_MS);
    }
    return true;
  }

  public async flush(opts?: { keepalive?: boolean }): Promise<void> {
    if (Platform.OS !== 'web') return;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.refreshPktDayIfNeeded();
    const delta = this.count - this.syncedCount;
    if (delta <= 0 || this.inFlight) return;
    const clampedDelta = Math.min(DAROOD_DAILY_LIMIT, delta);

    this.inFlight = true;
    this.syncing = true;
    const targetSynced = this.syncedCount + clampedDelta;
    this.emit();

    try {
      const origin = getApiOrigin();
      const res = await fetch(`${origin}/api/darood`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta: clampedDelta }),
        keepalive: Boolean(opts?.keepalive),
      });
      if (res.ok) {
        this.syncedCount = Math.max(this.syncedCount, targetSynced);
        writeLocalProgress(this.pktDate, this.count, this.syncedCount);
        const body = await res.json().catch(() => null);
        if (body && typeof body.globalTotal === 'number') {
          const remainingLocal = Math.max(0, this.count - this.syncedCount);
          this.globalTotal = Math.max(this.globalTotal, Math.floor(body.globalTotal) + remainingLocal);
        }
      }
    } catch {
      // Leave syncedCount unchanged so next close / idle / unload retries cleanly
    } finally {
      this.inFlight = false;
      this.syncing = false;
      this.emit();
    }
  }
}

export const daroodStore = new DaroodCounterStore();
