import { Platform } from 'react-native';

export const OPS_API_BASE = 'https://ops-api.taffarus.com';

export interface OpsEdgeState {
  version: number;
  updatedAt: number;
  modules: Record<string, boolean>;
  versions: {
    android: { min: string; latest: string; force: boolean };
    desktop: { min: string; latest: string; force: boolean };
  };
  banner: {
    enabled: boolean;
    message: string;
    linkUrl: string | null;
    platforms: string[];
    countries: string[];
  };
  supporterPrompt: {
    enabled: boolean;
    cooldownHours: number;
    minSessions: number;
    regions: string[];
  };
  security: {
    strictTurnstile: boolean;
    scraperShieldMode: 'normal' | 'strict';
  };
  storageOverrides: Record<string, string>;
}

export interface OpsBootstrapSnapshot {
  state: OpsEdgeState | null;
  broadcasts: unknown[];
  runtime: Record<string, unknown> | null;
  discovery: Record<string, unknown> | null;
  badges: Record<string, string>;
  tadabburHotfixes: {
    manifestVersion: number;
    entries: Array<{
      id: string;
      module: string;
      refKey: string;
      locale: string;
      arabicText: string | null;
      bodyText: string | null;
      sourceCitation: string;
      published: boolean;
      verified: boolean;
      revision: number;
      updatedAt: number;
    }>;
    wordSync: Array<{
      id: string;
      reciterId: string;
      surahNumber: number;
      url: string;
      revision: number;
    }>;
  } | null;
  loadedAt: number;
}

export type OpsTelemetryEventType =
  | 'play_start'
  | 'play_complete'
  | 'read_open'
  | 'clip_view'
  | 'search'
  | 'user_register'
  | 'report_submit';

export interface OpsTelemetryEvent {
  eventType: OpsTelemetryEventType;
  contentType: string;
  entityId: string;
  locale?: string;
  userIdHash?: string;
  durationSeconds?: number;
}

let cachedSnapshot: OpsBootstrapSnapshot | null = null;
let inflightBootstrap: Promise<OpsBootstrapSnapshot> | null = null;
const telemetryQueue: Array<OpsTelemetryEvent & { platform: 'web' | 'android' | 'desktop' }> = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function detectClientPlatform(): 'web' | 'android' | 'desktop' {
  if (Platform.OS === 'android') return 'android';
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    return 'desktop';
  }
  return 'web';
}

async function fetchJsonOrNull<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${OPS_API_BASE}${path}`);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Non-blocking ecosystem boot hook for Web (`taffarus.com`), Expo Android,
 * and Tauri Desktop. Reads only CDN-cached `/v1/edge/*` endpoints.
 */
export async function initOpsEdgeBridge(force = false): Promise<OpsBootstrapSnapshot> {
  const now = Date.now();
  if (!force && cachedSnapshot && now - cachedSnapshot.loadedAt < 60_000) {
    return cachedSnapshot;
  }
  if (inflightBootstrap && !force) return inflightBootstrap;

  inflightBootstrap = (async () => {
    const [state, broadcastsRes, discovery, badges, tadabburHotfixes] =
      await Promise.all([
        fetchJsonOrNull<OpsEdgeState>('/v1/edge/state'),
        fetchJsonOrNull<{ broadcasts?: unknown[]; runtime?: Record<string, unknown> }>(
          '/v1/edge/broadcasts'
        ),
        fetchJsonOrNull<Record<string, unknown>>('/v1/edge/discovery'),
        fetchJsonOrNull<Record<string, string>>('/v1/edge/badges'),
        fetchJsonOrNull<OpsBootstrapSnapshot['tadabburHotfixes']>(
          '/v1/edge/tadabbur/hotfixes'
        ),
      ]);

    const snapshot: OpsBootstrapSnapshot = {
      state,
      broadcasts: Array.isArray(broadcastsRes?.broadcasts)
        ? broadcastsRes.broadcasts
        : [],
      runtime: broadcastsRes?.runtime ?? null,
      discovery,
      badges: badges ?? {},
      tadabburHotfixes,
      loadedAt: Date.now(),
    };
    cachedSnapshot = snapshot;
    inflightBootstrap = null;
    return snapshot;
  })();

  return inflightBootstrap;
}

export function getOpsSnapshot(): OpsBootstrapSnapshot | null {
  return cachedSnapshot;
}

export function isOpsModuleEnabled(moduleKey: string): boolean {
  const val = cachedSnapshot?.state?.modules?.[moduleKey];
  return val !== false;
}

export function resolveOpsMediaUrl(entityId: string, fallbackUrl: string): string {
  return cachedSnapshot?.state?.storageOverrides?.[entityId] ?? fallbackUrl;
}

export function getOpsVerifiedBadge(creatorId: string): string | null {
  return cachedSnapshot?.badges?.[creatorId] ?? null;
}

export function getTadabburHotfix(entryId: string) {
  return (
    cachedSnapshot?.tadabburHotfixes?.entries?.find((e) => e.id === entryId) ??
    null
  );
}

/**
 * Batched, non-blocking telemetry emitter. Never throws or blocks playback/reading.
 */
export function trackOpsEvent(event: OpsTelemetryEvent): void {
  if (telemetryQueue.length >= 100) return;
  telemetryQueue.push({ ...event, platform: detectClientPlatform() });

  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const batch = telemetryQueue.splice(0, 50);
    if (batch.length === 0) return;
    fetch(`${OPS_API_BASE}/v1/public/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: batch }),
      keepalive: true,
    }).catch(() => undefined);
  }, 5000);
}

export async function submitOpsReport(input: {
  surface: string;
  targetType: string;
  targetId: string;
  category: string;
  userNote?: string;
  reporterId?: string | null;
  guestEmail?: string | null;
  context?: Record<string, unknown>;
  contentSnapshot?: unknown;
  screenshotR2Key?: string | null;
  voiceR2Key?: string | null;
}) {
  const res = await fetch(`${OPS_API_BASE}/v1/public/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function trackOpsReport(trackingCode: string) {
  const res = await fetch(
    `${OPS_API_BASE}/v1/public/reports/track/${encodeURIComponent(trackingCode)}`
  );
  return res.json();
}

export async function submitOpsReportReply(trackingCode: string, reply: string) {
  const res = await fetch(
    `${OPS_API_BASE}/v1/public/reports/track/${encodeURIComponent(trackingCode)}/reply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply }),
    }
  );
  return res.json();
}

export async function getOpsAppeal(actionId: string, token: string) {
  const res = await fetch(
    `${OPS_API_BASE}/v1/public/appeals/${encodeURIComponent(actionId)}?t=${encodeURIComponent(token)}`
  );
  return res.json();
}

export async function submitOpsAppeal(
  actionId: string,
  token: string,
  explanation: string
) {
  const res = await fetch(
    `${OPS_API_BASE}/v1/public/appeals/${encodeURIComponent(actionId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, explanation }),
    }
  );
  return res.json();
}

export async function fetchOpsNotices(supabaseJwt: string) {
  const res = await fetch(`${OPS_API_BASE}/v1/public/notices`, {
    headers: { Authorization: `Bearer ${supabaseJwt}` },
  });
  return res.json();
}

export async function markOpsNoticeRead(supabaseJwt: string, noticeId: string) {
  const res = await fetch(
    `${OPS_API_BASE}/v1/public/notices/${encodeURIComponent(noticeId)}/read`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${supabaseJwt}` },
    }
  );
  return res.json();
}
