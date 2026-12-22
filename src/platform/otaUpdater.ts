import { App as CapApp } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { check as checkTauriUpdate } from '@tauri-apps/plugin-updater';
import {
  getApiOrigin,
  getPlatform,
  isCapacitorNative,
  isTauriDesktop,
  LawaihPlatform,
  LIVE_API_ORIGIN,
} from './detect';

const MOBILE_OTA_MANIFEST_URL = `${LIVE_API_ORIGIN}/ota/manifest.json`;
const RELEASE_MANIFEST_URL = `${LIVE_API_ORIGIN}/releases/latest.json`;
const BUILD_STAMP_STORAGE_KEY = 'lawaih_web_ota_version_v1';
const AUTO_CHECK_COOLDOWN_MS = 5 * 60 * 1000;

interface LawaihNativeUpdaterBridge {
  checkAndInstallApk: (opts?: { force?: boolean }) => Promise<{
    available: boolean;
    playstore?: boolean;
    versionCode?: number;
    versionName?: string;
  }>;
  getAppBuildInfo?: () => Promise<{
    versionCode: number;
    versionName: string;
    allowInAppApkUpdate: boolean;
  }>;
}

const LawaihUpdater = registerPlugin<LawaihNativeUpdaterBridge>('LawaihUpdater');

export interface SelfHostedOtaManifest {
  version: string;
  minNativeVersion?: string;
  url: string;
  sha256?: string;
  builtAt?: string;
  notes?: string;
}

export interface UnifiedReleaseManifest {
  version: string;
  notes?: string;
  pub_date?: string;
  android?: {
    version_code?: number;
    version_name?: string;
    apk_url?: string;
  };
  ios?: {
    version?: string;
    app_store_url?: string;
    testflight_url?: string;
    ipa_url?: string;
  };
  platforms?: Record<
    string,
    {
      url?: string;
      signature?: string;
      installer_url?: string;
    }
  >;
}

export type UpdateStatusKind =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'applying'
  | 'ready'
  | 'native_available'
  | 'up_to_date'
  | 'error';

export interface UpdateSnapshot {
  status: UpdateStatusKind;
  platform: LawaihPlatform;
  channel: 'capacitor_ota' | 'android_apk' | 'tauri_desktop' | 'web_pwa';
  currentVersion: string;
  currentOtaVersion?: string;
  latestVersion?: string;
  releaseNotes?: string;
  progressPct?: number;
  downloadUrl?: string;
  message: string;
  lastCheckedAt?: number;
  readyToApply: boolean;
  applyNow?: () => Promise<void>;
}

export interface PendingUpdateState {
  ready: boolean;
  version?: string;
  notes?: string;
  downloadUrl?: string;
  isNativeInstaller?: boolean;
  applyNow: () => Promise<void>;
}

type SnapshotListener = (snapshot: UpdateSnapshot) => void;

const listeners = new Set<SnapshotListener>();
let lastAutoCheckAt = 0;
let checkInFlight: Promise<UpdateSnapshot> | null = null;
let initialized = false;

let currentSnapshot: UpdateSnapshot = {
  status: 'idle',
  platform: getPlatform(),
  channel: resolveChannel(),
  currentVersion: '1.0.32',
  message: 'Tap to check for the latest update',
  readyToApply: false,
};

function resolveChannel(): UpdateSnapshot['channel'] {
  if (isCapacitorNative()) return 'capacitor_ota';
  if (isTauriDesktop()) return 'tauri_desktop';
  return 'web_pwa';
}

function emit(patch: Partial<UpdateSnapshot>): UpdateSnapshot {
  currentSnapshot = {
    ...currentSnapshot,
    ...patch,
    platform: getPlatform(),
  };
  listeners.forEach((fn) => {
    try {
      fn(currentSnapshot);
    } catch {
      // ignore subscriber errors
    }
  });
  return currentSnapshot;
}

export function getUpdateSnapshot(): UpdateSnapshot {
  return currentSnapshot;
}

export function subscribeUpdateSnapshot(listener: SnapshotListener): () => void {
  listeners.add(listener);
  listener(currentSnapshot);
  return () => {
    listeners.delete(listener);
  };
}

