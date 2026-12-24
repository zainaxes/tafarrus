import React, { useEffect, useMemo, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  TABULAR_NUMS_STYLE,
  Z_LAYERS,
  formatDuration,
  getUiTextAlign,
  getUiTextDir,
  slugifyLabel,
} from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import {
  DEFAULT_CHART_COUNTRIES,
  DEFAULT_EXPLORE_TAGS,
  ExploreHomePayload,
  fetchCharts,
  fetchExploreHome,
  fetchMoodDetail,
  fetchNewReleases,
  fetchReleaseDetail,
} from '../services/exploreAndPlaylistService';
import { isRtlText } from '../constants/encoreTheme';
import {
  Book,
  ChartCountryOption,
  ChartCreatorEntry,
  ChartTrackEntry,
  ExploreTag,
  Release,
  Track,
} from '../types/catalog';
import { SmartArtwork } from '../components/SmartArtwork';
import { EncoreTrackRow } from '../components/encore/EncoreTrackRow';
import { formatMinimalBookTitle, formatMinimalProfileName, formatMinimalTitle, ONE_LINE_STYLE } from '../utils/minimalDisplay';
import {
  getCanonicalScholarAvatar,
  getScholarRoleLabel,
  resolveScholarRole,
} from '../utils/catalogHygiene';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { SolarIcon } from '../components/icons/SolarIcons';
import { FEATURE_FLAGS } from '../config/featureFlags';

export type ExploreMode = 'home' | 'new-releases' | 'charts' | 'moods' | 'mood-detail';

interface ExploreScreenProps {
  mode: ExploreMode;
  moodSlug?: string;
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

const RELEASE_TYPE_LABELS: Record<string, string> = {
  mushaf: 'Complete mushaf',
  series: 'Lecture series',
  album: 'Album',
  kitab_audio: 'Audio kitab',
};

const LAST_EXPLORE_MOOD_KEY = 'taffarus_last_explore_mood';

function formatReleaseDateLabel(publishedAt?: string | null, year?: number | null): string | null {
  if (publishedAt) {
    const ms = Date.parse(publishedAt);
    if (Number.isFinite(ms)) {
      return new Date(ms).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
  }
  if (typeof year === 'number' && Number.isFinite(year) && year > 1900) {
    return String(year);
  }
  return null;
}

function formatChartTimestamp(iso?: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const MOOD_JEWEL_TONES = [
  '#16262E',
  '#2B1F2E',
  '#172A22',
  '#2E2118',
  '#1C2538',
  '#2C1C1E',
  '#1F2B28',
  '#28231B',
] as const;

const MOOD_GROUP_LABELS: Record<string, string> = {
  mood: 'Mood',
  occasion: 'Occasion',
  genre: 'Genre',
  language: 'Language',
};

const REAL_STOCK_PHOTOS = [
  '/categories/quran-tilawat.webp',
  '/categories/naat-madinah.webp',
  '/categories/madinah-courtyard.webp',
  '/categories/namaz-prayer.webp',
  '/categories/dua-ramzan.webp',
  '/categories/haramain-hajj.webp',
  '/categories/bayan-lectures.webp',
  '/categories/tafsir-manuscript.webp',
  '/categories/sunni-kutub.webp',
  '/categories/islamic-arch.webp',
  '/categories/azan-minaret.webp',
  '/categories/aulia-architecture.webp',
  '/categories/meraj-aqsa.webp',
] as const;

function resolveMoodStockPhoto(slugOrTitle: string, index = 0): string {
  const s = String(slugOrTitle || '').toLowerCase();
  if (/fajr|morning|azkar|dua/.test(s)) return '/categories/dua-ramzan.webp';
  if (/tahajjud|night|qiyam|tawbah|salah|prayer|namaz/.test(s)) return '/categories/namaz-prayer.webp';
  if (/ishq|rasool|rabi|milad|naat|madina|salawat|durood/.test(s)) return '/categories/naat-madinah.webp';
  if (/sukun|tranquil|calm|peace|dhikr|zikr|heart/.test(s)) return '/categories/madinah-courtyard.webp';
  if (/ramadan|taraweeh|iftar|suhoor/.test(s)) return '/categories/haramain-hajj.webp';
  if (/jummah|kahf|quran|tajwid|recit|tilawat|hifz/.test(s)) return '/categories/quran-tilawat.webp';
  if (/eid|blessed|barakah|meraj|aqsa|shab/.test(s)) return '/categories/meraj-aqsa.webp';
  if (/dars|nizami|study|focus|fiqh|kitab|book|kutub/.test(s)) return '/categories/sunni-kutub.webp';
  if (/tafsir|tafseer|manuscript|hadith/.test(s)) return '/categories/tafsir-manuscript.webp';
  if (/bayan|lecture|khutbah|sermon/.test(s)) return '/categories/bayan-lectures.webp';
  if (/azan|adhan|minaret/.test(s)) return '/categories/azan-minaret.webp';
  if (/aulia|qawali|qawwali|chisti|sufi/.test(s)) return '/categories/aulia-architecture.webp';
  return REAL_STOCK_PHOTOS[Math.abs(index) % REAL_STOCK_PHOTOS.length];
}

const ReleaseFallbackCover: React.FC<{ release: Release }> = ({ release }) => {
  const typeLabel = RELEASE_TYPE_LABELS[release.release_type] || 'Release';
  const seed = Math.abs(
    String(release.id || release.slug || release.title || '')
      .split('')
      .reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7)
  );
  const photoUrl = resolveMoodStockPhoto(
    `${release.release_type || ''} ${release.title || ''} ${release.slug || ''}`,
    seed
  );
  return (
    <div
      data-testid="release-fallback-cover"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: '#141416',
        border: 'none',
        borderRadius: 8,
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      <img
        src={photoUrl}
        alt=""
        aria-hidden="true"
        loading="lazy"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: 0.65,
          pointerEvents: 'none',
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(12,12,15,0.45) 0%, rgba(12,12,15,0.28) 45%, rgba(12,12,15,0.82) 100%)',
          pointerEvents: 'none',
        }}
      />
      <span
        style={{
          position: 'relative',
          padding: '4px 10px',
          borderRadius: 9999,
          backgroundColor: 'rgba(12,12,15,0.55)',
          color: '#FFFFFF',
          fontSize: 10,
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        {typeLabel}
      </span>
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <SolarIcon
          name={release.release_type === 'mushaf' ? 'book-bookmark' : 'headphones'}
          weight="BoldDuotone"
          size={28}
          color="rgba(255,255,255,0.92)"
        />
      </span>
    </div>
  );
};

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  mode,
  moodSlug,
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const isWide = width >= 1120;

