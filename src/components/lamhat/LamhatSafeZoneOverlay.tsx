import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  TAFFARUS_MOTION,
  TactilePressable,
  resolveTaffarusIsRtl,
  timingIn,
  timingOut,
  useTaffarusReducedMotion,
} from '../../motion';
import { toDisplayImageUri } from '../../services/artworkResolver';
import {
  LyricsPayload,
  SyncedLyricLine,
  detectScriptClass,
} from '../../services/lyricsService';
import { ResolvedBackdrop } from '../../services/clipBackdropService';
import { LamhatClip } from '../../services/phase2Service';
import { LAWAIH_TOKENS, TABULAR_NUMS_STYLE } from '../../theme/tokens';
import { Z_LOCAL } from '../../theme/zIndex';
import { BlueTick, GreenTick } from '../OfficialProfileBadge';
import { formatShortClipTitle } from '../../utils/clipTitleFormat';
import { type SmartBufferSnapshot } from '../../hooks/useSmartClipBuffering';
import {
  filterWordsToClipWindow,
  resolveFullTrackCtaLabel,
  stripTimestampsFromTitle,
} from '../../../shared/virtualClipsEngine';
import {
  findActiveLyricLineIndex,
  formatCompactCount,
  formatInstaUsername,
  hasReliableSyncedLyricsForWindow,
} from './lamhatHelpers';
import { NativeClipVideo, WindowedBackdropVideo } from './LamhatMediaBackdrop';

const ClipTapIndicator: React.FC<{
  tapPulse: { id: number; mode: 'play' | 'pause' } | null;
}> = ({ tapPulse }) => {
  const reducedMotion = useTaffarusReducedMotion();
  const opacity = useSharedValue<number>(0);
  const scale = useSharedValue<number>(TAFFARUS_MOTION.scale.popoverStart);
  const [shownMode, setShownMode] = useState<'play' | 'pause'>('pause');

  useEffect(() => {
    if (tapPulse) {
      setShownMode(tapPulse.mode);
      cancelAnimation(opacity);
      cancelAnimation(scale);
      if (reducedMotion) {
        scale.value = 1;
        opacity.value = withTiming(1, timingIn(TAFFARUS_MOTION.duration.reducedCrossfade));
      } else {
        scale.value = TAFFARUS_MOTION.scale.popoverStart;
        opacity.value = withTiming(1, timingIn(150));
        scale.value = withTiming(1, timingIn(150));
      }
    } else {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      opacity.value = withTiming(
        0,
        timingOut(
          reducedMotion ? TAFFARUS_MOTION.duration.reducedCrossfade : 120
        )
      );
      if (!reducedMotion) {
        scale.value = withTiming(TAFFARUS_MOTION.scale.popoverStart, timingOut(120));
      }
    }
  }, [opacity, reducedMotion, scale, tapPulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: -29 },
      { translateY: -29 },
      { scale: scale.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: 58,
          height: 58,
          borderRadius: 29,
          backgroundColor: 'rgba(20, 20, 22, 0.72)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.12)',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: Z_LOCAL.CHROME,
        },
        animStyle,
      ]}
    >
      <Ionicons
        name={shownMode === 'pause' ? 'pause' : 'play'}
        size={24}
        color="#E5E5E7"
        style={shownMode === 'play' ? { marginLeft: 3 } : undefined}
      />
    </Animated.View>
  );
};

const BookmarkActionIcon: React.FC<{
  saved: boolean;
  size: number;
  inactiveColor: string;
}> = ({ saved, size, inactiveColor }) => {
  const reducedMotion = useTaffarusReducedMotion();
  const scale = useSharedValue(1);
  const prevSavedRef = useRef(saved);

  useEffect(() => {
    if (saved && !prevSavedRef.current && !reducedMotion) {
      cancelAnimation(scale);
      scale.value = 0.92;
      scale.value = withSpring(1, TAFFARUS_MOTION.spring.crisp);
    }
    prevSavedRef.current = saved;
  }, [reducedMotion, saved, scale]);

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={iconAnimStyle}>
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={size}
        color={saved ? '#348888' : inactiveColor}
        aria-hidden={true}
      />
    </Animated.View>
  );
};

