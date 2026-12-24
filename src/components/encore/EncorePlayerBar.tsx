import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { DecorativeIonicons as Ionicons } from '../DecorativeIonicons';
import {
  ENCORE,
  TABULAR_NUMS_STYLE,
  Z_INDEX,
  isRtlText,
  slugifyLabel,
} from '../../constants/encoreTheme';
import { formatDuration, formatPosition } from '../../utils/formatDuration';
import { useLawaih } from '../../context/LawaihContext';
import { usePlaybackProgress } from '../../store/playbackProgressStore';
import { SmartArtwork } from '../SmartArtwork';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { getScholarRoleLabel, resolveScholarRole } from '../../utils/catalogHygiene';
import { getTrackTextTabLabel } from '../../utils/trackCapabilities';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import { SolarIcon } from '../icons/SolarIcons';
import { formatMinimalProfileName, formatMinimalTitle } from '../../utils/minimalDisplay';
import { useVaultItem } from '../../features/vault/useVault';
import { adhanAudioGuard } from '../../features/audio/AdhanAudioGuard';
import {
  SLEEP_TIMER_PRESETS,
  formatSleepCountdown,
  type SleepTimerOption,
} from '../../features/audio/SleepTimerEngine';
import { AudioPulseBars } from '../../motion/components/AudioPulseBars';
import { TAFFARUS_MOTION } from '../../motion/tokens';
import { resolveTaffarusIsRtl } from '../../motion/reducedMotion';

const ContextMenuModal = lazyWithRetry(() =>
  import('./ContextMenuModal').then((m) => ({ default: m.ContextMenuModal }))
);

interface EncorePlayerBarProps {
  rightPanelOpen: boolean;
  rightPanelMode: 'now-playing' | 'queue';
  lyricsOpen: boolean;
  keyboardOpen: boolean;
  hideMobileMini?: boolean;
  onToggleRightPanel: (mode: 'now-playing' | 'queue') => void;
  onToggleLyrics: () => void;
  onOpenFullPlayer: () => void;
  onOpenMushaf: () => void;
  onNavigate: (path: string) => void;
  connectOpen?: boolean;
  onToggleConnect?: () => void;
  onOpenDriveMode?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

const MarqueeTitle: React.FC<{ title: string; fontSize?: number }> = ({
  title,
  fontSize = 14,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const measure = () => {
      const wrap = wrapRef.current;
      const text = textRef.current;
      if (!wrap || !text) return;
      const diff = Math.ceil(text.scrollWidth - wrap.clientWidth);
      setOverflowPx(diff > 4 ? diff : 0);
    };
    measure();
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0;
    const fontsReady =
      typeof document !== 'undefined' && (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
    if (fontsReady) {
      fontsReady.then(measure).catch(() => {});
    }
    const ro =
      typeof ResizeObserver !== 'undefined' && wrapRef.current
        ? new ResizeObserver(measure)
        : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    if (typeof window !== 'undefined') window.addEventListener('resize', measure);
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      if (typeof window !== 'undefined') window.removeEventListener('resize', measure);
    };
  }, [title]);

  const isOverflowing = overflowPx > 0;
  const rtl = isRtlText(title);
  const shiftPx = overflowPx + 18;
  const durationSec = Math.max(7, Number((3.2 + shiftPx / 28).toFixed(2)));

  return (
    <div
      ref={wrapRef}
      dir={rtl ? 'rtl' : 'ltr'}
      title={title}
      className={`lawaih-marquee-wrap${isOverflowing ? ' is-overflowing' : ''}`}
      style={
        isOverflowing
          ? ({
              ['--marquee-shift' as any]: `${rtl ? '' : '-'}${shiftPx}px`,
              ['--marquee-duration' as any]: `${durationSec}s`,
            } as React.CSSProperties)
          : undefined
      }
    >
      <span
        ref={textRef}
        className="lawaih-marquee-track"
        style={{
          color: LAWAIH_TOKENS.textPrimary,
          fontSize,
          fontWeight: 600,
          lineHeight: 1.3,
          whiteSpace: 'nowrap',
          unicodeBidi: 'plaintext',
        }}
      >
        {title}
      </span>
    </div>
  );
};

