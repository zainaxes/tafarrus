import React from 'react';
import { applyWebThemeMode } from '../../theme/tokens';
import { useWebThemeMode } from '../../theme/useWebThemeMode';
import { SolarIcon } from '../icons/SolarIcons';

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
      <SolarIcon name={dark ? 'sun' : 'moon'} weight="LineDuotone" size={20} color="currentColor" />
    </button>
  );
}
