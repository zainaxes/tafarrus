/**
 * Taffarus Tadabbur — ClassicalBookShell (Full-Screen Viewport-Locked Book Shell)
 *
 * Strictly locked to viewport height (`overflow: hidden`, flex column) with
 * three exact vertical zones:
 *   1. Top Bar Slot (48px–54px)
 *   2. Main Framed Book Canvas (`flex: 1`, `min-height: 0`, `overflow: hidden`)
 *   3. Bottom Pagination Bar Slot (48px–54px)
 *
 * On mount, invokes Phase 1's `setHideGlobalTopBar(true)` and restores
 * `setHideGlobalTopBar(false)` on unmount so zero double-stacked top bars
 * ever appear.
 */

import React, { useLayoutEffect } from 'react';
import { MOTION } from '../../../theme/tokens';
import { useAppShellLayout } from '../../../context/AppShellLayoutContext';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import type { ReaderPaperTheme } from './types';
import { buildFontScaleCssVars, buildReaderThemeCssVars } from './engineLogic';
import type { ResolvedFontMetrics } from './types';

export interface ClassicalBookShellProps {
  /** Active paper theme (`ivory`, `dark`, `sepia`) */
  paperTheme: ReaderPaperTheme;
  /** Optional resolved font metrics to expose `--reader-*` CSS custom properties */
  fontMetrics?: ResolvedFontMetrics;
  /** Top bar slot (`ClassicalIndexTopBar` or `ClassicalReaderTopBar`) */
  topBar: React.ReactNode;
  /** Optional docked slim bar directly above the bottom pagination bar (e.g. Quran Recitation controls) */
  dockedBar?: React.ReactNode;
  /** Bottom pagination bar slot (`ClassicalBottomPaginationBar`) */
  bottomBar?: React.ReactNode;
  /** Main framed book canvas (`OrnamentalBookFrame`) */
  children: React.ReactNode;
  /** Set true when rendered standalone outside AppShell to force exact `100dvh` */
  standalone?: boolean;
  /** Optional override for testId */
  testId?: string;
}

export const ClassicalBookShell: React.FC<ClassicalBookShellProps> = ({
  paperTheme,
  fontMetrics,
  topBar,
  dockedBar,
  bottomBar,
  children,
  standalone = false,
  testId = 'classical-book-shell',
}) => {
  const { acquireHideGlobalTopBar } = useAppShellLayout();
  const { dir, language, languageMeta } = useTadabburLanguage();

  useLayoutEffect(() => {
    return acquireHideGlobalTopBar();
  }, [acquireHideGlobalTopBar]);

  const themeVars = buildReaderThemeCssVars(paperTheme);
  const fontVars = fontMetrics ? buildFontScaleCssVars(fontMetrics) : {};

  return (
    <section
      data-testid={testId}
      data-paper-theme={paperTheme}
      data-book-dir={dir}
      dir={dir}
      lang={language}
      style={
        {
          ...themeVars,
          ...fontVars,
          // Strictly align legacy `--taffarus-*` theme tokens with active paper theme
          // so Dark Parchment, Ivory, and Sepia ALWAYS keep high contrast with ZERO new colors.
          '--taffarus-bg-canvas': 'var(--paper-bg)',
          '--taffarus-bg-editorial': 'var(--paper-surface)',
          '--taffarus-bg-elevated': 'var(--paper-surface-elevated)',
          '--taffarus-bg-charcoal': 'var(--paper-surface)',
          '--taffarus-text-heading': 'var(--paper-ink)',
          '--taffarus-text-primary': 'var(--paper-ink)',
          '--taffarus-text-secondary': 'var(--paper-ink-muted)',
          '--taffarus-accent-primary': 'var(--paper-accent)',
          '--taffarus-accent-on-primary': 'var(--paper-on-accent)',
          '--tadabbur-ui-font': languageMeta.fontFamily,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          width: '100%',
          height: standalone ? '100dvh' : '100%',
          maxHeight: '100dvh',
          minHeight: 0,
          overflow: 'hidden',
          backgroundColor: 'var(--paper-bg)',
          color: 'var(--paper-ink)',
          fontFamily: languageMeta.fontFamily,
          boxSizing: 'border-box',
          transition: `background-color ${MOTION.base}ms ${MOTION.easing}, color ${MOTION.base}ms ${MOTION.easing}`,
          WebkitFontSmoothing: 'antialiased',
        } as React.CSSProperties
      }
    >
      {/* Zone 1: Single-Row Localized Top Bar (48px–54px) */}
      <div
        data-testid="classical-shell-topbar-slot"
        style={{
          flexShrink: 0,
          width: '100%',
          zIndex: 30,
          boxSizing: 'border-box',
        }}
      >
        {topBar}
      </div>

      {/* Zone 2: Main Framed Book Canvas (`flex: 1`, `min-height: 0`, `overflow: hidden`) */}
      <div
        data-testid="classical-shell-canvas-slot"
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'clamp(6px, 1.4vw, 14px) clamp(8px, 2vw, 22px)',
          boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {children}
      </div>

      {/* Optional Docked Slim Bar (e.g. Quran Recitation Mini-Bar) */}
      {dockedBar ? (
        <div
          data-testid="classical-shell-dockedbar-slot"
          style={{
            flexShrink: 0,
            width: '100%',
            zIndex: 28,
            boxSizing: 'border-box',
          }}
        >
          {dockedBar}
        </div>
      ) : null}

      {/* Zone 3: Classical Bottom Pagination Bar (48px–54px) */}
      {bottomBar ? (
        <div
          data-testid="classical-shell-bottombar-slot"
          style={{
            flexShrink: 0,
            width: '100%',
            zIndex: 25,
            boxSizing: 'border-box',
          }}
        >
          {bottomBar}
        </div>
      ) : null}
    </section>
  );
};

export default ClassicalBookShell;
