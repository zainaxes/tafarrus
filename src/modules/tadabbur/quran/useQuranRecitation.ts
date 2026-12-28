/**
 * Taffarus Tadabbur — Bulletproof Quran Recitation Audio Hook (`useQuranRecitation`)
 *
 * Implements the strict state machine `'idle' | 'loading' | 'playing' | 'paused'`
 * backed by `recitationMachineReducer`:
 *  - Starts from the first Ayah visible on the current page (or any tapped Ayah)
 *  - Pause & Resume preserves the exact millisecond timestamp without restarting
 *  - Automatic page advance when recitation moves to an Ayah on the next page
 *  - Graceful manual page-turn override: smoothly jumps playback to the first Ayah
 *    of the newly opened page instead of yanking the user back
 *  - Screen Wake Lock (`navigator.wakeLock`) acquired while playing, re-acquired
 *    on visibility change, and cleanly released on pause/stop/unmount
 *  - Zero orphaned audio streams on unmount
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';
import { claimAudioFocus, releaseAudioFocus } from '../../../services/audioFocus';
import {
  EVERYAYAH_RECITERS,
  getAyahAudioUrl,
  getEveryAyahFallbackUrl,
  getResolvedReciters,
  loadAyahWordTimings,
} from '../realCorpusService';
import {
  NEXT_PLAYBACK_RATE,
  QURAN_RECITER_STORAGE_KEY,
  createInitialRecitationState,
  recitationMachineReducer,
  resolveReciteToggleIntent,
  type RecitationMachineState,
  type RecitationPlaybackRate,
} from '../phase4FlagshipLogic';
import { surahOfflineStore } from './storage/surahOfflineStore';

export interface UseQuranRecitationOptions {
  activeSurah: number;
  totalAyahsInSurah: number;
  firstVisibleAyahOnPage: number;
  packBaseUrl?: string;
  onPauseHostAudio?: () => Promise<void> | void;
  /** Called whenever active recited Ayah changes so the reader can auto-turn pages */
  onRecitedAyahFocus?: (surah: number, ayah: number) => void;
  /** Called when recitation finishes the final Ayah of Surah 1..113 */
  onSurahCompleted?: (nextSurah: number) => void;
}

export interface UseQuranRecitationResult {
  activeWordId: string;
  getActiveWordId: () => string | null;
  subscribeActiveWord: (cb: (wordId: string | null) => void) => () => void;
  state: RecitationMachineState;
  reciters: ReturnType<typeof getResolvedReciters>;
  toggleReciteFromTopBar: () => void;
  playFromAyah: (surah: number, ayah: number) => void;
  togglePlayPause: () => void;
  nextAyah: () => void;
  prevAyah: () => void;
  setReciter: (reciterId: string) => void;
  cyclePlaybackRate: () => void;
  toggleRepeat: () => void;
  closeAndStop: () => void;
  /** Call when the user manually turns/jumps pages while reading */
  notifyManualPageTurn: (firstAyahOnNewPage: number) => void;
}

export const HOST_MEDIA_PLAYING_EVENT = 'taffarus:host-media-playing';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

function readStoredReciter(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(QURAN_RECITER_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    }
  } catch {
    // ignore storage restriction
  }
  return EVERYAYAH_RECITERS[0].id;
}

