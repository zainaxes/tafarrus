import { Platform } from 'react-native';
import {
  LYRICS_LANGUAGES_BY_CODE,
  LyricsPayload,
  SyncedLyricLine,
  getSavedLyricsLang,
  saveLyricsLang,
} from '../../services/lyricsService';
import { LamhatClip } from '../../services/phase2Service';
import { Track } from '../../types/catalog';
import { getApiOrigin } from '../../platform/detect';

export interface LamhatPlayerProps {
  seedTrackId?: string;
  manageMainAudioInShell?: boolean;
  onNavigate?: (path: string) => void;
  onClose?: () => void;
  onHandoffToFullTrack?: (track: Track, currentMillis: number, openMushaf: boolean) => void;
}

export const CLIPS_TOPIC_OPTIONS = [
  { id: null as string | null, label: 'All (Auto)' },
  { id: 'quran', label: 'Quran' },
  { id: 'bayan', label: 'Bayan' },
  { id: 'naat', label: 'Naat' },
  { id: 'hadith', label: 'Hadith' },
] as const;

export const QUICK_TRANSLATION_LANGS = [
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'Urdu' },
  { code: 'ur-Latn', label: 'Roman Urdu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'id', label: 'Indonesian' },
  { code: 'tr', label: 'Turkish' },
  { code: 'fr', label: 'French' },
  { code: 'off', label: 'Off' },
] as const;

export const CLIPS_TRANS_LANG_KEY = 'lawaih_clips_trans_lang_v1';

export function loadInitialTranslationLang(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(CLIPS_TRANS_LANG_KEY);
    if (saved === 'off' || (saved && LYRICS_LANGUAGES_BY_CODE[saved])) return saved;
    const lyricsSaved = getSavedLyricsLang();
    if (lyricsSaved && lyricsSaved !== 'original') return lyricsSaved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveTranslationLangPref(code: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLIPS_TRANS_LANG_KEY, code);
    if (code !== 'off') saveLyricsLang(code);
  } catch {
    // ignore storage errors
  }
}

export function resolveClipStreamUrl(clip: LamhatClip, attempt = 0): string {
  const origin = getApiOrigin();
  const directCandidate = clip.r2_audio_url || clip.audio_url || '';

  // Attempt 0: Direct fast CDN / R2 audio when CORS-friendly
  if (Platform.OS === 'web' && attempt === 0 && directCandidate) {
    try {
      const host = new URL(directCandidate).hostname.toLowerCase();
      if (
        host === 'taffarusmain.taffarus.com' ||
        host === 'cdn.taffarus.com' ||
        host === 'lawaihmedia.zainaxes.com' ||
        host.endsWith('.r2.dev') ||
        host.endsWith('quranicaudio.com')
      ) {
        return directCandidate;
      }
    } catch {
      // fall through to edge stream endpoint
    }
  }

  // Attempt 0 (non-CDN) or Attempt 1: Edge-cached /api/stream/:trackId?tier=low
  if (Platform.OS === 'web' && attempt <= 1 && clip.track_id) {
    return `${origin}/api/stream/${encodeURIComponent(clip.track_id)}?tier=low&retry=${attempt}`;
  }

  // Attempt 2: Direct media proxy fallback
  if (Platform.OS === 'web' && directCandidate && /^https?:\/\//i.test(directCandidate)) {
    return `${origin}/api/media?url=${encodeURIComponent(directCandidate)}`;
  }

  if (Platform.OS === 'web' && clip.track_id) {
    return `${origin}/api/stream/${encodeURIComponent(clip.track_id)}?tier=low&retry=${attempt}`;
  }

  return directCandidate;
}