function compareSemver(a: string, b: string): number {
  const cleanA = String(a || '0.0.0').replace(/^v/i, '').split('-')[0];
  const cleanB = String(b || '0.0.0').replace(/^v/i, '').split('-')[0];
  const pa = cleanA.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = cleanB.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function readStoredWebVersion(): string {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(BUILD_STAMP_STORAGE_KEY) || ''
      : '';
  } catch {
    return '';
  }
}

function writeStoredWebVersion(v: string) {
  try {
    if (typeof localStorage !== 'undefined' && v) {
      localStorage.setItem(BUILD_STAMP_STORAGE_KEY, v);
    }
  } catch {
    // ignore storage errors
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function fetchJsonNoStore<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getPlatformInstallerUrl(
  release: UnifiedReleaseManifest | null,
  platform: LawaihPlatform
): string {
  const fallback = 'https://taffarus.com/download';
  if (!release) return fallback;
  if (platform === 'android') {
    return release.android?.apk_url || fallback;
  }
  if (platform === 'ios' || platform === 'ipados') {
    return release.ios?.testflight_url || release.ios?.app_store_url || release.ios?.ipa_url || fallback;
  }
  if (platform === 'macos') {
    return (
      release.platforms?.['darwin-universal']?.installer_url ||
      release.platforms?.['darwin-universal']?.url ||
      fallback
    );
  }
  if (platform === 'windows') {
    return (
      release.platforms?.['windows-x86_64']?.installer_url ||
      release.platforms?.['windows-x86_64']?.url ||
      fallback
    );
  }
  if (platform === 'linux') {
    return (
      release.platforms?.['linux-x86_64']?.installer_url ||
      release.platforms?.['linux-x86_64']?.url ||
      fallback
    );
  }
  return fallback;
}

async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isTauriDesktop()) {
    try {
      const opener = await import('@tauri-apps/plugin-opener');
      await opener.openUrl(url);
      return;
    } catch {
      // fallback to window.location
    }
  }
  if (typeof window !== 'undefined') {
    window.location.href = url;
  }
}

async function syncWebCachesInBackground(
  nextVersion?: string,
  onProgress?: (pct: number, message: string) => void
): Promise<void> {
  if (nextVersion) {
    writeStoredWebVersion(nextVersion);
  }
  onProgress?.(20, 'Activating latest version…');
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await withTimeout(
        navigator.serviceWorker.getRegistration(),
        3000,
        'Service worker check timed out'
      );
      if (reg) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        await withTimeout(reg.update().catch(() => {}), 4000, 'Service worker update timed out');
      }
    } catch {
      // ignore SW error or timeout so reload always proceeds
    }
  }
  onProgress?.(55, 'Clearing cached files…');
  if (typeof caches !== 'undefined') {
    try {
      const keys = await withTimeout(caches.keys(), 3000, 'Cache listing timed out');
      const toDelete = keys.filter(
        (k) =>
          k.startsWith('lawaih-shell-') ||
          k.startsWith('lawaih-assets-') ||
          k.startsWith('taffarus-shell-') ||
          k.startsWith('taffarus-assets-')
      );
      await withTimeout(
        Promise.all(toDelete.map((k) => caches.delete(k).catch(() => false))),
        5000,
        'Cache cleanup timed out'
      );
    } catch {
      // ignore cache cleanup error or timeout so reload always proceeds
    }
  }
}

async function clearWebCachesAndReload(nextVersion?: string): Promise<void> {
  emit({
    status: 'applying',
    channel: 'web_pwa',
    progressPct: 12,
    message: 'Preparing update…',
  });
  await syncWebCachesInBackground(nextVersion, (pct, message) => {
    emit({
      status: 'applying',
      channel: 'web_pwa',
      progressPct: pct,
      message,
    });
  });
  emit({
    status: 'applying',
    channel: 'web_pwa',
    progressPct: 92,
    message: 'Reloading Taffarus…',
  });
  if (typeof window !== 'undefined') {
    window.location.reload();
    // Safety net: if reload is suppressed by the host webview, clear applying state instead of hanging.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    emit({
      status: 'up_to_date',
      channel: 'web_pwa',
      progressPct: 100,
      message: 'Reload manually if the update has not appeared.',
      readyToApply: false,
    });
  }
}

