import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Track } from '../../types/catalog';
import { LAWAIH_TOKENS, TABULAR_NUMS_STYLE } from '../../theme/tokens';
import { useLawaih } from '../../context/LawaihContext';
import { formatDuration } from '../../utils/formatDuration';
import { getUiTextAlign, getUiTextDir, isRtlText } from '../../constants/encoreTheme';
import { SmartArtwork } from '../SmartArtwork';
import { EqualizerBars } from './EqualizerBars';
import { SolarIcon } from '../icons/SolarIcons';
import { formatMinimalProfileName, formatMinimalTitle, ONE_LINE_STYLE } from '../../utils/minimalDisplay';

interface TrendingNowShelfProps {
  tracks: Track[];
  loading?: boolean;
  currentTrackId?: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

function formatPlaysLabel(playCount?: number | null): string | null {
  const n = Number(playCount);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M plays`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, '')}K plays`;
  return `${Math.round(n)} plays`;
}

export const TrendingNowShelf: React.FC<TrendingNowShelfProps> = ({
  tracks,
  loading = false,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const { playTrack } = useLawaih();
  const isMobile = width < 768;
  const shelfRef = React.useRef<HTMLElement>(null);
  const [cols, setCols] = useState(1);
  const hasShelf = loading || tracks.length > 0;
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf || isMobile) {
      setCols(1);
      return;
    }
    // Both the library and Now Playing panels can resize without a window resize.
    const measure = () => {
      const available = shelf.clientWidth;
      setCols(available >= 1000 ? 3 : available >= 656 ? 2 : 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(shelf);
    return () => observer.disconnect();
  }, [hasShelf, isMobile]);
  const rows = 4;
  const perPage = cols * rows;
  const uiDir = getUiTextDir();
  const uiAlign = getUiTextAlign();

  const [page, setPage] = useState(0);

  const pages = useMemo(() => {
    const out: Track[][] = [];
    for (let i = 0; i < tracks.length; i += perPage) {
      out.push(tracks.slice(i, i + perPage));
    }
    return out;
  }, [tracks, perPage]);

  const totalPages = pages.length;

  useEffect(() => {
    if (page >= totalPages && totalPages > 0) {
      setPage(0);
    }
  }, [page, totalPages]);

  const visibleTracks = pages[page] || [];

  const renderRow = (track: Track, idx: number) => {
    const isActive = currentTrackId === track.id;
    const isActivePlaying = isActive && isPlaying;
    const shortTitle = formatMinimalTitle(track.title, track.reciter?.name, 42);
    const creatorName = formatMinimalProfileName(track.reciter?.name || 'Taffarus', 26) || 'Taffarus';
    const playsOrDur =
      formatPlaysLabel(track.play_count) ||
      (track.duration_sec > 0 ? formatDuration(track.duration_sec, false) : null);
    const rtl = isRtlText(shortTitle);

    return (
      <div
        key={track.id}
        className="lawaih-trending-row"
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenMenu(track, { x: e.clientX, y: e.clientY });
        }}
        style={{
          height: 64,
          padding: '4px 8px',
          borderRadius: 6,
          display: 'flex',
          alignItems: 'center',
          cursor: 'pointer',
          boxSizing: 'border-box',
          minWidth: 0,
          backgroundColor: isActive ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
          transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1)',
        }}
      >
        <button
          type="button"
          aria-label={`${isActivePlaying ? 'Pause' : 'Play'} ${track.title}`}
          onClick={() => onPlayTrack(track, tracks)}
          style={{
            display: 'flex', alignItems: 'center', flex: 1, minWidth: 0,
            padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
          }}
        >
          <span
            style={{
              position: 'relative',
              width: 48,
              height: 48,
              borderRadius: 6,
              overflow: 'hidden',
              flexShrink: 0,
              backgroundColor: LAWAIH_TOKENS.bgSurface,
            }}
          >
            <SmartArtwork
              uri={track.cover_url}
              scholarAvatarUri={track.reciter?.avatar_url}
              seedId={track.id}
              variant="track"
              title={track.title}
              subtitle={creatorName}
              categoryHint={track.category?.slug || track.category_slug}
              size={48}
              borderRadius={6}
            />
            <span
              className="lawaih-trending-scrim"
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: 'rgba(0, 0, 0, 0.58)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: isActive ? 1 : 0,
                transition: 'opacity 120ms cubic-bezier(0.2, 0, 0, 1)',
                zIndex: 2,
              }}
            >
              {isActivePlaying ? (
                <EqualizerBars color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="play"
                  size={20}
                  color="#FFFFFF"
                  style={{ marginLeft: 2 }}
                />
              )}
            </span>
          </span>

          <span style={{ minWidth: 0, flex: 1, marginLeft: 12 }}>
            <span
              data-testid="track-row-title"
              dir={uiDir}
              title={track.title}
              style={{
                ...ONE_LINE_STYLE,
                fontSize: 14,
                fontWeight: 600,
                lineHeight: rtl ? 1.5 : 1.3,
                color: isActive ? LAWAIH_TOKENS.textEmphasis : LAWAIH_TOKENS.textPrimary,
                textAlign: uiAlign,
              }}
            >
              <bdi style={{ unicodeBidi: 'isolate' }}>{shortTitle}</bdi>
            </span>
            <span
              dir={uiDir}
              title={[track.reciter?.name || creatorName, playsOrDur].filter(Boolean).join(' · ')}
              style={{
                ...TABULAR_NUMS_STYLE,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                minWidth: 0,
                fontSize: 13,
                lineHeight: 1.35,
                color: LAWAIH_TOKENS.textSubdued,
                textAlign: uiAlign,
                marginTop: 2,
              }}
            >
              <bdi
                style={{
                  unicodeBidi: 'isolate',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {creatorName}
              </bdi>
              {playsOrDur ? (
                <>
                  <span aria-hidden="true" style={{ flexShrink: 0 }}>
                    ·
                  </span>
                  <span style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{playsOrDur}</span>
                </>
              ) : null}
            </span>
          </span>

        </button>
        <button
          type="button"
          className="lawaih-trending-more"
          aria-label={`More options for ${track.title}`}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            onOpenMenu(track, { x: rect.right, y: rect.bottom });
          }}
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: 'none',
            background: 'transparent',
            color: LAWAIH_TOKENS.textSubdued,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            marginLeft: 4,
            opacity: isMobile ? 0.8 : 0.72,
            transition: 'opacity 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <Ionicons name="ellipsis-vertical" size={16} color="currentColor" />
        </button>
      </div>
    );
  };

  if (Platform.OS === 'web') {
    if (!loading && tracks.length === 0) return null;

    return (
      <section ref={shelfRef} aria-label="Trending now" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <h2
            style={{
              margin: 0,
              minWidth: 0,
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: '-0.02em',
              lineHeight: 1.25,
              color: LAWAIH_TOKENS.textHeading,
            }}
          >
            Trending now
          </h2>

          {tracks.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="lawaih-play-all-btn taffarus-chip"
                onClick={() => void playTrack(tracks[0], tracks)}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 9999,
                  backgroundColor: LAWAIH_TOKENS.bgElevated,
                  border: 'none',
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  transition: 'background-color 150ms ease',
                }}
              >
                Play all
              </button>

              {!isMobile && totalPages > 1 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    aria-label="Previous trending page"
                    className="taffarus-chip"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      backgroundColor: LAWAIH_TOKENS.bgElevated,
                      border: 'none',
                      color: LAWAIH_TOKENS.textPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: page <= 0 ? 'not-allowed' : 'pointer',
                      opacity: page <= 0 ? 0.4 : 1,
                    }}
                  >
                    <SolarIcon name="chevron-left" weight="LineDuotone" size={16} color="currentColor" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next trending page"
                    className="taffarus-chip"
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      backgroundColor: LAWAIH_TOKENS.bgElevated,
                      border: 'none',
                      color: LAWAIH_TOKENS.textPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
                      opacity: page >= totalPages - 1 ? 0.4 : 1,
                    }}
                  >
                    <SolarIcon name="chevron-right" weight="LineDuotone" size={16} color="currentColor" />
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {loading && tracks.length === 0 ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              columnGap: cols === 3 ? 20 : 16,
              rowGap: 4,
            }}
          >
            {Array.from({ length: perPage }).map((_, idx) => (
              <div
                key={idx}
                className="encore-skeleton"
                style={{ height: 64, borderRadius: 6 }}
              />
            ))}
          </div>
        ) : isMobile ? (
          <div
            className="encore-no-scrollbar"
            style={{
              display: 'flex',
              flexDirection: 'row',
              overflowX: 'auto',
              scrollSnapType: 'x mandatory',
              gap: 12,
            }}
          >
            {pages.map((pg, idx) => (
              <div
                key={`page-${idx}`}
                style={{
                  flex: '0 0 100%',
                  scrollSnapAlign: 'start',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  minWidth: 0,
                }}
              >
                {pg.map((t, i) => renderRow(t, idx === 0 ? i : 100))}
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${Math.max(1, Math.min(rows, visibleTracks.length))}, 64px)`,
              gridAutoFlow: 'column',
              columnGap: cols === 3 ? 20 : 16,
              rowGap: 4,
            }}
          >
            {visibleTracks.map((t, i) => renderRow(t, i))}
          </div>
        )}
      </section>
    );
  }

  // Native fallback
  if (tracks.length === 0) return null;
  return (
    <View style={nativeStyles.section}>
      <Text style={nativeStyles.heading}>Trending now</Text>
      {tracks.slice(0, 6).map((track) => (
        <TouchableOpacity
          key={track.id}
          style={nativeStyles.row}
          onPress={() => onPlayTrack(track, tracks)}
        >
          <SmartArtwork
            uri={track.cover_url || track.reciter?.avatar_url}
            title={track.title}
            size={48}
            borderRadius={4}
          />
          <View style={nativeStyles.meta}>
            <Text style={nativeStyles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={nativeStyles.sub} numberOfLines={1}>
              {track.reciter?.name || 'Taffarus'}
            </Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const nativeStyles = StyleSheet.create({
  section: { gap: 8 },
  heading: {
    color: LAWAIH_TOKENS.textHeading,
    fontSize: 20,
    fontWeight: '600',
  },
  row: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  meta: { flex: 1, minWidth: 0 },
  title: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  sub: {
    color: LAWAIH_TOKENS.textSubdued,
    fontSize: 13,
  },
});