export function useQuranRecitation(
  options: UseQuranRecitationOptions
): UseQuranRecitationResult {
  const {
    activeSurah,
    totalAyahsInSurah,
    firstVisibleAyahOnPage,
    packBaseUrl,
    onPauseHostAudio,
    onRecitedAyahFocus,
    onSurahCompleted,
  } = options;

  const [state, dispatch] = useReducer(
    recitationMachineReducer,
    undefined,
    () => createInitialRecitationState(readStoredReciter())
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedTrackKeyRef = useRef<string>('');
  const usedFallbackUrlRef = useRef<boolean>(false);
  const loadGenRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const wakeLockRequestingRef = useRef<boolean>(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const totalAyahsRef = useRef(totalAyahsInSurah);
  totalAyahsRef.current = totalAyahsInSurah;

  const timingRef = useRef<{
    reciter: string;
    track: import('../types').AyahAudioTimingTrack;
  } | null>(null);
  const activeWordIdRef = useRef<string | null>(null);
  const wordSubscribersRef = useRef<Set<(wordId: string | null) => void>>(new Set());

  const emitActiveWord = useCallback((nextWordId: string | null) => {
    if (activeWordIdRef.current === nextWordId) return;
    activeWordIdRef.current = nextWordId;
    wordSubscribersRef.current.forEach((cb) => cb(nextWordId));
  }, []);

  const getActiveWordId = useCallback(() => activeWordIdRef.current, []);

  const subscribeActiveWord = useCallback((cb: (wordId: string | null) => void) => {
    wordSubscribersRef.current.add(cb);
    return () => {
      wordSubscribersRef.current.delete(cb);
    };
  }, []);

  const onFocusRef = useRef(onRecitedAyahFocus);
  onFocusRef.current = onRecitedAyahFocus;

  const onSurahCompletedRef = useRef(onSurahCompleted);
  onSurahCompletedRef.current = onSurahCompleted;

  const onPauseHostAudioRef = useRef(onPauseHostAudio);
  onPauseHostAudioRef.current = onPauseHostAudio;

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock && typeof lock.release === 'function') {
      lock.release().catch(() => {});
    }
  }, []);

  const acquireWakeLock = useCallback(() => {
    if (typeof navigator === 'undefined') return;
    if (wakeLockRef.current && !wakeLockRef.current.released) return;
    if (wakeLockRequestingRef.current) return;
    const wl = (navigator as unknown as {
      wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> };
    }).wakeLock;
    if (!wl || typeof wl.request !== 'function') return;
    wakeLockRequestingRef.current = true;
    wl.request('screen')
      .then((sentinel) => {
        wakeLockRequestingRef.current = false;
        if (stateRef.current.status === 'playing' || stateRef.current.status === 'loading') {
          wakeLockRef.current = sentinel;
          sentinel.addEventListener?.('release', () => {
            if (wakeLockRef.current === sentinel) {
              wakeLockRef.current = null;
            }
          });
        } else {
          sentinel.release().catch(() => {});
        }
      })
      .catch(() => {
        wakeLockRequestingRef.current = false;
        // WakeLock unsupported or denied — degrade silently
      });
  }, []);

  // Re-acquire WakeLock on tab return while actively playing
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        (stateRef.current.status === 'playing' || stateRef.current.status === 'loading')
      ) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [acquireWakeLock]);

  // Bidirectional audio exclusivity: if host global media player starts/resumes,
  // immediately pause Quran recitation and preserve exact timestamp
  const onHostMediaPlaying = useCallback(() => {
      const cur = stateRef.current;
      if (cur.status === 'playing' || cur.status === 'loading') {
        loadGenRef.current += 1;
        const audio = audioRef.current;
        const ms = audio ? Math.round((audio.currentTime || 0) * 1000) : cur.currentTimeMs;
        if (audio && !audio.paused) {
          try {
            audio.pause();
          } catch {
            // ignore
          }
        }
        releaseWakeLock();
        dispatch({ type: 'PAUSE', currentTimeMs: ms });
      }
  }, [releaseWakeLock]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.addEventListener(HOST_MEDIA_PLAYING_EVENT, onHostMediaPlaying);
    return () => window.removeEventListener(HOST_MEDIA_PLAYING_EVENT, onHostMediaPlaying);
  }, [onHostMediaPlaying]);

  // Manage WakeLock lifecycle with playback status
  useEffect(() => {
    if (state.status === 'playing' || state.status === 'loading') {
      acquireWakeLock();
    } else {
      releaseWakeLock();
    }
  }, [state.status, acquireWakeLock, releaseWakeLock]);

  // Ensure audio instance & event listeners + full cleanup on unmount
  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const onPlaying = () => {
      const cur = stateRef.current;
      if (cur.status === 'loading' || cur.status === 'playing') {
        dispatch({ type: 'AUDIO_PLAYING' });
      }
    };

    const onTimeUpdate = () => {
      if (!Number.isFinite(audio.currentTime)) return;
      const cur = stateRef.current;
      const currentMs = Math.round(audio.currentTime * 1000);
      const timing = timingRef.current;
      const key = cur.surah && cur.ayah ? cur.surah + ':' + cur.ayah : '';
      const activeSegment =
        timing &&
        key &&
        timing.reciter === cur.reciterId &&
        timing.track.verse_key === key &&
        loadedTrackKeyRef.current === cur.reciterId + ':' + key
          ? timing.track.segments.find(
              (segment) => segment.start_ms <= currentMs && currentMs < segment.end_ms
            )
          : null;
      emitActiveWord(activeSegment ? key + ':' + activeSegment.word_position : null);
    };

    const onEnded = () => {
      const cur = stateRef.current;
      if (cur.surah === null || cur.ayah === null) return;
      if (cur.status !== 'playing' && cur.status !== 'loading') return;
      if (cur.repeatAyah) {
        loadedTrackKeyRef.current = '';
        dispatch({ type: 'AYAH_ENDED', totalAyahsInSurah: totalAyahsRef.current });
        return;
      }
      if (cur.ayah < totalAyahsRef.current) {
        dispatch({ type: 'AYAH_ENDED', totalAyahsInSurah: totalAyahsRef.current });
      } else if (cur.surah < 114 && onSurahCompletedRef.current) {
        const nextSurah = cur.surah + 1;
        onSurahCompletedRef.current(nextSurah);
        dispatch({ type: 'START_AYAH', surah: nextSurah, ayah: 1 });
      } else {
        dispatch({ type: 'AYAH_ENDED', totalAyahsInSurah: totalAyahsRef.current });
      }
    };

    const onError = () => {
      const cur = stateRef.current;
      const genAtError = loadGenRef.current;
      if (cur.status !== 'loading' && cur.status !== 'playing') return;
      if (
        !usedFallbackUrlRef.current &&
        cur.surah !== null &&
        cur.ayah !== null
      ) {
        usedFallbackUrlRef.current = true;
        const fallbackUrl = getEveryAyahFallbackUrl(
          cur.reciterId,
          cur.surah,
          cur.ayah,
          packBaseUrl
        );
        if (fallbackUrl && audio.src !== fallbackUrl) {
          audio.src = fallbackUrl;
          audio.playbackRate = cur.playbackRate;
          audio.play().catch(() => {
            if (loadGenRef.current === genAtError) {
              dispatch({ type: 'ERROR_FALLBACK_IDLE' });
            }
          });
          return;
        }
      }
      if (loadGenRef.current === genAtError) {
        dispatch({ type: 'ERROR_FALLBACK_IDLE' });
      }
    };

    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      releaseAudioFocus(audio);
      loadGenRef.current += 1;
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // ignore cleanup errors
      }
      audioRef.current = null;
      loadedTrackKeyRef.current = '';
      releaseWakeLock();
    };
  }, [packBaseUrl, releaseWakeLock]);

  // Keep playbackRate synced live without restarting audio
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = state.playbackRate;
    }
  }, [state.playbackRate]);

  // Drive HTML5 Audio from reducer state transitions (generation-guarded against rapid clicks)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (state.status === 'idle' || state.surah === null || state.ayah === null) {
      releaseAudioFocus(audio);
      loadGenRef.current += 1;
      if (!audio.paused) audio.pause();
      loadedTrackKeyRef.current = '';
      return;
    }

    if (state.status === 'paused') {
      releaseAudioFocus(audio);
      loadGenRef.current += 1;
      if (!audio.paused) audio.pause();
      return;
    }

    claimAudioFocus(audio, onHostMediaPlaying);
    const trackKey = `${state.reciterId}:${state.surah}:${state.ayah}`;
    const needsLoad = loadedTrackKeyRef.current !== trackKey;

    if (state.status === 'loading' || needsLoad) {
      const myGen = ++loadGenRef.current;
      loadedTrackKeyRef.current = trackKey;
      usedFallbackUrlRef.current = false;
      const targetReciterId = state.reciterId;
      const targetSurah = state.surah;
      const targetAyah = state.ayah;
      const targetRate = state.playbackRate;
      const targetTimeMs = state.currentTimeMs;

      void Promise.resolve(onPauseHostAudioRef.current?.()).catch(() => {});
      onFocusRef.current?.(targetSurah, targetAyah);

      const startPlayback = (srcUrl: string) => {
        if (loadGenRef.current !== myGen) return;
        audio.src = srcUrl;
        audio.playbackRate = targetRate;
        if (targetTimeMs > 0) {
          try {
            audio.currentTime = targetTimeMs / 1000;
          } catch {
            // ignore pre-metadata seek error
          }
        }
        audio.play().catch(() => {
          if (loadGenRef.current === myGen) {
            dispatch({ type: 'ERROR_FALLBACK_IDLE' });
          }
        });
      };

      if (surahOfflineStore.hasDownloadedAudio(targetReciterId, targetSurah)) {
        void surahOfflineStore
          .resolveAyahAudioUri(targetReciterId, targetSurah, targetAyah)
          .then((localUri) => {
            if (loadGenRef.current !== myGen) return;
            if (localUri) {
              usedFallbackUrlRef.current = true;
              startPlayback(localUri);
            } else {
              startPlayback(getAyahAudioUrl(targetReciterId, targetSurah, targetAyah, packBaseUrl));
            }
          })
          .catch(() => {
            if (loadGenRef.current === myGen) {
              startPlayback(getAyahAudioUrl(targetReciterId, targetSurah, targetAyah, packBaseUrl));
            }
          });
      } else {
        startPlayback(getAyahAudioUrl(targetReciterId, targetSurah, targetAyah, packBaseUrl));
      }
      return;
    }

    if (state.status === 'playing' && audio.paused) {
      const myGen = ++loadGenRef.current;
      void Promise.resolve(onPauseHostAudioRef.current?.()).catch(() => {});
      audio.playbackRate = state.playbackRate;
      audio.play().catch(() => {
        if (loadGenRef.current === myGen) {
          dispatch({ type: 'ERROR_FALLBACK_IDLE' });
        }
      });
    }
  }, [
    onHostMediaPlaying,
    state.status,
    state.surah,
    state.ayah,
    state.reciterId,
    state.playbackRate,
    packBaseUrl,
  ]);

  const playFromAyah = useCallback((surah: number, ayah: number) => {
    loadedTrackKeyRef.current = '';
    dispatch({ type: 'START_AYAH', surah, ayah });
  }, []);

  const togglePlayPause = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status === 'playing' || cur.status === 'loading') {
      const ms = audioRef.current
        ? Math.round((audioRef.current.currentTime || 0) * 1000)
        : cur.currentTimeMs;
      dispatch({ type: 'PAUSE', currentTimeMs: ms });
    } else if (cur.status === 'paused' && cur.surah !== null && cur.ayah !== null) {
      dispatch({ type: 'RESUME' });
    } else {
      loadedTrackKeyRef.current = '';
      dispatch({
        type: 'START_AYAH',
        surah: activeSurah,
        ayah: Math.max(1, firstVisibleAyahOnPage),
      });
    }
  }, [activeSurah, firstVisibleAyahOnPage]);

  const toggleReciteFromTopBar = useCallback(() => {
    const cur = stateRef.current;
    const intent = resolveReciteToggleIntent(cur, activeSurah);
    if (intent === 'pause') {
      const ms = audioRef.current
        ? Math.round((audioRef.current.currentTime || 0) * 1000)
        : cur.currentTimeMs;
      dispatch({ type: 'PAUSE', currentTimeMs: ms });
    } else if (intent === 'resume') {
      dispatch({ type: 'RESUME' });
    } else {
      loadedTrackKeyRef.current = '';
      dispatch({
        type: 'START_AYAH',
        surah: activeSurah,
        ayah: Math.max(1, firstVisibleAyahOnPage),
      });
    }
  }, [activeSurah, firstVisibleAyahOnPage]);

  const nextAyah = useCallback(() => {
    dispatch({ type: 'NEXT_AYAH', totalAyahsInSurah: totalAyahsRef.current });
  }, []);

  const prevAyah = useCallback(() => {
    dispatch({ type: 'PREV_AYAH' });
  }, []);

  const setReciter = useCallback((reciterId: string) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(QURAN_RECITER_STORAGE_KEY, reciterId);
      }
    } catch {
      // ignore storage errors
    }
    loadedTrackKeyRef.current = '';
    dispatch({ type: 'SET_RECITER', reciterId });
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    const nextRate: RecitationPlaybackRate =
      NEXT_PLAYBACK_RATE[stateRef.current.playbackRate] ?? 1;
    dispatch({ type: 'SET_RATE', playbackRate: nextRate });
  }, []);

  const toggleRepeat = useCallback(() => {
    dispatch({ type: 'TOGGLE_REPEAT' });
  }, []);

  const closeAndStop = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    loadedTrackKeyRef.current = '';
    emitActiveWord(null);
    dispatch({ type: 'STOP_AND_CLOSE' });
  }, [emitActiveWord]);

  const notifyManualPageTurn = useCallback(
    (firstAyahOnNewPage: number) => {
      if (
        stateRef.current.status === 'playing' ||
        stateRef.current.status === 'loading'
      ) {
        loadedTrackKeyRef.current = '';
        dispatch({
          type: 'MANUAL_PAGE_TURN',
          surah: activeSurah,
          firstAyahOnNewPage: Math.max(1, firstAyahOnNewPage),
        });
      }
    },
    [activeSurah]
  );

  useEffect(() => {
    if (!state.surah || !state.ayah || state.status !== 'playing') {
      emitActiveWord(null);
      return;
    }
    let active = true;
    const key = state.surah + ':' + state.ayah;
    void loadAyahWordTimings(state.reciterId, state.surah, state.ayah).then((track) => {
      if (!active || !track) return;
      timingRef.current = { reciter: state.reciterId, track };
      const audio = audioRef.current;
      if (audio && Number.isFinite(audio.currentTime) && loadedTrackKeyRef.current === state.reciterId + ':' + key) {
        const currentMs = Math.round(audio.currentTime * 1000);
        const seg = track.segments.find(
          (segment) => segment.start_ms <= currentMs && currentMs < segment.end_ms
        );
        emitActiveWord(seg ? key + ':' + seg.word_position : null);
      }
    });
    return () => {
      active = false;
    };
  }, [emitActiveWord, state.surah, state.ayah, state.reciterId, state.status]);
  return {
    activeWordId: '',
    getActiveWordId,
    subscribeActiveWord,
    state,
    reciters: getResolvedReciters(),
    toggleReciteFromTopBar,
    playFromAyah,
    togglePlayPause,
    nextAyah,
    prevAyah,
    setReciter,
    cyclePlaybackRate,
    toggleRepeat,
    closeAndStop,
    notifyManualPageTurn,
  };
}
