import { useEffect, useState } from 'react';
import { AccessibilityInfo, I18nManager, Platform } from 'react-native';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Unified reduced-motion hook for Native (AccessibilityInfo) and Web/Tauri (matchMedia).
 * Zero reanimated runtime dependency so cold-start bundle stays lean.
 */
export function useTaffarusReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
      setReduced(mediaQuery.matches);

      const handleChange = (event: MediaQueryListEvent) => {
        setReduced(event.matches);
      };

      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
      }

      // Legacy Safari/WebView fallback
      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }

    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduced(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduced(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

/**
 * Resolves effective RTL direction without coupling primitives to a provider.
 * Callers should pass explicit `isRtl` when a scoped dir container differs from document/app dir.
 */
export function resolveTaffarusIsRtl(explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const docDir = document.documentElement?.dir;
    if (docDir === 'rtl') return true;
    if (docDir === 'ltr') return false;
  }
  return I18nManager.isRTL;
}
