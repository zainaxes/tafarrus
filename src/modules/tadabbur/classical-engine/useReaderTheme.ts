/**
 * Taffarus Tadabbur — Classical Paper Theme Store (`useReaderTheme`)
 *
 * Manages the 3 classical paper themes (`ivory`, `dark`, `sepia`) with:
 *  - Instant `localStorage` persistence
 *  - Same-tab & cross-tab synchronization
 *  - Silent Supabase account profile sync (`user_metadata.tadabbur_paper_theme`) when signed in
 *  - CSS custom property map for zero-restyle consumption across all classical primitives
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWebThemeMode } from '../../../theme/useWebThemeMode';
import { applyWebThemeMode } from '../../../theme/tokens';
import { creatorSupabase } from '../../../services/creatorService';
import {
  READER_PAPER_THEMES,
  READER_THEME_STORAGE_KEY,
  READER_THEME_TOKENS,
  buildReaderThemeCssVars,
  isValidReaderPaperTheme,
  resolveInitialPaperTheme,
} from './engineLogic';
import type { ReaderPaperTheme, ReaderThemeTokens } from './types';

import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  writeLocalPrefTimestamp,
} from '../state/tadabburSyncLogic';

const THEME_SYNC_EVENT = 'taffarus:classical-paper-theme-change';
const REMOTE_THEME_KEY = 'tadabbur_paper_theme';
const themeMetaExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

function readStoredPaperTheme(fallbackTheme: ReaderPaperTheme): ReaderPaperTheme {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallbackTheme;
    }
    return resolveInitialPaperTheme(
      window.localStorage.getItem(READER_THEME_STORAGE_KEY),
      fallbackTheme
    );
  } catch {
    return fallbackTheme;
  }
}

function writeStoredPaperTheme(theme: ReaderPaperTheme, updatedAt = Date.now()): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(READER_THEME_STORAGE_KEY, theme);
    writeLocalPrefTimestamp(REMOTE_THEME_KEY, updatedAt);
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export interface UseReaderThemeResult {
  theme: ReaderPaperTheme;
  tokens: ReaderThemeTokens;
  cssVars: Record<string, string>;
  setTheme: (next: ReaderPaperTheme) => void;
  cycleTheme: () => void;
  allThemes: readonly ReaderPaperTheme[];
}

export function useReaderTheme(
  defaultPaper?: ReaderPaperTheme
): UseReaderThemeResult {
  const mode = useWebThemeMode();
  const fallbackTheme = defaultPaper ?? (mode === 'light' ? 'ivory' : 'dark');
  const [theme, setThemeState] = useState<ReaderPaperTheme>(() =>
    readStoredPaperTheme(fallbackTheme)
  );
  const hasAuthSessionRef = useRef<boolean>(false);

  const pushThemeToProfile = useCallback(
    (next: ReaderPaperTheme, updatedAt = Date.now()) => {
      enqueueTadabburMetadataSync(
        REMOTE_THEME_KEY,
        next,
        updatedAt,
        themeMetaExecutor,
        hasAuthSessionRef.current
      );
    },
    []
  );

  useEffect(() => {
    // Follow app theme changes until the reader has an explicit paper preference.
    setThemeState(readStoredPaperTheme(fallbackTheme));
    let active = true;

    const reconcileSession = (
      user: { user_metadata?: Record<string, unknown> | null } | null | undefined
    ) => {
      hasAuthSessionRef.current = Boolean(user);
      if (!user) return;
      const meta = (user.user_metadata ?? null) as Record<string, unknown> | null;
      const remote = meta?.[REMOTE_THEME_KEY];
      const localRaw =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(READER_THEME_STORAGE_KEY)
          : null;
      const hasLocal = isValidReaderPaperTheme(localRaw);
      const hasRemote = isValidReaderPaperTheme(remote);

      const decision = reconcileTimestampedPreference<ReaderPaperTheme>({
        hasLocal,
        localValue: hasLocal ? (localRaw as ReaderPaperTheme) : null,
        localUpdatedAt: readLocalPrefTimestamp(REMOTE_THEME_KEY),
        hasRemote,
        remoteValue: hasRemote ? (remote as ReaderPaperTheme) : null,
        remoteUpdatedAt: readRemotePrefTimestamp(meta, REMOTE_THEME_KEY),
      });

      if (decision.action === 'apply_remote' && decision.resolvedValue) {
        setThemeState(decision.resolvedValue);
        writeStoredPaperTheme(decision.resolvedValue, decision.resolvedUpdatedAt);
      } else if (decision.action === 'push_remote' && decision.resolvedValue) {
        pushThemeToProfile(decision.resolvedValue, decision.resolvedUpdatedAt);
      }
    };

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileSession(data?.session?.user);
      })
      .catch(() => {
        // guest / offline mode
      });

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      reconcileSession(session?.user);
    });

    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<ReaderPaperTheme>).detail;
      if (isValidReaderPaperTheme(detail)) {
        setThemeState(detail);
      }
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === READER_THEME_STORAGE_KEY) {
        setThemeState(readStoredPaperTheme(fallbackTheme));
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(THEME_SYNC_EVENT, onCustomSync as EventListener);
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener(THEME_SYNC_EVENT, onCustomSync as EventListener);
        window.removeEventListener('storage', onStorage);
      }
    };
  }, [fallbackTheme, pushThemeToProfile]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      applyWebThemeMode(theme === 'dark' ? 'dark' : 'light');
    }
  }, [theme]);

  const setTheme = useCallback(
    (next: ReaderPaperTheme) => {
      if (!isValidReaderPaperTheme(next)) return;
      const now = Date.now();
      setThemeState(next);
      writeStoredPaperTheme(next, now);
      pushThemeToProfile(next, now);
      if (typeof document !== 'undefined') {
        applyWebThemeMode(next === 'dark' ? 'dark' : 'light');
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent<ReaderPaperTheme>(THEME_SYNC_EVENT, { detail: next })
        );
      }
    },
    [pushThemeToProfile]
  );

  const cycleTheme = useCallback(() => {
    const idx = READER_PAPER_THEMES.indexOf(theme);
    const next = READER_PAPER_THEMES[(idx + 1) % READER_PAPER_THEMES.length];
    setTheme(next);
  }, [theme, setTheme]);

  const tokens = READER_THEME_TOKENS[theme];
  const cssVars = useMemo(() => buildReaderThemeCssVars(theme), [theme]);

  return {
    theme,
    tokens,
    cssVars,
    setTheme,
    cycleTheme,
    allThemes: READER_PAPER_THEMES,
  };
}
