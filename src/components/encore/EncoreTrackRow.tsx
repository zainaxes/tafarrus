import React from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { DecorativeIonicons as Ionicons } from '../DecorativeIonicons';
import {
  ENCORE,
  formatTrackDuration,
  getUiTextAlign,
  getUiTextDir,
  isRtlText,
} from '../../constants/encoreTheme';
import { useLawaih } from '../../context/LawaihContext';
import { Track } from '../../types/catalog';
import { SmartArtwork } from '../SmartArtwork';
import { EqualizerBars } from './EqualizerBars';
import { canDownloadTrack } from '../../utils/trackCapabilities';
import type { TrafficSource } from '../../../shared/telemetry';
import { useImpressionTracker } from '../../telemetry/useImpressionTracker';
import { formatMinimalProfileName, formatMinimalTitle } from '../../utils/minimalDisplay';

interface EncoreTrackRowProps {
  track: Track;
  index?: number;
  queue?: Track[];
  showCategory?: boolean;
  compact?: boolean;
  trafficSource?: TrafficSource;
  onPress?: () => void;
  onScholarPress?: (slug: string) => void;
  onTrackLinkPress?: (track: Track) => void;
  onOpenMenu?: (track: Track, coords?: { x: number; y: number }) => void;
}

export const EncoreTrackRow: React.FC<EncoreTrackRowProps> = ({
  track,
  index,
  queue,
  showCategory = false,
  compact = false,
  trafficSource = 'home_browse',
  onPress,
  onScholarPress,
  onTrackLinkPress,
  onOpenMenu,
}) => {
  const {
    playback,
    playTrack,
    togglePlayPause,
    downloads,
    downloadProgress,
    openDownloadSheet,
    likedTrackIds,
    toggleLike,
  } = useLawaih();

  const { ref: impressionRef, onTrackClick } = useImpressionTracker(track.id, trafficSource);
  const isActive = playback.currentTrack?.id === track.id;
  const isPlayingThis = isActive && playback.isPlaying;
  const isLiked = likedTrackIds.includes(track.id);
  const isDownloaded = downloads.some((d) => d.trackId === track.id);
  const dlProgress = downloadProgress[track.id];

  const handleRowPlay = () => {
    onTrackClick();
    if (onPress) {
      onPress();
      return;
    }
    if (isActive) {
      togglePlayPause();
    } else {
      playTrack(track, queue || [track]);
    }
  };

  const durationText = track.is_live_stream
    ? 'LIVE'
    : formatTrackDuration(track.duration_sec);

  if (Platform.OS === 'web') {
    const shortTitle = formatMinimalTitle(track.title, track.reciter?.name, 46);
    const shortReciter = formatMinimalProfileName(
      track.reciter?.name || track.album_or_collection || 'Taffarus',
      28
    );
    const hasRtl = isRtlText(shortTitle);
    const uiDir = getUiTextDir();
    const uiAlign = getUiTextAlign();

    return (
      <div
        ref={impressionRef}
        className="encore-track-row"
        onClick={handleRowPlay}
        onContextMenu={(e) => {
          if (onOpenMenu) {
            e.preventDefault();
            onOpenMenu(track, { x: e.clientX, y: e.clientY });
          }
        }}
        style={{
          height: 56,
          padding: compact ? '0 8px' : '0 16px',
          borderRadius: ENCORE.radiusThumbSm,
          display: 'grid',
          gridTemplateColumns:
            typeof index === 'number'
              ? showCategory
                ? '32px minmax(120px, 1.8fr) minmax(90px, 1fr) auto'
                : '32px minmax(120px, 1fr) auto'
              : 'minmax(120px, 1fr) auto',
          alignItems: 'center',
          columnGap: 12,
          cursor: 'pointer',
          backgroundColor: isActive ? ENCORE.bgSurfaceHover : 'transparent',
          transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
          minWidth: 0,
        }}
      >
        {typeof index === 'number' ? (
          <div
            style={{
              width: 24,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div className="encore-row-idx-normal" style={{ alignItems: 'center', justifyContent: 'center' }}>
              {isPlayingThis ? (
                <EqualizerBars />
              ) : (
                <span
                  style={{
                    color: isActive ? ENCORE.textPrimary : ENCORE.textSecondary,
                    fontSize: 14,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {index + 1}
                </span>
              )}
            </div>
            <div className="encore-row-play-hover" style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons
                name={isPlayingThis ? 'pause' : 'play'}
                size={16}
                color={ENCORE.textPrimary}
              />
            </div>
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            minWidth: 0,
            flex: 1,
            overflow: 'hidden',
          }}
        >
          <div data-testid="track-row-thumb" style={{ flexShrink: 0 }}>
            <SmartArtwork
              uri={track.cover_url}
              title={track.title}
              subtitle={track.reciter?.name}
              seedId={track.id}
              scholarAvatarUri={track.reciter?.avatar_url}
              categoryHint={track.category_slug || track.category?.slug || track.category?.name}
              variant="track"
              size={40}
              borderRadius={ENCORE.radiusThumbSm}
            />
          </div>
          <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
            <button
              type="button"
              data-testid="track-row-title"
              aria-label={`${isPlayingThis ? 'Pause' : 'Play'} ${track.title}`}
              dir={uiDir}
              className="bidi-text"
              title={track.title}
              onClick={(e) => {
                e.stopPropagation();
                handleRowPlay();
              }}
              style={{
                display: 'block',
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: 0,
                margin: 0,
                font: 'inherit',
                cursor: 'pointer',
                color: isActive ? ENCORE.accentPrimary : ENCORE.textPrimary,
                fontSize: 14,
                fontWeight: 500,
                lineHeight: hasRtl ? 1.5 : 1.3,
                textAlign: uiAlign,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <bdi style={{ unicodeBidi: 'isolate' }}>{shortTitle}</bdi>
            </button>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                marginTop: 2,
                minWidth: 0,
              }}
            >
              {isDownloaded ? (
                <Ionicons
                  name="arrow-down-circle"
                  size={13}
                  color={ENCORE.accentPrimary}
                />
              ) : null}
              <bdi
                dir="auto"
                title={track.reciter?.name || track.album_or_collection || 'Taffarus'}
                className={
                  track.reciter?.slug && onScholarPress
                    ? 'encore-link-hover bidi-text'
                    : 'bidi-text'
                }
                onClick={(e) => {
                  if (track.reciter?.slug && onScholarPress) {
                    e.stopPropagation();
                    onScholarPress(track.reciter.slug);
                  }
                }}
                style={{
                  color: ENCORE.textSecondary,
                  fontSize: 13,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  unicodeBidi: 'isolate',
                }}
              >
                {shortReciter}
              </bdi>
            </div>
          </div>
        </div>

        {showCategory ? (
          <div
            style={{
              color: ENCORE.textSecondary,
              fontSize: 13,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {track.category?.name || track.album_or_collection}
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: compact ? 4 : 8,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          {!(compact && onOpenMenu) ? (
            <button
              type="button"
              aria-label={isLiked ? 'Remove from Liked' : 'Save to Liked'}
              className="encore-icon-hover"
              onClick={(e) => {
                e.stopPropagation();
                toggleLike(track.id);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                minWidth: 36,
                minHeight: 36,
                padding: 8,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isLiked ? ENCORE.accentPrimary : ENCORE.textSecondary,
              }}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={16}
                color={isLiked ? ENCORE.accentPrimary : ENCORE.textSecondary}
              />
            </button>
          ) : null}

          {!(compact && onOpenMenu) && canDownloadTrack(track) ? (
            <button
              type="button"
              aria-label="Download track"
              className="encore-icon-hover"
              onClick={(e) => {
                e.stopPropagation();
                openDownloadSheet(track);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                minWidth: 36,
                minHeight: 36,
                padding: 8,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {typeof dlProgress === 'number' ? (
                <ActivityIndicator size="small" color={ENCORE.accentPrimary} />
              ) : (
                <Ionicons
                  name={isDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                  size={16}
                  color={isDownloaded ? ENCORE.accentPrimary : ENCORE.textSecondary}
                />
              )}
            </button>
          ) : null}

          <span
            style={{
              color: track.is_live_stream
                ? ENCORE.accentLive
                : durationText === '--:--'
                ? ENCORE.textSubdued
                : ENCORE.textSecondary,
              fontSize: 13,
              fontVariantNumeric: 'tabular-nums',
              minWidth: 42,
              textAlign: 'right',
              fontWeight: track.is_live_stream ? 600 : 400,
              whiteSpace: 'nowrap',
            }}
          >
            {track.is_live_stream ? '• LIVE' : durationText}
          </span>

          {onOpenMenu ? (
            <button
              type="button"
              aria-label={`More options for ${track.title}`}
              className="encore-icon-hover"
              onClick={(e) => {
                e.stopPropagation();
                const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                onOpenMenu(track, { x: rect.right, y: rect.bottom + 4 });
              }}
              style={{
                background: 'transparent',
                border: 'none',
                minWidth: 36,
                minHeight: 36,
                padding: 8,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="ellipsis-horizontal" size={16} color={ENCORE.textSecondary} />
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <TouchableOpacity
      style={[styles.nativeRow, isActive && styles.nativeRowActive]}
      onPress={handleRowPlay}
      activeOpacity={0.75}
    >
      {typeof index === 'number' ? (
        <View style={styles.nativeIdx}>
          {isPlayingThis ? (
            <EqualizerBars />
          ) : (
            <Text style={[styles.nativeIdxText, isActive && { color: ENCORE.accentPrimary }]}>
              {index + 1}
            </Text>
          )}
        </View>
      ) : null}
      <SmartArtwork
        uri={track.cover_url}
        title={track.title}
        subtitle={track.reciter?.name}
        size={40}
        borderRadius={4}
      />
      <View style={styles.nativeMeta}>
        <Text
          style={[styles.nativeTitle, isActive && { color: ENCORE.accentPrimary }]}
          numberOfLines={1}
        >
          {track.title}
        </Text>
        <Text style={styles.nativeSub} numberOfLines={1}>
          {track.reciter?.name || 'Taffarus'} · {durationText}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.nativeBtn}
        accessibilityLabel={isLiked ? 'Remove from Liked' : 'Save to Liked'}
        accessibilityRole="button"
        onPress={() => toggleLike(track.id)}
      >
        <Ionicons
          name={isLiked ? 'heart' : 'heart-outline'}
          size={20}
          color={isLiked ? ENCORE.accentPrimary : ENCORE.textSecondary}
        />
      </TouchableOpacity>
      {onOpenMenu ? (
        <TouchableOpacity
          style={styles.nativeBtn}
          accessibilityLabel={`More options for ${track.title}`}
          accessibilityRole="button"
          onPress={() => onOpenMenu(track)}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={ENCORE.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  nativeRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 12,
    borderRadius: 4,
  },
  nativeRowActive: {
    backgroundColor: ENCORE.bgSurfaceHover,
  },
  nativeIdx: {
    width: 24,
    alignItems: 'center',
  },
  nativeIdxText: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  nativeMeta: {
    flex: 1,
  },
  nativeTitle: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  nativeSub: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  nativeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
