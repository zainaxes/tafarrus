import React, { useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, slugifyLabel } from '../../constants/encoreTheme';
import { toDisplayImageUri } from '../../services/artworkResolver';
import {
  LYRICS_LANGUAGES_BY_CODE,
  LyricsPayload,
  SyncedLyricLine,
  detectScriptClass,
} from '../../services/lyricsService';
import {
  BackdropQualityTier,
  ResolvedBackdrop,
  snapClipWindowToLyricLines,
} from '../../services/clipBackdropService';
import { LamhatClip } from '../../services/phase2Service';
import { LAWAIH_TOKENS, TABULAR_NUMS_STYLE } from '../../theme/tokens';
import { Z_LOCAL } from '../../theme/zIndex';
import { formatShortClipTitle } from '../../utils/clipTitleFormat';
import {
  findActiveLyricLineIndex,
  formatCompactCount,
  hasReliableSyncedLyricsForWindow,
  normalizeInlineLyricsSlice,
} from './lamhatHelpers';
import {
  MinimalWaveformPulse,
  NativeClipVideo,
  WindowedBackdropVideo,
} from './LamhatMediaBackdrop';

export interface ClipSlideProps {
  clip: LamhatClip;
  idx: number;
  isActive: boolean;
  isNextSlide: boolean;
  isDesktop: boolean;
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
  likeCount: number;
  windowStartSec: number;
  windowEndSec: number;
  getMediaTimeSec: () => number;
  onPointerDownStage: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUpStage: () => void;
  onClickStage: (e: React.MouseEvent<HTMLDivElement>) => void;
  onUnmuteTap: () => void;
  onToggleLike: (clip: LamhatClip) => void;
  onShare: (clip: LamhatClip) => void;
  onOpenBackdropMenu: () => void;
  onOpenTranslateMenu: () => void;
  onOpenMoreMenu: (clip: LamhatClip) => void;
  onListenFullTrack: (clip: LamhatClip) => void;
  onOpenCreator: (clip: LamhatClip) => void;
  onScrub: (clip: LamhatClip, frac: number) => void;
  isBuffering: boolean;
  streamFailed: boolean;
  backdropStallEpoch: number;
  onRetryStream: () => void;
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
    likeCount,
    windowStartSec,
    windowEndSec,
    getMediaTimeSec,
    onPointerDownStage,
    onPointerUpStage,
    onClickStage,
    onUnmuteTap,
    onToggleLike,
    onShare,
    onOpenBackdropMenu,
    onOpenTranslateMenu,
    onOpenMoreMenu,
    onListenFullTrack,
    onOpenCreator,
    onScrub,
    isBuffering,
    streamFailed,
    backdropStallEpoch,
    onRetryStream,
    onNativeVideoRef,
    onNativeTimeTick,
    onNativeAutoplayBlocked,
    onNativeEndedLoop,
  }) => {
    const shouldHydrateVideo = isActive || isNextSlide;
    const isNativeClip = clip.clip_source === 'native_clip';
    // Restrict coverUri strictly to native video clips so virtual audio clips NEVER flash track cover art
    const coverUri = isNativeClip ? toDisplayImageUri(clip.video_poster_url) : '';

    const hasReliableLyrics = useMemo(
      () =>
        !isNativeClip &&
        hasReliableSyncedLyricsForWindow(
          lyrics,
          windowStartSec,
          windowEndSec,
          clip.duration_sec
        ),
      [isNativeClip, lyrics, windowStartSec, windowEndSec, clip.duration_sec]
    );

    const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
    const scrubberFillRef = useRef<HTMLDivElement | null>(null);
    const draggingScrubRef = useRef(false);
    const [scrubbingLabel, setScrubbingLabel] = useState<string | null>(null);
    const [activeLineIdx, setActiveLineIdx] = useState<number>(() =>
      hasReliableLyrics ? findActiveLyricLineIndex(lyrics, windowStartSec) : -1
    );

    const formatScrubTime = (sec: number) => {
      const s = Math.max(0, Math.floor(sec));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${m}:${r < 10 ? '0' : ''}${r}`;
    };

    // 60fps requestAnimationFrame word highlight + ref-driven scrubber fill (zero React re-renders)
    useEffect(() => {
      if (!isActive) {
        if (scrubberFillRef.current) scrubberFillRef.current.style.width = '0%';
        setActiveLineIdx(
          hasReliableLyrics ? findActiveLyricLineIndex(lyrics, windowStartSec) : -1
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
          const pct = isNativeClip
            ? Math.max(0, Math.min(100, (t / Math.max(1, clip.duration_sec || 30)) * 100))
            : Math.max(0, Math.min(100, ((t - windowStartSec) / span) * 100));
          scrubberFillRef.current.style.width = `${pct.toFixed(2)}%`;
        }

        if (hasReliableLyrics && lyrics?.lines?.length) {
          const nextLine = findActiveLyricLineIndex(lyrics, t);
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
      lyrics,
      getMediaTimeSec,
      windowStartSec,
      windowEndSec,
      clip.duration_sec,
    ]);

    const activeLine: SyncedLyricLine | null =
      hasReliableLyrics && activeLineIdx >= 0 && lyrics?.lines?.[activeLineIdx]
        ? lyrics.lines[activeLineIdx]
        : null;

    const hasReadyLyrics = hasReliableLyrics && Boolean(activeLine);

    const primaryText = activeLine?.text || '';
    const primaryScriptClass = detectScriptClass(
      lyrics?.script,
      lyrics?.language,
      lyrics?.is_rtl,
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
      lyrics?.translation_script,
      translationLang,
      lyrics?.translation_is_rtl,
      translationText
    );
    const isUrduTrans = transScriptClass === 'lawaih-script-urdu';

    const activeLangLabel =
      translationLang === 'off'
        ? 'Off'
        : translationLang.toUpperCase().slice(0, 2);

    const creatorSubtitle = clip.reciter_name || 'Verified Sunni Scholar';
    const shortDisplayTitle = formatShortClipTitle(clip.title, clip.reciter_name, 52);

    return (
      <section
        data-clip-slide={idx}
        data-clip-source={isNativeClip ? 'native_clip' : 'virtual_extract'}
        style={{
          position: 'relative',
          height: '100dvh',
          minHeight: '100dvh',
          maxHeight: '100dvh',
          width: '100%',
          boxSizing: 'border-box',
          scrollSnapAlign: 'start',
          scrollSnapStop: 'always',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          backgroundColor: '#0B0B0B',
          userSelect: 'none',
        }}
      >
        {/* Centered 9:16 Cinema Frame on Desktop, Full-Bleed on Mobile */}
        <div
          className="lawaih-clips-stage"
          onPointerDown={onPointerDownStage}
          onPointerUp={onPointerUpStage}
          onPointerCancel={onPointerUpStage}
          onPointerLeave={onPointerUpStage}
          onClick={onClickStage}
          style={{
            position: 'relative',
            ...(isDesktop
              ? {
                  width: 'min(calc((100dvh - 88px) * 9 / 16), 450px)',
                  height: 'min(calc(100dvh - 88px), 800px)',
                  borderRadius: 16,
                  boxShadow: ENCORE.shadowLg,
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }
              : {
                  width: '100vw',
                  height: '100dvh',
                  borderRadius: 0,
                }),
            overflow: 'hidden',
            containerType: 'size',
            backgroundColor: '#0B0B0B',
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

              {/* Subtle Full-Frame Dark Cinema Vignette */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(11, 11, 11, 0.46)',
                  pointerEvents: 'none',
                }}
              />
            </>
          )}

          {/* Subtle 2px top buffering bar during slow seeks/stalls */}
          {isActive && isBuffering && !streamFailed ? (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 2,
                backgroundColor: 'rgba(255, 255, 255, 0.22)',
                overflow: 'hidden',
                zIndex: Z_LOCAL.CONTENT_RAISED + 2,
                pointerEvents: 'none',
              }}
            >
              <div className="lamhat-buffer-bar" />
            </div>
          ) : null}

          {/* Inline Retry Stream overlay if consecutive-skip circuit breaker trips */}
          {isActive && streamFailed ? (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: Z_LOCAL.CONTENT_RAISED + 3,
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  padding: '16px 24px',
                  borderRadius: 12,
                  backgroundColor: 'rgba(20, 20, 20, 0.9)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  boxShadow: ENCORE.shadowLg,
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, color: '#E5E5E5' }}>
                  Audio stream unavailable
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRetryStream();
                  }}
                  style={{
                    height: 34,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: '#FFFFFF',
                    color: '#111111',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Retry stream
                </button>
              </div>
            </div>
          ) : null}

          {/* Soft bottom-only scrim (<= 22% height) */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: '22%',
              background:
                'linear-gradient(180deg, rgba(11, 11, 11,0) 0%, rgba(11, 11, 11,0.82) 100%)',
              pointerEvents: 'none',
            }}
          />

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
                ) : hasReliableLyrics ? null : (
                  <MinimalWaveformPulse isPlaying={isPlaying} isActive={isActive} />
                )}
              </div>
            </>
          ) : null}

          {/* ================= TRANSIENT TAP PLAY/PAUSE PULSE & AUTOPLAY PILL ================= */}
          {isActive && tapPulse ? (
            <div
              key={tapPulse.id}
              className="lawaih-clip-tap-pulse"
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 58,
                height: 58,
                borderRadius: 9999,
                backgroundColor: 'rgba(20, 20, 20, 0.72)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(229, 229, 229, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: Z_LOCAL.CHROME,
              }}
            >
              <Ionicons
                name={tapPulse.mode === 'pause' ? 'pause' : 'play'}
                size={24}
                color="#FFFFFF"
                style={tapPulse.mode === 'play' ? { marginLeft: 4 } : undefined}
              />
            </div>
          ) : null}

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
                border: '1px solid rgba(229, 229, 229, 0.2)',
                backgroundColor: 'rgba(20, 20, 20, 0.78)',
                backdropFilter: 'blur(10px)',
                color: '#FFFFFF',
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

          {/* ================= HUD CHROME (Fades smoothly in Clean View mode) ================= */}
          <div
            style={{
              opacity: cleanView ? 0 : 1,
              transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
              pointerEvents: cleanView ? 'none' : 'auto',
            }}
          >
            {/* Bottom-Left 2-Line Metadata + Listen Full Track (virtual_extract only) */}
            <div
              onClick={(e) => e.stopPropagation()}
              data-clips-lower-third="1"
              style={{
                position: 'absolute',
                left: 16,
                right: 76,
                bottom: isDesktop ? 22 : 'calc(22px + env(safe-area-inset-bottom, 0px))',
                zIndex: Z_LOCAL.CHROME,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <div
                dir="auto"
                style={{
                  color: '#FFFFFF',
                  fontSize: 16,
                  fontWeight: 600,
                  lineHeight: 1.28,
                  textShadow: '0 1px 10px rgba(0, 0, 0, 0.8)',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  maxWidth: '100%',
                }}
              >
                {shortDisplayTitle}
              </div>

              <button
                type="button"
                onClick={() => onOpenCreator(clip)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  margin: 0,
                  color: 'rgba(229, 229, 229, 0.84)',
                  fontSize: 13,
                  fontWeight: 500,
                  textShadow: '0 1px 8px rgba(0, 0, 0, 0.8)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {creatorSubtitle}
              </button>

              {!isNativeClip ? (
                <button
                  type="button"
                  onClick={() => onListenFullTrack(clip)}
                  style={{
                    marginTop: 2,
                    height: 28,
                    padding: '0 12px',
                    borderRadius: 9999,
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    backgroundColor: 'rgba(20, 20, 20, 0.72)',
                    backdropFilter: 'blur(10px)',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Listen full track
                </button>
              ) : null}
            </div>

            {/* Right Action Rail (Monochrome Icons + Translucent Backdrop & Translate Pills for Virtual) */}
            <div
              onClick={(e) => e.stopPropagation()}
              data-clips-action-rail="1"
              style={{
                position: 'absolute',
                right: 12,
                bottom: isDesktop ? 22 : 'calc(22px + env(safe-area-inset-bottom, 0px))',
                zIndex: Z_LOCAL.CHROME,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <button
                type="button"
                aria-label="Like clip"
                aria-pressed={isLiked}
                onClick={() => onToggleLike(clip)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 44,
                  minHeight: 44,
                  gap: 2,
                  background: 'transparent',
                  border: 'none',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  padding: 0,
                  filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.75))',
                }}
              >
                <Ionicons
                  name={isLiked ? 'heart' : 'heart-outline'}
                  size={25}
                  color="#FFFFFF"
                  aria-hidden={true}
                />
                <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 11, fontWeight: 600 }}>
                  {formatCompactCount(likeCount)}
                </span>
              </button>

              <button
                type="button"
                aria-label="Share clip"
                onClick={() => onShare(clip)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 44,
                  minHeight: 44,
                  gap: 2,
                  background: 'transparent',
                  border: 'none',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  padding: 0,
                  filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.75))',
                }}
              >
                <Ionicons name="share-social-outline" size={23} color="#FFFFFF" aria-hidden={true} />
                <span style={{ fontSize: 11, fontWeight: 600 }}>Share</span>
              </button>

              {!isNativeClip ? (
                <button
                  type="button"
                  aria-label="Translation language"
                  onClick={onOpenTranslateMenu}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    minWidth: 44,
                    minHeight: 44,
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: '#FFFFFF',
                    cursor: 'pointer',
                    filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.75))',
                  }}
                >
                  <Ionicons name="language-outline" size={22} color="#FFFFFF" aria-hidden={true} />
                  <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 11, fontWeight: 600, letterSpacing: '0.04em' }}>
                    {activeLangLabel}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                aria-label="More clip options"
                onClick={() => onOpenMoreMenu(clip)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 44,
                  minHeight: 44,
                  background: 'transparent',
                  border: 'none',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  padding: 0,
                  filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.75))',
                }}
              >
                <Ionicons name="ellipsis-vertical" size={21} color="#FFFFFF" aria-hidden={true} />
              </button>
            </div>

            {/* Interactive Scrubber Floating Timestamp Pill */}
            {scrubbingLabel ? (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: isDesktop ? 22 : 'calc(22px + env(safe-area-inset-bottom, 0px))',
                  transform: 'translateX(-50%)',
                  zIndex: Z_LOCAL.CHROME,
                  padding: '4px 12px',
                  borderRadius: 9999,
                  backgroundColor: 'rgba(15, 15, 15, 0.9)',
                  border: '1px solid rgba(255, 255, 255, 0.24)',
                  color: '#E5E5E5',
                  fontSize: 12,
                  fontWeight: 600,
                  pointerEvents: 'none',
                  ...TABULAR_NUMS_STYLE,
                }}
              >
                {scrubbingLabel}
              </div>
            ) : null}

            {/* Razor-Thin 2px -> 6px Ceramic-Teal Interactive Progress Scrubber */}
            <div
              className="lawaih-clip-scrubber"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingScrubRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  if (scrubberFillRef.current) scrubberFillRef.current.style.width = `${(frac * 100).toFixed(2)}%`;
                  const totalSpan = isNativeClip
                    ? Math.max(1, clip.duration_sec || 30)
                    : Math.max(1, windowEndSec - windowStartSec);
                  setScrubbingLabel(`${formatScrubTime(frac * totalSpan)} / ${formatScrubTime(totalSpan)}`);
                  onScrub(clip, frac);
                }
              }}
              onPointerMove={(e) => {
                if (!draggingScrubRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  if (scrubberFillRef.current) scrubberFillRef.current.style.width = `${(frac * 100).toFixed(2)}%`;
                  const totalSpan = isNativeClip
                    ? Math.max(1, clip.duration_sec || 30)
                    : Math.max(1, windowEndSec - windowStartSec);
                  setScrubbingLabel(`${formatScrubTime(frac * totalSpan)} / ${formatScrubTime(totalSpan)}`);
                  onScrub(clip, frac);
                }
              }}
              onPointerUp={(e) => {
                draggingScrubRef.current = false;
                setScrubbingLabel(null);
                try {
                  (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerCancel={() => {
                draggingScrubRef.current = false;
                setScrubbingLabel(null);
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
                    width: '0%',
                    backgroundColor: '#FFFFFF',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }
);

