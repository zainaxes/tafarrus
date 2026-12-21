/**
 * Taffarus Tadabbur — OrnamentalBookFrame & Responsive Hashiya Layout Primitive
 *
 * Authentic classical Islamic book frame inspired by printed Mushaf & archival
 * manuscript borders:
 *  - 4 fixed-aspect inline SVG Corner Rosettes / Arabesque Finials (zero distortion)
 *  - Seamless 1:1 repeating SVG geometric arabesque pattern strips along all 4 edges
 *  - Inner double hairline rule (`--paper-border-primary` + `--paper-border-secondary`)
 *  - Strict safe inner padding + `overflow: hidden` so text NEVER touches borders
 *  - Optional Top Page Header Cartouche (start: section/surah; end: juz/module)
 *  - Integrated Responsive Hashiya (Marginal Tafseer):
 *      - `>= 900px`: Outer binding-opposite margin column (LEFT for RTL, RIGHT for LTR)
 *      - `< 900px`: Synced 55% / 45% bottom parchment split-sheet inside the frame
 */

import React, { useEffect, useId, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { resolveHashiyaLayoutMode } from './engineLogic';
import type { ReadingDirection } from './types';

function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

/** Fixed-aspect corner arabesque medallion — never stretched */
const CornerRosetteSvg: React.FC<{
  size: number;
  corner: 'tl' | 'tr' | 'bl' | 'br';
}> = ({ size, corner }) => {
  const transform =
    corner === 'tr'
      ? 'scale(-1, 1)'
      : corner === 'bl'
      ? 'scale(1, -1)'
      : corner === 'br'
      ? 'scale(-1, -1)'
      : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      style={{
        display: 'block',
        transform,
        pointerEvents: 'none',
      }}
    >
      {/* L-shaped paper backing masks only where border strips intersect, keeping inner canvas transparent */}
      <path d="M0 0 H40 V19 H19 V40 H0 Z" fill="var(--paper-bg)" />
      {/* Outer framing L-rules */}
      <path
        d="M3 39V5a2 2 0 0 1 2-2h34"
        stroke="var(--paper-border-primary)"
        strokeWidth="1.4"
      />
      <path
        d="M7 39V9a2 2 0 0 1 2-2h30"
        stroke="var(--paper-border-secondary)"
        strokeWidth="0.85"
      />
      {/* Classical eight-point geometric corner knot */}
      <path
        d="M15 7L20 12L15 17L10 12Z"
        stroke="var(--paper-border-primary)"
        strokeWidth="1"
        fill="var(--paper-highlight)"
      />
      <path
        d="M12 10L17 15L12 20L7 15Z"
        stroke="var(--paper-border-secondary)"
        strokeWidth="0.9"
        fill="none"
      />
      <circle cx="13.5" cy="13.5" r="2" fill="var(--paper-border-primary)" />
      {/* Fine filigree tendrils along inner edges */}
      <path
        d="M21 12h15M12 21v15"
        stroke="var(--paper-border-secondary)"
        strokeWidth="0.8"
        strokeDasharray="2 2"
      />
      {/* Inner double rule join */}
      <path
        d="M15 39V17a2 2 0 0 1 2-2h22"
        stroke="var(--paper-border-primary)"
        strokeWidth="1.05"
      />
      <path
        d="M18.5 39V20a1.5 1.5 0 0 1 1.5-1.5h19"
        stroke="var(--paper-border-secondary)"
        strokeWidth="0.65"
      />
    </svg>
  );
};