async function runCapacitorUpdateCheck(opts: {
  manual?: boolean;
  onUpdateReady?: (state: PendingUpdateState) => void;
}): Promise<UpdateSnapshot> {
  const platform = getPlatform();
  const appInfo = await CapApp.getInfo().catch(() => ({
    version: '1.0.0',
    build: '100',
  }));
  const nativeVersion = String(appInfo.version || '1.0.0').replace(/^v/i, '');
  const nativeBuildNum = parseInt(String(appInfo.build || '0'), 10) || 0;

  let currentBundleVer = 'builtin';
  try {
    const current = await CapacitorUpdater.current();
    currentBundleVer = current?.bundle?.version || 'builtin';
  } catch {
    // ignore
  }

  emit({
    status: 'checking',
    channel: 'capacitor_ota',
    currentVersion: nativeVersion,
    currentOtaVersion: currentBundleVer,
    progressPct: undefined,
    message: 'Checking for remote updates…',
  });

  const [otaManifest, releaseManifest] = await Promise.all([
    fetchJsonNoStore<SelfHostedOtaManifest>(MOBILE_OTA_MANIFEST_URL),
    fetchJsonNoStore<UnifiedReleaseManifest>(RELEASE_MANIFEST_URL),
  ]);

  const now = Date.now();
  const remoteNativeVersion = String(releaseManifest?.version || '').replace(/^v/i, '');
  const remoteAndroidCode = Number(releaseManifest?.android?.version_code || 0);
  const nativeBinaryNewer =
    Boolean(remoteNativeVersion && compareSemver(remoteNativeVersion, nativeVersion) > 0) ||
    (platform === 'android' && remoteAndroidCode > 0 && nativeBuildNum > 0 && remoteAndroidCode > nativeBuildNum);

  // 1) Try live OTA web bundle update first (works identically on Android, iPhone iOS, and iPadOS!)
  if (otaManifest?.version && otaManifest?.url) {
    const minNativeOk =
      !otaManifest.minNativeVersion ||
      compareSemver(nativeVersion, otaManifest.minNativeVersion) >= 0;

    if (minNativeOk && otaManifest.version !== currentBundleVer) {
      emit({
        status: 'downloading',
        channel: 'capacitor_ota',
        latestVersion: otaManifest.version,
        releaseNotes: otaManifest.notes || 'New Taffarus remote update available.',
        progressPct: 10,
        message: `Downloading update (${otaManifest.version})…`,
      });

      let progressListener: { remove: () => Promise<void> } | null = null;
      try {
        progressListener = await CapacitorUpdater.addListener('download', (info: any) => {
          const pct = Math.max(0, Math.min(100, Math.round(Number(info?.percent || 0))));
          emit({
            status: 'downloading',
            progressPct: pct,
            message: `Downloading update… ${pct}%`,
          });
        });
      } catch {
        // listener optional
      }

      try {
        const bundle = await withTimeout(
          CapacitorUpdater.download({
            url: otaManifest.url,
            version: otaManifest.version,
            ...(otaManifest.sha256 ? { checksum: otaManifest.sha256 } : {}),
          }),
          90_000,
          'Download timed out. Check your connection and try again.'
        );
        emit({
          status: 'applying',
          channel: 'capacitor_ota',
          progressPct: 92,
          message: `Preparing ${otaManifest.version}…`,
        });
        await withTimeout(
          CapacitorUpdater.set(bundle),
          20_000,
          'Could not stage downloaded update.'
        );
        const applyNow = async () => {
          emit({
            status: 'applying',
            channel: 'capacitor_ota',
            progressPct: 40,
            message: `Applying update (${otaManifest.version})…`,
          });
          await new Promise((r) => setTimeout(r, 120));
          emit({
            status: 'applying',
            channel: 'capacitor_ota',
            progressPct: 82,
            message: 'Restarting app…',
          });
          try {
            await withTimeout(
              CapacitorUpdater.reload(),
              10_000,
              'App restart timed out.'
            );
          } catch {
            if (typeof window !== 'undefined') {
              window.location.reload();
            } else {
              throw new Error('Could not restart app. Please close and reopen Taffarus.');
            }
          }
          // Safety net if native reload returns without tearing down the WebView
          await new Promise((r) => setTimeout(r, 2000));
          emit({
            status: 'up_to_date',
            channel: 'capacitor_ota',
            currentOtaVersion: otaManifest.version,
            progressPct: 100,
            message: `Update applied (${otaManifest.version}). Reopen if needed.`,
            readyToApply: false,
            applyNow: undefined,
          });
        };
        if (!opts.manual) {
          return emit({
            status: 'up_to_date',
            channel: 'capacitor_ota',
            currentVersion: nativeVersion,
            currentOtaVersion: otaManifest.version,
            latestVersion: otaManifest.version,
            releaseNotes: otaManifest.notes,
            progressPct: 100,
            message: `Staged in background (${otaManifest.version})`,
            lastCheckedAt: now,
            readyToApply: false,
            applyNow: undefined,
          });
        }
        opts.onUpdateReady?.({
          ready: true,
          version: otaManifest.version,
          notes: otaManifest.notes,
          applyNow,
        });
        return emit({
          status: 'ready',
          channel: 'capacitor_ota',
          currentVersion: nativeVersion,
          currentOtaVersion: currentBundleVer,
          latestVersion: otaManifest.version,
          releaseNotes: otaManifest.notes,
          progressPct: 100,
          message: `Update ready (${otaManifest.version})`,
          lastCheckedAt: now,
          readyToApply: true,
          applyNow,
        });
      } catch (err: any) {
        // Fall through to native APK / installer check if OTA zip fails
        if (!nativeBinaryNewer && opts.manual) {
          return emit({
            status: 'error',
            lastCheckedAt: now,
            readyToApply: false,
            message: err?.message ? `Update download failed: ${err.message}` : 'Could not download update. Try again.',
          });
        }
      } finally {
        progressListener?.remove().catch(() => {});
      }
    }
  }

  // 2) If a newer native binary exists (Android APK or iOS/iPadOS release)
  if (nativeBinaryNewer) {
    const dlUrl = getPlatformInstallerUrl(releaseManifest, platform);
    const applyNative = async () => {
      emit({
        status: 'applying',
        channel: platform === 'android' ? 'android_apk' : 'capacitor_ota',
        progressPct: 30,
        message:
          platform === 'android'
            ? 'Starting Android installer…'
            : 'Opening update download…',
      });
      if (platform === 'android') {
        try {
          const res = await withTimeout(
            LawaihUpdater.checkAndInstallApk({ force: true }),
            30_000,
            'Installer timed out.'
          );
          if (res?.available) {
            emit({
              status: 'native_available',
              channel: 'android_apk',
              progressPct: undefined,
              message: `Installer opened for v${remoteNativeVersion || nativeVersion}`,
              readyToApply: true,
              applyNow: applyNative,
            });
            return;
          }
        } catch {
          // fallback to browser APK download
        }
      }
      emit({
        status: 'applying',
        channel: platform === 'android' ? 'android_apk' : 'capacitor_ota',
        progressPct: 75,
        message: 'Opening download link…',
      });
      await openExternalUrl(dlUrl);
      emit({
        status: 'native_available',
        channel: platform === 'android' ? 'android_apk' : 'capacitor_ota',
        progressPct: undefined,
        message: 'Download opened — tap to retry if needed.',
        readyToApply: true,
        applyNow: applyNative,
      });
    };

    opts.onUpdateReady?.({
      ready: true,
      version: remoteNativeVersion || String(remoteAndroidCode),
      notes: releaseManifest?.notes,
      downloadUrl: dlUrl,
      isNativeInstaller: true,
      applyNow: applyNative,
    });

    return emit({
      status: 'native_available',
      channel: platform === 'android' ? 'android_apk' : 'capacitor_ota',
      currentVersion: nativeVersion,
      currentOtaVersion: currentBundleVer,
      latestVersion: remoteNativeVersion || undefined,
      releaseNotes: releaseManifest?.notes,
      downloadUrl: dlUrl,
      message:
        platform === 'android'
          ? `New Android app v${remoteNativeVersion} available`
          : `New Apple app v${remoteNativeVersion} available`,
      lastCheckedAt: now,
      readyToApply: true,
      applyNow: applyNative,
    });
  }

  return emit({
    status: 'up_to_date',
    channel: 'capacitor_ota',
    currentVersion: nativeVersion,
    currentOtaVersion: currentBundleVer,
    latestVersion: otaManifest?.version || remoteNativeVersion || nativeVersion,
    releaseNotes: releaseManifest?.notes,
    progressPct: undefined,
    message: `Up to date (v${nativeVersion})`,
    lastCheckedAt: now,
    readyToApply: false,
    applyNow: undefined,
  });
}