export function resolveClipAudioUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (Platform.OS !== 'web') return rawUrl;
  if (rawUrl.startsWith('/') || rawUrl.startsWith('blob:')) return rawUrl;
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    if (
      h.endsWith('r2.dev') ||
      h.endsWith('zainaxes.com') ||
      h.endsWith('quranicaudio.com') ||
      h.endsWith('islamic.network') ||
      h.endsWith('mp3quran.net')
    ) {
      return rawUrl;
    }
    return `${getApiOrigin()}/api/media?url=${encodeURIComponent(rawUrl)}`;
  } catch {
    return rawUrl;
  }
}

export const DISALLOWED_HALLUCINATION_SCRIPT_RE =
  /[\u0A00-\u0A7F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F\u0530-\u058F\u10A0-\u10FF]/g;

export function normalizeInlineLyricsSlice(
  inlineSlice: LamhatClip['lyrics_slice'],
  trackId: string,
  fallbackLang: string
): LyricsPayload | null {
  if (!inlineSlice || !Array.isArray(inlineSlice.lines) || inlineSlice.lines.length === 0) {
    return null;
  }

  const rawLines = inlineSlice.lines as any[];
  const first = rawLines[0];
  const isV2Ms =
    (inlineSlice as any).version === 2 ||
    (typeof first?.s === 'number' && typeof first?.start !== 'number');

  const lines: SyncedLyricLine[] = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const ln = rawLines[i];
    if (!ln || typeof ln !== 'object') continue;
    const text = String(ln.t ?? ln.text ?? '').trim();
    if (!text) continue;
    const start = isV2Ms
      ? Number(ln.s ?? 0) / 1000
      : Number(ln.start ?? ln.startSec ?? 0);
    const rawEnd = isV2Ms
      ? Number(ln.e ?? start * 1000 + 3500) / 1000
      : Number(ln.end ?? ln.endSec ?? start + 3.5);
    const end = Math.max(start + 0.2, Number.isFinite(rawEnd) ? rawEnd : start + 3.5);
    const tr =
      typeof ln.tr === 'string' && ln.tr.trim()
        ? ln.tr.trim()
        : typeof ln.translationEn === 'string' && ln.translationEn.trim()
        ? ln.translationEn.trim()
        : typeof ln.translation === 'string' && ln.translation.trim()
        ? ln.translation.trim()
        : undefined;
    const rawWords = Array.isArray(ln.words) ? ln.words : [];
    const words = rawWords
      .map((w: any) => {
        const word = String(w?.w ?? w?.word ?? '').trim();
        const ws = isV2Ms ? Number(w?.s ?? start * 1000) / 1000 : Number(w?.start ?? start);
        const we = isV2Ms
          ? Number(w?.e ?? end * 1000) / 1000
          : Number(w?.end ?? Math.max(ws + 0.15, end));
        return { word, start: ws, end: Math.max(ws + 0.05, we) };
      })
      .filter((w: { word: string }) => w.word.length > 0);

    lines.push({
      start,
      end,
      text,
      ...(tr ? { tr, translation: tr } : {}),
      ...(words.length > 0 ? { words } : {}),
    });
  }

  if (lines.length === 0) return null;
  lines.sort((a, b) => a.start - b.start);

  return {
    status: 'ready',
    source: (inlineSlice as any).source || 'track_lyrics',
    track_id: trackId,
    language: inlineSlice.language || fallbackLang,
    script: inlineSlice.script || undefined,
    is_rtl: Boolean(inlineSlice.is_rtl),
    syncType: (inlineSlice as any).syncType || inlineSlice.sync_type || (lines.some((l) => l.words?.length) ? 'word' : 'line'),
    lines,
  } as LyricsPayload;
}

