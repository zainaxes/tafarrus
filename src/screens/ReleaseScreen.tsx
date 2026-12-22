import React, { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCollectionDuration,
  slugifyLabel,
} from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { fetchReleaseDetail } from '../services/exploreAndPlaylistService';
import { Release, Track } from '../types/catalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { EncoreTrackRow } from '../components/encore/EncoreTrackRow';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface ReleaseScreenProps {
  releaseSlug: string;
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

const RELEASE_TYPE_LABELS: Record<string, string> = {
  mushaf: 'Mushaf',
  series: 'Lecture series',
  album: 'Album',
  kitab_audio: 'Audio kitab',
};

export const ReleaseScreen: React.FC<ReleaseScreenProps> = ({
  releaseSlug,
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const {
    catalog,
    playback,
    playTrack,
    startTrackMix,
    createPlaylist,
    isCollectionItemSaved,
    toggleSaveCollectionItem,
  } = useLawaih();

  const [release, setRelease] = useState<Release | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchReleaseDetail(releaseSlug, catalog)
      .then((res) => {
        if (!active) return;
        setRelease(res?.release || null);
        setTracks(res?.tracks || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [releaseSlug, catalog]);

  if (Platform.OS !== 'web') return null;

  const pagePadding = isDesktop ? '24px 32px 64px' : '16px 16px 120px';

  if (loading) {
    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgVoid, padding: pagePadding }}>
        <div style={{ maxWidth: 1120, margin: '0 auto', color: LAWAIH_TOKENS.textSubdued, paddingTop: 40 }}>
          Loading release…
        </div>
      </div>
    );
  }

  if (!release) {
    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgVoid, padding: pagePadding }}>
        <div style={{ maxWidth: 680, margin: '64px auto', textAlign: 'center' }}>
          <h1 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, marginBottom: 8 }}>
            Release not found
          </h1>
          <p style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14, marginBottom: 20 }}>
            This album or series may have moved. Explore the latest verified releases below.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/explore/new-releases')}
            style={{
              height: 38,
              padding: '0 20px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              color: LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Browse new releases
          </button>
        </div>
      </div>
    );
  }

  const totalSec = tracks.reduce((sum, t) => sum + (Number(t.duration_sec) || 0), 0);
  const creatorName = release.creator?.name || tracks[0]?.reciter?.name || 'Taffarus';
  const creatorSlug = release.creator?.slug || slugifyLabel(creatorName);

  return (
    <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgVoid, padding: pagePadding }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        {/* Back Breadcrumb */}
        <button
          type="button"
          onClick={() => onNavigate('/explore/new-releases')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: LAWAIH_TOKENS.textSubdued,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            marginBottom: 16,
          }}
        >
          <Ionicons name="arrow-back" size={15} color={LAWAIH_TOKENS.accentPrimaryHover} aria-hidden={true} />
          <span>New releases</span>
        </button>

        {/* Release Hero Card */}
        <div
          style={{
            display: 'flex',
            flexDirection: isDesktop ? 'row' : 'column',
            alignItems: isDesktop ? 'flex-end' : 'flex-start',
            gap: 24,
            padding: isDesktop ? 24 : 16,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              width: isDesktop ? 196 : 148,
              height: isDesktop ? 196 : 148,
              borderRadius: 12,
              overflow: 'hidden',
              flexShrink: 0,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            }}
          >
            <SmartArtwork
              uri={release.cover_url || release.creator?.avatar_url}
              title={release.title}
              subtitle={creatorName}
              categoryHint={
                release.release_type === 'mushaf'
                  ? 'quran'
                  : release.release_type === 'series'
                  ? 'bayans'
                  : 'naats'
              }
              size={isDesktop ? 196 : 148}
              borderRadius={12}
            />
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                color: LAWAIH_TOKENS.accentPrimaryHover,
                fontSize: 12,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 0.9,
                marginBottom: 8,
              }}
            >
              {RELEASE_TYPE_LABELS[release.release_type] || 'Release'}
            </div>

            <h1
              dir="auto"
              style={{
                margin: '0 0 8px',
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: isDesktop ? 32 : 24,
                fontWeight: 600,
                lineHeight: 1.15,
              }}
            >
              {release.title}
            </h1>

            {release.description ? (
              <p
                style={{
                  margin: '0 0 12px',
                  color: LAWAIH_TOKENS.textSecondary,
                  fontSize: 14,
                  lineHeight: 1.5,
                  maxWidth: 680,
                }}
              >
                {release.description}
              </p>
            ) : null}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                color: LAWAIH_TOKENS.textSubdued,
                fontSize: 13,
                fontVariantNumeric: 'tabular-nums',
                marginBottom: 16,
              }}
            >
              <button
                type="button"
                onClick={() => onNavigate(`/scholar/${encodeURIComponent(creatorSlug)}`)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {creatorName}
              </button>
              {release.release_year ? (
                <>
                  <span>·</span>
                  <span>{release.release_year}</span>
                </>
              ) : null}
              <span>·</span>
              <span>{formatCollectionDuration(tracks.length, totalSec)}</span>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => tracks[0] && playTrack(tracks[0], tracks)}
                style={{
                  height: 40,
                  padding: '0 20px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: tracks.length > 0 ? 'pointer' : 'not-allowed',
                  opacity: tracks.length > 0 ? 1 : 0.45,
                }}
              >
                <Ionicons name="play" size={16} color={LAWAIH_TOKENS.accentOnPrimary} aria-hidden={true} />
                <span>Play all</span>
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => tracks[0] && startTrackMix(tracks[0])}
                style={{
                  height: 40,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: tracks.length > 0 ? 'pointer' : 'not-allowed',
                  opacity: tracks.length > 0 ? 1 : 0.45,
                }}
              >
                <Ionicons name="radio-outline" size={16} color={LAWAIH_TOKENS.accentPrimaryHover} aria-hidden={true} />
                <span>Start mix</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  toggleSaveCollectionItem('saved_album', 'release', release.id, {
                    title: release.title,
                    slug: release.slug,
                    cover_url: release.cover_url,
                    creator_name: release.creator?.name,
                  })
                }
                style={{
                  height: 38,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${
                    isCollectionItemSaved('saved_album', 'release', release.id)
                      ? LAWAIH_TOKENS.accentPrimaryHover
                      : LAWAIH_TOKENS.borderHover
                  }`,
                  backgroundColor: isCollectionItemSaved('saved_album', 'release', release.id)
                    ? LAWAIH_TOKENS.bgCharcoal
                    : 'transparent',
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Ionicons
                  name={
                    isCollectionItemSaved('saved_album', 'release', release.id)
                      ? 'bookmark'
                      : 'bookmark-outline'
                  }
                  size={16}
                  color={
                    isCollectionItemSaved('saved_album', 'release', release.id)
                      ? LAWAIH_TOKENS.accentPrimaryHover
                      : LAWAIH_TOKENS.textPrimary
                  }
                  aria-hidden={true}
                />
                <span>
                  {isCollectionItemSaved('saved_album', 'release', release.id)
                    ? 'Saved'
                    : 'Save album'}
                </span>
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={async () => {
                  const pl = await createPlaylist(
                    release.title,
                    undefined,
                    tracks.map((t) => t.id),
                    'private',
                    release.description || ''
                  );
                  onNavigate(`/playlist/${encodeURIComponent(pl.id)}`);
                }}
                style={{
                  height: 40,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: 'transparent',
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: tracks.length > 0 ? 'pointer' : 'not-allowed',
                  opacity: tracks.length > 0 ? 1 : 0.45,
                }}
              >
                <Ionicons name="bookmark-outline" size={15} color={LAWAIH_TOKENS.textSecondary} aria-hidden={true} />
                <span>Save to library</span>
              </button>
            </div>
          </div>
        </div>

        {/* Ordered Tracklist */}
        <div
          style={{
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: '8px 8px',
          }}
        >
          {tracks.length === 0 ? (
            <div
              data-testid="release-empty-state"
              style={{
                padding: '32px 20px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 15, fontWeight: 600 }}>
                No recordings are available in this release yet
              </div>
              <p
                style={{
                  margin: 0,
                  maxWidth: 460,
                  color: LAWAIH_TOKENS.textSubdued,
                  fontSize: 13.5,
                  lineHeight: 1.5,
                }}
              >
                This release is listed in the catalog, but its verified audio files have not been published yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/explore/new-releases')}
                style={{
                  marginTop: 6,
                  minHeight: 38,
                  padding: '0 18px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgElevated,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Browse new releases
              </button>
            </div>
          ) : (
            tracks.map((track, idx) => (
              <EncoreTrackRow
                key={track.id}
                track={track}
                index={(track.track_number || track.surah_number || idx + 1) - 1}
                queue={tracks}
                showCategory={isDesktop}
                compact={!isDesktop}
                onScholarPress={(slug) => onNavigate(`/scholar/${encodeURIComponent(slug)}`)}
                onTrackLinkPress={(tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)}
                onOpenMenu={onOpenMenu}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
