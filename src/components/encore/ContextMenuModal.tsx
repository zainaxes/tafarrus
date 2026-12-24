import React, { useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TABULAR_NUMS_STYLE, Z_INDEX, formatPosition, slugifyLabel } from '../../constants/encoreTheme';
import { useLawaih } from '../../context/LawaihContext';
import {
  playbackProgressStore,
  usePlaybackPositionSeconds,
} from '../../store/playbackProgressStore';
import { Track } from '../../types/catalog';
import { SmartArtwork } from '../SmartArtwork';
import { getScholarRoleLabel, resolveScholarRole } from '../../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import { StatsForNerdsModal } from '../StatsForNerdsModal';
import { canDownloadTrack } from '../../utils/trackCapabilities';
import { adhanAudioGuard } from '../../features/audio/AdhanAudioGuard';
import {
  resolveCreatorIdentity,
  useBlockedCreators,
} from '../../features/moderation/BlockedCreatorsStore';

export interface ContextMenuModalProps {
  track: Track | null;
  coords?: { x: number; y: number } | null;
  source?: 'row' | 'player';
  onClose: () => void;
  onNavigate: (path: string) => void;
  onToggleQueue?: () => void;
  onOpenFullPlayer?: () => void;
  onOpenCarMode?: () => void;
  onOpenConnect?: () => void;
  onOpenStatsForNerds?: (track: Track) => void;
}

const SLEEP_OPTIONS: { label: string; value: number | 'end_of_track' | null }[] = [
  { label: 'Off', value: null },
  { label: '10m', value: 10 },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '45m', value: 45 },
  { label: '60m', value: 60 },
  { label: 'End', value: 'end_of_track' },
];

