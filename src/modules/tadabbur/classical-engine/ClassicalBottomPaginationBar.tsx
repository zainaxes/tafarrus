/**
 * Taffarus Tadabbur — ClassicalBottomPaginationBar, Book Gestures & Page Transition
 *
 * Implements:
 *  - Classical bottom navigation bar: `[ Previous ]  ( ﴿ ١٤ ﴾ )  [ Next ]`
 *  - Deterministic RTL/LTR directional mirroring (`readingDirection: 'rtl' | 'ltr'`):
 *      - RTL: Next on LEFT, Previous on RIGHT
 *      - LTR: Previous on LEFT, Next on RIGHT
 *  - Centered inline SVG Arabic ornamental rosette / cartouche with localized numerals
 *  - Interactive Tap-to-Jump popover directly above the medallion (`1..totalPages` + Go)
 *  - Touch swipe (`>= 45px` horizontal, ignores vertical drag & text selection)
 *  - Desktop `ArrowLeft` / `ArrowRight` keyboard shortcuts (ignored when inputs focused)
 *  - Crisp `180ms` opacity + `8px` directional slide transition (`prefers-reduced-motion` safe)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LAWAIH_TOKENS, MOTION } from '../../../theme/tokens';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  resolveDirectionalNav,
  resolveSwipeDeltaToAction,
  type PageNavAction,
} from './engineLogic';
import type { ReadingDirection } from './types';

function ChevronSvg({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {direction === 'left' ? (
        <path d="M15 18l-6-6 6-6" />
      ) : (
        <path d="M9 18l6-6-6-6" />
      )}
    </svg>
  );
}

/** Inline SVG classical Arabic octagonal rosette / cartouche framing the page number */
const PageMedallionSvg: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 94,
        height: 36,
        paddingInline: 16,
        boxSizing: 'border-box',
      }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 120 38"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
        }}
      >
        {/* Outer pointed classical cartouche */}
        <path
          d="M12 3 H108 L117 19 L108 35 H12 L3 19 Z"
          fill="var(--paper-surface)"
          stroke="var(--paper-border-primary)"
          strokeWidth="1.25"
        />
        {/* Inner hairline double rule */}
        <path
          d="M14.5 6.5 H105.5 L112.5 19 L105.5 31.5 H14.5 L7.5 19 Z"
          fill="none"
          stroke="var(--paper-border-secondary)"
          strokeWidth="0.7"
        />
        {/* Subtle end-cap floral dots */}
        <circle cx="11.5" cy="19" r="1.5" fill="var(--paper-border-primary)" />
        <circle cx="108.5" cy="19" r="1.5" fill="var(--paper-border-primary)" />
      </svg>
      <span
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: 4,
          whiteSpace: 'nowrap',
        }}
      >
        {children}
      </span>
    </span>
  );
};

// ============================================================================
// 1. CLASSICAL BOTTOM PAGINATION BAR
// ============================================================================

export interface ClassicalBottomPaginationBarProps {
  /** 1-based current page number */
  currentPage: number;
  totalPages: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onGoToPage: (pageNumber: number) => void;
  /** Defaults to active Tadabbur language dir (override to 'rtl' for Quran spreads) */
  readingDirection?: ReadingDirection;
  testId?: string;
}

export const ClassicalBottomPaginationBar: React.FC<
  ClassicalBottomPaginationBarProps
