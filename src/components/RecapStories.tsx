import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { SmartArtwork } from './SmartArtwork';
import { fetchUserRecap, RecapSnapshotData } from '../services/phase3Service';
import {
  downloadOrShareCardPng,
  generateRecapStoryCard,
} from '../services/shareCardGenerator';
import { getResolvedPalette, LAWAIH_TOKENS } from '../theme/tokens';
import { readMeasuredListeningStats } from '../utils/measuredListeningStats';

interface RecapStoriesProps {
  initialPeriod?: string;
  onNavigate: (path: string) => void;
}

const PERIOD_OPTIONS = [
  { key: 'monthly', label: 'Month' },
  { key: 'ramadan', label: 'Ramadan' },
  { key: 'annual', label: 'Year' },
] as const;

export const RecapStories: React.FC<RecapStoriesProps> = ({ initialPeriod, onNavigate }) => {
  const { showToast, recentTrackIds, catalog } = useLawaih();

  const [period, setPeriod] = useState<string>(initialPeriod || 'monthly');
  const [recap, setRecap] = useState<RecapSnapshotData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [slideIdx, setSlideIdx] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSlideIdx(0);
    fetchUserRecap(period)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.recap) {
          setRecap(res.recap);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const hydratedRecap = useMemo<RecapSnapshotData>(() => {
    const base: RecapSnapshotData = recap || {
      user_id: 'local',
      period_key: period,
      total_minutes: 0,
      format_minutes: { quran: 0, lecture: 0, naat: 0, book: 0 },
      temporal_badge: 'Your listening recap',
      temporal_badge_subtitle: 'Measured from real listening sessions on Taffarus',
      longest_streak_days: 0,
    };

    if (base.total_minutes > 0) return base;

    const measured = readMeasuredListeningStats();
    const measuredMins = Math.floor(measured.totalSeconds / 60);
    if (measuredMins < 1) return base;

    const sortedTracks = Object.values(measured.tracks).sort((a, b) => b.seconds - a.seconds);
    const topMeasured = sortedTracks[0];
    return {
      ...base,
      total_minutes: measuredMins,
      format_minutes: {
        quran: Math.floor(measured.quranSeconds / 60),
        lecture: Math.floor(measured.lectureSeconds / 60),
        naat: Math.floor(measured.naatSeconds / 60),
        book: base.format_minutes.book || 0,
      },
      top_reciter_name: base.top_reciter_name || topMeasured?.reciterName || undefined,
      top_reciter_avatar: base.top_reciter_avatar || topMeasured?.reciterAvatar || null,
      top_track_id: base.top_track_id || topMeasured?.trackId || undefined,
      top_track_title: base.top_track_title || topMeasured?.title || undefined,
      top_track_cover_url: base.top_track_cover_url || topMeasured?.coverUrl || null,
    };
  }, [recap, period]);

  const hasMeasuredRecapData =
    hydratedRecap.total_minutes > 0 ||
    Boolean(hydratedRecap.top_track_title) ||
    Boolean(hydratedRecap.top_reciter_name);

  useEffect(() => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (!soundEnabled || !hydratedRecap.top_track_audio_url) {
      el.pause();
      return;
    }
    const raw = hydratedRecap.top_track_audio_url;
    const src = raw.startsWith('http://') || raw.startsWith('https://')
      ? `/api/media?url=${encodeURIComponent(raw)}`
      : raw;
    if (el.dataset.src !== src) {
      el.dataset.src = src;
      el.src = src;
      el.load();
    }
    const hookSec = Math.max(0, Number(hydratedRecap.top_track_hook_sec) || 0);
    const startPlayback = () => {
      try {
        if (hookSec > 0 && Math.abs(el.currentTime - hookSec) > 3) {
          el.currentTime = hookSec;
        }
      } catch {}
      el.volume = 0.55;
      el.play().catch(() => {});
    };
    if (el.readyState >= 1) startPlayback();
    else el.addEventListener('loadedmetadata', startPlayback, { once: true });
  }, [soundEnabled, hydratedRecap.top_track_audio_url, hydratedRecap.top_track_hook_sec]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
  }, []);

  const periodLabel =
    PERIOD_OPTIONS.find((p) => p.key === period)?.label || period;

  const slides = useMemo(() => {
    const items = [
      {
        id: 'minutes',
        headline: `${hydratedRecap.total_minutes.toLocaleString()} ${hydratedRecap.total_minutes === 1 ? 'minute' : 'minutes'}`,
        metric: 'Measured listening time' as string | null,
        accent: LAWAIH_TOKENS.textSecondary,
        bg: LAWAIH_TOKENS.bgElevated,
      },
    ];
    if (hydratedRecap.top_reciter_name) {
      items.push({
        id: 'scholar',
        headline: hydratedRecap.top_reciter_name,
        metric: 'Top reciter' as string | null,
        accent: LAWAIH_TOKENS.textSecondary,
        bg: LAWAIH_TOKENS.bgSurface,
      });
    }
    if (hydratedRecap.top_surah_title || hydratedRecap.top_track_title) {
      items.push({
        id: 'track',
        headline: (hydratedRecap.top_surah_title || hydratedRecap.top_track_title)!,
        metric: 'Most replayed' as string | null,
        accent: LAWAIH_TOKENS.textSecondary,
        bg: LAWAIH_TOKENS.bgElevated,
      });
    }
    if (hydratedRecap.longest_streak_days > 0) {
      items.push({
        id: 'streak',
        headline: `${hydratedRecap.longest_streak_days} ${hydratedRecap.longest_streak_days === 1 ? 'day' : 'days'}`,
        metric: 'Longest listening streak' as string | null,
        accent: LAWAIH_TOKENS.textSecondary,
        bg: LAWAIH_TOKENS.bgSurface,
      });
    }
    items.push({
      id: 'share',
      headline: 'Share recap',
      metric: `${hydratedRecap.total_minutes} min measured` as string | null,
      accent: LAWAIH_TOKENS.textSecondary,
      bg: LAWAIH_TOKENS.bgSurface,
    });
    return items;
  }, [hydratedRecap]);

  const activeSlide = slides[slideIdx] || slides[0];

  const handleExportPng = async () => {
    setExporting(true);
    try {
      const { dataUrl, blob } = await generateRecapStoryCard({
        periodLabel: `TAFFARUS ${periodLabel.toUpperCase()}`,
        headline: hydratedRecap.temporal_badge,
        metricValue: `${hydratedRecap.total_minutes} min`,
        metricLabel: hydratedRecap.top_reciter_name || 'Taffarus',
        secondaryLine: `${hydratedRecap.longest_streak_days}d streak · ${
          hydratedRecap.top_track_title || 'Daily Listening'
        }`,
        badgeTitle: hydratedRecap.temporal_badge,
        badgeSubtitle: hydratedRecap.temporal_badge_subtitle,
        artworkUrl: hydratedRecap.top_track_cover_url || hydratedRecap.top_reciter_avatar || null,
        accentHex: getResolvedPalette('dark').accentPrimary,
      });
      await downloadOrShareCardPng(
        dataUrl,
        blob,
        `lawaih-recap-${period}.png`,
        `My Taffarus ${periodLabel}: ${hydratedRecap.total_minutes} min`,
        'https://taffarus.com/recap'
      );
      showToast('Recap image saved');
    } finally {
      setExporting(false);
    }
  };

  if (Platform.OS !== 'web') return null;

  const fmtTotal = Math.max(
    1,
    hydratedRecap.format_minutes.quran +
      hydratedRecap.format_minutes.lecture +
      hydratedRecap.format_minutes.naat +
      hydratedRecap.format_minutes.book
  );

  return (
    <div style={{ minHeight: '100%', padding: '24px 20px 120px', maxWidth: 560, margin: '0 auto' }}>
      <audio ref={previewAudioRef} crossOrigin="anonymous" loop />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(opt.key)}
                style={{
                  height: 32,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: active ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgCharcoal,
                  color: active ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? 'Mute preview audio' : 'Play preview audio'}
          onClick={() => setSoundEnabled((v) => !v)}
          style={{
            width: 34,
            height: 34,
            borderRadius: 9999,
            border: 'none',
            backgroundColor: soundEnabled ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgCharcoal,
            color: soundEnabled ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textSecondary,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={soundEnabled ? 'volume-high' : 'volume-mute'} size={16} color="currentColor" aria-hidden={true} />
        </button>
      </div>

      <div
        style={{
          backgroundColor: activeSlide.bg,
          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
          borderRadius: 16,
          padding: 24,
          minHeight: 490,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          boxShadow: LAWAIH_TOKENS.shadowLg,
          transition: 'background-color 180ms cubic-bezier(0.2, 0, 0, 1)',
        }}
      >
        <div style={{ display: 'flex', gap: 4, marginBottom: 24 }}>
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => setSlideIdx(idx)}
              style={{
                flex: 1,
                height: 3,
                borderRadius: 9999,
                border: 'none',
                padding: 0,
                backgroundColor: idx <= slideIdx ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.borderHover,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        {loading ? (
          <div style={{ color: ENCORE.textSecondary, fontSize: 14, textAlign: 'center', padding: 64 }}>
            Loading recap…
          </div>
        ) : !hasMeasuredRecapData ? (
          <div
            data-testid="recap-empty-state"
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'center',
              gap: 12,
              padding: '24px 4px',
            }}
          >
            <h2 style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: 700, margin: 0 }}>
              No listening Recap yet
            </h2>
            <p style={{ color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.55, margin: 0 }}>
              Play Quran recitations, bayans, or naats to build your Recap from actual measured listening time. Shareable time cards appear once you have at least 1 minute recorded.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/explore')}
              style={{
                height: 40,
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
              Explore audio
            </button>
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16 }}>
            {activeSlide.id === 'scholar' && (
              <SmartArtwork
                uri={hydratedRecap.top_reciter_avatar || undefined}
                title={hydratedRecap.top_reciter_name || 'Scholar'}
                size={108}
                borderRadius={9999}
              />
            )}

            {activeSlide.id === 'track' && (
              <SmartArtwork
                uri={hydratedRecap.top_track_cover_url || undefined}
                title={hydratedRecap.top_track_title || 'Track'}
                categoryHint="quran"
                size={108}
                borderRadius={12}
              />
            )}

            <h2 style={{ ...TABULAR_NUMS_STYLE, color: LAWAIH_TOKENS.textPrimary, fontSize: 32, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em', margin: 0 }}>
              {activeSlide.headline}
            </h2>

            {activeSlide.metric ? (
              <div style={{ ...TABULAR_NUMS_STYLE, color: activeSlide.accent, fontSize: 16, fontWeight: 600 }}>
                {activeSlide.metric}
              </div>
            ) : null}

            {activeSlide.id === 'minutes' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 }}>
                {[
                  {
                    label: 'Quran (Solid)',
                    val: hydratedRecap.format_minutes.quran,
                    background: LAWAIH_TOKENS.textPrimary,
                  },
                  {
                    label: 'Bayans (Diagonal)',
                    val: hydratedRecap.format_minutes.lecture,
                    background: `repeating-linear-gradient(45deg, ${LAWAIH_TOKENS.textPrimary} 0 4px, ${LAWAIH_TOKENS.bgElevated} 4px 8px)`,
                  },
                  {
                    label: 'Naats (Vertical)',
                    val: hydratedRecap.format_minutes.naat,
                    background: `repeating-linear-gradient(90deg, ${LAWAIH_TOKENS.textPrimary} 0 3px, ${LAWAIH_TOKENS.bgElevated} 3px 7px)`,
                  },
                  {
                    label: 'Kutub (Crosshatch)',
                    val: hydratedRecap.format_minutes.book,
                    background: `repeating-linear-gradient(-45deg, ${LAWAIH_TOKENS.textSecondary} 0 2px, transparent 2px 6px), repeating-linear-gradient(45deg, ${LAWAIH_TOKENS.textSecondary} 0 2px, ${LAWAIH_TOKENS.bgElevated} 2px 6px)`,
                  },
                ].map((row) => (
                  <div key={row.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: ENCORE.textSecondary, marginBottom: 4 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 14,
                            height: 10,
                            borderRadius: 2,
                            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                            background: row.background,
                            display: 'inline-block',
                          }}
                        />
                        <span>{row.label}</span>
                      </span>
                      <span style={{ ...TABULAR_NUMS_STYLE, color: LAWAIH_TOKENS.textPrimary, fontWeight: 600 }}>{row.val}m</span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 9999,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(3, Math.round((row.val / fmtTotal) * 100))}%`,
                          height: '100%',
                          background: row.background,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeSlide.id === 'identity' && hydratedRecap.temporal_badge_subtitle ? (
              <p style={{ color: ENCORE.textSecondary, fontSize: 16, lineHeight: 1.5, margin: 0 }}>
                {hydratedRecap.temporal_badge_subtitle}
              </p>
            ) : null}

            {activeSlide.id === 'share' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportPng}
                  style={{
                    height: 40,
                    padding: '0 20px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.accentPrimary,
                    color: LAWAIH_TOKENS.accentOnPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    opacity: exporting ? 0.5 : 1,
                    cursor: exporting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Ionicons name="share-outline" size={16} color="currentColor" aria-hidden={true} />
                  {exporting ? 'Saving…' : 'Save story'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/blend')}
                  style={{
                    height: 40,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                    backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Start a Blend
                </button>
              </div>
            )}
          </div>
        )}

        {hasMeasuredRecapData ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 24 }}>
            <button
              type="button"
              disabled={slideIdx === 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                color: LAWAIH_TOKENS.textPrimary,
                opacity: slideIdx === 0 ? 0.45 : 1,
                fontSize: 13,
                fontWeight: 600,
                cursor: slideIdx === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              Back
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exporting}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: 'transparent',
                color: LAWAIH_TOKENS.textSecondary,
                opacity: exporting ? 0.5 : 1,
                fontSize: 13,
                fontWeight: 600,
                cursor: exporting ? 'not-allowed' : 'pointer',
              }}
            >
              Save image
            </button>

            <button
              type="button"
              onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {slideIdx === slides.length - 1 ? 'Replay' : 'Next'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