export const EncorePlayerBar: React.FC<EncorePlayerBarProps> = ({
  rightPanelOpen,
  rightPanelMode,
  lyricsOpen,
  keyboardOpen,
  hideMobileMini = false,
  onToggleRightPanel,
  onToggleLyrics,
  onOpenFullPlayer,
  onNavigate,
  connectOpen = false,
  onToggleConnect,
  onOpenDriveMode,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const showDesktopVolume = width >= 1024;

  const {
    playback,
    togglePlayPause,
    dismissPlayer,
    playNext,
    playPrevious,
    seekTo,
    toggleShuffle,
    cycleRepeatMode,
    setPlaybackRate,
    setSleepTimer,
    setVolume,
    toggleMute,
    likedTrackIds,
    toggleLike,
    showToast,
  } = useLawaih();

  const progress = usePlaybackProgress();
  const track = playback.currentTrack;
  const isLive = Boolean(track?.is_live_stream);
  const nextTrack =
    playback.queueIndex >= 0 && playback.queueIndex + 1 < playback.queue.length
      ? playback.queue[playback.queueIndex + 1]
      : null;
  const durationMillis =
    progress.durationMillis > 0
      ? progress.durationMillis
      : (track?.duration_sec || 0) * 1000;
  const durationSec = Math.round(durationMillis / 1000);
  const positionMillis = progress.positionMillis || 0;
  const isBuffering = progress.isBuffering;

  const catSlug = String(track?.category?.slug || track?.category_slug || '').toLowerCase();
  const isSpokenMode = Boolean(
    track &&
      !isLive &&
      (catSlug === 'bayans' || catSlug === 'seerah' || durationSec >= 600)
  );

  const isLiked = Boolean(track && likedTrackIds.includes(track.id));
  const trackSaveVault = useVaultItem('track', track?.id || '__none__', 'save');
  const isSavedToVault = Boolean(track && trackSaveVault.saved);
  const hasLoopA = Boolean(track && !isLive && playback.abLoop.aMillis !== null);
  const hasLoopB = Boolean(track && !isLive && playback.abLoop.bMillis !== null);
  const isABActive = hasLoopA || hasLoopB;
  const hasActiveSleep = Boolean(
    track && (playback.sleepTimerEndsAt || playback.sleepTimerEndOfTrack)
  );
  const hasSecondaryActive = Boolean(hasActiveSleep || isABActive || playback.playbackRate !== 1);

  const [scrubberHovering, setScrubberHovering] = useState(false);
  const [scrubberTrackWidth, setScrubberTrackWidth] = useState(0);
  const effectiveRtl = resolveTaffarusIsRtl();
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [scrubPreviewRatio, setScrubPreviewRatio] = useState<number | null>(null);
  const [openBarPopover, setOpenBarPopover] = useState<'speed' | 'sleep' | 'idle-more' | null>(null);
  const [speedAnchorRect, setSpeedAnchorRect] = useState<{ left: number; top: number; width: number } | null>(null);
  const [sleepAnchorRect, setSleepAnchorRect] = useState<{ left: number; top: number; width: number } | null>(null);
  const [sleepNowMs, setSleepNowMs] = useState<number>(() => Date.now());
  const [playerMenuCoords, setPlayerMenuCoords] = useState<{ x: number; y: number } | null>(null);

  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const speedBtnRef = useRef<HTMLButtonElement | null>(null);
  const draggingSeekRef = useRef(false);

  // Calm 5s toast when Auto-Pause on Local Adhan smoothly fades playback
  useEffect(() => {
    return adhanAudioGuard.subscribeToast((msg) => {
      showToast(msg);
    });
  }, [showToast]);

  // Live tabular-nums countdown beside Sleep Timer icon when active
  useEffect(() => {
    if (!playback.sleepTimerEndsAt) return;
    setSleepNowMs(Date.now());
    const id = setInterval(() => {
      setSleepNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [playback.sleepTimerEndsAt]);

  const sleepCountdownLabel = playback.sleepTimerEndOfTrack
    ? 'End'
    : playback.sleepTimerEndsAt
    ? formatSleepCountdown(Math.max(0, playback.sleepTimerEndsAt - sleepNowMs))
    : null;

  // Close track-bound popovers immediately when returning to idle state
  useEffect(() => {
    if (!track && openBarPopover && openBarPopover !== 'idle-more') {
      setOpenBarPopover(null);
    }
  }, [track, openBarPopover]);

  // Close player bar popovers on outside click or Escape without swallowing target taps
  useEffect(() => {
    if (!openBarPopover || Platform.OS !== 'web') return;
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-lawaih-bar-popover="1"]') ||
        target?.closest('[data-lawaih-speed-popover="1"]')
      ) {
        return;
      }
      setOpenBarPopover(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenBarPopover(null);
    };
    const timer = window.setTimeout(() => {
      window.addEventListener('click', onOutsideClick);
    }, 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', onOutsideClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [openBarPopover]);

  // Keep desktop scrubber width measured for GPU-only translateX thumb positioning
  useEffect(() => {
    if (Platform.OS !== 'web' || !scrubberRef.current) return;
    const el = scrubberRef.current;
    const update = () => setScrubberTrackWidth(el.clientWidth || 0);
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [isDesktop, track?.id]);

  // Global mouse move/up for smooth scrubber drag
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const calcRatio = (el: HTMLDivElement | null, clientX: number) => {
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };
    const onMove = (e: MouseEvent) => {
      if (draggingSeekRef.current && scrubberRef.current && durationMillis > 0) {
        setScrubPreviewRatio(calcRatio(scrubberRef.current, e.clientX));
      }
    };
    const onUp = (e: MouseEvent) => {
      if (draggingSeekRef.current && scrubberRef.current && durationMillis > 0) {
        const r = calcRatio(scrubberRef.current, e.clientX);
        draggingSeekRef.current = false;
        setScrubPreviewRatio(null);
        seekTo(Math.round(r * durationMillis));
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [durationMillis, seekTo]);

  const progressRatio =
    scrubPreviewRatio !== null
      ? scrubPreviewRatio
      : isLive
      ? 1
      : durationMillis > 0
      ? Math.max(0, Math.min(1, positionMillis / durationMillis))
      : 0;

  const displayPosMillis =
    scrubPreviewRatio !== null && durationMillis > 0
      ? Math.round(scrubPreviewRatio * durationMillis)
      : positionMillis;

  // Native mobile mini-player slide-up entrance & play button spring scale
  const nativeMiniVisible = !isDesktop && Platform.OS !== 'web' && Boolean(track) && !keyboardOpen && !hideMobileMini;
  const nativeMiniSlideY = useRef(new Animated.Value(28)).current;
  const nativeMiniOpacity = useRef(new Animated.Value(0)).current;
  const nativePlayScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!nativeMiniVisible) {
      nativeMiniSlideY.setValue(28);
      nativeMiniOpacity.setValue(0);
      return;
    }
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          nativeMiniSlideY.setValue(0);
          nativeMiniOpacity.setValue(1);
          return;
        }
        nativeMiniSlideY.setValue(28);
        nativeMiniOpacity.setValue(0);
        Animated.parallel([
          Animated.timing(nativeMiniSlideY, {
            toValue: 0,
            duration: TAFFARUS_MOTION.duration.surfaceIn,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(nativeMiniOpacity, {
            toValue: 1,
            duration: TAFFARUS_MOTION.duration.surfaceIn,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        if (!cancelled) {
          nativeMiniSlideY.setValue(0);
          nativeMiniOpacity.setValue(1);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [nativeMiniVisible, nativeMiniOpacity, nativeMiniSlideY]);

  const handleNativePlayPressIn = () => {
    Animated.spring(nativePlayScale, {
      toValue: 0.91,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  };

  const handleNativePlayPressOut = () => {
    Animated.spring(nativePlayScale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 6,
    }).start();
  };

  // Mobile Native / Compact Web Mini-Player (< 768px)
  if (!isDesktop) {
    if (keyboardOpen || hideMobileMini || !track) return null;
    if (Platform.OS === 'web') {
      return (
        <>
          <div
            role="region"
            aria-label="Mini audio player"
            className="taffarus-player-mini-enter"
            style={{
              position: 'fixed',
              left: 10,
              right: 10,
              bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))',
              height: 58,
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: 'none',
              borderRadius: 12,
              boxShadow: '0 4px 18px rgba(0, 0, 0, 0.14)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '0 8px 0 10px',
              zIndex: Z_INDEX.PLAYER_BAR,
              overflow: 'hidden',
            }}
          >
            {/* Flush 2px top progress bar (GPU-only scaleX) */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 2,
                backgroundColor: 'transparent',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  transform: `scaleX(${isLive ? 1 : Math.max(0, Math.min(1, progressRatio))})`,
                  transformOrigin: isRtlText(track.title) ? 'right center' : 'left center',
                  backgroundColor: LAWAIH_TOKENS.textPrimary,
                  willChange: 'transform',
                }}
              />
            </div>

            <button
              type="button"
              onClick={onOpenFullPlayer}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flex: 1,
                minWidth: 0,
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'start',
              }}
            >
              <div style={{ width: 40, height: 40, borderRadius: 6, overflow: 'hidden', flexShrink: 0 }}>
                <SmartArtwork
                  uri={track.cover_url || track.reciter?.avatar_url}
                  title={track.title}
                  subtitle={track.reciter?.name}
                  categoryHint={catSlug}
                  size={40}
                  borderRadius={6}
                />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <MarqueeTitle title={formatMinimalTitle(track.title, track.reciter?.name, 40)} fontSize={14} />
                <div
                  dir="auto"
                  title={track.reciter?.name || 'Taffarus'}
                  style={{
                    color: LAWAIH_TOKENS.textSubdued,
                    fontSize: 12,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    unicodeBidi: 'plaintext',
                  }}
                >
                  {formatMinimalProfileName(track.reciter?.name || 'Taffarus', 24)}
                </div>
              </div>
            </button>

            {playback.isPlaying || isBuffering ? (
              <AudioPulseBars
                state={isBuffering ? 'buffering' : 'playing'}
                color={LAWAIH_TOKENS.textPrimary}
                size={14}
              />
            ) : null}

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              className="taffarus-player-play-btn"
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.textPrimary,
                color: LAWAIH_TOKENS.bgVoid,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {isBuffering ? (
                <ActivityIndicator size="small" color={LAWAIH_TOKENS.bgVoid} />
              ) : (
                <Ionicons name={playback.isPlaying ? 'pause' : 'play'} size={17} color={LAWAIH_TOKENS.bgVoid} />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setPlayerMenuCoords({ x: rect.right, y: rect.top });
              }}
              aria-label="More track options"
              className="taffarus-player-icon-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: LAWAIH_TOKENS.textSubdued,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Ionicons name="ellipsis-vertical" size={17} color="currentColor" />
            </button>

            <button
              type="button"
              data-testid="mini-player-dismiss"
              onClick={() => void dismissPlayer()}
              aria-label="Close player"
              title="Close player"
              className="taffarus-player-icon-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: LAWAIH_TOKENS.textSubdued,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
            </button>
          </div>

          {playerMenuCoords ? (
            <React.Suspense fallback={null}>
              <ContextMenuModal
                track={track}
                coords={playerMenuCoords}
                source="player"
                onClose={() => setPlayerMenuCoords(null)}
                onNavigate={onNavigate}
                onToggleQueue={() => onToggleRightPanel('queue')}
                onOpenCarMode={onOpenDriveMode}
                onOpenConnect={onToggleConnect}
              />
            </React.Suspense>
          ) : null}
        </>
      );
    }

    // Native mobile mini-player fallback
    return (
      <Animated.View
        style={{
          opacity: nativeMiniOpacity,
          transform: [{ translateY: nativeMiniSlideY }],
        }}
      >
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={onOpenFullPlayer}
          style={nativeStyles.miniBar}
        >
          <View style={nativeStyles.miniProgressTrack}>
            <View
              style={[
                nativeStyles.miniProgressFill,
                { width: `${Math.round(progressRatio * 100)}%` },
              ]}
            />
          </View>
          <SmartArtwork
            uri={track.cover_url || track.reciter?.avatar_url}
            title={track.title}
            subtitle={track.reciter?.name}
            categoryHint={catSlug}
            size={40}
            borderRadius={6}
          />
          <View style={nativeStyles.miniMeta}>
            <Text
              style={[nativeStyles.miniTitle, isRtlText(track.title) && { textAlign: 'right' }]}
              numberOfLines={1}
            >
              {formatMinimalTitle(track.title, track.reciter?.name, 38)}
            </Text>
            <Text style={nativeStyles.miniSub} numberOfLines={1}>
              {formatMinimalProfileName(track.reciter?.name || 'Taffarus', 24)}
            </Text>
          </View>
          <Animated.View style={{ transform: [{ scale: nativePlayScale }] }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={togglePlayPause}
              onPressIn={handleNativePlayPressIn}
              onPressOut={handleNativePlayPressOut}
              style={nativeStyles.miniPlayBtn}
              accessibilityLabel={playback.isPlaying ? 'Pause' : 'Play'}
              accessibilityRole="button"
            >
              {isBuffering ? (
                <ActivityIndicator size="small" color={LAWAIH_TOKENS.bgVoid} />
              ) : (
                <Ionicons name={playback.isPlaying ? 'pause' : 'play'} size={18} color={LAWAIH_TOKENS.bgVoid} />
              )}
            </TouchableOpacity>
          </Animated.View>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  if (Platform.OS !== 'web') return null;

  const creatorName = track?.reciter?.name || 'Taffarus';
  const creatorSlug = track?.reciter?.slug || slugifyLabel(creatorName);
  const creatorRoleLabel = track ? getScholarRoleLabel(resolveScholarRole(track.reciter)) : '';

  const abStartPct =
    track && !isLive && durationMillis > 0 && playback.abLoop.aMillis !== null
      ? Math.max(0, Math.min(100, (playback.abLoop.aMillis / durationMillis) * 100))
      : null;
  const abEndPct =
    track && !isLive && durationMillis > 0 && playback.abLoop.bMillis !== null
      ? Math.max(0, Math.min(100, (playback.abLoop.bMillis / durationMillis) * 100))
      : null;

  const canUseTrackControl = Boolean(track && !isLive);

  const handleSelectSpeed = (rate: number) => {
    if (!canUseTrackControl) return;
    setPlaybackRate(rate);
    setOpenBarPopover(null);
    showToast(`Playback speed ${rate}×`);
  };

  const handleSelectSleepTimer = (opt: SleepTimerOption) => {
    if (!track) return;
    setSleepTimer(opt);
    setOpenBarPopover(null);
    showToast(
      opt === null
        ? 'Sleep timer off'
        : opt === 'end_of_track'
        ? 'Will pause at end of track'
        : `Sleep timer set for ${opt} min (8s fade + -30s rewind)`
    );
  };

  const renderSleepMenu = () => {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const portalStyle: React.CSSProperties =
      Platform.OS === 'web' && sleepAnchorRect
        ? {
            position: 'fixed',
            bottom: Math.max(56, winH - sleepAnchorRect.top + 8),
            left: Math.min(
              winW - 168,
              Math.max(12, sleepAnchorRect.left + sleepAnchorRect.width / 2 - 78)
            ),
            minWidth: 156,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            boxShadow: LAWAIH_TOKENS.shadowLg,
            zIndex: Z_INDEX.POPOVER_MENU + 10,
          }
        : {
            position: 'absolute',
            bottom: 42,
            right: 0,
            minWidth: 156,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            boxShadow: LAWAIH_TOKENS.shadowLg,
            zIndex: Z_INDEX.POPOVER_MENU + 10,
          };

    return (
      <div
        role="menu"
        aria-label="Sleep timer presets"
        data-lawaih-speed-popover="1"
        className="taffarus-player-popover-enter"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={portalStyle}
      >
        <div
          style={{
            padding: '4px 10px 6px',
            fontSize: 11,
            fontWeight: 600,
            color: LAWAIH_TOKENS.textSubdued,
            borderBottom: 'none',
            marginBottom: 2,
          }}
        >
          Sleep timer
        </div>
        {SLEEP_TIMER_PRESETS.map((opt) => {
          const isSelected =
            (opt.value === null && !hasActiveSleep) ||
            (opt.value === 'end_of_track' && playback.sleepTimerEndOfTrack);
          return (
            <button
              key={opt.label}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              onClick={() => handleSelectSleepTimer(opt.value)}
              style={{
                ...TABULAR_NUMS_STYLE,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '7px 10px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: isSelected ? LAWAIH_TOKENS.bgElevated : 'transparent',
                color: isSelected ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSecondary,
                fontSize: 13,
                fontWeight: isSelected ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              <span>{opt.label}</span>
              {isSelected ? (
                <Ionicons name="checkmark" size={14} color={ENCORE.accentPrimary} aria-hidden={true} />
              ) : null}
            </button>
          );
        })}
      </div>
    );
  };

  const renderSpeedMenu = () => {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const portalStyle: React.CSSProperties =
      Platform.OS === 'web' && speedAnchorRect
        ? {
            position: 'fixed',
            bottom: Math.max(56, winH - speedAnchorRect.top + 8),
            left: Math.min(
              winW - 128,
              Math.max(12, speedAnchorRect.left + speedAnchorRect.width / 2 - 56)
            ),
            minWidth: 112,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            boxShadow: LAWAIH_TOKENS.shadowLg,
            zIndex: Z_INDEX.POPOVER_MENU + 10,
          }
        : {
            position: 'absolute',
            bottom: 42,
            left: '50%',
            transform: 'translateX(-50%)',
            minWidth: 112,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            boxShadow: LAWAIH_TOKENS.shadowLg,
            zIndex: Z_INDEX.POPOVER_MENU + 10,
          };

    const menuNode = (
      <div
        role="menu"
        aria-label="Select playback speed"
        data-lawaih-speed-popover="1"
        className={
          Platform.OS === 'web' && speedAnchorRect
            ? 'taffarus-player-popover-enter'
            : 'taffarus-player-popover-centered-enter'
        }
        onPointerDown={(e) => e.stopPropagation()}
        style={portalStyle}
      >
        {SPEED_OPTIONS.map((rate) => {
          const active = playback.playbackRate === rate;
          return (
            <button
              key={rate}
              type="button"
              onClick={() => handleSelectSpeed(rate)}
              style={{
                ...TABULAR_NUMS_STYLE,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: active ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span>{rate}x</span>
              {active ? <Ionicons name="checkmark" size={14} color={LAWAIH_TOKENS.accentPrimary} /> : null}
            </button>
          );
        })}
      </div>
    );

    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.body) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const ReactDOM = require('react-dom');
        if (typeof ReactDOM?.createPortal === 'function') {
          return ReactDOM.createPortal(menuNode, document.body);
        }
      } catch {
        // fallback inline
      }
    }
    return menuNode;
  };

  return (
    <>
      <footer
        aria-label="Audio Player Bar"
        className="taffarus-player-bar-enter"
        style={{
          position: 'relative',
          height: 76,
          backgroundColor: LAWAIH_TOKENS.bgVoid,
          borderTop: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          padding: '0 12px',
          flexShrink: 0,
          zIndex: Z_INDEX.PLAYER_BAR,
          userSelect: 'none',
        }}
      >
        {/* 1. LEFT ZONE (28%) — 52×52 Borderless Artwork + 1-Line Title + 1-Line Scholar */}
        <div
          style={{
            width: '28%',
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            overflow: 'hidden',
          }}
        >
          {track ? (
            <div
              key={track.id}
              className="taffarus-player-track-enter"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
                minWidth: 0,
              }}
            >
              <button
                type="button"
                className="taffarus-player-artwork-btn"
                onClick={() => onToggleRightPanel('now-playing')}
                title={rightPanelOpen ? 'Close Now Playing' : 'Open Now Playing'}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 8,
                  overflow: 'hidden',
                  border: 'none',
                  padding: 0,
                  background: LAWAIH_TOKENS.bgSurface,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <SmartArtwork
                  uri={track.cover_url || track.reciter?.avatar_url}
                  title={track.title}
                  subtitle={creatorName}
                  categoryHint={catSlug}
                  size={52}
                  borderRadius={8}
                />
              </button>

              <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                <button
                  type="button"
                  onClick={() => onToggleRightPanel('now-playing')}
                  style={{
                    display: 'block',
                    width: '100%',
                    overflow: 'hidden',
                    textAlign: 'start',
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                >
                  <MarqueeTitle title={formatMinimalTitle(track.title, track.reciter?.name, 42)} fontSize={14} />
                </button>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    color: LAWAIH_TOKENS.textSubdued,
                    fontSize: 12,
                    marginTop: 2,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(`/scholar/${encodeURIComponent(creatorSlug)}`)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      color: LAWAIH_TOKENS.textSubdued,
                      fontSize: 12,
                      cursor: 'pointer',
                      maxWidth: '100%',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = LAWAIH_TOKENS.textPrimary;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = LAWAIH_TOKENS.textSubdued;
                    }}
                  >
                    {formatMinimalProfileName(creatorName, 26)}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 8,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: LAWAIH_TOKENS.textSubdued,
                  flexShrink: 0,
                }}
              >
                <SolarIcon name="music" weight="BoldDuotone" size={20} color="currentColor" />
              </div>
              <div style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13, fontWeight: 500 }}>
                Select a recording
              </div>
            </div>
          )}
        </div>

        {/* 2. CENTER ZONE (44%) — Playback Controls + Full-Width 4px Seek Bar */}
        <div
          style={{
            width: '44%',
            maxWidth: 640,
            minWidth: 260,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            {isSpokenMode ? (
              <>
                <button
                  type="button"
                  onClick={playPrevious}
                  disabled={!track}
                  title="Previous"
                  aria-label="Previous track"
                  className="taffarus-player-icon-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    opacity: track ? 1 : 0.4,
                  }}
                >
                  <SolarIcon name="skip-prev" weight="BoldDuotone" size={19} color="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={() => seekTo(Math.max(0, positionMillis - 10_000))}
                  title="Rewind 10 seconds"
                  aria-label="Rewind 10 seconds"
                  className="taffarus-player-icon-btn"
                  style={{
                    ...TABULAR_NUMS_STYLE,
                    height: 32,
                    padding: '0 6px',
                    borderRadius: 9999,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <SolarIcon name="rewind-10" weight="LineDuotone" size={20} color="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  disabled={!track}
                  aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                  className="taffarus-player-play-btn"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: track ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.bgCharcoal,
                    color: track ? LAWAIH_TOKENS.bgVoid : LAWAIH_TOKENS.textSubdued,
                    opacity: track ? 1 : 0.45,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    flexShrink: 0,
                  }}
                >
                  {isBuffering ? (
                    <ActivityIndicator size="small" color={LAWAIH_TOKENS.bgVoid} />
                  ) : (
                    <SolarIcon
                      name={playback.isPlaying ? 'pause' : 'play'}
                      weight="BoldDuotone"
                      size={18}
                      color={track ? LAWAIH_TOKENS.bgVoid : LAWAIH_TOKENS.textSubdued}
                      style={playback.isPlaying ? undefined : { marginLeft: 1 }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => seekTo(Math.min(durationMillis, positionMillis + 30_000))}
                  title="Skip forward 30 seconds"
                  aria-label="Skip forward 30 seconds"
                  className="taffarus-player-icon-btn"
                  style={{
                    ...TABULAR_NUMS_STYLE,
                    height: 32,
                    padding: '0 6px',
                    borderRadius: 9999,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <SolarIcon name="forward-30" weight="LineDuotone" size={20} color="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={playNext}
                  disabled={!track}
                  title="Next track"
                  aria-label="Next track"
                  className="taffarus-player-icon-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    opacity: track ? 1 : 0.4,
                  }}
                >
                  <SolarIcon name="skip-next" weight="BoldDuotone" size={19} color="currentColor" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!canUseTrackControl}
                  onClick={() => {
                    if (!canUseTrackControl) return;
                    toggleShuffle();
                  }}
                  title={!track ? 'Shuffle' : isLive ? 'Unavailable on live radio' : 'Shuffle'}
                  aria-label="Toggle shuffle"
                  aria-disabled={!canUseTrackControl}
                  aria-pressed={canUseTrackControl && playback.isShuffle}
                  className="taffarus-player-icon-btn"
                  style={{
                    position: 'relative',
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    color:
                      canUseTrackControl && playback.isShuffle
                        ? LAWAIH_TOKENS.textPrimary
                        : LAWAIH_TOKENS.textSubdued,
                    opacity: canUseTrackControl ? 1 : 0.4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: canUseTrackControl ? 'pointer' : 'not-allowed',
                  }}
                >
                  <SolarIcon
                    name="shuffle"
                    weight={canUseTrackControl && playback.isShuffle ? 'BoldDuotone' : 'LineDuotone'}
                    size={17}
                    color="currentColor"
                  />
                </button>

                <button
                  type="button"
                  onClick={playPrevious}
                  disabled={!track}
                  title="Previous"
                  aria-label="Previous track"
                  className="taffarus-player-icon-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    opacity: track ? 1 : 0.4,
                  }}
                >
                  <SolarIcon name="skip-prev" weight="BoldDuotone" size={19} color="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  disabled={!track}
                  aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                  className="taffarus-player-play-btn"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: track ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.bgCharcoal,
                    color: track ? LAWAIH_TOKENS.bgVoid : LAWAIH_TOKENS.textSubdued,
                    opacity: track ? 1 : 0.45,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    flexShrink: 0,
                  }}
                >
                  {isBuffering ? (
                    <ActivityIndicator size="small" color={LAWAIH_TOKENS.bgVoid} />
                  ) : (
                    <SolarIcon
                      name={playback.isPlaying ? 'pause' : 'play'}
                      weight="BoldDuotone"
                      size={18}
                      color={track ? LAWAIH_TOKENS.bgVoid : LAWAIH_TOKENS.textSubdued}
                      style={playback.isPlaying ? undefined : { marginLeft: 1 }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={playNext}
                  disabled={!track}
                  title="Next"
                  aria-label="Next track"
                  className="taffarus-player-icon-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: track ? 'pointer' : 'not-allowed',
                    opacity: track ? 1 : 0.4,
                  }}
                >
                  <SolarIcon name="skip-next" weight="BoldDuotone" size={19} color="currentColor" />
                </button>

                <button
                  type="button"
                  disabled={!canUseTrackControl}
                  onClick={() => {
                    if (!canUseTrackControl) return;
                    cycleRepeatMode();
                  }}
                  title={!track ? 'Repeat' : isLive ? 'Unavailable on live radio' : `Repeat: ${playback.repeatMode}`}
                  aria-label={`Repeat mode ${canUseTrackControl ? playback.repeatMode : 'off'}`}
                  aria-disabled={!canUseTrackControl}
                  className="taffarus-player-icon-btn"
                  style={{
                    position: 'relative',
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    color:
                      canUseTrackControl && playback.repeatMode !== 'off'
                        ? LAWAIH_TOKENS.textPrimary
                        : LAWAIH_TOKENS.textSubdued,
                    opacity: canUseTrackControl ? 1 : 0.4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: canUseTrackControl ? 'pointer' : 'not-allowed',
                  }}
                >
                  <SolarIcon
                    name="repeat"
                    weight={canUseTrackControl && playback.repeatMode !== 'off' ? 'BoldDuotone' : 'LineDuotone'}
                    size={17}
                    color="currentColor"
                  />
                  {canUseTrackControl && playback.repeatMode === 'one' ? (
                    <span style={{ position: 'absolute', top: 2, right: 2, fontSize: 9, fontWeight: 700, color: LAWAIH_TOKENS.textPrimary }}>
                      1
                    </span>
                  ) : null}
                </button>
              </>
            )}
          </div>

          {/* Bottom row: currentTime + 4px interactive seek bar + duration */}
          <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                ...TABULAR_NUMS_STYLE,
                minWidth: 36,
                textAlign: 'right',
                fontSize: 11,
                fontWeight: 500,
                color: LAWAIH_TOKENS.textSubdued,
              }}
            >
              {isLive ? 'LIVE' : track ? formatPosition(Math.floor(displayPosMillis / 1000)) : '0:00'}
            </span>

            <div
              ref={scrubberRef}
              role="slider"
              aria-label="Seek audio position"
              aria-valuemin={0}
              aria-valuemax={Math.round(durationMillis / 1000)}
              aria-valuenow={Math.round(displayPosMillis / 1000)}
              tabIndex={track && !isLive ? 0 : -1}
              onMouseEnter={() => setScrubberHovering(true)}
              onMouseLeave={() => {
                setScrubberHovering(false);
                setHoverRatio(null);
              }}
              onMouseMove={(e) => {
                if (!scrubberRef.current || !track || isLive) return;
                const rect = scrubberRef.current.getBoundingClientRect();
                const raw = (e.clientX - rect.left) / Math.max(1, rect.width);
                const r = Math.max(0, Math.min(1, effectiveRtl ? 1 - raw : raw));
                setHoverRatio(r);
              }}
              onMouseDown={(e) => {
                if (!track || isLive || durationMillis <= 0 || !scrubberRef.current) return;
                e.preventDefault();
                draggingSeekRef.current = true;
                const rect = scrubberRef.current.getBoundingClientRect();
                const raw = (e.clientX - rect.left) / Math.max(1, rect.width);
                const r = Math.max(0, Math.min(1, effectiveRtl ? 1 - raw : raw));
                setScrubPreviewRatio(r);
              }}
              style={{
                position: 'relative',
                flex: 1,
                height: 14,
                cursor: track && !isLive ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {track && !isLive && durationMillis > 0 && (hoverRatio !== null || scrubPreviewRatio !== null) ? (
                <div
                  style={{
                    ...TABULAR_NUMS_STYLE,
                    position: 'absolute',
                    bottom: 16,
                    left: `clamp(24px, ${Math.round((scrubPreviewRatio ?? hoverRatio ?? 0) * 1000) / 10}%, calc(100% - 24px))`,
                    transform: 'translateX(-50%)',
                    backgroundColor: LAWAIH_TOKENS.bgFlyout,
                    color: LAWAIH_TOKENS.textPrimary,
                    border: 'none',
                    borderRadius: 6,
                    padding: '2px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                    pointerEvents: 'none',
                    boxShadow: LAWAIH_TOKENS.shadowSm,
                  }}
                >
                  {formatPosition(Math.floor(((scrubPreviewRatio ?? hoverRatio ?? 0) * durationMillis) / 1000))}
                </div>
              ) : null}

              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 4,
                  borderRadius: 9999,
                  backgroundColor: LAWAIH_TOKENS.borderHover,
                }}
              >
                {abStartPct !== null && abEndPct !== null && abEndPct > abStartPct ? (
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${abStartPct}%`,
                      width: `${abEndPct - abStartPct}%`,
                      backgroundColor: LAWAIH_TOKENS.accentRing,
                      borderRadius: 9999,
                    }}
                  />
                ) : null}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 9999,
                    width: '100%',
                    transform: `scaleX(${isLive ? 1 : Math.max(0, Math.min(1, progressRatio))})`,
                    transformOrigin: effectiveRtl ? 'right center' : 'left center',
                    backgroundColor: ENCORE.accentPrimary,
                    willChange: 'transform',
                    transition: `background-color ${TAFFARUS_MOTION.duration.micro}ms ${TAFFARUS_MOTION.css.tactile}`,
                  }}
                />
                {track && !isLive && scrubberTrackWidth > 0 && (scrubberHovering || scrubPreviewRatio !== null) ? (
                  <div
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: 0,
                      transform: `translate3d(${(
                        (effectiveRtl
                          ? 1 - Math.max(0, Math.min(1, progressRatio))
                          : Math.max(0, Math.min(1, progressRatio))) *
                          scrubberTrackWidth -
                        6
                      ).toFixed(2)}px, -50%, 0) scale(${scrubPreviewRatio !== null ? 1.35 : 1})`,
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      backgroundColor: '#E5E5E7',
                      boxShadow: LAWAIH_TOKENS.shadowSm,
                      willChange: 'transform',
                      transition: `transform ${TAFFARUS_MOTION.duration.pressIn}ms ${TAFFARUS_MOTION.css.tactile}`,
                    }}
                  />
                ) : null}
              </div>
            </div>

            <span
              style={{
                ...TABULAR_NUMS_STYLE,
                minWidth: 36,
                textAlign: 'left',
                fontSize: 11,
                fontWeight: 500,
                color: LAWAIH_TOKENS.textSubdued,
              }}
            >
              {isLive ? '•' : track && durationSec > 0 ? formatDuration(durationSec, false) : '--:--'}
            </span>
          </div>
        </div>

        {/* 3. RIGHT ZONE (28%) — Borderless Icons + Compact 90px Volume Slider */}
        <div
          style={{
            width: '28%',
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <button
            type="button"
            aria-disabled={!track}
            onClick={() => {
              if (!track) return;
              toggleLike(track.id);
            }}
            className="taffarus-player-icon-btn lawaih-tooltip"
            data-tooltip={!track ? 'Play a track to use this control' : isLiked ? 'Remove like' : 'Like · More like this'}
            data-tooltip-pos="top"
            aria-label={isLiked ? 'Remove like' : 'Like · More like this'}
            aria-pressed={isLiked}
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              color: isLiked ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
              opacity: track ? 1 : 0.4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: track ? 'pointer' : 'not-allowed',
            }}
          >
            <SolarIcon name="like" weight={isLiked ? 'BoldDuotone' : 'LineDuotone'} size={17} color="currentColor" />
          </button>

          <button
            type="button"
            aria-disabled={!track}
            data-testid="player-bookmark-btn"
            onClick={() => {
              if (!track) return;
              const nowSaved = trackSaveVault.toggle({
                title: track.title,
                subtitle: track.reciter?.name || 'Taffarus',
                thumbnail_url: track.cover_url || track.reciter?.avatar_url || undefined,
                deep_link: `/track/${encodeURIComponent(track.id)}`,
                resume_sec: Math.floor((positionMillis || 0) / 1000),
              });
              showToast(nowSaved ? 'Saved to library' : 'Removed from saved');
            }}
            className="taffarus-player-icon-btn lawaih-tooltip"
            data-tooltip={!track ? 'Play a track to use this control' : isSavedToVault ? 'Saved in library' : 'Save / Bookmark'}
            data-tooltip-pos="top"
            aria-label={isSavedToVault ? 'Remove from saved library' : 'Save to library'}
            aria-pressed={isSavedToVault}
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              color: isSavedToVault ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
              opacity: track ? 1 : 0.4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: track ? 'pointer' : 'not-allowed',
            }}
          >
            <Ionicons
              name={isSavedToVault ? 'bookmark' : 'bookmark-outline'}
              size={17}
              color="currentColor"
              aria-hidden={true}
            />
          </button>

          <button
            type="button"
            aria-disabled={!track}
            onClick={() => {
              if (!track) return;
              onToggleLyrics();
            }}
            className="taffarus-player-icon-btn lawaih-tooltip"
            data-tooltip={
              !track
                ? 'Play a track to use this control'
                : getTrackTextTabLabel(track) === 'Mushaf'
                ? 'Synced Mushaf & translation'
                : getTrackTextTabLabel(track) === 'Transcript'
                ? 'Transcript & notes'
                : 'Synced lyrics'
            }
            data-tooltip-pos="top"
            aria-label={
              track ? `Toggle ${getTrackTextTabLabel(track)}` : 'Toggle companion text'
            }
            aria-pressed={lyricsOpen}
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              backgroundColor: lyricsOpen ? LAWAIH_TOKENS.bgElevated : 'transparent',
              color: lyricsOpen ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
              opacity: track ? 1 : 0.4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: track ? 'pointer' : 'not-allowed',
              flexShrink: 0,
            }}
          >
            <SolarIcon
              name="document"
              weight={lyricsOpen ? 'BoldDuotone' : 'LineDuotone'}
              size={18}
              color="currentColor"
            />
          </button>

          <div data-lawaih-bar-popover="1" style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              disabled={!track}
              aria-disabled={!track}
              data-testid="player-sleep-timer-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!track) return;
                const rect = e.currentTarget.getBoundingClientRect();
                setSleepAnchorRect({ left: rect.left, top: rect.top, width: rect.width });
                setPlayerMenuCoords(null);
                setOpenBarPopover((p) => (p === 'sleep' ? null : 'sleep'));
              }}
              className="taffarus-player-icon-btn lawaih-tooltip"
              data-tooltip={
                !track
                  ? 'Play a track to use this control'
                  : sleepCountdownLabel
                  ? `Sleep timer (${sleepCountdownLabel})`
                  : 'Sleep timer'
              }
              data-tooltip-pos="top"
              aria-label={
                sleepCountdownLabel ? `Sleep timer ${sleepCountdownLabel}` : 'Sleep timer'
              }
              aria-expanded={openBarPopover === 'sleep'}
              style={{
                ...TABULAR_NUMS_STYLE,
                height: 28,
                minWidth: 28,
                padding: sleepCountdownLabel ? '0 8px' : '0 4px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: hasActiveSleep ? LAWAIH_TOKENS.bgElevated : 'transparent',
                color: hasActiveSleep ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
                opacity: track ? 1 : 0.4,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                cursor: track ? 'pointer' : 'not-allowed',
              }}
            >
              <Ionicons
                name={hasActiveSleep ? 'moon' : 'moon-outline'}
                size={15}
                color="currentColor"
                aria-hidden={true}
              />
              {sleepCountdownLabel ? <span>{sleepCountdownLabel}</span> : null}
            </button>
            {openBarPopover === 'sleep' && track ? renderSleepMenu() : null}
          </div>

          <div data-lawaih-bar-popover="1" style={{ position: 'relative', flexShrink: 0 }}>
            <button
              ref={speedBtnRef}
              type="button"
              disabled={!canUseTrackControl}
              aria-disabled={!canUseTrackControl}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!canUseTrackControl) return;
                const rect = e.currentTarget.getBoundingClientRect();
                setSpeedAnchorRect({ left: rect.left, top: rect.top, width: rect.width });
                setPlayerMenuCoords(null);
                setOpenBarPopover((p) => (p === 'speed' ? null : 'speed'));
              }}
              className="taffarus-player-icon-btn lawaih-tooltip"
              data-tooltip={
                !track
                  ? 'Play a track to use this control'
                  : isLive
                  ? 'Unavailable on live radio'
                  : `Playback speed (${playback.playbackRate}x)`
              }
              data-tooltip-pos="top"
              aria-label={`Playback speed ${isLive ? 1 : playback.playbackRate}x`}
              aria-expanded={openBarPopover === 'speed'}
              style={{
                ...TABULAR_NUMS_STYLE,
                minWidth: 32,
                textAlign: 'center',
                height: 28,
                padding: '0 6px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor:
                  canUseTrackControl && playback.playbackRate !== 1
                    ? LAWAIH_TOKENS.bgElevated
                    : 'transparent',
                color:
                  canUseTrackControl && playback.playbackRate !== 1
                    ? LAWAIH_TOKENS.textPrimary
                    : LAWAIH_TOKENS.textSubdued,
                opacity: canUseTrackControl ? 1 : 0.4,
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                cursor: canUseTrackControl ? 'pointer' : 'not-allowed',
              }}
            >
              {isLive ? '1x' : `${playback.playbackRate}x`}
            </button>
            {openBarPopover === 'speed' && canUseTrackControl ? renderSpeedMenu() : null}
          </div>

          {showDesktopVolume ? (() => {
            const effVol = playback.isMuted ? 0 : playback.volume;
            const volIconName =
              effVol === 0 ? 'volume-mute' : effVol < 0.5 ? 'volume-small' : 'volume-loud';
            return (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={playback.isMuted || effVol === 0 ? 'Unmute' : 'Mute'}
                  title={playback.isMuted || effVol === 0 ? 'Unmute' : 'Mute'}
                  className="taffarus-player-icon-btn"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <SolarIcon name={volIconName} weight="LineDuotone" size={18} color="currentColor" />
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  className="taffarus-volume-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={effVol}
                  onChange={(e) => setVolume(Number(e.target.value))}
                />
              </div>
            );
          })() : null}

          <div data-lawaih-bar-popover="1" style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (rightPanelOpen && rightPanelMode === 'queue') {
                  onToggleRightPanel('queue');
                }
                if (track) {
                  setOpenBarPopover(null);
                  const rect = e.currentTarget.getBoundingClientRect();
                  setPlayerMenuCoords({ x: rect.right, y: rect.top });
                } else {
                  setOpenBarPopover((p) => (p === 'idle-more' ? null : 'idle-more'));
                }
              }}
              className="taffarus-player-icon-btn lawaih-tooltip"
              data-tooltip="More options"
              data-tooltip-pos="top"
              data-tooltip-align="right"
              aria-label="More playback options"
              aria-haspopup="menu"
              aria-expanded={Boolean(playerMenuCoords || openBarPopover === 'idle-more')}
              style={{
                position: 'relative',
                width: 30,
                height: 30,
                borderRadius: '50%',
                border: 'none',
                backgroundColor:
                  playerMenuCoords || openBarPopover === 'idle-more'
                    ? LAWAIH_TOKENS.bgElevated
                    : 'transparent',
                color: LAWAIH_TOKENS.textSubdued,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Ionicons name="ellipsis-vertical" size={17} color="currentColor" />
              {hasSecondaryActive ? (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 5,
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: LAWAIH_TOKENS.accentPrimaryHover,
                  }}
                />
              ) : null}
            </button>

            {!track && openBarPopover === 'idle-more' ? (
              <div
                role="menu"
                aria-label="Global player utilities"
                className="taffarus-player-popover-enter"
                style={{
                  position: 'absolute',
                  bottom: 42,
                  right: 0,
                  minWidth: 210,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  borderRadius: 12,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  boxShadow: LAWAIH_TOKENS.shadowLg,
                  zIndex: Z_INDEX.POPOVER_MENU,
                }}
              >
                {[
                  {
                    icon: 'musical-notes-outline' as const,
                    label: 'Now playing',
                    active: rightPanelOpen && rightPanelMode === 'now-playing',
                    onPress: () => onToggleRightPanel('now-playing'),
                  },
                  {
                    icon: 'list-outline' as const,
                    label: 'Queue',
                    active: rightPanelOpen && rightPanelMode === 'queue',
                    onPress: () => onToggleRightPanel('queue'),
                  },
                  {
                    icon: 'radio-outline' as const,
                    label: 'Halqah broadcast',
                    active: false,
                    onPress: () => onNavigate('/halqah'),
                  },
                  ...(onToggleConnect
                    ? [
                        {
                          icon: 'hardware-chip-outline' as const,
                          label: 'Connect',
                          active: connectOpen,
                          onPress: onToggleConnect,
                        },
                      ]
                    : []),
                  ...(onOpenDriveMode
                    ? [
                        {
                          icon: 'car-outline' as const,
                          label: 'Car mode',
                          active: false,
                          onPress: onOpenDriveMode,
                        },
                      ]
                    : []),
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenBarPopover(null);
                      item.onPress();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: item.active ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
                      color: item.active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <Ionicons
                      name={item.icon}
                      size={16}
                      color={item.active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.textSecondary}
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {track ? (
            <button
              type="button"
              data-testid="desktop-player-dismiss"
              onClick={() => void dismissPlayer()}
              aria-label="Close player"
              title="Close player"
              className="taffarus-player-icon-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: LAWAIH_TOKENS.textSubdued,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
            </button>
          ) : null}
        </div>
      </footer>

      {/* Unified Track & Player Action Menu */}
      {playerMenuCoords && track ? (
        <React.Suspense fallback={null}>
          <ContextMenuModal
            track={track}
            coords={playerMenuCoords}
            source="player"
            onClose={() => setPlayerMenuCoords(null)}
            onNavigate={onNavigate}
            onToggleQueue={() => onToggleRightPanel('queue')}
            onOpenFullPlayer={onOpenFullPlayer}
            onOpenCarMode={onOpenDriveMode}
            onOpenConnect={onToggleConnect}
          />
        </React.Suspense>
      ) : null}
    </>
  );
};

const nativeStyles = StyleSheet.create({
  miniBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: LAWAIH_TOKENS.bgElevated,
    marginHorizontal: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 0,
    gap: 8,
    overflow: 'hidden',
  },
  miniProgressTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: LAWAIH_TOKENS.borderSubtle,
  },
  miniProgressFill: {
    height: 2,
    backgroundColor: ENCORE.accentPrimary,
  },
  miniMeta: {
    flex: 1,
    minWidth: 0,
  },
  miniTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  miniSub: {
    color: LAWAIH_TOKENS.textSubdued,
    fontSize: 12,
    marginTop: 1,
  },
  miniPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 9999,
    backgroundColor: LAWAIH_TOKENS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