> = ({
  currentPage,
  totalPages,
  onPrevPage,
  onNextPage,
  onGoToPage,
  readingDirection,
  testId = 'classical-bottom-pagination-bar',
}) => {
  const { dir, dict, formatNumber } = useTadabburLanguage();
  const effectiveDir: ReadingDirection = readingDirection ?? dir;
  const mapping = resolveDirectionalNav(effectiveDir);

  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpValue, setJumpValue] = useState(String(currentPage));
  const jumpRootRef = useRef<HTMLDivElement | null>(null);
  const jumpInputRef = useRef<HTMLInputElement | null>(null);
  const jumpTriggerRef = useRef<HTMLButtonElement | null>(null);

  const closeJumpPopover = useCallback((restoreFocus = false) => {
    setJumpOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => jumpTriggerRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    setJumpValue(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (!jumpOpen) return;
    jumpInputRef.current?.focus();
    jumpInputRef.current?.select();

    const onPointerDown = (ev: PointerEvent) => {
      if (jumpRootRef.current && !jumpRootRef.current.contains(ev.target as Node)) {
        closeJumpPopover(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') closeJumpPopover(true);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [jumpOpen, closeJumpPopover]);

  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  const isDisabledForAction = (action: PageNavAction) =>
    action === 'prev' ? !canPrev : !canNext;

  const triggerAction = (action: PageNavAction) => {
    if (action === 'prev') {
      if (canPrev) onPrevPage();
    } else if (canNext) {
      onNextPage();
    }
  };

  const labelForAction = (action: PageNavAction) =>
    action === 'prev' ? dict.previous : dict.next;

  const handleSubmitJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(jumpValue.replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(totalPages, parsed));
      onGoToPage(clamped);
      closeJumpPopover(true);
    }
  };

  const leftAction = mapping.leftButtonAction;
  const rightAction = mapping.rightButtonAction;

  return (
    <footer
      data-testid={testId}
      data-reading-direction={effectiveDir}
      dir="ltr"
      style={{
        minHeight: 50,
        width: '100%',
        paddingTop: 8,
        paddingBottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
        paddingInline: 'clamp(8px, 2.5vw, 24px)',
        borderTop: '1px solid var(--paper-highlight)',
        backgroundColor: 'var(--paper-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        boxSizing: 'border-box',
        position: 'relative',
      }}
    >
      {/* Physical LEFT button (Next in RTL, Previous in LTR) */}
      <button
        type="button"
        data-testid={`pagination-btn-${leftAction}`}
        data-physical-side="left"
        disabled={isDisabledForAction(leftAction)}
        onClick={() => triggerAction(leftAction)}
        aria-label={labelForAction(leftAction)}
        style={{
          minWidth: 74,
          maxWidth: '34%',
          height: 36,
          paddingInline: 8,
          borderRadius: 6,
          border: '1px solid var(--paper-highlight)',
          backgroundColor: 'transparent',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 500,
          fontFamily: 'var(--tadabbur-ui-font, inherit)',
          cursor: isDisabledForAction(leftAction) ? 'not-allowed' : 'pointer',
          opacity: isDisabledForAction(leftAction) ? 0.45 : 1,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: 4,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          transition: `opacity ${MOTION.fast}ms ${MOTION.easing}, background-color ${MOTION.fast}ms ${MOTION.easing}`,
        }}
      >
        <ChevronSvg direction="left" />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {labelForAction(leftAction)}
        </span>
      </button>

      {/* Center Classical Arabic Page Number Medallion + Tap-to-Jump Popover */}
      <div
        ref={jumpRootRef}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <button
          ref={jumpTriggerRef}
          type="button"
          data-testid="pagination-medallion-trigger"
          aria-label={`${dict.goToPage} (${currentPage} / ${totalPages})`}
          aria-haspopup="dialog"
          aria-expanded={jumpOpen}
          onClick={() => setJumpOpen((v) => !v)}
          style={{
            border: 'none',
            padding: 0,
            backgroundColor: 'transparent',
            color: 'var(--paper-ink)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--tadabbur-ui-font, inherit)',
          }}
        >
          <PageMedallionSvg>
            <span
              data-testid="pagination-current-page"
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--paper-ink)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatNumber(currentPage)}
            </span>
            <span
              style={{
                fontSize: 12,
                color: 'var(--paper-ink-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              / {formatNumber(totalPages)}
            </span>
          </PageMedallionSvg>
        </button>

        {jumpOpen ? (
          <form
            role="dialog"
            aria-label={dict.goToPage}
            data-testid="pagination-jump-popover"
            dir={dir}
            onSubmit={handleSubmitJump}
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 8px)',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '8px 12px',
              borderRadius: 8,
              backgroundColor: 'var(--paper-surface-elevated)',
              border: '1px solid var(--paper-border-primary)',
              boxShadow: LAWAIH_TOKENS.shadowMd,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              zIndex: 80,
              whiteSpace: 'nowrap',
            }}
          >
            <label
              htmlFor="classical-page-jump-input"
              style={{
                fontSize: 12,
                color: 'var(--paper-ink-muted)',
                fontWeight: 500,
              }}
            >
              {dict.page}
            </label>
            <input
              id="classical-page-jump-input"
              ref={jumpInputRef}
              type="number"
              inputMode="numeric"
              min={1}
              max={totalPages}
              data-testid="pagination-jump-input"
              value={jumpValue}
              onChange={(e) => setJumpValue(e.target.value)}
              style={{
                width: 60,
                height: 32,
                paddingInline: 8,
                borderRadius: 6,
                border: '1px solid var(--paper-border-secondary)',
                backgroundColor: 'var(--paper-bg)',
                color: 'var(--paper-ink)',
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            />
            <button
              type="submit"
              data-testid="pagination-jump-submit"
              style={{
                height: 32,
                paddingInline: 12,
                borderRadius: 6,
                border: '1px solid var(--paper-accent)',
                backgroundColor: 'var(--paper-accent)',
                color: 'var(--paper-on-accent)',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              {dict.go}
            </button>
          </form>
        ) : null}
      </div>

      {/* Physical RIGHT button (Previous in RTL, Next in LTR) */}
      <button
        type="button"
        data-testid={`pagination-btn-${rightAction}`}
        data-physical-side="right"
        disabled={isDisabledForAction(rightAction)}
        onClick={() => triggerAction(rightAction)}
        aria-label={labelForAction(rightAction)}
        style={{
          minWidth: 74,
          maxWidth: '34%',
          height: 36,
          paddingInline: 8,
          borderRadius: 6,
          border: '1px solid var(--paper-highlight)',
          backgroundColor: 'transparent',
          color: 'var(--paper-ink)',
          fontSize: 13,
          fontWeight: 500,
          fontFamily: 'var(--tadabbur-ui-font, inherit)',
          cursor: isDisabledForAction(rightAction) ? 'not-allowed' : 'pointer',
          opacity: isDisabledForAction(rightAction) ? 0.45 : 1,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 4,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          transition: `opacity ${MOTION.fast}ms ${MOTION.easing}, background-color ${MOTION.fast}ms ${MOTION.easing}`,
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {labelForAction(rightAction)}
        </span>
        <ChevronSvg direction="right" />
      </button>
    </footer>
  );
};

// ============================================================================
// 2. TOUCH SWIPE & KEYBOARD PAGE NAVIGATION HOOK (`useBookPageGestures`)
// ============================================================================

export interface UseBookPageGesturesOptions {
  readingDirection: ReadingDirection;
  onNextPage: () => void;
  onPrevPage: () => void;
  enabled?: boolean;
}

export interface BookPageGesturesResult {
  touchHandlers: React.HTMLAttributes<HTMLDivElement>;
  lastTurnDirection: PageNavAction;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function useBookPageGestures(
  options: UseBookPageGesturesOptions
): BookPageGesturesResult {
  const { readingDirection, onNextPage, onPrevPage, enabled = true } = options;
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [lastTurnDirection, setLastTurnDirection] = useState<PageNavAction>('next');

  const dispatchAction = useCallback(
    (action: PageNavAction) => {
      setLastTurnDirection(action);
      if (action === 'next') onNextPage();
      else onPrevPage();
    },
    [onNextPage, onPrevPage]
  );

  // Desktop ArrowLeft / ArrowRight keyboard navigation
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const mapping = resolveDirectionalNav(readingDirection);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (isEditableElement(ev.target)) return;

      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        dispatchAction(mapping.arrowLeftAction);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        dispatchAction(mapping.arrowRightAction);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, readingDirection, dispatchAction]);

  const onTouchStart = useCallback(
    (ev: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled || ev.touches.length !== 1) return;
      touchStartRef.current = {
        x: ev.touches[0].clientX,
        y: ev.touches[0].clientY,
      };
    },
    [enabled]
  );

  const onTouchEnd = useCallback(
    (ev: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled || !touchStartRef.current || ev.changedTouches.length === 0) {
        touchStartRef.current = null;
        return;
      }

      // Ignore if the user is actively selecting text
      if (typeof window !== 'undefined') {
        const selected = window.getSelection()?.toString()?.trim();
        if (selected) {
          touchStartRef.current = null;
          return;
        }
      }

      const dx = ev.changedTouches[0].clientX - touchStartRef.current.x;
      const dy = ev.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;

      const action = resolveSwipeDeltaToAction(dx, dy, readingDirection, 45);
      if (action) {
        dispatchAction(action);
      }
    },
    [enabled, readingDirection, dispatchAction]
  );

  return {
    touchHandlers: {
      onTouchStart,
      onTouchEnd,
    },
    lastTurnDirection,
  };
}

// ============================================================================
// 3. SUBTLE PAPER TRANSITION (`180ms` opacity + `8px` directional slide)
// ============================================================================

export interface ClassicalPageTransitionProps {
  pageKey: string | number;
  readingDirection: ReadingDirection;
  turnDirection: PageNavAction;
  children: React.ReactNode;
}

export const ClassicalPageTransition: React.FC<ClassicalPageTransitionProps> = ({
  pageKey,
  readingDirection,
  turnDirection,
  children,
}) => {
  const [entered, setEntered] = useState(true);
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (prefersReducedMotion) {
      setEntered(true);
      return;
    }
    setEntered(false);
    const frame = requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [pageKey, prefersReducedMotion]);

  const offsetSign =
    readingDirection === 'rtl'
      ? turnDirection === 'next'
        ? -1
        : 1
      : turnDirection === 'next'
      ? 1
      : -1;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        opacity: entered ? 1 : 0.08,
        transform:
          prefersReducedMotion || entered
            ? 'translate3d(0, 0, 0)'
            : `translate3d(${offsetSign * 8}px, 0, 0)`,
        transition: prefersReducedMotion
          ? 'none'
          : `opacity ${MOTION.base}ms ${MOTION.easing}, transform ${MOTION.base}ms ${MOTION.easing}`,
        willChange: prefersReducedMotion ? undefined : 'opacity, transform',
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
};
