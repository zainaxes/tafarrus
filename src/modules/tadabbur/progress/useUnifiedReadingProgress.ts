/**
 * React Hook for the Unified Continue Reading Store (All 6 Tadabbur Modules).
 * Subscribes live to both the unified progress store and legacy Quran/Hadith/Fiqh
 * continue stores so the Hub Silk Ribbon reflects updates immediately.
 */

import { useCallback, useEffect, useState } from 'react';
import { subscribeContinueStrip } from '../vaults/continueProgressStore';
import {
  getActiveContinueReadingPosition,
  resolveUnifiedReadingProgress,
  saveUnifiedReadingPosition,
  subscribeUnifiedReadingProgress,
  type TadabburReadingPosition,
  type UnifiedTadabburReadingState,
} from './unifiedReadingProgress';

export function useUnifiedReadingProgress() {
  const [state, setState] = useState<UnifiedTadabburReadingState>(() =>
    resolveUnifiedReadingProgress()
  );

  useEffect(() => {
    const sync = () => {
      setState(resolveUnifiedReadingProgress());
    };
    sync();
    const unsubUnified = subscribeUnifiedReadingProgress(sync);
    const unsubLegacy = subscribeContinueStrip(sync);
    return () => {
      unsubUnified();
      unsubLegacy();
    };
  }, []);

  const activePosition: TadabburReadingPosition | null = state.lastActiveModule
    ? state.positions[state.lastActiveModule] ?? null
    : getActiveContinueReadingPosition();

  const savePosition = useCallback(
    (
      position: Omit<TadabburReadingPosition, 'updatedAt'> & {
        updatedAt?: number;
      }
    ) => {
      saveUnifiedReadingPosition(position);
      setState(resolveUnifiedReadingProgress());
    },
    []
  );

  return {
    state,
    activePosition,
    savePosition,
  };
}
