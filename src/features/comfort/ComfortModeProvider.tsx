/**
 * Comfort View Provider (`ComfortModeProvider.tsx`)
 *
 * Calm, spacious typography and 56px hit-target mode for households and elders.
 * Never labeled "Senior Mode" or "Old People Mode" — always `Comfort View`.
 * Persisted locally in localStorage and synced cleanly when prefs sync runs.
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import './comfortMode.css';

export const COMFORT_VIEW_STORAGE_KEY = 'taffarus_comfort_view_v1';

export function readComfortViewPref(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const raw = window.localStorage.getItem(COMFORT_VIEW_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function applyComfortViewAttribute(enabled: boolean): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-comfort', enabled ? 'true' : 'false');
  }
}

interface ComfortModeContextValue {
  comfortView: boolean;
  setComfortView: (next: boolean) => void;
  toggleComfortView: () => void;
}

const ComfortModeContext = createContext<ComfortModeContextValue>({
  comfortView: false,
  setComfortView: () => {},
  toggleComfortView: () => {},
});

const listeners = new Set<(enabled: boolean) => void>();

export function setGlobalComfortView(next: boolean): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(COMFORT_VIEW_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore quota errors
    }
  }
  applyComfortViewAttribute(next);
  listeners.forEach((fn) => fn(next));
}

export const ComfortModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [comfortView, setState] = useState<boolean>(() => readComfortViewPref());

  useEffect(() => {
    applyComfortViewAttribute(comfortView);
  }, [comfortView]);

  useEffect(() => {
    const onChange = (next: boolean) => setState(next);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const setComfortView = useCallback((next: boolean) => {
    setGlobalComfortView(next);
  }, []);

  const toggleComfortView = useCallback(() => {
    setGlobalComfortView(!readComfortViewPref());
  }, []);

  return (
    <ComfortModeContext.Provider value={{ comfortView, setComfortView, toggleComfortView }}>
      {children}
    </ComfortModeContext.Provider>
  );
};

export function useComfortMode(): ComfortModeContextValue {
  return useContext(ComfortModeContext);
}