export function hasReliableSyncedLyricsForWindow(
  payload: LyricsPayload | null | undefined,
  winStartSec: number,
  winEndSec: number,
  trackDurationSec?: number
): boolean {
  if (!payload || !Array.isArray(payload.lines) || payload.lines.length === 0) return false;
  const status = String(payload.status || '');
  if (
    status === 'processing' ||
    status === 'generating' ||
    status === 'unavailable' ||
    status === 'error'
  ) {
    return false;
  }

  // Reject static / unsynced lyrics whose timestamps are synthetic placeholders
  const syncType = String(payload.syncType || (payload as any).sync_type || '');
  const source = String(payload.source || '');
  if (
    payload.isStaticKalam ||
    payload.isQuranFollowAlong ||
    syncType === 'static' ||
    source === 'supabase_static' ||
    source === 'static' ||
    source === 'kalam_static'
  ) {
    return false;
  }

  const lines = payload.lines;
  const maxEndSec = lines.reduce(
    (mx, ln) => Math.max(mx, Number(ln.end) || Number(ln.start) || 0),
    0
  );

  // Reject mismatched Quran/API durations (e.g. 124s synthetic ayah timings on a 2600s Surah Yaseen file)
  if (
    (source === 'qdc_v4' ||
      source === 'quran_api' ||
      source === 'quran_verses' ||
      source === 'quran_text') &&
    trackDurationSec &&
    trackDurationSec > 60 &&
    (maxEndSec < trackDurationSec * 0.45 || maxEndSec > trackDurationSec * 1.45)
  ) {
    return false;
  }

  // Reject synthetic uniform-interval timings (e.g. idx * 4s or idx * 1s with zero word timings)
  if (lines.length >= 6 && !lines.some((ln) => ln.words && ln.words.length > 0)) {
    const firstDur = (Number(lines[0].end) || 0) - (Number(lines[0].start) || 0);
    if (firstDur > 0 && Math.abs(firstDur - Math.round(firstDur)) < 0.001) {
      let uniformCount = 0;
      for (let i = 0; i < lines.length; i += 1) {
        const s = Number(lines[i].start) || 0;
        const e = Number(lines[i].end) || 0;
        if (
          Math.abs(s - Math.round(s)) < 0.001 &&
          Math.abs(e - s - firstDur) < 0.001
        ) {
          uniformCount += 1;
        }
      }
      if (uniformCount / lines.length >= 0.9) {
        return false;
      }
    }
  }

  const wStart = Math.max(0, Number(winStartSec) || 0);
  const wEnd = Math.max(wStart + 10, Number(winEndSec) || wStart + 25);

  const windowLines = lines.filter((ln) => {
    const s = Number(ln.start) || 0;
    const e = Math.max(s + 0.1, Number(ln.end) || s + 3);
    return e >= wStart - 2 && s <= wEnd + 2 && Boolean(String(ln.text || '').trim());
  });

  // Require at least one real synced line overlapping the clip playback window
  if (windowLines.length === 0) return false;

  // Reject corrupted wrong-script Whisper hallucinations (e.g., Gurmukhi/CJK/Cyrillic on Urdu/Arabic audio)
  const combinedText = windowLines.map((ln) => ln.text).join(' ');
  const letterCount = (combinedText.match(/\p{L}/gu) || []).length;
  if (letterCount > 0) {
    const badMatches = combinedText.match(DISALLOWED_HALLUCINATION_SCRIPT_RE);
    if (badMatches && badMatches.length / letterCount >= 0.15) {
      return false;
    }
  }

  // Reject single stretched hallucination spanning >18s with only a handful of words
  if (windowLines.length === 1) {
    const only = windowLines[0];
    const span = (Number(only.end) || 0) - (Number(only.start) || 0);
    const wordCount = only.text.trim().split(/\s+/).filter(Boolean).length;
    if (span > 18 && wordCount <= 5) {
      return false;
    }
  }

  // Reject repetitive Whisper hallucination loops (same short phrase repeated 3+ times in a row)
  if (windowLines.length >= 3) {
    let repeatRun = 1;
    for (let i = 1; i < windowLines.length; i += 1) {
      const prev = windowLines[i - 1].text.trim().toLowerCase();
      const cur = windowLines[i].text.trim().toLowerCase();
      if (cur && cur === prev && cur.length <= 40) {
        repeatRun += 1;
        if (repeatRun >= 3) return false;
      } else {
        repeatRun = 1;
      }
    }
  }

  return true;
}