async function runTauriDesktopUpdateCheck(opts: {
  manual?: boolean;
  onUpdateReady?: (state: PendingUpdateState) => void;
}): Promise<UpdateSnapshot> {
  const platform = getPlatform();
  let currentVersion = currentSnapshot.currentVersion;
  try {
    const tauriApp = await import('@tauri-apps/api/app');
    currentVersion = await tauriApp.getVersion();
  } catch {
    // keep fallback
  }

  emit({
    status: 'checking',
    channel: 'tauri_desktop',
    currentVersion,
    progressPct: undefined,
    message: 'Checking for desktop updates…',
  });

  const now = Date.now();
  try {
    const update = await checkTauriUpdate();
    if (update?.available) {
      let downloaded = 0;
      let total = 0;
      emit({
        status: 'downloading',
        channel: 'tauri_desktop',
        latestVersion: update.version,
        releaseNotes: update.body || undefined,
        progressPct: 5,
        message: `Downloading v${update.version}…`,
      });

      await update.downloadAndInstall((event: any) => {
        if (event?.event === 'Started') {
          total = Number(event?.data?.contentLength || 0);
        } else if (event?.event === 'Progress') {
          downloaded += Number(event?.data?.chunkLength || 0);
          if (total > 0) {
            const pct = Math.max(5, Math.min(99, Math.round((downloaded / total) * 100)));
            emit({
              status: 'downloading',
              progressPct: pct,
              message: `Downloading v${update.version}… ${pct}%`,
            });
          }
        } else if (event?.event === 'Finished') {
          emit({
            status: 'downloading',
            progressPct: 100,
            message: `Installing v${update.version}…`,
          });
        }
      });

      const applyNow = async () => {
        emit({
          status: 'applying',
          channel: 'tauri_desktop',
          progressPct: 70,
          message: `Restarting to apply v${update.version}…`,
        });
        await withTimeout(relaunch(), 10_000, 'Restart timed out. Please reopen Taffarus.');
      };

      if (!opts.manual) {
        return emit({
          status: 'up_to_date',
          channel: 'tauri_desktop',
          currentVersion: update.version,
          latestVersion: update.version,
          releaseNotes: update.body || undefined,
          progressPct: 100,
          message: `Staged v${update.version} for next launch`,
          lastCheckedAt: now,
          readyToApply: false,
          applyNow: undefined,
        });
      }

      opts.onUpdateReady?.({
        ready: true,
        version: update.version,
        notes: update.body || undefined,
        applyNow,
      });

      return emit({
        status: 'ready',
        channel: 'tauri_desktop',
        currentVersion,
        latestVersion: update.version,
        releaseNotes: update.body || undefined,
        progressPct: 100,
        message: `Update ready (v${update.version})`,
        lastCheckedAt: now,
        readyToApply: true,
        applyNow,
      });
    }

    return emit({
      status: 'up_to_date',
      channel: 'tauri_desktop',
      currentVersion,
      latestVersion: currentVersion,
      message: `Up to date (v${currentVersion})`,
      lastCheckedAt: now,
      readyToApply: false,
      applyNow: undefined,
    });
  } catch {
    // Fallback to checking live release JSON (covers unsigned dev builds or signature lag)
    const release = await fetchJsonNoStore<UnifiedReleaseManifest>(RELEASE_MANIFEST_URL);
    const remoteVer = String(release?.version || '').replace(/^v/i, '');
    if (remoteVer && compareSemver(remoteVer, currentVersion) > 0 && opts.manual) {
      const dlUrl = getPlatformInstallerUrl(release, platform);
      const applyNow = async () => {
        await openExternalUrl(dlUrl);
      };
      opts.onUpdateReady?.({
        ready: true,
        version: remoteVer,
        notes: release?.notes,
        downloadUrl: dlUrl,
        isNativeInstaller: true,
        applyNow,
      });
      return emit({
        status: 'native_available',
        channel: 'tauri_desktop',
        currentVersion,
        latestVersion: remoteVer,
        releaseNotes: release?.notes,
        downloadUrl: dlUrl,
        message: `New desktop version v${remoteVer} available`,
        lastCheckedAt: now,
        readyToApply: true,
        applyNow,
      });
    }

    return emit({
      status: opts.manual ? 'up_to_date' : 'idle',
      channel: 'tauri_desktop',
      currentVersion,
      latestVersion: remoteVer || currentVersion,
      message: `Up to date (v${currentVersion})`,
      lastCheckedAt: now,
      readyToApply: false,
    });
  }
}

