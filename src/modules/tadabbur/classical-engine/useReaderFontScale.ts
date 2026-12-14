/**
 * Taffarus Tadabbur — Proportional Font Scaling Store (`useReaderFontScale`)
 *
 * Persists user step (`0..6`, default `2`) in `localStorage` (+ silent Supabase
 * account sync when signed in) and clamps resolved pixel sizes strictly per
 * viewport breakpoint:
 *   - Mobile (< 640px):   16px–26px
 *   - Tablet (640–1023px): 18px–30px
 *   - Desktop (>= 1024px): 20px–36px
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { creatorSupabase } from '../../../services/creatorService';
import {
  DEFAULT_FONT_SCALE_STEP,
  MAX_FONT_SCALE_STEP,
  MIN_FONT_SCALE_STEP,
  READER_FONT_SCALE_STORAGE_KEY,
  buildFontScaleCssVars,
  clampFontScaleStep,
  resolveFontMetrics,
} from './engineLogic';
import type { FontScaleStep, ResolvedFontMetrics } from './types';

import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  writeLocalPrefTimestamp,
} from '../state/tadabburSyncLogic';

const FONT_SYNC_EVENT = 'taffarus:classical-font-scale-change';
const REMOTE_FONT_KEY = 'tadabbur_font_scale';
const fontMetaExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

function readStoredFontScale(): FontScaleStep {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_FONT_SCALE_STEP;
    }
    const raw = window.localStorage.getItem(READER_FONT_SCALE_STORAGE_KEY);
    if (raw === null) return DEFAULT_FONT_SCALE_STEP;
    return clampFontScaleStep(Number(raw));
  } catch {
    return DEFAULT_FONT_SCALE_STEP;
  }
}

function writeStoredFontScale(step: FontScaleStep, updatedAt = Date.now()): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(READER_FONT_SCALE_STORAGE_KEY, String(step));
    writeLocalPrefTimestamp(REMOTE_FONT_KEY, updatedAt);
  } catch {
    // ignore storage errors
  }
}

function readViewportWidth(): number {
  if (typeof window === 'undefined') return 1280;
  return window.innerWidth || 1280;
}

export interface UseReaderFontScaleResult {
  step: FontScaleStep;
  metrics: ResolvedFontMetrics;
  cssVars: Record<string, string>;
  setStep: (next: number) => void;
  increase: () => void;
  decrease: () => void;
  canIncrease: boolean;
  canDecrease: boolean;
}

export function useReaderFontScale(): UseReaderFontScaleResult {
  const [step, setStepState] = useState<FontScaleStep>(() => readStoredFontScale());
  const [viewportWidth, setViewportWidth] = useState<number>(() => readViewportWidth());
  const hasAuthSessionRef = useRef<boolean>(false);

  const pushFontScaleToProfile = useCallback(
    (next: FontScaleStep, updatedAt = Date.now()) => {
      enqueueTadabburMetadataSync(
        REMOTE_FONT_KEY,
        next,
        updatedAt,
        fontMetaExecutor,
        hasAuthSessionRef.current
      );
    },
    []
  );

  useEffect(() => {
    let active = true;

    const reconcileSession = (
      user: { user_metadata?: Record<string, unknown> | null } | null | undefined
    ) => {
      hasAuthSessionRef.current = Boolean(user);
      if (!user) return;
      const meta = (user.user_metadata ?? null) as Record<string, unknown> | null;
      const remote = meta?.[REMOTE_FONT_KEY];
      const localRaw =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(READER_FONT_SCALE_STORAGE_KEY)
          : null;
      const hasLocal = localRaw !== null && Number.isFinite(Number(localRaw));
      const hasRemote = typeof remote === 'number' && Number.isFinite(remote);

      const decision = reconcileTimestampedPreference<FontScaleStep>({
        hasLocal,
        localValue: hasLocal ? clampFontScaleStep(Number(localRaw)) : null,
        localUpdatedAt: readLocalPrefTimestamp(REMOTE_FONT_KEY),
        hasRemote,
        remoteValue: hasRemote ? clampFontScaleStep(remote as number) : null,
        remoteUpdatedAt: readRemotePrefTimestamp(meta, REMOTE_FONT_KEY),
      });

      if (decision.action === 'apply_remote' && decision.resolvedValue !== null) {
        setStepState(decision.resolvedValue);
        writeStoredFontScale(decision.resolvedValue, decision.resolvedUpdatedAt);
      } else if (decision.action === 'push_remote' && decision.resolvedValue !== null) {
        pushFontScaleToProfile(decision.resolvedValue, decision.resolvedUpdatedAt);
      }
    };

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileSession(data?.session?.user);
      })
      .catch(() => {
        // guest / offline
      });

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      reconcileSession(session?.user);
    });

    const onResize = () => {
      setViewportWidth(readViewportWidth());
    };

    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<FontScaleStep>).detail;
      setStepState(clampFontScaleStep(detail));
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === READER_FONT_SCALE_STORAGE_KEY) {
        setStepState(readStoredFontScale());
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onResize, { passive: true });
      window.addEventListener(FONT_SYNC_EVENT, onCustomSync as EventListener);
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onResize);
        window.removeEventListener(FONT_SYNC_EVENT, onCustomSync as EventListener);
        window.removeEventListener('storage', onStorage);
      }
    };
  }, [pushFontScaleToProfile]);

  const setStep = useCallback(
    (nextRaw: number) => {
      const clamped = clampFontScaleStep(nextRaw);
      const now = Date.now();
      setStepState(clamped);
      writeStoredFontScale(clamped, now);
      pushFontScaleToProfile(clamped, now);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent<FontScaleStep>(FONT_SYNC_EVENT, { detail: clamped })
        );
      }
    },
    [pushFontScaleToProfile]
  );

  const increase = useCallback(() => {
    setStep(Math.min(MAX_FONT_SCALE_STEP, step + 1));
  }, [step, setStep]);

  const decrease = useCallback(() => {
    setStep(Math.max(MIN_FONT_SCALE_STEP, step - 1));
  }, [step, setStep]);

  const metrics = useMemo(
    () => resolveFontMetrics(step, viewportWidth),
    [step, viewportWidth]
  );

  const cssVars = useMemo(() => buildFontScaleCssVars(metrics), [metrics]);

  return {
    step,
    metrics,
    cssVars,
    setStep,
    increase,
    decrease,
    canIncrease: !metrics.isMax,
    canDecrease: !metrics.isMin,
  };
}
