import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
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
  isRtlText,
  slugifyLabel,
} from '../constants/encoreTheme';
import {
  getCategoryThumbnail,
  isGarbageTrack,
  selectDiverseByScholar,
} from '../data/categoryThumbnails';
import { useLawaih } from '../context/LawaihContext';
import { LiveStream, Reciter, Track } from '../types/catalog';
import { EncoreCard } from '../components/encore/EncoreCard';
import { HorizontalShelf } from '../components/encore/HorizontalShelf';
import { RadioMixCard } from '../components/encore/RadioMixCard';
import { TrendingNowShelf } from '../components/encore/TrendingNowShelf';
import { formatMinimalProfileName, formatMinimalTitle, ONE_LINE_STYLE } from '../utils/minimalDisplay';
import { BooksCategoryBrowseView, CategoryBrowseView } from '../components/CategoryBrowseView';
import { observeShelfImpression, telemetryService } from '../services/telemetryService';
import {
  buildLocalTrendingNowFeed,
  fetchTrendingNowFeed,
} from '../services/recommendationService';
import {
  isDirectoryScholar,
  normalizeAuthorName,
  normalizeBookTitle,
  resolveScholarAvatar,
  resolveScholarRole,
} from '../utils/catalogHygiene';
import { LAWAIH_TOKENS, TABULAR_NUMS_STYLE } from '../theme/tokens';
import { Z_INDEX } from '../theme/zIndex';
import { HOME_TADABBUR_MODULES } from '../utils/phase1ShellLogic';
import { SmartArtwork } from '../components/SmartArtwork';
import { getSnapshot, subscribe } from '../store/playbackProgressStore';
import { formatDuration, formatPosition } from '../utils/formatDuration';
import { SolarIcon, type SolarIconName } from '../components/icons/SolarIcons';
import { useComfortMode } from '../features/comfort/ComfortModeProvider';
import { useUiPreferences } from '../features/preferences/uiPreferences';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const LivingHomeHero = lazyWithRetry(() =>
  import('../features/home/LivingHomeHero').then((m) => ({ default: m.LivingHomeHero }))
);
const ComfortHomeView = lazyWithRetry(() =>
  import('../features/comfort/ComfortHomeView').then((m) => ({ default: m.ComfortHomeView }))
);

const ObservedShelfSlot: React.FC<{
  track: Track;
  shelfId: string;
  position: number;
  children: React.ReactNode;
}> = ({ track, shelfId, position, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    return observeShelfImpression(ref.current, track, shelfId, position);
  }, [track, shelfId, position]);
  return <div ref={ref}>{children}</div>;
};

interface HomeScreenProps {
  onNavigate: (path: string) => void;
  onOpenMenu: (track: Track, coords?: { x: number; y: number }) => void;
}

interface RadioShelfItem {
  id: string;
  title: string;
  subtitle: string;
  badge: 'RADIO' | 'MIX' | 'LIVE';
  imageUri?: string | null;
  isPortrait: boolean;
  categoryHint?: string;
  isLive: boolean;
  liveStream?: LiveStream;
  reciter?: Reciter;
  tracks?: Track[];
  targetPath: string;
}

const PRIMARY_CHIPS = [
  { key: 'all', label: 'All', path: '/' },
  { key: 'quran', label: 'Quran', path: '/quran' },
  { key: 'bayans', label: 'Bayans', path: '/bayans' },
  { key: 'naats', label: 'Naat & Nasheed', path: '/naats' },
  { key: 'books', label: 'Books', path: '/books' },
] as const;

function matchesCategoryHint(track: Track, keywords: string[]): boolean {
  const slug = (track.category?.slug || '').toLowerCase();
  const name = (track.category?.name || '').toLowerCase();
  const album = (track.album_or_collection || '').toLowerCase();
  return keywords.some((k) => slug.includes(k) || name.includes(k) || album.includes(k));
}

function normalizeTrackDedupeKey(t: Track): string {
  const normTitle = (t.title || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 48);
  const scholarKey = (t.reciter_id || t.reciter?.slug || t.reciter?.name || '').toLowerCase().trim();
  return `${normTitle}::${scholarKey}`;
}

/**
 * Strict Per-Shelf + Cross-Shelf Visual Diversity:
 * - Never repeats a track ID or normalized title+scholar already rendered in an earlier Home shelf
 * - Max 1 card per scholar AND max 1 card per artwork/portrait URI in any horizontal Home row
 */
function dedupeShelfTracks(
  tracks: Track[],
  max = 10,
  renderedTrackIds?: Set<string>,
  renderedTitleKeys?: Set<string>
): Track[] {
  const seenScholars = new Set<string>();
  const seenCovers = new Set<string>();
  const localTitleKeys = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (!t || !t.id) continue;
    if (renderedTrackIds?.has(t.id)) continue;
    const titleKey = normalizeTrackDedupeKey(t);
    if (renderedTitleKeys?.has(titleKey) || localTitleKeys.has(titleKey)) continue;
    const scholarKey = (
      t.reciter_id ||
      t.reciter?.slug ||
      t.reciter?.name ||
      t.id
    )
      .toLowerCase()
      .trim();
    const resolvedPortrait = resolveScholarAvatar(t.reciter);
    const coverKey = (t.cover_url || resolvedPortrait || '').trim().toLowerCase();
    if (seenScholars.has(scholarKey)) continue;
    if (coverKey && seenCovers.has(coverKey)) continue;
    seenScholars.add(scholarKey);
    localTitleKeys.add(titleKey);
    if (coverKey) seenCovers.add(coverKey);
    out.push(t);
    if (out.length >= max) break;
  }
  if (renderedTrackIds && renderedTitleKeys) {
    for (const t of out) {
      renderedTrackIds.add(t.id);
      renderedTitleKeys.add(normalizeTrackDedupeKey(t));
    }
  }
  return out;
}

function resolveSurahReadTarget(track?: Track | null): { path: string; label: string } {
  if (track?.surah_number && track.surah_number >= 1 && track.surah_number <= 114) {
    return { path: `/quran/${track.surah_number}`, label: 'Read Surah' };
  }
  if (track && /\b(surah\s+)?al[- ]?fatihah\b/i.test(track.title || '')) {
    return { path: '/quran/1', label: 'Read Surah' };
  }
  return { path: '/tadabbur/quran', label: 'Read Quran' };
}

function selectStarterTrack(tracks: Track[]): Track | null {
  const playable = tracks.filter(
    (t) =>
      t &&
      !t.is_live_stream &&
      Boolean(t.audio_64k_url || t.audio_320k_url) &&
      !isGarbageTrack(t)
  );
  if (playable.length === 0) return null;

  const isFatihah = (t: Track) =>
    t.surah_number === 1 || /\b(surah\s+)?al[- ]?fatihah\b/i.test(t.title || '');
  const fatihahQuran = playable.find(
    (t) => isFatihah(t) && matchesCategoryHint(t, ['quran', 'tilawat'])
  );
  if (fatihahQuran) return fatihahQuran;
  const fatihahAny = playable.find(isFatihah);
  if (fatihahAny) return fatihahAny;

  const surahTrack = playable.find(
    (t) => Boolean(t.surah_number && t.surah_number >= 1 && t.surah_number <= 114) && t.duration_sec > 0
  );
  if (surahTrack) return surahTrack;

  const curatedTrack = playable.find(
    (t) => t.duration_sec > 0 && matchesCategoryHint(t, ['quran', 'tafsir', 'bayan'])
  );
  return curatedTrack || playable[0];
}

// Home displays whole seconds. Buffering and sub-second ticks need no repaint.
const positionSeconds = () => Math.floor(getSnapshot().positionMillis / 1000);
const durationSeconds = () => Math.floor(getSnapshot().durationMillis / 1000);
const zeroSeconds = () => 0;

