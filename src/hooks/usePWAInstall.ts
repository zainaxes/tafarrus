import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { isCapacitorNative, isTauriDesktop } from '../platform/detect';
import { detectDevice } from '../platform/installers';

const INSTALLED_STORAGE_KEY = 'taffarus_app_installed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Reliable cross-platform check for whether Taffarus is already running as an
 * installed native app (Android/iOS/Desktop) or standalone PWA.
 */
export function isAppRunningInstalled(): boolean {
  if (Platform.OS !== 'web') return true;
  if (typeof window === 'undefined') return false;

  if (isCapacitorNative() || isTauriDesktop()) return true;

  try {
    if (/^(capacitor|tauri|file):/i.test(window.location?.protocol || '')) {
      return true;
    }
  } catch {
    // ignore
  }

  try {
    if (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: minimal-ui)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      window.matchMedia?.('(display-mode: window-controls-overlay)').matches
    ) {
      return true;
    }
  } catch {
    // ignore
  }

  if ((window.navigator as unknown as { standalone?: boolean })?.standalone === true) {
    return true;
  }

  try {
    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      return true;
    }
  } catch {
    // ignore
  }

  try {
    if (window.localStorage?.getItem(INSTALLED_STORAGE_KEY) === '1') {
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

function markAppInstalled(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    }
  } catch {
    // ignore
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isAppRunningInstalled());
  const [isIOS, setIsIOS] = useState(false);
  const [isWebOnline, setIsWebOnline] = useState(
    Platform.OS === 'web' && typeof navigator !== 'undefined'
      ? navigator.onLine
      : true
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const syncInstalled = () => {
      if (isAppRunningInstalled()) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };
    syncInstalled();

    const ua = (window.navigator.userAgent || '').toLowerCase();
    setIsIOS(detectDevice(ua, navigator.maxTouchPoints) === 'ios');

    const onBeforeInstall = (e: Event) => {
      if (isAppRunningInstalled()) {
        setIsInstalled(true);
        return;
      }
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      markAppInstalled();
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mqStandalone = window.matchMedia?.('(display-mode: standalone)');
    const onModeChange = () => syncInstalled();
    mqStandalone?.addEventListener?.('change', onModeChange);

    const onOnline = () => setIsWebOnline(true);
    const onOffline = () => setIsWebOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      mqStandalone?.removeEventListener?.('change', onModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      markAppInstalled();
      setIsInstalled(true);
      setDeferredPrompt(null);
      return 'accepted';
    }
    return 'dismissed';
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS,
    isWebOnline,
    install,
  };
}
