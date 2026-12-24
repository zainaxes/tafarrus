/**
 * CollisionAwarePopover (`CollisionAwarePopover.tsx`)
 *
 * Portal-based floating popover & mobile bottom sheet:
 *  - Renders into `document.fullscreenElement || document.body` so parent `overflow: hidden` never clips menus.
 *  - Dynamically flips above/below and clamps within 10px of the active `visualViewport`.
 *  - On narrow screens (< 640px), presents as a clean monochrome bottom sheet above soft keyboards & safe-areas.
 *  - Propagates `data-paper-theme`, `dir`, and `--paper-*` CSS tokens from the anchor subtree into the portal.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeFloatingRect, type FloatingPositionResult } from '../utils/floatingPosition';

const PAPER_CSS_VARS = [
  '--paper-bg',
  '--paper-surface',
  '--paper-surface-elevated',
  '--paper-ink',
  '--paper-ink-muted',
  '--paper-accent',
  '--paper-highlight',
  '--paper-border-primary',
  '--paper-border-secondary',
] as const;

export interface CollisionAwarePopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
  menuWidth?: number;
  menuHeight?: number;
  align?: 'start' | 'end';
  gap?: number;
  padding?: number;
  mobileSheetBreakpoint?: number;
  ariaLabel?: string;
  role?: 'listbox' | 'menu' | 'dialog';
  testId?: string;
  className?: string;
  zIndex?: number;
  /** Optional sheet title shown on mobile bottom sheet (< 640px) */
  sheetTitle?: string;
}

interface InheritedThemeContext {
  paperTheme: string | null;
  dir: 'ltr' | 'rtl';
  cssVars: Record<string, string>;
}

function readInheritedTheme(el: HTMLElement | null): InheritedThemeContext {
  if (!el || typeof window === 'undefined') {
    return { paperTheme: null, dir: 'ltr', cssVars: {} };
  }
  const themedAncestor = el.closest('[data-paper-theme]') as HTMLElement | null;
  const paperTheme = themedAncestor?.getAttribute('data-paper-theme') || null;
  const computed = window.getComputedStyle(themedAncestor || el);
  const dir = computed.direction === 'rtl' ? 'rtl' : 'ltr';
  const cssVars: Record<string, string> = {};
  for (const token of PAPER_CSS_VARS) {
    const val = computed.getPropertyValue(token).trim();
    if (val) cssVars[token] = val;
  }
  return { paperTheme, dir, cssVars };
}

export const CollisionAwarePopover: React.FC<CollisionAwarePopoverProps> = ({
  open,
  onClose,
  anchorRef,
  children,
  menuWidth = 260,
  menuHeight = 320,
  align = 'start',
  gap = 6,
  padding = 10,
  mobileSheetBreakpoint = 640,
  ariaLabel,
  role,
  testId,
  className,
  zIndex = 9995,
  sheetTitle,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<FloatingPositionResult | null>(null);
  const [themeCtx, setThemeCtx] = useState<InheritedThemeContext>({
    paperTheme: null,
    dir: 'ltr',
    cssVars: {},
  });

  const recompute = useCallback(() => {
    if (typeof window === 'undefined') return;
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportWidth = vv?.width ?? window.innerWidth;
    const viewportHeight = vv?.height ?? window.innerHeight;
    const viewportOffsetTop = vv?.offsetTop ?? 0;
    const viewportOffsetLeft = vv?.offsetLeft ?? 0;
    const inherited = readInheritedTheme(anchor);
    setThemeCtx(inherited);

    const next = computeFloatingRect({
      anchorRect: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      },
      menuWidth,
      menuHeight,
      viewportWidth,
      viewportHeight,
      viewportOffsetTop,
      viewportOffsetLeft,
      align,
      dir: inherited.dir,
      gap,
      padding,
      mobileSheetBreakpoint,
    });
    setPos(next);
  }, [anchorRef, menuWidth, menuHeight, align, gap, padding, mobileSheetBreakpoint]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    recompute();
  }, [open, recompute]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    const onViewportChange = () => recompute();

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onViewportChange);
    vv?.addEventListener('scroll', onViewportChange);

    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      vv?.removeEventListener('resize', onViewportChange);
      vv?.removeEventListener('scroll', onViewportChange);
    };
  }, [open, onClose, anchorRef, recompute]);

  if (!open || typeof document === 'undefined') return null;

  const portalTarget = document.fullscreenElement || document.body;
  const computedPos = pos || {
    top: 48,
    left: 10,
    width: menuWidth,
    maxHeight: menuHeight,
    placement: 'bottom' as const,
    isBottomSheet: typeof window !== 'undefined' && window.innerWidth < mobileSheetBreakpoint,
  };

  const inheritedStyle = themeCtx.cssVars as React.CSSProperties;

  if (computedPos.isBottomSheet) {
    return createPortal(
      <div
        data-paper-theme={themeCtx.paperTheme || undefined}
        dir={themeCtx.dir}
        style={{
          ...inheritedStyle,
          position: 'fixed',
          inset: 0,
          zIndex,
          backgroundColor: 'rgba(0, 0, 0, 0.44)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          paddingBottom: 'var(--vv-keyboard-inset, 0px)',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={panelRef}
          role={role}
          aria-label={ariaLabel}
          data-testid={testId}
          data-popover-mode="sheet"
          className={`taffarus-sheet-enter ${className || ''}`.trim()}
          style={{
            width: '100%',
            maxHeight: computedPos.maxHeight,
            borderTopLeftRadius: 14,
            borderTopRightRadius: 14,
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
            backgroundColor: 'var(--paper-surface-elevated, #141416)',
            color: 'var(--paper-ink, #F5F5F5)',
            borderTop: '1px solid var(--paper-border-primary, rgba(255,255,255,0.12))',
            paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              paddingTop: 8,
              paddingBottom: sheetTitle ? 6 : 4,
              flexShrink: 0,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                width: 34,
                height: 4,
                borderRadius: 2,
                backgroundColor: 'var(--paper-border-secondary, rgba(142,150,150,0.45))',
              }}
            />
            {sheetTitle ? (
              <div
                style={{
                  width: '100%',
                  padding: '8px 16px 2px',
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--paper-ink-muted, #8E9696)',
                  textAlign: 'start',
                  boxSizing: 'border-box',
                }}
              >
                {sheetTitle}
              </div>
            ) : null}
          </div>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {children}
          </div>
        </div>
      </div>,
      portalTarget
    );
  }

  return createPortal(
    <div
      data-paper-theme={themeCtx.paperTheme || undefined}
      dir={themeCtx.dir}
      style={{
        ...inheritedStyle,
        position: 'fixed',
        top: computedPos.top,
        left: computedPos.left,
        width: computedPos.width,
        maxHeight: computedPos.maxHeight,
        zIndex,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-label={ariaLabel}
        data-testid={testId}
        data-popover-mode={computedPos.placement}
        className={`taffarus-popover-enter ${className || ''}`.trim()}
        style={{
          width: '100%',
          maxHeight: computedPos.maxHeight,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {children}
      </div>
    </div>,
    portalTarget
  );
};