async function runWebPwaUpdateCheck(opts: {
  manual?: boolean;
  onUpdateReady?: (state: PendingUpdateState) => void;
}): Promise<UpdateSnapshot> {
  const apiOrigin = getApiOrigin();
  const otaUrl = apiOrigin ? `${apiOrigin}/ota/manifest.json` : '/ota/manifest.json';
  const checkUrl = apiOrigin ? `${apiOrigin}/api/check-update` : '/api/check-update';
  const storedVer = readStoredWebVersion();

  emit({
    status: 'checking',
    channel: 'web_pwa',
    currentVersion: storedVer || 'web',
    currentOtaVersion: storedVer || undefined,
    message: 'Checking for web app updates…',
  });

  // Trigger browser Service Worker update check (works on iOS Safari PWA, Android Chrome PWA, Desktop PWA)
  let swWaiting = false;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.waiting) swWaiting = true;
      }
    } catch {
      // ignore
    }
  }

  const [otaManifest, checkMeta] = await Promise.all([
    fetchJsonNoStore<SelfHostedOtaManifest>(otaUrl),
    fetchJsonNoStore<{
      latestVersionName?: string;
      latestOtaVersion?: string;
      releaseNotes?: string;
    }>(checkUrl),
  ]);

  const now = Date.now();
  const remoteOta = otaManifest?.version || checkMeta?.latestOtaVersion || '';
  const displayVer = checkMeta?.latestVersionName || remoteOta || 'latest';

  // Seed initial web version stamp on first visit without falsely prompting an update
  if (!storedVer && remoteOta) {
    writeStoredWebVersion(remoteOta);
  }

  const remoteChanged = Boolean(storedVer && remoteOta && storedVer !== remoteOta);
  if (swWaiting || remoteChanged) {
    // Sync service worker and caches silently in the background instead of forcing a restart prompt
    await syncWebCachesInBackground(remoteOta || undefined);

    if (opts.manual) {
      const applyNow = async () => {
        await clearWebCachesAndReload(remoteOta || undefined);
      };
      opts.onUpdateReady?.({
        ready: true,
        version: displayVer,
        notes: checkMeta?.releaseNotes || otaManifest?.notes,
        applyNow,
      });
      return emit({
        status: 'ready',
        channel: 'web_pwa',
        currentVersion: storedVer || displayVer,
        currentOtaVersion: storedVer || undefined,
        latestVersion: remoteOta || displayVer,
        releaseNotes: checkMeta?.releaseNotes || otaManifest?.notes,
        message: `Update ready (${remoteOta || `v${displayVer}`})`,
        lastCheckedAt: now,
        readyToApply: true,
        applyNow,
      });
    }

    return emit({
      status: 'up_to_date',
      channel: 'web_pwa',
      currentVersion: remoteOta || displayVer,
      currentOtaVersion: remoteOta || undefined,
      latestVersion: remoteOta || displayVer,
      releaseNotes: checkMeta?.releaseNotes || otaManifest?.notes,
      message: `Synced in background (${remoteOta || `v${displayVer}`})`,
      lastCheckedAt: now,
      readyToApply: false,
      applyNow: undefined,
    });
  }

  return emit({
    status: 'up_to_date',
    channel: 'web_pwa',
    currentVersion: displayVer,
    currentOtaVersion: remoteOta || storedVer || undefined,
    latestVersion: remoteOta || displayVer,
    releaseNotes: checkMeta?.releaseNotes,
    message: `Up to date (v${displayVer})`,
    lastCheckedAt: now,
    readyToApply: false,
    applyNow: undefined,
  });
}

