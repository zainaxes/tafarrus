/**
 * Taffarus — Reusable Distraction-Free Full-Screen Reading Shell
 *
 * Shared by BOTH **Tadabbur** (Quran Mushaf / Study) and **Books** readers:
 *  - Pairs native Browser Fullscreen API (`requestFullscreen`) with a fixed
 *    full-viewport overlay (`position: fixed; inset: 0; z-index: 9990`) so
 *    it works seamlessly on desktop AND iOS Safari.
 *  - Zero visible chrome while reading.
 *  - Auto-hiding floating Top & Bottom Pill HUD:
 *      - Desktop: moving cursor into top/bottom 10% reveals HUD; hides after 2.5s.
 *      - Mobile/Touch (or center tap): tapping center reveals HUD; hides after 2.5s.
 *  - Effortless page turning:
 *      - Keyboard: `ArrowLeft` / `ArrowRight` respecting `readingDirection` (RTL/LTR), `Esc` exits.
 *      - Touch: horizontal swipe left/right.
 *      - Invisible left/right 10% edge tap zones for one-handed page turning.
 *  - Built-in 3-way Reading Comfort Theme switcher (Classic Paper / Warm Sepia / Night Monochrome),
 *    font-size `A- / A+`, optional `extraSettingsSlot` (e.g. Books Fit Height / Fit Width),
 *    optional compact Play/Pause audio toggle (Tadabbur), and a `1px` bottom progress hairline.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, type ViewStyle } from 'react-native';
import {
  AnchoredPopover,
  ReadingChromeBar,
  TAFFARUS_MOTION,
  useReadingChrome,
} from '../../../motion';
import { buildReaderThemeCssVars, READER_THEME_TOKENS } from './engineLogic';
import type { ReaderPaperTheme, ReadingDirection } from './types';

export interface FullScreenReaderShellProps {
  active: boolean;
  onExit: () => void;
  title: string;
  subtitle?: string;
  readingDirection?: ReadingDirection;
  currentPage: number;
  totalPages: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onGoToPage: (page: number) => void;
  paperTheme: ReaderPaperTheme;
  onSelectPaperTheme: (theme: ReaderPaperTheme) => void;
  onDecreaseFont?: () => void;
  onIncreaseFont?: () => void;
  canDecreaseFont?: boolean;
  canIncreaseFont?: boolean;
  /** Optional extra control inside the top Quick Settings popover (e.g. Fit Height / Fit Width) */
  extraSettingsSlot?: React.ReactNode;
  /** Optional single compact Play/Pause button for Tadabbur recitation */
  audioToggle?: {
    playing: boolean;
    onToggle: () => void;
    label?: string;
  };
  /** Optional content overlay (e.g. Tafseer slide-over drawer) that suppresses edge taps */
  overlayOpen?: boolean;
  children: React.ReactNode;
}

const THEME_CHOICES: ReadonlyArray<{ id: ReaderPaperTheme; label: string; swatch: string; ink: string }> = [
  { id: 'ivory', label: 'Paper', swatch: READER_THEME_TOKENS.ivory.bg, ink: READER_THEME_TOKENS.ivory.ink },
  { id: 'sepia', label: 'Sepia', swatch: READER_THEME_TOKENS.sepia.bg, ink: READER_THEME_TOKENS.sepia.ink },
  { id: 'dark', label: 'Night', swatch: READER_THEME_TOKENS.dark.bg, ink: READER_THEME_TOKENS.dark.ink },
];

export const FullScreenExpandIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 3h6v6" />
    <path d="M9 21H3v-6" />
    <path d="M21 3l-7 7" />
    <path d="M3 21l7-7" />
  </svg>
);

export const FullScreenMinimizeIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 14h6v6" />
    <path d="M20 10h-6V4" />
    <path d="M14 10l7-7" />
    <path d="M3 21l7-7" />
  </svg>
);

