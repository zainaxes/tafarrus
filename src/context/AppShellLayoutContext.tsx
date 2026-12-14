import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { shouldHideGlobalTopBar, type ShellRouteMeta } from '../utils/phase1ShellLogic';

export interface AppShellLayoutContextValue {
  /**
   * When true, AppShell hides the Global Top Bar so full-screen Index/Reader
   * surfaces never double-stack headers (Phase 3 reader hook; defaults to false).
   */
  hideGlobalTopBar: boolean;
  setHideGlobalTopBar: (hide: boolean) => void;
  /**
   * Ref-counted lock used by full-screen ClassicalBookShell views so navigating
   * directly between Index and Reader never drops the hidden state during route transitions.
   */
  acquireHideGlobalTopBar: () => () => void;
  routeMeta: ShellRouteMeta;
  setRouteMeta: (meta: ShellRouteMeta) => void;
  effectiveHideGlobalTopBar: boolean;
}

const AppShellLayoutContext = createContext<AppShellLayoutContextValue>({
  hideGlobalTopBar: false,
  setHideGlobalTopBar: () => {},
  acquireHideGlobalTopBar: () => () => {},
  routeMeta: { hideGlobalTopBar: false },
  setRouteMeta: () => {},
  effectiveHideGlobalTopBar: false,
});

export const AppShellLayoutProvider: React.FC<{
  children: React.ReactNode;
  initialHideGlobalTopBar?: boolean;
}> = ({ children, initialHideGlobalTopBar = false }) => {
  const [hideGlobalTopBar, setHideGlobalTopBar] = useState<boolean>(initialHideGlobalTopBar);
  const [hiddenLockCount, setHiddenLockCount] = useState<number>(0);
  const [routeMeta, setRouteMeta] = useState<ShellRouteMeta>({ hideGlobalTopBar: false });

  const acquireHideGlobalTopBar = useCallback(() => {
    setHiddenLockCount((c) => c + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      setHiddenLockCount((c) => Math.max(0, c - 1));
    };
  }, []);

  const effectiveHideGlobalTopBar = shouldHideGlobalTopBar(
    hideGlobalTopBar || hiddenLockCount > 0,
    routeMeta
  );

  const value = useMemo<AppShellLayoutContextValue>(
    () => ({
      hideGlobalTopBar,
      setHideGlobalTopBar,
      acquireHideGlobalTopBar,
      routeMeta,
      setRouteMeta,
      effectiveHideGlobalTopBar,
    }),
    [hideGlobalTopBar, acquireHideGlobalTopBar, routeMeta, effectiveHideGlobalTopBar]
  );

  return (
    <AppShellLayoutContext.Provider value={value}>
      {children}
    </AppShellLayoutContext.Provider>
  );
};

export function useAppShellLayout(): AppShellLayoutContextValue {
  return useContext(AppShellLayoutContext);
}
