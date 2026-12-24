/**
 * Pure touch & pointer interaction helpers to eliminate skipped taps/clicks
 * on mobile WebViews (Capacitor/Safari/Chrome) and desktop browsers.
 */

export interface PullGestureInput {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  scrollTop: number;
  startedInHorizontalScroller?: boolean;
}

export interface PullGestureResult {
  active: boolean;
  pullDistance: number;
  cancelGesture: boolean;
}

/** Minimum downward finger travel (px) before pull-to-refresh engages (prevents tap cancellation). */
export const PULL_START_DEADZONE_PX = 28;

/** Minimum ratio of vertical vs horizontal movement to distinguish pull-to-refresh from shelf swipe. */
export const PULL_VERTICAL_RATIO = 1.6;

/** Pull distance (px) required on release to trigger refresh. */
export const PULL_TRIGGER_THRESHOLD_PX = 54;

/** Maximum visual pull distance (px). */
export const PULL_MAX_DISTANCE_PX = 84;

/**
 * Evaluates a touchmove sample for pull-to-refresh without hijacking taps or horizontal swipes.
 */
export function evaluatePullToRefreshGesture(input: PullGestureInput): PullGestureResult {
  if (input.scrollTop > 2 || input.startedInHorizontalScroller) {
    return { active: false, pullDistance: 0, cancelGesture: true };
  }

  const dx = input.currentX - input.startX;
  const dy = input.currentY - input.startY;

  if (dy <= 0) {
    return { active: false, pullDistance: 0, cancelGesture: dy < -12 };
  }

  // If the user is swiping horizontally (e.g., shelf scroll), cancel pull-to-refresh immediately.
  if (Math.abs(dx) > 10 && dy < Math.abs(dx) * PULL_VERTICAL_RATIO) {
    return { active: false, pullDistance: 0, cancelGesture: true };
  }

  // Inside the tap deadzone: never engage pull-to-refresh or trigger state updates.
  if (dy < PULL_START_DEADZONE_PX) {
    return { active: false, pullDistance: 0, cancelGesture: false };
  }

  const effectiveDy = dy - PULL_START_DEADZONE_PX;
  const pullDistance = Math.min(PULL_MAX_DISTANCE_PX, Math.round(effectiveDy * 0.65));
  return {
    active: pullDistance > 0,
    pullDistance,
    cancelGesture: false,
  };
}

/**
 * Checks whether an element sits inside a horizontally scrollable container
 * so vertical pull-to-refresh never fights horizontal card shelves.
 */
export function isInsideHorizontalScroller(target: EventTarget | null): boolean {
  let el = target as HTMLElement | null;
  let depth = 0;
  while (el && depth < 12) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const style = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
      const overflowX = style?.overflowX || '';
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
    depth += 1;
  }
  return false;
}