  const { catalog, playback, playTrack, startTrackMix } = useLawaih();

  // Home state
  const [homeData, setHomeData] = useState<ExploreHomePayload | null>(null);
  const [homeLoading, setHomeLoading] = useState(false);

  // New Releases state
  const [releaseFilter, setReleaseFilter] = useState<
    'all' | 'album' | 'series' | 'mushaf' | 'single' | 'book'
  >('all');
  const [newReleasesData, setNewReleasesData] = useState<{
    releases: Release[];
    singles: Track[];
    books: Book[];
  }>({ releases: [], singles: [], books: [] });
  const [releasesLoading, setReleasesLoading] = useState(false);

  // Charts state
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [chartCountry, setChartCountry] = useState<string>('GLOBAL');
  const [chartType, setChartType] = useState<'tracks' | 'creators'>('tracks');
  const [chartCountries, setChartCountries] = useState<ChartCountryOption[]>(DEFAULT_CHART_COUNTRIES);
  const [chartTrackItems, setChartTrackItems] = useState<ChartTrackEntry[]>([]);
  const [chartCreatorItems, setChartCreatorItems] = useState<ChartCreatorEntry[]>([]);
  const [chartIsGlobalFallback, setChartIsGlobalFallback] = useState(false);
  const [chartComputedAt, setChartComputedAt] = useState<string | null>(null);
  const [chartDisplayedScope, setChartDisplayedScope] = useState<{
    period: 'daily' | 'weekly' | 'monthly';
    country: string;
    type: 'tracks' | 'creators';
  } | null>(null);
  const [chartsLoading, setChartsLoading] = useState(false);
  const [chartsError, setChartsError] = useState<string | null>(null);

