/**
 * Taffarus Cross-Platform Runtime Enforcement Guard (Web, Android, Tauri)
 *
 * Reads the single authoritative `/api/v1/config` payload backed by `ops_system_config`
 * and enforces:
 *  - Maintenance Mode gate (exempting /admin & /ops so operators can always recover)
 *  - Minimum supported app version force-update gate across Web, Android, and Tauri
 *  - Signup & Upload kill switches
 *  - Suspended / Session-Revoked API response detection
 */

export type ClientPlatform = 'web' | 'android' | 'tauri';

export interface AuthoritativeRuntimeConfig {
  maintenance_mode: boolean;
  maintenance_message: string;
  signups_enabled: boolean;
  uploads_enabled: boolean;
  comments_enabled: boolean;
  announcement_banner: string;
  seasonal_theme: string;
  min_supported_version_web: string;
  min_supported_version_android: string;
  min_supported_version_tauri: string;
  force_update_url: string;
  feature_flags: Record<string, boolean | string | number>;
  version: number;
  updated_at?: string;
}

export interface RuntimePolicyVerdict {
  blocked: boolean;
  gate: 'maintenance' | 'force_update' | null;
  signupsEnabled: boolean;
  uploadsEnabled: boolean;
  commentsEnabled: boolean;
  message: string;
  updateUrl: string;
  requiredVersion: string | null;
  announcementBanner: string;
}

export const DEFAULT_RUNTIME_CONFIG: AuthoritativeRuntimeConfig = {
  maintenance_mode: false,
  maintenance_message: 'Taffarus is undergoing scheduled maintenance. Please check back shortly.',
  signups_enabled: true,
  uploads_enabled: true,
  comments_enabled: true,
  announcement_banner: '',
  seasonal_theme: 'emerald',
  min_supported_version_web: '1.0.0',
  min_supported_version_android: '1.0.0',
  min_supported_version_tauri: '1.0.0',
  force_update_url: 'https://taffarus.com/download',
  feature_flags: {},
  version: 1,
};

function parseSemverParts(version: string): [number, number, number] {
  const cleaned = String(version || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = cleaned.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const [aMaj, aMin, aPat] = parseSemverParts(a);
  const [bMaj, bMin, bPat] = parseSemverParts(b);
  if (aMaj !== bMaj) return aMaj < bMaj ? -1 : 1;
  if (aMin !== bMin) return aMin < bMin ? -1 : 1;
  if (aPat !== bPat) return aPat < bPat ? -1 : 1;
  return 0;
}

export function isVersionBelowMinimum(currentVersion: string, minVersion: string): boolean {
  if (!minVersion || !String(minVersion).trim()) return false;
  return compareSemver(currentVersion, minVersion) < 0;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Evaluates authoritative runtime config for the current platform, app version, and route.
 */
export function evaluateRuntimePolicy(
  config: Partial<AuthoritativeRuntimeConfig> | null | undefined,
  context: { platform: ClientPlatform; appVersion: string; pathname?: string }
): RuntimePolicyVerdict {
  const cfg: AuthoritativeRuntimeConfig = {
    ...DEFAULT_RUNTIME_CONFIG,
    ...(config || {}),
  };
  const path = String(context.pathname || '/').toLowerCase();
  const isOpsRoute = path === '/admin' || path.startsWith('/admin/') || path === '/ops' || path.startsWith('/ops/');

  const minVersion =
    context.platform === 'android'
      ? cfg.min_supported_version_android
      : context.platform === 'tauri'
        ? cfg.min_supported_version_tauri
        : cfg.min_supported_version_web;

  const updateUrl = isSafeHttpUrl(cfg.force_update_url)
    ? cfg.force_update_url
    : 'https://taffarus.com/download';

  if (cfg.maintenance_mode && !isOpsRoute) {
    return {
      blocked: true,
      gate: 'maintenance',
      signupsEnabled: false,
      uploadsEnabled: false,
      commentsEnabled: false,
      message: cfg.maintenance_message || DEFAULT_RUNTIME_CONFIG.maintenance_message,
      updateUrl,
      requiredVersion: null,
      announcementBanner: cfg.announcement_banner || '',
    };
  }

  if (!isOpsRoute && isVersionBelowMinimum(context.appVersion, minVersion)) {
    return {
      blocked: true,
      gate: 'force_update',
      signupsEnabled: cfg.signups_enabled,
      uploadsEnabled: cfg.uploads_enabled,
      commentsEnabled: cfg.comments_enabled,
      message: `Please update Taffarus to version ${minVersion} or newer to continue.`,
      updateUrl,
      requiredVersion: minVersion,
      announcementBanner: cfg.announcement_banner || '',
    };
  }

  return {
    blocked: false,
    gate: null,
    signupsEnabled: cfg.signups_enabled !== false,
    uploadsEnabled: cfg.uploads_enabled !== false,
    commentsEnabled: cfg.comments_enabled !== false,
    message: '',
    updateUrl,
    requiredVersion: null,
    announcementBanner: cfg.announcement_banner || '',
  };
}

/**
 * Detects server-side ban / suspension / session-revocation enforcement responses.
 */
export function isAccountRevokedResponse(
  status: number,
  payload: { code?: string; error?: string } | null | undefined
): { revoked: boolean; code: 'ACCOUNT_SUSPENDED' | 'SESSION_REVOKED' | 'ACCOUNT_DELETED' | null; message: string } {
  const code = String(payload?.code || '').toUpperCase();
  if (code === 'ACCOUNT_SUSPENDED' || code === 'SESSION_REVOKED' || code === 'ACCOUNT_DELETED') {
    return {
      revoked: true,
      code: code as 'ACCOUNT_SUSPENDED' | 'SESSION_REVOKED' | 'ACCOUNT_DELETED',
      message: String(payload?.error || 'Your session is no longer active.'),
    };
  }
  if (status === 403 && /suspend|banned/i.test(String(payload?.error || ''))) {
    return {
      revoked: true,
      code: 'ACCOUNT_SUSPENDED',
      message: String(payload?.error || 'Account suspended.'),
    };
  }
  return { revoked: false, code: null, message: '' };
}

export async function fetchAuthoritativeRuntimeConfig(
  apiOrigin: string,
  timeoutMs = 5000
): Promise<AuthoritativeRuntimeConfig> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const base = String(apiOrigin || '').replace(/\/+$/, '');
    const res = await fetch(`${base}/api/v1/config`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res.ok) return { ...DEFAULT_RUNTIME_CONFIG };
    const data = await res.json();
    return {
      ...DEFAULT_RUNTIME_CONFIG,
      ...(data && typeof data === 'object' ? data : {}),
    };
  } catch {
    return { ...DEFAULT_RUNTIME_CONFIG };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
