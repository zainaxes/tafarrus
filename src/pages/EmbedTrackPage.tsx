import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { DecorativeIonicons as Ionicons } from '../components/DecorativeIonicons';
import { fetchTrackByIdOrSlug } from '../services/catalogService';
import { useLawaih } from '../context/LawaihContext';
import { Track } from '../types/catalog';
import { LAWAIH_TOKENS, TABULAR_NUMS_STYLE } from '../theme/tokens';
import { SmartArtwork } from '../components/SmartArtwork';
import { InlineErrorRetry } from '../components/InlineErrorRetry';
import { classifyFetchError, FetchFailure } from '../types/fetchResult';
import { formatDuration } from '../utils/formatDuration';

interface EmbedTrackPageProps {
  trackId: string;
}

export const EmbedTrackPage: React.FC<EmbedTrackPageProps> = ({ trackId }) => {
  const { catalog } = useLawaih();
  const [track, setTrack] = useState<Track | null>(() => {
    const all = catalog?.tracks || [];
    return all.find((t) => t.id === trackId) || null;
  });
  const [loading, setLoading] = useState<boolean>(!track);
  const [loadError, setLoadError] = useState<FetchFailure | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [startSec] = useState<number>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return 0;
    const rawT = new URLSearchParams(window.location.search).get('t');
    const parsed = rawT ? Number.parseInt(rawT, 10) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  });
  const [shouldAutoplay] = useState<boolean>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autoplay') === '1';
  });
  const appliedStartRef = useRef<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(startSec);
  const [duration, setDuration] = useState<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchTrackByIdOrSlug(trackId, catalog)
      .then((found: Track | null) => {
        if (!cancelled && found) {
          setTrack(found);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(classifyFetchError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trackId, catalog, retryNonce]);

  if (Platform.OS !== 'web') {
    return <View />;
  }

  const audioUrl = track?.audio_320k_url || track?.audio_64k_url || '';
  const canonicalUrl = `https://taffarus.com/track/${encodeURIComponent(track?.id || trackId)}${
    startSec > 0 ? `?t=${startSec}` : ''
  }`;
  const effectiveDur = duration > 0 ? duration : track?.duration_sec || 0;
  const pct = effectiveDur > 0 ? Math.min(100, (currentTime / effectiveDur) * 100) : 0;

  useEffect(() => {
    appliedStartRef.current = false;
    setAutoplayBlocked(false);
    setCurrentTime(startSec);
  }, [trackId, startSec]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (audio.paused) {
      setAutoplayBlocked(false);
      audio.play().catch(() => {
        setAutoplayBlocked(true);
      });
    } else {
      audio.pause();
    }
  };

  return (
    <div
      className="lawaih-embed-root"
      style={{
        minHeight: '100dvh',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        color: LAWAIH_TOKENS.textPrimary,
        fontFamily: LAWAIH_TOKENS.fontSans,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 640,
          backgroundColor: LAWAIH_TOKENS.bgCanvas,
          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
          borderRadius: 12,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxSizing: 'border-box',
        }}
      >
        {loading && !track ? (
          <div style={{ fontSize: 13, color: LAWAIH_TOKENS.textSubdued }}>
            Loading recording from Taffarus…
          </div>
        ) : loadError && !track ? (
          <InlineErrorRetry
            compact
            code={loadError.code}
            title="Could not load recording"
            message={loadError.message}
            onRetry={() => setRetryNonce((n) => n + 1)}
            testID="embed-track-error"
          />
        ) : !track ? (
          <div style={{ fontSize: 13, color: LAWAIH_TOKENS.textSubdued }}>
            Recording unavailable.{' '}
            <a
              href={canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: LAWAIH_TOKENS.accentPrimaryHover }}
            >
              Listen on Taffarus
            </a>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div style={{ flexShrink: 0 }}>
                <SmartArtwork
                  uri={track.cover_url || track.reciter?.avatar_url}
                  seedId={track.id}
                  title={track.title}
                  categoryHint={track.category_slug || 'quran'}
                  size={52}
                  borderRadius={8}
                />
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  dir="auto"
                  data-testid="embed-track-title"
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: LAWAIH_TOKENS.textHeading,
                    lineHeight: 1.35,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    unicodeBidi: 'plaintext',
                  }}
                >
                  {track.title}
                </div>
                <div
                  dir="auto"
                  style={{
                    fontSize: 12,
                    color: LAWAIH_TOKENS.textSubdued,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginTop: 2,
                  }}
                >
                  {track.reciter?.name || 'Taffarus'}
                </div>
              </div>

              <button
                type="button"
                data-testid="embed-play-button"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={togglePlay}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Ionicons
                  name={playing ? 'pause' : 'play'}
                  size={18}
                  color={LAWAIH_TOKENS.accentOnPrimary}
                  style={playing ? undefined : { marginLeft: 2 }}
                />
              </button>
            </div>
            {autoplayBlocked ? (
              <div
                role="status"
                data-testid="embed-autoplay-blocked"
                style={{ fontSize: 12, color: LAWAIH_TOKENS.textSecondary }}
              >
                Autoplay blocked by browser. Tap Play to listen.
              </div>
            ) : null}

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 12, color: LAWAIH_TOKENS.textSubdued }}>
                {formatDuration(currentTime, false)}
              </span>
              <input
                type="range"
                min={0}
                max={effectiveDur || 100}
                value={currentTime}
                aria-label="Seek audio position"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (audioRef.current) {
                    audioRef.current.currentTime = v;
                  }
                  setCurrentTime(v);
                }}
                style={{
                  flex: 1,
                  accentColor: LAWAIH_TOKENS.accentPrimaryHover,
                  cursor: 'pointer',
                  background: `linear-gradient(to right, ${LAWAIH_TOKENS.accentPrimary} ${pct}%, ${LAWAIH_TOKENS.borderHover} ${pct}%)`,
                  height: 4,
                }}
              />
              <span style={{ ...TABULAR_NUMS_STYLE, fontSize: 12, color: LAWAIH_TOKENS.textSubdued }}>
                {formatDuration(effectiveDur, false)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 12,
                color: LAWAIH_TOKENS.textSubdued,
              }}
            >
              <span>Taffarus · Ad-Free Islamic Audio</span>
              <a
                href={canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: LAWAIH_TOKENS.accentPrimaryHover,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Listen on Taffarus
              </a>
            </div>

            {audioUrl ? (
              <audio
                ref={audioRef}
                src={audioUrl}
                preload="metadata"
                onPlay={() => {
                  setAutoplayBlocked(false);
                  setPlaying(true);
                }}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration || 0;
                  setDuration(dur);
                  if (!appliedStartRef.current && startSec > 0 && (!dur || startSec < dur)) {
                    appliedStartRef.current = true;
                    e.currentTarget.currentTime = startSec;
                    setCurrentTime(startSec);
                  }
                  if (shouldAutoplay && e.currentTarget.paused) {
                    e.currentTarget.play().catch(() => {
                      setAutoplayBlocked(true);
                    });
                  }
                }}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};
