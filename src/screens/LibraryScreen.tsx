import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { Track } from '../types/catalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { CoverMosaic } from '../components/encore/CoverMosaic';
import { EncoreCard } from '../components/encore/EncoreCard';
import { EncoreTrackRow } from '../components/encore/EncoreTrackRow';
import { MigrationImporter } from '../components/MigrationImporter';
import { RestoreBackupModal } from '../components/RestoreBackupModal';
import { cleanTrackTitle } from '../services/artworkResolver';
import { getCanonicalScholarAvatar, normalizeBookTitle } from '../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { formatMinimalProfileName, formatMinimalTitle } from '../utils/minimalDisplay';

export type CompanionRoute = 'salah' | 'tasbih' | 'hijri';

interface LibraryScreenProps {
  initialTab?: 'all' | 'offline';
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

type LibraryFilter = 'all' | 'liked' | 'playlists' | 'scholars' | 'offline';

function formatBytesMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  initialTab = 'all',
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    catalog,
    likedTracks,
    playlists,
    createPlaylist,
    followedScholarIds,
    downloads,
    deleteDownload,
    offlineBooks,
    deleteBookDownload,
    playTrack,
    exportBackupJson,
    showToast,
  } = useLawaih();

  const [filter, setFilter] = useState<LibraryFilter>(
    initialTab === 'offline' ? 'offline' : 'all'
  );
  const [migrationOpen, setMigrationOpen] = useState<boolean>(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState<boolean>(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [storageEstimate, setStorageEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const deleteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    setFilter(initialTab === 'offline' ? 'offline' : 'all');
  }, [initialTab]);

  const tracksById = useMemo(() => {
    const map = new Map<string, Track>();
    (catalog?.tracks || []).forEach((t) => map.set(t.id, t));
    downloads.forEach((d) => map.set(d.trackId, d.track));
    return map;
  }, [catalog, downloads]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return;
    }
    let active = true;
    navigator.storage
      .estimate()
      .then((est) => {
        if (!active) return;
        const usage = typeof est.usage === 'number' ? est.usage : 0;
        const quota = typeof est.quota === 'number' ? est.quota : 0;
        setStorageEstimate({ usage, quota });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [downloads.length, offlineBooks.length]);

  useEffect(() => {
    return () => {
      deleteTimersRef.current.forEach((timer, trackId) => {
        clearTimeout(timer);
        deleteDownload(trackId).catch(() => {});
      });
      deleteTimersRef.current.clear();
    };
  }, [deleteDownload]);

  const visibleDownloads = useMemo(() => {
    const hidden = new Set(pendingDeleteIds);
    return downloads
      .filter((d) => !hidden.has(d.trackId))
      .map((d) => ({
        ...d,
        track: {
          ...d.track,
          title: cleanTrackTitle(d.track.title, 'Untitled Recitation'),
        },
      }));
  }, [downloads, pendingDeleteIds]);

  const handleRequestRemoveDownload = (trackId: string, title: string, fileSizeBytes = 0) => {
    const existingTimer = deleteTimersRef.current.get(trackId);
    if (existingTimer) clearTimeout(existingTimer);

    setPendingDeleteIds((prev) => (prev.includes(trackId) ? prev : [...prev, trackId]));

    const timer = setTimeout(() => {
      deleteTimersRef.current.delete(trackId);
      setPendingDeleteIds((prev) => prev.filter((id) => id !== trackId));
      deleteDownload(trackId).catch(() => {});
    }, 5000);

    deleteTimersRef.current.set(trackId, timer);

    const reclaimedNote = fileSizeBytes > 0 ? ` · Reclaimed ${formatBytesMB(fileSizeBytes)}` : '';
    showToast(`Removed "${cleanTrackTitle(title)}"${reclaimedNote}`, {
      actionLabel: 'Undo',
      durationMs: 5000,
      onAction: () => {
        const pending = deleteTimersRef.current.get(trackId);
        if (pending) {
          clearTimeout(pending);
          deleteTimersRef.current.delete(trackId);
        }
        setPendingDeleteIds((prev) => prev.filter((id) => id !== trackId));
        showToast('Offline track restored');
      },
    });
  };

  const followedScholars = useMemo(() => {
    const set = new Set(followedScholarIds);
    return (catalog?.reciters || []).filter((r) => set.has(r.id));
  }, [catalog, followedScholarIds]);

  const totalOfflineBytes = useMemo(() => {
    const audioBytes = visibleDownloads.reduce((s, d) => s + (d.fileSizeBytes || 0), 0);
    const bookBytes = offlineBooks.reduce((s, b) => s + (b.fileSizeBytes || 0), 0);
    return audioBytes + bookBytes;
  }, [visibleDownloads, offlineBooks]);

  const handleCreatePlaylist = async () => {
    const pl = await createPlaylist(`My Playlist #${playlists.length + 1}`);
    onNavigate(`/playlist/${encodeURIComponent(pl.id)}`);
  };

  const handleExportBackup = async () => {
    try {
      const json = await exportBackupJson();
      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `lawaih-library-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Library backup downloaded');
      }
    } catch {
      showToast('Could not export library backup');
    }
  };

  if (Platform.OS === 'web') {
    return (
      <div
        style={{
          minHeight: '100%',
          backgroundColor: ENCORE.bgBase,
          padding: isDesktop ? '24px 24px 48px' : '16px 16px 144px',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        {/* Header — single-line title + 2 primary actions + overflow menu */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                color: ENCORE.textPrimary,
                fontSize: isDesktop ? 32 : 24,
                fontWeight: 600,
                letterSpacing: -0.6,
                whiteSpace: 'nowrap',
              }}
            >
              {filter === 'offline' ? 'Offline downloads' : 'Your library'}
            </h1>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => setMigrationOpen(true)}
              title="Import playlists or favorite reciters from Spotify or YouTube"
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: ENCORE.bgElevated,
                color: ENCORE.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <Ionicons name="swap-horizontal" size={14} color={ENCORE.textSecondary} aria-hidden={true} />
              <span>Import</span>
            </button>

            <button
              type="button"
              onClick={handleCreatePlaylist}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentPrimary,
                color: ENCORE.accentOnPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <Ionicons name="add" size={18} color="currentColor" aria-hidden={true} />
              <span>New playlist</span>
            </button>

            <button
              type="button"
              aria-label="More library actions"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((v) => !v)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 9999,
                border: `1px solid ${ENCORE.borderSubtle}`,
                backgroundColor: moreMenuOpen ? LAWAIH_TOKENS.bgCharcoal : ENCORE.bgElevated,
                color: ENCORE.textPrimary,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={ENCORE.textPrimary} aria-hidden={true} />
            </button>

            {moreMenuOpen ? (
              <>
                <div
                  onClick={() => setMoreMenuOpen(false)}
                  style={{ position: 'fixed', inset: 0, zIndex: Z_INDEX.DRAWER_BACKDROP }}
                />
                <div
                  role="menu"
                  style={{
                    position: 'absolute',
                    top: 44,
                    right: 0,
                    minWidth: 210,
                    backgroundColor: ENCORE.bgCharcoal,
                    borderRadius: ENCORE.radiusCard,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    boxShadow: ENCORE.shadowLg,
                    padding: 4,
                    zIndex: Z_INDEX.POPOVER_MENU,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {(
                    [
                      {
                        label: 'Export library backup',
                        icon: 'download-outline' as const,
                        action: () => handleExportBackup(),
                      },
                      {
                        label: 'Restore backup JSON',
                        icon: 'cloud-upload-outline' as const,
                        action: () => setRestoreModalOpen(true),
                      },
                      {
                        label: 'Live Halqah',
                        icon: 'radio-outline' as const,
                        action: () => onNavigate('/halqah'),
                      },
                      {
                        label: 'Taffarus Blend',
                        icon: 'people-outline' as const,
                        action: () => onNavigate('/blend'),
                      },
                      {
                        label: 'Reflection Recap',
                        icon: 'sparkles-outline' as const,
                        action: () => onNavigate('/recap'),
                      },
                      {
                        label: 'Creator Studio',
                        icon: 'mic-outline' as const,
                        action: () => onNavigate('/studio'),
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      className="encore-sidebar-row"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        item.action();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: 'none',
                        background: 'transparent',
                        color: ENCORE.textPrimary,
                        fontSize: 13,
                        fontWeight: 500,
                        cursor: 'pointer',
                        textAlign: 'start',
                      }}
                    >
                      <Ionicons name={item.icon} size={16} color={ENCORE.textSecondary} aria-hidden={true} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Filter Chips */}
        <div
          className="encore-no-scrollbar"
          style={{ display: 'flex', gap: 8, overflowX: 'auto' }}
        >
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'liked', label: `Tracks (${likedTracks.length})` },
              { key: 'playlists', label: `Playlists (${playlists.length})` },
              { key: 'scholars', label: `Following (${followedScholars.length})` },
              {
                key: 'offline',
                label: `Downloads (${downloads.length + offlineBooks.length})`,
              },
            ] as Array<{ key: LibraryFilter; label: string }>
          ).map((chip) => {
            const active = filter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilter(chip.key)}
                style={{
                  height: 32,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: active ? ENCORE.accentPrimary : ENCORE.bgChip,
                  color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Playlists Section */}
        {(filter === 'all' || filter === 'playlists') && playlists.length > 0 ? (
          <section>
            <h2
              style={{
                margin: '0 0 12px',
                color: ENCORE.textPrimary,
                fontSize: 20,
                fontWeight: 600,
              }}
            >
              Playlists
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop
                  ? 'repeat(auto-fill, minmax(184px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              {playlists.map((pl) => {
                const plTracks = pl.trackIds
                  .map((id) => tracksById.get(id))
                  .filter((t): t is Track => Boolean(t));
                return (
                  <div
                    key={pl.id}
                    className="encore-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => onNavigate(`/playlist/${encodeURIComponent(pl.id)}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigate(`/playlist/${encodeURIComponent(pl.id)}`);
                      }
                    }}
                    style={{
                      padding: 12,
                      borderRadius: 6,
                      backgroundColor: ENCORE.bgCardSolid,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <CoverMosaic
                      tracks={plTracks}
                      title={pl.name}
                      size={isDesktop ? 160 : 124}
                      borderRadius={6}
                    />
                    <div>
                      <div
                        style={{
                          color: ENCORE.textPrimary,
                          fontSize: 16,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {pl.name}
                      </div>
                      <div
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 13,
                          marginTop: 2,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        Playlist · {pl.trackIds.length} {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Liked Reflections */}
        {filter === 'all' || filter === 'liked' ? (
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <h2
                style={{
                  margin: 0,
                  color: ENCORE.textPrimary,
                  fontSize: 20,
                  fontWeight: 600,
                }}
              >
                Liked reflections
              </h2>
              {likedTracks.length > 0 ? (
                <button
                  type="button"
                  onClick={() => playTrack(likedTracks[0], likedTracks)}
                  style={{
                    height: 32,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Play all
                </button>
              ) : null}
            </div>
            {likedTracks.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  borderRadius: 8,
                  backgroundColor: ENCORE.bgCardSolid,
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                }}
              >
                Tap the heart icon on any Quran recitation, bayan, or naat to save it here.
              </div>
            ) : (
              likedTracks.map((track, idx) => (
                <EncoreTrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={likedTracks}
                  showCategory={isDesktop}
                  compact={!isDesktop}
                  onScholarPress={(s) => onNavigate(`/scholar/${encodeURIComponent(s)}`)}
                  onTrackLinkPress={(t) => onNavigate(`/track/${encodeURIComponent(t.id)}`)}
                  onOpenMenu={onOpenMenu}
                />
              ))
            )}
          </section>
        ) : null}

        {/* Followed Scholars */}
        {(filter === 'all' || filter === 'scholars') && followedScholars.length > 0 ? (
          <section>
            <h2
              style={{
                margin: '0 0 12px',
                color: ENCORE.textPrimary,
                fontSize: 20,
                fontWeight: 600,
              }}
            >
              Followed scholars
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop
                  ? 'repeat(auto-fill, minmax(184px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              {followedScholars.map((rec) => (
                <EncoreCard
                  key={rec.id}
                  seedId={rec.id}
                  variant="scholar"
                  shape="circle"
                  title={rec.name}
                  subtitle="Scholar"
                  imageUri={getCanonicalScholarAvatar(rec)}
                  compact={!isDesktop}
                  onPress={() => onNavigate(`/scholar/${encodeURIComponent(rec.slug)}`)}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Offline Downloads Manager */}
        {filter === 'offline' || filter === 'all' ? (
          <section>
            <div style={{ marginBottom: 16 }}>
              <h2
                style={{
                  margin: '0 0 8px',
                  color: ENCORE.textPrimary,
                  fontSize: 20,
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                Offline storage ({formatBytesMB(totalOfflineBytes)})
              </h2>
              {(() => {
                const usedBytes = Math.max(totalOfflineBytes, storageEstimate?.usage || 0);
                const quotaBytes = Math.max(
                  512 * 1024 * 1024,
                  storageEstimate?.quota || 0,
                  usedBytes * 2
                );
                const pct =
                  totalOfflineBytes > 0
                    ? Math.min(100, Math.max(3, (totalOfflineBytes / quotaBytes) * 100))
                    : storageEstimate?.usage
                    ? Math.min(100, Math.max(2, (storageEstimate.usage / quotaBytes) * 100))
                    : 0;
                return (
                  <div style={{ maxWidth: 420 }}>
                    <div
                      role="progressbar"
                      aria-label="Offline storage usage"
                      aria-valuenow={Math.round(pct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      style={{
                        width: '100%',
                        height: 6,
                        borderRadius: 9999,
                        backgroundColor: ENCORE.bgCharcoal,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 9999,
                          backgroundColor: ENCORE.accentPrimary,
                          transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
                        }}
                      />
                    </div>
                    <div
                      data-testid="library-storage-summary"
                      style={{
                        color: ENCORE.textSecondary,
                        fontSize: 12,
                        marginTop: 4,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      This app: {formatBytesMB(totalOfflineBytes)}
                      {storageEstimate?.quota && storageEstimate.quota > 0
                        ? ` · Browser storage: ${formatBytesMB(storageEstimate.usage)} / ${formatBytesMB(
                            storageEstimate.quota
                          )} (${formatBytesMB(Math.max(0, storageEstimate.quota - storageEstimate.usage))} free)`
                        : ' · Browser remaining capacity unknown'}
                    </div>
                  </div>
                );
              })()}
            </div>

            {visibleDownloads.length === 0 && offlineBooks.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  borderRadius: 8,
                  backgroundColor: ENCORE.bgCardSolid,
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                }}
              >
                No offline audio or PDF books saved yet. Tap the download icon on any track or book for offline access.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {visibleDownloads.map((dl) => (
                  <div
                    key={dl.trackId}
                    className="encore-track-row"
                    onClick={() => playTrack(dl.track, visibleDownloads.map((d) => d.track))}
                    style={{
                      height: 60,
                      padding: '0 12px',
                      borderRadius: 6,
                      backgroundColor: ENCORE.bgCardSolid,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <SmartArtwork
                      uri={dl.track.cover_url}
                      title={dl.track.title}
                      subtitle={dl.track.reciter?.name}
                      variant="track"
                      seedId={dl.track.id}
                      scholarAvatarUri={dl.track.reciter?.avatar_url}
                      size={44}
                      borderRadius={4}
                    />
                    <div style={{ flex: 1, minWidth: 0, textAlign: 'start' }}>
                      <button
                        type="button"
                        aria-label={`Play ${dl.track.title}`}
                        title={dl.track.title}
                        onClick={(e) => {
                          e.stopPropagation();
                          playTrack(dl.track, visibleDownloads.map((d) => d.track));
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
                          color: ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          textAlign: 'start',
                          unicodeBidi: 'plaintext',
                        }}
                      >
                        {formatMinimalTitle(dl.track.title, dl.track.reciter?.name, 42)}
                      </button>
                      <div
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          textAlign: 'start',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatMinimalProfileName(dl.track.reciter?.name || 'Audio', 24)} · {formatBytesMB(dl.fileSizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove offline track"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRequestRemoveDownload(dl.trackId, dl.track.title, dl.fileSizeBytes);
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color={ENCORE.textSecondary} aria-hidden={true} />
                    </button>
                  </div>
                ))}

                {offlineBooks.map((ob) => (
                  <div
                    key={ob.bookId}
                    className="encore-track-row"
                    onClick={() => onNavigate(`/book/${encodeURIComponent(ob.bookId)}`)}
                    style={{
                      height: 60,
                      padding: '0 12px',
                      borderRadius: 6,
                      backgroundColor: ENCORE.bgCardSolid,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <SmartArtwork
                      uri={ob.book.cover_url}
                      title={normalizeBookTitle(ob.book.title)}
                      subtitle={ob.book.author?.name}
                      subject={ob.book.category}
                      variant="book"
                      seedId={ob.book.id}
                      size={40}
                      height={50}
                      borderRadius={4}
                    />
                    <div style={{ flex: 1, minWidth: 0, textAlign: 'start' }}>
                      <button
                        type="button"
                        aria-label={`Open ${normalizeBookTitle(ob.book.title)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate(`/book/${encodeURIComponent(ob.bookId)}`);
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
                          color: ENCORE.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          textAlign: 'start',
                          unicodeBidi: 'plaintext',
                        }}
                      >
                        {normalizeBookTitle(ob.book.title)}
                      </button>
                      <div
                        style={{
                          color: ENCORE.textSecondary,
                          fontSize: 12,
                          textAlign: 'start',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        Offline PDF · {formatBytesMB(ob.fileSizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove offline book"
                      onClick={(e) => {
                        e.stopPropagation();
                        const freed = formatBytesMB(ob.fileSizeBytes);
                        deleteBookDownload(ob.bookId);
                        showToast(
                          `Removed "${normalizeBookTitle(ob.book.title)}" · Reclaimed ${freed}`
                        );
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color={ENCORE.textSecondary} aria-hidden={true} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* Companion Tools Quick Row (Mobile & Desktop) */}
        <section>
          <h2
            style={{
              margin: '0 0 12px',
              color: ENCORE.textPrimary,
              fontSize: 20,
              fontWeight: 600,
            }}
          >
            Companion tools
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isDesktop
                ? 'repeat(3, minmax(0, 1fr))'
                : 'repeat(1, minmax(0, 1fr))',
              gap: 12,
            }}
          >
            {(
              [
                {
                  path: '/tools/salah',
                  title: 'Salah & Qibla',
                  sub: 'Prayer times & Qibla direction',
                },
                {
                  path: '/tools/tasbih',
                  title: 'Digital tasbih',
                  sub: 'Daily zikr counter',
                },
                {
                  path: '/tools/hijri',
                  title: 'Hijri calendar',
                  sub: 'Islamic months & dates',
                },
              ]
            ).map((tool) => (
              <button
                key={tool.path}
                type="button"
                onClick={() => onNavigate(tool.path)}
                className="encore-card"
                style={{
                  padding: 16,
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: ENCORE.bgCardSolid,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  justifyContent: 'center',
                  gap: 2,
                  cursor: 'pointer',
                  textAlign: 'start',
                }}
              >
                <div style={{ color: ENCORE.textPrimary, fontSize: 16, fontWeight: 600 }}>
                  {tool.title}
                </div>
                <div style={{ color: ENCORE.textSecondary, fontSize: 13 }}>
                  {tool.sub}
                </div>
              </button>
            ))}
          </div>
        </section>

        <RestoreBackupModal
          visible={restoreModalOpen}
          onClose={() => setRestoreModalOpen(false)}
        />
        <MigrationImporter
          visible={migrationOpen}
          onClose={() => setMigrationOpen(false)}
          onComplete={({ playlistId }) => {
            setMigrationOpen(false);
            if (playlistId) {
              onNavigate(`/playlist/${encodeURIComponent(playlistId)}`);
            }
          }}
        />
      </div>
    );
  }

  return (
    <ScrollView
      style={styles.nativeContainer}
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 140 }}
    >
      <Text style={styles.nativeTitle}>Your library</Text>
      {likedTracks.map((t, idx) => (
        <EncoreTrackRow
          key={t.id}
          track={t}
          index={idx}
          queue={likedTracks}
          onOpenMenu={onOpenMenu}
        />
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  nativeTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
});
