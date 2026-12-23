import React, { useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SolarIcon } from '../../components/icons/SolarIcons';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import type { Track } from '../../types/catalog';

export interface FeaturedSurahItem {
  num: number;
  name: string;
  shortLabel: string;
  arabic: string;
  ayahs: number;
  photo: string;
}

const ALAFASY_BASE = 'https://download.quranicaudio.com/qdc/mishari_al_afasy/murattal';
const ROTATE_INTERVAL_MS = 7000;

/**
 * First entry is Surah Yasin (36) per user preference; rotates across all 10 featured Surahs.
 * Real local mosque & Mushaf photography only — zero AI backdrops, zero boxes, zero glassmorphism.
 */
export const FEATURED_SURAHS: readonly FeaturedSurahItem[] = [
  { num: 36, name: 'Surah Yasin', shortLabel: 'Yasin', arabic: 'يس', ayahs: 83, photo: '/categories/quran-tilawat.webp' },
  { num: 1, name: 'Surah Al-Fatihah', shortLabel: 'Al-Fatihah', arabic: 'الفاتحة', ayahs: 7, photo: '/categories/madinah-courtyard.webp' },
  { num: 112, name: 'Surah Al-Ikhlas', shortLabel: 'Al-Ikhlas', arabic: 'الإخلاص', ayahs: 4, photo: '/categories/islamic-arch.webp' },
  { num: 2, name: 'Surah Al-Baqarah', shortLabel: 'Al-Baqarah', arabic: 'البقرة', ayahs: 286, photo: '/categories/haramain-hajj.webp' },
  { num: 67, name: 'Surah Al-Mulk', shortLabel: 'Al-Mulk', arabic: 'الملك', ayahs: 30, photo: '/categories/namaz-prayer.webp' },
  { num: 18, name: 'Surah Al-Kahf', shortLabel: 'Al-Kahf', arabic: 'الكهف', ayahs: 110, photo: '/categories/azan-minaret.webp' },
  { num: 109, name: 'Surah Al-Kafirun', shortLabel: 'Al-Kafirun', arabic: 'الكافرون', ayahs: 6, photo: '/categories/aulia-architecture.webp' },
  { num: 99, name: 'Surah Al-Zalzalah', shortLabel: 'Al-Zalzalah', arabic: 'الزلزلة', ayahs: 8, photo: '/categories/meraj-aqsa.webp' },
  { num: 113, name: 'Surah Al-Falaq', shortLabel: 'Al-Falaq', arabic: 'الفلق', ayahs: 5, photo: '/categories/dua-ramzan.webp' },
  { num: 114, name: 'Surah An-Nas', shortLabel: 'An-Nas', arabic: 'الناس', ayahs: 6, photo: '/categories/naat-madinah.webp' },
];

function isAlafasyTrack(t: Track): boolean {
  return /alafasy|afasy|alafasi|mishary|mishari/i.test(
    `${t.reciter?.name || ''} ${t.reciter?.slug || ''} ${t.title || ''}`
  );
}

function matchesSurahNumber(t: Track, num: number, name: string): boolean {
  if (t.surah_number === num) return true;
  const bare = name.replace(/^Surah\s+/i, '').replace(/^(Al|An|Ar|As|Ash)-/i, '').toLowerCase();
  const titleLow = (t.title || '').toLowerCase();
  if (bare.length >= 4 && titleLow.includes(bare)) {
    const slug = (t.category_slug || t.category?.slug || '').toLowerCase();
    return slug === 'quran' || slug === 'quran-tilawat' || titleLow.includes('surah');
  }
  return false;
}