/**
 * Manual or background update check across ALL platforms:
 * - Android & Apple iOS/iPadOS (Capacitor live OTA + Android in-app APK updater)
 * - macOS, Windows, Linux Desktop (Tauri signed auto-updater + installer fallback)
 * - Web & Installed PWAs on iPhone/Android/Desktop (Service Worker + live manifest refresh)
 */
export async function checkForAppUpdates(options?: {
  manual?: boolean;
  onUpdateReady?: (state: PendingUpdateState) => void;
}): Promise<UpdateSnapshot> {
  const manual = Boolean(options?.manual);
  const now = Date.now();
  if (!manual && now - lastAutoCheckAt < AUTO_CHECK_COOLDOWN_MS) {
    return currentSnapshot;
  }
  if (checkInFlight) {
    return checkInFlight;
  }

  lastAutoCheckAt = now;
  const run = (async () => {
    try {
      if (isCapacitorNative()) {
        return await runCapacitorUpdateCheck({
          manual,
          onUpdateReady: options?.onUpdateReady,
        });
      }
      if (isTauriDesktop()) {
        return await runTauriDesktopUpdateCheck({
          manual,
          onUpdateReady: options?.onUpdateReady,
        });
      }
      return await runWebPwaUpdateCheck({
        manual,
        onUpdateReady: options?.onUpdateReady,
      });
    } finally {
      checkInFlight = null;
    }
  })();

  checkInFlight = run;
  return run;
}