export interface ClipSlideProps {
  clip: LamhatClip;
  idx: number;
  isActive: boolean;
  isNextSlide: boolean;
  isDesktop: boolean;
  isWideDesktop?: boolean;
  isVerified?: boolean;
  isGreenTick?: boolean;
  speed2xMode?: 'off' | 'hold' | 'locked';
  isPlaying: boolean;
  isMuted: boolean;
  isHiddenDoc: boolean;
  cleanView: boolean;
  autoplayMutedNotice: boolean;
  tapPulse: { id: number; mode: 'play' | 'pause' } | null;
  backdrop: ResolvedBackdrop;
  lyrics?: LyricsPayload;
  translationLang: string;
  isLiked: boolean;
  isSaved: boolean;
  isFollowing: boolean;
  likeCount: number;
  windowStartSec: number;
  windowEndSec: number;
  getMediaTimeSec: () => number;
  onPointerDownStage: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMoveStage?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUpStage: () => void;
  onClickStage: (e: React.MouseEvent<HTMLDivElement>) => void;
  onUnmuteTap: () => void;
  onToggleLike: (clip: LamhatClip) => void;
  onToggleSave: (clip: LamhatClip) => void;
  onToggleFollow: (clip: LamhatClip) => void;
  onToggleMute: () => void;
  onShare: (clip: LamhatClip) => void;
  onDownload: (clip: LamhatClip) => void;
  isDownloading?: boolean;
  downloadProgress?: number;
  onOpenTranslateMenu: () => void;
  onOpenMoreMenu: (clip: LamhatClip, anchorEl?: HTMLElement | null) => void;
  onListenFullTrack: (clip: LamhatClip) => void;
  onOpenCreator: (clip: LamhatClip) => void;
  onScrub: (clip: LamhatClip, frac: number) => void;
  bufferState: SmartBufferSnapshot;
  backdropStallEpoch: number;
  onRetryStream: () => void;
  onJumpNextClip: () => void;
  onNativeVideoRef: (el: HTMLVideoElement | null) => void;
  onNativeTimeTick: (curSec: number, durSec: number) => void;
  onNativeAutoplayBlocked: () => void;
  onNativeEndedLoop: () => void;
}

