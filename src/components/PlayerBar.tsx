import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { usePlaybackProgress } from '../store/playbackProgressStore';
import { formatDuration } from './TrackRow';
import { SmartArtwork } from './SmartArtwork';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { canDownloadTrack } from '../utils/trackCapabilities';

interface PlayerBarProps {
  onOpenFullPlayer: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({ onOpenFullPlayer }) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    playback,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    toggleShuffle,
    cycleRepeatMode,
    switchPlaybackMode,
    likedTrackIds,
    toggleLike,
    openDownloadSheet,
    downloads,
  } = useLawaih();

  const progress = usePlaybackProgress();
  const track = playback.currentTrack;
  if (!track) return null;

  const isLiked = likedTrackIds.includes(track.id);
  const isDownloaded = downloads.some((d) => d.trackId === track.id);
  const hasVideo = Boolean(track.video_480p_url || track.video_720p_url);
  const effectiveDurationMs =
    progress.durationMillis > 0 ? progress.durationMillis : (track.duration_sec || 0) * 1000;
  const progressRatio =
    effectiveDurationMs > 0
      ? Math.min(1, progress.positionMillis / effectiveDurationMs)
      : 0;

  if (!isDesktop) {
    return (
      <TouchableOpacity
        style={styles.mobileBar}
        onPress={onOpenFullPlayer}
        activeOpacity={0.92}
      >
        <View style={styles.mobileContent}>
          <SmartArtwork
            uri={track.cover_url}
            title={track.title}
            subtitle={track.reciter?.name}
            variant="track"
            seedId={track.id}
            scholarAvatarUri={track.reciter?.avatar_url}
            size={40}
            borderRadius={4}
            style={{ marginRight: 12 }}
          />
          <View style={styles.mobileMeta}>
            <Text style={styles.mobileTitle} numberOfLines={1}>
              {track.title}
            </Text>
            <View style={styles.mobileSubRow}>
              {playback.isOfflinePlayback ? (
                <Ionicons
                  name="cloud-offline-outline"
                  size={12}
                  color={ENCORE.textSecondary}
                  style={{ marginRight: 4 }}
                />
              ) : null}
              <Text style={styles.mobileArtist} numberOfLines={1}>
                {track.reciter?.name || 'Taffarus'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => toggleLike(track.id)}
            style={styles.mobileBtn}
            accessibilityRole="button"
            accessibilityLabel={isLiked ? 'Remove from liked' : 'Like track'}
          >
            <Ionicons
              name={isLiked ? 'heart' : 'heart-outline'}
              size={22}
              color={isLiked ? ENCORE.accentPrimary : ENCORE.textPrimary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={togglePlayPause}
            style={styles.mobileBtn}
            accessibilityRole="button"
            accessibilityLabel={playback.isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={playback.isPlaying ? 'pause' : 'play'}
              size={24}
              color={ENCORE.textPrimary}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.mobileProgressTrack}>
          <View
            style={[
              styles.mobileProgressFill,
              { width: `${Math.round(progressRatio * 100)}%` },
            ]}
          />
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.desktopBar}>
      <TouchableOpacity
        style={styles.desktopLeft}
        onPress={onOpenFullPlayer}
        activeOpacity={0.85}
      >
        <SmartArtwork
          uri={track.cover_url}
          title={track.title}
          subtitle={track.reciter?.name}
          variant="track"
          seedId={track.id}
          scholarAvatarUri={track.reciter?.avatar_url}
          size={54}
          borderRadius={6}
          style={{ marginRight: 12 }}
        />
        <View style={styles.desktopMeta}>
          <Text style={styles.desktopTitle} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={styles.desktopArtist} numberOfLines={1}>
            {track.reciter?.name || 'Taffarus'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => toggleLike(track.id)}
          style={styles.smallIconBtn}
          accessibilityRole="button"
          accessibilityLabel={isLiked ? 'Remove from liked' : 'Like track'}
        >
          <Ionicons
            name={isLiked ? 'heart' : 'heart-outline'}
            size={18}
            color={isLiked ? ENCORE.accentPrimary : ENCORE.textSubdued}
          />
        </TouchableOpacity>
        {canDownloadTrack(track) ? (
          <TouchableOpacity
            onPress={() => openDownloadSheet(track)}
            style={styles.smallIconBtn}
            accessibilityRole="button"
            accessibilityLabel={isDownloaded ? 'Manage offline download' : 'Download track'}
          >
            <Ionicons
              name={isDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
              size={19}
              color={isDownloaded ? ENCORE.stateSuccess : ENCORE.textSubdued}
            />
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>

      <View style={styles.desktopCenter}>
        <View style={styles.controlsRow}>
          <TouchableOpacity
            onPress={toggleShuffle}
            style={styles.ctrlBtn}
            accessibilityRole="button"
            accessibilityLabel={playback.isShuffle ? 'Disable shuffle' : 'Enable shuffle'}
          >
            <Ionicons
              name="shuffle"
              size={18}
              color={playback.isShuffle ? ENCORE.accentPrimary : ENCORE.textSubdued}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={playPrevious}
            style={styles.ctrlBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous track"
          >
            <Ionicons name="play-skip-back" size={20} color={ENCORE.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={togglePlayPause}
            style={styles.playCircle}
            accessibilityRole="button"
            accessibilityLabel={playback.isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={playback.isPlaying ? 'pause' : 'play'}
              size={19}
              color={ENCORE.accentOnPrimary}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={playNext}
            style={styles.ctrlBtn}
            accessibilityRole="button"
            accessibilityLabel="Next track"
          >
            <Ionicons name="play-skip-forward" size={20} color={ENCORE.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={cycleRepeatMode}
            style={styles.ctrlBtn}
            accessibilityRole="button"
            accessibilityLabel={`Repeat mode: ${playback.repeatMode}`}
          >
            <Ionicons
              name="repeat"
              size={18}
              color={
                playback.repeatMode !== 'off'
                  ? ENCORE.accentPrimary
                  : ENCORE.textSubdued
              }
            />
          </TouchableOpacity>
        </View>

        {!track.is_live_stream ? (
          <View style={styles.scrubberRow}>
            <Text style={styles.timeText}>
              {formatDuration(progress.positionMillis / 1000)}
            </Text>
            <Slider
              style={styles.slider}
              minimumValue={0}
              maximumValue={Math.max(1, effectiveDurationMs)}
              value={progress.positionMillis}
              onSlidingComplete={seekTo}
              minimumTrackTintColor={ENCORE.accentPrimary}
              maximumTrackTintColor={ENCORE.borderStrong}
              thumbTintColor={ENCORE.accentPrimary}
            />
            <Text style={styles.timeText}>
              {formatDuration(effectiveDurationMs / 1000)}
            </Text>
          </View>
        ) : (
          <Text style={{ color: ENCORE.accentLive, fontSize: 11, fontWeight: '600', marginTop: 2 }}>
            Live stream
          </Text>
        )}
      </View>

      <View style={styles.desktopRight}>
        {playback.playbackRate !== 1 ? (
          <TouchableOpacity
            onPress={onOpenFullPlayer}
            style={styles.speedPill}
            accessibilityRole="button"
            accessibilityLabel={`Playback speed ${playback.playbackRate}x`}
          >
            <Text style={styles.speedPillText}>{playback.playbackRate}x</Text>
          </TouchableOpacity>
        ) : null}

        {hasVideo ? (
          <TouchableOpacity
            style={[
              styles.modePill,
              playback.mode === 'video' && styles.modePillActive,
            ]}
            onPress={() => {
              switchPlaybackMode(playback.mode === 'video' ? 'audio' : 'video');
              if (playback.mode !== 'video') onOpenFullPlayer();
            }}
          >
            <Ionicons
              name={playback.mode === 'video' ? 'musical-notes' : 'videocam'}
              size={14}
              color={playback.mode === 'video' ? ENCORE.accentOnPrimary : ENCORE.textPrimary}
            />
            <Text
              style={[
                styles.modePillText,
                playback.mode === 'video' && { color: ENCORE.accentOnPrimary },
              ]}
            >
              {playback.mode === 'video' ? 'Audio only' : 'Switch to video'}
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          onPress={onOpenFullPlayer}
          style={styles.smallIconBtn}
          accessibilityRole="button"
          accessibilityLabel="Open full player"
        >
          <Ionicons name="expand-outline" size={18} color={ENCORE.textSubdued} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  mobileBar: {
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
    marginHorizontal: 8,
    marginBottom: 4,
    borderRadius: 8,
    overflow: 'hidden',
    elevation: 6,
  },
  mobileContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mobileMeta: {
    flex: 1,
  },
  mobileTitle: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  mobileSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  mobileArtist: {
    color: ENCORE.textSecondary,
    fontSize: 12,
  },
  mobileBtn: {
    padding: 8,
  },
  mobileProgressTrack: {
    height: 2,
    backgroundColor: ENCORE.borderStrong,
  },
  mobileProgressFill: {
    height: 2,
    backgroundColor: ENCORE.accentPrimary,
  },
  desktopBar: {
    height: 84,
    backgroundColor: LAWAIH_TOKENS.bgVoid,
    borderTopWidth: 1,
    borderTopColor: LAWAIH_TOKENS.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  desktopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '28%',
    minWidth: 200,
  },
  desktopMeta: {
    flex: 1,
    marginRight: 8,
  },
  desktopTitle: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  desktopArtist: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  smallIconBtn: {
    padding: 8,
  },
  desktopCenter: {
    flex: 1,
    maxWidth: 560,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 4,
  },
  ctrlBtn: {
    padding: 4,
  },
  playCircle: {
    width: 34,
    height: 34,
    borderRadius: 9999,
    backgroundColor: ENCORE.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 8,
  },
  slider: {
    flex: 1,
    height: 20,
  },
  timeText: {
    color: ENCORE.textSecondary,
    fontSize: 11,
    minWidth: 34,
    fontVariant: ['tabular-nums'],
    ...TABULAR_NUMS_STYLE,
    textAlign: 'center',
  },
  desktopRight: {
    width: '24%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  speedPill: {
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  speedPillText: {
    color: ENCORE.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    ...TABULAR_NUMS_STYLE,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: ENCORE.borderStrong,
  },
  modePillActive: {
    backgroundColor: ENCORE.accentPrimary,
    borderColor: ENCORE.accentPrimary,
  },
  modePillText: {
    color: ENCORE.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
});
