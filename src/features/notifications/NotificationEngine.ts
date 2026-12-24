/**
 * Taffarus Global Notification Engine — Local-First Store, Permission Gate,
 * Cross-Platform Adapters (Web, Android, Tauri v2), & YugabyteDB Worker Sync.
 *
 * ZERO cold-start OS permission prompts.
 * ZERO GPS prompt on boot (silently bootstraps via Cloudflare /api/location/bootstrap).
 * ZERO Supabase client — talks exclusively to Worker YSQL endpoints.
 */

import {
  createDefaultNotificationPrefs,
  resolveRegionalPrayerDefaults,
} from './PrayerHijriEngine';
import {
  buildRollingTadabburSchedule,
  recordDriftOutcome,
  snoozeReminderAfterNextSalah,
} from './TadabburCompanionEngine';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isCapacitorNative, isTauriDesktop } from '../../platform/detect';
import type {
  CreatorBellMode,
  NotificationPermissionState,
  NotificationPrefs,
  ScheduledTadabburReminder,
  ServerNotificationItem,
  TadabburReadingContext,
} from './types';

interface LawaihSilentNotificationBridge {
  checkNotificationPermission(): Promise<{ state?: string; granted?: boolean }>;
  requestNotificationPermission(): Promise<{ state?: string; granted?: boolean }>;
}

const LawaihSilentNotif = registerPlugin<LawaihSilentNotificationBridge>('LawaihSilent');

function normalizeBridgePermission(raw: { state?: string; granted?: boolean } | null | undefined): NotificationPermissionState {
  if (!raw) return 'unsupported';
  if (raw.granted || raw.state === 'granted') return 'granted';
  if (raw.state === 'denied') return 'denied';
  if (raw.state === 'default' || raw.state === 'prompt') return 'default';
  return 'default';
}