  // Mood detail & preserved selection state
  const [moodDetail, setMoodDetail] = useState<{ tag: ExploreTag; tracks: Track[] } | null>(null);
  const [moodLoading, setMoodLoading] = useState(false);
  const [lastSelectedMood, setLastSelectedMood] = useState<string | null>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        return window.sessionStorage.getItem(LAST_EXPLORE_MOOD_KEY);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [playingReleaseSlug, setPlayingReleaseSlug] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (mode === 'home' || mode === 'moods') {
      setHomeLoading(true);
      fetchExploreHome(catalog)
        .then((res) => {
          if (active) setHomeData(res);
        })
        .finally(() => {
          if (active) setHomeLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, catalog]);

  useEffect(() => {
    let active = true;
    if (mode === 'new-releases') {
      setReleasesLoading(true);
      fetchNewReleases(releaseFilter, catalog, 36)
        .then((res) => {
          if (active) setNewReleasesData(res);
        })
        .finally(() => {
          if (active) setReleasesLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, releaseFilter, catalog]);

  useEffect(() => {
    let active = true;
    if (mode === 'charts') {
      setChartsLoading(true);
      setChartsError(null);
      fetchCharts({ period: chartPeriod, country: chartCountry, type: chartType }, catalog)
        .then((res) => {
          if (!active) return;
          setChartCountries(res.countries);
          setChartTrackItems(res.trackItems);
          setChartCreatorItems(res.creatorItems);
          setChartIsGlobalFallback(Boolean(res.is_global_fallback));
          setChartComputedAt(res.computed_at || null);
          setChartDisplayedScope({
            period: res.period || chartPeriod,
            country: res.country || chartCountry,
            type: res.type || chartType,
          });
        })
        .catch(() => {
          if (active) {
            setChartsError('Could not update chart right now.');
          }
        })
        .finally(() => {
          if (active) setChartsLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, chartPeriod, chartCountry, chartType, catalog]);

  useEffect(() => {
    let active = true;
    if (mode === 'mood-detail' && moodSlug) {
      setLastSelectedMood(moodSlug);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(LAST_EXPLORE_MOOD_KEY, moodSlug);
        } catch {
          // ignore
        }
      }
      setMoodLoading(true);
      fetchMoodDetail(moodSlug, catalog)
        .then((res) => {
          if (active) setMoodDetail(res);
        })
        .finally(() => {
          if (active) setMoodLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, moodSlug, catalog]);

  const tags = homeData?.tags || DEFAULT_EXPLORE_TAGS;
  const groupedTags = useMemo(() => {
    return {
      mood: tags.filter((t) => t.group_type === 'mood'),
      occasion: tags.filter((t) => t.group_type === 'occasion'),
      genre: tags.filter((t) => t.group_type === 'genre'),
      language: tags.filter((t) => t.group_type === 'language'),
    };
  }, [tags]);

  if (Platform.OS !== 'web') return null;

  const pagePadding = isDesktop ? '24px 28px 64px' : '18px 16px 120px';

  const renderBreadcrumb = (currentLabel: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
      <button
        type="button"
        onClick={() => onNavigate('/explore')}
        style={{
          background: 'transparent',
          border: 'none',
          padding: 0,
          color: LAWAIH_TOKENS.textSubdued,
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Explore
      </button>
      <Ionicons aria-hidden={true} name="chevron-forward" size={14} color={LAWAIH_TOKENS.textSecondary} />
      <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: 600 }}>{currentLabel}</span>
    </div>
  );

  const handlePlayRelease = async (rel: Release) => {
    if (playingReleaseSlug === rel.slug) return;
    setPlayingReleaseSlug(rel.slug);
    try {
      const detail = await fetchReleaseDetail(rel.slug, catalog);
      if (detail && detail.tracks.length > 0) {
        await playTrack(detail.tracks[0], detail.tracks);
        return;
      }
      onNavigate(`/release/${encodeURIComponent(rel.slug)}`);
    } finally {
      setPlayingReleaseSlug(null);
    }
  };

  const renderMoodTile = (tag: ExploreTag, index = 0) => {
    const isSelected = lastSelectedMood === tag.slug;
    const groupLabel = MOOD_GROUP_LABELS[String(tag.group_type || '').toLowerCase()] || '';
    const photoUrl = resolveMoodStockPhoto(`${tag.slug} ${tag.label}`, index);
    return (
      <button
        key={tag.slug}
        type="button"
        aria-pressed={isSelected}
        data-selected={isSelected ? 'true' : 'false'}
        onClick={() => {
          setLastSelectedMood(tag.slug);
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            try {
              window.sessionStorage.setItem(LAST_EXPLORE_MOOD_KEY, tag.slug);
            } catch {
              // ignore
            }
          }
          onNavigate(`/explore/moods/${encodeURIComponent(tag.slug)}`);
        }}
        className="taffarus-tone-tile"
        data-tone-surface="true"
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: groupLabel ? 'space-between' : 'flex-end',
          minHeight: 104,
          height: 104,
          backgroundColor: '#151518',
          border: 'none',
          borderRadius: 10,
          padding: 14,
          cursor: 'pointer',
          textAlign: 'left',
          outline: isSelected ? '2px solid rgba(255,255,255,0.55)' : 'none',
          transition: 'transform 160ms ease, filter 160ms ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.filter = 'brightness(1.08)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.filter = 'none';
        }}
      >
        <img
          src={photoUrl}
          alt=""
          aria-hidden="true"
          loading="lazy"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: 0.62,
            pointerEvents: 'none',
            WebkitMaskImage:
              'linear-gradient(to left, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.42) 55%, rgba(0,0,0,0.08) 100%)',
            maskImage:
              'linear-gradient(to left, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.42) 55%, rgba(0,0,0,0.08) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(90deg, rgba(16,16,19,0.88) 0%, rgba(16,16,19,0.52) 58%, rgba(16,16,19,0.22) 100%)',
            pointerEvents: 'none',
          }}
        />
        {groupLabel ? (
          <span
            style={{
              position: 'relative',
              color: 'rgba(255,255,255,0.72)',
              fontSize: 11,
              fontWeight: 500,
              letterSpacing: '0.02em',
              lineHeight: 1.2,
            }}
          >
            {groupLabel}
          </span>
        ) : null}
        <span
          dir="auto"
          style={{
            position: 'relative',
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            lineHeight: 1.25,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {tag.label}
        </span>
      </button>
    );
  };

  const renderReleaseCard = (rel: Release) => {
    const artUri = rel.cover_url || rel.creator?.avatar_url || null;
    const typeLabel = RELEASE_TYPE_LABELS[rel.release_type] || 'Release';
    const dateLabel = formatReleaseDateLabel(rel.published_at, rel.release_year);
    const trackCountLabel =
      typeof rel.track_count === 'number' && rel.track_count > 0
        ? `${rel.track_count} ${rel.track_count === 1 ? 'track' : 'tracks'}`
        : '';
    const metaRow = [typeLabel, trackCountLabel, dateLabel].filter(Boolean).join(' · ');
    const attribution = rel.creator?.name || 'Taffarus';
    const isPlayingRel = playingReleaseSlug === rel.slug;

    return (
      <div
        key={rel.id || rel.slug}
        data-testid="explore-release-card"
        className="taffarus-hover-card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          textAlign: getUiTextAlign(),
          minWidth: 0,
          padding: 12,
          borderRadius: 12,
          backgroundColor: 'transparent',
          border: 'none',
          transition: 'background-color 180ms ease',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '1 / 1',
            borderRadius: 8,
            overflow: 'hidden',
            marginBottom: 10,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            boxShadow: LAWAIH_TOKENS.shadowMd,
          }}
        >
          <button
            type="button"
            aria-label={`Open ${rel.title}`}
            onClick={() => onNavigate(`/release/${encodeURIComponent(rel.slug)}`)}
            style={{
              width: '100%',
              height: '100%',
              padding: 0,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              display: 'block',
            }}
          >
            {artUri ? (
              <SmartArtwork
                uri={artUri}
                title={rel.title}
                subtitle={rel.creator?.name}
                categoryHint={
                  rel.release_type === 'mushaf'
                    ? 'quran'
                    : rel.release_type === 'series'
                    ? 'bayans'
                    : 'naats'
                }
                size={180}
                fill
                borderRadius={8}
              />
            ) : (
              <ReleaseFallbackCover release={rel} />
            )}
          </button>
          {rel.track_count !== 0 ? (
          <button
            type="button"
            data-testid="release-play-button"
            aria-label={`Play ${rel.title}`}
            onClick={(e) => {
              e.stopPropagation();
              void handlePlayRelease(rel);
            }}
            className={`taffarus-hover-fab play-btn${isPlayingRel ? ' is-playing' : ''}`}
            style={{
              position: 'absolute',
              right: 10,
              bottom: 10,
              width: 40,
              height: 40,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: LAWAIH_TOKENS.shadowLg,
              zIndex: Z_LAYERS.cardOverlay,
              cursor: isPlayingRel ? 'wait' : 'pointer',
            }}
          >
            <SolarIcon
              name={isPlayingRel ? 'clock' : 'play'}
              weight="BoldDuotone"
              size={18}
              color={LAWAIH_TOKENS.accentOnPrimary}
              style={{ marginLeft: isPlayingRel ? 0 : 1 }}
            />
          </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => onNavigate(`/release/${encodeURIComponent(rel.slug)}`)}
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            margin: 0,
            textAlign: getUiTextAlign(),
            cursor: 'pointer',
            width: '100%',
          }}
        >
          <div
            dir={getUiTextDir()}
            title={rel.title}
            style={{
              ...ONE_LINE_STYLE,
              color: LAWAIH_TOKENS.textHeading,
              fontSize: 14,
              fontWeight: 600,
              lineHeight: 1.3,
              textAlign: getUiTextAlign(),
            }}
          >
            <bdi style={{ unicodeBidi: 'isolate' }}>{formatMinimalTitle(rel.title, rel.creator?.name, 34)}</bdi>
          </div>
        </button>
        <div
          dir={getUiTextDir()}
          style={{
            color: LAWAIH_TOKENS.textSecondary,
            fontSize: 12,
            marginTop: 3,
            textAlign: getUiTextAlign(),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            width: '100%',
          }}
        >
          <bdi style={{ unicodeBidi: 'isolate' }}>{attribution}</bdi>
        </div>
        <div
          style={{
            ...TABULAR_NUMS_STYLE,
            color: LAWAIH_TOKENS.textSubdued,
            fontSize: 12,
            marginTop: 2,
            textAlign: getUiTextAlign(),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            width: '100%',
          }}
        >
          {metaRow}
        </div>
      </div>
    );
  };

  // ==========================================================================
  // VIEW 1: EXPLORE HOME (/explore)
  // ==========================================================================
  if (mode === 'home') {
    const quickMoods = [...groupedTags.mood, ...groupedTags.occasion].slice(0, 12);
    const releases = homeData?.new_releases || [];
    const trending = homeData?.trending_tracks || [];
    const books = homeData?.new_books || [];

    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgCanvas, padding: pagePadding }}>
        <div style={{ maxWidth: 1280, margin: '0 auto' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <h1
              style={{
                margin: 0,
                color: LAWAIH_TOKENS.textHeading,
                fontFamily: LAWAIH_TOKENS.fontSans,
                fontSize: isDesktop ? 32 : 26,
                fontWeight: 700,
                letterSpacing: '-0.03em',
              }}
            >
              Explore
            </h1>

            {/* Compressed Section Navigation Strip (keeps playable releases above the fold on mobile) */}
            <nav
              aria-label="Explore sections"
              data-testid="explore-shortcut-grid"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {[
                { title: 'New releases', path: '/explore/new-releases' },
                { title: 'Charts', path: '/explore/charts' },
                { title: 'Moods & occasions', path: '/explore/moods' },
              ].map((link) => (
                <button
                  key={link.path}
                  type="button"
                  className="taffarus-chip"
                  data-testid="explore-shortcut-card"
                  onClick={() => onNavigate(link.path)}
                  style={{
                    minHeight: 34,
                    padding: '6px 16px',
                    borderRadius: 9999,
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    border: 'none',
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {link.title}
                </button>
              ))}
            </nav>
          </div>

          {/* Section: New Albums, Mushafs & Lecture Series */}
          <section style={{ marginBottom: 32 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600 }}>
                New releases
              </h2>
              <button
                type="button"
                className="encore-show-all"
                onClick={() => onNavigate('/explore/new-releases')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: LAWAIH_TOKENS.textSecondary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                All releases
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isWide
                  ? 'repeat(6, minmax(0, 1fr))'
                  : isDesktop
                  ? 'repeat(4, minmax(0, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 16,
              }}
            >
              {releases.slice(0, isWide ? 6 : 4).map(renderReleaseCard)}
            </div>
          </section>

          {/* Section: Moods & Occasions */}
          <section style={{ marginBottom: 32 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600 }}>
                Moods & occasions
              </h2>
              <button
                type="button"
                className="encore-show-all"
                onClick={() => onNavigate('/explore/moods')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: LAWAIH_TOKENS.textSecondary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                View all moods
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isWide
                  ? 'repeat(4, minmax(0, 1fr))'
                  : isDesktop
                  ? 'repeat(3, minmax(0, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              {quickMoods.map((tag, idx) => renderMoodTile(tag, idx))}
            </div>
          </section>

          {/* Section: Trending Worldwide */}
          <section style={{ marginBottom: 32 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 20, fontWeight: 600 }}>
                Trending on Taffarus
              </h2>
              <button
                type="button"
                className="encore-show-all"
                onClick={() => onNavigate('/explore/charts')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: LAWAIH_TOKENS.textSecondary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Charts
              </button>
            </div>
            <div
              style={{
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                border: 'none',
                borderRadius: 12,
                padding: '6px 8px',
              }}
            >
              {trending.slice(0, 8).map((track, idx) => (
                <EncoreTrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={trending}
                  showCategory={isDesktop}
                  compact={!isDesktop}
                  onScholarPress={(slug) => onNavigate(`/scholar/${encodeURIComponent(slug)}`)}
                  onTrackLinkPress={(tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)}
                  onOpenMenu={onOpenMenu}
                />
              ))}
              {homeLoading && trending.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 13 }}>
                  Loading trending recordings...
                </div>
              ) : null}
            </div>
          </section>

          {/* Section: Books */}
          {books.length > 0 ? (
            <section style={{ marginBottom: 32 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                }}
              >
                <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textHeading, fontSize: 20, fontWeight: 600 }}>
                  Books highlights
                </h2>
                <button
                  type="button"
                  className="encore-show-all"
                  onClick={() => onNavigate('/books')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: LAWAIH_TOKENS.textSecondary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Browse library
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isWide
                    ? 'repeat(5, minmax(0, 1fr))'
                    : isDesktop
                    ? 'repeat(4, minmax(0, 1fr))'
                    : 'repeat(2, minmax(0, 1fr))',
                  gap: 20,
                }}
              >
                {books.slice(0, isWide ? 5 : 4).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="lawaih-borderless-card"
                    onClick={() => onNavigate(`/book/${encodeURIComponent(b.id)}`)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      backgroundColor: 'transparent',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '3 / 4',
                        borderRadius: 8,
                        overflow: 'hidden',
                        marginBottom: 12,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                      }}
                    >
                      <SmartArtwork
                        seedId={b.id}
                        uri={b.cover_url}
                        title={b.title}
                        subtitle={b.author?.name}
                        subject={b.category}
                        categoryHint="books"
                        variant="book"
                        size={180}
                        fill
                        borderRadius={8}
                      />
                      <div
                        className="lawaih-art-scrim"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          backgroundColor: LAWAIH_TOKENS.bgSurface,
                          opacity: 0,
                          transition: 'opacity 180ms ease',
                          pointerEvents: 'none',
                        }}
                      />
                    </div>
                    <div
                      dir={getUiTextDir()}
                      title={b.title}
                      style={{
                        ...ONE_LINE_STYLE,
                        color: LAWAIH_TOKENS.textHeading,
                        fontSize: 14,
                        fontWeight: 600,
                        lineHeight: 1.35,
                        textAlign: getUiTextAlign(),
                      }}
                    >
                      <bdi style={{ unicodeBidi: 'isolate' }}>{formatMinimalBookTitle(b.title, 34)}</bdi>
                    </div>
                    <div
                      dir={getUiTextDir()}
                      title={b.author?.name || 'Classical Library'}
                      style={{
                        ...ONE_LINE_STYLE,
                        color: LAWAIH_TOKENS.textSubdued,
                        fontSize: 12,
                        marginTop: 4,
                        textAlign: getUiTextAlign(),
                      }}
                    >
                      <bdi style={{ unicodeBidi: 'isolate' }}>
                        {formatMinimalProfileName(b.author?.name || 'Classical Library', 24)}
                      </bdi>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {/* Courses Waitlist Link (feature-flagged off in production) */}
          {FEATURE_FLAGS.enableCourses ? (
            <section
              aria-label="Courses waitlist"
              data-testid="explore-courses-waitlist"
              style={{
                borderRadius: 12,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                border: 'none',
                padding: '18px 20px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <h2 style={{ margin: 0, color: LAWAIH_TOKENS.textHeading, fontSize: 16, fontWeight: 600 }}>
                  Courses
                </h2>
                <div style={{ marginTop: 4, color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>
                  Structured classes are in preparation. Get an email when courses open.
                </div>
              </div>
              <button
                type="button"
                className="taffarus-chip"
                onClick={() => onNavigate('/courses')}
                style={{
                  minHeight: 38,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.bgElevated,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Get email updates
              </button>
            </section>
          ) : null}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW 2: NEW RELEASES (/explore/new-releases)
  // ==========================================================================
  if (mode === 'new-releases') {
    const filters: { id: typeof releaseFilter; label: string }[] = [
      { id: 'all', label: 'All' },
      { id: 'mushaf', label: 'Mushafs' },
      { id: 'series', label: 'Lecture series' },
      { id: 'album', label: 'Albums' },
      { id: 'single', label: 'Singles' },
      { id: 'book', label: 'Books' },
    ];

    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgCanvas, padding: pagePadding }}>
        <div style={{ maxWidth: 1280, margin: '0 auto' }}>
          {renderBreadcrumb('New releases')}
          <h1 style={{ margin: '0 0 16px', color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 600 }}>
            New releases
          </h1>

          {/* Filter Chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
            {filters.map((f) => {
              const active = releaseFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={active ? undefined : 'taffarus-chip'}
                  onClick={() => setReleaseFilter(f.id)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgElevated,
                    color: active ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {releasesLoading ? (
            <div
              data-testid="explore-releases-skeleton"
              style={{
                display: 'grid',
                gridTemplateColumns: isWide
                  ? 'repeat(6, minmax(0, 1fr))'
                  : isDesktop
                  ? 'repeat(4, minmax(0, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 16,
              }}
            >
              {Array.from({ length: isDesktop ? 8 : 4 }).map((_, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <SkeletonBlock width="100%" height={180} borderRadius={8} />
                  <SkeletonBlock width="80%" height={14} borderRadius={4} />
                  <SkeletonBlock width="55%" height={12} borderRadius={4} />
                </div>
              ))}
            </div>
          ) : (
            <>
              {newReleasesData.releases.length > 0 ? (
                <section style={{ marginBottom: 32 }}>
                  <h2 style={{ margin: '0 0 14px', color: LAWAIH_TOKENS.textPrimary, fontSize: 18, fontWeight: 600 }}>
                    Albums, mushafs & series
                  </h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isWide
                        ? 'repeat(6, minmax(0, 1fr))'
                        : isDesktop
                        ? 'repeat(4, minmax(0, 1fr))'
                        : 'repeat(2, minmax(0, 1fr))',
                      gap: 16,
                    }}
                  >
                    {newReleasesData.releases
                      .filter((r) => r.track_count !== 0)
                      .map(renderReleaseCard)}
                  </div>
                </section>
              ) : null}

              {newReleasesData.singles.length > 0 ? (
                <section style={{ marginBottom: 32 }}>
                  <h2 style={{ margin: '0 0 14px', color: LAWAIH_TOKENS.textPrimary, fontSize: 18, fontWeight: 600 }}>
                    Recent recordings
                  </h2>
                  <div
                    style={{
                      backgroundColor: LAWAIH_TOKENS.bgSurface,
                      border: 'none',
                      borderRadius: 12,
                      padding: '6px 8px',
                    }}
                  >
                    {newReleasesData.singles.map((t, idx) => (
                      <EncoreTrackRow
                        key={t.id}
                        track={t}
                        index={idx}
                        queue={newReleasesData.singles}
                        showCategory={isDesktop}
                        compact={!isDesktop}
                        onScholarPress={(slug) => onNavigate(`/scholar/${encodeURIComponent(slug)}`)}
                        onTrackLinkPress={(tr) => onNavigate(`/track/${encodeURIComponent(tr.id)}`)}
                        onOpenMenu={onOpenMenu}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {newReleasesData.books.length > 0 ? (
                <section>
                  <h2 style={{ margin: '0 0 14px', color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: 600 }}>
                    Newly added books
                  </h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isWide
                        ? 'repeat(5, minmax(0, 1fr))'
                        : isDesktop
                        ? 'repeat(4, minmax(0, 1fr))'
                        : 'repeat(2, minmax(0, 1fr))',
                      gap: 20,
                    }}
                  >
                    {newReleasesData.books.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className="lawaih-borderless-card"
                        onClick={() => onNavigate(`/book/${encodeURIComponent(b.id)}`)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          backgroundColor: 'transparent',
                          border: 'none',
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div
                          style={{
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '3 / 4',
                            borderRadius: 8,
                            overflow: 'hidden',
                            marginBottom: 12,
                            backgroundColor: LAWAIH_TOKENS.bgSurface,
                          }}
                        >
                          <SmartArtwork
                            seedId={b.id}
                            uri={b.cover_url}
                            title={b.title}
                            subtitle={b.author?.name}
                            subject={b.category}
                            categoryHint="books"
                            variant="book"
                            size={180}
                            fill
                            borderRadius={8}
                          />
                          <div
                            className="lawaih-art-scrim"
                            style={{
                              position: 'absolute',
                              inset: 0,
                              backgroundColor: LAWAIH_TOKENS.bgSurface,
                              opacity: 0,
                              transition: 'opacity 180ms ease',
                              pointerEvents: 'none',
                            }}
                          />
                        </div>
                        <div
                          dir={getUiTextDir()}
                          title={b.title}
                          style={{
                            ...ONE_LINE_STYLE,
                            color: LAWAIH_TOKENS.textHeading,
                            fontSize: 14,
                            fontWeight: 600,
                            textAlign: getUiTextAlign(),
                          }}
                        >
                          <bdi style={{ unicodeBidi: 'isolate' }}>{formatMinimalBookTitle(b.title, 34)}</bdi>
                        </div>
                        <div
                          dir={getUiTextDir()}
                          title={b.author?.name || 'Classical Library'}
                          style={{
                            ...ONE_LINE_STYLE,
                            color: LAWAIH_TOKENS.textSubdued,
                            fontSize: 12,
                            marginTop: 4,
                            textAlign: getUiTextAlign(),
                          }}
                        >
                          <bdi style={{ unicodeBidi: 'isolate' }}>
                            {formatMinimalProfileName(b.author?.name || 'Classical Library', 24)}
                          </bdi>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW 3: CHARTS (/explore/charts)
  // ==========================================================================
  if (mode === 'charts') {
    const playAllChartTracks = () => {
      if (chartTrackItems.length === 0) return;
      const list = chartTrackItems.map((c) => c.track);
      playTrack(list[0], list);
    };

    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgCanvas, padding: pagePadding }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          {renderBreadcrumb('Charts')}

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              marginBottom: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 600 }}>
                Charts
              </h1>
              {chartCountry !== 'GLOBAL' && chartIsGlobalFallback ? (
                <span
                  style={{
                    padding: '3px 10px',
                    borderRadius: 9999,
                    border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    color: LAWAIH_TOKENS.accentPrimaryHover,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Showing global fallback
                </span>
              ) : null}
            </div>

            {/* Country Selector + Play Top Chart */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <select
                aria-label="Select chart region"
                value={chartCountry}
                onChange={(e) => setChartCountry(e.target.value)}
                style={{
                  height: 36,
                  padding: '0 14px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {chartCountries.map((c) => (
                  <option key={c.code} value={c.code} style={{ backgroundColor: LAWAIH_TOKENS.bgSurface, color: LAWAIH_TOKENS.textPrimary }}>
                    {c.label}
                  </option>
                ))}
              </select>

              {chartType === 'tracks' && chartTrackItems.length > 0 ? (
                <button
                  type="button"
                  onClick={playAllChartTracks}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.accentPrimary,
                    color: LAWAIH_TOKENS.accentOnPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons aria-hidden={true} name="play" size={14} color={LAWAIH_TOKENS.accentOnPrimary} />
                  <span>Play chart</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Controls Bar: Period (Daily|Weekly|Monthly) + Entity (Top Tracks | Top Creators) */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                borderRadius: 9999,
                padding: 4,
                gap: 2,
              }}
            >
              {(['daily', 'weekly', 'monthly'] as const).map((p) => {
                const active = chartPeriod === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setChartPeriod(p)}
                    style={{
                      minHeight: 38,
                      padding: '8px 14px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: active ? LAWAIH_TOKENS.accentPrimary : 'transparent',
                      color: active ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textSecondary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textTransform: 'capitalize',
                    }}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'inline-flex', gap: 8 }}>
              {[
                { id: 'tracks' as const, label: 'Top 100 tracks' },
                { id: 'creators' as const, label: 'Top creators' },
              ].map((t) => {
                const active = chartType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setChartType(t.id)}
                    style={{
                      minHeight: 38,
                      padding: '8px 14px',
                      borderRadius: 9999,
                      border: `1px solid ${active ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: active ? LAWAIH_TOKENS.bgSurfaceHover : LAWAIH_TOKENS.bgSurface,
                      color: active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chart Scope, Update Time & Plain Ranking Explanation */}
          {(() => {
            const scopeToDescribe = chartDisplayedScope || {
              period: chartPeriod,
              country: chartCountry,
              type: chartType,
            };
            const scopeCountryLabel =
              chartCountries.find((c) => c.code === scopeToDescribe.country)?.label ||
              scopeToDescribe.country;
            const requestedCountryLabel =
              chartCountries.find((c) => c.code === chartCountry)?.label || chartCountry;
            const periodLabel =
              scopeToDescribe.period.charAt(0).toUpperCase() + scopeToDescribe.period.slice(1);
            const typeLabel =
              scopeToDescribe.type === 'creators' ? 'Top creators' : 'Top 100 tracks';
            const updatedLabel = formatChartTimestamp(chartComputedAt);
            const hasExistingItems =
              chartType === 'tracks'
                ? chartTrackItems.length > 0
                : chartCreatorItems.length > 0;
            const isShowingStaleScope =
              chartsLoading &&
              chartDisplayedScope &&
              (chartDisplayedScope.period !== chartPeriod ||
                chartDisplayedScope.country !== chartCountry ||
                chartDisplayedScope.type !== chartType);

            return (
              <>
                <div
                  data-testid="explore-charts-meta"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 12,
                    color: LAWAIH_TOKENS.textSecondary,
                    fontSize: 13,
                  }}
                >
                  <span>
                    Scope: <strong style={{ color: LAWAIH_TOKENS.textPrimary }}>{scopeCountryLabel} · {periodLabel} · {typeLabel}</strong>
                    {updatedLabel ? ` · Updated ${updatedLabel}` : ''}
                  </span>
                  <span>Ranked by verified completions and listener reach.</span>
                </div>

                {isShowingStaleScope ? (
                  <div
                    role="status"
                    data-testid="explore-charts-updating"
                    style={{
                      marginBottom: 12,
                      padding: '10px 14px',
                      borderRadius: 10,
                      backgroundColor: LAWAIH_TOKENS.bgSurface,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                    }}
                  >
                    Updating chart for {requestedCountryLabel} · {chartPeriod} · {chartType === 'creators' ? 'Top creators' : 'Top 100 tracks'}. Showing last completed {scopeCountryLabel} · {scopeToDescribe.period} chart below.
                  </div>
                ) : chartsError ? (
                  <div
                    role="alert"
                    style={{
                      marginBottom: 12,
                      padding: '10px 14px',
                      borderRadius: 10,
                      backgroundColor: LAWAIH_TOKENS.bgSurface,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      color: LAWAIH_TOKENS.stateDanger,
                      fontSize: 13,
                    }}
                  >
                    {chartsError}
                  </div>
                ) : null}

                {/* Chart Body (keeps last completed chart visible while changing filters) */}
                <div
                  style={{
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                    borderRadius: 12,
                    overflow: 'hidden',
                    opacity: isShowingStaleScope ? 0.72 : 1,
                    transition: 'opacity 150ms ease',
                  }}
                >
                  {chartsLoading && !hasExistingItems ? (
              <div
                data-testid="explore-charts-skeleton"
                style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <SkeletonBlock width={32} height={18} borderRadius={4} />
                    <SkeletonBlock width={44} height={44} borderRadius={6} />
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <SkeletonBlock width="62%" height={14} borderRadius={4} />
                      <SkeletonBlock width="38%" height={11} borderRadius={4} />
                    </div>
                  </div>
                ))}
              </div>
            ) : chartType === 'tracks' ? (
              chartTrackItems.length === 0 ? (
                <div style={{ padding: 48, textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 14 }}>
                  No ranked tracks available for this window yet. Try switching region to Global.
                </div>
              ) : (
                chartTrackItems.map((entry) => {
                  const t = entry.track;
                  const isActive = playback.currentTrack?.id === t.id;
                  const deltaColor =
                    entry.rank_delta > 0 ? LAWAIH_TOKENS.accentPrimaryHover : entry.rank_delta < 0 ? LAWAIH_TOKENS.textSubdued : LAWAIH_TOKENS.textSecondary;
                  const deltaGlyph =
                    entry.rank_delta > 0 ? `▲ ${entry.rank_delta}` : entry.rank_delta < 0 ? `▼ ${Math.abs(entry.rank_delta)}` : '•';

                  return (
                    <div
                      key={`${entry.rank}-${t.id}`}
                      onClick={() => playTrack(t, chartTrackItems.map((x) => x.track))}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 14px',
                        borderBottom: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: isActive ? LAWAIH_TOKENS.bgSurface : 'transparent',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) e.currentTarget.style.backgroundColor = LAWAIH_TOKENS.bgSurface;
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      {/* Rank + Delta */}
                      <div
                        style={{
                          ...TABULAR_NUMS_STYLE,
                          width: 46,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            color: isActive ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textPrimary,
                            fontSize: 14,
                            fontWeight: 600,
                          }}
                        >
                          {entry.rank}
                        </span>
                        <span style={{ color: deltaColor, fontSize: 11, fontWeight: 600 }}>
                          {deltaGlyph}
                        </span>
                      </div>

                      {/* Artwork */}
                      <div style={{ width: 44, height: 44, borderRadius: 6, overflow: 'hidden', flexShrink: 0 }}>
                        <SmartArtwork
                          uri={t.cover_url || t.reciter?.avatar_url}
                          title={t.title}
                          subtitle={t.reciter?.name}
                          categoryHint={t.category?.slug || t.category_slug}
                          size={44}
                          borderRadius={6}
                        />
                      </div>

                      {/* Track Title & Creator */}
                      <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                        <button
                          type="button"
                          aria-label={`${isActive && playback.isPlaying ? 'Pause' : 'Play'} ${t.title}`}
                          dir={getUiTextDir()}
                          onClick={(e) => {
                            e.stopPropagation();
                            playTrack(t, chartTrackItems.map((x) => x.track));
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
                            color: isActive ? LAWAIH_TOKENS.accentPrimaryHover : LAWAIH_TOKENS.textPrimary,
                            fontSize: 14,
                            fontWeight: 600,
                            textAlign: getUiTextAlign(),
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          <bdi style={{ unicodeBidi: 'isolate' }}>{t.title}</bdi>
                        </button>
                        <div
                          style={{
                            color: LAWAIH_TOKENS.textSubdued,
                            fontSize: 12,
                            marginTop: 2,
                            textAlign: 'left',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {t.reciter?.name || 'Taffarus'}
                          {t.category?.name ? ` · ${t.category.name}` : ''}
                        </div>
                      </div>

                      {/* Duration */}
                      {isDesktop ? (
                        <span
                          style={{
                            ...TABULAR_NUMS_STYLE,
                            color: LAWAIH_TOKENS.textSubdued,
                            fontSize: 13,
                            flexShrink: 0,
                          }}
                        >
                          {formatDuration(t.duration_sec, Boolean(t.is_live_stream))}
                        </span>
                      ) : null}

                      {/* Unified ⋮ Menu */}
                      <button
                        type="button"
                        aria-label={`More options for ${t.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          onOpenMenu(t, { x: rect.right, y: rect.bottom });
                        }}
                        style={{
                          minWidth: 40,
                          minHeight: 40,
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          border: 'none',
                          background: 'transparent',
                          color: LAWAIH_TOKENS.textSubdued,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Ionicons name="ellipsis-vertical" size={16} color="currentColor" />
                      </button>
                    </div>
                  );
                })
              )
            ) : chartCreatorItems.length === 0 ? (
              <div style={{ padding: 48, textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 14 }}>
                No ranked scholars available for this region yet. Try switching region to Global.
              </div>
            ) : (
              chartCreatorItems.map((entry) => {
                const c = entry.creator;
                const roleLabel = getScholarRoleLabel(resolveScholarRole(c));
                const avatar = getCanonicalScholarAvatar(c);
                return (
                  <button
                    key={`${entry.rank}-${c.id}`}
                    type="button"
                    onClick={() => onNavigate(`/scholar/${encodeURIComponent(c.slug || slugifyLabel(c.name))}`)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      padding: '12px 16px',
                      border: 'none',
                      borderBottom: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = LAWAIH_TOKENS.bgSurface;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        ...TABULAR_NUMS_STYLE,
                        width: 34,
                        textAlign: 'center',
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {entry.rank}
                    </span>
                    <div style={{ width: 46, height: 46, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
                      <SmartArtwork
                        uri={avatar}
                        title={c.name}
                        categoryHint={c.slug}
                        variant="scholar"
                        isPortrait
                        size={46}
                        borderRadius={23}
                      />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {c.name}
                      </div>
                      <div style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 12, marginTop: 2 }}>
                        {roleLabel}
                        {c.monthly_listeners_display ? ` · ${c.monthly_listeners_display}` : ''}
                      </div>
                    </div>
                    <Ionicons aria-hidden={true} name="chevron-forward" size={17} color={LAWAIH_TOKENS.textSubdued} />
                  </button>
                );
              })
            )}
                </div>
              </>
            );
          })()}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW 4: ALL MOODS & GENRES (/explore/moods)
  // ==========================================================================
  if (mode === 'moods') {
    const groups: { title: string; note?: string; items: ExploreTag[] }[] = [
      {
        title: 'Listening goals',
        note: 'Choose a focus or spiritual state for your session.',
        items: groupedTags.mood,
      },
      {
        title: 'Islamic occasions',
        note: 'Recordings organized for specific days and seasons.',
        items: groupedTags.occasion,
      },
      { title: 'Genres & categories', items: groupedTags.genre },
      { title: 'Languages', items: groupedTags.language },
    ];

    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgCanvas, padding: pagePadding }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          {renderBreadcrumb('Moods & occasions')}
          <h1 style={{ margin: '0 0 24px', color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 600 }}>
            Moods &amp; occasions
          </h1>

          {groups.map((grp) => (
            <section key={grp.title} style={{ marginBottom: 28 }}>
              <h2 style={{ margin: '0 0 4px', color: LAWAIH_TOKENS.textPrimary, fontSize: 18, fontWeight: 600 }}>
                {grp.title}
              </h2>
              {grp.note ? (
                <p style={{ margin: '0 0 12px', color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>
                  {grp.note}
                </p>
              ) : (
                <div style={{ marginBottom: 12 }} />
              )}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isWide
                    ? 'repeat(4, minmax(0, 1fr))'
                    : isDesktop
                    ? 'repeat(3, minmax(0, 1fr))'
                    : 'repeat(2, minmax(0, 1fr))',
                  gap: 12,
                }}
              >
                {grp.items.map((tag, idx) => renderMoodTile(tag, idx))}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW 5: MOOD DETAIL (/explore/moods/:slug)
  // ==========================================================================
  const tag = moodDetail?.tag || DEFAULT_EXPLORE_TAGS.find((t) => t.slug === moodSlug);
  const moodTracks = moodDetail?.tracks || [];

  return (
    <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgCanvas, padding: pagePadding }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        {renderBreadcrumb(tag?.label || moodSlug || 'Mood')}

        {/* Open Editorial Mood Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            padding: '12px 0 20px',
            marginBottom: 16,
          }}
        >
          <div>
            <h1 style={{ margin: '0 0 4px', color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 600 }}>
              {tag?.label || moodSlug}
            </h1>
            <div style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 13 }}>
              {moodTracks.length} verified Ahl-us-Sunnah recordings
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              disabled={moodTracks.length === 0}
              onClick={() => moodTracks[0] && playTrack(moodTracks[0], moodTracks)}
              style={{
                height: 38,
                padding: '0 18px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: moodTracks.length > 0 ? 'pointer' : 'default',
              }}
            >
              <Ionicons aria-hidden={true} name="play" size={15} color={LAWAIH_TOKENS.accentOnPrimary} />
              <span>Play all</span>
            </button>
            <button
              type="button"
              disabled={moodTracks.length === 0}
              onClick={() => moodTracks[0] && startTrackMix(moodTracks[0])}
              style={{
                height: 38,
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
                cursor: moodTracks.length > 0 ? 'pointer' : 'default',
              }}
            >
              <Ionicons aria-hidden={true} name="radio-outline" size={15} color={LAWAIH_TOKENS.accentPrimaryHover} />
              <span>Start mix</span>
            </button>
          </div>
        </div>

        <div
          style={{
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: '6px 8px',
          }}
        >
          {moodLoading ? (
            <div style={{ padding: 36, textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 13 }}>
              Loading tracks…
            </div>
          ) : moodTracks.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: LAWAIH_TOKENS.textSubdued, fontSize: 13 }}>
              No verified tracks tagged for this collection yet.
            </div>
          ) : (
            moodTracks.map((track, idx) => (
              <EncoreTrackRow
                key={track.id}
                track={track}
                index={idx}
                queue={moodTracks}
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
