import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { Track } from '../types/catalog';
import { SmartArtwork } from './SmartArtwork';
import { formatDuration } from '../utils/formatDuration';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { canDownloadTrack } from '../utils/trackCapabilities';
import {
  resolveCreatorIdentity,
  useBlockedCreators,
} from '../features/moderation/BlockedCreatorsStore';

export { formatDuration };

interface TrackRowProps {
  track: Track;
  index?: number;
  queue?: Track[];
  onPress?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  queue,
  onPress,
}) => {
  const {
    playback,
    playTrack,
    downloads,
    downloadProgress,
    openDownloadSheet,
    likedTrackIds,
    toggleLike,
    playlists,
    addTrackToPlaylist,
    createPlaylist,
    addToQueue,
    openReportModal,
  } = useLawaih();

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const { isCreatorBlocked, blockCreator, unblockCreator } = useBlockedCreators();

  const isActive = playback.currentTrack?.id === track.id;
  const isDownloaded = downloads.some((d) => d.trackId === track.id);
  const progress = downloadProgress[track.id];
  const isLiked = likedTrackIds.includes(track.id);
  const hasVideo = Boolean(track.video_480p_url || track.video_720p_url);

  const handlePlay = () => {
    if (onPress) {
      onPress();
    } else {
      playTrack(track, queue || [track]);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.row, isActive && styles.rowActive]}
        onPress={handlePlay}
        activeOpacity={0.7}
      >
        {typeof index === 'number' ? (
          <Text style={[styles.indexText, isActive && styles.activeText]}>
            {isActive && playback.isPlaying ? '▶' : index + 1}
          </Text>
        ) : null}

        <SmartArtwork
          uri={track.cover_url}
          title={track.title}
          subtitle={track.reciter?.name}
          size={48}
          borderRadius={6}
          style={{ marginEnd: 12 }}
        />

        <View style={styles.meta}>
          <Text
            style={[styles.title, isActive && styles.activeText]}
            numberOfLines={1}
          >
            {track.title}
          </Text>
          <View style={styles.subRow}>
            {isDownloaded ? (
              <Ionicons
                name="arrow-down-circle"
                size={14}
                color={ENCORE.stateSuccess}
                style={{ marginEnd: 4 }}
              />
            ) : null}
            {hasVideo ? (
              <View style={styles.videoPill}>
                <Text style={styles.videoPillText}>VIDEO</Text>
              </View>
            ) : null}
            <Text style={styles.artist} numberOfLines={1}>
              {track.reciter?.name || 'Taffarus'} ·{' '}
              <Text style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(track.duration_sec)}</Text>
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            onPress={() => toggleLike(track.id)}
            style={styles.iconBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={isLiked ? 'Remove from liked' : 'Like track'}
          >
            <Ionicons
              name={isLiked ? 'heart' : 'heart-outline'}
              size={20}
              color={isLiked ? ENCORE.accentPrimary : ENCORE.textSubdued}
            />
          </TouchableOpacity>

          {canDownloadTrack(track) ? (
            <TouchableOpacity
              onPress={() => openDownloadSheet(track)}
              style={styles.iconBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={isDownloaded ? 'Manage offline download' : 'Download track'}
            >
              {typeof progress === 'number' ? (
                <ActivityIndicator size="small" color={ENCORE.accentPrimary} />
              ) : (
                <Ionicons
                  name={
                    isDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'
                  }
                  size={21}
                  color={isDownloaded ? ENCORE.stateSuccess : ENCORE.textSubdued}
                />
              )}
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            onPress={() => setMenuOpen(true)}
            style={styles.iconBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="More track options"
          >
            <Ionicons
              name="ellipsis-vertical"
              size={18}
              color={ENCORE.textSubdued}
            />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={styles.menuBackdrop}
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            style={styles.menuCard}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={styles.menuTitle} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.menuSub} numberOfLines={1}>
              {track.reciter?.name || 'Taffarus'}
            </Text>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                addToQueue(track);
                setMenuOpen(false);
              }}
            >
              <Ionicons name="list-outline" size={20} color={ENCORE.textPrimary} />
              <Text style={styles.menuItemText}>Add to queue</Text>
            </TouchableOpacity>

            {canDownloadTrack(track) ? (
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setMenuOpen(false);
                  openDownloadSheet(track);
                }}
              >
                <Ionicons
                  name="arrow-down-circle-outline"
                  size={20}
                  color={ENCORE.textPrimary}
                />
                <Text style={styles.menuItemText}>Download / quality</Text>
              </TouchableOpacity>
            ) : null}

            {playlists.slice(0, 4).map((pl) => (
              <TouchableOpacity
                key={pl.id}
                style={styles.menuItem}
                onPress={async () => {
                  await addTrackToPlaylist(pl.id, track.id);
                  setMenuOpen(false);
                }}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={20}
                  color={ENCORE.textPrimary}
                />
                <Text style={styles.menuItemText}>
                  Add to "{pl.name}"
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={styles.menuItem}
              onPress={async () => {
                await createPlaylist(track.album_or_collection || 'Saved Reflections', track.id);
                setMenuOpen(false);
              }}
            >
              <Ionicons
                name="albums-outline"
                size={20}
                color={ENCORE.textPrimary}
              />
              <Text style={styles.menuItemText}>
                Save to new playlist
              </Text>
            </TouchableOpacity>

            {(() => {
              const creator = resolveCreatorIdentity(track);
              if (!creator) return null;
              const blocked = isCreatorBlocked(creator.id, creator.aliases);
              if (blocked) {
                return (
                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      void unblockCreator(creator.id);
                      setConfirmBlock(false);
                      setMenuOpen(false);
                    }}
                  >
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={20}
                      color={ENCORE.accentPrimary}
                    />
                    <Text style={styles.menuItemText}>
                      Unblock {creator.displayName}
                    </Text>
                  </TouchableOpacity>
                );
              }
              if (confirmBlock) {
                return (
                  <View style={[styles.menuItem, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                    <Text style={[styles.menuItemText, { color: ENCORE.stateDanger, fontSize: 13 }]}>
                      Block {creator.displayName}?
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <TouchableOpacity onPress={() => setConfirmBlock(false)}>
                        <Text style={{ color: ENCORE.textSecondary, fontSize: 13, fontWeight: '600' }}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          void blockCreator(creator);
                          setConfirmBlock(false);
                          setMenuOpen(false);
                        }}
                      >
                        <Text style={{ color: ENCORE.stateDanger, fontSize: 13, fontWeight: '700' }}>
                          Block
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }
              return (
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => setConfirmBlock(true)}
                >
                  <Ionicons
                    name="ban-outline"
                    size={20}
                    color={ENCORE.stateDanger}
                  />
                  <Text style={[styles.menuItemText, { color: ENCORE.stateDanger }]}>
                    Block {creator.displayName}
                  </Text>
                </TouchableOpacity>
              );
            })()}

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                setConfirmBlock(false);
                setMenuOpen(false);
                openReportModal(track);
              }}
            >
              <Ionicons
                name="flag-outline"
                size={20}
                color={ENCORE.textSecondary}
              />
              <Text style={styles.menuItemText}>
                Report / rights takedown
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  rowActive: {
    backgroundColor: ENCORE.bgSurface,
  },
  indexText: {
    width: 24,
    color: ENCORE.textSubdued,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginEnd: 8,
    ...TABULAR_NUMS_STYLE,
  },
  meta: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  activeText: {
    color: ENCORE.accentPrimary,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  videoPill: {
    backgroundColor: ENCORE.bgCharcoal,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginEnd: 8,
  },
  videoPillText: {
    color: ENCORE.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  artist: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginStart: 8,
  },
  iconBtn: {
    padding: 8,
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: ENCORE.bgOverlay,
    justifyContent: 'center',
    padding: 20,
  },
  menuCard: {
    backgroundColor: LAWAIH_TOKENS.bgFlyout,
    borderRadius: 12,
    padding: 16,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  menuTitle: {
    color: ENCORE.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  menuSub: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    marginTop: 2,
    marginBottom: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  menuItemText: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});