export function resolveFeaturedSurahTrack(surah: FeaturedSurahItem, allTracks: Track[]): Track {
  const playable = (allTracks || []).filter(
    (t) => t && !t.is_live_stream && Boolean(t.audio_64k_url || t.audio_320k_url)
  );
  const exactAlafasy = playable.find(
    (t) => isAlafasyTrack(t) && matchesSurahNumber(t, surah.num, surah.name)
  );
  if (exactAlafasy) return exactAlafasy;

  const mp3Url = `${ALAFASY_BASE}/${surah.num}.mp3`;
  const existingReciter = playable.find(isAlafasyTrack)?.reciter;
  return {
    id: `featured-alafasy-surah-${surah.num}`,
    title: `${surah.name} (${surah.arabic})`,
    reciter_id: existingReciter?.id || 'mishary-rashid-alafasy',
    category_id: 'quran',
    category_slug: 'quran',
    surah_number: surah.num,
    quran_com_reciter_id: 7,
    album_or_collection: 'Quran Tilawat',
    audio_64k_url: mp3Url,
    audio_320k_url: mp3Url,
    duration_sec: 0,
    play_count: 0,
    is_live_stream: false,
    cover_url: surah.photo,
    reciter: existingReciter || {
      id: 'mishary-rashid-alafasy',
      name: 'Mishary Rashid Alafasy',
      slug: 'mishary-rashid-alafasy',
      avatar_url: '',
      verified_badge: true,
    },
    category: {
      id: 'quran',
      name: 'Quran Tilawat',
      slug: 'quran',
      gradient_colors: ['#151518', '#0C0C0F'],
    },
  };
}