export const ClipSlide: React.FC<ClipSlideProps> = React.memo(
  ({
    clip,
    idx,
    isActive,
    isNextSlide,
    isDesktop,
    isWideDesktop = false,
    isVerified = false,
    isGreenTick = false,
    speed2xMode = 'off',
    isPlaying,
    isMuted,
    isHiddenDoc,
    cleanView,
    autoplayMutedNotice,
    tapPulse,
    backdrop,
    lyrics,
    translationLang,
    isLiked,
    isSaved,
    isFollowing,
    likeCount,
    windowStartSec,
    windowEndSec,
    getMediaTimeSec,
    onPointerDownStage,
    onPointerMoveStage,
    onPointerUpStage,
    onClickStage,
    onUnmuteTap,
    onToggleLike,
    onToggleSave,
    onToggleFollow,
    onToggleMute,
    onShare,
    onDownload,
    isDownloading,
    downloadProgress,
    onListenFullTrack,
    onOpenCreator,
    onOpenMoreMenu,
    onScrub,
    bufferState,
    backdropStallEpoch,
    onRetryStream,
    onJumpNextClip,
    onNativeVideoRef,
    onNativeTimeTick,
    onNativeAutoplayBlocked,
    onNativeEndedLoop,
  }) => {
    const effectiveRtl = resolveTaffarusIsRtl();
    const shouldHydrateVideo = isActive || isNextSlide;
    const isNativeClip = clip.clip_source === 'native_clip';
    const coverUri = isNativeClip ? toDisplayImageUri(clip.video_poster_url) : '';

    const strictWindowLyrics = useMemo<LyricsPayload | undefined>(() => {
      if (!lyrics || !Array.isArray(lyrics.lines) || lyrics.lines.length === 0) return lyrics;
      const filtered = filterWordsToClipWindow(
        lyrics.lines.map((ln) => ({
          ...ln,
          start_sec: Number(ln.start) || 0,
          end_sec: Number(ln.end) || (Number(ln.start) || 0) + 3,
        })),
        windowStartSec,
        windowEndSec
      ).map((ln) => ({
        ...ln,
        start: ln.start_sec,
        end: ln.end_sec,
      }));
      return { ...lyrics, lines: filtered as SyncedLyricLine[] };
    }, [lyrics, windowStartSec, windowEndSec]);

    const hasReliableLyrics = useMemo(
      () =>
        !isNativeClip &&
        hasReliableSyncedLyricsForWindow(
          strictWindowLyrics,
          windowStartSec,
          windowEndSec,
          clip.duration_sec
        ),
      [isNativeClip, strictWindowLyrics, windowStartSec, windowEndSec, clip.duration_sec]
    );

    const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
    const scrubberFillRef = useRef<HTMLDivElement | null>(null);
    const moreBtnAnchorRef = useRef<React.ComponentRef<typeof View> | null>(null);
    const draggingScrubRef = useRef(false);
    const [activeLineIdx, setActiveLineIdx] = useState<number>(() =>
      hasReliableLyrics ? findActiveLyricLineIndex(strictWindowLyrics, windowStartSec) : -1
    );

    // 60fps requestAnimationFrame word highlight + ref-driven GPU scaleX scrubber fill (zero React re-renders)
    useEffect(() => {
      if (!isActive) {
        if (scrubberFillRef.current) scrubberFillRef.current.style.transform = 'scaleX(0)';
        setActiveLineIdx(
          hasReliableLyrics ? findActiveLyricLineIndex(strictWindowLyrics, windowStartSec) : -1
        );
        return;
      }

      if (!hasReliableLyrics) {
        setActiveLineIdx(-1);
      }

      let rafId = 0;
      let lastLine = -2;
      const span = Math.max(1, windowEndSec - windowStartSec);

      const syncFrame = () => {
        const t = getMediaTimeSec();

        if (scrubberFillRef.current && !draggingScrubRef.current) {
          const frac = isNativeClip
            ? Math.max(0, Math.min(1, t / Math.max(1, clip.duration_sec || 30)))
            : Math.max(0, Math.min(1, (t - windowStartSec) / span));
          scrubberFillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
        }

        if (hasReliableLyrics && strictWindowLyrics?.lines?.length) {
          const nextLine = findActiveLyricLineIndex(strictWindowLyrics, t);
          if (nextLine !== lastLine) {
            lastLine = nextLine;
            setActiveLineIdx(nextLine);
          }

          const root = lyricsContainerRef.current;
          if (root) {
            const spans = root.querySelectorAll<HTMLSpanElement>('[data-word-start]');
            for (let i = 0; i < spans.length; i += 1) {
              const sp = spans[i];
              const ws = Number(sp.dataset.wordStart || 0);
              const we = Number(sp.dataset.wordEnd || ws + 0.35);
              let nextState: 'active' | 'past' | 'future' = 'future';
              if (t >= ws - 0.08 && t <= we + 0.12) nextState = 'active';
              else if (t > we + 0.12) nextState = 'past';
              if (sp.dataset.state !== nextState) {
                sp.dataset.state = nextState;
              }
            }
          }
        }

        if (isPlaying && !isHiddenDoc) {
          rafId = window.requestAnimationFrame(syncFrame);
        }
      };

      rafId = window.requestAnimationFrame(syncFrame);
      return () => window.cancelAnimationFrame(rafId);
    }, [
      isNativeClip,
      isActive,
      isPlaying,
      isHiddenDoc,
      hasReliableLyrics,
      strictWindowLyrics,
      getMediaTimeSec,
      windowStartSec,
      windowEndSec,
      clip.duration_sec,
    ]);

    const activeLine: SyncedLyricLine | null =
      hasReliableLyrics && activeLineIdx >= 0 && strictWindowLyrics?.lines?.[activeLineIdx]
        ? strictWindowLyrics.lines[activeLineIdx]
        : null;

    const hasReadyLyrics = hasReliableLyrics && Boolean(activeLine);

    const primaryText = activeLine?.text || '';
    const primaryScriptClass = detectScriptClass(
      strictWindowLyrics?.script,
      strictWindowLyrics?.language,
      strictWindowLyrics?.is_rtl,
      primaryText
    );
    const isUrduPrimary = primaryScriptClass === 'lawaih-script-urdu';
    const isArabicPrimary =
      primaryScriptClass === 'lawaih-script-arabic' ||
      primaryScriptClass === 'lawaih-script-persian';

    const translationText =
      !isNativeClip && translationLang !== 'off' && activeLine
        ? activeLine.tr || activeLine.translationEn || activeLine.translation || ''
        : '';
    const transScriptClass = detectScriptClass(
      strictWindowLyrics?.translation_script,
      translationLang,
      strictWindowLyrics?.translation_is_rtl,
      translationText
    );
    const isUrduTrans = transScriptClass === 'lawaih-script-urdu';

    const cleanDisplayTitle = stripTimestampsFromTitle(
      formatShortClipTitle(clip.title, clip.reciter_name, 52)
    );
    const instaUsername = useMemo(
      () => formatInstaUsername(clip.reciter_slug, clip.reciter_name),
      [clip.reciter_slug, clip.reciter_name]
    );
    const avatarUri = toDisplayImageUri(clip.reciter_avatar_url || clip.artwork_url || '');
    const trackThumbUri = toDisplayImageUri(
      clip.artwork_url || clip.video_poster_url || clip.reciter_avatar_url || ''
    );
    const [avatarFailed, setAvatarFailed] = useState(false);
    const [thumbFailed, setThumbFailed] = useState(false);
    const [captionExpanded, setCaptionExpanded] = useState(false);
    useEffect(() => {
      setAvatarFailed(false);
      setThumbFailed(false);
      setCaptionExpanded(false);
    }, [clip.clip_id, clip.reciter_avatar_url, clip.artwork_url]);
    const useExternalChrome = Boolean(isDesktop && isWideDesktop);
    const partNumber = Math.max(1, Number(clip.part_number) || 1);
    const fullTrackCtaLabel =
      clip.cta_label ||
      resolveFullTrackCtaLabel(
        clip.content_type || clip.category_slug,
        clip.media_mode || clip.media_type || 'audio',
        { surahNumber: clip.surah_number ?? null }
      );

    const renderCreatorMeta = (external: boolean) => {
      const primaryColor = external ? LAWAIH_TOKENS.textPrimary : '#FFFFFF';
      const secondaryColor = external ? LAWAIH_TOKENS.textSecondary : 'rgba(255, 255, 255, 0.92)';
      const shadow = external ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.78)';
      const borderCol = external
        ? isFollowing
          ? LAWAIH_TOKENS.borderSubtle
          : LAWAIH_TOKENS.borderStrong
        : isFollowing
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(255, 255, 255, 0.7)';
      const avatarBorder = external ? `1px solid ${LAWAIH_TOKENS.borderSubtle}` : '1px solid rgba(255, 255, 255, 0.25)';

      return (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'nowrap',
              gap: 8,
              maxWidth: '100%',
            }}
          >
            <button
              type="button"
              onClick={() => onOpenCreator(clip)}
              aria-label={`Open ${instaUsername}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                background: 'transparent',
                border: 'none',
                padding: 0,
                margin: 0,
                cursor: 'pointer',
                minWidth: 0,
              }}
            >
              {avatarUri && !avatarFailed ? (
                <img
                  src={avatarUri}
                  alt=""
                  onError={() => setAvatarFailed(true)}
                  style={{
                    width: external ? 34 : 32,
                    height: external ? 34 : 32,
                    borderRadius: 9999,
                    objectFit: 'cover',
                    border: avatarBorder,
                    flexShrink: 0,
                    backgroundColor: external ? LAWAIH_TOKENS.bgElevated : '#1C1D20',
                  }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  style={{
                    width: external ? 34 : 32,
                    height: external ? 34 : 32,
                    borderRadius: 9999,
                    border: avatarBorder,
                    backgroundColor: external ? LAWAIH_TOKENS.bgElevated : '#1C1D20',
                    color: primaryColor,
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    textTransform: 'uppercase',
                  }}
                >
                  {instaUsername.charAt(0) || 'T'}
                </span>
              )}
              <span
                style={{
                  color: primaryColor,
                  fontSize: external ? 13.5 : 13,
                  fontWeight: 600,
                  letterSpacing: '0.01em',
                  textShadow: shadow,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: external ? 160 : 140,
                }}
              >
                {instaUsername}
              </span>
              {isVerified ? (
                <BlueTick size={14} />
              ) : isGreenTick ? (
                <GreenTick size={14} />
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => onToggleFollow(clip)}
              aria-pressed={isFollowing}
              style={{
                height: 28,
                padding: '0 14px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: external
                  ? isFollowing
                    ? LAWAIH_TOKENS.bgElevated
                    : LAWAIH_TOKENS.accentPrimary
                  : isFollowing
                  ? 'rgba(255, 255, 255, 0.22)'
                  : 'rgba(28, 29, 32, 0.88)',
                color: external
                  ? isFollowing
                    ? LAWAIH_TOKENS.textPrimary
                    : LAWAIH_TOKENS.accentOnPrimary
                  : '#FFFFFF',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                textShadow: 'none',
                transition: 'background-color 140ms ease, opacity 140ms ease',
              }}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCaptionExpanded((prev) => !prev)}
            dir="auto"
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              margin: 0,
              color: secondaryColor,
              fontSize: external ? 13 : 12.5,
              fontWeight: 400,
              lineHeight: 1.4,
              textAlign: 'left',
              textShadow: external ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.85)',
              cursor: 'pointer',
              maxWidth: '100%',
              display: '-webkit-box',
              WebkitLineClamp: captionExpanded ? 4 : external ? 2 : 1,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {cleanDisplayTitle}
          </button>

          {!external && !isNativeClip ? (
            <button
              type="button"
              onClick={() => onListenFullTrack(clip)}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                margin: 0,
                color: 'rgba(255, 255, 255, 0.84)',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textShadow: '0 1px 4px rgba(0, 0, 0, 0.85)',
                maxWidth: '100%',
              }}
            >
              <Ionicons name="musical-notes-outline" size={12} color="#FFFFFF" aria-hidden={true} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {fullTrackCtaLabel} · Part {partNumber}
              </span>
            </button>
          ) : null}
        </>
      );
    };

    const renderActionRailButtons = (external: boolean) => {
      const iconColor = external ? LAWAIH_TOKENS.textPrimary : '#FFFFFF';
      const btnSize = external ? 40 : 42;

      // Exact order requested (top-to-bottom): Like -> Download -> Share -> Save -> More (...) -> Play full track
      return (
        <>
          <TactilePressable
            scaleTo="subtle"
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel="Like clip"
            accessibilityState={{ selected: isLiked }}
            onPress={() => onToggleLike(clip)}
            style={{
              minWidth: btnSize,
              minHeight: btnSize,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
            }}
          >
            <Ionicons
              name={isLiked ? 'heart' : 'heart-outline'}
              size={external ? 25 : 26}
              color={isLiked ? LAWAIH_TOKENS.accentPrimary : iconColor}
              aria-hidden={true}
            />
            {likeCount > 0 ? (
              <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 11, fontWeight: 600, color: iconColor }}>
                {formatCompactCount(likeCount)}
              </span>
            ) : null}
          </TactilePressable>

          <TactilePressable
            scaleTo="subtle"
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel="Download"
            testID="clip-download-button"
            onPress={() => onDownload(clip)}
            style={{
              minWidth: btnSize,
              minHeight: btnSize,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
            }}
          >
            <Ionicons name="download-outline" size={external ? 23 : 24} color={iconColor} aria-hidden={true} />
            {isDownloading ? (
              <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 10, fontWeight: 700, color: iconColor }}>
                {Math.round(Math.max(0, Math.min(1, downloadProgress || 0)) * 100)}%
              </span>
            ) : null}
          </TactilePressable>

          <TactilePressable
            scaleTo="subtle"
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel="Share clip"
            onPress={() => onShare(clip)}
            style={{
              minWidth: btnSize,
              minHeight: btnSize,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="share-social-outline" size={external ? 23 : 24} color={iconColor} aria-hidden={true} />
          </TactilePressable>

          <TactilePressable
            scaleTo="subtle"
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel={isSaved ? 'Remove saved clip' : 'Save clip'}
            accessibilityState={{ selected: isSaved }}
            onPress={() => onToggleSave(clip)}
            style={{
              minWidth: btnSize,
              minHeight: btnSize,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BookmarkActionIcon
              saved={isSaved}
              size={external ? 23 : 24}
              inactiveColor={iconColor}
            />
          </TactilePressable>

          <View ref={moreBtnAnchorRef} collapsable={false}>
            <TactilePressable
              scaleTo="subtle"
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel="More options"
              testID="clip-more-button"
              onPress={() =>
                onOpenMoreMenu(
                  clip,
                  (moreBtnAnchorRef.current as unknown as HTMLElement | null) ?? null
                )
              }
              style={{
                minWidth: btnSize,
                minHeight: btnSize,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons
                name={external ? 'ellipsis-horizontal' : 'ellipsis-vertical'}
                size={22}
                color={iconColor}
                aria-hidden={true}
              />
            </TactilePressable>
          </View>

          {!isNativeClip ? (
            <TactilePressable
              scaleTo="subtle"
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel={fullTrackCtaLabel}
              testID="clip-full-track-button"
              onPress={() => onListenFullTrack(clip)}
              style={{
                width: external ? 34 : 32,
                height: external ? 34 : 32,
                borderRadius: 6,
                overflow: 'hidden',
                position: 'relative',
                borderWidth: 1.5,
                borderColor: external
                  ? LAWAIH_TOKENS.borderStrong
                  : 'rgba(255, 255, 255, 0.72)',
                backgroundColor: external ? LAWAIH_TOKENS.bgElevated : '#1C1D20',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {trackThumbUri && !thumbFailed ? (
                <>
                  <img
                    src={trackThumbUri}
                    alt=""
                    onError={() => setThumbFailed(true)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: 'rgba(0, 0, 0, 0.28)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="play" size={12} color="#FFFFFF" style={{ marginLeft: 1 }} />
                  </span>
                </>
              ) : (
                <Ionicons name="musical-notes" size={15} color={iconColor} aria-hidden={true} />
              )}
            </TactilePressable>
          ) : null}
        </>
      );
    };

    return (
      <section
        className="clip-slide"
        data-clip-slide={idx}
        data-clip-source={isNativeClip ? 'native_clip' : 'virtual_extract'}
        data-creator-id={clip.reciter_id || ''}
        data-clip-id={clip.clip_id || clip.track_id}
        style={{
          position: 'relative',
          height: isDesktop ? '100%' : '100dvh',
          minHeight: isDesktop ? '100%' : '100dvh',
          maxHeight: isDesktop ? '100%' : '100dvh',
          width: '100%',
          boxSizing: 'border-box',
          scrollSnapAlign: 'start',
          scrollSnapStop: 'always',
          display: 'flex',
          alignItems: useExternalChrome ? 'flex-end' : 'center',
          justifyContent: 'center',
          gap: useExternalChrome ? 18 : 0,
          paddingInline: useExternalChrome ? 24 : 0,
          paddingTop: isDesktop ? 12 : 0,
          paddingBottom: isDesktop ? 12 : 0,
          overflow: 'hidden',
          backgroundColor: isDesktop ? LAWAIH_TOKENS.bgCanvas : '#0A0B0C',
          userSelect: 'none',
        }}
      >
        {/* Wide Desktop: Left External Creator Meta tucked tightly against the left edge of the video card */}
        {useExternalChrome ? (
          <div
            className="clips-desktop-side-meta"
            data-clips-lower-third="1"
            onClick={(e) => e.stopPropagation()}
            style={{
              opacity: cleanView ? 0 : 1,
              transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
              pointerEvents: cleanView ? 'none' : 'auto',
            }}
          >
            <div
              style={{
                width: 'fit-content',
                maxWidth: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              {renderCreatorMeta(true)}
            </div>
          </div>
        ) : null}

        {/* Centered 9:16 Cinema Frame on Desktop (1-2px rounded corners), Full-Bleed on Mobile */}
        <div
          className={
            useExternalChrome
              ? 'lawaih-clips-stage clips-desktop-stage'
              : isDesktop
              ? 'lawaih-clips-stage clips-desktop-stage-compact'
              : 'lawaih-clips-stage'
          }
          onPointerDown={onPointerDownStage}
          onPointerMove={onPointerMoveStage}
          onPointerUp={onPointerUpStage}
          onPointerCancel={onPointerUpStage}
          onPointerLeave={onPointerUpStage}
          onClick={onClickStage}
          style={{
            position: 'relative',
            ...(isDesktop
              ? {
                  aspectRatio: '9 / 16',
                  maxHeight: '100%',
                  height: '100%',
                  width: 'auto',
                  maxWidth: useExternalChrome ? 'min(520px, calc(100% - 140px))' : 'calc(100% - 32px)',
                  borderRadius: 14,
                  alignSelf: 'center',
                }
              : {
                  width: '100vw',
                  height: '100dvh',
                  borderRadius: 0,
                }),
            overflow: 'hidden',
            containerType: 'size',
            backgroundColor: '#0A0B0C',
            cursor: 'pointer',
          }}
        >
          {/* ================= MEDIA / BACKDROP LAYER ================= */}
          {isNativeClip ? (
            shouldHydrateVideo && clip.video_url ? (
              <NativeClipVideo
                videoUrl={clip.video_url}
                posterUrl={coverUri}
                isActive={isActive}
                isPlaying={isPlaying}
                isMuted={isMuted}
                isHiddenDoc={isHiddenDoc}
                onVideoRef={onNativeVideoRef}
                onTimeTick={onNativeTimeTick}
                onAutoplayBlocked={onNativeAutoplayBlocked}
                onEndedLoop={onNativeEndedLoop}
              />
            ) : coverUri ? (
              <img
                src={coverUri}
                alt=""
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  filter: 'brightness(0.75)',
                }}
              />
            ) : null
          ) : (
            <>
              {!backdrop.isMinimal && backdrop.item ? (
                backdrop.posterOnly || !shouldHydrateVideo ? (
                  backdrop.item.posterUrl ? (
                    <img
                      key={backdrop.item.posterUrl}
                      src={backdrop.item.posterUrl}
                      alt=""
                      aria-hidden="true"
                      className="lamhat-poster-kenburns"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
                        pointerEvents: 'none',
                      }}
                    />
                  ) : null
                ) : (
                  <WindowedBackdropVideo
                    item={backdrop.item}
                    isActive={isActive}
                    isPlaying={isPlaying}
                    isHiddenDoc={isHiddenDoc}
                    stallEpoch={backdropStallEpoch}
                  />
                )
              ) : null}

              {/* Clean Dark Scrim Gradient for Crisp Contrast */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(180deg, rgba(0, 0, 0, 0.35) 0%, rgba(0, 0, 0, 0.44) 55%, rgba(0, 0, 0, 0.85) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </>
          )}

          {/* Thin 2px #348888 indeterminate stall bar along bottom edge (>1000ms stalls only; zero spinner over text) */}
          {isActive && bufferState.visible ? (
            <>
              <div className="clips-stall-bar" aria-hidden="true">
                <div className="clips-stall-bar-fill" />
              </div>
              {bufferState.showRecoveryActions ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'absolute',
                    right: 16,
                    bottom: isDesktop ? 18 : 'calc(18px + env(safe-area-inset-bottom, 0px))',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    zIndex: Z_LOCAL.CHROME + 2,
                    backgroundColor: '#141416',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: 8,
                    padding: '4px 8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRetryStream();
                    }}
                    style={{
                      minHeight: 30,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      backgroundColor: '#1C1D20',
                      color: '#E5E5E7',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpNextClip();
                    }}
                    style={{
                      minHeight: 30,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: '#8E9696',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </>
          ) : null}

          {/* ================= MODE B: MICRO-BRANDING + SAFE-ZONE LYRICS ================= */}
          {!isNativeClip ? (
            <>
              {/* Subtle Centered Micro-Lockup at top: 11.2% using official /logo-mark.png */}
              <div
                data-clips-brand-lockup="1"
                style={{
                  position: 'absolute',
                  top: '11.2%',
                  left: 0,
                  right: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: 0.78,
                  pointerEvents: 'none',
                  zIndex: Z_LOCAL.CONTENT_RAISED,
                }}
              >
                <img
                  src="/logo-mark.png"
                  alt=""
                  aria-hidden="true"
                  width={16}
                  height={16}
                  decoding="async"
                  style={{
                    width: 16,
                    height: 16,
                    objectFit: 'contain',
                    borderRadius: 4,
                    display: 'block',
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    letterSpacing: '0.06em',
                    fontWeight: 500,
                    color: '#E5E5E5',
                    textShadow: '0 2px 14px rgba(0, 0, 0, 0.82)',
                  }}
                >
                  Taffarus
                </span>
              </div>

              {/* Universal Safe-Zone Container (1080x1920 reference: top 11.2%, bottom 21.6%, left 5.6%, right 13.4%) */}
              <div
                ref={lyricsContainerRef}
                data-clips-safe-zone="1"
                style={{
                  position: 'absolute',
                  top: '11.2%',
                  bottom: '21.6%',
                  left: '5.6%',
                  right: '13.4%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  zIndex: Z_LOCAL.CONTENT_RAISED,
                  pointerEvents: 'none',
                  overflow: 'visible',
                }}
              >
                {hasReadyLyrics && activeLine ? (
                  <div
                    key={`line-${activeLineIdx}`}
                    className="lawaih-clip-line-enter"
                    style={{
                      width: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      overflow: 'visible',
                    }}
                  >
                    <p
                      className={`lawaih-clip-primary ${primaryScriptClass}`}
                      dir={isUrduPrimary || isArabicPrimary ? 'rtl' : 'ltr'}
                      style={{
                        margin: 0,
                        textAlign: 'center',
                        fontSize: 'clamp(15px, 3.9cqi, 20px)',
                        fontWeight: 500,
                        color: '#FFFFFF',
                        textShadow: '0 2px 14px rgba(0, 0, 0, 0.82)',
                        ...(isUrduPrimary
                          ? {
                              fontFamily:
                                "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Mehr Nastaliq Web', 'Noto Naskh Arabic', serif",
                              direction: 'rtl' as const,
                              unicodeBidi: 'isolate' as const,
                              letterSpacing: 0,
                              wordSpacing: '0.16em',
                              lineHeight: 2.5,
                              paddingBlock: '0.25em',
                              overflow: 'visible',
                            }
                          : isArabicPrimary
                          ? {
                              fontFamily: "'Noto Naskh Arabic', 'Amiri', serif",
                              direction: 'rtl' as const,
                              unicodeBidi: 'isolate' as const,
                              letterSpacing: 0,
                              wordSpacing: '0.12em',
                              lineHeight: 2.1,
                              overflow: 'visible',
                            }
                          : {
                              fontFamily: 'var(--font-sans)',
                              letterSpacing: '0.06em',
                              lineHeight: 1.45,
                            }),
                      }}
                    >
                      {activeLine.words && activeLine.words.length > 0 ? (
                        (() => {
                          const renderNowSec = isActive ? getMediaTimeSec() : windowStartSec;
                          return activeLine.words.map((w, wi) => {
                            const ws = Number(w.start) || 0;
                            const we = Number(w.end) || ws + 0.35;
                            let initialState: 'active' | 'past' | 'future' = 'future';
                            if (renderNowSec >= ws - 0.08 && renderNowSec <= we + 0.12) {
                              initialState = 'active';
                            } else if (renderNowSec > we + 0.12) {
                              initialState = 'past';
                            }
                            return (
                              <span
                                key={`${wi}-${w.word}`}
                                className="lawaih-clip-word"
                                data-word-start={w.start}
                                data-word-end={w.end}
                                data-state={initialState}
                              >
                                {w.word}{' '}
                              </span>
                            );
                          });
                        })()
                      ) : (
                        <span className="lawaih-clip-word" data-state="active">
                          {primaryText}
                        </span>
                      )}
                    </p>

                    {translationText ? (
                      <p
                        className={`lawaih-clip-translation ${transScriptClass}`}
                        dir={isUrduTrans || lyrics?.translation_is_rtl ? 'rtl' : 'ltr'}
                        style={{
                          margin: '8px 0 0',
                          fontSize: 'clamp(12px, 2.8cqi, 14px)',
                          fontWeight: 400,
                          color: 'rgba(229, 229, 229, 0.84)',
                          textShadow: '0 2px 14px rgba(0, 0, 0, 0.82)',
                          textAlign: 'center',
                          maxWidth: '100%',
                          ...(isUrduTrans
                            ? {
                                fontFamily:
                                  "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Mehr Nastaliq Web', 'Noto Naskh Arabic', serif",
                                letterSpacing: 0,
                                wordSpacing: '0.14em',
                                lineHeight: 2.5,
                                paddingBlock: '0.2em',
                                overflow: 'visible',
                              }
                            : transScriptClass === 'lawaih-script-bengali' ||
                              transScriptClass === 'lawaih-script-devanagari'
                            ? {
                                letterSpacing: 0,
                                lineHeight: 1.65,
                                overflow: 'visible',
                              }
                            : {
                                letterSpacing: '0.07em',
                                lineHeight: 1.5,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical' as const,
                                overflow: 'hidden',
                              }),
                        }}
                      >
                        {translationText}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {/* ================= INTERRUPTIBLE TAP PLAY/PAUSE INDICATOR & AUTOPLAY PILL ================= */}
          {isActive ? <ClipTapIndicator tapPulse={tapPulse} /> : null}

          {isActive && autoplayMutedNotice && isMuted ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUnmuteTap();
              }}
              style={{
                position: 'absolute',
                top: '20%',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: Z_LOCAL.CHROME,
                padding: '8px 16px',
                borderRadius: 9999,
                border: '1px solid rgba(255, 255, 255, 0.12)',
                backgroundColor: '#141416',
                color: '#E5E5E7',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              <Ionicons name="volume-mute-outline" size={15} color="#FFFFFF" aria-hidden={true} />
              <span>Tap for sound</span>
            </button>
          ) : null}

          {/* 2× Speed Pill (right-edge long-press / pull-down to lock / pull-up to unlock) */}
          {isActive && speed2xMode !== 'off' ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="clip-speed-2x-pill"
              style={{
                position: 'absolute',
                top: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: Z_LOCAL.CHROME + 2,
                padding: '6px 12px',
                borderRadius: 9999,
                backgroundColor: 'rgba(10, 11, 12, 0.82)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: '0.01em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
              }}
            >
              <Ionicons
                name={speed2xMode === 'locked' ? 'lock-closed' : 'play-forward'}
                size={12}
                color="#348888"
                aria-hidden={true}
              />
              <span>
                {speed2xMode === 'locked'
                  ? '2× locked · ↑ Pull up to unlock'
                  : '2× · ↓ Pull down to lock'}
              </span>
            </div>
          ) : null}

          {/* ================= HUD CHROME (Fades smoothly in Clean View mode) ================= */}
          <div
            style={{
              opacity: cleanView ? 0 : 1,
              transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
              pointerEvents: cleanView ? 'none' : 'auto',
            }}
          >
            {/* Mobile / Tablet Overlaid Chrome (Wide Desktop moves both outside the video frame) */}
            {!useExternalChrome ? (
              <>
                <div
                  onClick={(e) => e.stopPropagation()}
                  data-clips-lower-third="1"
                  style={{
                    position: 'absolute',
                    left: 14,
                    right: 68,
                    bottom: isDesktop ? 20 : 'calc(20px + env(safe-area-inset-bottom, 0px))',
                    zIndex: Z_LOCAL.CHROME,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 7,
                  }}
                >
                  {renderCreatorMeta(false)}
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  data-clips-action-rail="1"
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: isDesktop ? 20 : 'calc(20px + env(safe-area-inset-bottom, 0px))',
                    zIndex: Z_LOCAL.CHROME,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  {renderActionRailButtons(false)}
                </div>
              </>
            ) : null}

            {/* Hairline 2px Progress Bar (zero numbers or timestamps) */}
            <div
              className="lawaih-clip-scrubber"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingScrubRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  const rawFrac = (e.clientX - rect.left) / rect.width;
                  const frac = Math.max(0, Math.min(1, effectiveRtl ? 1 - rawFrac : rawFrac));
                  if (scrubberFillRef.current) scrubberFillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
                  onScrub(clip, frac);
                }
              }}
              onPointerMove={(e) => {
                if (!draggingScrubRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  const rawFrac = (e.clientX - rect.left) / rect.width;
                  const frac = Math.max(0, Math.min(1, effectiveRtl ? 1 - rawFrac : rawFrac));
                  if (scrubberFillRef.current) scrubberFillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
                  onScrub(clip, frac);
                }
              }}
              onPointerUp={(e) => {
                draggingScrubRef.current = false;
                try {
                  (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerCancel={() => {
                draggingScrubRef.current = false;
              }}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: isDesktop ? 0 : 'env(safe-area-inset-bottom, 0px)',
                height: 16,
                zIndex: Z_LOCAL.CHROME,
                display: 'flex',
                alignItems: 'flex-end',
                cursor: 'pointer',
                touchAction: 'none',
              }}
            >
              <div
                className="lawaih-clip-scrubber-track"
                style={{
                  width: '100%',
                  backgroundColor: 'rgba(255, 255, 255, 0.16)',
                }}
              >
                <div
                  ref={scrubberFillRef}
                  style={{
                    height: '100%',
                    width: '100%',
                    transform: 'scaleX(0)',
                    transformOrigin: effectiveRtl ? 'right center' : 'left center',
                    backgroundColor: '#348888',
                    willChange: 'transform',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Wide Desktop: Right External Action Rail + Symmetrical Balance Spacer */}
        {useExternalChrome ? (
          <>
            <div
              className="clips-desktop-action-rail"
              data-clips-action-rail="1"
              onClick={(e) => e.stopPropagation()}
              style={{
                opacity: cleanView ? 0 : 1,
                transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
                pointerEvents: cleanView ? 'none' : 'auto',
              }}
            >
              {renderActionRailButtons(true)}
            </div>
            <div className="clips-desktop-side-meta-spacer" aria-hidden="true" />
          </>
        ) : null}
      </section>
    );
  }
);
