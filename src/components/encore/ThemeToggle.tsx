import React from 'react';
import { applyWebThemeMode } from '../../theme/tokens';
import { useWebThemeMode } from '../../theme/useWebThemeMode';

/** Shared by both web shell layouts, including Capacitor and Tauri. */
export function ThemeToggle() {
  const dark = useWebThemeMode() === 'dark';
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
  return (
    <button
      type="button"
      className="taffarus-theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => applyWebThemeMode(dark ? 'light' : 'dark')}
    >
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
          </>
        ) : (
          <path d="M20.5 14.2A9 9 0 0 1 9.8 3.5a8.9 8.9 0 1 0 10.7 10.7Z" />
        )}
      </svg>
    </button>
  );
}