function isAndroidCapacitor(): boolean {
  try {
    return isCapacitorNative() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export const NOTIF_PREFS_LS_KEY = 'taffarus_notif_prefs_v1';
export const NOTIF_CONTEXT_LS_KEY = 'taffarus_notif_tadabbur_ctx_v1';
export const NOTIF_CHANNELS = {
  tadabbur: {
    id: 'taffarus_tadabbur',
    name: 'Ibadah & Tadabbur Reminders',
    description: 'Calm prayer-aware Quran, Jummah Al-Kahf, and Al-Mulk reminders.',
  },
  creators: {
    id: 'taffarus_creators',
    name: 'Creators & Community',
    description: 'Batched updates from scholars and creators you follow.',
  },
} as const;

export interface NotificationEngineSnapshot {
  hydrated: boolean;
  prefs: NotificationPrefs;
  context: TadabburReadingContext;
  scheduled: ScheduledTadabburReminder[];
  serverItems: ServerNotificationItem[];
  unreadCount: number;
  permission: NotificationPermissionState;
  lastServerSyncAt: string | null;
  loadingServer: boolean;
  permissionPromptOpen: boolean;
  pendingPermissionReason: string | null;
}

function defaultContext(): TadabburReadingContext {
  return {
    quranLastRead: null,
    kahfLastAyah: 1,
    kahfCompletedThisFriday: false,
    mulkReadToday: false,
    activeBook: null,
    activityDatesIso: [],
    ignoredDriftCount: 0,
    recentPhraseIds: {},
  };
}

function safeReadLs<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteLs(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function readCurrentOsPermission(): NotificationPermissionState {
  try {
    if (isAndroidCapacitor() || isTauriDesktop()) {
      // Exact native state is resolved asynchronously via refreshOsPermission()
      return 'default';
    }
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

export async function getPermissionState(): Promise<NotificationPermissionState> {
  try {
    if (isAndroidCapacitor()) {
      const res = await LawaihSilentNotif.checkNotificationPermission();
      return normalizeBridgePermission(res);
    }
    if (isTauriDesktop()) {
      const tauriCore = await import('@tauri-apps/api/core').catch(() => null);
      if (tauriCore) {
        const granted = await tauriCore
          .invoke<boolean | null>('plugin:notification|is_permission_granted')
          .catch(() => null);
        if (granted === true) return 'granted';
        if (granted === false) return 'default';
      }
      return readCurrentOsPermission();
    }
    return readCurrentOsPermission();
  } catch {
    return 'unsupported';
  }
}

export async function requestPermission(): Promise<NotificationPermissionState> {
  try {
    if (isAndroidCapacitor()) {
      const res = await LawaihSilentNotif.requestNotificationPermission();
      return normalizeBridgePermission(res);
    }
    if (isTauriDesktop()) {
      const tauriCore = await import('@tauri-apps/api/core').catch(() => null);
      if (tauriCore) {
        const result = await tauriCore
          .invoke<string>('plugin:notification|request_permission')
          .catch(() => null);
        if (result === 'granted') return 'granted';
        if (result === 'denied') return 'denied';
        if (result === 'default' || result === 'prompt') return 'default';
      }
      if (typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function') {
        const webRes = await Notification.requestPermission();
        return webRes === 'granted' ? 'granted' : webRes === 'denied' ? 'denied' : 'default';
      }
      return 'unsupported';
    }
    if (typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function') {
      const result = await Notification.requestPermission();
      return result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'default';
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

function readHostLanguage(): string {
  try {
    if (typeof document !== 'undefined') {
      const lang = document.documentElement?.lang || '';
      if (lang.toLowerCase().startsWith('ur')) return 'ur';
    }
  } catch {
    // ignore
  }
  return 'en';
}

function readTadabburReadingFromLocalStorage(): Partial<TadabburReadingContext> {
  const out: Partial<TadabburReadingContext> = {};
  const unified = safeReadLs<{
    positions?: Record<string, { title?: string; route?: string; pageNumber?: number; updatedAt?: number; itemId?: string }>;
  }>('tadabbur_unified_reading_progress_v1');

  const qPos = unified?.positions?.quran;
  if (qPos?.route) {
    const m = qPos.route.match(/\/quran\/(\d{1,3})(?:\/(\d{1,3})|\?ayah=(\d{1,3}))?/);
    if (m) {
      out.quranLastRead = {
        surahNum: Number(m[1]) || 1,
        surahName: qPos.title || `Surah ${m[1]}`,
        ayahNum: Number(m[2] || m[3]) || 1,
        updatedAtMs: Number(qPos.updatedAt) || Date.now(),
      };
    }
  }
  const bPos = unified?.positions?.books;
  if (bPos?.itemId && bPos.pageNumber && bPos.pageNumber > 1) {
    out.activeBook = {
      bookId: bPos.itemId,
      title: bPos.title || 'Book',
      page: bPos.pageNumber,
      totalPages: Math.max(bPos.pageNumber + 10, 100),
      sessionDurationMin: 5,
      pausedAtMs: Number(bPos.updatedAt) || Date.now(),
    };
  }
  return out;
}

async function resolveApiOrigin(): Promise<string> {
  try {
    const mod = await import('../../platform/detect');
    return mod.getApiOrigin();
  } catch {
    return '';
  }
}

export class GlobalNotificationEngine {
  private prefs: NotificationPrefs = createDefaultNotificationPrefs();
  private context: TadabburReadingContext = defaultContext();
  private scheduled: ScheduledTadabburReminder[] = [];
  private serverItems: ServerNotificationItem[] = [];
  private unreadCount = 0;
  private permission: NotificationPermissionState = 'default';
  private lastServerSyncAt: string | null = null;
  private loadingServer = false;
  private hydrated = false;
  private permissionPromptOpen = false;
  private pendingPermissionReason: string | null = null;

  private authToken: string | null = null;
  private userId: string | null = null;
  private readonly listeners = new Set<() => void>();
  private cachedSnapshot: NotificationEngineSnapshot | null = null;
  private webTimerIds: ReturnType<typeof setTimeout>[] = [];
  private prefsPushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.permission = readCurrentOsPermission();
  }

  private emit(): void {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // isolate subscriber errors
      }
    }
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): NotificationEngineSnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    this.cachedSnapshot = {
      hydrated: this.hydrated,
      prefs: this.prefs,
      context: this.context,
      scheduled: this.scheduled,
      serverItems: this.serverItems,
      unreadCount: this.unreadCount,
      permission: this.permission,
      lastServerSyncAt: this.lastServerSyncAt,
      loadingServer: this.loadingServer,
      permissionPromptOpen: this.permissionPromptOpen,
      pendingPermissionReason: this.pendingPermissionReason,
    };
    return this.cachedSnapshot;
  };

  /**
   * Hydrates locally WITHOUT ever triggering GPS or OS Notification permission prompts.
   * Silently bootstraps regional prayer defaults from Cloudflare `/api/location/bootstrap`.
   */
  public async hydrate(): Promise<void> {
    if (this.hydrated) return;
    const storedPrefs = safeReadLs<Partial<NotificationPrefs>>(NOTIF_PREFS_LS_KEY);
    const storedCtx = safeReadLs<Partial<TadabburReadingContext>>(NOTIF_CONTEXT_LS_KEY);
    const localProgress = readTadabburReadingFromLocalStorage();

    if (storedPrefs) {
      this.prefs = { ...createDefaultNotificationPrefs(), ...storedPrefs };
    }
    this.context = {
      ...defaultContext(),
      ...(storedCtx || {}),
      quranLastRead: storedCtx?.quranLastRead || localProgress.quranLastRead || null,
      activeBook: storedCtx?.activeBook || localProgress.activeBook || null,
    };
    this.permission = readCurrentOsPermission();
    this.rescheduleRollingWindow();
    this.hydrated = true;
    this.emit();

    // Silent Cloudflare request.cf location bootstrap if user has never picked a city manually
    if (!storedPrefs?.city) {
      void this.bootstrapLocationSilently();
    }

    // Resolve true native OS permission asynchronously without prompting
    if (isAndroidCapacitor() || isTauriDesktop()) {
      void this.refreshOsPermission();
    }
  }

  public async refreshOsPermission(): Promise<NotificationPermissionState> {
    const state = await getPermissionState();
    if (state !== this.permission) {
      this.permission = state;
      this.rescheduleRollingWindow();
      this.emit();
    }
    return this.permission;
  }

  public async bootstrapLocationSilently(): Promise<void> {
    try {
      const origin = await resolveApiOrigin();
      const res = await fetch(`${origin}/api/location/bootstrap`);
      if (!res.ok) return;
      const env = await res.json();
      const d = env?.data;
      if (!d?.country_code) return;
      const reg = resolveRegionalPrayerDefaults(d.country_code);
      this.prefs = {
        ...this.prefs,
        country_code: String(d.country_code).toUpperCase(),
        city: d.city || this.prefs.city,
        latitude: Number(d.latitude) || this.prefs.latitude,
        longitude: Number(d.longitude) || this.prefs.longitude,
        timezone: d.timezone || this.prefs.timezone,
        calc_method: d.calc_method || reg.calc_method,
        madhab: d.madhab || reg.madhab,
        jamaat_offsets: d.jamaat_offsets || reg.jamaat_offsets,
        country_hijri_offset: typeof d.hijri_offset === 'number' ? d.hijri_offset : reg.default_hijri_offset,
      };
      safeWriteLs(NOTIF_PREFS_LS_KEY, this.prefs);
      this.rescheduleRollingWindow();
      this.emit();
    } catch {
      // Offline — keep Pakistan-first defaults cleanly
    }
  }

  public bindAuth(session: { userId: string; accessToken: string } | null): void {
    this.userId = session?.userId || null;
    this.authToken = session?.accessToken || null;
    if (!session) {
      this.serverItems = [];
      this.unreadCount = 0;
      this.lastServerSyncAt = null;
      this.emit();
      return;
    }
    void this.fetchServerInbox();
  }

  public updatePrefs(patch: Partial<NotificationPrefs>): void {
    this.prefs = { ...this.prefs, ...patch };
    safeWriteLs(NOTIF_PREFS_LS_KEY, this.prefs);
    this.rescheduleRollingWindow();
    this.emit();

    if (this.authToken) {
      if (this.prefsPushTimer) clearTimeout(this.prefsPushTimer);
      this.prefsPushTimer = setTimeout(() => {
        void this.pushPrefsToServer();
      }, 600);
    }
  }

  public updateReadingContext(patch: Partial<TadabburReadingContext>): void {
    this.context = { ...this.context, ...patch };
    safeWriteLs(NOTIF_CONTEXT_LS_KEY, this.context);
    this.rescheduleRollingWindow();
    this.emit();
  }

  public recordTadabburOpened(): void {
    const today = new Date().toISOString().slice(0, 10);
    const dates = Array.from(new Set([today, ...this.context.activityDatesIso])).slice(0, 30);
    this.updateReadingContext({
      activityDatesIso: dates,
      ignoredDriftCount: recordDriftOutcome(this.context.ignoredDriftCount, 'opened'),
    });
  }

  public markSurahKahfCompleted(completed = true): void {
    this.updateReadingContext({
      kahfCompletedThisFriday: completed,
      ...(completed ? { kahfLastAyah: 110 } : {}),
    });
  }

  public markSurahMulkReadToday(read = true): void {
    this.updateReadingContext({ mulkReadToday: read });
  }

  public snoozeAfterNextSalah(reminderId: string): void {
    const idx = this.scheduled.findIndex((r) => r.id === reminderId);
    if (idx < 0) return;
    const snoozed = snoozeReminderAfterNextSalah(this.scheduled[idx], new Date(), this.prefs);
    this.scheduled = [...this.scheduled];
    this.scheduled[idx] = snoozed;
    this.scheduled.sort((a, b) => a.fireAtMs - b.fireAtMs);
    this.emit();
  }

  private clearWebTimers(): void {
    for (const id of this.webTimerIds) clearTimeout(id);
    this.webTimerIds = [];
  }

  public rescheduleRollingWindow(): void {
    const { reminders, nextRecentPhraseIds } = buildRollingTadabburSchedule({
      nowDate: new Date(),
      prefs: this.prefs,
      context: this.context,
      lang: readHostLanguage(),
      daysAhead: 7,
    });
    this.scheduled = reminders;
    this.context = { ...this.context, recentPhraseIds: nextRecentPhraseIds };
    safeWriteLs(NOTIF_CONTEXT_LS_KEY, this.context);

    // Schedule lightweight open-tab Web / Tauri timer for the next upcoming reminder within 12h
    this.clearWebTimers();
    if (this.permission === 'granted' && typeof window !== 'undefined') {
      const nowMs = Date.now();
      for (const rem of reminders.slice(0, 3)) {
        const delta = rem.fireAtMs - nowMs;
        if (delta > 5_000 && delta <= 12 * 3_600_000) {
          this.webTimerIds.push(
            setTimeout(() => {
              void this.fireForegroundOsNotification(rem);
            }, delta)
          );
        }
      }
    }
  }

  private async fireForegroundOsNotification(rem: ScheduledTadabburReminder): Promise<void> {
    if (this.permission !== 'granted') return;
    try {
      // Tauri v2 native desktop notification when running inside Tauri
      if (typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__)) {
        const tauriNotif = await import('@tauri-apps/api/core').catch(() => null);
        if (tauriNotif) {
          await tauriNotif.invoke('plugin:notification|notify', {
            options: { title: rem.title, body: rem.body },
          }).catch(() => {});
          return;
        }
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const n = new Notification(rem.title, { body: rem.body, tag: rem.id });
        n.onclick = () => {
          window.focus?.();
          if (rem.deepLink.startsWith('/')) {
            window.history.pushState({}, '', rem.deepLink);
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        };
      }
    } catch {
      // never throw on OS delivery failure
    }
  }

  /**
   * Contextual pre-prompt ONLY (never called on cold start).
   */
  public openContextualPermissionPrompt(reason: string): void {
    if (this.permission === 'granted') return;
    this.permissionPromptOpen = true;
    this.pendingPermissionReason = reason;
    this.emit();
  }

  public dismissContextualPermissionPrompt(): void {
    this.permissionPromptOpen = false;
    this.pendingPermissionReason = null;
    this.emit();
  }

  public async requestOsPermissionExplicitly(): Promise<NotificationPermissionState> {
    this.permissionPromptOpen = false;
    this.pendingPermissionReason = null;
    this.permission = await requestPermission();
    this.rescheduleRollingWindow();
    this.emit();
    return this.permission;
  }

  public async fetchServerInbox(world: 'all' | 'creators' | 'community' = 'all'): Promise<void> {
    if (!this.authToken) return;
    this.loadingServer = true;
    this.emit();
    try {
      const origin = await resolveApiOrigin();
      const res = await fetch(`${origin}/api/notifications?world=${encodeURIComponent(world)}&limit=30`, {
        headers: { Authorization: `Bearer ${this.authToken}` },
      });
      if (!res.ok) return;
      const env = await res.json();
      if (env?.ok && env?.data) {
        this.serverItems = Array.isArray(env.data.items) ? env.data.items : [];
        this.unreadCount = Math.max(0, Number(env.data.unread_count) || 0);
        this.lastServerSyncAt = new Date().toISOString();
      }
    } catch {
      // Offline — keep existing inbox
    } finally {
      this.loadingServer = false;
      this.emit();
    }
  }

  public async markReadOptimistic(ids: string[] | 'all'): Promise<void> {
    if (ids === 'all') {
      this.serverItems = this.serverItems.map((i) => ({ ...i, is_read: true }));
      this.unreadCount = 0;
    } else {
      const set = new Set(ids);
      let decremented = 0;
      this.serverItems = this.serverItems.map((i) => {
        if (set.has(i.id) && !i.is_read) {
          decremented += 1;
          return { ...i, is_read: true };
        }
        return i;
      });
      this.unreadCount = Math.max(0, this.unreadCount - decremented);
    }
    this.emit();
    if (!this.authToken) return;
    try {
      const origin = await resolveApiOrigin();
      await fetch(`${origin}/api/notifications/read`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authToken}`,
        },
        body: JSON.stringify(ids === 'all' ? { all: true } : { ids }),
      });
    } catch {
      // keep optimistic UI
    }
  }

  public async setCreatorBellMode(creatorId: string, bellMode: CreatorBellMode): Promise<void> {
    if (bellMode !== 'off' && this.permission === 'default') {
      this.openContextualPermissionPrompt('Receive grouped updates when this creator shares new content.');
    }
    if (!this.authToken) return;
    try {
      const origin = await resolveApiOrigin();
      await fetch(`${origin}/api/notifications/creator-bell`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authToken}`,
        },
        body: JSON.stringify({ creator_id: creatorId, bell_mode: bellMode }),
      });
    } catch {
      // ignore offline error
    }
  }

  private async pushPrefsToServer(): Promise<void> {
    if (!this.authToken) return;
    try {
      const origin = await resolveApiOrigin();
      await fetch(`${origin}/api/notifications/prefs`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authToken}`,
        },
        body: JSON.stringify({
          country_code: this.prefs.country_code,
          city: this.prefs.city,
          latitude: this.prefs.latitude,
          longitude: this.prefs.longitude,
          timezone: this.prefs.timezone,
          calc_method: this.prefs.calc_method,
          madhab: this.prefs.madhab,
          hijri_manual_offset: this.prefs.hijri_manual_offset,
          jamaat_offsets_json: this.prefs.jamaat_offsets,
          post_jamaat_delay_min: this.prefs.post_jamaat_delay_min,
          tadabbur_enabled: this.prefs.tadabbur_enabled,
          tadabbur_tone: this.prefs.tadabbur_tone,
          tadabbur_prayers_enabled: this.prefs.tadabbur_prayers_enabled,
          jummah_kahf_enabled: this.prefs.jummah_kahf_enabled,
          nightly_mulk_enabled: this.prefs.nightly_mulk_enabled,
          bedtime_local: this.prefs.bedtime_local,
          drift_nudge_enabled: this.prefs.drift_nudge_enabled,
          sacred_nights_enabled: this.prefs.sacred_nights_enabled,
          creators_enabled: this.prefs.creators_enabled,
          community_enabled: this.prefs.community_enabled,
          quiet_hours_start: this.prefs.quiet_hours_start,
          quiet_hours_end: this.prefs.quiet_hours_end,
          daily_push_cap: this.prefs.daily_push_cap,
        }),
      });
    } catch {
      // local prefs remain authoritative offline
    }
  }

  public getAuthUserId(): string | null {
    return this.userId;
  }
}

export const notificationEngine = new GlobalNotificationEngine();