export const ContextMenuModal: React.FC<ContextMenuModalProps> = ({
  track,
  coords,
  source = 'row',
  onClose,
  onNavigate,
  onToggleQueue,
  onOpenFullPlayer,
  onOpenCarMode,
  onOpenConnect,
  onOpenStatsForNerds,
}) => {
  const [statsTrack, setStatsTrack] = useState<Track | null>(null);
  const {
    playback,
    likedTrackIds,
    toggleLike,
    isCollectionItemSaved,
    toggleSaveCollectionItem,
    addToQueue,
    playNextInQueue,
    removeTrackFromQueueById,
    startTrackMix,
    openSaveToPlaylist,
    openDownloadSheet,
    openReportModal,
    setVolume,
    toggleMute,
    setSleepTimer,
    setLoopPointA,
    setLoopPointB,
    clearABLoop,
    downloads,
    showToast,
  } = useLawaih();

  const { width, height } = useWindowDimensions();
  const isDesktop = width >= 768;
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [sleepExpanded, setSleepExpanded] = useState(false);
  const [abExpanded, setAbExpanded] = useState(false);
  const [includeTimestamp, setIncludeTimestamp] = useState(false);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [autoPauseAdhan, setAutoPauseAdhan] = useState<boolean>(() => adhanAudioGuard.isEnabled());
  const [confirmBlock, setConfirmBlock] = useState(false);
  const { isCreatorBlocked, blockCreator, unblockCreator } = useBlockedCreators();

  useEffect(() => {
    setSleepExpanded(false);
    setAbExpanded(false);
    setIncludeTimestamp(false);
    setConfirmBlock(false);
  }, [track?.id]);

  useEffect(() => {
    const endsAt = playback.sleepTimerEndsAt;
    if (!track || !endsAt) {
      setSleepRemainingSec(null);
      return;
    }
    const update = () => {
      setSleepRemainingSec(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [track, playback.sleepTimerEndsAt]);

  useEffect(() => {
    if (!track || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, onClose]);

  const currentPosSec = usePlaybackPositionSeconds();

  if ((!track && !statsTrack) || Platform.OS !== 'web') return null;

  if (!track && statsTrack) {
    return (
      <StatsForNerdsModal
        track={statsTrack}
        onClose={() => setStatsTrack(null)}
      />
    );
  }

  if (!track) return null;

  const isLiked = likedTrackIds.includes(track.id);
  const isDownloaded = downloads.some((d) => d.trackId === track.id);
  const isCurrentTrack = playback.currentTrack?.id === track.id;
  const isInUpcomingQueue = playback.queue.some(
    (q, idx) => q.id === track.id && idx !== playback.queueIndex
  );
  const showPlayerTools = source === 'player' || isCurrentTrack;

  const categoryTag = track.category?.slug || track.category_slug;
  const creatorRole = resolveScholarRole(
    track.reciter,
    categoryTag ? [categoryTag] : null
  );
  const creatorRoleLabel = getScholarRoleLabel(creatorRole);
  const hasAlbumRelease =
    Boolean(track.album_or_collection) &&
    !/^(single|singles|lawaih|general|unknown)$/i.test(track.album_or_collection.trim());

  const hasActiveSleep = Boolean(playback.sleepTimerEndsAt || playback.sleepTimerEndOfTrack);
  const hasActiveAB = playback.abLoop.aMillis !== null || playback.abLoop.bMillis !== null;

  const menuW = 286;
  const estMenuH = showPlayerTools ? 520 : 420;
  let left = coords ? coords.x - menuW + 24 : width / 2 - menuW / 2;
  let top = coords ? coords.y + 8 : height / 2 - estMenuH / 2;
  if (source === 'player' && coords) {
    // Open cleanly upward above bottom player bar
    top = Math.max(16, coords.y - estMenuH - 12);
    left = Math.min(width - menuW - 12, Math.max(12, coords.x - menuW + 32));
  } else {
    if (left + menuW > width - 12) left = width - menuW - 12;
    if (left < 12) left = 12;
    if (top + estMenuH > height - 16) top = Math.max(16, height - estMenuH - 16);
  }

  const handleShare = () => {
    const baseUrl = `${window.location.origin}/track/${encodeURIComponent(track.id)}`;
    const sec = Math.floor((playbackProgressStore.getSnapshot().positionMillis || 0) / 1000);
    const url = includeTimestamp && isCurrentTrack && sec > 0 ? `${baseUrl}?t=${sec}` : baseUrl;
    if (navigator.share && !isDesktop) {
      navigator.share({ title: track.title, url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
      showToast(
        includeTimestamp && isCurrentTrack && sec > 0
          ? `Copied link at ${formatPosition(sec)}`
          : 'Track link copied'
      );
    }
    onClose();
  };

  const handleEmbed = () => {
    const trackUrl = `https://taffarus.com/track/${encodeURIComponent(track.id)}`;
    const embedUrl = `https://taffarus.com/embed/track/${encodeURIComponent(track.id)}`;
    const safeTitle = String(track.title || 'Taffarus Track').replace(/"/g, '&quot;');
    const snippet = `<iframe src="${embedUrl}" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write" loading="lazy" title="${safeTitle} — Taffarus"></iframe>\n<p><a href="${trackUrl}" target="_blank" rel="noopener">Listen on Taffarus</a></p>`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(snippet).catch(() => {});
      showToast('Embed snippet copied');
    }
    onClose();
  };

  const renderRow = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    options?: { active?: boolean; rightBadge?: string; accent?: boolean }
  ) => (
    <button
      key={label}
      type="button"
      onClick={onPress}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 12px',
        borderRadius: 6,
        border: 'none',
        backgroundColor: 'transparent',
        color: options?.accent ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textPrimary,
        fontSize: 14,
        fontWeight: 500,
        cursor: 'pointer',
        textAlign: 'left',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = LAWAIH_TOKENS.bgCharcoal;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      <Ionicons
        name={icon}
        size={17}
        color={options?.active || options?.accent ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textSecondary}
        aria-hidden={true}
      />
      <span
        style={{
          flex: 1,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </span>
      {options?.rightBadge ? (
        <span
          style={{
            ...TABULAR_NUMS_STYLE,
            fontSize: 11,
            fontWeight: 600,
            color: LAWAIH_TOKENS.accentPrimaryHover,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            padding: '2px 8px',
            borderRadius: 9999,
          }}
        >
          {options.rightBadge}
        </span>
      ) : null}
    </button>
  );

  const divider = (
    <div
      style={{
        height: 8,
      }}
    />
  );

  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.POPOVER_MENU,
        backgroundColor: isDesktop ? 'transparent' : LAWAIH_TOKENS.bgOverlay,
        display: isDesktop ? 'block' : 'flex',
        alignItems: isDesktop ? undefined : 'flex-end',
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Actions for ${track.title}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: isDesktop ? 'fixed' : 'relative',
          left: isDesktop ? left : undefined,
          top: isDesktop ? top : undefined,
          width: isDesktop ? menuW : '100%',
          maxHeight: isDesktop ? 'min(80vh, 600px)' : '82vh',
          overflowY: 'auto',
          backgroundColor: LAWAIH_TOKENS.bgFlyout,
          border: 'none',
          borderRadius: isDesktop ? 14 : '16px 16px 0 0',
          boxShadow: LAWAIH_TOKENS.shadowLg,
          padding: isDesktop ? 8 : '12px 12px 24px',
        }}
      >
        {/* Track Mini Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px 12px',
            marginBottom: 4,
          }}
        >
          <div style={{ width: 38, height: 38, borderRadius: 4, overflow: 'hidden', flexShrink: 0 }}>
            <SmartArtwork
              uri={track.cover_url || track.reciter?.avatar_url}
              title={track.title}
              subtitle={track.reciter?.name}
              categoryHint={track.category?.slug || track.category_slug}
              size={38}
              borderRadius={4}
            />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              dir="auto"
              style={{
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {track.title}
            </div>
            <div
              style={{
                color: LAWAIH_TOKENS.textSubdued,
                fontSize: 12,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {track.reciter?.name || 'Taffarus'}
            </div>
          </div>
        </div>

        {/* Radio & Queue Actions */}
        {renderRow('radio-outline', 'Start mix', () => {
          onClose();
          startTrackMix(track);
        }, { accent: true })}
        {renderRow('play-skip-forward-outline', 'Play next', () => {
          playNextInQueue(track);
          onClose();
        })}
        {renderRow('list-outline', 'Add to queue', () => {
          addToQueue(track);
          onClose();
        })}
        {isInUpcomingQueue
          ? renderRow('remove-circle-outline', 'Remove from queue', () => {
              removeTrackFromQueueById(track.id);
              onClose();
            })
          : null}

        {divider}

        {/* Library & Offline Actions */}
        {renderRow(
          isLiked ? 'heart' : 'heart-outline',
          isLiked ? 'Remove from library' : 'Add to library',
          () => {
            const wasLiked = isLiked;
            const targetId = track.id;
            toggleLike(targetId);
            if (wasLiked) {
              showToast('Removed from library', {
                actionLabel: 'Undo',
                onAction: () => toggleLike(targetId),
              });
            }
            onClose();
          },
          { active: isLiked }
        )}
        {renderRow(
          isCollectionItemSaved('save_for_later', 'track', track.id)
            ? 'bookmark'
            : 'bookmark-outline',
          isCollectionItemSaved('save_for_later', 'track', track.id)
            ? 'Saved for later'
            : 'Save for later',
          () => {
            toggleSaveCollectionItem('save_for_later', 'track', track.id, {
              title: track.title,
              subtitle: track.reciter?.name,
              cover_url: track.cover_url,
            });
            onClose();
          },
          { active: isCollectionItemSaved('save_for_later', 'track', track.id) }
        )}
        {renderRow('add-circle-outline', 'Save to playlist', () => {
          onClose();
          openSaveToPlaylist(track);
        })}
        {canDownloadTrack(track)
          ? renderRow(
              isDownloaded ? 'checkmark-circle' : 'download-outline',
              isDownloaded ? 'Saved for offline' : 'Download',
              () => {
                onClose();
                openDownloadSheet(track);
              },
              { active: isDownloaded }
            )
          : null}

        {/* Secondary Player Tools (Sleep Timer, A-B Loop, Queue, Car Mode, Connect) */}
        {showPlayerTools ? (
          <>
            {divider}
            {renderRow(
              'moon-outline',
              'Sleep timer',
              () => setSleepExpanded((v) => !v),
              {
                active: hasActiveSleep,
                rightBadge: playback.sleepTimerEndOfTrack
                  ? 'End'
                  : sleepRemainingSec !== null
                  ? formatPosition(sleepRemainingSec)
                  : undefined,
              }
            )}
            {sleepExpanded ? (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '8px 12px 12px',
                }}
              >
                {SLEEP_OPTIONS.map((opt) => {
                  const isSelected =
                    (opt.value === null && !hasActiveSleep) ||
                    (opt.value === 'end_of_track' && playback.sleepTimerEndOfTrack);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        setSleepTimer(opt.value);
                        showToast(
                          opt.value === null
                            ? 'Sleep timer off'
                            : opt.value === 'end_of_track'
                            ? 'Pausing at end of track'
                            : `Sleep timer set for ${opt.value} min`
                        );
                        setSleepExpanded(false);
                      }}
                      style={{
                        padding: '4px 12px',
                        borderRadius: 9999,
                        border: `1px solid ${isSelected ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: isSelected ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgSurface,
                        color: isSelected ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textSecondary,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {!track.is_live_stream ? (
              <>
                {renderRow(
                  'repeat-outline',
                  'A–B loop',
                  () => setAbExpanded((v) => !v),
                  {
                    active: hasActiveAB,
                    rightBadge: hasActiveAB
                      ? `${playback.abLoop.aMillis !== null ? formatPosition(Math.floor(playback.abLoop.aMillis / 1000)) : 'A'}–${
                          playback.abLoop.bMillis !== null ? formatPosition(Math.floor(playback.abLoop.bMillis / 1000)) : 'B'
                        }`
                      : undefined,
                  }
                )}
                {abExpanded ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px 12px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setLoopPointA();
                        showToast(`Loop point A set at ${formatPosition(Math.floor(playbackProgressStore.getSnapshot().positionMillis / 1000))}`);
                      }}
                      style={{
                        flex: 1,
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: playback.abLoop.aMillis !== null ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgSurface,
                        color: playback.abLoop.aMillis !== null ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Set A
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoopPointB();
                        showToast(`Loop point B set at ${formatPosition(Math.floor(playbackProgressStore.getSnapshot().positionMillis / 1000))}`);
                      }}
                      style={{
                        flex: 1,
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: playback.abLoop.bMillis !== null ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgSurface,
                        color: playback.abLoop.bMillis !== null ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Set B
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearABLoop();
                        showToast('A–B loop cleared');
                      }}
                      style={{
                        padding: '4px 12px',
                        borderRadius: 6,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        color: LAWAIH_TOKENS.textSubdued,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Clear
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}

            {onToggleQueue
              ? (() => {
                  const upNextCount = Math.max(
                    0,
                    playback.queue.length - (playback.queueIndex >= 0 ? playback.queueIndex + 1 : 0)
                  );
                  return renderRow('layers-outline', `Queue (${upNextCount})`, () => {
                    onClose();
                    onToggleQueue();
                  });
                })()
              : null}

            {/* Compact Inline Volume Control — Mobile / Tablet (< 1024px) only; desktop has persistent bar slider */}
            {width < 1024 ? (() => {
              const effVol = playback.isMuted ? 0 : playback.volume;
              const pct = Math.round(effVol * 100);
              const volIcon: keyof typeof Ionicons.glyphMap =
                pct === 0
                  ? 'volume-mute-outline'
                  : pct < 50
                  ? 'volume-low-outline'
                  : 'volume-medium-outline';
              return (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                  }}
                >
                  <button
                    type="button"
                    aria-label={playback.isMuted ? 'Unmute' : 'Mute'}
                    onClick={toggleMute}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: LAWAIH_TOKENS.textSubdued,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Ionicons name={volIcon} size={17} color="currentColor" aria-hidden={true} />
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={100}
                    value={pct}
                    onChange={(e) => setVolume(Number(e.target.value) / 100)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      accentColor: LAWAIH_TOKENS.accentPrimary,
                      cursor: 'pointer',
                      height: 4,
                    }}
                  />
                  <span
                    style={{
                      ...TABULAR_NUMS_STYLE,
                      minWidth: 32,
                      textAlign: 'right',
                      color: LAWAIH_TOKENS.textSubdued,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {pct}%
                  </span>
                </div>
              );
            })() : null}

            {renderRow(
              autoPauseAdhan ? 'volume-mute-outline' : 'notifications-off-outline',
              'Auto-pause on Adhan',
              () => {
                const next = !autoPauseAdhan;
                adhanAudioGuard.setEnabled(next);
                setAutoPauseAdhan(next);
                showToast(next ? 'Will pause smoothly on Adhan' : 'Auto-pause on Adhan off');
              },
              {
                active: autoPauseAdhan,
                rightBadge: autoPauseAdhan ? 'On' : 'Off',
              }
            )}

            {onOpenFullPlayer
              ? renderRow('expand-outline', 'Expand full player', () => {
                  onClose();
                  onOpenFullPlayer();
                })
              : null}
            {onOpenCarMode
              ? renderRow('car-outline', 'Car mode', () => {
                  onClose();
                  onOpenCarMode();
                })
              : null}
            {onOpenConnect
              ? renderRow('hardware-chip-outline', 'Taffarus Connect & quality', () => {
                  onClose();
                  onOpenConnect();
                })
              : null}
          </>
        ) : null}

        {divider}

        {/* Entity Navigation */}
        {track.reciter?.slug || track.reciter?.name
          ? renderRow('person-outline', `Go to ${creatorRoleLabel}`, () => {
              const slug = track.reciter?.slug || slugifyLabel(track.reciter?.name || 'scholar');
              onClose();
              onNavigate(`/scholar/${encodeURIComponent(slug)}`);
            })
          : null}
        {hasAlbumRelease
          ? renderRow(
              'albums-outline',
              `Go to ${
                (track.category?.slug || track.category_slug) === 'bayans' ? 'series' : 'album'
              }`,
              () => {
                const relSlug = slugifyLabel(
                  `${track.reciter?.slug || track.reciter?.name || ''}-${track.album_or_collection}`
                ).slice(0, 96);
                onClose();
                onNavigate(`/release/${encodeURIComponent(relSlug)}`);
              }
            )
          : null}

        {divider}

        {/* Share (with optional timestamp toggle), Embed & Report */}
        <div style={{ padding: '2px 0' }}>
          {renderRow('share-social-outline', 'Share', handleShare)}
          {renderRow('code-slash-outline', 'Embed', handleEmbed)}
          {isCurrentTrack && currentPosSec > 1 && !track.is_live_stream ? (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '4px 12px 8px 40px',
                color: LAWAIH_TOKENS.textSubdued,
                fontSize: 12,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={includeTimestamp}
                onChange={(e) => setIncludeTimestamp(e.target.checked)}
                style={{ accentColor: LAWAIH_TOKENS.accentPrimary, cursor: 'pointer' }}
              />
              <span style={TABULAR_NUMS_STYLE}>
                Include timestamp ({formatPosition(currentPosSec)})
              </span>
            </label>
          ) : null}
        </div>
        {renderRow('analytics-outline', 'Playback details', () => {
          const target = track;
          onClose();
          if (onOpenStatsForNerds) {
            onOpenStatsForNerds(target);
          } else {
            setStatsTrack(target);
          }
        })}
        {(() => {
          const creator = resolveCreatorIdentity(track);
          if (!creator) return null;
          const alreadyBlocked = isCreatorBlocked(creator.id, creator.aliases);
          if (alreadyBlocked) {
            return renderRow('checkmark-circle-outline', `Unblock ${creator.displayName}`, () => {
              void unblockCreator(creator.id);
              showToast(`Unblocked ${creator.displayName}`);
              onClose();
            });
          }
          if (confirmBlock) {
            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  margin: '4px 4px',
                }}
              >
                <span style={{ fontSize: 12, color: LAWAIH_TOKENS.stateDanger, fontWeight: 600 }}>
                  Hide {creator.displayName}?
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setConfirmBlock(false)}
                    style={{
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textSecondary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '4px 6px',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-block-creator-btn"
                    onClick={() => {
                      void blockCreator(creator);
                      showToast(`Blocked ${creator.displayName}`);
                      onClose();
                    }}
                    style={{
                      border: 'none',
                      borderRadius: 9999,
                      backgroundColor: LAWAIH_TOKENS.stateDanger,
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '4px 10px',
                    }}
                  >
                    Block
                  </button>
                </div>
              </div>
            );
          }
          return renderRow('ban-outline', `Block ${creator.displayName}`, () => {
            setConfirmBlock(true);
          });
        })()}
        {renderRow('flag-outline', 'Report', () => {
          onClose();
          openReportModal(track);
        })}
      </div>
      {statsTrack ? (
        <StatsForNerdsModal
          track={statsTrack}
          onClose={() => setStatsTrack(null)}
        />
      ) : null}
    </div>
  );
};
