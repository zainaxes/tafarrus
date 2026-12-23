/**
 * Lightweight persisted UI display preferences (monochrome / anti-clutter controls).
 *
 * - `showHomeRecommendations`: Controls both the top Home prayer-cycle recommendation strip
 *   (`LivingHomeHero`) and the "Continue listening" resume card on Home. Default: `true`.
 * - `showMiniPlayerOnReturn`: Controls whether returning visitors automatically get the
 *   floating mini-player bar restored from the last session before pressing Play.
 *   Default: `false` (Home already surfaces Continue listening/reading without duplicating it).
 */

import { useEffect, useState } from 'react';

export const SHOW_HOME_RECS_KEY = 'taffarus_show_home_recs_v1';
export const SHOW_MINI_PLAYER_ON_RETURN_KEY = 'taffarus_show_mini_player_on_return_v1';

export interface UiPreferences {
  showHomeRecommendations: boolean;
  showMiniPlayerOnReturn: boolean;
  autoDownloadOnRepeatVisit: boolean;
}

export const AUTO_DOWNLOAD_KEY = 'taffarus_auto_download_v1';

const DEFAULT_PREFS: UiPreferences = {
  showHomeRecommendations: true,
  showMiniPlayerOnReturn: false,
  autoDownloadOnRepeatVisit: true,
};

type Listener = (prefs: UiPreferences) => void;
const listeners = new Set<Listener>();

function readBool(key: string, fallback: boolean): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeBool(key: string, value: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getUiPreferences(): UiPreferences {
  return {
    showHomeRecommendations: readBool(SHOW_HOME_RECS_KEY, DEFAULT_PREFS.showHomeRecommendations),
    showMiniPlayerOnReturn: readBool(SHOW_MINI_PLAYER_ON_RETURN_KEY, DEFAULT_PREFS.showMiniPlayerOnReturn),
    autoDownloadOnRepeatVisit: readBool(AUTO_DOWNLOAD_KEY, DEFAULT_PREFS.autoDownloadOnRepeatVisit),
  };
}

function emit(): void {
  const snap = getUiPreferences();
  listeners.forEach((fn) => fn(snap));
}

export function setShowHomeRecommendations(enabled: boolean): void {
  writeBool(SHOW_HOME_RECS_KEY, enabled);
  emit();
}

export function setShowMiniPlayerOnReturn(enabled: boolean): void {
  writeBool(SHOW_MINI_PLAYER_ON_RETURN_KEY, enabled);
  emit();
}

export function setAutoDownloadOnRepeatVisit(enabled: boolean): void {
  writeBool(AUTO_DOWNLOAD_KEY, enabled);
  emit();
}

export function subscribeUiPreferences(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUiPreferences(): UiPreferences {
  const [prefs, setPrefs] = useState<UiPreferences>(() => getUiPreferences());
  useEffect(() => {
    setPrefs(getUiPreferences());
    return subscribeUiPreferences(setPrefs);
  }, []);
  return prefs;
}