/** Seamless repeating geometric arabesque strip (tiles 1:1 with zero stretch) */
const OrnamentalEdgeStrip: React.FC<{
  orientation: 'horizontal' | 'vertical';
  thickness: number;
  patternId: string;
}> = ({ orientation, thickness, patternId }) => {
  if (orientation === 'horizontal') {
    return (
      <svg
        width="100%"
        height={thickness}
        aria-hidden="true"
        style={{ display: 'block', pointerEvents: 'none' }}
      >
        <defs>
          <pattern
            id={patternId}
            width="24"
            height={thickness}
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="3"
              x2="24"
              y2="3"
              stroke="var(--paper-border-primary)"
              strokeWidth="1.3"
            />
            <line
              x1="0"
              y1="6.5"
              x2="24"
              y2="6.5"
              stroke="var(--paper-border-secondary)"
              strokeWidth="0.7"
            />
            {/* Repeating woven classical diamond/lozenge motif */}
            <path
              d={`M0 ${thickness / 2 + 1} L6 ${thickness / 2 - 2.5} L12 ${thickness / 2 + 1} L18 ${thickness / 2 - 2.5} L24 ${thickness / 2 + 1}`}
              fill="none"
              stroke="var(--paper-border-secondary)"
              strokeWidth="0.85"
            />
            <circle
              cx="12"
              cy={thickness / 2 + 0.5}
              r="1.15"
              fill="var(--paper-border-primary)"
            />
            <line
              x1="0"
              y1={thickness - 3.5}
              x2="24"
              y2={thickness - 3.5}
              stroke="var(--paper-border-primary)"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1={thickness - 0.8}
              x2="24"
              y2={thickness - 0.8}
              stroke="var(--paper-border-secondary)"
              strokeWidth="0.6"
            />
          </pattern>
        </defs>
        <rect x="0" y="0" width="100%" height={thickness} fill={`url(#${patternId})`} />
      </svg>
    );
  }

  return (
    <svg
      width={thickness}
      height="100%"
      aria-hidden="true"
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <defs>
        <pattern
          id={patternId}
          width={thickness}
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <line
            x1="3"
            y1="0"
            x2="3"
            y2="24"
            stroke="var(--paper-border-primary)"
            strokeWidth="1.3"
          />
          <line
            x1="6.5"
            y1="0"
            x2="6.5"
            y2="24"
            stroke="var(--paper-border-secondary)"
            strokeWidth="0.7"
          />
          <path
            d={`M${thickness / 2 + 1} 0 L${thickness / 2 - 2.5} 6 L${thickness / 2 + 1} 12 L${thickness / 2 - 2.5} 18 L${thickness / 2 + 1} 24`}
            fill="none"
            stroke="var(--paper-border-secondary)"
            strokeWidth="0.85"
          />
          <circle
            cx={thickness / 2 + 0.5}
            cy="12"
            r="1.15"
            fill="var(--paper-border-primary)"
          />
          <line
            x1={thickness - 3.5}
            y1="0"
            x2={thickness - 3.5}
            y2="24"
            stroke="var(--paper-border-primary)"
            strokeWidth="1"
          />
          <line
            x1={thickness - 0.8}
            y1="0"
            x2={thickness - 0.8}
            y2="24"
            stroke="var(--paper-border-secondary)"
            strokeWidth="0.6"
          />
        </pattern>
      </defs>
      <rect x="0" y="0" width={thickness} height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
};

export interface OrnamentalBookFrameProps {
  /** Optional top-margin start cartouche (e.g. Surah / Book / Chapter title) */
  headerStart?: React.ReactNode;
  /** Optional top-margin end cartouche (e.g. Juz / Section / Module meta) */
  headerEnd?: React.ReactNode;
  headerCenter?: React.ReactNode;
  footer?: React.ReactNode;
  /** Reading direction for placing Desktop Hashiya on the outer binding-opposite margin */
  readingDirection?: ReadingDirection;
  /** Show responsive Hashiya (marginal Tafseer/notes) layout */
  showHashiya?: boolean;
  /** Content rendered inside the Hashiya panel (synced to current page's items) */
  hashiyaContent?: React.ReactNode;
  /** Optional custom heading inside the Hashiya panel */
  hashiyaTitle?: string;
  /** Close handler for Hashiya panel (used in mobile split-sheet & desktop header) */
  onCloseHashiya?: () => void;
  /** Ref attached to the exact safe inner canvas measured by `useDynamicPagination` */
  contentContainerRef?: React.Ref<HTMLDivElement>;
  /** Ref attached to the outer ornamental frame for boundary-safe context popovers */
  frameRef?: React.RefObject<HTMLDivElement | null>;
  /** Touch/pointer handlers for horizontal swipe page turns */
  canvasTouchHandlers?: React.HTMLAttributes<HTMLDivElement>;
  /** Main page content */
  children: React.ReactNode;
  /** Max readable book width when Hashiya is hidden (default 920px) */
  maxWidth?: number;
  testId?: string;
}

export const OrnamentalBookFrame: React.FC<OrnamentalBookFrameProps> = ({
  headerStart,
  headerEnd,
  headerCenter,
  footer,
  readingDirection,
  showHashiya = false,
  hashiyaContent,
  hashiyaTitle,
  onCloseHashiya,
  contentContainerRef,
  frameRef,
  canvasTouchHandlers,
  children,
  maxWidth = 920,
  testId = 'ornamental-book-frame',
}) => {
  const { dir, dict } = useTadabburLanguage();
  const effectiveDirection: ReadingDirection = readingDirection ?? dir;
  const { width: viewportWidth, height: viewportHeight } = useViewportSize();
  const uid = useId().replace(/:/g, '');

  const isMobile = viewportWidth < 640;
  const isCompact = viewportWidth < 430;
  const isShortLandscape = viewportHeight < 460;
  const cornerSize = isCompact || isShortLandscape ? 26 : isMobile ? 30 : 38;
  const stripThickness = isCompact || isShortLandscape ? 13 : isMobile ? 15 : 18;
  const safePadX = isCompact ? 12 : isMobile ? 12 : 24;
  const safePadY = isShortLandscape ? 8 : isCompact ? 8 : isMobile ? 12 : 16;

  const reader = testId === 'classical-quran-reader-frame' || testId === 'classical-hadith-reader-frame';
  const hashiyaLayout = reader && viewportWidth >= 768 ? 'side-margin' : resolveHashiyaLayoutMode(viewportWidth);
  const showSideHashiya = showHashiya && hashiyaLayout === 'side-margin';
  const showBottomHashiya = showHashiya && hashiyaLayout === 'bottom-sheet';

  const frameMaxWidth = showSideHashiya ? Math.max(maxWidth, 1180) : maxWidth;

  const hashiyaPanel = (
    <aside
      data-testid="classical-hashiya-panel"
      data-hashiya-mode={hashiyaLayout}
      dir={dir}
      aria-label={hashiyaTitle || dict.hashiya}
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        minWidth: 0,
        backgroundColor: 'var(--paper-surface)',
        boxSizing: 'border-box',
        ...(showSideHashiya
          ? {
              flex: '0 0 32%',
              width: '32%',
              height: '100%',
              padding: '12px 16px',
            }
          : {
              flex: '0 0 45%',
              height: '45%',
              width: '100%',
              padding: '8px 12px 12px',
            }),
      }}
    >
      {/* Hashiya Header Row */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingBottom: 8,
          marginBottom: 8,
          borderBottom: '1px solid var(--paper-highlight)',
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--paper-accent)',
            letterSpacing: dir === 'rtl' ? 0 : '0.03em',
          }}
        >
          {hashiyaTitle || dict.hashiya}
        </span>

        {onCloseHashiya ? (
          <button
            type="button"
            data-testid="classical-hashiya-close"
            aria-label={dict.close}
            onClick={onCloseHashiya}
            style={{
              minWidth: 28,
              height: 28,
              paddingInline: 8,
              borderRadius: 4,
              border: '1px solid var(--paper-border-secondary)',
              backgroundColor: 'transparent',
              color: 'var(--paper-ink-muted)',
              fontSize: 12,
              fontFamily: 'inherit',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ×
          </button>
        ) : null}
      </div>

      {/* Synced Hashiya Commentary Body */}
      <div
        data-testid="classical-hashiya-body"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          fontSize: 'var(--reader-hashiya-size, 13px)',
          lineHeight: 'var(--reader-hashiya-line-height, 1.54)',
          color: 'var(--paper-ink)',
          paddingInlineEnd: 2,
        }}
      >
        {hashiyaContent}
      </div>
    </aside>
  );

  const mainMushafZone = (
    <div
      style={{
        flex: 1,
        height: '100%',
        minHeight: 0,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Optional Classical Top Page Header Cartouche */}
      {headerStart || headerEnd ? (
        <div
          data-testid="ornamental-frame-header"
          dir={effectiveDirection}
          style={{
            flexShrink: 0,
            display: headerCenter ? 'grid' : 'flex',
            gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingBottom: isCompact ? 4 : 8,
            marginBottom: isCompact ? 8 : 12,
            borderBottom: '1px solid var(--paper-highlight)',
            position: 'relative',
          }}
        >
          <div
            style={{
              fontSize: isCompact ? 12 : 13,
              fontWeight: 600,
              color: 'var(--paper-ink)',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {headerStart}
          </div>

          {headerCenter ? (
            <span style={{ textAlign: 'center', minWidth: 32, padding: '3px 9px', fontSize: 13,
              border: '3px double var(--paper-border-primary)', borderRadius: '50%', lineHeight: 1.4 }}>
              {headerCenter}
            </span>
          ) : <span
            aria-hidden="true"
            style={{
              width: 5,
              height: 5,
              transform: 'rotate(45deg)',
              backgroundColor: 'var(--paper-border-secondary)',
              opacity: 0.7,
              flexShrink: 0,
            }}
          />}

          <div
            style={{
              fontSize: isCompact ? 11 : 12,
              fontWeight: 500,
              color: 'var(--paper-ink-muted)',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              textAlign: 'end',
            }}
          >
            {headerEnd}
          </div>
        </div>
      ) : null}

      {/* Exact Safe Inner Content Canvas measured by ResizeObserver */}
      <div
        ref={contentContainerRef}
        data-testid="ornamental-safe-canvas"
        {...canvasTouchHandlers}
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          width: '100%',
          overflow: 'hidden',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        {children}
      </div>
      {footer && <div style={{ alignSelf: 'center', fontSize: 11, border: '1px solid var(--paper-border-secondary)',
        borderRadius: '50%', padding: '4px 16px', marginTop: 4 }}>{footer}</div>}
    </div>
  );

  return (
    <div
      ref={frameRef}
      data-testid={testId}
      data-hashiya-open={showHashiya ? 'true' : 'false'}
      data-hashiya-layout={showHashiya ? hashiyaLayout : 'none'}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: frameMaxWidth,
        flex: 1,
        height: '100%',
        minHeight: 0,
        backgroundColor: 'var(--paper-bg)',
        overflow: 'hidden',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        transition: 'max-width 180ms cubic-bezier(0.2, 0, 0, 1), background-color 180ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      {/* Top Edge Strip */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: cornerSize - 2,
          right: cornerSize - 2,
          height: stripThickness,
          zIndex: 4,
          pointerEvents: 'none',
        }}
      >
        <OrnamentalEdgeStrip
          orientation="horizontal"
          thickness={stripThickness}
          patternId={`edge-top-${uid}`}
        />
      </div>

      {/* Bottom Edge Strip */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: cornerSize - 2,
          right: cornerSize - 2,
          height: stripThickness,
          zIndex: 4,
          pointerEvents: 'none',
          transform: 'scaleY(-1)',
        }}
      >
        <OrnamentalEdgeStrip
          orientation="horizontal"
          thickness={stripThickness}
          patternId={`edge-bot-${uid}`}
        />
      </div>

      {/* Left Edge Strip */}
      <div
        style={{
          position: 'absolute',
          top: cornerSize - 2,
          bottom: cornerSize - 2,
          left: 0,
          width: stripThickness,
          zIndex: 4,
          pointerEvents: 'none',
        }}
      >
        <OrnamentalEdgeStrip
          orientation="vertical"
          thickness={stripThickness}
          patternId={`edge-left-${uid}`}
        />
      </div>

      {/* Right Edge Strip */}
      <div
        style={{
          position: 'absolute',
          top: cornerSize - 2,
          bottom: cornerSize - 2,
          right: 0,
          width: stripThickness,
          zIndex: 4,
          pointerEvents: 'none',
          transform: 'scaleX(-1)',
        }}
      >
        <OrnamentalEdgeStrip
          orientation="vertical"
          thickness={stripThickness}
          patternId={`edge-right-${uid}`}
        />
      </div>

      {/* 4 Fixed-Aspect Corner Rosettes / Arabesque Finials */}
      <div style={{ position: 'absolute', top: 0, left: 0, zIndex: 5, pointerEvents: 'none' }}>
        <CornerRosetteSvg size={cornerSize} corner="tl" />
      </div>
      <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 5, pointerEvents: 'none' }}>
        <CornerRosetteSvg size={cornerSize} corner="tr" />
      </div>
      <div style={{ position: 'absolute', bottom: 0, left: 0, zIndex: 5, pointerEvents: 'none' }}>
        <CornerRosetteSvg size={cornerSize} corner="bl" />
      </div>
      <div style={{ position: 'absolute', bottom: 0, right: 0, zIndex: 5, pointerEvents: 'none' }}>
        <CornerRosetteSvg size={cornerSize} corner="br" />
      </div>

      {/* Strict Safe Inner Area (physically inside the ornamental borders) */}
      <div
        style={{
          position: 'absolute',
          top: stripThickness + 2,
          bottom: stripThickness + 2,
          left: stripThickness + 2,
          right: stripThickness + 2,
          zIndex: 2,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: showSideHashiya ? 'row' : 'column',
          boxSizing: 'border-box',
        }}
        dir={showSideHashiya ? 'ltr' : undefined}
      >
        {showSideHashiya ? (
          effectiveDirection === 'rtl' ? (
            <>
              {/* RTL Desktop: Hashiya on physical LEFT (outer binding-opposite margin) */}
              {hashiyaPanel}
              <div
                aria-hidden="true"
                style={{
                  width: 4,
                  flexShrink: 0,
                  height: '100%',
                  borderLeft: '1px solid var(--paper-border-primary)',
                  borderRight: '0.5px solid var(--paper-border-secondary)',
                  opacity: 0.7,
                  boxSizing: 'border-box',
                }}
              />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  padding: `${safePadY}px ${safePadX}px`,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {mainMushafZone}
              </div>
            </>
          ) : (
            <>
              {/* LTR Desktop: Hashiya on physical RIGHT (outer binding-opposite margin) */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  padding: `${safePadY}px ${safePadX}px`,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {mainMushafZone}
              </div>
              <div
                aria-hidden="true"
                style={{
                  width: 4,
                  flexShrink: 0,
                  height: '100%',
                  borderLeft: '0.5px solid var(--paper-border-secondary)',
                  borderRight: '1px solid var(--paper-border-primary)',
                  opacity: 0.7,
                  boxSizing: 'border-box',
                }}
              />
              {hashiyaPanel}
            </>
          )
        ) : showBottomHashiya ? (
          <>
            {/* Mobile / Narrow Tablet: Top 55% Mushaf + Ornamental Divider + Bottom 45% Hashiya */}
            <div
              style={{
                flex: '0 0 55%',
                height: '55%',
                minHeight: 0,
                width: '100%',
                padding: `${safePadY}px ${safePadX}px ${Math.max(4, safePadY - 4)}px`,
                boxSizing: 'border-box',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {mainMushafZone}
            </div>

            {/* Ornamental horizontal divider separating Mushaf & Hashiya */}
            <div
              aria-hidden="true"
              style={{
                flexShrink: 0,
                height: 8,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'var(--paper-surface)',
                borderTop: '1px solid var(--paper-border-primary)',
                borderBottom: '0.5px solid var(--paper-border-secondary)',
              }}
            >
              <span
                style={{
                  width: 28,
                  height: 2,
                  borderRadius: 9999,
                  backgroundColor: 'var(--paper-border-primary)',
                  opacity: 0.75,
                }}
              />
            </div>

            {hashiyaPanel}
          </>
        ) : (
          /* Standard Full-Frame Page Canvas */
          <div
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              width: '100%',
              height: '100%',
              padding: `${safePadY}px ${safePadX}px`,
              boxSizing: 'border-box',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {mainMushafZone}
          </div>
        )}
      </div>
    </div>
  );
};

export default OrnamentalBookFrame;
