import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ENCORE,
  getDominantAccent,
  isRtlText,
  Z_INDEX,
} from '../constants/encoreTheme';
import { LivingScrubber, PlayerSheetMotion, TAFFARUS_MOTION } from '../motion';
import { formatDuration, formatPosition } from '../utils/formatDuration';
import { useLawaih } from '../context/LawaihContext';
import { usePlaybackProgress } from '../store/playbackProgressStore';
import { Book } from '../types/catalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { MostReplayedHeatmapBar } from '../components/MostReplayedHeatmapBar';
import { LyricsView, MobileLyricsPreviewCard } from '../components/encore/LyricsView';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { canDownloadTrack, getTrackTextTabLabel } from '../utils/trackCapabilities';
import { formatMinimalProfileName, formatMinimalTitle, ONE_LINE_STYLE } from '../utils/minimalDisplay';

interface NowPlayingModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenBook?: (book: Book) => void;
  onNavigate?: (path: string) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const NowPlayingModal: React.FC<NowPlayingModalProps> = ({
  visible,
  onClose,
  onNavigate,
}) => {
  const {
    playback,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    toggleShuffle,
    cycleRepeatMode,
    setPlaybackRate,
    setSleepTimer,
    setLoopPointA,
    setLoopPointB,
    clearABLoop,
    likedTrackIds,
    toggleLike,
    downloads,
    openDownloadSheet,
    followedScholarIds,
    toggleFollowScholar,
    removeFromQueue,
    clearUpcomingQueue,
    playFromQueueIndex,
    showToast,
  } = useLawaih();
  const progress = usePlaybackProgress();

  const [scrubPreviewRatio, setScrubPreviewRatio] = useState<number | null>(null);
  const [fullscreenLyricsOpen, setFullscreenLyricsOpen] = useState<boolean>(false);

  const track = playback.currentTrack;

  useEffect(() => {
    if (!visible) {
      setFullscreenLyricsOpen(false);
    }
  }, [visible]);

  if (!track) return null;

  const accent = getDominantAccent(track.title + (track.reciter?.name || ''));
  const companionTextLabel = getTrackTextTabLabel(track);
  const isLiked = likedTrackIds.includes(track.id);
  const isDownloaded = downloads.some((d) => d.trackId === track.id);
  const isLive = Boolean(track.is_live_stream);
  const durationSec =
    progress.durationMillis > 0
      ? progress.durationMillis / 1000
      : track.duration_sec || 0;
  const positionSec = progress.positionMillis / 1000;
  const baseRatio =
    durationSec > 0 ? Math.max(0, Math.min(1, positionSec / durationSec)) : 0;
  const displayRatio = scrubPreviewRatio !== null ? scrubPreviewRatio : baseRatio;
  const displayPosSec =
    scrubPreviewRatio !== null && durationSec > 0
      ? scrubPreviewRatio * durationSec
      : positionSec;

  const upcomingQueue = playback.queue
    .map((item, idx) => ({ item, idx }))
    .filter(({ idx }) => idx > playback.queueIndex);

  const isFollowing = track.reciter?.id
    ? followedScholarIds.includes(track.reciter.id)
    : false;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playback.playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackRate(next);
    showToast(`Speed ${next}x`);
  };

  const cycleSleep = () => {
    if (!playback.sleepTimerEndsAt && !playback.sleepTimerEndOfTrack) {
      setSleepTimer(15);
      showToast('Sleep timer: 15 min');
    } else if (playback.sleepTimerEndsAt) {
      setSleepTimer('end_of_track');
      showToast('Sleep timer: end of track');
    } else {
      setSleepTimer(null);
      showToast('Sleep timer off');
    }
  };

  const cycleAB = () => {
    if (playback.abLoop.aMillis === null) {
      setLoopPointA();
      showToast('A–B Loop: Point A set');
    } else if (playback.abLoop.bMillis === null) {
      setLoopPointB();
      showToast('A–B Loop active');
    } else {
      clearABLoop();
      showToast('A–B Loop cleared');
    }
  };

  const handleShare = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const secs = Math.floor((progress.positionMillis || 0) / 1000);
    const url = `${window.location.origin}/track/${encodeURIComponent(track.id)}${
      secs >= 5 && !isLive ? `?t=${secs}` : ''
    }`;
    const shareTitle = `${track.title}${track.reciter?.name ? ` — ${track.reciter.name}` : ''}`;
    if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
      try {
        await (navigator as any).share({
          title: shareTitle,
          text: `Listen free on Taffarus: ${shareTitle}`,
          url,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url).catch(() => {});
      showToast(secs >= 5 && !isLive ? 'Timestamp link copied' : 'Track link copied');
    }
  };

  if (Platform.OS === 'web') {
    return (
      <PlayerSheetMotion visible={visible} onClose={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Now Playing"
          style={{
            position: 'relative',
            flex: 1,
            height: '100%',
            minHeight: '100%',
            zIndex: Z_INDEX.DRAWER_PANEL,
            background: `linear-gradient(180deg, ${accent.hex} 0%, ${ENCORE.bgBase} 68%, ${ENCORE.bgVoid} 100%)`,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            paddingTop: 'var(--sat)',
            paddingBottom: 'calc(24px + var(--sab))',
          }}
        >
        <div
          style={{
            width: '100%',
            maxWidth: 520,
            margin: '0 auto',
            padding: '12px 24px 36px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          {/* Top Drag Handle + Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              aria-label="Close Now Playing"
              onClick={onClose}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Ionicons name="chevron-down" size={26} color={ENCORE.textPrimary} />
            </button>

            <div style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
              <div
                style={{
                  color: ENCORE.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {track.category?.name || track.album_or_collection || 'Audio'}
              </div>
            </div>

            {canDownloadTrack(track) ? (
              <button
                type="button"
                aria-label={isDownloaded ? 'Saved offline' : 'Download'}
                title={isDownloaded ? 'Saved offline' : 'Save for offline listening'}
                onClick={() => openDownloadSheet(track)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  background: 'transparent',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Ionicons
                  name={isDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                  size={22}
                  color={isDownloaded ? ENCORE.accentGreen : ENCORE.textSecondary}
                />
              </button>
            ) : (
              <div style={{ width: 44, height: 44 }} />
            )}
          </div>

          {/* Large Centered Artwork min(86vw, 340px) */}
          <div
            style={{
              width: 'min(86vw, 340px)',
              height: 'min(86vw, 340px)',
              margin: '4px auto',
              borderRadius: 8,
              boxShadow: LAWAIH_TOKENS.shadowMd,
              overflow: 'hidden',
            }}
          >
            <SmartArtwork
              uri={track.cover_url}
              title={track.title}
              subtitle={track.reciter?.name}
              variant="track"
              seedId={track.id}
              scholarAvatarUri={track.reciter?.avatar_url}
              size={340}
              borderRadius={8}
            />
          </div>

          {/* Title + Scholar + Heart */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                dir="auto"
                title={track.title}
                style={{
                  ...ONE_LINE_STYLE,
                  color: ENCORE.textPrimary,
                  fontSize: 22,
                  fontWeight: 600,
                  lineHeight: isRtlText(track.title) ? 1.5 : 1.25,
                }}
              >
                {formatMinimalTitle(track.title, track.reciter?.name, 42)}
              </div>
              <div
                title={track.reciter?.name || 'Taffarus'}
                onClick={() => {
                  if (track.reciter?.slug && onNavigate) {
                    onClose();
                    onNavigate(`/scholar/${encodeURIComponent(track.reciter.slug)}`);
                  }
                }}
                style={{
                  ...ONE_LINE_STYLE,
                  color: ENCORE.textSecondary,
                  fontSize: 15,
                  marginTop: 4,
                  cursor: track.reciter?.slug ? 'pointer' : 'default',
                }}
              >
                {formatMinimalProfileName(track.reciter?.name || 'Taffarus', 26)}
              </div>
            </div>

            <button
              type="button"
              aria-label={isLiked ? 'Remove from Saved Library' : 'Save to Library'}
              onClick={() => toggleLike(track.id)}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={26}
                color={isLiked ? ENCORE.accentGreen : ENCORE.textSecondary}
              />
            </button>
          </div>

          {/* Scrubber / Live Badge (GPU-only LivingScrubber) */}
          {isLive ? (
            <LivingScrubber ratio={0} isLive color={ENCORE.accentPrimary} />
          ) : (
            <div>
              <MostReplayedHeatmapBar
                trackId={track?.id}
                durationSec={durationSec}
                currentSec={displayPosSec}
                onSeekToSec={(s) => seekTo(s * 1000)}
              />
              <div
                onKeyDown={(e) => {
                  if (durationSec <= 0) return;
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    seekTo(Math.min(durationSec * 1000, progress.positionMillis + 5000));
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    seekTo(Math.max(0, progress.positionMillis - 5000));
                  }
                }}
                style={{
                  transition: `opacity ${TAFFARUS_MOTION.duration.micro}ms ${TAFFARUS_MOTION.css.tactile}`,
                }}
              >
                <LivingScrubber
                  ratio={displayRatio}
                  disabled={durationSec <= 0}
                  isRtl={isRtlText(track.title)}
                  color={ENCORE.accentPrimary}
                  trackColor="#242528"
                  thumbColor="#E5E5E7"
                  accessibilityLabel="Seek audio"
                  onScrubChange={(r) => setScrubPreviewRatio(r)}
                  onScrubCommit={(r) => {
                    setScrubPreviewRatio(null);
                    if (durationSec > 0) seekTo(r * durationSec * 1000);
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  color: ENCORE.textSecondary,
                  fontSize: 12,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>{formatPosition(displayPosSec)}</span>
                <span style={{ color: durationSec > 0 ? ENCORE.textSecondary : ENCORE.textSubdued, fontVariantNumeric: 'tabular-nums' }}>
                  {formatDuration(durationSec, isLive)}
                </span>
              </div>
            </div>
          )}

          {/* Primary Controls (64px white Play/Pause circle) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <button
              type="button"
              aria-label="Shuffle"
              disabled={isLive}
              onClick={toggleShuffle}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: isLive ? 0.35 : 1,
              }}
            >
              <Ionicons
                name="shuffle"
                size={22}
                color={playback.isShuffle ? ENCORE.accentGreen : ENCORE.textSecondary}
              />
            </button>

            <button
              type="button"
              aria-label="Previous"
              disabled={isLive}
              onClick={playPrevious}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: isLive ? 0.35 : 1,
              }}
            >
              <Ionicons name="play-skip-back" size={28} color={ENCORE.textPrimary} />
            </button>

            <button
              type="button"
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlayPause}
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                backgroundColor: ENCORE.textPrimary,
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {progress.isBuffering ? (
                <ActivityIndicator size="small" color={LAWAIH_TOKENS.bgVoid} />
              ) : (
                <Ionicons
                  name={playback.isPlaying ? 'pause' : 'play'}
                  size={28}
                  color={LAWAIH_TOKENS.bgVoid}
                  style={playback.isPlaying ? undefined : { marginLeft: 4 }}
                />
              )}
            </button>

            <button
              type="button"
              aria-label="Next"
              disabled={isLive}
              onClick={playNext}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: isLive ? 0.35 : 1,
              }}
            >
              <Ionicons name="play-skip-forward" size={28} color={ENCORE.textPrimary} />
            </button>

            <button
              type="button"
              aria-label="Repeat"
              disabled={isLive}
              onClick={cycleRepeatMode}
              style={{
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: isLive ? 0.35 : 1,
              }}
            >
              <Ionicons
                name="repeat"
                size={22}
                color={playback.repeatMode !== 'off' ? ENCORE.accentGreen : ENCORE.textSecondary}
              />
            </button>
          </div>

          {/* Utility Row: Lyrics · Speed · Sleep · A-B · Share */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              padding: '8px 0',
              borderTop: `1px solid ${LAWAIH_TOKENS.borderHover}`,
              borderBottom: `1px solid ${LAWAIH_TOKENS.borderHover}`,
              gap: 4,
            }}
          >
            {!isLive ? (
              <button
                type="button"
                aria-label={`Open ${companionTextLabel}`}
                onClick={() => setFullscreenLyricsOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 8px',
                  background: 'transparent',
                  border: 'none',
                  color: fullscreenLyricsOpen ? ENCORE.accentGreen : ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Ionicons aria-hidden={true} name="document-text-outline" size={16} color="currentColor" />
                <span>{companionTextLabel}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={cycleSpeed}
              style={{
                minHeight: 44,
                padding: '0 8px',
                background: 'transparent',
                border: 'none',
                color:
                  playback.playbackRate !== 1 ? ENCORE.accentGreen : ENCORE.textSecondary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {playback.playbackRate}x
            </button>
            <button
              type="button"
              onClick={cycleSleep}
              style={{
                minHeight: 44,
                padding: '0 8px',
                background: 'transparent',
                border: 'none',
                color:
                  playback.sleepTimerEndsAt || playback.sleepTimerEndOfTrack
                    ? ENCORE.accentGreen
                    : ENCORE.textSecondary,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Ionicons aria-hidden={true} name="moon-outline" size={16} color="currentColor" />
              <span>Sleep</span>
            </button>
            <button
              type="button"
              onClick={cycleAB}
              style={{
                minHeight: 44,
                padding: '0 8px',
                background: 'transparent',
                border: 'none',
                color:
                  playback.abLoop.aMillis !== null
                    ? ENCORE.accentGreen
                    : ENCORE.textSecondary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              A–B
            </button>
            <button
              type="button"
              onClick={handleShare}
              style={{
                minHeight: 44,
                padding: '0 8px',
                background: 'transparent',
                border: 'none',
                color: ENCORE.textSecondary,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Ionicons aria-hidden={true} name="share-outline" size={17} color="currentColor" />
              <span>Share</span>
            </button>
          </div>

          {/* Scroll Down: 1:1 Spotify Mobile Lyrics Preview Card */}
          <MobileLyricsPreviewCard
            track={track}
            onExpand={() => setFullscreenLyricsOpen(true)}
          />

          {/* Scroll Down: Up Next (Queue) */}
          {upcomingQueue.length > 0 ? (
            <div
              style={{
                backgroundColor: ENCORE.bgCardSolid,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <span style={{ color: ENCORE.textPrimary, fontSize: 16, fontWeight: 600 }}>
                  Up next ({upcomingQueue.length})
                </span>
                <button
                  type="button"
                  onClick={clearUpcomingQueue}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '4px 6px',
                  }}
                >
                  Clear queue
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {upcomingQueue.slice(0, 12).map(({ item, idx }) => (
                  <div
                    key={`${item.id}-${idx}`}
                    onClick={() => playFromQueueIndex(idx)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: 8,
                      borderRadius: 6,
                      backgroundColor: ENCORE.bgElevated,
                      cursor: 'pointer',
                    }}
                  >
                    <SmartArtwork
                      uri={item.cover_url}
                      title={item.title}
                      subtitle={item.reciter?.name}
                      variant="track"
                      seedId={item.id}
                      scholarAvatarUri={item.reciter?.avatar_url}
                      size={40}
                      borderRadius={4}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        dir="auto"
                        style={{
                          color: ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.title}
                      </div>
                      <div
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.reciter?.name || 'Taffarus'}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title} from queue`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFromQueue(idx);
                      }}
                      style={{
                        minWidth: 36,
                        minHeight: 36,
                        background: 'transparent',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Ionicons name="close" size={16} color={ENCORE.textSecondary} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Scroll Down: About the Scholar */}
          {track.reciter ? (
            <div
              style={{
                backgroundColor: ENCORE.bgCardSolid,
                borderRadius: 12,
                padding: 20,
              }}
            >
              <div
                style={{
                  color: ENCORE.textPrimary,
                  fontSize: 16,
                  fontWeight: 600,
                  marginBottom: 12,
                }}
              >
                About the scholar
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <SmartArtwork
                    uri={track.reciter.avatar_url}
                    title={track.reciter.name}
                    variant="scholar"
                    size={48}
                    borderRadius={24}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        color: ENCORE.textPrimary,
                        fontSize: 16,
                        fontWeight: 600,
                      }}
                    >
                      {track.reciter.name}
                    </div>
                    <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>
                      {track.reciter.is_verified_sunni === true
                        ? 'Verified Ahl-us-Sunnah'
                        : 'Creator on Taffarus'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFollowScholar(track.reciter!.id)}
                  style={{
                    height: 32,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: `1px solid ${LAWAIH_TOKENS.borderHover}`,
                    background: 'transparent',
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
              </div>
              {track.reciter.bio ? (
                <p
                  style={{
                    margin: '12px 0 0',
                    color: ENCORE.textSecondary,
                    fontSize: 14,
                    lineHeight: 1.55,
                  }}
                >
                  {track.reciter.bio}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        {fullscreenLyricsOpen ? (
          <LyricsView
            compactMobileFullscreen
            onClose={() => setFullscreenLyricsOpen(false)}
          />
        ) : null}
        </div>
      </PlayerSheetMotion>
    );
  }

  return (
    <PlayerSheetMotion visible={visible} onClose={onClose}>
      <ScrollView
        style={[styles.nativeRoot, { backgroundColor: accent.hex }]}
        contentContainerStyle={styles.nativeContent}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close player"
          onPress={onClose}
          style={styles.nativeClose}
        >
          <Ionicons name="chevron-down" size={28} color="#FFF" />
        </TouchableOpacity>
        <View style={{ alignItems: 'center', marginVertical: 16 }}>
          <SmartArtwork
            uri={track.cover_url}
            title={track.title}
            subtitle={track.reciter?.name}
            variant="track"
            seedId={track.id}
            scholarAvatarUri={track.reciter?.avatar_url}
            size={280}
            borderRadius={8}
          />
        </View>
        <Text style={styles.nativeTitle} numberOfLines={1}>{formatMinimalTitle(track.title, track.reciter?.name, 42)}</Text>
        <Text style={styles.nativeSub}>{track.reciter?.name || 'Taffarus'}</Text>
        <LivingScrubber
          ratio={displayRatio}
          isLive={isLive}
          disabled={durationSec <= 0}
          isRtl={isRtlText(track.title)}
          color={ENCORE.accentPrimary}
          trackColor="rgba(255,255,255,0.2)"
          thumbColor="#E5E5E7"
          onScrubChange={(r) => setScrubPreviewRatio(r)}
          onScrubCommit={(r) => {
            setScrubPreviewRatio(null);
            if (durationSec > 0) seekTo(r * durationSec * 1000);
          }}
          style={{ marginTop: 8 }}
        />
        <View style={styles.nativeControls}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Previous track"
            onPress={playPrevious}
          >
            <Ionicons name="play-skip-back" size={28} color="#FFF" />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={playback.isPlaying ? 'Pause' : 'Play'}
            style={styles.nativePlayCircle}
            onPress={togglePlayPause}
          >
            <Ionicons
              name={playback.isPlaying ? 'pause' : 'play'}
              size={28}
              color="#000"
            />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Next track"
            onPress={playNext}
          >
            <Ionicons name="play-skip-forward" size={28} color="#FFF" />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </PlayerSheetMotion>
  );
};

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
  },
  nativeContent: {
    padding: 20,
    paddingTop: 48,
    gap: 12,
  },
  nativeClose: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '600',
  },
  nativeSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 16,
  },
  nativeControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: 20,
  },
  nativePlayCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