const HomeResumeRow: React.FC<{
  track: Track;
  isPlaying: boolean;
  isDownloaded: boolean;
  sourceLabel?: string;
  isDesktop: boolean;
  onToggleResume: () => void;
  onNavigate: (path: string) => void;
  onDismiss?: () => void;
}> = ({
  track,
  isPlaying,
  isDownloaded,
  sourceLabel,
  isDesktop,
  onToggleResume,
  onNavigate,
  onDismiss,
}) => {
  const posSec = React.useSyncExternalStore(subscribe, positionSeconds, zeroSeconds);
  const durSec = React.useSyncExternalStore(subscribe, durationSeconds, zeroSeconds)
    || Math.max(0, Math.floor(track.duration_sec || 0));
  const heading = isPlaying ? 'Now playing' : 'Continue listening';
  const action = isPlaying ? 'Pause' : posSec > 0 ? 'Resume' : 'Play';
  const remSec = durSec > 0 ? Math.max(0, durSec - posSec) : 0;
  const pct = durSec > 0 ? Math.min(100, Math.max(0, (posSec / durSec) * 100)) : 0;

  const shortTitle = formatMinimalTitle(track.title, track.reciter?.name, 44);
  const shortReciter = formatMinimalProfileName(track.reciter?.name, 26);
  const metaParts: string[] = [];
  if (shortReciter) metaParts.push(shortReciter);
  if (durSec > 0) metaParts.push(`${formatPosition(posSec)} / ${formatPosition(durSec)}`);
  else if (posSec > 0) metaParts.push(formatPosition(posSec));
  else if (isDownloaded) metaParts.push('Downloaded');
  const sourceText = metaParts.join(' · ') || 'Saved recording';

  const readTarget = resolveSurahReadTarget(track);
  const showReadSurah = readTarget.label === 'Read Surah';

  return (
    <section
      aria-label={heading}
      data-testid="home-resume-row"
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h2
          style={{
            margin: 0,
            color: LAWAIH_TOKENS.textHeading,
            fontSize: isDesktop ? 20 : 18,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            lineHeight: 1.25,
          }}
        >
          {heading}
        </h2>
        {onDismiss ? (
          <button
            type="button"
            data-testid="home-resume-dismiss"
            aria-label="Dismiss continue listening"
            title="Dismiss"
            onClick={onDismiss}
            style={{
              width: 30,
              height: 30,
              padding: 0,
              border: 'none',
              borderRadius: 9999,
              background: 'transparent',
              color: LAWAIH_TOKENS.textSubdued,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
          </button>
        ) : null}
      </div>
      <div
        className="taffarus-resume-card"
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 12,
          maxWidth: 672,
          backgroundColor: LAWAIH_TOKENS.bgSurface,
          border: 'none',
          padding: isDesktop ? '16px 18px 18px' : '14px 14px 16px',
          display: 'flex',
          flexWrap: isDesktop ? 'nowrap' : 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: isDesktop ? '1 1 220px' : '1 1 100%' }}>
          <SmartArtwork
            uri={track.cover_url}
            scholarAvatarUri={track.reciter?.avatar_url}
            seedId={track.id}
            variant="track"
            title={track.title}
            subtitle={track.reciter?.name}
            categoryHint={track.category?.slug || track.category_slug}
            size={56}
            borderRadius={8}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <button
              type="button"
              onClick={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                margin: 0,
                textAlign: 'left',
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 15,
                fontWeight: 600,
                lineHeight: 1.3,
                cursor: 'pointer',
                ...ONE_LINE_STYLE,
              }}
              title={track.title}
            >
              <bdi style={{ unicodeBidi: 'isolate' }}>{shortTitle}</bdi>
            </button>
            <div
              title={track.reciter?.name || sourceText}
              style={{
                ...TABULAR_NUMS_STYLE,
                ...ONE_LINE_STYLE,
                marginTop: 3,
                color: LAWAIH_TOKENS.textSubdued,
                fontSize: 13,
                lineHeight: 1.35,
              }}
            >
              <bdi style={{ unicodeBidi: 'isolate' }}>{sourceText}</bdi>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {showReadSurah ? (
            <button
              type="button"
              className="taffarus-chip"
              onClick={() => onNavigate(readTarget.path)}
              style={{
                minHeight: 38,
                padding: '0 16px',
                borderRadius: 9999,
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                border: 'none',
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {readTarget.label}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="home-resume-button"
            aria-label={`${action} ${track.title}`}
            onClick={onToggleResume}
            style={{
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.textPrimary,
              color: LAWAIH_TOKENS.bgVoid,
              fontSize: 13,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <SolarIcon
              name={isPlaying ? 'pause' : 'play'}
              weight="BoldDuotone"
              size={15}
              color="currentColor"
            />
            <span>{action}</span>
          </button>
        </div>

        {durSec > 0 ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 3,
              backgroundColor: LAWAIH_TOKENS.borderSubtle,
            }}
          >
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                backgroundColor: LAWAIH_TOKENS.textPrimary,
              }}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  onOpenMenu,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const { comfortView } = useComfortMode();
  const uiPrefs = useUiPreferences();
  const [heroDismissed, setHeroDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage?.getItem('taffarus_home_hero_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [resumeDismissed, setResumeDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage?.getItem('taffarus_home_resume_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const handleDismissHero = useCallback(() => {
    setHeroDismissed(true);
    try {
      window.sessionStorage?.setItem('taffarus_home_hero_dismissed', '1');
    } catch {
      // ignore
    }
  }, []);
  const handleDismissResume = useCallback(() => {
    setResumeDismissed(true);
    try {
      window.sessionStorage?.setItem('taffarus_home_resume_dismissed', '1');
    } catch {
      // ignore
    }
  }, []);

  const {
    catalog,
    isCatalogLoading,
    catalogError,
    isOnline,
    refreshCatalog,
    playback,
    playTrack,
    playLiveStream,
    togglePlayPause,
    downloads,
    recentTrackIds,
    onboarding,
    personalizedFeed,
    homeRecFeed,
    feedSeed,
    recordSeenHomeTracks,
    loadHomeFeed,
    refreshHomeFeed,
  } = useLawaih();

  useEffect(() => {
    void loadHomeFeed();
  }, [loadHomeFeed]);

  const [activePill, setActivePill] = useState<string>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef<number | null>(null);
  const homeRootRef = useRef<HTMLDivElement | null>(null);
  const [apiTrendingTracks, setApiTrendingTracks] = useState<Track[] | null>(null);

  const handlePullRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setPullDistance(0);
    try {
      await refreshHomeFeed();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, refreshHomeFeed]);

  // Filter out any garbage/test filenames ("n1", "Track 2", "Greentech", <= 3 chars) globally on Home
  const allTracks = useMemo(
    () => (catalog?.tracks || []).filter((t) => !isGarbageTrack(t)),
    [catalog?.tracks]
  );
  const resumeTrack = useMemo(() => {
    if (playback.currentTrack && !playback.currentTrack.is_live_stream) {
      return playback.currentTrack;
    }
    return null;
  }, [playback.currentTrack]);
  const starterTrack = useMemo(() => selectStarterTrack(allTracks), [allTracks]);
  const isResumeDownloaded = useMemo(() => {
    if (!resumeTrack) return false;
    return downloads.some((d) => d.trackId === resumeTrack.id);
  }, [downloads, resumeTrack]);
  const allReciters = useMemo(
    () => (catalog?.reciters || []).filter((r) => isDirectoryScholar(r)),
    [catalog?.reciters]
  );
  const allBooks = catalog?.books || [];
  const allStreams = catalog?.liveStreams || [];

  const showHeroStrip = uiPrefs.showHomeRecommendations && !heroDismissed;
  const showResumeSection = uiPrefs.showHomeRecommendations && !resumeDismissed;

  const prevTrendingIdsRef = useRef<string[]>([]);
  const localTrendingTracks = useMemo(
    () =>
      buildLocalTrendingNowFeed({
        seed: feedSeed,
        catalog,
        preferredScholarIds: onboarding.scholarIds,
        preferredLanguages: onboarding.languages,
        excludeTopIds: prevTrendingIdsRef.current.slice(0, 4),
        limit: 36,
      }),
    [feedSeed, catalog, onboarding.scholarIds, onboarding.languages]
  );

  useEffect(() => {
    let active = true;
    if (allTracks.length === 0) return;
    fetchTrendingNowFeed({
      actorId: telemetryService.getUserId(),
      seed: feedSeed,
      catalog,
      preferredScholarIds: onboarding.scholarIds,
      preferredLanguages: onboarding.languages,
      excludeTopIds: prevTrendingIdsRef.current.slice(0, 4),
      limit: 36,
    })
      .then((res) => {
        if (active && res.length >= 12) {
          prevTrendingIdsRef.current = res.slice(0, 12).map((t) => t.id);
          setApiTrendingTracks(res);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allTracks.length, feedSeed, catalog, onboarding.scholarIds, onboarding.languages]);

  const trendingNowTracks = useMemo(
    () => (apiTrendingTracks && apiTrendingTracks.length >= 12
        ? apiTrendingTracks : localTrendingTracks)
      .filter(track => track.id !== (resumeTrack || starterTrack)?.id),
    [apiTrendingTracks, localTrendingTracks, resumeTrack, starterTrack]
  );

  useEffect(() => {
    if (trendingNowTracks.length > 0) {
      recordSeenHomeTracks(trendingNowTracks.slice(0, 12).map((t) => t.id));
    }
  }, [trendingNowTracks, recordSeenHomeTracks]);

  // Prioritize user's chosen onboarding scholars & verified scholars with real portraits
  const featuredReciters = useMemo(() => {
    const chosenSet = new Set(onboarding.scholarIds || []);
    const chosen = allReciters.filter((r) => chosenSet.has(r.id));
    const khr = allReciters.filter(
      (r) => r.slug === 'allama-khadim-hussain-rizvi' && !chosenSet.has(r.id)
    );
    const withPhoto = allReciters.filter(
      (r) =>
        Boolean(resolveScholarAvatar(r)) &&
        !chosenSet.has(r.id) &&
        r.slug !== 'allama-khadim-hussain-rizvi'
    );
    const withoutPhoto = allReciters.filter(
      (r) => !resolveScholarAvatar(r) && !chosenSet.has(r.id) && r.slug !== 'allama-khadim-hussain-rizvi'
    );
    return [...chosen, ...khr, ...withPhoto, ...withoutPhoto];
  }, [allReciters, onboarding.scholarIds]);

  // Prioritize books matching user's chosen languages
  const personalizedBooks = useMemo(() => {
    const apiBooks = personalizedFeed?.pickedForYouBooks || [];
    const chosenLangs = new Set((onboarding.languages || []).map((l) => l.toLowerCase()));
    const combined = [...apiBooks, ...allBooks];
    const seen = new Set<string>();
    const deduped = combined.filter((b) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    });
    return [...deduped].sort((a, b) => {
      const aLang = chosenLangs.size > 0 && chosenLangs.has((a.language || '').toLowerCase()) ? 2 : 0;
      const bLang = chosenLangs.size > 0 && chosenLangs.has((b.language || '').toLowerCase()) ? 2 : 0;
      const aCover = a.cover_url ? 1 : 0;
      const bCover = b.cover_url ? 1 : 0;
      const aAuthor = a.author?.name ? 1 : 0;
      const bAuthor = b.author?.name ? 1 : 0;
      return (bLang + bCover * 2 + bAuthor) - (aLang + aCover * 2 + aAuthor);
    });
  }, [allBooks, onboarding.languages, personalizedFeed]);

  const tracksByReciter = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of allTracks) {
      if (!t.reciter_id) continue;
      const list = map.get(t.reciter_id);
      if (list) list.push(t);
      else map.set(t.reciter_id, [t]);
    }
    return map;
  }, [allTracks]);

  // Single cross-shelf deduplication pass (renderedTrackIds + renderedTitleKeys)
  // seeded with Trending Now tracks so zero tracks repeat across shelves.
  const { primaryRecShelf, pickedForYouTracks, recentTracks, bayanAndTrending, latestReleases } = useMemo(() => {
    const renderedTrackIds = new Set<string>();
    const renderedTitleKeys = new Set<string>();

    const lead = resumeTrack || starterTrack;
    for (const tr of lead ? [lead, ...trendingNowTracks] : trendingNowTracks) {
      renderedTrackIds.add(tr.id);
      renderedTitleKeys.add(normalizeTrackDedupeKey(tr));
    }

    const minVisible = isDesktop ? 5 : 1;

    // 1. Primary temporal/recommendation shelf (e.g. Maghrib & Evening Reflections)
    const rawPrimary = homeRecFeed?.shelves?.[0] || null;
    const primaryCandidates = (rawPrimary?.tracks || []).filter((t) => !isGarbageTrack(t));
    const primaryTracks = dedupeShelfTracks(
      primaryCandidates,
      10,
      renderedTrackIds,
      renderedTitleKeys
    );
    const resolvedPrimary =
      rawPrimary && primaryTracks.length >= minVisible
        ? { ...rawPrimary, tracks: primaryTracks }
        : null;

    // 2. Picked For You
    const chosenScholars = new Set(onboarding.scholarIds || []);
    const chosenLangs = new Set((onboarding.languages || []).map((l) => l.toLowerCase()));
    let resolvedPicked: Track[] = [];
    if (
      chosenScholars.size > 0 ||
      chosenLangs.size > 0 ||
      Boolean(personalizedFeed?.pickedForYouTracks?.length)
    ) {
      const apiTracks = (personalizedFeed?.pickedForYouTracks || []).filter(
        (t) => !isGarbageTrack(t) && !renderedTrackIds.has(t.id)
      );
      const localMatched = allTracks.filter((t) => {
        if (renderedTrackIds.has(t.id)) return false;
        if (chosenScholars.has(t.reciter_id)) return true;
        if (chosenLangs.size > 0 && Array.isArray(t.genre_tags)) {
          return t.genre_tags.some((g) => chosenLangs.has(g.toLowerCase()));
        }
        return false;
      });
      const candidatePool = selectDiverseByScholar(
        [...apiTracks, ...localMatched],
        (t) => t.reciter_id || t.reciter?.slug || t.id,
        (t) => Boolean(t.cover_url || resolveScholarAvatar(t.reciter)),
        20
      );
      const candidateSet = dedupeShelfTracks(candidatePool, 10, renderedTrackIds, renderedTitleKeys);
      if (candidateSet.length >= minVisible) {
        resolvedPicked = candidateSet;
      } else {
        candidateSet.forEach((t) => {
          renderedTrackIds.delete(t.id);
          renderedTitleKeys.delete(normalizeTrackDedupeKey(t));
        });
      }
    }

    // 3. Recently Played (only shown when >= 5 clean unique items)
    const trackMap = new Map(allTracks.map((t) => [t.id, t]));
    const rawRecent = recentTrackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t && !renderedTrackIds.has(t.id)));
    const recentCandidates = dedupeShelfTracks(
      selectDiverseByScholar(
        rawRecent,
        (t) => t.reciter_id || t.reciter?.slug || t.id,
        (t) => Boolean(t.cover_url || resolveScholarAvatar(t.reciter)),
        16
      ),
      10,
      renderedTrackIds,
      renderedTitleKeys
    );
    let resolvedRecent: Track[] = [];
    if (recentCandidates.length >= 5) {
      resolvedRecent = recentCandidates;
    } else {
      recentCandidates.forEach((t) => {
        renderedTrackIds.delete(t.id);
        renderedTitleKeys.delete(normalizeTrackDedupeKey(t));
      });
    }

    // 4. Trending Bayans & Recitations (strict category isolation + zero repeats from earlier shelves)
    const bayans = allTracks.filter(
      (t) =>
        !renderedTrackIds.has(t.id) &&
        !renderedTitleKeys.has(normalizeTrackDedupeKey(t)) &&
        matchesCategoryHint(t, ['bayan', 'lecture', 'khutbah', 'sermon', 'fiqah']) &&
        !matchesCategoryHint(t, ['quran', 'tilawat', 'surah', 'naat', 'nasheed', 'kalam', 'tafsir', 'tadabbur']) &&
        !/\b(surah|tilawat|naat|kalam|sabz\s*gumbad|tadabbur|tafsir)\b/i.test(t.title || '')
    );
    const diverseBayans = selectDiverseByScholar(
      bayans,
      (t) => t.reciter_id || t.reciter?.slug || t.id,
      (t) => Boolean(t.cover_url || resolveScholarAvatar(t.reciter)),
      16
    );
    const mergedBayans =
      diverseBayans.length < 10
        ? [
            ...diverseBayans,
            ...selectDiverseByScholar(
              allTracks.filter(
                (t) =>
                  !renderedTrackIds.has(t.id) &&
                  !renderedTitleKeys.has(normalizeTrackDedupeKey(t)) &&
                  !diverseBayans.some(
                    (d) =>
                      (d.reciter_id || d.reciter?.slug || d.id) ===
                      (t.reciter_id || t.reciter?.slug || t.id)
                  )
              ),
              (t) => t.reciter_id || t.reciter?.slug || t.id,
              (t) => Boolean(t.cover_url || resolveScholarAvatar(t.reciter)),
              16
            ),
          ]
        : diverseBayans;
    const resolvedBayans = dedupeShelfTracks(
      mergedBayans,
      10,
      renderedTrackIds,
      renderedTitleKeys
    );

    const latestReleases = allTracks
      .filter(
        (t) =>
          !t.is_live_stream &&
          !renderedTrackIds.has(t.id) &&
          !renderedTitleKeys.has(normalizeTrackDedupeKey(t))
      )
      .sort(
        (a, b) =>
          (b.created_at ? Date.parse(b.created_at) || 0 : 0) -
          (a.created_at ? Date.parse(a.created_at) || 0 : 0)
      );
    const resolvedLatestReleases = dedupeShelfTracks(
      latestReleases,
      10,
      renderedTrackIds,
      renderedTitleKeys
    );

    return {
      primaryRecShelf: resolvedPrimary,
      pickedForYouTracks: resolvedPicked,
      recentTracks: resolvedRecent,
      bayanAndTrending: resolvedBayans,
      latestReleases: resolvedLatestReleases,
    };
  }, [
    allTracks,
    homeRecFeed,
    isDesktop,
    onboarding.languages,
    onboarding.scholarIds,
    personalizedFeed,
    recentTrackIds,
    resumeTrack,
    starterTrack,
    trendingNowTracks,
  ]);

  // Quran recitations and series (strict 1 per scholar/collection, diverse covers)
  const quranAndSeries = useMemo(() => {
    const map = new Map<
      string,
      {
        title: string;
        slug: string;
        scholarKey: string;
        tracks: Track[];
        cover?: string | null;
        subtitle: string;
      }
    >();
    const quranOnly = allTracks.filter(
      (t) =>
        matchesCategoryHint(t, ['quran', 'tilawat', 'surah']) &&
        !matchesCategoryHint(t, ['bayan', 'lecture', 'naat', 'nasheed'])
    );
    for (const t of quranOnly) {
      const col = (t.album_or_collection || t.reciter?.name || t.title).trim();
      const slug = slugifyLabel(col) || t.id;
      const scholarKey = t.reciter_id || t.reciter?.slug || slug;
      if (!map.has(slug)) {
        map.set(slug, {
          title: col,
          slug,
          scholarKey,
          tracks: [t],
          cover: t.cover_url || t.reciter?.avatar_url || null,
          subtitle: t.reciter?.name || 'Quran Tilawat',
        });
      } else {
        map.get(slug)!.tracks.push(t);
      }
    }
    return selectDiverseByScholar(
      Array.from(map.values()),
      (c) => c.scholarKey,
      (c) => Boolean(c.cover),
      10
    );
  }, [allTracks]);

  // 10 Dull Matte Black Haramain & Scholar Radio Cards (single clean centered visual, zero flanking portraits)
  const radioShelfItems = useMemo<RadioShelfItem[]>(() => {
    const items: RadioShelfItem[] = [];

    // First include all live 24/7 Haramain & Islamic Radio streams
    allStreams.forEach((stream) => {
      const lower = `${stream.title} ${stream.subtitle || ''}`.toLowerCase();
      const hint = lower.includes('madinah') || lower.includes('nabawi')
        ? 'naats'
        : lower.includes('quran')
        ? 'quran'
        : 'radios';
      const centerUri = stream.cover_url || getCategoryThumbnail(hint, stream.title);
      items.push({
        id: `radio-live-${stream.id}`,
        title: stream.title,
        subtitle: stream.subtitle || '24/7 live broadcast',
        badge: 'LIVE',
        imageUri: centerUri,
        isPortrait: false,
        categoryHint: hint,
        isLive: true,
        liveStream: stream,
        targetPath: '/radios',
      });
    });

    // Fill to 10 cards with distinct Scholar Radio Mixes (single centered portrait)
    const usedIds = new Set<string>();
    const usedCenterUris = new Set<string>();

    for (const rec of featuredReciters) {
      if (items.length >= 10) break;
      if (usedIds.has(rec.id)) continue;
      const canonicalAv = resolveScholarAvatar(rec);
      if (canonicalAv && usedCenterUris.has(canonicalAv)) continue;
      const recTracks = tracksByReciter.get(rec.id) || [];
      if (recTracks.length === 0 && !canonicalAv) continue;
      usedIds.add(rec.id);
      if (canonicalAv) usedCenterUris.add(canonicalAv);

      const role = resolveScholarRole(rec);
      const isQari =
        role === 'qari' ||
        recTracks.some((t) => matchesCategoryHint(t, ['quran', 'tilawat', 'surah']));

      items.push({
        id: `radio-scholar-${rec.id}`,
        title: `${rec.name} Radio`,
        subtitle: isQari ? '24/7 Quran tilawat mix' : 'Ahl-us-Sunnah radio mix',
        badge: items.length % 2 === 0 ? 'RADIO' : 'MIX',
        imageUri: canonicalAv,
        isPortrait: true,
        categoryHint: isQari ? 'quran' : 'bayans',
        isLive: false,
        reciter: rec,
        tracks: recTracks.length > 0 ? recTracks : bayanAndTrending,
        targetPath: `/scholar/${encodeURIComponent(rec.slug)}`,
      });
    }

    return items.slice(0, 10);
  }, [allStreams, featuredReciters, tracksByReciter, bayanAndTrending]);

  // Tab-filtered Home shelves (render cleanly on the exact same #141414 matte canvas)
  const filteredTabShelves = useMemo(() => {
    const quranTracks = dedupeShelfTracks(
      allTracks.filter((t) => matchesCategoryHint(t, ['quran', 'tilawat', 'surah'])),
      12
    );
    const bayanTracks = dedupeShelfTracks(
      allTracks.filter((t) =>
        matchesCategoryHint(t, ['bayan', 'lecture', 'khutbah', 'sermon', 'tafsir', 'dars', 'fiqah'])
      ),
      12
    );
    const naatTracks = dedupeShelfTracks(
      allTracks.filter((t) =>
        matchesCategoryHint(t, ['naat', 'nasheed', 'hamd', 'manqabat', 'salam'])
      ),
      12
    );
    const qaris = featuredReciters
      .filter((r) => resolveScholarRole(r) === 'qari')
      .slice(0, 10);
    const scholars = featuredReciters
      .filter((r) => resolveScholarRole(r) === 'scholar')
      .slice(0, 10);
    const naatKhwans = featuredReciters
      .filter((r) => resolveScholarRole(r) === 'naat_khwan')
      .slice(0, 10);

    return {
      quranTracks,
      bayanTracks,
      naatTracks,
      qaris: qaris.length > 0 ? qaris : featuredReciters.slice(0, 10),
      scholars: scholars.length > 0 ? scholars : featuredReciters.slice(0, 10),
      naatKhwans: naatKhwans.length > 0 ? naatKhwans : featuredReciters.slice(0, 10),
    };
  }, [allTracks, featuredReciters]);

  const handleTrackPlay = (track: Track, queue: Track[]) => {
    if (playback.currentTrack?.id === track.id) {
      togglePlayPause();
    } else {
      playTrack(track, queue);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && !track.is_live_stream) {
        try {
          window.history.replaceState(
            { ...(window.history.state || {}), taffarusTrackId: track.id },
            '',
            `/track/${encodeURIComponent(track.id)}`
          );
        } catch {
          // ignore history errors
        }
      }
    }
  };

  const handleRadioPlay = (item: RadioShelfItem) => {
    if (item.isLive && item.liveStream) {
      const isPlayingLive =
        playback.isPlaying && playback.currentTrack?.id === `live-${item.liveStream.id}`;
      if (isPlayingLive) togglePlayPause();
      else playLiveStream(item.liveStream);
      return;
    }
    if (item.tracks && item.tracks.length > 0) {
      const first = item.tracks[0];
      const isPlayingThis =
        playback.isPlaying &&
        (playback.currentTrack?.id === first.id ||
          (item.reciter && playback.currentTrack?.reciter_id === item.reciter.id));
      if (isPlayingThis) togglePlayPause();
      else playTrack(first, item.tracks);
    } else {
      onNavigate(item.targetPath);
    }
  };

  if (Platform.OS === 'web') {
    const minShelfItems = isDesktop ? 5 : 1;
    const hPad = width >= 1024 ? 24 : width >= 768 ? 20 : 16;
    const bottomPad = width >= 768 ? 120 : 112;

    const getScrollTop = (): number => {
      const el = homeRootRef.current;
      let parent = el?.parentElement || null;
      while (parent) {
        if (parent.scrollHeight > parent.clientHeight && parent.scrollTop > 0) {
          return parent.scrollTop;
        }
        parent = parent.parentElement;
      }
      return typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    };

    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if (refreshing || e.touches.length !== 1) return;
      if (getScrollTop() <= 2) {
        pullStartYRef.current = e.touches[0].clientY;
      } else {
        pullStartYRef.current = null;
      }
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      if (pullStartYRef.current == null || refreshing) return;
      if (getScrollTop() > 2) {
        pullStartYRef.current = null;
        setPullDistance(0);
        return;
      }
      const dy = e.touches[0].clientY - pullStartYRef.current;
      if (dy > 6) {
        setPullDistance(Math.min(84, Math.round(dy * 0.55)));
      } else {
        setPullDistance(0);
      }
    };

    const handleTouchEnd = () => {
      if (pullStartYRef.current == null) return;
      pullStartYRef.current = null;
      if (pullDistance >= 54 && !refreshing) {
        void handlePullRefresh();
      } else {
        setPullDistance(0);
      }
    };

    if (comfortView) {
      return (
        <div
          ref={homeRootRef}
          style={{
            position: 'relative',
            minHeight: '100%',
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
          }}
        >
          <React.Suspense fallback={<div style={{ minHeight: 320 }} />}>
            <ComfortHomeView onNavigate={onNavigate} />
          </React.Suspense>
        </div>
      );
    }

    return (
      <div
        ref={homeRootRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'relative',
          minHeight: '100%',
          backgroundColor: LAWAIH_TOKENS.bgCanvas,
          overscrollBehaviorY: 'contain',
        }}
      >
        {/* Smooth Pull-to-Refresh Indicator */}
        {pullDistance > 0 || refreshing ? (
          <div
            style={{
              height: refreshing ? 40 : Math.min(48, pullDistance),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              color: ENCORE.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              overflow: 'hidden',
              transition: pullDistance === 0 ? 'height 150ms ease-out' : undefined,
            }}
          >
            <Ionicons aria-hidden={true}
              name={refreshing ? 'sync' : pullDistance >= 54 ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
              size={16}
              color="currentColor"
            />
            <span>
              {refreshing
                ? 'Refreshing feed…'
                : pullDistance >= 54
                ? 'Release to refresh'
                : 'Pull to refresh'}
            </span>
          </div>
        ) : null}

        <h1 style={{
          margin: 0, paddingInline: hPad, paddingTop: isDesktop ? 24 : 16, paddingBottom: 12,
          fontFamily: LAWAIH_TOKENS.fontSans,
          fontSize: isDesktop ? 32 : 26,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: '-0.03em',
          color: LAWAIH_TOKENS.textHeading,
          position: 'relative',
          zIndex: 1,
        }}>Listen &amp; read</h1>
        <div
          className="encore-no-scrollbar"
          role="group"
          aria-label="Home category filters"
          style={{
            position: 'sticky',
            top: 0,
            zIndex: Z_INDEX.STICKY_SUBHEADER,
            backgroundColor: ENCORE.bgCanvas,
            borderBottom: 'none',
            paddingTop: 6,
            paddingBottom: 12,
            paddingInlineStart: hPad,
            paddingInlineEnd: hPad,
            marginBottom: isDesktop ? 16 : 12,
            display: 'flex',
            flexWrap: 'nowrap',
            alignItems: 'center',
            gap: 8,
            overflowX: 'auto',
          }}
        >
          {PRIMARY_CHIPS.map((chip) => {
            const active = activePill === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                data-active={active ? 'true' : 'false'}
                className={active ? 'lawaih-home-pill' : 'lawaih-home-pill taffarus-chip'}
                onClick={() => {
                  setActivePill(chip.key);
                  if (chip.key === 'all') {
                    onNavigate('/');
                  } else {
                    onNavigate(chip.path);
                  }
                }}
                style={{
                  minHeight: 40,
                  padding: '8px 14px',
                  borderRadius: 9999,
                  border: 'none',
                  boxShadow: 'none',
                  textDecoration: 'none',
                  backgroundColor: active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgElevated,
                  color: active ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                  transition: 'background-color 150ms ease, color 150ms ease',
                }}
              >
                {chip.key === 'naats' && width < 480 ? 'Naats' : chip.label}
              </button>
            );
          })}
        </div>

        {/* Main Content Stack (fixed valid per-side padding) */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            paddingTop: 0,
            paddingInlineEnd: hPad,
            paddingBottom: bottomPad,
            paddingInlineStart: hPad,
            display: 'flex',
            flexDirection: 'column',
            gap: isDesktop ? 36 : 28,
          }}
        >
          {showHeroStrip ? (
            <React.Suspense fallback={null}>
              <LivingHomeHero onNavigate={onNavigate} onDismiss={handleDismissHero} />
            </React.Suspense>
          ) : null}
          {activePill === 'all' ? (
            <>
              {(catalogError || !isOnline) && allTracks.length > 0 ? (
                <div
                  role="status"
                  data-testid="home-refresh-status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 14px',
                    borderRadius: 12,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    border: 'none',
                  }}
                >
                  <span style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 13 }}>
                    {!isOnline
                      ? 'Offline. Downloads are available without a connection.'
                      : catalogError || 'Could not refresh the catalog.'}
                  </span>
                  <button
                    type="button"
                    className="taffarus-chip"
                    onClick={() => void handlePullRefresh()}
                    disabled={refreshing}
                    style={{
                      minHeight: 36,
                      padding: '0 14px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.bgElevated,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      cursor: refreshing ? 'wait' : 'pointer',
                    }}
                  >
                    {refreshing ? 'Refreshing…' : 'Retry'}
                  </button>
                </div>
              ) : null}

              {showResumeSection && resumeTrack ? (
                <HomeResumeRow
                  track={resumeTrack}
                  isPlaying={playback.isPlaying}
                  isDownloaded={isResumeDownloaded}
                  sourceLabel={playback.sourceLabel}
                  isDesktop={isDesktop}
                  onToggleResume={() =>
                    handleTrackPlay(
                      resumeTrack,
                      playback.queue.length > 0 ? playback.queue : [resumeTrack]
                    )
                  }
                  onNavigate={onNavigate}
                  onDismiss={handleDismissResume}
                />
              ) : showResumeSection && starterTrack ? (
                <section
                  aria-label="Start here"
                  data-testid="home-starter-card"
                  style={{
                    position: 'relative', overflow: 'hidden', isolation: 'isolate', borderRadius: 12,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    color: LAWAIH_TOKENS.textPrimary,
                    border: 'none',
                    padding: isDesktop ? '28px 32px' : '22px 18px',
                  }}
                >
                  <img alt="" src={resolveSurahReadTarget(starterTrack).label === 'Read Surah'
                    ? '/categories/quran-tilawat.webp' : '/categories/madinah-courtyard.webp'}
                    style={{ position: 'absolute', insetBlock: 0, right: 0, height: '100%',
                      width: isDesktop ? '45%' : '58%', objectFit: 'cover', objectPosition: '50% 55%', zIndex: -2 }} />
                  <button
                    type="button"
                    data-testid="home-starter-dismiss"
                    aria-label="Dismiss featured recording"
                    title="Dismiss"
                    onClick={handleDismissResume}
                    style={{
                      position: 'absolute',
                      top: 10,
                      insetInlineEnd: 10,
                      width: 32,
                      height: 32,
                      padding: 0,
                      border: 'none',
                      borderRadius: 9999,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textSubdued,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      zIndex: 2,
                    }}
                  >
                    <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
                  </button>
                  <div aria-hidden="true" style={{
                    position: 'absolute', inset: 0, zIndex: -1,
                    background: isDesktop
                      ? `linear-gradient(90deg, ${LAWAIH_TOKENS.bgSurface} 55%, color-mix(in srgb, ${LAWAIH_TOKENS.bgSurface} 75%, transparent) 64%, transparent 87%)`
                      : `linear-gradient(90deg, ${LAWAIH_TOKENS.bgSurface} 42%, color-mix(in srgb, ${LAWAIH_TOKENS.bgSurface} 85%, transparent) 62%, color-mix(in srgb, ${LAWAIH_TOKENS.bgSurface} 18%, transparent))`,
                  }} />
                  <h2 style={{ fontSize: 13, margin: 0, color: LAWAIH_TOKENS.textSecondary, fontWeight: 500, letterSpacing: 0 }}>
                    {resolveSurahReadTarget(starterTrack).label === 'Read Surah' ? 'Featured Surah' : 'Featured recording'}
                  </h2>
                  <button type="button" onClick={() => onNavigate('/track/' + encodeURIComponent(starterTrack.id))}
                    title={starterTrack.title} style={{
                      background: 'none', color: LAWAIH_TOKENS.textHeading, border: 0, textAlign: 'start', padding: 0,
                      margin: '8px 0 4px', cursor: 'pointer', ...ONE_LINE_STYLE,
                      maxWidth: isDesktop ? '62%' : '82%', fontFamily: "Georgia, 'Noto Naskh Arabic', serif",
                      fontSize: 'clamp(22px, 2.8vw, 36px)', lineHeight: 1.25,
                    }}>
                    <bdi>{formatMinimalTitle(starterTrack.title, starterTrack.reciter?.name, 42)}</bdi>
                  </button>
                  <div style={{ ...TABULAR_NUMS_STYLE, ...ONE_LINE_STYLE, lineHeight: 1.5, color: LAWAIH_TOKENS.textSecondary, fontSize: 14, maxWidth: isDesktop ? '62%' : '83%' }}>
                    <bdi>{[formatMinimalProfileName(starterTrack.reciter?.name || starterTrack.category?.name, 26),
                      starterTrack.duration_sec > 0 && formatDuration(starterTrack.duration_sec, false)]
                      .filter(Boolean).join(' · ')}</bdi>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
                      <button
                        type="button"
                        data-testid="home-starter-listen"
                        onClick={() =>
                          handleTrackPlay(starterTrack, [
                            starterTrack,
                            ...trendingNowTracks.filter((t) => t.id !== starterTrack.id),
                          ])
                        }
                        style={{
                          minHeight: 44,
                          padding: '0 18px',
                          borderRadius: 8,
                          border: 'none',
                          backgroundColor: LAWAIH_TOKENS.textPrimary,
                          color: LAWAIH_TOKENS.bgVoid,
                          fontSize: 14,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                      >
                        <Ionicons
                          name={
                            playback.currentTrack?.id === starterTrack.id && playback.isPlaying
                              ? 'pause'
                              : 'play'
                          }
                          size={15}
                          color="currentColor"
                          aria-hidden={true}
                        />
                        <span>
                          {playback.currentTrack?.id === starterTrack.id && playback.isPlaying
                            ? 'Pause'
                            : 'Listen'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="home-starter-read"
                        onClick={() => onNavigate(resolveSurahReadTarget(starterTrack).path)}
                        style={{
                          minHeight: 44,
                          padding: '0 18px',
                          borderRadius: 8,
                          backgroundColor: LAWAIH_TOKENS.bgElevated,
                          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 14,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                      >
                        {resolveSurahReadTarget(starterTrack).label}
                      </button>
                  </div>
                </section>
              ) : null}

              {/* 1. High-Density Weighted 3x4 Trending Now Shelf (Naats / Bayans / Quran) */}
              {isCatalogLoading && allTracks.length === 0 ? (
                <>
                  <TrendingNowShelf
                    tracks={[]}
                    loading
                    currentTrackId={playback.currentTrack?.id}
                    isPlaying={playback.isPlaying}
                    onPlayTrack={handleTrackPlay}
                    onOpenMenu={onOpenMenu}
                  />
                  <div style={{ display: 'flex', gap: 12, overflow: 'hidden' }}>
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="encore-skeleton"
                        style={{
                          width: isDesktop ? 184 : 152,
                          height: isDesktop ? 236 : 204,
                          borderRadius: 8,
                          flexShrink: 0,
                        }}
                      />
                    ))}
                  </div>
                </>
              ) : trendingNowTracks.length > 0 ? (
                <TrendingNowShelf
                  tracks={trendingNowTracks}
                  loading={isCatalogLoading && trendingNowTracks.length === 0}
                  currentTrackId={playback.currentTrack?.id}
                  isPlaying={playback.isPlaying}
                  onPlayTrack={handleTrackPlay}
                  onOpenMenu={onOpenMenu}
                />
              ) : (
                <section
                  aria-label="Catalog unavailable"
                  data-testid="home-empty-state"
                  style={{
                    borderRadius: 12,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    border: 'none',
                    padding: isDesktop ? '20px 22px' : '16px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <h2
                      style={{
                        margin: 0,
                        color: LAWAIH_TOKENS.textHeading,
                        fontSize: 18,
                        fontWeight: 600,
                        lineHeight: 1.3,
                      }}
                    >
                      {!isOnline ? 'You are offline' : 'Recordings unavailable'}
                    </h2>
                    <p
                      style={{
                        margin: 0,
                        color: LAWAIH_TOKENS.textSecondary,
                        fontSize: 14,
                        lineHeight: 1.45,
                      }}
                    >
                      {!isOnline
                        ? 'Reconnect to load audio recordings, or read Quran and Tadabbur below.'
                        : 'Could not reach the catalog. Retry or open Quran and Tadabbur below.'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      data-testid="home-empty-retry"
                      onClick={() => void refreshCatalog()}
                      style={{
                        minHeight: 44,
                        padding: '0 18px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.textPrimary,
                        color: LAWAIH_TOKENS.bgVoid,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Retry
                    </button>
                    {downloads.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('/library')}
                        style={{
                          minHeight: 44,
                          padding: '0 16px',
                          borderRadius: 9999,
                          backgroundColor: LAWAIH_TOKENS.bgSurface,
                          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Open downloads
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onNavigate('/tadabbur/quran')}
                      style={{
                        minHeight: 44,
                        padding: '0 16px',
                        borderRadius: 9999,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Read Quran
                    </button>
                  </div>
                </section>
              )}

              {/* 3. Dynamic Temporal / Personalized Shelf */}
              {primaryRecShelf && primaryRecShelf.tracks.length >= minShelfItems ? (
                <HorizontalShelf
                  title={primaryRecShelf.title}
                  onShowAll={() => onNavigate('/search')}
                >
                  {primaryRecShelf.tracks.map((track, idx) => (
                    <ObservedShelfSlot
                      key={`rec-${primaryRecShelf.id}-${track.id}`}
                      track={track}
                      shelfId={primaryRecShelf.id}
                      position={idx}
                    >
                      <EncoreCard
                        seedId={track.id}
                        variant="track"
                        title={track.title}
                        subtitle={track.reciter?.name || track.category?.name}
                        imageUri={track.cover_url}
                        scholarAvatarUri={track.reciter?.avatar_url}
                        categoryHint={track.category?.slug || track.category?.name}
                        compact={!isDesktop}
                        isPlaying={
                          playback.currentTrack?.id === track.id && playback.isPlaying
                        }
                        onPress={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
                        onPlayPress={() => handleTrackPlay(track, primaryRecShelf.tracks)}
                        onContextMenu={(e) =>
                          onOpenMenu(track, { x: e.clientX, y: e.clientY })
                        }
                      />
                    </ObservedShelfSlot>
                  ))}
                </HorizontalShelf>
              ) : null}

              {/* 4. Personalized "Picked For You" shelf */}
              {pickedForYouTracks.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Picked for you"
                  onShowAll={() => onNavigate('/library')}
                >
                  {pickedForYouTracks.map((track, idx) => (
                    <ObservedShelfSlot
                      key={`picked-${track.id}`}
                      track={track}
                      shelfId="picked-for-you"
                      position={idx}
                    >
                      <EncoreCard
                        seedId={track.id}
                        variant="track"
                        title={track.title}
                        subtitle={track.reciter?.name || track.category?.name}
                        imageUri={track.cover_url}
                        scholarAvatarUri={track.reciter?.avatar_url}
                        categoryHint={track.category?.slug || track.category?.name}
                        compact={!isDesktop}
                        isPlaying={
                          playback.currentTrack?.id === track.id && playback.isPlaying
                        }
                        onPress={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
                        onPlayPress={() => handleTrackPlay(track, pickedForYouTracks)}
                        onContextMenu={(e) =>
                          onOpenMenu(track, { x: e.clientX, y: e.clientY })
                        }
                      />
                    </ObservedShelfSlot>
                  ))}
                </HorizontalShelf>
              ) : null}

              {/* 5. Recently Played */}
              {recentTracks.length >= 5 ? (
                <HorizontalShelf
                  title="Recently played"
                  onShowAll={() => onNavigate('/library')}
                >
                  {recentTracks.map((track) => (
                    <EncoreCard
                      key={`recent-${track.id}`}
                      seedId={track.id}
                      variant="track"
                      title={track.title}
                      subtitle={track.reciter?.name || track.category?.name}
                      imageUri={track.cover_url}
                      scholarAvatarUri={track.reciter?.avatar_url}
                      categoryHint={track.category?.slug || track.category?.name}
                      compact={!isDesktop}
                      isPlaying={
                        playback.currentTrack?.id === track.id && playback.isPlaying
                      }
                      onPress={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
                      onPlayPress={() => handleTrackPlay(track, recentTracks)}
                      onContextMenu={(e) =>
                        onOpenMenu(track, { x: e.clientX, y: e.clientY })
                      }
                    />
                  ))}
                </HorizontalShelf>
              ) : null}

              {/* 6. Trending Bayans & Recitations */}
              {bayanAndTrending.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Popular bayans & lectures"
                  onShowAll={() => onNavigate('/bayans')}
                >
                  {bayanAndTrending.map((track) => (
                    <EncoreCard
                      key={track.id}
                      seedId={track.id}
                      variant="track"
                      title={track.title}
                      subtitle={track.reciter?.name || track.album_or_collection}
                      imageUri={track.cover_url}
                      scholarAvatarUri={track.reciter?.avatar_url}
                      categoryHint={track.category?.slug || 'bayans'}
                      compact={!isDesktop}
                      isPlaying={
                        playback.currentTrack?.id === track.id && playback.isPlaying
                      }
                      onPress={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
                      onPlayPress={() => handleTrackPlay(track, bayanAndTrending)}
                      onContextMenu={(e) =>
                        onOpenMenu(track, { x: e.clientX, y: e.clientY })
                      }
                    />
                  ))}
                </HorizontalShelf>
              ) : null}

              {/* 6b. New Releases (ensures fresh uploads appear immediately on Home) */}
              {latestReleases.length >= minShelfItems ? (
                <HorizontalShelf
                  title="New releases"
                  onShowAll={() => onNavigate('/explore')}
                >
                  {latestReleases.map((track) => (
                    <EncoreCard
                      key={`latest-${track.id}`}
                      seedId={track.id}
                      variant="track"
                      title={track.title}
                      subtitle={track.reciter?.name || track.category?.name || track.album_or_collection}
                      imageUri={track.cover_url}
                      scholarAvatarUri={track.reciter?.avatar_url}
                      categoryHint={track.category?.slug || 'bayans'}
                      compact={!isDesktop}
                      isPlaying={
                        playback.currentTrack?.id === track.id && playback.isPlaying
                      }
                      onPress={() => onNavigate(`/track/${encodeURIComponent(track.id)}`)}
                      onPlayPress={() => handleTrackPlay(track, latestReleases)}
                      onContextMenu={(e) =>
                        onOpenMenu(track, { x: e.clientX, y: e.clientY })
                      }
                    />
                  ))}
                </HorizontalShelf>
              ) : null}

              {/* 7. Popular Creators (Scholars & Qaris) */}
              {featuredReciters.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Popular creators"
                  onShowAll={() => onNavigate('/scholars')}
                >
                  {featuredReciters.slice(0, 10).map((reciter) => {
                    const recTracks = tracksByReciter.get(reciter.id) || [];
                    const isPlayingReciter =
                      playback.isPlaying &&
                      playback.currentTrack?.reciter_id === reciter.id;
                    return (
                      <EncoreCard
                        key={reciter.id}
                        seedId={reciter.id}
                        variant="scholar"
                        categoryHint={reciter.slug}
                        shape="circle"
                        title={reciter.name}
                        subtitle="Scholar"
                        imageUri={resolveScholarAvatar(reciter)}
                        compact={!isDesktop}
                        isPlaying={isPlayingReciter}
                        onPress={() =>
                          onNavigate(`/scholar/${encodeURIComponent(reciter.slug)}`)
                        }
                        onPlayPress={
                          recTracks.length > 0
                            ? () => handleTrackPlay(recTracks[0], recTracks)
                            : undefined
                        }
                      />
                    );
                  })}
                </HorizontalShelf>
              ) : null}

              {/* 8. Quran recitations and series */}
              {quranAndSeries.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Quran recitations and series"
                  onShowAll={() => onNavigate('/quran')}
                >
                  {quranAndSeries.map((col) => {
                    const isPlayingCol =
                      playback.isPlaying &&
                      col.tracks.some((t) => t.id === playback.currentTrack?.id);
                    return (
                      <EncoreCard
                        key={col.slug}
                        seedId={col.slug}
                        variant="track"
                        title={col.title}
                        subtitle={`${col.subtitle} · ${col.tracks.length} ${col.tracks.length === 1 ? 'track' : 'tracks'}`}
                        imageUri={col.tracks[0]?.cover_url || null}
                        scholarAvatarUri={col.tracks[0]?.reciter?.avatar_url || col.cover}
                        categoryHint="quran"
                        compact={!isDesktop}
                        isPlaying={isPlayingCol}
                        onPress={() =>
                          onNavigate(`/collection/${encodeURIComponent(col.slug)}`)
                        }
                        onPlayPress={() => handleTrackPlay(col.tracks[0], col.tracks)}
                      />
                    );
                  })}
                </HorizontalShelf>
              ) : null}

              {/* 9. 24/7 Haramain & Scholar Radios (Dull Matte Black, zero pastels) */}
              {radioShelfItems.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Live Haramain & scholar radio"
                  onShowAll={() => onNavigate('/radios')}
                >
                  {radioShelfItems.map((item) => {
                    const isPlayingThis = item.isLive && item.liveStream
                      ? playback.isPlaying &&
                        playback.currentTrack?.id === `live-${item.liveStream.id}`
                      : Boolean(
                          item.reciter &&
                            playback.isPlaying &&
                            playback.currentTrack?.reciter_id === item.reciter.id
                        );

                    return (
                      <RadioMixCard
                        key={item.id}
                        title={item.title}
                        subtitle={item.subtitle}
                        badge={item.badge}
                        imageUri={item.imageUri}
                        circleItems={[
                          {
                            uri: item.imageUri,
                            title: item.title,
                            categoryHint: item.categoryHint,
                            isPortrait: item.isPortrait,
                          },
                        ]}
                        categoryHint={item.categoryHint}
                        isLive={item.isLive}
                        isPlaying={isPlayingThis}
                        compact={!isDesktop}
                        onPress={() =>
                          item.isLive ? handleRadioPlay(item) : onNavigate(item.targetPath)
                        }
                        onPlayPress={() => handleRadioPlay(item)}
                      />
                    );
                  })}
                </HorizontalShelf>
              ) : null}

              {/* 10. Books */}
              {personalizedBooks.length >= minShelfItems ? (
                <HorizontalShelf
                  title="Books"
                  onShowAll={() => onNavigate('/books')}
                >
                  {personalizedBooks.slice(0, 16).map((book) => {
                    const cleanTitle = normalizeBookTitle(book.title);
                    const cleanAuthor = normalizeAuthorName(book.author?.name, 'Sunni scholar');
                    return (
                      <EncoreCard
                        key={book.id}
                        seedId={book.id}
                        variant="book"
                        shape="portrait"
                        title={cleanTitle}
                        subtitle={`${cleanAuthor} · ${book.language}`}
                        subject={book.category}
                        imageUri={book.cover_url}
                        categoryHint="books"
                        compact={!isDesktop}
                        onPress={() => onNavigate(`/book/${encodeURIComponent(book.id)}`)}
                      />
                    );
                  })}
                </HorizontalShelf>
              ) : null}

              {/* 11. Tadabbur Quick-Access Modules (All 6 Knowledge Modules) */}
              <section
                aria-label="Tadabbur Modules"
                data-testid="home-tadabbur-modules"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                  minWidth: 0,
                  width: '100%',
                }}
              >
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
                      color: LAWAIH_TOKENS.textHeading,
                      fontSize: isDesktop ? 24 : 20,
                      fontWeight: 600,
                      letterSpacing: '-0.02em',
                      lineHeight: 1.25,
                    }}
                  >
                    Tadabbur
                  </h2>
                  <button
                    type="button"
                    className="encore-show-all"
                    onClick={() => onNavigate('/tadabbur')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      color: LAWAIH_TOKENS.textSubdued,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Open Tadabbur
                  </button>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      width >= 1280
                        ? 'repeat(6, minmax(0, 1fr))'
                        : width >= 768
                        ? 'repeat(3, minmax(0, 1fr))'
                        : 'repeat(2, minmax(0, 1fr))',
                    gap: isDesktop ? 12 : 10,
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                >
                  {HOME_TADABBUR_MODULES.map((mod, idx) => {
                    const iconMap: Record<string, SolarIconName> = {
                      quran: 'book-bookmark',
                      ahadith: 'document',
                      hadith: 'document',
                      fiqh: 'layers',
                      masail: 'layers',
                      ibadah: 'clock',
                      names: 'star',
                      books: 'book',
                    };
                    const jewelTones = [
                      '#142620',
                      '#26181A',
                      '#16202E',
                      '#251F15',
                      '#1E192B',
                      '#1A2326',
                    ];
                    const tileBg = jewelTones[idx % jewelTones.length];
                    const modIcon: SolarIconName = iconMap[mod.id] || 'book';
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        data-testid={`home-tadabbur-card-${mod.id}`}
                        onClick={() => onNavigate(mod.path)}
                        style={{
                          position: 'relative',
                          overflow: 'hidden',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          justifyContent: 'flex-start',
                          gap: 4,
                          height: 96,
                          padding: 16,
                          borderRadius: 12,
                          backgroundColor: tileBg,
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          minWidth: 0,
                          width: '100%',
                          boxSizing: 'border-box',
                          transition: 'filter 160ms ease, transform 160ms ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.filter = 'brightness(1.14)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.filter = 'none';
                        }}
                      >
                        <div style={{ position: 'relative', zIndex: 1, width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span
                            style={{
                              color: '#FFFFFF',
                              fontSize: 15,
                              fontWeight: 700,
                              letterSpacing: '-0.015em',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              width: '100%',
                            }}
                          >
                            {mod.title}
                          </span>
                          <span
                            style={{
                              color: '#B3B3B3',
                              fontSize: 12,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              width: '100%',
                            }}
                          >
                            {mod.subtitle}
                          </span>
                        </div>
                        <SolarIcon
                          name={modIcon}
                          weight="BoldDuotone"
                          size={64}
                          color="#FFFFFF"
                          style={{
                            position: 'absolute',
                            right: -8,
                            bottom: -10,
                            opacity: 0.2,
                            transform: 'rotate(-10deg)',
                            pointerEvents: 'none',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          ) : activePill === 'quran' || activePill === 'bayans' || activePill === 'naats' ? (
            <CategoryBrowseView
              category={activePill}
              refreshNonce={feedSeed}
              onNavigate={onNavigate}
              onPlayTrack={handleTrackPlay}
              onOpenMenu={onOpenMenu}
            />
          ) : (
            <BooksCategoryBrowseView
              books={personalizedBooks}
              onNavigate={onNavigate}
            />
          )}
        </div>
      </div>
    );
  }

  // Native fallback
  return (
    <ScrollView
      style={styles.nativeContainer}
      contentContainerStyle={styles.nativeContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void handlePullRefresh();
          }}
          tintColor={LAWAIH_TOKENS.accentPrimary}
        />
      }
    >
      {resumeTrack ? (
        <View
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
            gap: 10,
          }}
        >
          <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 16, fontWeight: '600' }}>
            Continue listening
          </Text>
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
            {resumeTrack.title}
          </Text>
          <Text style={{ color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }} numberOfLines={1}>
            {[resumeTrack.reciter?.name, resumeTrack.category?.name].filter(Boolean).join(' · ')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={() =>
                handleTrackPlay(
                  resumeTrack,
                  playback.queue.length > 0 ? playback.queue : [resumeTrack]
                )
              }
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 9999,
                backgroundColor: LAWAIH_TOKENS.textPrimary,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.bgVoid, fontSize: 13, fontWeight: '600' }}>
                {playback.isPlaying ? 'Pause' : 'Resume'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : starterTrack ? (
        <View
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
            gap: 10,
          }}
        >
          <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 16, fontWeight: '600' }}>
            Start here
          </Text>
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
            {starterTrack.title}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={() => handleTrackPlay(starterTrack, [starterTrack, ...trendingNowTracks])}
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 9999,
                backgroundColor: LAWAIH_TOKENS.textPrimary,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.bgVoid, fontSize: 13, fontWeight: '600' }}>
                Listen
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onNavigate(resolveSurahReadTarget(starterTrack).path)}
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderHover,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {resolveSurahReadTarget(starterTrack).label}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {trendingNowTracks.length > 0 ? (
        <TrendingNowShelf
          tracks={trendingNowTracks}
          loading={isCatalogLoading && trendingNowTracks.length === 0}
          currentTrackId={playback.currentTrack?.id}
          isPlaying={playback.isPlaying}
          onPlayTrack={handleTrackPlay}
          onOpenMenu={onOpenMenu}
        />
      ) : null}

      {bayanAndTrending.length > 0 ? (
        <HorizontalShelf
          title="Popular bayans & lectures"
          onShowAll={() => onNavigate('/bayans')}
        >
          {bayanAndTrending.map((t) => (
            <EncoreCard
              key={t.id}
              compact
              title={t.title}
              subtitle={t.reciter?.name}
              imageUri={t.cover_url || t.reciter?.avatar_url}
              categoryHint={t.category?.slug || 'bayans'}
              isPlaying={playback.currentTrack?.id === t.id && playback.isPlaying}
              onPress={() => handleTrackPlay(t, bayanAndTrending)}
              onPlayPress={() => handleTrackPlay(t, bayanAndTrending)}
            />
          ))}
        </HorizontalShelf>
      ) : null}

      {featuredReciters.length > 0 ? (
        <HorizontalShelf title="Popular scholars & Qaris">
          {featuredReciters.slice(0, 10).map((rec) => (
            <EncoreCard
              key={rec.id}
              compact
              shape="circle"
              title={rec.name}
              subtitle="Scholar"
              imageUri={rec.avatar_url}
              onPress={() => onNavigate(`/scholar/${encodeURIComponent(rec.slug)}`)}
            />
          ))}
        </HorizontalShelf>
      ) : null}

      {allBooks.length > 0 ? (
        <HorizontalShelf
          title="Books"
          onShowAll={() => onNavigate('/books')}
        >
          {allBooks.slice(0, 10).map((book) => (
            <EncoreCard
              key={book.id}
              compact
              shape="portrait"
              title={normalizeBookTitle(book.title)}
              subtitle={normalizeAuthorName(book.author?.name, book.language)}
              imageUri={book.cover_url}
              categoryHint="books"
              onPress={() => onNavigate(`/book/${encodeURIComponent(book.id)}`)}
            />
          ))}
        </HorizontalShelf>
      ) : null}

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 18, fontWeight: '600' }}>
            Tadabbur
          </Text>
          <TouchableOpacity onPress={() => onNavigate('/tadabbur')}>
            <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 13, fontWeight: '600' }}>
              Open Tadabbur
            </Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {HOME_TADABBUR_MODULES.map((mod) => (
            <TouchableOpacity
              key={mod.id}
              onPress={() => onNavigate(mod.path)}
              style={{
                width: '48%',
                padding: 12,
                borderRadius: 12,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                borderWidth: 1,
                borderColor: LAWAIH_TOKENS.borderSubtle,
                gap: 8,
              }}
            >
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }}>{mod.title}</Text>
              <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 12 }} numberOfLines={1}>
                {mod.subtitle}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    backgroundColor: LAWAIH_TOKENS.bgCanvas,
  },
  nativeContent: {
    padding: 16,
    gap: 24,
    paddingBottom: 140,
  },
});