export const FullScreenReaderShell: React.FC<FullScreenReaderShellProps> = ({
  active,
  onExit,
  title,
  subtitle,
  readingDirection = 'rtl',
  currentPage,
  totalPages,
  onPrevPage,
  onNextPage,
  onGoToPage,
  paperTheme,
  onSelectPaperTheme,
  onDecreaseFont,
  onIncreaseFont,
  canDecreaseFont = true,
  canIncreaseFont = true,
  extraSettingsSlot,
  audioToggle,
  overlayOpen = false,
  children,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverPillRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const chrome = useReadingChrome(false);
  const hudVisible = chrome.isVisible;
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (hoverPillRef.current || settingsOpen || overlayOpen) return;
    hideTimerRef.current = setTimeout(() => {
      chrome.hide();
    }, 2500);
  }, [chrome, clearHideTimer, overlayOpen, settingsOpen]);

  const revealHud = useCallback(() => {
    chrome.show();
    scheduleHide();
  }, [chrome, scheduleHide]);

  // Enter/exit native browser fullscreen alongside fixed viewport overlay
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    const el = rootRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let enteredNativeFs = false;
    if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
      el.requestFullscreen().then(() => {
        enteredNativeFs = true;
      }).catch(() => {
        // iOS Safari & sandboxed views fall back seamlessly to fixed inset-0 overlay
      });
    }

    const onFsChange = () => {
      if (enteredNativeFs && !document.fullscreenElement && active) {
        onExit();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);

    // Start peacefully with zero chrome visible
    chrome.hide();
    setSettingsOpen(false);

    return () => {
      clearHideTimer();
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFsChange);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [active, clearHideTimer]);

  // Coordinate chrome with overlay/Tafseer: keep chrome visible whenever overlay is open
  useEffect(() => {
    if (!active) return;
    if (overlayOpen) {
      clearHideTimer();
      chrome.show();
    } else if (hudVisible && !settingsOpen && !hoverPillRef.current) {
      scheduleHide();
    } else if (settingsOpen) {
      clearHideTimer();
    }
  }, [active, chrome, hudVisible, overlayOpen, settingsOpen, scheduleHide, clearHideTimer]);

  // Keyboard navigation (`Esc`, `ArrowLeft`, `ArrowRight`) respecting RTL/LTR
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const isRtl = readingDirection === 'rtl';
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (overlayOpen) return;
        e.preventDefault();
        onExit();
        return;
      }
      if (overlayOpen) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isRtl) onNextPage();
        else onPrevPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isRtl) onPrevPage();
        else onNextPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, readingDirection, onExit, onNextPage, onPrevPage, settingsOpen, overlayOpen]);

  // Desktop cursor trigger: moving into top/bottom 10% reveals HUD
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (overlayOpen) return;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const y = e.clientY;
      if (y <= vh * 0.1 || y >= vh * 0.9) {
        revealHud();
      } else if (hudVisible && !hoverPillRef.current && !settingsOpen) {
        scheduleHide();
      }
    },
    [hudVisible, overlayOpen, revealHud, scheduleHide, settingsOpen]
  );

  // Touch swipe page turning
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (overlayOpen || !touchStartRef.current) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;
      touchStartRef.current = null;
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        const isRtl = readingDirection === 'rtl';
        if (dx < 0) {
          // Swiped left
          if (isRtl) onPrevPage();
          else onNextPage();
        } else {
          // Swiped right
          if (isRtl) onNextPage();
          else onPrevPage();
        }
      }
    },
    [onNextPage, onPrevPage, overlayOpen, readingDirection]
  );

  // Center tap toggles HUD (mobile & peaceful desktop fallback)
  const handleCenterCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (overlayOpen) return;
      const target = e.target as HTMLElement | null;
      // Ignore clicks on interactive reading controls (e.g. clicking an ayah or button)
      if (target?.closest('button, a, input, select, [role="button"], [data-mushaf-ayah="1"]')) {
        return;
      }
      if (hudVisible && !settingsOpen) {
        clearHideTimer();
        chrome.hide();
      } else {
        revealHud();
      }
    },
    [chrome, clearHideTimer, hudVisible, overlayOpen, revealHud, settingsOpen]
  );

  if (!active) return null;

  const themeVars = buildReaderThemeCssVars(paperTheme);
  const safeTotal = Math.max(1, totalPages || 1);
  const clampedPage = Math.max(1, Math.min(safeTotal, currentPage || 1));
  const progressPct = safeTotal <= 1 ? 100 : Math.round(((clampedPage - 1) / (safeTotal - 1)) * 100);
  const isRtl = readingDirection === 'rtl';

  const pillSurfaceStyle: React.CSSProperties = {
    backgroundColor: 'var(--paper-surface-elevated)',
    color: 'var(--paper-ink)',
    border: '1px solid var(--paper-border-secondary)',
    borderRadius: 999,
    boxShadow: '0 8px 28px rgba(0, 0, 0, 0.18)',
  };

  return (
    <div
      ref={rootRef}
      data-testid="fullscreen-reader-shell"
      data-paper-theme={paperTheme}
      dir="ltr"
      onMouseMove={handleMouseMove}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={handleCenterCanvasClick}
      className="tquran-scroll-lane"
      style={{
        ...(themeVars as React.CSSProperties),
        position: 'fixed',
        inset: 0,
        zIndex: 9990,
        width: '100vw',
        height: '100dvh',
        overflowY: 'auto',
        overflowX: 'hidden',
        backgroundColor: 'var(--paper-bg)',
        color: 'var(--paper-ink)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        boxSizing: 'border-box',
        WebkitFontSmoothing: 'antialiased',
        transition: 'background-color 180ms ease, color 180ms ease',
      }}
    >
      {/* Subtle Invisible Edge Tap Zones (10% left / 10% right) */}
      {!overlayOpen ? (
        <>
          <button
            type="button"
            aria-label={isRtl ? 'Next page' : 'Previous page'}
            onClick={(e) => {
              e.stopPropagation();
              if (isRtl) onNextPage();
              else onPrevPage();
            }}
            style={{
              position: 'fixed',
              top: '12%',
              bottom: '12%',
              left: 0,
              width: '10%',
              minWidth: 36,
              maxWidth: 110,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              zIndex: 9992,
              padding: 0,
            }}
          />
          <button
            type="button"
            aria-label={isRtl ? 'Previous page' : 'Next page'}
            onClick={(e) => {
              e.stopPropagation();
              if (isRtl) onPrevPage();
              else onNextPage();
            }}
            style={{
              position: 'fixed',
              top: '12%',
              bottom: '12%',
              right: 0,
              width: '10%',
              minWidth: 36,
              maxWidth: 110,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              zIndex: 9992,
              padding: 0,
            }}
          />
        </>
      ) : null}

      {/* Always-accessible subtle floating Exit Full-Screen pill (opacity 0.55 -> 1.0 on hover/tap) */}
      <button
        type="button"
        data-testid="fullscreen-floating-exit-btn"
        aria-label="Exit full screen (Escape)"
        title="Exit full screen (Esc)"
        onClick={(e) => {
          e.stopPropagation();
          onExit();
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.opacity = '1';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.opacity = '0.55';
        }}
        style={{
          position: 'fixed',
          top: 'max(14px, env(safe-area-inset-top))',
          right: 'max(16px, env(safe-area-inset-right))',
          width: 36,
          height: 36,
          borderRadius: 9999,
          border: '1px solid var(--paper-border-secondary)',
          backgroundColor: 'var(--paper-surface-elevated)',
          color: 'var(--paper-ink)',
          opacity: 0.55,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          zIndex: 9998,
          transition: 'opacity 140ms ease',
          boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
        }}
      >
        <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>×</span>
      </button>

      {/* Main Centered Reading Canvas with Generous Outer Margins (dir restored inside so scrollbar stays on right edge!) */}
      <div
        dir={readingDirection}
        style={{
          width: '100%',
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: 'clamp(18px, 3vh, 36px) clamp(12px, 3vw, 40px) 72px',
          boxSizing: 'border-box',
        }}
      >
        {children}
      </div>

      {/* Auto-Hiding Top Floating Pill (UI-thread ReadingChromeBar) */}
      <ReadingChromeBar
        chromeVisible={chrome.chromeVisible}
        isVisible={hudVisible}
        edge="top"
        offsetPx={64}
        style={{
          position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as ViewStyle['position'],
          top: 14,
          left: 0,
          right: 0,
          alignItems: 'center',
          zIndex: 9995,
        }}
      >
        <div
          dir={readingDirection}
          onMouseEnter={() => {
            hoverPillRef.current = true;
            clearHideTimer();
            chrome.show();
          }}
          onMouseLeave={() => {
            hoverPillRef.current = false;
            scheduleHide();
          }}
          onClick={(e) => e.stopPropagation()}
          style={{
            marginTop: 'env(safe-area-inset-top, 0px)',
            maxWidth: 'calc(100vw - 24px)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 10px',
            ...pillSurfaceStyle,
          }}
        >
        <button
          type="button"
          onClick={onExit}
          aria-label="Exit full screen"
          title="Exit full screen (Esc)"
          style={hudIconBtnStyle}
        >
          <FullScreenMinimizeIcon size={15} />
        </button>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            maxWidth: 'min(42vw, 320px)',
            paddingInline: 4,
          }}
        >
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </span>
          {subtitle ? (
            <span
              style={{
                fontSize: 11,
                color: 'var(--paper-ink-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {subtitle}
            </span>
          ) : null}
        </div>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-label="Reader settings"
            aria-expanded={settingsOpen}
            style={{
              ...hudIconBtnStyle,
              paddingInline: 10,
              width: 'auto',
              fontSize: 12,
              fontWeight: 600,
              gap: 4,
            }}
          >
            <span>Aa</span>
          </button>

          <AnchoredPopover
            visible={settingsOpen}
            anchor="top-end"
            isRtl={isRtl}
            style={{
              position: 'absolute',
              top: '100%',
              marginTop: 8,
              ...(isRtl ? { left: 0 } : { right: 0 }),
              zIndex: 9998,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(300px, calc(100vw - 24px))',
                backgroundColor: 'var(--paper-surface-elevated)',
                border: '1px solid var(--paper-border-primary)',
                borderRadius: 12,
                padding: 14,
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                color: 'var(--paper-ink)',
              }}
            >
              {/* Font size A- / A+ */}
              {onDecreaseFont && onIncreaseFont ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--paper-ink-muted)', fontWeight: 500 }}>
                    Text / Zoom
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      disabled={!canDecreaseFont}
                      onClick={onDecreaseFont}
                      style={{
                        ...hudSmallPillBtn,
                        opacity: canDecreaseFont ? 1 : 0.4,
                      }}
                    >
                      A-
                    </button>
                    <button
                      type="button"
                      disabled={!canIncreaseFont}
                      onClick={onIncreaseFont}
                      style={{
                        ...hudSmallPillBtn,
                        opacity: canIncreaseFont ? 1 : 0.4,
                      }}
                    >
                      A+
                    </button>
                  </div>
                </div>
              ) : null}

              {/* 3-Way Reading Comfort Theme Switcher */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--paper-ink-muted)', fontWeight: 500 }}>
                  Reading Theme
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {THEME_CHOICES.map((tc) => {
                    const selected = paperTheme === tc.id;
                    return (
                      <button
                        key={tc.id}
                        type="button"
                        onClick={() => onSelectPaperTheme(tc.id)}
                        aria-pressed={selected}
                        style={{
                          height: 36,
                          borderRadius: 8,
                          border: selected
                            ? '2px solid var(--paper-accent)'
                            : '1px solid var(--paper-border-secondary)',
                          backgroundColor: tc.swatch,
                          color: tc.ink,
                          fontSize: 12,
                          fontWeight: selected ? 700 : 500,
                          cursor: 'pointer',
                        }}
                      >
                        {tc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {extraSettingsSlot ? (
                <div style={{ borderTop: '1px solid var(--paper-highlight)', paddingTop: 10 }}>
                  {extraSettingsSlot}
                </div>
              ) : null}
            </div>
          </AnchoredPopover>
        </div>
        </div>
      </ReadingChromeBar>

      {/* Auto-Hiding Bottom Floating Pill (UI-thread ReadingChromeBar) */}
      <ReadingChromeBar
        chromeVisible={chrome.chromeVisible}
        isVisible={hudVisible}
        edge="bottom"
        offsetPx={64}
        style={{
          position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as ViewStyle['position'],
          bottom: 16,
          left: 0,
          right: 0,
          alignItems: 'center',
          zIndex: 9995,
        }}
      >
        <div
          dir={readingDirection}
          onMouseEnter={() => {
            hoverPillRef.current = true;
            clearHideTimer();
            chrome.show();
          }}
          onMouseLeave={() => {
            hoverPillRef.current = false;
            scheduleHide();
          }}
          onClick={(e) => e.stopPropagation()}
          style={{
            marginBottom: 'env(safe-area-inset-bottom, 0px)',
            width: 'min(440px, calc(100vw - 24px))',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            boxSizing: 'border-box',
            ...pillSurfaceStyle,
          }}
        >
        <button
          type="button"
          onClick={onPrevPage}
          disabled={clampedPage <= 1}
          aria-label="Previous page"
          style={{ ...hudIconBtnStyle, opacity: clampedPage <= 1 ? 0.35 : 1 }}
        >
          {isRtl ? '→' : '←'}
        </button>

        <input
          type="range"
          min={1}
          max={safeTotal}
          value={clampedPage}
          onChange={(e) => onGoToPage(Number(e.target.value))}
          aria-label="Page slider"
          style={{
            flex: 1,
            minWidth: 0,
            accentColor: 'var(--paper-accent)',
            cursor: safeTotal > 1 ? 'pointer' : 'default',
          }}
        />

        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            color: 'var(--paper-ink-muted)',
          }}
        >
          {clampedPage} / {safeTotal}
        </span>

        <button
          type="button"
          onClick={onNextPage}
          disabled={clampedPage >= safeTotal}
          aria-label="Next page"
          style={{ ...hudIconBtnStyle, opacity: clampedPage >= safeTotal ? 0.35 : 1 }}
        >
          {isRtl ? '←' : '→'}
        </button>

        {audioToggle ? (
          <button
            type="button"
            onClick={audioToggle.onToggle}
            aria-label={audioToggle.label || (audioToggle.playing ? 'Pause recitation' : 'Play recitation')}
            style={{
              ...hudIconBtnStyle,
              backgroundColor: audioToggle.playing ? 'var(--paper-accent)' : 'transparent',
              color: audioToggle.playing ? 'var(--paper-on-accent)' : 'var(--paper-ink)',
              border: '1px solid var(--paper-border-secondary)',
              fontSize: 12,
            }}
          >
            {audioToggle.playing ? '❚❚' : '▶'}
          </button>
        ) : null}
        </div>
      </ReadingChromeBar>

      {/* Subtle 1px Reading Progress Hairline at Very Bottom Edge */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: 'var(--paper-highlight)',
          zIndex: 9996,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            height: '100%',
            width: '100%',
            transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
            transformOrigin: isRtl ? 'right center' : 'left center',
            backgroundColor: 'var(--paper-accent)',
            transition: `transform ${TAFFARUS_MOTION.duration.micro}ms ${TAFFARUS_MOTION.css.tactile}`,
            willChange: 'transform',
          }}
        />
      </div>
    </div>
  );
};

const hudIconBtnStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 999,
  border: 'none',
  backgroundColor: 'transparent',
  color: 'var(--paper-ink)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  flexShrink: 0,
  fontSize: 14,
  fontWeight: 600,
};

const hudSmallPillBtn: React.CSSProperties = {
  height: 30,
  minWidth: 38,
  paddingInline: 10,
  borderRadius: 6,
  border: '1px solid var(--paper-border-secondary)',
  backgroundColor: 'var(--paper-bg)',
  color: 'var(--paper-ink)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

export default FullScreenReaderShell;
