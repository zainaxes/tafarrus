import React, { createContext, useContext, useMemo, useState } from 'react';
import { shouldHideGlobalTopBar, type ShellRouteMeta } from '../utils/phase1ShellLogic';

export interface AppShellLayoutContextValue {
  /**
   * When true, AppShell hides the Global Top Bar so full-screen Index/Reader
   * surfaces never double-stack headers (Phase 3 reader hook; defaults to false).
   */
  hideGlobalTopBar: boolean;
  setHideGlobalTopBar: (hide: boolean) => void;
  routeMeta: ShellRouteMeta;
  setRouteMeta: (meta: ShellRouteMeta) => void;
  effectiveHideGlobalTopBar: boolean;
}

const AppShellLayoutContext = createContext<AppShellLayoutContextValue>({
  hideGlobalTopBar: false,
  setHideGlobalTopBar: () => {},
  routeMeta: { hideGlobalTopBar: false },
  setRouteMeta: () => {},
  effectiveHideGlobalTopBar: false,
});

export const AppShellLayoutProvider: React.FC<{
  children: React.ReactNode;
  initialHideGlobalTopBar?: boolean;
}> = ({ children, initialHideGlobalTopBar = false }) => {
  const [hideGlobalTopBar, setHideGlobalTopBar] = useState<boolean>(initialHideGlobalTopBar);
  const [routeMeta, setRouteMeta] = useState<ShellRouteMeta>({ hideGlobalTopBar: false });

  const effectiveHideGlobalTopBar = shouldHideGlobalTopBar(hideGlobalTopBar, routeMeta);

  const value = useMemo<AppShellLayoutContextValue>(
    () => ({
      hideGlobalTopBar,
      setHideGlobalTopBar,
      routeMeta,
      setRouteMeta,
      effectiveHideGlobalTopBar,
    }),
    [hideGlobalTopBar, routeMeta, effectiveHideGlobalTopBar]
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
