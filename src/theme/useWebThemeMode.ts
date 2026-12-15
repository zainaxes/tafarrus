import { useSyncExternalStore } from 'react';
import { getStoredThemeMode, type TaffarusThemeMode } from './tokens';

function subscribe(notify: () => void) {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {};
  }
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function readMode(): TaffarusThemeMode {
  const mode = typeof document !== 'undefined' && document.documentElement.dataset.theme;
  return mode === 'light' || mode === 'dark' ? mode : getStoredThemeMode();
}

// The header, account menu and Tadabbur can each change the same root theme.
export function useWebThemeMode(): TaffarusThemeMode {
  return useSyncExternalStore(subscribe, readMode, getStoredThemeMode);
}
