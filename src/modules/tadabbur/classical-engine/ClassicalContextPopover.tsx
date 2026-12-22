/**
 * Taffarus Tadabbur — ClassicalContextPopover (Boundary-Safe Selection Popover)
 *
 * Floating parchment card styled with the active paper theme (`ivory`, `dark`,
 * `sepia`) and a crisp `#767676` / `--paper-accent` border. Positions above or
 * below tapped word/Ayah coordinates and clamps strictly inside the ornamental
 * frame / viewport bounds on mobile and desktop. Closes on outside tap, Escape
 * key, or page turn.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { computeClampedPopoverPosition } from './engineLogic';
import type {
  ClampedPopoverPosition,
  ContainerBoundsRect,
  PopoverAnchorRect,
} from './types';

export interface ClassicalContextPopoverProps {
  open: boolean;
  anchorRect: PopoverAnchorRect | null;
  /** Optional bounding container (e.g., OrnamentalBookFrame ref). Falls back to viewport. */
  boundaryRef?: React.RefObject<HTMLElement | null>;
  /** Current page key — changing pages dismisses the popover automatically */
  pageKey?: string | number;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: number;
  safeTopOffset?: number;
  testId?: string;
}

export const ClassicalContextPopover: React.FC<ClassicalContextPopoverProps> = ({
  open,
  anchorRect,
  boundaryRef,
  pageKey,
  onClose,
  title,
  children,
  maxWidth = 300,
  safeTopOffset = 68,
  testId = 'classical-context-popover',
}) => {
  const { dir, dict } = useTadabburLanguage();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const prevPageKeyRef = useRef<string | number | undefined>(pageKey);

  const [position, setPosition] = useState<ClampedPopoverPosition | null>(null);

  // Dismiss automatically on page turn
  useEffect(() => {
    if (prevPageKeyRef.current !== pageKey) {
      prevPageKeyRef.current = pageKey;
      if (open) onClose();
    }
  }, [pageKey, open, onClose]);

  // Dismiss on outside tap or Escape
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (ev: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Compute clamped position strictly inside boundary / viewport
  useLayoutEffect(() => {
    if (!open || !anchorRect) {
      setPosition(null);
      return;
    }

    const recalculate = () => {
      const el = popoverRef.current;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

      const rawBoundary = boundaryRef?.current?.getBoundingClientRect();
      const containerRect: ContainerBoundsRect = rawBoundary
        ? {
            left: Math.max(0, rawBoundary.left),
            top: Math.max(safeTopOffset, rawBoundary.top),
            right: Math.min(vw, rawBoundary.right),
            bottom: Math.min(vh, rawBoundary.bottom),
            width: Math.min(vw, rawBoundary.right) - Math.max(0, rawBoundary.left),
            height: Math.min(vh, rawBoundary.bottom) - Math.max(safeTopOffset, rawBoundary.top),
          }
        : {
            left: 0,
            top: safeTopOffset,
            right: vw,
            bottom: vh,
            width: vw,
            height: Math.max(120, vh - safeTopOffset),
          };

      const popWidth = el
        ? Math.min(el.offsetWidth || maxWidth, Math.max(180, containerRect.width - 20))
        : Math.min(maxWidth, Math.max(180, containerRect.width - 20));
      const popHeight = el ? el.offsetHeight || 120 : 120;

      const clamped = computeClampedPopoverPosition({
        anchorRect,
        popoverWidth: popWidth,
        popoverHeight: popHeight,
        containerRect,
        margin: 10,
        gap: 8,
      });

      setPosition(clamped);
    };

    recalculate();
    window.addEventListener('resize', recalculate, { passive: true });
    return () => window.removeEventListener('resize', recalculate);
  }, [open, anchorRect, boundaryRef, maxWidth, children]);

  if (!open || !anchorRect) return null;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-modal="false"
      data-testid={testId}
      data-placement={position?.placement ?? 'above'}
      dir={dir}
      style={{
        position: 'fixed',
        left: position ? position.left : -9999,
        top: position ? position.top : -9999,
        maxWidth: `min(${maxWidth}px, calc(100vw - 24px))`,
        minWidth: 200,
        padding: 12,
        borderRadius: 8,
        backgroundColor: 'var(--paper-surface-elevated)',
        color: 'var(--paper-ink)',
        border: '1px solid var(--paper-accent)',
        boxShadow: ENCORE.shadowMd,
        zIndex: 95,
        boxSizing: 'border-box',
        overscrollBehavior: 'contain',
        opacity: position ? 1 : 0,
        transition: 'opacity 120ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      {/* Inner hairline framing detail */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 3,
          borderRadius: 6,
          border: '0.5px solid var(--paper-border-secondary)',
          opacity: 0.45,
          pointerEvents: 'none',
        }}
      />

      {/* Header row with close button */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingBottom: 8,
          marginBottom: 8,
          borderBottom: '1px solid var(--paper-highlight)',
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--paper-accent)',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </div>
        <button
          type="button"
          data-testid="classical-context-popover-close"
          aria-label={dict.close}
          onClick={onClose}
          style={{
            width: 24,
            height: 24,
            padding: 0,
            borderRadius: 4,
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--paper-ink-muted)',
            fontSize: 16,
            lineHeight: 1,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          ×
        </button>
      </div>

      {/* Popover content */}
      <div
        style={{
          position: 'relative',
          fontSize: 13,
          lineHeight: 1.55,
          color: 'var(--paper-ink)',
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default ClassicalContextPopover;