export function findActiveLyricLineIndex(
  payload: LyricsPayload | null | undefined,
  currentSec: number
): number {
  if (!payload || !payload.lines || payload.lines.length === 0) return -1;
  if (!Number.isFinite(currentSec) || currentSec < 0) return -1;

  const lines = payload.lines;

  // Pass 1: exact active timestamp match (iterate backwards so slight overlaps pick the newest started line)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const start = Number(lines[i].start);
    const end = Math.max(start + 0.2, Number(lines[i].end) || start + 3.5);
    if (currentSec >= start - 0.15 && currentSec <= end + 0.15) {
      return i;
    }
  }

  // Pass 2: brief natural breath hold (<= 1.5s after line end, strictly before next line starts)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const start = Number(lines[i].start);
    const end = Math.max(start + 0.2, Number(lines[i].end) || start + 3.5);
    if (currentSec > end + 0.15 && currentSec <= end + 1.5) {
      const next = lines[i + 1];
      if (!next || currentSec < Number(next.start) - 0.15) {
        return i;
      }
    }
  }

  // Pass 3: bounded look-ahead (<= 2.0s strictly ahead) so a brief silence at clip start
  // or between phrases shows the exact upcoming line softly dimmed (`future`) until spoken.
  let soonestIdx = -1;
  let soonestDelta = Infinity;
  for (let i = 0; i < lines.length; i += 1) {
    const start = Number(lines[i].start);
    const delta = start - currentSec;
    if (delta > 0.15 && delta <= 2.0 && delta < soonestDelta) {
      soonestDelta = delta;
      soonestIdx = i;
    }
  }
  if (soonestIdx >= 0) {
    return soonestIdx;
  }

  // Outside active speech: return -1 (NEVER fall back to line 0!)
  return -1;
}

export function resolveLyricsForTrack(
  map: Record<string, LyricsPayload>,
  trackId: string,
  requestedTransLang: string | null,
  winStartSec: number,
  winEndSec: number,
  trackDurationSec?: number
): LyricsPayload | undefined {
  if (requestedTransLang) {
    const transPayload = map[`${trackId}::${requestedTransLang}`];
    if (
      transPayload &&
      hasReliableSyncedLyricsForWindow(transPayload, winStartSec, winEndSec, trackDurationSec)
    ) {
      return transPayload;
    }
  }
  const origPayload = map[`${trackId}::original`];
  if (
    origPayload &&
    hasReliableSyncedLyricsForWindow(origPayload, winStartSec, winEndSec, trackDurationSec)
  ) {
    return origPayload;
  }
  return (requestedTransLang ? map[`${trackId}::${requestedTransLang}`] : undefined) || origPayload;
}

export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.max(0, n));
}

export function buildSocialLinksFallback(shareUrl: string, title: string) {
  const text = encodeURIComponent(`${title} — Listen on Taffarus`);
  const url = encodeURIComponent(shareUrl);
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${title}\n${shareUrl}`)}`,
    telegram: `https://t.me/share/url?url=${url}&text=${text}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
    x: `https://twitter.com/intent/tweet?text=${text}&url=${url}`,
  };
}

export function formatInstaUsername(slug?: string | null, fallbackName?: string | null): string {
  const raw = String(slug || fallbackName || 'taffarus').toLowerCase().trim();
  const stripped = raw
    .replace(
      /^(?:(?:allama|maulana|molana|mufti|sheikh|shaikh|shaykh|qari|hafiz|hazrat|peer|pir|syed|sayyid|haji|dr|ustadh|imam|professor|prof)[-\s._]+)+/g,
      ''
    )
    .trim();
  const tokens = (stripped || raw).split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.length === 0) return 'taffarus';
  const joined = tokens.slice(0, 2).join('_');
  return joined.length > 18 ? joined.slice(0, 18) : joined;
}
