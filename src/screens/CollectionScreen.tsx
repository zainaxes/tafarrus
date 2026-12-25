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
import {
  ENCORE,
  formatCollectionDuration,
  formatTrackDuration,
  getDominantAccent,
  isRtlText,
  slugifyLabel,
} from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { fetchTrackByIdOrSlug, searchTracksPaginated } from '../services/catalogService';
import { encodeSharedPlaylist } from '../services/playlistShare';
import { Track } from '../types/catalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { InlineErrorRetry } from '../components/InlineErrorRetry';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CoverMosaic } from '../components/encore/CoverMosaic';
import { EncoreTrackRow } from '../components/encore/EncoreTrackRow';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { Z_INDEX } from '../theme/zIndex';
import { canDownloadTrack } from '../utils/trackCapabilities';
import { creatorSupabase } from '../services/creatorService';
import {
  ConcurrentBadge,
  LiveCounter,
  ShareSheet,
  TrackCommentsSection,
  useTrackRealtimeCounters,
} from '../components/social';

interface CollectionScreenProps {
  mode: 'collection' | 'playlist' | 'track';
  slugOrId: string;
  startSec?: number;
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

export const CollectionScreen: React.FC<CollectionScreenProps> = ({
  mode,
  slugOrId,
  startSec,
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    catalog,
    isCatalogLoading,
    playback,
    playTrack,
    seekTo,
    togglePlayPause,
    playlists,
    renamePlaylist,
    updatePlaylistMeta,
    deletePlaylist,
    startTrackMix,
    likedTrackIds,
    toggleLike,
    startDownload,
    downloads,
    showToast,
  } = useLawaih();

  const [filterQuery, setFilterQuery] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useTrackRealtimeCounters(mode === 'track' ? slugOrId : null);

  useEffect(() => {
    let active = true;
    creatorSupabase.auth.getSession().then(({ data }) => {
      if (active) setCurrentUserId(data.session?.user?.id ?? null);
    });
    const { data: sub } = creatorSupabase.auth.onAuthStateChange((_ev, s) => {
      if (active) setCurrentUserId(s?.user?.id ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!deleteConfirmOpen || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDeleteConfirmOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmOpen]);
  const [hydratedTrack, setHydratedTrack] = useState<Track | null>(null);
  const [relatedRemoteTracks, setRelatedRemoteTracks] = useState<Track[]>([]);
  const [hydratingTrack, setHydratingTrack] = useState(mode === 'track');

  const allTracks = catalog?.tracks || [];

  const cachedTrackMatch = useMemo(() => {
    if (mode !== 'track') return null;
    const fromAll =
      allTracks.find((t) => t.id === slugOrId) ||
      allTracks.find((t) => slugifyLabel(t.title) === slugOrId.toLowerCase());
    if (fromAll) return fromAll;
    const fromDl = downloads.find((d) => d.trackId === slugOrId);
    return fromDl?.track || null;
  }, [mode, slugOrId, allTracks, downloads]);

  useEffect(() => {
    let active = true;
    if (mode !== 'track' || !slugOrId.trim()) {
      setHydratedTrack(null);
      setRelatedRemoteTracks([]);
      setHydratingTrack(false);
      return;
    }

    const loadTrackAndRelated = async () => {
      if (!cachedTrackMatch) setHydratingTrack(true);
      try {
        const found = cachedTrackMatch || (await fetchTrackByIdOrSlug(slugOrId, catalog));
        if (!active) return;
        if (!cachedTrackMatch) setHydratedTrack(found);
        if (found?.reciter_id) {
          const rel = await searchTracksPaginated({
            reciterId: found.reciter_id,
            limit: 32,
            offset: 0,
            snapshot: catalog,
          }).catch(() => ({ tracks: [], hasMore: false }));
          if (active) setRelatedRemoteTracks(rel.tracks);
        } else if (active) {
          setRelatedRemoteTracks([]);
        }
      } catch {
        if (active) {
          if (!cachedTrackMatch) setHydratedTrack(null);
          setRelatedRemoteTracks([]);
        }
      } finally {
        if (active) setHydratingTrack(false);
      }
    };

    void loadTrackAndRelated();

    return () => {
      active = false;
    };
  }, [mode, slugOrId, cachedTrackMatch, catalog]);

  const resolved = useMemo(() => {
    const tracksById = new Map<string, Track>();
    allTracks.forEach((t) => tracksById.set(t.id, t));
    downloads.forEach((d) => tracksById.set(d.trackId, d.track));
    if (hydratedTrack) tracksById.set(hydratedTrack.id, hydratedTrack);
    relatedRemoteTracks.forEach((t) => tracksById.set(t.id, t));

    if (mode === 'playlist') {
      const pl = playlists.find((p) => p.id === slugOrId);
      if (!pl) return null;
      const items = pl.trackIds
        .map((id) => tracksById.get(id))
        .filter((t): t is Track => Boolean(t));
      return {
        title: pl.name,
        subtitle: `Your Library · ${items.length} ${items.length === 1 ? 'track' : 'tracks'}`,
        tracks: items,
        fromCollectionTracks: [] as Track[],
        moreFromCreatorTracks: [] as Track[],
        collectionTitle: null as string | null,
        creatorName: null as string | null,
        creatorSlug: null as string | null,
        cover: null as string | null,
        useMosaic: true,
        playlistId: pl.id,
        primaryTrack: items[0] || null,
      };
    }

    if (mode === 'track') {
      const target =
        cachedTrackMatch ||
        (hydratedTrack &&
        (hydratedTrack.id === slugOrId ||
          slugifyLabel(hydratedTrack.title) === slugOrId.toLowerCase())
          ? hydratedTrack
          : null);
      if (!target) return null;
      const pool = Array.from(tracksById.values());
      const rawCollection = (target.album_or_collection || '').trim();
      const hasDistinctCollection =
        Boolean(rawCollection) &&
        !/^(single|singles|lawaih|general|unknown)$/i.test(rawCollection);
      const fromCollectionTracks = hasDistinctCollection
        ? pool
            .filter(
              (t) =>
                t.id !== target.id &&
                (t.album_or_collection || '').trim().toLowerCase() === rawCollection.toLowerCase()
            )
            .slice(0, 24)
        : [];
      const fromCollectionIds = new Set(fromCollectionTracks.map((t) => t.id));
      const moreFromCreatorTracks = target.reciter_id
        ? pool
            .filter(
              (t) =>
                t.id !== target.id &&
                t.reciter_id === target.reciter_id &&
                !fromCollectionIds.has(t.id)
            )
            .slice(0, 12)
        : [];
      return {
        title: target.title,
        subtitle: `${target.reciter?.name || 'Taffarus'} · ${
          rawCollection ||
          (target.reciter?.is_verified_sunni === true ? 'Verified Ahl-us-Sunnah' : 'Taffarus')
        }`,
        tracks: [target],
        fromCollectionTracks,
        moreFromCreatorTracks,
        collectionTitle: hasDistinctCollection ? rawCollection : null,
        creatorName: target.reciter?.name || null,
        creatorSlug: target.reciter?.slug || null,
        cover: target.cover_url || target.reciter?.avatar_url || null,
        useMosaic: false,
        playlistId: null as string | null,
        primaryTrack: target,
      };
    }

    // Collection / Series mode
    const clean = slugOrId.toLowerCase();
    const matched = allTracks.filter(
      (t) => slugifyLabel(t.album_or_collection || '') === clean
    );
    const items =
      matched.length > 0
        ? matched
        : allTracks.filter(
            (t) => (t.category?.slug || '').toLowerCase() === clean
          );
    if (items.length === 0) return null;
    const title = items[0].album_or_collection || items[0].category?.name || slugOrId;
    return {
      title,
      subtitle: `${items[0].reciter?.name || 'Taffarus'} · ${items.length} ${items.length === 1 ? 'track' : 'tracks'}`,
      tracks: items,
      fromCollectionTracks: [] as Track[],
      moreFromCreatorTracks: [] as Track[],
      collectionTitle: null as string | null,
      creatorName: null as string | null,
      creatorSlug: null as string | null,
      cover: items[0].cover_url || items[0].reciter?.avatar_url || null,
      useMosaic: false,
      playlistId: null as string | null,
      primaryTrack: items[0],
    };
  }, [mode, slugOrId, allTracks, downloads, playlists, cachedTrackMatch, hydratedTrack, relatedRemoteTracks]);

  const filteredTracks = useMemo(() => {
    if (!resolved) return [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return resolved.tracks;
    return resolved.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.reciter?.name || '').toLowerCase().includes(q) ||
        (t.category?.name || '').toLowerCase().includes(q)
    );
  }, [resolved, filterQuery]);

  const autoplayHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'track' || !resolved?.primaryTrack || Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    const checkAutoplay = (rawTarget?: string) => {
      let rawSearch = window.location.search || '';
      if (rawTarget && rawTarget.includes('?')) {
        rawSearch = rawTarget.slice(rawTarget.indexOf('?'));
      }
      const params = new URLSearchParams(rawSearch);
      if (params.get('autoplay') !== '1') return;

      const track = resolved.primaryTrack;
      if (!track) return;
      const key = `${track.id}:${params.get('t') || ''}`;
      if (autoplayHandledRef.current === key) return;
      autoplayHandledRef.current = key;

      const tParam = Number(params.get('t'));
      const effectiveStartSec =
        Number.isFinite(tParam) && tParam > 0
          ? tParam
          : startSec && startSec > 0
            ? startSec
            : 0;

      const curParams = new URLSearchParams(window.location.search || '');
      if (curParams.has('autoplay')) {
        curParams.delete('autoplay');
        const cleanSearch = curParams.toString();
        const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
        try {
          window.history.replaceState(window.history.state, '', cleanUrl);
        } catch {
          // ignore
        }
      }

      const startMs = effectiveStartSec > 0 ? Math.round(effectiveStartSec * 1000) : 0;
      playTrack(track, [track], startMs);
    };

    checkAutoplay();
    const onDeepLink = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.startsWith('/track/')) {
        autoplayHandledRef.current = null;
        checkAutoplay(detail);
      }
    };
    window.addEventListener('taffarus:deeplink', onDeepLink);
    return () => {
      window.removeEventListener('taffarus:deeplink', onDeepLink);
    };
  }, [mode, resolved?.primaryTrack, startSec, playTrack]);

  if (!resolved) {
    if (hydratingTrack || isCatalogLoading) {
      if (Platform.OS === 'web') {
        return (
          <div style={{ minHeight: '100%', backgroundColor: ENCORE.bgBase, padding: isDesktop ? 24 : 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, marginBottom: 28 }}>
              <div className="encore-skeleton" style={{ width: isDesktop ? 192 : 120, height: isDesktop ? 192 : 120, borderRadius: 4 }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="encore-skeleton" style={{ width: 120, height: 14, borderRadius: 2 }} />
                <div className="encore-skeleton" style={{ width: '60%', height: 34, borderRadius: 2 }} />
                <div className="encore-skeleton" style={{ width: '35%', height: 14, borderRadius: 2 }} />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="encore-skeleton" style={{ height: 56, borderRadius: 2 }} />
              ))}
            </div>
          </div>
        );
      }
      return (
        <View style={[styles.nativeContainer, { padding: 24 }]}>
          <Text style={{ color: ENCORE.textSecondary }}>Loading...</Text>
        </View>
      );
    }

    if (Platform.OS === 'web') {
      return (
        <div
          style={{
            minHeight: '100%',
            backgroundColor: ENCORE.bgBase,
            padding: 32,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 16,
          }}
        >
          <h1 style={{ margin: 0, color: ENCORE.textPrimary, fontSize: 28, fontWeight: 600 }}>
            {mode === 'track' ? 'Recording unavailable' : 'Collection unavailable'}
          </h1>
          <p style={{ margin: 0, color: ENCORE.textSecondary, fontSize: 16, lineHeight: 1.6 }}>
            This link may be out of date. Search for another title or return home.
          </p>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => onNavigate('/search')}
              style={{ minHeight: 40, padding: '0 20px', borderRadius: 2, border: 0,
                background: ENCORE.accentPrimary, color: ENCORE.accentOnPrimary, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              Search
            </button>
            <button type="button" onClick={() => onNavigate('/')}
              style={{ minHeight: 40, padding: '0 4px', border: 0, background: 'transparent', color: ENCORE.textSecondary, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>
              Home
            </button>
          </div>
        </div>
      );
    }

    return (
      <View style={[styles.nativeContainer, { padding: 24 }]}>
        <Text style={{ color: ENCORE.textSecondary }}>Collection not found.</Text>
      </View>
    );
  }

  const accent = getDominantAccent(resolved.title);
  const totalSec = resolved.tracks.reduce((sum, t) => sum + (t.duration_sec || 0), 0);
  const isPlayingHere =
    playback.isPlaying &&
    resolved.tracks.some((t) => t.id === playback.currentTrack?.id);

  const primaryLiked = resolved.primaryTrack
    ? likedTrackIds.includes(resolved.primaryTrack.id)
    : false;

  const handlePlayAll = () => {
    if (filteredTracks.length === 0) return;
    if (isPlayingHere) {
      togglePlayPause();
    } else {
      const startMs = mode === 'track' && startSec && startSec > 0 ? startSec * 1000 : 0;
      playTrack(filteredTracks[0], filteredTracks, startMs);
    }
  };

  const handleSharePlaylist = async () => {
    if (!resolved.playlistId || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const pl = playlists.find((p) => p.id === resolved.playlistId);
    if (!pl) return;
    if (pl.trackIds.length === 0) {
      showToast('Add at least one track before sharing');
      return;
    }
    const { encoded } = encodeSharedPlaylist(pl);
    const shareUrl = `${window.location.origin}/?playlist=${encoded}`;
    if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
      try {
        await (navigator as any).share({
          title: `${pl.name} — Taffarus Playlist`,
          text: `Listen to "${pl.name}" free on Taffarus`,
          url: shareUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      showToast('Shareable playlist link copied');
    }
  };

  const handleShareTrackOrCollection = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const targetUrl = resolved.primaryTrack
      ? `${window.location.origin}/track/${encodeURIComponent(resolved.primaryTrack.id)}`
      : window.location.href;
    if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function' && !isDesktop) {
      try {
        await (navigator as any).share({
          title: `${resolved.title} — Taffarus`,
          url: targetUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(targetUrl).catch(() => {});
      showToast(mode === 'track' ? 'Track link copied' : 'Collection link copied');
    }
  };

  const handleDownloadAll = async () => {
    const candidates = filteredTracks.filter((t) => canDownloadTrack(t)).slice(0, 10);
    if (candidates.length === 0) {
      showToast('Live radio streams cannot be downloaded offline');
      return;
    }
    showToast(
      `Saving ${candidates.length} ${candidates.length === 1 ? 'track' : 'tracks'} offline...`
    );
    for (const t of candidates) {
      await startDownload(t, 'audio_64k').catch(() => {});
    }
    showToast(
      `Saved ${candidates.length} ${candidates.length === 1 ? 'track' : 'tracks'} for offline listening`
    );
  };

  if (Platform.OS === 'web') {
    return (
      <div style={{ minHeight: '100%', backgroundColor: ENCORE.bgBase }}>
        {/* 280px Hero */}
        <div
          style={{
            minHeight: isDesktop ? 280 : 220,
            padding: isDesktop ? '40px 24px 24px' : '20px 16px 18px',
            background: `linear-gradient(180deg, rgba(${accent.rgb}, 0.5) 0%, ${LAWAIH_TOKENS.bgBase} 100%)`,
            display: 'flex',
            flexDirection: isDesktop ? 'row' : 'column',
            alignItems: isDesktop ? 'flex-end' : 'flex-start',
            gap: isDesktop ? 24 : 14,
          }}
        >
          <div
            style={{
              borderRadius: 4,
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {resolved.useMosaic ? (
              <CoverMosaic
                tracks={resolved.tracks}
                title={resolved.title}
                size={isDesktop ? 232 : 148}
                borderRadius={4}
              />
            ) : (
              <SmartArtwork
                uri={resolved.cover}
                title={resolved.title}
                subtitle={resolved.subtitle}
                size={isDesktop ? 232 : 148}
                borderRadius={4}
              />
            )}
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            {editingName && resolved.playlistId ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await renamePlaylist(resolved.playlistId!, draftName);
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingName(false);
                  }
                }}
                style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
              >
                <input aria-label="Collection name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                  style={{
                    backgroundColor: 'transparent',
                    color: ENCORE.textPrimary,
                    border: 'none',
                    borderRadius: 0,
                    padding: '6px 0',
                    fontSize: 24,
                    fontWeight: 600,
                    maxWidth: 420,
                  }}
                />
                <button
                  type="submit"
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 2,
                    backgroundColor: ENCORE.accentGreen,
                    color: LAWAIH_TOKENS.accentOnPrimary,
                    border: 'none',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  style={{
                    height: 36,
                    padding: '0 8px',
                    borderRadius: 0,
                    backgroundColor: 'transparent',
                    color: ENCORE.textSecondary,
                    border: 'none',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <h1
                dir="auto"
                style={{
                  margin: 0,
                  color: ENCORE.textPrimary,
                  fontSize: isDesktop ? 'clamp(32px, 4.5vw, 40px)' : 24,
                  fontWeight: 600,
                  letterSpacing: -1,
                  lineHeight: isRtlText(resolved.title) ? 1.5 : 1.08,
                }}
              >
                {resolved.title}
              </h1>
            )}

            <div
              style={{
                marginTop: 12,
                color: LAWAIH_TOKENS.textSecondary,
                fontSize: 14,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {resolved.subtitle}
              {mode === 'track' && resolved.primaryTrack
                ? resolved.primaryTrack.is_live_stream
                  ? ' · LIVE'
                  : resolved.primaryTrack.duration_sec > 0
                  ? ` · ${formatTrackDuration(resolved.primaryTrack.duration_sec)}`
                  : ''
                : totalSec > 0
                ? ` · ${formatCollectionDuration(resolved.tracks.length, totalSec).split(' · ')[1] || ''}`
                : ''}
              {mode === 'track' && startSec && startSec > 0
                ? ` · Starts at ${formatTrackDuration(startSec)}`
                : ''}
            </div>
          </div>
        </div>

        {/* Action Row + In-list Search */}
        <div
          style={{
            padding: isDesktop ? '16px 24px' : '12px 16px',
            display: 'flex',
            flexWrap: isDesktop ? 'nowrap' : 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 }}>
            <button
              type="button"
              aria-label={isPlayingHere ? 'Pause' : 'Play'}
              aria-disabled={resolved.tracks.length === 0}
              disabled={resolved.tracks.length === 0}
              onClick={resolved.tracks.length === 0 ? undefined : handlePlayAll}
              className={resolved.tracks.length === 0 ? undefined : 'encore-play-white'}
              style={{
                width: 44,
                height: 44,
                borderRadius: 2,
                backgroundColor: ENCORE.accentGreen,
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: resolved.tracks.length === 0 ? 0.4 : 1,
                cursor: resolved.tracks.length === 0 ? 'not-allowed' : 'pointer',
                flexShrink: 0,
              }}
            >
              <Ionicons
                name={isPlayingHere ? 'pause' : 'play'}
                size={24}
                color={LAWAIH_TOKENS.bgVoid}
                style={isPlayingHere ? undefined : { marginLeft: 4 }}
              />
            </button>

            {resolved.primaryTrack ? (
              <button
                type="button"
                aria-label="Save to Liked"
                onClick={() => toggleLike(resolved.primaryTrack!.id)}
                className="encore-icon-hover"
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 8,
                  cursor: 'pointer',
                  color: primaryLiked ? ENCORE.accentGreen : ENCORE.textSecondary,
                  display: 'flex',
                }}
              >
                <Ionicons
                  name={primaryLiked ? 'heart' : 'heart-outline'}
                  size={28}
                  color={primaryLiked ? ENCORE.accentGreen : 'currentColor'}
                />
              </button>
            ) : null}

            <button
              type="button"
              aria-label="Download all"
              aria-disabled={resolved.tracks.length === 0}
              disabled={resolved.tracks.length === 0}
              title="Save Offline"
              onClick={resolved.tracks.length === 0 ? undefined : handleDownloadAll}
              className="encore-icon-hover"
              style={{
                background: 'transparent',
                border: 'none',
                padding: 8,
                opacity: resolved.tracks.length === 0 ? 0.4 : 1,
                cursor: resolved.tracks.length === 0 ? 'not-allowed' : 'pointer',
                color: ENCORE.textSecondary,
                display: 'flex',
              }}
            >
              <Ionicons name="arrow-down-circle-outline" size={28} color="currentColor" />
            </button>

            {!resolved.playlistId ? (
              <button
                type="button"
                aria-label="Share"
                title="Share"
                onClick={handleShareTrackOrCollection}
                style={{
                  height: 32,
                  padding: '0 4px',
                  borderRadius: 0,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: ENCORE.textSecondary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Ionicons aria-hidden={true} name="share-outline" size={14} color="currentColor" />
                <span>Share</span>
              </button>
            ) : null}

            {resolved.primaryTrack ? (
              <button
                type="button"
                onClick={() => startTrackMix(resolved.primaryTrack!)}
                style={{
                  height: 32,
                  padding: '0 4px',
                  borderRadius: 0,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: ENCORE.textSecondary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Ionicons aria-hidden={true} name="radio-outline" size={14} color="currentColor" />
                <span>Start mix</span>
              </button>
            ) : null}

            {resolved.playlistId ? (
              <>
                {(() => {
                  const activePl = playlists.find((p) => p.id === resolved.playlistId);
                  const isPublic = activePl?.visibility === 'public';
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        updatePlaylistMeta(resolved.playlistId!, {
                          visibility: isPublic ? 'private' : 'public',
                        })
                      }
                      style={{
                        height: 32,
                        padding: '0 4px',
                        borderRadius: 0,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: ENCORE.textSecondary,
                        fontSize: 13,
                        fontWeight: 500,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Ionicons aria-hidden={true}
                        name={isPublic ? 'globe-outline' : 'lock-closed-outline'}
                        size={14}
                        color="currentColor"
                      />
                      <span>{isPublic ? 'Public' : 'Private'}</span>
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={handleSharePlaylist}
                  style={{
                    height: 32,
                    padding: '0 4px',
                    borderRadius: 0,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Ionicons aria-hidden={true} name="share-outline" size={14} color="currentColor" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(resolved.title);
                    setEditingName(true);
                  }}
                  style={{
                    height: 32,
                    padding: '0 4px',
                    borderRadius: 0,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  style={{
                    height: 32,
                    padding: '0 4px',
                    borderRadius: 0,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Delete playlist
                </button>
              </>
            ) : null}
          </div>

          {mode !== 'track' && resolved.tracks.length > 0 ? (
            <div
              style={{
                height: 34,
                borderRadius: 0,
                backgroundColor: 'transparent',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: isDesktop ? 210 : '100%',
                flexShrink: 0,
              }}
            >
              <Ionicons name="search" size={15} color={ENCORE.textSecondary} />
              <input aria-label="Filter tracks"
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter tracks"
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: 'transparent',
                  border: 'none',
                  color: ENCORE.textPrimary,
                  fontSize: isDesktop ? 13 : 16,
                }}
              />
            </div>
          ) : null}
        </div>

        {/* Sticky Table Header + Rows */}
        <div style={{ padding: isDesktop ? '0 24px 48px' : '0 16px 144px' }}>
          {filteredTracks.length > 0 && isDesktop ? (
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: Z_INDEX.STICKY_SUBHEADER,
                backgroundColor: ENCORE.bgBase,
                height: 36,
                padding: '0 16px',
                marginBottom: 8,
                display: 'grid',
                gridTemplateColumns: '32px minmax(0, 1.8fr) minmax(0, 1fr) 128px',
                alignItems: 'center',
                gap: 12,
                color: ENCORE.textSecondary,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: 0.6,
                textTransform: 'uppercase',
              }}
            >
              <span style={{ textAlign: 'center' }}>#</span>
              <span>Title</span>
              <span>Category</span>
              <div style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: 36 }}>
                <Ionicons name="time-outline" size={15} color={ENCORE.textSecondary} />
              </div>
            </div>
          ) : null}

          {filteredTracks.length === 0 ? (
            resolved.tracks.length === 0 ? (
              <div
                style={{
                  padding: '44px 0',
                  borderRadius: 0,
                  backgroundColor: 'transparent',
                  border: 'none',
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 12,
                }}
              >
                <div style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: 600 }}>
                  {mode === 'playlist' ? 'No tracks in this playlist yet' : 'No tracks available'}
                </div>
                <div style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14, maxWidth: 380 }}>
                  Save a recitation, bayan or Naat to start this list.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => onNavigate('/explore')}
                    style={{
                      height: 36,
                      padding: '0 18px',
                      borderRadius: 2,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.accentPrimary,
                      color: LAWAIH_TOKENS.accentOnPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Browse Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/search?focus=1')}
                    style={{
                      height: 36,
                      padding: '0 4px',
                      borderRadius: 0,
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textSecondary,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {mode === 'playlist' ? 'Add tracks' : 'Search Catalog'}
                  </button>
                </div>
              </div>
            ) : (
              <InlineErrorRetry
                variant="filtered-empty"
                title="No tracks match your filter"
                message="Try clearing the filter text to see all tracks in this collection."
                onClearFilters={() => setFilterQuery('')}
              />
            )
          ) : (
            filteredTracks.map((track, idx) => (
              <EncoreTrackRow
                key={track.id}
                track={track}
                index={idx}
                queue={filteredTracks}
                showCategory={isDesktop}
                compact={!isDesktop}
                onScholarPress={(s) => onNavigate(`/scholar/${encodeURIComponent(s)}`)}
                onTrackLinkPress={(t) => onNavigate(`/track/${encodeURIComponent(t.id)}`)}
                onOpenMenu={onOpenMenu}
              />
            ))
          )}

          {mode === 'track' && resolved.primaryTrack ? (
            <section
              data-testid="track-detail-social-section"
              style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  padding: '6px 0',
                  borderRadius: 0,
                  backgroundColor: 'transparent',
                  border: 'none',
                }}
              >
                <ConcurrentBadge
                  trackId={resolved.primaryTrack.id}
                  joinPresence={playback.currentTrack?.id === resolved.primaryTrack.id && playback.isPlaying}
                />
                <LiveCounter trackId={resolved.primaryTrack.id} metric="views" suffix="views" />
                <span style={{ color: ENCORE.textSubdued, fontSize: 12 }}>·</span>
                <LiveCounter trackId={resolved.primaryTrack.id} metric="likes" suffix="likes" />
                <span style={{ color: ENCORE.textSubdued, fontSize: 12 }}>·</span>
                <LiveCounter trackId={resolved.primaryTrack.id} metric="shares" suffix="shares" />
                <button
                  type="button"
                  onClick={() => setShareSheetOpen(true)}
                  style={{
                    marginLeft: 'auto',
                    height: 32,
                    padding: '0 4px',
                    borderRadius: 0,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: ENCORE.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Ionicons name="share-social-outline" size={14} color="currentColor" />
                  <span>Share</span>
                </button>
              </div>

              <TrackCommentsSection
                trackId={resolved.primaryTrack.id}
                currentUserId={currentUserId}
                onSeekToSecond={(sec) => {
                  if (playback.currentTrack?.id === resolved.primaryTrack?.id) {
                    seekTo(sec * 1000);
                  } else {
                    playTrack(resolved.primaryTrack!, filteredTracks);
                    window.setTimeout(() => seekTo(sec * 1000), 350);
                  }
                }}
              />

              <ShareSheet
                visible={shareSheetOpen}
                trackId={resolved.primaryTrack.id}
                trackTitle={resolved.primaryTrack.title}
                creatorName={resolved.primaryTrack.reciter?.name || 'Taffarus'}
                currentSeconds={
                  playback.currentTrack?.id === resolved.primaryTrack.id
                    ? Math.floor((playback.positionMillis || 0) / 1000)
                    : 0
                }
                trafficSource="direct"
                onClose={() => setShareSheetOpen(false)}
              />
            </section>
          ) : null}

          {mode === 'track' && resolved.collectionTitle && resolved.fromCollectionTracks.length > 0 ? (
            <section style={{ marginTop: 32 }}>
              <h2
                dir="auto"
                style={{
                  margin: '0 0 12px',
                  color: LAWAIH_TOKENS.textHeading,
                  fontSize: 20,
                  fontWeight: 600,
                  unicodeBidi: 'plaintext',
                }}
              >
                From &ldquo;{resolved.collectionTitle}&rdquo;
              </h2>
              {resolved.fromCollectionTracks.map((t, idx) => (
                <EncoreTrackRow
                  key={t.id}
                  track={t}
                  index={idx}
                  queue={[resolved.primaryTrack!, ...resolved.fromCollectionTracks]}
                  showCategory={isDesktop}
                  compact={!isDesktop}
                  onScholarPress={(s) => onNavigate(`/scholar/${encodeURIComponent(s)}`)}
                  onTrackLinkPress={(tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)}
                  onOpenMenu={onOpenMenu}
                />
              ))}
            </section>
          ) : null}

          {mode === 'track' && resolved.creatorName && resolved.moreFromCreatorTracks.length > 0 ? (
            <section style={{ marginTop: 32 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <h2
                  dir="auto"
                  style={{
                    margin: 0,
                    color: LAWAIH_TOKENS.textHeading,
                    fontSize: 20,
                    fontWeight: 600,
                    unicodeBidi: 'plaintext',
                  }}
                >
                  More from {resolved.creatorName}
                </h2>
                {resolved.creatorSlug ? (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(`/scholar/${encodeURIComponent(resolved.creatorSlug!)}`)
                    }
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: LAWAIH_TOKENS.textSubdued,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    View profile
                  </button>
                ) : null}
              </div>
              {resolved.moreFromCreatorTracks.map((t, idx) => (
                <EncoreTrackRow
                  key={t.id}
                  track={t}
                  index={idx}
                  queue={[resolved.primaryTrack!, ...resolved.moreFromCreatorTracks]}
                  showCategory={isDesktop}
                  compact={!isDesktop}
                  onScholarPress={(s) => onNavigate(`/scholar/${encodeURIComponent(s)}`)}
                  onTrackLinkPress={(tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)}
                  onOpenMenu={onOpenMenu}
                />
              ))}
            </section>
          ) : null}
        </div>

        <ConfirmDialog
          open={Boolean(deleteConfirmOpen && mode === 'playlist' && resolved.playlistId)}
          title="Delete playlist?"
          description={`Delete '${resolved.title}'? This cannot be undone.`}
          confirmLabel="Delete playlist"
          cancelLabel="Cancel"
          destructive
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={async () => {
            const pid = resolved.playlistId!;
            setDeleteConfirmOpen(false);
            await deletePlaylist(pid);
            showToast(`Deleted "${resolved.title}"`);
            onNavigate('/library');
          }}
        />
      </div>
    );
  }

  return (
    <ScrollView style={styles.nativeContainer} contentContainerStyle={{ paddingBottom: 140 }}>
      <View style={[styles.nativeHero, { backgroundColor: accent.hex }]}>
        <Text style={styles.nativeTitle}>{resolved.title}</Text>
        <Text style={styles.nativeSub}>{resolved.subtitle}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isPlayingHere ? 'Pause' : 'Play'}
          style={styles.nativePlay}
          onPress={handlePlayAll}
        >
          <Ionicons name={isPlayingHere ? 'pause' : 'play'} size={22} color={LAWAIH_TOKENS.accentOnPrimary} />
        </TouchableOpacity>
      </View>
      <View style={{ padding: 12 }}>
        {filteredTracks.map((t, idx) => (
          <EncoreTrackRow
            key={t.id}
            track={t}
            index={idx}
            queue={filteredTracks}
            onOpenMenu={onOpenMenu}
          />
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  nativeHero: {
    padding: 20,
    gap: 8,
  },
  nativeTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '600',
  },
  nativeSub: {
    color: LAWAIH_TOKENS.textSecondary,
    fontSize: 13,
  },
  nativePlay: {
    marginTop: 8,
    width: 44,
    height: 44,
    borderRadius: 2,
    backgroundColor: ENCORE.accentGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
