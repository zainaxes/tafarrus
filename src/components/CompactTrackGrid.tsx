import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Track } from '../types/catalog';
import { LAWAIH_TOKENS, MOTION, TABULAR_NUMS_STYLE } from '../theme/tokens';
import { formatDuration } from '../utils/formatDuration';
import { getUiTextAlign, getUiTextDir } from '../constants/encoreTheme';
import { SmartArtwork } from './SmartArtwork';
import { EqualizerBars } from './encore/EqualizerBars';
import { SolarIcon } from './icons/SolarIcons';
import type { TrafficSource } from '../../shared/telemetry';
import { useImpressionTracker } from '../telemetry/useImpressionTracker';

interface CompactTrackGridProps {
  title: string;
  tracks: Track[];
  loading?: boolean;
  showRank?: boolean;
  categoryHint?: string;
  trafficSource?: TrafficSource;
  currentTrackId?: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

interface TrackedCompactRowProps {
  track: Track;
  idx: number;
  tracks: Track[];
  showRank: boolean;
  categoryHint?: string;
  trafficSource: TrafficSource;
  currentTrackId?: string | null;
  isPlaying: boolean;
  uiDir: 'ltr' | 'rtl';
  uiAlign: 'left' | 'right';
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

const TrackedCompactRow: React.FC<TrackedCompactRowProps> = React.memo(function TrackedCompactRow({
  track,
  idx,
  tracks,
  showRank,
  categoryHint,
  trafficSource,
  currentTrackId,
  isPlaying,
  uiDir,
  uiAlign,
  onPlayTrack,
  onOpenMenu,
}) {
  const { ref, onTrackClick } = useImpressionTracker(track.id, trafficSource);
  const isActive = currentTrackId === track.id;
  const isActivePlaying = isActive && isPlaying;
  const creatorName = track.reciter?.name || 'Taffarus';
  const durText = track.duration_sec > 0 ? formatDuration(track.duration_sec, false) : null;
  const playsOrDur = durText || formatPlaysLabel(track.play_count);
  const isAzkar =
    categoryHint === 'azkar' ||
    (track.category_slug || track.category?.slug || '').toLowerCase() === 'azkar';
  const azkarTime = isAzkar
    ? /sabah|morning/i.test(track.title)
      ? 'Morning'
      : /masaa?|evening/i.test(track.title)
      ? 'Evening'
      : null
    : null;
  const surahPart =
    (categoryHint === 'quran' || track.category_slug === 'quran') && track.surah_number
      ? `Surah ${track.surah_number}`
      : null;
  const metaLine = [azkarTime, surahPart, creatorName, playsOrDur].filter(Boolean).join(' · ');

  const handleActivate = () => {
    onTrackClick();
    onPlayTrack(track, tracks);
  };

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      className="lawaih-trending-row"
      onClick={handleActivate}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActivate();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenMenu(track, { x: e.clientX, y: e.clientY });
      }}
      style={{
        height: 64,
        padding: '8px 8px',
        borderRadius: 8,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        cursor: 'pointer',
        minWidth: 0,
        boxSizing: 'border-box',
        scrollSnapAlign: idx % 4 === 0 ? 'start' : undefined,
        backgroundColor: isActive ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
      }}
    >
      {showRank && idx < 12 ? (
        <span
          style={{
            ...TABULAR_NUMS_STYLE,
            width: 20,
            textAlign: 'center',
            fontSize: 12,
            fontWeight: 600,
            color: idx < 3 ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textSubdued,
            flexShrink: 0,
          }}
        >
          {idx + 1}
        </span>
      ) : null}

      <div
        data-testid="track-row-thumb"
        style={{
          position: 'relative',
          width: 48,
          height: 48,
          borderRadius: 6,
          overflow: 'hidden',
          backgroundColor: LAWAIH_TOKENS.bgSurface,
          flexShrink: 0,
        }}
      >
        <SmartArtwork
          uri={track.cover_url || track.reciter?.avatar_url}
          seedId={track.id}
          title={track.title}
          categoryHint={track.category_slug || categoryHint || 'quran'}
          size={48}
          borderRadius={6}
        />
        <div
          className="lawaih-row-play-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: isActivePlaying
              ? 'rgba(11, 11, 11, 0.62)'
              : 'rgba(11, 11, 11, 0.56)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: isActive ? 1 : 0,
            transition: `opacity ${MOTION.base}ms ${MOTION.easing}`,
          }}
        >
          {isActivePlaying ? (
            <EqualizerBars color="#FFFFFF" />
          ) : (
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="play" size={14} color={LAWAIH_TOKENS.accentOnPrimary} aria-hidden={true} style={{ marginLeft: 1.5 }} />
            </div>
          )}
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div
          data-testid="track-row-title"
          dir={uiDir}
          style={{
            color: isActive ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textPrimary,
            fontSize: 14,
            fontWeight: 500,
            lineHeight: 1.35,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textAlign: uiAlign,
          }}
        >
          <bdi style={{ unicodeBidi: 'isolate' }}>{track.title}</bdi>
        </div>
        <div
          dir={uiDir}
          style={{
            ...TABULAR_NUMS_STYLE,
            color: LAWAIH_TOKENS.textSubdued,
            fontSize: 12,
            fontWeight: 400,
            lineHeight: 1.3,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textAlign: uiAlign,
          }}
        >
          <bdi style={{ unicodeBidi: 'isolate' }}>{metaLine}</bdi>
        </div>
      </div>

      <button
        type="button"
        aria-label={`More actions for ${track.title}`}
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          onOpenMenu(track, { x: rect.left, y: rect.bottom + 4 });
        }}
        style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          border: 'none',
          backgroundColor: 'transparent',
          color: LAWAIH_TOKENS.textSubdued,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <Ionicons name="ellipsis-vertical" size={16} color="currentColor" aria-hidden={true} />
      </button>
    </div>
  );
});

