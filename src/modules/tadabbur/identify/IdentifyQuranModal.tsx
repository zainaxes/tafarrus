/**
 * Taffarus Unified Audio Identifier — Focused Blurred-Backdrop Modal & Trigger Icon
 *
 * Design System (Strict Compliance):
 *  - Dull Matte Black canvas/surfaces: #0B0B0B / #141414 / #1D1D1D
 *  - Primary text: #E5E5E5, metadata: #949494
 *  - Deep Ceramic Teal accent strictly: #767676 / #212121
 *  - Zero emojis, zero AI sparkle/robot icons, zero neon gradients, zero pill clutter
 *  - Compositor-only ring pulse (`transform`, `opacity`) driven at 60fps via rAF
 *  - Guaranteed instant microphone & network release on Close, Backdrop click, Esc, or Back
 */

import React, { useEffect, useRef } from 'react';
import { ENCORE, MOTION, RADIUS } from '../../../constants/encoreTheme';
import { HARD_TIMEOUT_MS } from './config';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import { shellLabel } from '../language/shellLabels';
import { useIdentifyOrchestrator } from './useIdentifyOrchestrator';
import type { VerifiedMushafCandidate } from './types';

const ARABIC_FONT = "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif";
const URDU_FONT = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif";
const SANS_FONT = ENCORE.fontSans;

function formatTimestampMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCategoryLabel(category: 'naat' | 'bayan' | 'nasheed'): string {
  if (category === 'bayan') return 'Bayan';
  if (category === 'nasheed') return 'Nasheed';
  return 'Naat';
}

export function IdentifyWaveIcon({
  color = 'currentColor',
  size = 16,
}: {
  color?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v18" />
      <path d="M8 7v10" />
      <path d="M16 7v10" />
      <path d="M4 10.5v3" />
      <path d="M20 10.5v3" />
    </svg>
  );
}

export interface IdentifyTriggerButtonProps {
  onClick: () => void;
  variant?: 'hub' | 'mushaf';
  testId?: string;
}

export const IdentifyTriggerButton: React.FC<IdentifyTriggerButtonProps> = ({
  onClick,
  variant = 'hub',
  testId = 'tadabbur-identify-trigger',
}) => {
  const { language } = useTadabburLanguage();
  const isMushaf = variant === 'mushaf';

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label="Identify Quran, Naat, or Bayan"
      title="Identify Quran, Naat, or Bayan"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{
        height: isMushaf ? 30 : 34,
        minWidth: isMushaf ? 34 : 40,
        padding: isMushaf ? '0 8px' : '0 12px',
        borderRadius: isMushaf ? RADIUS.sm : RADIUS.md,
        border: isMushaf ? 'none' : `1px solid ${ENCORE.borderSubtle}`,
        borderLeft: isMushaf ? `1px solid ${ENCORE.borderSubtle}` : undefined,
        backgroundColor: isMushaf ? 'transparent' : ENCORE.bgSurface,
        color: ENCORE.textPrimary,
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        whiteSpace: 'nowrap',
        flexShrink: 0,
        transition: `background-color ${MOTION.fast}ms ${MOTION.easing}, border-color ${MOTION.fast}ms ${MOTION.easing}, color ${MOTION.fast}ms ${MOTION.easing}`,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = ENCORE.bgSurfaceHover;
        if (!isMushaf) {
          e.currentTarget.style.borderColor = ENCORE.borderHover;
        }
        e.currentTarget.style.color = ENCORE.textPrimary;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = isMushaf ? 'transparent' : ENCORE.bgSurface;
        if (!isMushaf) {
          e.currentTarget.style.borderColor = ENCORE.borderSubtle;
        }
        e.currentTarget.style.color = ENCORE.textPrimary;
      }}
    >
      <IdentifyWaveIcon color={ENCORE.textPrimary} size={15} />
      {!isMushaf ? <span>{shellLabel(language, 'Identify')}</span> : null}
    </button>
  );
};

export interface IdentifyQuranModalProps {
  open: boolean;
  onClose: () => void;
  apiBaseUrl?: string;
  onPauseExternalAudio?: () => Promise<void> | void;
  requestWakeLock?: () => Promise<() => void>;
  onNavigateToAyah: (target: { surah: number; ayah: number; word?: number; autoPlay?: boolean }) => void;
  onPlayRecitation?: (target: { surah: number; ayah: number }) => Promise<void> | void;
  onPlayExternalTrack?: (trackId: string, startSec: number) => Promise<void> | void;
}

