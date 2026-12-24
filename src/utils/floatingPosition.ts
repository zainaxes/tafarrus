/**
 * Pure collision-aware floating popover & mobile sheet geometry calculator.
 * Zero DOM dependencies so it can be unit-tested directly under node:test.
 */

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface FloatingPositionInput {
  anchorRect: AnchorRect;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  viewportOffsetTop?: number;
  viewportOffsetLeft?: number;
  align?: 'start' | 'end';
  dir?: 'ltr' | 'rtl';
  gap?: number;
  padding?: number;
  bottomInset?: number;
  mobileSheetBreakpoint?: number;
}

export interface FloatingPositionResult {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top' | 'sheet';
  isBottomSheet: boolean;
}

export function computeFloatingRect(input: FloatingPositionInput): FloatingPositionResult {
  const {
    anchorRect,
    menuWidth,
    menuHeight,
    viewportWidth,
    viewportHeight,
    viewportOffsetTop = 0,
    viewportOffsetLeft = 0,
    align = 'start',
    dir = 'ltr',
    gap = 6,
    padding = 10,
    bottomInset = 0,
    mobileSheetBreakpoint = 640,
  } = input;

  const safeViewportW = Math.max(240, viewportWidth);
  const safeViewportH = Math.max(220, viewportHeight);
  const effectiveHeight = Math.max(180, safeViewportH - Math.max(0, bottomInset));

  // Narrow mobile screens: use a clean, keyboard-safe bottom sheet so menus never clip off-edge.
  if (safeViewportW < mobileSheetBreakpoint) {
    return {
      top: 0,
      left: 0,
      width: safeViewportW,
      maxHeight: Math.max(180, Math.floor(effectiveHeight * 0.72)),
      placement: 'sheet',
      isBottomSheet: true,
    };
  }

  const maxAllowedWidth = Math.max(160, safeViewportW - padding * 2);
  const width = Math.min(Math.max(160, menuWidth), maxAllowedWidth);

  const alignToRightEdge =
    (dir === 'ltr' && align === 'end') || (dir === 'rtl' && align === 'start');

  const rawLeft = alignToRightEdge ? anchorRect.right - width : anchorRect.left;
  const minLeft = viewportOffsetLeft + padding;
  const maxLeft = Math.max(minLeft, viewportOffsetLeft + safeViewportW - width - padding);
  const left = Math.round(Math.min(maxLeft, Math.max(minLeft, rawLeft)));

  const usableBottom = viewportOffsetTop + effectiveHeight - padding;
  const usableTop = viewportOffsetTop + padding;

  const spaceBelow = usableBottom - (anchorRect.bottom + gap);
  const spaceAbove = anchorRect.top - gap - usableTop;

  const minComfortableHeight = Math.min(menuHeight, 210);
  const placeBelow = spaceBelow >= minComfortableHeight || spaceBelow >= spaceAbove;

  if (placeBelow) {
    const maxHeight = Math.max(120, Math.floor(Math.min(menuHeight, Math.max(120, spaceBelow))));
    const clampedTop = Math.min(
      Math.max(usableTop, anchorRect.bottom + gap),
      Math.max(usableTop, usableBottom - maxHeight)
    );
    return {
      top: Math.round(clampedTop),
      left,
      width: Math.round(width),
      maxHeight,
      placement: 'bottom',
      isBottomSheet: false,
    };
  }

  const maxHeight = Math.max(120, Math.floor(Math.min(menuHeight, Math.max(120, spaceAbove))));
  const projectedHeight = Math.min(menuHeight, maxHeight);
  const clampedTop = Math.max(usableTop, anchorRect.top - gap - projectedHeight);
  return {
    top: Math.round(clampedTop),
    left,
    width: Math.round(width),
    maxHeight,
    placement: 'top',
    isBottomSheet: false,
  };
}