/**
 * Force-apply an available update or force-refresh the app bundle/caches manually.
 */
export async function forceRefreshAppBundle(): Promise<void> {
  emit({
    status: 'applying',
    progressPct: 10,
    message: 'Preparing update…',
  });
  try {
    if (currentSnapshot.readyToApply && currentSnapshot.applyNow) {
      await currentSnapshot.applyNow();
      return;
    }
    if (isCapacitorNative()) {
      const snap = await checkForAppUpdates({ manual: true });
      if (snap.readyToApply && snap.applyNow) {
        await snap.applyNow();
        return;
      }
      emit({
        status: 'applying',
        channel: 'capacitor_ota',
        progressPct: 75,
        message: 'Reloading app…',
      });
      try {
        await withTimeout(CapacitorUpdater.reload(), 10_000, 'Reload timed out.');
      } catch {
        if (typeof window !== 'undefined') window.location.reload();
      }
      await new Promise((r) => setTimeout(r, 2000));
      emit({
        status: 'up_to_date',
        channel: 'capacitor_ota',
        progressPct: 100,
        message: 'Up to date.',
        readyToApply: false,
      });
      return;
    }
    if (isTauriDesktop()) {
      const snap = await checkForAppUpdates({ manual: true });
      if (snap.readyToApply && snap.applyNow) {
        await snap.applyNow();
        return;
      }
      if (typeof window !== 'undefined') window.location.reload();
      return;
    }
    await clearWebCachesAndReload(currentSnapshot.latestVersion);
  } catch (err: any) {
    const msg = err?.message || 'Could not apply update. Please try again.';
    emit({
      status: 'error',
      progressPct: undefined,
      message: msg,
    });
    throw err instanceof Error ? err : new Error(msg);
  }
}

export async function initPlatformUpdater(
  onUpdateReady?: (state: PendingUpdateState) => void
): Promise<() => void> {
  if (initialized) {
    return () => {};
  }
  initialized = true;

  const cleanups: Array<() => void> = [];

  if (isCapacitorNative()) {
    try {
      await CapacitorUpdater.notifyAppReady();
    } catch {
      // Ignore if running outside updater native bridge
    }

    void checkForAppUpdates({ manual: false, onUpdateReady });
    const resumeSub = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void checkForAppUpdates({ manual: false, onUpdateReady });
      }
    });
    cleanups.push(() => {
      resumeSub.then((s) => s.remove()).catch(() => {});
    });
  } else if (isTauriDesktop()) {
    void checkForAppUpdates({ manual: false, onUpdateReady });
    const onFocus = () => {
      void checkForAppUpdates({ manual: false, onUpdateReady });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
      cleanups.push(() => window.removeEventListener('focus', onFocus));
    }
  } else if (typeof window !== 'undefined') {
    // Web & Installed PWA: activate new service workers and sync caches silently in the background
    const onSwWaiting = () => {
      void syncWebCachesInBackground(currentSnapshot.latestVersion).then(() =>
        checkForAppUpdates({ manual: false })
      );
    };

    window.addEventListener('lawaih-sw-update-ready', onSwWaiting);
    cleanups.push(() => window.removeEventListener('lawaih-sw-update-ready', onSwWaiting));

    const timer = setTimeout(() => {
      void checkForAppUpdates({ manual: false });
    }, 3500);
    cleanups.push(() => clearTimeout(timer));

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForAppUpdates({ manual: false });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  return () => {
    initialized = false;
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  };
}