export const IdentifyQuranModal: React.FC<IdentifyQuranModalProps> = ({
  open,
  onClose,
  apiBaseUrl,
  onPauseExternalAudio,
  requestWakeLock,
  onNavigateToAyah,
  onPlayRecitation,
  onPlayExternalTrack,
}) => {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const pushedHistoryRef = useRef<boolean>(false);

  const handleResolvedNavigation = (target: { surah: number; ayah: number; word?: number }) => {
    onClose();
    onNavigateToAyah(target);
  };

  const handleResolvedTrackPlay = async (trackId: string, startSec: number) => {
    onClose();
    if (onPlayExternalTrack) {
      await onPlayExternalTrack(trackId, startSec);
    }
  };

  const orchestrator = useIdentifyOrchestrator({
    apiBaseUrl,
    onPauseExternalAudio,
    requestWakeLock,
    onNavigateToAyah: handleResolvedNavigation,
    onPlayExternalTrack: handleResolvedTrackPlay,
  });

  const {
    start,
    cancel,
    stopListening,
    tryCloudBoost,
    selectCandidate,
    cancelTrackHandoff,
    playMatchedTrackNow,
    rmsRef,
    state,
  } = orchestrator;

  useEffect(() => {
    if (!open) {
      void cancel();
      return;
    }
    void start();
    return () => {
      void cancel();
    };
  }, [open, start, cancel]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void cancel().finally(onClose);
      }
    };

    const handlePopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        void cancel().finally(onClose);
      }
    };

    try {
      window.history.pushState({ lawaihIdentifyModal: true }, '');
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        try {
          if (
            window.history.state &&
            (window.history.state as { lawaihIdentifyModal?: boolean }).lawaihIdentifyModal
          ) {
            window.history.back();
          }
        } catch {
          // ignore
        }
      }
    };
  }, [open, cancel, onClose]);

  useEffect(() => {
    if (!open || (state !== 'listening' && state !== 'narrowing')) return;
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let smoothed = 0;

    const tick = () => {
      const target = Math.min(1, rmsRef.current * 4.5);
      smoothed = smoothed * 0.8 + target * 0.2;

      if (!prefersReducedMotion) {
        const innerScale = 1 + smoothed * 0.22;
        const outerScale = 1 + smoothed * 0.42;
        const outerOpacity = 0.16 + smoothed * 0.34;
        if (ringRef.current) {
          ringRef.current.style.transform = `scale(${innerScale.toFixed(3)})`;
        }
        if (outerRingRef.current) {
          outerRingRef.current.style.transform = `scale(${outerScale.toFixed(3)})`;
          outerRingRef.current.style.opacity = outerOpacity.toFixed(3);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, state, rmsRef]);

  if (!open) return null;

  const handleCloseClick = () => {
    void cancel().finally(onClose);
  };

  const progressPct = Math.round((orchestrator.downloadProgress?.fraction ?? 0) * 100);
  const elapsedSec = Math.min(
    Math.ceil(HARD_TIMEOUT_MS / 1000),
    Math.floor(orchestrator.elapsedMs / 1000)
  );
  const maxSec = Math.round(HARD_TIMEOUT_MS / 1000);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="identify-quran-modal-title"
      data-testid="identify-quran-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseClick();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 950,
        backgroundColor: ENCORE.bgOverlay,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        fontFamily: SANS_FONT,
      }}
    >
      <style>{`
        .identify-modal-btn:focus-visible {
          outline: 2px solid ${ENCORE.borderFocus};
          outline-offset: 2px;
        }
        .identify-candidate-card {
          width: 100%;
          text-align: left;
          background: ${ENCORE.bgSurface};
          border: 1px solid ${ENCORE.borderSubtle};
          border-radius: ${RADIUS.md}px;
          padding: 16px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 8px;
          transition: border-color ${MOTION.base}ms ${MOTION.easing}, background-color ${MOTION.base}ms ${MOTION.easing};
        }
        .identify-candidate-card:hover {
          border-color: ${ENCORE.borderStrong};
          background: ${ENCORE.bgSurfaceHover};
        }
        .identify-candidate-card:focus-visible {
          border-color: ${ENCORE.borderStrong};
          background: ${ENCORE.bgSurfaceHover};
          outline: 2px solid ${ENCORE.borderFocus};
          outline-offset: 2px;
        }
        @keyframes identifyMonochromePulse {
          0%, 100% { opacity: 0.4; transform: scale(0.96); }
          50% { opacity: 0.9; transform: scale(1.04); }
        }
        .identify-catalog-pulse {
          animation: identifyMonochromePulse 1.6s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .identify-catalog-pulse {
            animation: none;
          }
        }
      `}</style>

      <div
        style={{
          width: '100%',
          maxWidth: 460,
          backgroundColor: ENCORE.bgElevated,
          border: `1px solid ${ENCORE.borderSubtle}`,
          borderRadius: RADIUS.lg,
          padding: '20px 24px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          boxShadow: ENCORE.shadowLg,
          color: ENCORE.textPrimary,
          maxHeight: '88vh',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <h2
              id="identify-quran-modal-title"
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 600,
                color: ENCORE.textPrimary,
                letterSpacing: '-0.01em',
              }}
            >
              Identify recitation &amp; audio
            </h2>
            <span style={{ fontSize: 12, color: ENCORE.textSecondary }}>
              Quran, Naat &amp; Bayan catalog
            </span>
          </div>

          <button
            type="button"
            data-testid="identify-close-btn"
            aria-label="Close audio identifier"
            className="identify-modal-btn"
            onClick={handleCloseClick}
            style={{
              width: 34,
              height: 34,
              borderRadius: RADIUS.md,
              border: `1px solid ${ENCORE.borderSubtle}`,
              backgroundColor: ENCORE.bgSurface,
              color: ENCORE.textSecondary,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* State 1: One-Time Offline Model Download */}
        {orchestrator.state === 'downloading_model' ? (
          <div
            data-testid="identify-state-downloading"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderSubtle}`,
              borderRadius: RADIUS.md,
              padding: '20px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 14,
                  fontWeight: 500,
                  color: ENCORE.textPrimary,
                }}
              >
                <span>Preparing offline Quran recognition…</span>
                <span style={{ color: ENCORE.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
                  {progressPct}%
                </span>
              </div>
              <span style={{ fontSize: 12, color: ENCORE.textSecondary, lineHeight: 1.45 }}>
                One-time ~2.5 MB offline model saved on your device. Live microphone audio is analyzed locally and works offline afterward.
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                width: '100%',
                height: 6,
                borderRadius: RADIUS.pill,
                backgroundColor: ENCORE.bgSurface,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.max(4, progressPct)}%`,
                  height: '100%',
                  backgroundColor: ENCORE.accentPrimary,
                  transition: `width ${MOTION.base}ms ${MOTION.easing}`,
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                data-testid="identify-cancel-download"
                className="identify-modal-btn"
                onClick={handleCloseClick}
                style={{
                  height: 40,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {/* State 2: Listening / Narrowing */}
        {orchestrator.state === 'listening' || orchestrator.state === 'narrowing' ? (
          <div
            data-testid="identify-state-listening"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderSubtle}`,
              borderRadius: RADIUS.md,
              padding: '28px 16px 24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: 112,
                height: 112,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                ref={outerRingRef}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 6,
                  borderRadius: '50%',
                  border: `1px solid ${ENCORE.borderStrong}`,
                  backgroundColor: ENCORE.bgSurface,
                  opacity: 0.2,
                  willChange: 'transform, opacity',
                }}
              />
              <div
                ref={ringRef}
                aria-hidden="true"
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: '50%',
                  backgroundColor: ENCORE.bgSurface,
                  border: `1.5px solid ${ENCORE.borderStrong}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  willChange: 'transform',
                }}
              >
                <IdentifyWaveIcon color={ENCORE.textPrimary} size={26} />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                textAlign: 'center',
              }}
            >
              <span
                data-testid="identify-live-status"
                style={{
                  fontSize: 16,
                  fontWeight: 600,
                  color: ENCORE.textPrimary,
                }}
              >
                {orchestrator.state === 'narrowing' || orchestrator.softTimeoutReached
                  ? 'Keep listening. Narrowing down Surah…'
                  : 'Listening for Quran…'}
              </span>

              <span
                style={{
                  fontSize: 13,
                  color: orchestrator.silenceWarning ? ENCORE.textPrimary : ENCORE.textSecondary,
                  lineHeight: 1.45,
                  minHeight: 18,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {orchestrator.silenceWarning
                  ? 'No audio detected. Move closer to the sound.'
                  : `Hold near the audio · ${elapsedSec}s / ${maxSec}s`}
              </span>
            </div>

            <button
              type="button"
              data-testid="identify-stop-btn"
              className="identify-modal-btn"
              onClick={() => void stopListening()}
              style={{
                height: 44,
                minWidth: 132,
                padding: '0 20px',
                borderRadius: RADIUS.md,
                border: `1px solid ${ENCORE.accentPrimary}`,
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Stop
            </button>
          </div>
        ) : null}

        {/* State 2B: Checking Taffarus Catalog / Noisy-Quran Cloud Boost */}
        {orchestrator.state === 'checking_catalog' || orchestrator.state === 'cloud_boost' ? (
          <div
            data-testid={
              orchestrator.state === 'cloud_boost'
                ? 'identify-state-cloud-boost'
                : 'identify-state-checking-catalog'
            }
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderHover}`,
              borderRadius: RADIUS.md,
              padding: '28px 16px 24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 16,
              textAlign: 'center',
            }}
          >
            <div
              className="identify-catalog-pulse"
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                backgroundColor: ENCORE.bgSurface,
                border: `1.5px solid ${ENCORE.borderStrong}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IdentifyWaveIcon color={ENCORE.textPrimary} size={24} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: ENCORE.textPrimary }}>
                {orchestrator.state === 'cloud_boost'
                  ? 'Matching against verified Mushaf…'
                  : 'Checking Taffarus catalog…'}
              </span>
              <span style={{ fontSize: 13, color: ENCORE.textSecondary, lineHeight: 1.45 }}>
                {orchestrator.state === 'cloud_boost'
                  ? 'Boosting clarity for noisy recitation'
                  : 'Searching Naats, Bayans, and verified lyrics'}
              </span>
            </div>

            <button
              type="button"
              data-testid="identify-cancel-catalog"
              className="identify-modal-btn"
              onClick={handleCloseClick}
              style={{
                height: 40,
                padding: '0 16px',
                borderRadius: RADIUS.md,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: ENCORE.bgSurface,
                color: ENCORE.textSecondary,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        ) : null}

        {/* State 3: Locked Verified Quran Match */}
        {orchestrator.state === 'locked' && orchestrator.lockedMatch ? (
          <div
            data-testid="identify-state-locked"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderStrong}`,
              borderRadius: RADIUS.md,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 13,
                color: ENCORE.textPrimary,
                fontWeight: 600,
              }}
            >
              <span>Verse matched</span>
              <span style={{ color: ENCORE.textSecondary, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                {orchestrator.lockedMatch.surahNameEn} · Ayah {orchestrator.lockedMatch.ayah}
              </span>
            </div>

            <p
              dir="rtl"
              lang="ar"
              data-testid="identify-locked-arabic"
              style={{
                margin: 0,
                fontFamily: ARABIC_FONT,
                fontSize: 22,
                lineHeight: 2.2,
                letterSpacing: 0,
                fontSynthesis: 'none',
                unicodeBidi: 'isolate',
                color: ENCORE.textPrimary,
                textAlign: 'end',
              }}
            >
              {orchestrator.lockedMatch.arabicVerse}
            </p>

            {orchestrator.lockedMatch.translationUr ? (
              <p
                dir="rtl"
                lang="ur"
                data-testid="identify-locked-urdu"
                style={{
                  margin: 0,
                  fontFamily: URDU_FONT,
                  fontSize: 15,
                  lineHeight: 2.35,
                  letterSpacing: 0,
                  fontSynthesis: 'none',
                  unicodeBidi: 'isolate',
                  overflow: 'visible',
                  color: ENCORE.textSecondary,
                  textAlign: 'end',
                }}
              >
                {orchestrator.lockedMatch.translationUr}
              </p>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                type="button"
                data-testid="identify-open-locked"
                className="identify-modal-btn"
                onClick={() => selectCandidate(orchestrator.lockedMatch!)}
                style={{
                  flex: 1,
                  minWidth: 160,
                  height: 44,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.accentPrimary}`,
                  backgroundColor: ENCORE.accentPrimary,
                  color: ENCORE.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Open in Quran reader at Ayah
              </button>
              <button
                type="button"
                data-testid="identify-play-recitation"
                className="identify-modal-btn"
                onClick={() => {
                  const match = orchestrator.lockedMatch!;
                  if (onPlayRecitation) {
                    onClose();
                    void onPlayRecitation({ surah: match.surah, ayah: match.ayah });
                  } else {
                    onClose();
                    onNavigateToAyah({ surah: match.surah, ayah: match.ayah, word: match.word, autoPlay: true });
                  }
                }}
                style={{
                  height: 44,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderHover}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Play recitation
              </button>
            </div>
          </div>
        ) : null}

        {/* State 3B: Matched Taffarus Ecosystem Track (Naat / Bayan / Nasheed) */}
        {orchestrator.state === 'lawaih_track' && orchestrator.matchedTrack ? (
          <div
            data-testid="identify-state-lawaih-track"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderStrong}`,
              borderRadius: RADIUS.md,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 12,
              }}
            >
              <span style={{ color: ENCORE.textPrimary, fontWeight: 600, letterSpacing: '0.01em' }}>
                {formatCategoryLabel(orchestrator.matchedTrack.category)} · Taffarus library
              </span>
              {orchestrator.matchedTrack.matched_ms > 0 ? (
                <span
                  data-testid="identify-matched-timestamp"
                  style={{
                    color: ENCORE.textPrimary,
                    backgroundColor: ENCORE.bgSurface,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    borderRadius: RADIUS.sm,
                    padding: '2px 8px',
                    fontSize: 12,
                    fontWeight: 500,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Matched at {formatTimestampMmSs(orchestrator.matchedTrack.matched_ms)}
                </span>
              ) : null}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {orchestrator.matchedTrack.cover_url ? (
                <img
                  src={orchestrator.matchedTrack.cover_url}
                  alt={orchestrator.matchedTrack.title}
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: RADIUS.md,
                    objectFit: 'cover',
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  aria-hidden="true"
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: RADIUS.md,
                    backgroundColor: ENCORE.bgSurface,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <IdentifyWaveIcon color={ENCORE.textPrimary} size={24} />
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <span
                  data-testid="identify-track-title"
                  style={{
                    fontSize: 16,
                    fontWeight: 600,
                    color: ENCORE.textPrimary,
                    lineHeight: 1.35,
                  }}
                >
                  {orchestrator.matchedTrack.title}
                </span>
                <span style={{ fontSize: 13, color: ENCORE.textSecondary }}>
                  {orchestrator.matchedTrack.scholar_name}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                data-testid="identify-play-track-btn"
                className="identify-modal-btn"
                onClick={() => playMatchedTrackNow(orchestrator.matchedTrack!)}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.accentPrimary}`,
                  backgroundColor: ENCORE.accentPrimary,
                  color: ENCORE.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {orchestrator.trackHandoffPending ? 'Opening in player…' : 'Play in Taffarus'}
              </button>

              {orchestrator.trackHandoffPending ? (
                <button
                  type="button"
                  data-testid="identify-cancel-handoff-btn"
                  className="identify-modal-btn"
                  onClick={cancelTrackHandoff}
                  style={{
                    height: 44,
                    padding: '0 16px',
                    borderRadius: RADIUS.md,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgSurface,
                    color: ENCORE.textPrimary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="identify-retry-track-btn"
                  className="identify-modal-btn"
                  onClick={() => void start()}
                  style={{
                    height: 44,
                    padding: '0 16px',
                    borderRadius: RADIUS.md,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgSurface,
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Try again
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* State 4: Honest Mutashabihat Disambiguation (2-4 Verified Mushaf Cards) */}
        {orchestrator.state === 'ambiguous' ? (
          <div
            data-testid="identify-state-ambiguous"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <p style={{ margin: 0, fontSize: 14, color: ENCORE.textPrimary, lineHeight: 1.5 }}>
              Multiple matching verses. Select the one you heard.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {orchestrator.candidates.map((cand: VerifiedMushafCandidate) => (
                <button
                  key={cand.ayahKey}
                  type="button"
                  data-testid={`identify-candidate-${cand.surah}-${cand.ayah}`}
                  className="identify-candidate-card"
                  onClick={() => selectCandidate(cand)}
                >
                  <div
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600, color: ENCORE.textPrimary }}>
                      {cand.surahNameEn} · Ayah {cand.ayah}
                    </span>
                    <span
                      dir="rtl"
                      lang="ar"
                      style={{
                        fontFamily: ARABIC_FONT,
                        fontSize: 15,
                        color: ENCORE.textSecondary,
                      }}
                    >
                      {cand.surahNameAr}
                    </span>
                  </div>

                  <div
                    dir="rtl"
                    lang="ar"
                    style={{
                      width: '100%',
                      fontFamily: ARABIC_FONT,
                      fontSize: 19,
                      lineHeight: 1.85,
                      color: ENCORE.textPrimary,
                      textAlign: 'right',
                    }}
                  >
                    {cand.arabicVerse}
                  </div>

                  {cand.nextWordsArabic ? (
                    <div
                      style={{
                        width: '100%',
                        paddingTop: 8,
                        borderTop: `1px solid ${ENCORE.borderSubtle}`,
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span style={{ fontSize: 12, color: ENCORE.textSecondary, flexShrink: 0 }}>
                        Continues:
                      </span>
                      <span
                        dir="rtl"
                        lang="ar"
                        style={{
                          fontFamily: ARABIC_FONT,
                          fontSize: 15,
                          color: ENCORE.textPrimary,
                          textAlign: 'right',
                        }}
                      >
                        {cand.nextWordsArabic}…
                      </span>
                    </div>
                  ) : null}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
              <button
                type="button"
                data-testid="identify-retry-ambiguous"
                className="identify-modal-btn"
                onClick={() => void start()}
                style={{
                  height: 40,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Listen again
              </button>
            </div>
          </div>
        ) : null}

        {/* State 4B: Not in Taffarus's Library Yet (Phase 3 Stub Boundary — Zero External URLs) */}
        {orchestrator.state === 'not_in_ecosystem' ? (
          <div
            data-testid="identify-state-not-in-ecosystem"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderSubtle}`,
              borderRadius: RADIUS.md,
              padding: '24px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 600, color: ENCORE.textPrimary }}>
              Not in Taffarus&apos;s library yet
            </span>
            <p style={{ margin: 0, fontSize: 13, color: ENCORE.textSecondary, lineHeight: 1.55 }}>
              No Quran verse, Naat, or Bayan in Taffarus matched this audio.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 4 }}>
              <button
                type="button"
                data-testid="identify-not-in-eco-retry"
                className="identify-modal-btn"
                onClick={() => void start()}
                style={{
                  height: 44,
                  padding: '0 20px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.accentPrimary}`,
                  backgroundColor: ENCORE.accentPrimary,
                  color: ENCORE.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Try again
              </button>
              <button
                type="button"
                data-testid="identify-not-in-eco-close"
                className="identify-modal-btn"
                onClick={handleCloseClick}
                style={{
                  height: 44,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        ) : null}

        {/* State 5: Clean No Match / Error + 1-Tap Noisy-Quran Cloud Boost */}
        {orchestrator.state === 'no_match' || orchestrator.state === 'error' ? (
          <div
            data-testid="identify-state-fallback"
            style={{
              backgroundColor: ENCORE.bgCanvas,
              border: `1px solid ${ENCORE.borderSubtle}`,
              borderRadius: RADIUS.md,
              padding: '24px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 16,
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 14,
                color: ENCORE.textPrimary,
                lineHeight: 1.55,
              }}
            >
              {orchestrator.state === 'error' && orchestrator.error
                ? orchestrator.error.message
                : "Couldn't recognize the audio. Hold closer to the sound."}
            </p>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              {orchestrator.canTryCloudBoost ? (
                <button
                  type="button"
                  data-testid="identify-cloud-boost-btn"
                  className="identify-modal-btn"
                  onClick={() => void tryCloudBoost()}
                  style={{
                    height: 44,
                    padding: '0 16px',
                    borderRadius: RADIUS.md,
                    border: `1px solid ${ENCORE.accentPrimary}`,
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Try cloud boost
                </button>
              ) : null}
              <button
                type="button"
                data-testid="identify-try-again-btn"
                className="identify-modal-btn"
                onClick={() => void start()}
                style={{
                  height: 44,
                  padding: '0 20px',
                  borderRadius: RADIUS.md,
                  border: orchestrator.canTryCloudBoost
                    ? `1px solid ${ENCORE.borderHover}`
                    : `1px solid ${ENCORE.accentPrimary}`,
                  backgroundColor: orchestrator.canTryCloudBoost
                    ? ENCORE.bgSurface
                    : ENCORE.accentPrimary,
                  color: orchestrator.canTryCloudBoost
                    ? ENCORE.textPrimary
                    : ENCORE.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Try again
              </button>
              <a
                href="/search?focus=1"
                data-testid="identify-manual-search-link"
                onClick={() => handleCloseClick()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: 44,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textPrimary,
                  fontSize: 14,
                  fontWeight: 500,
                  textDecoration: 'none',
                }}
              >
                Search manually
              </a>
              <button
                type="button"
                data-testid="identify-dismiss-btn"
                className="identify-modal-btn"
                onClick={handleCloseClick}
                style={{
                  height: 44,
                  padding: '0 16px',
                  borderRadius: RADIUS.md,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                  backgroundColor: ENCORE.bgSurface,
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default IdentifyQuranModal;