export interface FeaturedSurahsHeroProps {
  allTracks: Track[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  isDesktop: boolean;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onNavigate: (path: string) => void;
  onDismiss?: () => void;
}

export const FeaturedSurahsHero: React.FC<FeaturedSurahsHeroProps> = ({
  allTracks,
  currentTrackId,
  isPlaying,
  isDesktop,
  onPlayTrack,
  onNavigate,
  onDismiss,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [fading, setFading] = useState(false);
  const fadeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const surahTracks = useMemo(
    () => FEATURED_SURAHS.map((s) => resolveFeaturedSurahTrack(s, allTracks)),
    [allTracks]
  );

  const switchTo = (nextIdx: number) => {
    const wrapped = ((nextIdx % FEATURED_SURAHS.length) + FEATURED_SURAHS.length) % FEATURED_SURAHS.length;
    if (wrapped === activeIndex) return;
    setFading(true);
    if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
    fadeTimeoutRef.current = setTimeout(() => {
      setActiveIndex(wrapped);
      setFading(false);
    }, 180);
  };

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setFading(true);
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % FEATURED_SURAHS.length);
        setFading(false);
      }, 180);
    }, ROTATE_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
    };
  }, [paused]);

  const activeSurah = FEATURED_SURAHS[activeIndex];
  const activeTrack = surahTracks[activeIndex];
  const isActivePlaying = Boolean(currentTrackId && currentTrackId === activeTrack.id && isPlaying);

  return (
    <section
      aria-label="Featured Surahs"
      data-testid="home-starter-card"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      style={{
        position: 'relative',
        overflow: 'hidden',
        isolation: 'isolate',
        backgroundColor: 'transparent',
        color: LAWAIH_TOKENS.textPrimary,
        border: 'none',
        boxShadow: 'none',
        padding: isDesktop ? '20px 0 18px' : '14px 0 14px',
        minHeight: isDesktop ? 210 : 190,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Pure realistic local photo faded seamlessly into the canvas (zero box edges, zero glass) */}
      <img
        key={activeSurah.photo}
        src={activeSurah.photo}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetBlock: 0,
          right: 0,
          height: '100%',
          width: isDesktop ? '48%' : '62%',
          objectFit: 'cover',
          objectPosition: '50% 50%',
          zIndex: -2,
          opacity: fading ? 0.12 : isDesktop ? 0.85 : 0.45,
          transition: 'opacity 280ms ease',
          WebkitMaskImage:
            'linear-gradient(to left, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.52) 48%, rgba(0,0,0,0) 100%)',
          maskImage:
            'linear-gradient(to left, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.52) 48%, rgba(0,0,0,0) 100%)',
        }}
      />

      {onDismiss ? (
        <button
          type="button"
          data-testid="home-starter-dismiss"
          aria-label="Dismiss featured Surahs"
          title="Dismiss"
          onClick={onDismiss}
          style={{
            position: 'absolute',
            top: 8,
            insetInlineEnd: 0,
            width: 32,
            height: 32,
            padding: 0,
            border: 'none',
            borderRadius: 9999,
            backgroundColor: 'rgba(128,128,128,0.22)',
            color: LAWAIH_TOKENS.textPrimary,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            zIndex: 2,
          }}
        >
          <SolarIcon name="x" size={16} color="currentColor" aria-hidden />
        </button>
      ) : null}

      <div
        style={{
          opacity: fading ? 0.25 : 1,
          transition: 'opacity 220ms ease',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          paddingInlineEnd: 40,
        }}
      >
        <h2
          style={{
            fontSize: 12.5,
            margin: 0,
            color: LAWAIH_TOKENS.textSecondary,
            fontWeight: 600,
            letterSpacing: '0.02em',
          }}
        >
          Featured Surahs
        </h2>

        <button
          type="button"
          onClick={() => onNavigate(`/quran/${activeSurah.num}`)}
          style={{
            background: 'none',
            color: LAWAIH_TOKENS.textHeading,
            border: 'none',
            textAlign: 'start',
            padding: 0,
            margin: '8px 0 0',
            cursor: 'pointer',
            fontFamily: "Georgia, 'Noto Naskh Arabic', serif",
            fontSize: 'clamp(28px, 3.2vw, 42px)',
            fontWeight: 500,
            lineHeight: 1.18,
            maxWidth: isDesktop ? '62%' : '90%',
          }}
        >
          {activeSurah.name}
        </button>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
          <button
            type="button"
            data-testid="home-starter-listen"
            onClick={() => onPlayTrack(activeTrack, surahTracks)}
            style={{
              height: 40,
              padding: '0 20px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.textPrimary,
              color: LAWAIH_TOKENS.bgVoid,
              fontSize: 14,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <Ionicons
              name={isActivePlaying ? 'pause' : 'play'}
              size={15}
              color="currentColor"
              aria-hidden={true}
            />
            <span>{isActivePlaying ? 'Pause' : 'Listen'}</span>
          </button>

          <button
            type="button"
            data-testid="home-starter-read"
            onClick={() => onNavigate(`/quran/${activeSurah.num}`)}
            style={{
              height: 40,
              padding: '0 20px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <span>Read Surah</span>
          </button>
        </div>
      </div>

      {/* Minimal Previous / Next navigation using SolarIcon only */}
      <div
        aria-label="Browse featured Surahs"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginTop: 18,
        }}
      >
        <button
          type="button"
          data-testid="home-starter-prev"
          aria-label="Previous Surah"
          onClick={() => switchTo(activeIndex - 1)}
          style={{
            width: 36,
            height: 36,
            padding: 0,
            borderRadius: 9999,
            border: 'none',
            boxShadow: 'none',
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            color: LAWAIH_TOKENS.textPrimary,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <SolarIcon name="chevron-left" weight="LineDuotone" size={18} color="currentColor" aria-hidden />
        </button>
        <button
          type="button"
          data-testid="home-starter-next"
          aria-label="Next Surah"
          onClick={() => switchTo(activeIndex + 1)}
          style={{
            width: 36,
            height: 36,
            padding: 0,
            borderRadius: 9999,
            border: 'none',
            boxShadow: 'none',
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            color: LAWAIH_TOKENS.textPrimary,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <SolarIcon name="chevron-right" weight="LineDuotone" size={18} color="currentColor" aria-hidden />
        </button>
      </div>
    </section>
  );
};
