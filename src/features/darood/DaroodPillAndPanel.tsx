import React, { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import { Z_INDEX } from '../../constants/encoreTheme';
import {
  DAROOD_DAILY_LIMIT,
  DAROOD_GOAL,
  formatCompactDarood,
  formatExactDarood,
  getCountryName,
} from './countryMeta';
import { daroodStore } from './daroodStore';

const LazyCountryFlag = React.lazy(() =>
  import('./CountryFlag').then((m) => ({ default: m.CountryFlag }))
);

const DAROOD_KHIZRI_ARABIC = 'صَلَّى اللَّهُ عَلَى حَبِيبِهِ مُحَمَّدٍ وَآلِهِ وَأَصْحَابِهِ وَسَلَّمْ';
const RANK_UP_GREEN = '#3A9B64';
const RANK_DOWN_RED = '#C95A5A';

interface DaroodPillAndPanelProps {
  compact?: boolean;
  onNavigate?: (path: string) => void;
}

/**
 * 1 Billion Darood Shareef — Top Bar Pill & Flat Borderless Monochrome Overlay
 *
 * Strict guardrails obeyed:
 *  - SolarIcon library only (zero new packages, zero custom UI icons)
 *  - Existing brand monochrome tokens only (+ tiny muted green/red rank movement + inline SVG flags)
 *  - Existing UI & Arabic fonts only
 *  - Zero boxes, zero cards, zero shadows, zero divider lines (only the 1B goal progress bar)
 *  - Portaled overlay never interrupts or unmounts persistent audio playback
 */
export const DaroodPillAndPanel: React.FC<DaroodPillAndPanelProps> = ({
  compact = false,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const { width } = useWindowDimensions();
  const isMobile = width < 768;

  const snap = useSyncExternalStore(
    daroodStore.subscribe,
    daroodStore.getSnapshot,
    daroodStore.getSnapshot
  );

  useEffect(() => {
    void daroodStore.fetchSummary(false);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
    void daroodStore.flush();
  }, []);

  const handleOpen = useCallback(() => {
    setOpen(true);
    void daroodStore.fetchSummary(true);
  }, []);

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  if (Platform.OS !== 'web') return null;

  const completed = snap.count >= DAROOD_DAILY_LIMIT;
  const ringRatio = Math.max(0, Math.min(1, snap.count / DAROOD_DAILY_LIMIT));
  const goalPct = Math.max(0, Math.min(100, (snap.globalTotal / (snap.goal || DAROOD_GOAL)) * 100));

  const circleSize = isMobile ? 176 : 196;
  const strokeW = 3;
  const radius = (circleSize - strokeW * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - ringRatio);

  const handleCircleClick = () => {
    if (completed) {
      handleClose();
      onNavigate?.('/tools/tasbih');
      return;
    }
    daroodStore.tap();
  };

  let portalFn: ((node: React.ReactNode, container: Element) => React.ReactPortal) | null = null;
  if (typeof document !== 'undefined') {
    try {
      // Match existing repo pattern (avoids missing @types/react-dom)
      portalFn = require('react-dom').createPortal;
    } catch {
      portalFn = null;
    }
  }

  const overlayNode =
    open ? (
      <div
        role="presentation"
        onClick={handleClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: Z_INDEX.MODAL_CONTENT + 10,
          backgroundColor: 'rgba(0, 0, 0, 0.45)',
          display: 'flex',
          justifyContent: isMobile ? 'center' : 'flex-end',
          alignItems: isMobile ? 'flex-end' : 'stretch',
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="1 Billion Darood Shareef"
          data-testid="darood-panel"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: isMobile ? '100%' : 'min(440px, 100vw)',
            height: isMobile ? 'min(92dvh, 760px)' : '100dvh',
            maxHeight: '100dvh',
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
            color: LAWAIH_TOKENS.textPrimary,
            borderRadius: isMobile ? '20px 20px 0 0' : 0,
            border: 'none',
            boxShadow: 'none',
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            overflowX: 'hidden',
            boxSizing: 'border-box',
            paddingTop: isMobile ? 16 : 20,
            paddingBottom: isMobile ? 'max(28px, env(safe-area-inset-bottom, 0px))' : 32,
            paddingInline: isMobile ? 20 : 28,
            fontFamily: LAWAIH_TOKENS.fontSans,
          }}
        >
          {/* Minimal Close Row (no divider, no border, no box) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: isMobile ? 16 : 24 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: LAWAIH_TOKENS.textSubdued,
              }}
            >
              1 Billion Darood
            </span>
            <button
              type="button"
              aria-label="Close Darood counter"
              onClick={handleClose}
              style={{
                width: 36,
                height: 36,
                borderRadius: 9999,
                border: 'none',
                boxShadow: 'none',
                backgroundColor: 'transparent',
                color: LAWAIH_TOKENS.textSecondary,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <SolarIcon name="close" weight="LineDuotone" size={20} color="currentColor" />
            </button>
          </div>

          {/* 1. Darood-e-Khizri Single-Line Arabic Display */}
          <div
            dir="rtl"
            lang="ar"
            style={{
              fontFamily: LAWAIH_TOKENS.fontArabic,
              fontSize: isMobile ? 'clamp(13px, 3.8vw, 18px)' : 'clamp(16px, 1.5vw, 20px)',
              lineHeight: 2.0,
              letterSpacing: 0,
              textAlign: 'center',
              whiteSpace: 'nowrap',
              color: LAWAIH_TOKENS.textPrimary,
              marginBottom: isMobile ? 26 : 34,
              overflow: 'visible',
            }}
          >
            {DAROOD_KHIZRI_ARABIC}
          </div>

          {/* 2. Circular Tap Button with Monochrome Progress Ring (0..33) */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: isMobile ? 28 : 36 }}>
            <button
              type="button"
              data-testid="darood-tap-circle"
              aria-label={
                completed
                  ? '33 of 33 completed. Continue in Tasbih'
                  : `Recite Darood (${snap.count} of 33)`
              }
              onClick={handleCircleClick}
              onPointerDown={() => setPressed(true)}
              onPointerUp={() => setPressed(false)}
              onPointerLeave={() => setPressed(false)}
              onPointerCancel={() => setPressed(false)}
              style={{
                position: 'relative',
                width: circleSize,
                height: circleSize,
                borderRadius: '50%',
                border: 'none',
                boxShadow: 'none',
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                color: LAWAIH_TOKENS.textPrimary,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                cursor: 'pointer',
                padding: 18,
                userSelect: 'none',
                WebkitTapHighlightColor: 'transparent',
                transform: pressed ? 'scale(0.96)' : 'scale(1)',
                transition: 'transform 110ms cubic-bezier(0.2, 0, 0, 1), background-color 180ms ease',
              }}
            >
              <svg
                width={circleSize}
                height={circleSize}
                viewBox={`0 0 ${circleSize} ${circleSize}`}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  transform: 'rotate(-90deg)',
                  pointerEvents: 'none',
                }}
              >
                <circle
                  cx={circleSize / 2}
                  cy={circleSize / 2}
                  r={radius}
                  fill="none"
                  stroke={LAWAIH_TOKENS.textSubdued}
                  strokeOpacity={0.18}
                  strokeWidth={strokeW}
                />
                <circle
                  cx={circleSize / 2}
                  cy={circleSize / 2}
                  r={radius}
                  fill="none"
                  stroke={LAWAIH_TOKENS.textPrimary}
                  strokeWidth={strokeW}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{ transition: 'stroke-dashoffset 180ms cubic-bezier(0.2, 0, 0, 1)' }}
                />
              </svg>

              <span
                style={{
                  fontSize: completed ? 28 : 42,
                  fontWeight: 600,
                  lineHeight: 1.05,
                  letterSpacing: '-0.02em',
                  fontVariantNumeric: 'tabular-nums',
                  color: LAWAIH_TOKENS.textPrimary,
                }}
              >
                {snap.count}/{DAROOD_DAILY_LIMIT}
              </span>

              {completed ? (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: LAWAIH_TOKENS.textSecondary,
                    marginTop: 2,
                  }}
                >
                  <span>Continue in Tasbih</span>
                  <SolarIcon name="arrow-right" weight="LineDuotone" size={14} color="currentColor" />
                </span>
              ) : null}
            </button>
          </div>

          {/* 3. Single Thin Horizontal Progress Bar for 1 Billion Global Goal */}
          <div style={{ marginBottom: isMobile ? 28 : 34 }}>
            <div
              role="progressbar"
              aria-valuenow={snap.globalTotal}
              aria-valuemin={0}
              aria-valuemax={snap.goal || DAROOD_GOAL}
              aria-label="Global 1 Billion Darood goal progress"
              style={{
                width: '100%',
                height: 3,
                borderRadius: 9999,
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                overflow: 'hidden',
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.max(snap.globalTotal > 0 ? 0.5 : 0, goalPct)}%`,
                  backgroundColor: LAWAIH_TOKENS.textPrimary,
                  borderRadius: 9999,
                  transition: 'width 260ms cubic-bezier(0.2, 0, 0, 1)',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 12,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontSize: 12, color: LAWAIH_TOKENS.textSubdued }}>
                Global goal
              </span>
              <span
                title={`${formatExactDarood(snap.globalTotal)} / 1,000,000,000`}
                style={{ fontSize: 13, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}
              >
                {formatCompactDarood(snap.globalTotal)} / 1B
              </span>
            </div>
          </div>

          {/* 4. Top 11 Countries — Flat Single-Line Rows (zero boxes, borders, shadows, dividers) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {snap.topCountries.length === 0 ? (
              <div
                style={{
                  padding: '12px 0',
                  fontSize: 12.5,
                  color: LAWAIH_TOKENS.textSubdued,
                  textAlign: 'center',
                }}
              >
                {snap.loaded ? 'Updated daily at 00:00 PKT' : 'Loading leaderboard…'}
              </div>
            ) : (
              snap.topCountries.slice(0, 11).map((row) => (
                <div
                  key={`${row.rank}-${row.countryCode}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '4px 0',
                    minHeight: 26,
                  }}
                >
                  <span
                    style={{
                      width: 20,
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: LAWAIH_TOKENS.textSubdued,
                      fontVariantNumeric: 'tabular-nums',
                      textAlign: 'right',
                      flexShrink: 0,
                    }}
                  >
                    {row.rank}
                  </span>

                  <span
                    aria-label={
                      row.movement === 'up'
                        ? 'Rank up'
                        : row.movement === 'down'
                        ? 'Rank down'
                        : 'Rank unchanged'
                    }
                    style={{
                      width: 14,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      color:
                        row.movement === 'up'
                          ? RANK_UP_GREEN
                          : row.movement === 'down'
                          ? RANK_DOWN_RED
                          : LAWAIH_TOKENS.textSubdued,
                    }}
                  >
                    {row.movement === 'up' ? (
                      <SolarIcon name="arrow-up" weight="LineDuotone" size={12} color={RANK_UP_GREEN} />
                    ) : row.movement === 'down' ? (
                      <SolarIcon name="arrow-down" weight="LineDuotone" size={12} color={RANK_DOWN_RED} />
                    ) : (
                      <SolarIcon name="minus" weight="LineDuotone" size={10} color="currentColor" />
                    )}
                  </span>

                  <Suspense fallback={<span style={{ width: 20, height: 14, display: 'inline-block', flexShrink: 0 }} />}>
                    <LazyCountryFlag code={row.countryCode} width={20} height={14} />
                  </Suspense>

                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13.5,
                      fontWeight: 500,
                      color: LAWAIH_TOKENS.textPrimary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {getCountryName(row.countryCode)}
                  </span>

                  <span
                    title={formatExactDarood(row.totalCount)}
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: LAWAIH_TOKENS.textSecondary,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {formatCompactDarood(row.totalCount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <>
      <button
        type="button"
        data-testid="darood-header-pill"
        aria-label={`1 Billion Darood Shareef — ${formatExactDarood(snap.globalTotal)} of 1 billion`}
        title={`${formatExactDarood(snap.globalTotal)} / 1,000,000,000`}
        onClick={handleOpen}
        style={{
          height: compact ? 32 : 34,
          padding: compact ? '0 10px' : '0 12px',
          borderRadius: 9999,
          border: 'none',
          boxShadow: 'none',
          backgroundColor: LAWAIH_TOKENS.bgElevated,
          color: LAWAIH_TOKENS.textPrimary,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <SolarIcon name="globe" weight="LineDuotone" size={14} color="currentColor" />
        <span>{`${formatCompactDarood(snap.globalTotal)} / 1B`}</span>
      </button>

      {overlayNode ? (portalFn && typeof document !== 'undefined' ? portalFn(overlayNode, document.body) : overlayNode) : null}
    </>
  );
};