export const CompactTrackGrid: React.FC<CompactTrackGridProps> = ({
  title,
  tracks,
  loading = false,
  showRank = false,
  categoryHint,
  trafficSource = 'home_browse',
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollHoriz, setCanScrollHoriz] = useState(false);

  const colCount = width >= 1024 ? 3 : width >= 640 ? 2 : 1;
  const visibleRowCount =
    tracks.length >= colCount * 4
      ? 4
      : Math.max(1, Math.min(4, Math.ceil(tracks.length / colCount)));
  const uiDir = getUiTextDir();
  const uiAlign = getUiTextAlign();

  const updateScrollOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setCanScrollHoriz(false);
      return;
    }
    setCanScrollHoriz(el.scrollWidth > el.clientWidth + 2);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const rafId = requestAnimationFrame(updateScrollOverflow);
    const el = scrollRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollOverflow);
      observer.observe(el);
    }
    window.addEventListener('resize', updateScrollOverflow);
    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollOverflow);
    };
  }, [tracks.length, width, loading, updateScrollOverflow]);

  if (Platform.OS !== 'web') {
    return <View />;
  }

  if (!loading && tracks.length === 0) {
    return null;
  }

  const columnWidth =
    width >= 1024
      ? 'calc((100% - 32px) / 3)'
      : width >= 640
      ? 'calc((100% - 16px) / 2)'
      : '88%';

  const handleScrollBy = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.85));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <section
      data-testid="compact-track-grid"
      style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}
    >
      {/* Header Bar */}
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
            color: LAWAIH_TOKENS.textPrimary,
            fontSize: width >= 768 ? 20 : 18,
            fontWeight: 600,
            letterSpacing: -0.4,
          }}
        >
          {title}
        </h2>

        {!loading && tracks.length > 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              className="taffarus-chip"
              onClick={() => onPlayTrack(tracks[0], tracks)}
              style={{
                height: 34,
                padding: '0 14px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <SolarIcon name="play" weight="BoldDuotone" size={13} color="currentColor" />
              <span>Play all</span>
            </button>

            {canScrollHoriz ? (
              <div data-testid="compact-track-grid-arrows" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="taffarus-chip"
                  aria-label={`Scroll ${title} left`}
                  onClick={() => handleScrollBy(-1)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    color: LAWAIH_TOKENS.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <SolarIcon name="chevron-left" weight="LineDuotone" size={16} color="currentColor" />
                </button>
                <button
                  type="button"
                  className="taffarus-chip"
                  aria-label={`Scroll ${title} right`}
                  onClick={() => handleScrollBy(1)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    color: LAWAIH_TOKENS.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <SolarIcon name="chevron-right" weight="LineDuotone" size={16} color="currentColor" />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 3x4 Horizontal Snap Grid */}
      {loading ? (
        <div
          className="encore-no-scrollbar"
          style={{
            display: 'grid',
            gridAutoFlow: 'column',
            gridTemplateRows: 'repeat(4, 64px)',
            gridAutoColumns: columnWidth,
            gap: '8px 16px',
            overflowX: 'auto',
          }}
        >
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              style={{
                height: 64,
                padding: '8px 12px',
                borderRadius: 8,
                backgroundColor: LAWAIH_TOKENS.bgCanvas,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                boxSizing: 'border-box',
              }}
            >
              <div
                className="encore-skeleton"
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 6,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  flexShrink: 0,
                }}
              />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  className="encore-skeleton"
                  style={{ height: 13, width: '78%', borderRadius: 4, backgroundColor: LAWAIH_TOKENS.bgSurface }}
                />
                <div
                  className="encore-skeleton"
                  style={{ height: 11, width: '52%', borderRadius: 4, backgroundColor: LAWAIH_TOKENS.bgSurface }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={scrollRef}
          data-testid="compact-track-grid-rows"
          onScroll={updateScrollOverflow}
          className="encore-no-scrollbar"
          style={
            tracks.length >= colCount * 4
              ? {
                  display: 'grid',
                  gridAutoFlow: 'column',
                  gridTemplateRows: `repeat(${visibleRowCount}, 64px)`,
                  gridAutoColumns: columnWidth,
                  gap: '8px 16px',
                  overflowX: 'auto',
                  scrollSnapType: 'x mandatory',
                  paddingBottom: 2,
                }
              : {
                  display: 'grid',
                  gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                  gap: '8px 16px',
                  paddingBottom: 2,
                }
          }
        >
          {tracks.map((track, idx) => (
            <TrackedCompactRow
              key={track.id}
              track={track}
              idx={idx}
              tracks={tracks}
              showRank={showRank}
              categoryHint={categoryHint}
              trafficSource={trafficSource}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              uiDir={uiDir}
              uiAlign={uiAlign}
              onPlayTrack={onPlayTrack}
              onOpenMenu={onOpenMenu}
            />
          ))}
        </div>
      )}
    </section>
  );
};
