import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getApiOrigin } from '../platform/detect';
import { creatorSupabase } from '../services/creatorService';

export interface VoiceSearchState {
  listening: boolean;
  processing: boolean;
  error: string | null;
  level: number;
  startVoiceSearch: () => Promise<void>;
  stopVoiceSearch: () => void;
}

type SpeechRecCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getBrowserSpeechRecognition(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function baseAudioMime(rawMime: string): string {
  const clean = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (
    clean === 'audio/webm' ||
    clean === 'audio/ogg' ||
    clean === 'audio/mp4' ||
    clean === 'audio/mpeg' ||
    clean === 'audio/wav' ||
    clean === 'audio/aac'
  ) {
    return clean;
  }
  return 'audio/webm';
}

function extensionForMime(mime: string): string {
  if (mime === 'audio/mp4') return 'voice.m4a';
  if (mime === 'audio/ogg') return 'voice.ogg';
  if (mime === 'audio/mpeg') return 'voice.mp3';
  if (mime === 'audio/wav') return 'voice.wav';
  if (mime === 'audio/aac') return 'voice.aac';
  return 'voice.webm';
}

/**
 * Unified Multilingual Voice Search Hook (Urdu, Arabic, English, Islamic terms).
 * 1. Native Android SpeechRecognizer bridge (when present in Capacitor).
 * 2. MediaRecorder + 1.8s silence auto-stop -> POST /api/search/voice
 *    (sends Supabase Bearer JWT when signed in; works for guests under IP rate limit).
 * 3. Browser Web Speech API fallback (Chrome, Edge, Safari) when server STT is unavailable.
 */
export function useVoiceSearch(
  onTranscript: (transcript: string, language?: string) => void
): VoiceSearchState {
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  const cleanupMedia = useCallback(() => {
    if (maxTimerRef.current) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setLevel(0);
  }, []);

  const stopVoiceSearch = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        cleanupMedia();
      }
    } else {
      cleanupMedia();
    }
    setListening(false);
  }, [cleanupMedia]);

  const tryBrowserSpeechFallback = useCallback((): boolean => {
    const SpeechRec = getBrowserSpeechRecognition();
    if (!SpeechRec) return false;
    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      const htmlLang =
        typeof document !== 'undefined' ? document.documentElement?.lang || '' : '';
      rec.lang = /^ur/i.test(htmlLang)
        ? 'ur-PK'
        : /^ar/i.test(htmlLang)
        ? 'ar-SA'
        : navigator.language || 'en-US';

      let delivered = false;
      rec.onresult = (ev) => {
        const text = ev?.results?.[0]?.[0]?.transcript?.trim();
        if (text) {
          delivered = true;
          setError(null);
          onTranscript(text, rec.lang.slice(0, 2).toLowerCase());
        }
      };
      rec.onerror = (ev) => {
        speechRecRef.current = null;
        setListening(false);
        setProcessing(false);
        if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
          setError('Microphone permission denied. Please enable mic access.');
        } else if (ev?.error !== 'aborted') {
          setError('Could not recognize voice query. Try speaking again.');
        }
      };
      rec.onend = () => {
        speechRecRef.current = null;
        setListening(false);
        setProcessing(false);
        if (!delivered) {
          // leave any error message from onerror intact
        }
      };
      speechRecRef.current = rec;
      setListening(true);
      setProcessing(false);
      rec.start();
      return true;
    } catch {
      speechRecRef.current = null;
      return false;
    }
  }, [onTranscript]);

  const startVoiceSearch = useCallback(async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    setError(null);

    if (window.isSecureContext === false) {
      setError('Voice search requires a secure HTTPS connection.');
      return;
    }

    // 1. Native Android SpeechRecognizer bridge if available
    const capPlugins = (window as unknown as {
      Capacitor?: { Plugins?: { LawaihVoice?: { startListening?: () => Promise<{ transcript?: string }> } } };
    }).Capacitor?.Plugins;
    if (capPlugins?.LawaihVoice?.startListening) {
      try {
        setListening(true);
        const res = await capPlugins.LawaihVoice.startListening();
        setListening(false);
        if (res?.transcript?.trim()) {
          setError(null);
          onTranscript(res.transcript.trim());
          return;
        }
        setError('No speech detected. Try speaking again.');
        return;
      } catch (err) {
        setListening(false);
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : String(err || '');
        if (code === 'CANCELLED' || /cancel/i.test(msg)) return;
        if (code === 'PERMISSION_DENIED' || code === 'ERROR_INSUFFICIENT_PERMISSIONS' || /permission/i.test(msg)) {
          setError('Microphone permission denied. Please enable mic access in settings.');
          return;
        }
        if (code === 'ERROR_NO_MATCH' || code === 'ERROR_SPEECH_TIMEOUT') {
          setError('Could not catch that. Please try speaking again.');
          return;
        }
        if (code === 'ERROR_NETWORK') {
          setError('Network error during voice search. Check your connection.');
          return;
        }
        if (code === 'ERROR_AUDIO') {
          setError('Microphone error. Please check your device audio input.');
          return;
        }
        // Only fall through to MediaRecorder / Web Speech when native speech service is missing
        if (code !== 'UNAVAILABLE' && !/unavailable/i.test(msg)) {
          setError(msg || 'Voice search failed. Please try again.');
          return;
        }
      }
    }

    // 2. If MediaRecorder is unavailable, go straight to browser SpeechRecognition
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (!tryBrowserSpeechFallback()) {
        setError('Voice search is unavailable in this browser.');
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const cleanMime = baseAudioMime(recorder.mimeType || mimeCandidate || 'audio/webm');
        cleanupMedia();
        setListening(false);
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: cleanMime });
        if (blob.size < 400) {
          setError('No speech detected. Try speaking closer to the mic.');
          return;
        }

        setProcessing(true);
        try {
          const form = new FormData();
          form.append('file', blob, extensionForMime(cleanMime));

          const headers: Record<string, string> = {};
          try {
            const { data } = await creatorSupabase.auth.getSession();
            const token = data?.session?.access_token;
            if (token) {
              headers.Authorization = `Bearer ${token}`;
            }
          } catch {
            // Guest request proceeds under IP rate limit
          }

          const apiBase = getApiOrigin();
          const res = await fetch(`${apiBase}/api/search/voice`, {
            method: 'POST',
            headers,
            body: form,
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json?.ok && json?.transcript) {
            setError(null);
            onTranscript(String(json.transcript).trim(), json.language);
            return;
          }

          // Server STT rejected or failed -> offer transparent fallback hint
          setError(
            json?.error ||
              (res.status === 401
                ? 'Voice search needs an update. Tap mic again to retry.'
                : 'Could not recognize voice query. Try speaking again.')
          );
        } catch {
          setError('Voice search could not reach the server. Check your connection.');
        } finally {
          setProcessing(false);
        }
      };

      // Silence auto-stop (1.8s) + live level meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          let lastSpeechAt = performance.now();
          let hadSpeech = false;

          const monitor = () => {
            if (!recorderRef.current || recorderRef.current.state !== 'recording') {
              ctx.close().catch(() => {});
              return;
            }
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / buf.length);
            setLevel(Math.min(1, rms * 6));
            const now = performance.now();
            if (rms > 0.022) {
              hadSpeech = true;
              lastSpeechAt = now;
            } else if (hadSpeech && now - lastSpeechAt > 1800) {
              stopVoiceSearch();
              ctx.close().catch(() => {});
              return;
            }
            rafRef.current = window.requestAnimationFrame(monitor);
          };
          rafRef.current = window.requestAnimationFrame(monitor);
        } catch {
          // ignore level meter errors
        }
      }

      recorder.start(250);
      setListening(true);
      maxTimerRef.current = window.setTimeout(() => stopVoiceSearch(), 12000);
    } catch (err) {
      cleanupMedia();
      setListening(false);
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone permission denied. Please enable mic access.');
      } else if (name === 'NotFoundError') {
        setError('No microphone detected on this device.');
      } else if (!tryBrowserSpeechFallback()) {
        setError('Could not access microphone.');
      }
    }
  }, [cleanupMedia, onTranscript, stopVoiceSearch, tryBrowserSpeechFallback]);

  useEffect(() => {
    return () => {
      stopVoiceSearch();
    };
  }, [stopVoiceSearch]);

  return {
    listening,
    processing,
    error,
    level,
    startVoiceSearch,
    stopVoiceSearch,
  };
}
