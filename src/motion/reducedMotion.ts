import { useEffect, useState } from 'react';
import { I18nManager, Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Unified reduced-motion hook for Native (Reanimated) and Web/Tauri (matchMedia).
 * SSR-safe: defaults to false before hydration on web and updates via live listener.
 *
 * Policy: drop spatial movement (scale, translateX, translateY) and preserve
 * crisp 120ms opacity/color transitions so UI state stays legible.
 */
export function useTaffarusReducedMotion(): boolean {
  const nativeReduced = useReducedMotion();
  const [webReduced, setWebReduced] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (typeof window.matchMedia !== 'function') return;

    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    setWebReduced(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setWebReduced(event.matches);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }

    // Legacy Safari/WebView fallback
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  return Platform.OS === 'web' ? webReduced : Boolean(nativeReduced);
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
