import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackdropLoopItem,
  BackdropQualityTier,
  ResolvedBackdrop,
  resolveBackdropVideoUrl,
  selectInitialBackdropTier,
  stepDownBackdropTier,
} from '../../services/clipBackdropService';
import { resolveClipAudioUrl, WAVEFORM_BARS } from './lamhatHelpers';

export const WindowedBackdropVideo: React.FC<{
  item: BackdropLoopItem;
  isActive: boolean;
  isPlaying: boolean;
  isHiddenDoc: boolean;
  stallEpoch: number;
}> = ({ item, isActive, isPlaying, isHiddenDoc, stallEpoch }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [tier, setTier] = useState<BackdropQualityTier>(() => selectInitialBackdropTier());
  const [fadingIn, setFadingIn] = useState(false);
  const lastStallEpochRef = useRef(stallEpoch);

  useEffect(() => {
    setTier(selectInitialBackdropTier());
  }, [item.id]);

  // Step down backdrop quality tier immediately if audio stalls on the active slide
  useEffect(() => {
    if (stallEpoch !== lastStallEpochRef.current) {
      lastStallEpochRef.current = stallEpoch;
      if (isActive) {
        setTier((prev) => stepDownBackdropTier(prev));
      }
    }
  }, [stallEpoch, isActive]);

  const activeSrc = resolveBackdropVideoUrl(item, tier);

  useEffect(() => {
    if (!activeSrc) return;
    setFadingIn(true);
    const t = window.setTimeout(() => setFadingIn(false), 230);
    return () => window.clearTimeout(t);
  }, [activeSrc]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeSrc) return;
    if (isActive && isPlaying && !isHiddenDoc) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isActive, isPlaying, isHiddenDoc, activeSrc]);

  // Downgrade one tier on video decode/network error or >1500ms stall without touching audio/lyrics
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeSrc || tier === 'poster') return;

    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    const clearWait = () => {
      if (waitTimer) {
        clearTimeout(waitTimer);
        waitTimer = null;
      }
    };
    const onWaiting = () => {
      clearWait();
      if (!isActive || !isPlaying || isHiddenDoc) return;
      waitTimer = setTimeout(() => {
        setTier((prev) => stepDownBackdropTier(prev));
      }, 1500);
    };
    const onError = () => {
      clearWait();
      setTier((prev) => stepDownBackdropTier(prev));
    };

    el.addEventListener('waiting', onWaiting);
    el.addEventListener('playing', clearWait);
    el.addEventListener('canplay', clearWait);
    el.addEventListener('error', onError);

    return () => {
      clearWait();
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('playing', clearWait);
      el.removeEventListener('canplay', clearWait);
      el.removeEventListener('error', onError);
    };
  }, [activeSrc, tier, isActive, isPlaying, isHiddenDoc]);

  useEffect(() => {
    const el = videoRef.current;
    return () => {
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // ignore
        }
      }
    };
  }, [activeSrc]);

  if (tier === 'poster' || !activeSrc) {
    return item.posterUrl ? (
      <img
        key={`poster-${item.id}`}
        src={item.posterUrl}
        alt=""
        aria-hidden="true"
        className="lamhat-poster-kenburns"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          pointerEvents: 'none',
        }}
      />
    ) : null;
  }

  return (
    <video
      ref={videoRef}
      key={activeSrc}
      src={activeSrc}
      poster={item.posterUrl || undefined}
      muted
      loop
      playsInline
      crossOrigin="anonymous"
      preload={isActive ? 'auto' : 'metadata'}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        opacity: fadingIn ? 0.55 : 1,
        transition: 'opacity 220ms ease',
        pointerEvents: 'none',
      }}
    />
  );
};

// Native uploaded short video (`clip_source === 'native_clip'`) with aspect-ratio safe framing
export const NativeClipVideo: React.FC<{
  videoUrl: string;
  posterUrl?: string | null;
  isActive: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  isHiddenDoc: boolean;
  onVideoRef: (el: HTMLVideoElement | null) => void;
  onTimeTick: (curSec: number, durSec: number) => void;
  onAutoplayBlocked: () => void;
  onEndedLoop: () => void;
}> = ({
  videoUrl,
  posterUrl,
  isActive,
  isPlaying,
  isMuted,
  isHiddenDoc,
  onVideoRef,
  onTimeTick,
  onAutoplayBlocked,
  onEndedLoop,
}) => {
  const elRef = useRef<HTMLVideoElement | null>(null);
  const [isPortraitFit, setIsPortraitFit] = useState(true);

  const attachRef = useCallback(
    (node: HTMLVideoElement | null) => {
      elRef.current = node;
      if (isActive) onVideoRef(node);
    },
    [isActive, onVideoRef]
  );

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    el.muted = isMuted;
    if (isActive && isPlaying && !isHiddenDoc) {
      el.play().catch((err: any) => {
        if (err?.name === 'NotAllowedError') {
          onAutoplayBlocked();
        }
      });
    } else {
      el.pause();
    }
  }, [isActive, isPlaying, isMuted, isHiddenDoc, onAutoplayBlocked]);

  useEffect(() => {
    const el = elRef.current;
    return () => {
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <>
      {!isPortraitFit && posterUrl ? (
        <img
          src={posterUrl}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: -24,
            width: 'calc(100% + 48px)',
            height: 'calc(100% + 48px)',
            objectFit: 'cover',
            filter: 'blur(24px) brightness(0.42)',
            transform: 'scale(1.08)',
            pointerEvents: 'none',
          }}
        />
      ) : null}
      <video
        ref={attachRef}
        src={resolveClipAudioUrl(videoUrl)}
        poster={posterUrl || undefined}
        playsInline
        muted={isMuted}
        preload={isActive ? 'auto' : 'metadata'}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setIsPortraitFit(v.videoWidth / v.videoHeight <= 0.85);
          }
        }}
        onTimeUpdate={(e) => {
          if (!isActive) return;
          const v = e.currentTarget;
          onTimeTick(v.currentTime || 0, Number.isFinite(v.duration) ? v.duration : 30);
        }}
        onEnded={() => {
          if (isActive) onEndedLoop();
        }}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          objectFit: isPortraitFit ? 'cover' : 'contain',
          backgroundColor: isPortraitFit ? '#0A0B0C' : 'transparent',
          pointerEvents: 'none',
        }}
      />
    </>
  );
};

// GPU compositor-only fallback waveform pulse when lyrics are processing/unavailable
export const MinimalWaveformPulse: React.FC<{ isPlaying: boolean; isActive: boolean }> = React.memo(
  ({ isPlaying, isActive }) => {
    const running = isActive && isPlaying;
    return (
      <div
        aria-hidden="true"
        data-clip-waveform="24"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3.5,
          height: 28,
        }}
      >
        {Array.from({ length: WAVEFORM_BARS }).map((_, i) => (
          <span
            key={i}
            className="lawaih-waveform-bar"
            style={{
              backgroundColor: i % 3 === 0 ? '#348888' : 'rgba(229, 229, 231, 0.72)',
              animationDelay: `${-((i % 7) * 0.14).toFixed(2)}s`,
              animationPlayState: running ? 'running' : 'paused',
            }}
          />
        ))}
      </div>
    );
  }
);

