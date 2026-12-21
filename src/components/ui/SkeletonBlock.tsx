import React from 'react';
import { LAWAIH_TOKENS } from '../../theme/tokens';

export interface SkeletonBlockProps {
  width?: number | string;
  height?: number | string;
  borderRadius?: number | string;
  style?: React.CSSProperties;
  className?: string;
}

/**
 * Reusable dark-mode shimmer placeholder block (#1D1D1D -> #252525 -> #1D1D1D, 1.4s ease-in-out infinite).
 * Automatically drops to static #1D1D1D under prefers-reduced-motion: reduce via .taffarus-shimmer CSS.
 */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({
  width = '100%',
  height = 16,
  borderRadius = 6,
  style,
  className,
}) => (
  <div
    aria-hidden="true"
    className={`taffarus-shimmer${className ? ` ${className}` : ''}`}
    style={{
      width,
      height,
      borderRadius,
      flexShrink: 0,
      ...style,
    }}
  />
);

/**
 * Route-matched shimmer skeleton for Category & Explore routes:
 * 240px Hero header placeholder + 2 rows of 4 card/track placeholders.
 */
export const CategoryPageSkeleton: React.FC<{ isDesktop?: boolean }> = ({
  isDesktop = true,
}) => {
  const cardCols = isDesktop ? 4 : 2;
  return (
    <div
      data-testid="route-skeleton-category"
      role="status"
      aria-label="Loading category"
      style={{
        minHeight: '72vh',
        backgroundColor: LAWAIH_TOKENS.bgCanvas,
        padding: isDesktop ? '28px 24px 48px' : '16px 16px 120px',
        display: 'flex',
        flexDirection: 'column',
        gap: 28,
        boxSizing: 'border-box',
      }}
    >
      {/* 240px Hero Skeleton */}
      <div
        style={{
          minHeight: isDesktop ? 240 : 180,
          borderRadius: 12,
          padding: isDesktop ? 24 : 16,
          backgroundColor: LAWAIH_TOKENS.bgBase,
          display: 'flex',
          alignItems: 'flex-end',
          gap: isDesktop ? 24 : 16,
          boxSizing: 'border-box',
        }}
      >
        <SkeletonBlock
          width={isDesktop ? 168 : 96}
          height={isDesktop ? 168 : 96}
          borderRadius={8}
        />
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            paddingBottom: 8,
          }}
        >
          <SkeletonBlock width={84} height={12} borderRadius={4} />
          <SkeletonBlock width={isDesktop ? 320 : '75%'} height={isDesktop ? 40 : 28} borderRadius={8} />
          <SkeletonBlock width={isDesktop ? 420 : '90%'} height={14} borderRadius={4} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <SkeletonBlock width={48} height={48} borderRadius="50%" />
            <SkeletonBlock width={120} height={14} borderRadius={9999} />
          </div>
        </div>
      </div>

      {/* 2 rows of 4 card placeholders */}
      {[0, 1].map((rowIdx) => (
        <div key={rowIdx} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SkeletonBlock width={180} height={22} borderRadius={6} />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cardCols}, minmax(0, 1fr))`,
              gap: 16,
            }}
          >
            {Array.from({ length: cardCols }).map((_, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  minWidth: 0,
                }}
              >
                <SkeletonBlock width="100%" height={isDesktop ? 180 : 148} borderRadius={8} />
                <SkeletonBlock width="82%" height={14} borderRadius={4} />
                <SkeletonBlock width="56%" height={12} borderRadius={4} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * Route-matched shimmer skeleton for /tools/* routes (Salah, Tasbih, Hijri, Qibla, Zakat, Names).
 */
export const ToolPageSkeleton: React.FC<{ isDesktop?: boolean }> = ({
  isDesktop = true,
}) => (
  <div
    data-testid="route-skeleton-tool"
    role="status"
    aria-label="Loading tool"
    style={{
      minHeight: '72vh',
      backgroundColor: LAWAIH_TOKENS.bgCanvas,
      padding: isDesktop ? '28px 24px 48px' : '16px 16px 120px',
      maxWidth: 1120,
      margin: '0 auto',
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
      gap: 20,
      boxSizing: 'border-box',
    }}
  >
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SkeletonBlock width={96} height={12} borderRadius={4} />
      <SkeletonBlock width={isDesktop ? 280 : '70%'} height={32} borderRadius={8} />
      <SkeletonBlock width={isDesktop ? 420 : '88%'} height={14} borderRadius={4} />
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: isDesktop ? 'minmax(0, 1.35fr) minmax(0, 1fr)' : '1fr',
        gap: 16,
      }}
    >
      <div
        style={{
          padding: 20,
          borderRadius: 12,
          backgroundColor: LAWAIH_TOKENS.bgBase,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <SkeletonBlock width="45%" height={16} borderRadius={4} />
        <SkeletonBlock width="100%" height={180} borderRadius={8} />
        <div style={{ display: 'flex', gap: 8 }}>
          <SkeletonBlock width="50%" height={42} borderRadius={8} />
          <SkeletonBlock width="50%" height={42} borderRadius={8} />
        </div>
      </div>

      <div
        style={{
          padding: 20,
          borderRadius: 12,
          backgroundColor: LAWAIH_TOKENS.bgBase,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {Array.from({ length: 5 }).map((_, idx) => (
          <SkeletonBlock key={idx} width="100%" height={44} borderRadius={8} />
        ))}
      </div>
    </div>
  </div>
);

/**
 * Route-matched shimmer skeleton for /clips (Lamhat):
 * Centered 9:16 vertical player frame with bottom metadata bar placeholder.
 */
export const ClipsPageSkeleton: React.FC = () => (
  <div
    data-testid="route-skeleton-clips"
    role="status"
    aria-label="Loading clips"
    style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: LAWAIH_TOKENS.bgVoid,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      boxSizing: 'border-box',
    }}
  >
    <div
      style={{
        position: 'relative',
        height: 'min(86dvh, 760px)',
        aspectRatio: '9 / 16',
        maxWidth: '100%',
        borderRadius: 16,
        backgroundColor: LAWAIH_TOKENS.bgBase,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 16,
        boxSizing: 'border-box',
        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
      }}
    >
      {/* Top pills placeholder */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SkeletonBlock width={72} height={24} borderRadius={9999} />
        <SkeletonBlock width={32} height={32} borderRadius="50%" />
      </div>

      {/* Center artwork / waveform placeholder */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <SkeletonBlock width={88} height={88} borderRadius="50%" />
        <SkeletonBlock width="68%" height={14} borderRadius={4} />
        <SkeletonBlock width="46%" height={12} borderRadius={4} />
      </div>

      {/* Bottom metadata bar placeholder */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SkeletonBlock width={36} height={36} borderRadius="50%" />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <SkeletonBlock width="70%" height={14} borderRadius={4} />
            <SkeletonBlock width="45%" height={11} borderRadius={4} />
          </div>
        </div>
        <SkeletonBlock width="100%" height={4} borderRadius={9999} />
      </div>
    </div>
  </div>
);
