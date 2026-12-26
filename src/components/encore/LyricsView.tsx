import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, formatDuration, formatPosition, Z_INDEX } from '../../constants/encoreTheme';
import { useLawaih } from '../../context/LawaihContext';
import { usePlaybackProgress } from '../../store/playbackProgressStore';
import { mediaEngine } from '../../services/mediaEngine';
import {
  detectScriptClass,
  fetchSyncedLyrics,
  getCachedLyricsSync,
  getSavedLyricsLang,
  LYRICS_LANGUAGES_BY_CODE,
  LyricsPayload,
  saveLyricsLang,
  SyncedLyricLine,
  SyncedWord,
} from '../../services/lyricsService';
import {
  QURAN_ECOSYSTEM_TRANSLATION_OPTIONS,
  isForbiddenPayloadForQuranTrack,
  isQuranTaggedTrack,
  sanitizeLyricsLanguageForTrack,
} from '../../services/lyricsQuranPolicy';
import { ensureThaanaFontLoaded } from '../../modules/quran/scriptTokens';
import { Track } from '../../types/catalog';
import { SmartArtwork } from '../SmartArtwork';
import {
  buildDeepClipLink,
  downloadOrShareCardPng,
  generateQuoteShareCard,
  ShareCardAspect,
} from '../../services/shareCardGenerator';
import { getResolvedPalette, LAWAIH_TOKENS } from '../../theme/tokens';
import { getTrackTextTabLabel } from '../../utils/trackCapabilities';
import { Z_LOCAL } from '../../theme/zIndex';
import { getApiOrigin } from '../../platform/detect';

// Curated WCAG AA mid-dark tones (guaranteed >= 7:1 contrast with #FFFFFF)
const LYRICS_CANVAS_PALETTE = [
  '#1A1A1A',
  '#242424',
  '#141414',
  '#2B2B2B',
  '#1F1F1F',
  '#303030',
  '#171717',
];

function pickDeterministicCanvasColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return LYRICS_CANVAS_PALETTE[h % LYRICS_CANVAS_PALETTE.length];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [26, 26, 26];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function wcagContrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexToRgb(hexA));
  const lB = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

const NEUTRAL_HARMONY_HUES = [38, 162, 204, 24, 268, 190, 48];

/**
 * Computes a WCAG AA+ (>= 6.0:1 target, >= 4.5:1 floor) active spoken-word color
 * derived directly from the track's current lyrics background color — never one universal color.
 */
export function computeWcagLyricColors(bgHex: string): {
  activeWord: string;
  pastWord: string;
  futureWord: string;
  activeLine: string;
  inactiveLine: string;
} {
  const bgRgb = hexToRgb(bgHex);
  const bgLum = relativeLuminance(bgRgb);
  const isDarkBg = bgLum < 0.35;
  const [h, s] = rgbToHsl(bgRgb[0], bgRgb[1], bgRgb[2]);

  let accentHue: number;
  let accentSat: number;
  if (s >= 0.08) {
    // High-separation color-wheel harmony anchored to this track's own background color:
    // Cool backgrounds (green/teal/blue/indigo) -> luminous warm gold-amber
    // Warm backgrounds (brown/amber/rust/burgundy) -> luminous cool sky-cyan
    if (h >= 90 && h <= 270) {
      accentHue = 40 + ((h - 90) / 180) * 18;
      accentSat = 0.92;
    } else {
      const wrapped = h > 270 ? h - 270 : h + 90;
      accentHue = 180 + (wrapped / 180) * 28;
      accentSat = 0.88;
    }
  } else {
    const hash = (bgRgb[0] * 31 + bgRgb[1] * 17 + bgRgb[2] * 13) >>> 0;
    accentHue = NEUTRAL_HARMONY_HUES[hash % NEUTRAL_HARMONY_HUES.length];
    accentSat = 0.88;
  }

  let activeWord = isDarkBg ? '#FFD166' : '#0F4C81';
  if (isDarkBg) {
    for (let l = 0.62; l <= 0.80; l += 0.02) {
      const candidate = rgbToHex(...hslToRgb(accentHue, accentSat, l));
      if (wcagContrastRatio(candidate, bgHex) >= 6.5) {
        activeWord = candidate;
        break;
      }
    }
    if (wcagContrastRatio(activeWord, bgHex) < 4.5) {
      for (let l = 0.80; l <= 0.94; l += 0.02) {
        const candidate = rgbToHex(...hslToRgb(accentHue, accentSat, l));
        if (wcagContrastRatio(candidate, bgHex) >= 4.5) {
          activeWord = candidate;
          break;
        }
      }
    }
  } else {
    for (let l = 0.34; l >= 0.16; l -= 0.02) {
      const candidate = rgbToHex(...hslToRgb(accentHue, accentSat, l));
      if (wcagContrastRatio(candidate, bgHex) >= 6.0) {
        activeWord = candidate;
        break;
      }
    }
  }

  return {
    activeWord,
    pastWord: isDarkBg ? '#FFFFFF' : '#111111',
    futureWord: isDarkBg ? 'rgba(255, 255, 255, 0.50)' : 'rgba(17, 17, 17, 0.48)',
    activeLine: isDarkBg ? '#FFFFFF' : '#111111',
    inactiveLine: isDarkBg ? 'rgba(255, 255, 255, 0.52)' : 'rgba(17, 17, 17, 0.48)',
  };
}

/**
 * Extracts a calm, WCAG AA darkened dominant color from cover art via an offscreen canvas.
 * Falls back cleanly to a deterministic curated tone if image isn't CORS-readable.
 */
function useDominantLyricsColor(track: Track | null): string {
  const seed = `${track?.title || 'lawaih'}-${track?.reciter?.name || ''}`;
  const fallback = useMemo(() => pickDeterministicCanvasColor(seed), [seed]);
  const [color, setColor] = useState<string>(fallback);

  useEffect(() => {
    setColor(fallback);
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !track) return;
    const rawArt = track.cover_url || track.reciter?.avatar_url;
    if (!rawArt) return;
    const proxied =
      rawArt.startsWith('http://') || rawArt.startsWith('https://')
        ? `${getApiOrigin()}/api/img?url=${encodeURIComponent(rawArt)}`
        : rawArt;

    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const pr = data[i];
          const pg = data[i + 1];
          const pb = data[i + 2];
          // Skip near-black and near-white extremes
          const lum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
          if (lum > 24 && lum < 235) {
            r += pr;
            g += pg;
            b += pb;
            count += 1;
          }
        }
        if (count < 12) return;
        r /= count;
        g /= count;
        b /= count;
        // Darken into calm mid-dark Spotify lyrics range (luminance ~34–58) for guaranteed WCAG AA contrast with #FFFFFF
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const targetLum = 48;
        const scale = lum > 0 ? Math.min(0.75, targetLum / lum) : 0.4;
        const dr = Math.max(16, Math.min(115, Math.round(r * scale)));
        const dg = Math.max(18, Math.min(115, Math.round(g * scale)));
        const db = Math.max(20, Math.min(120, Math.round(b * scale)));
        const hex = `#${[dr, dg, db].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        setColor(hex);
      } catch {
        // Keep deterministic fallback
      }
    };
    img.src = proxied;
    return () => {
      cancelled = true;
    };
  }, [track?.id, track?.cover_url, track?.reciter?.avatar_url, fallback]);

  return color;
}

function getLineEffectiveBounds(line: SyncedLyricLine): [number, number] {
  let s = line.startMs ?? Math.round((line.start || 0) * 1000);
  let e = line.endMs ?? Math.round((line.end || 0) * 1000);
  const cues = line.cues;
  if (cues && cues.length > 0) {
    const cs = cues[0][1];
    const ce = cues[cues.length - 1][2];
    if (cs < s) s = cs;
    if (ce > e) e = ce;
    return [s, Math.max(s + 1, e)];
  }
  const words = line.words;
  if (words && words.length > 0) {
    const first = words[0];
    const last = words[words.length - 1];
    const ws = first.startMs ?? Math.round((first.start || 0) * 1000);
    const we = last.endMs ?? Math.round((last.end || 0) * 1000);
    if (ws < s) s = ws;
    if (we > e) e = we;
  }
  return [s, Math.max(s + 1, e)];
}

/**
 * O(log N) binary search returning the active line index matching actual spoken word bounds.
 * Enforces left-inclusive `[s, e)` so boundary transitions fire on the exact millisecond.
 */
function binarySearchActiveLine(lines: SyncedLyricLine[], currentMs: number): number {
  const n = lines.length;
  if (n === 0) return -1;
  const [firstStart] = getLineEffectiveBounds(lines[0]);
  if (currentMs < firstStart) return -1;

  let lo = 0;
  let hi = n - 1;
  let candidate = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const [s, e] = getLineEffectiveBounds(lines[mid]);
    if (currentMs >= s && currentMs < e) {
      // If a subsequent line's word already started at or before currentMs (cross-boundary segment), prefer it.
      if (mid + 1 < n) {
        const [nextS] = getLineEffectiveBounds(lines[mid + 1]);
        if (currentMs >= nextS) {
          lo = mid + 1;
          candidate = mid + 1;
          continue;
        }
      }
      return mid;
    }
    if (currentMs < s) {
      hi = mid - 1;
    } else {
      candidate = mid;
      lo = mid + 1;
    }
  }
  return candidate;
}

/**
 * O(log N) binary search returning the exact spoken word index and the index of the
 * most recently started word (for smooth gap handling without blinking off).
 */
function findActiveWordMatch(
  words: SyncedWord[] | undefined,
  currentMs: number
): { activeIndex: number; passedThroughIndex: number } {
  if (!words || words.length === 0) {
    return { activeIndex: -1, passedThroughIndex: -1 };
  }
  const n = words.length;
  let lo = 0;
  let hi = n - 1;
  let lastStarted = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const w = words[mid];
    const s = w.startMs ?? Math.round((w.start || 0) * 1000);
    const e = w.endMs ?? Math.round((w.end || 0) * 1000);
    if (currentMs >= s && currentMs < e) {
      return { activeIndex: mid, passedThroughIndex: mid };
    }
    if (currentMs < s) {
      hi = mid - 1;
    } else {
      lastStarted = mid;
      lo = mid + 1;
    }
  }

  // Tiny natural breath/consonant gap (< 180ms): hold the just-spoken word smoothly
  // instead of flashing back to "past" color between adjacent syllables.
  if (lastStarted >= 0 && lastStarted < n - 1) {
    const prev = words[lastStarted];
    const prevEnd = prev.endMs ?? Math.round((prev.end || 0) * 1000);
    const next = words[lastStarted + 1];
    const nextStart = next.startMs ?? Math.round((next.start || 0) * 1000);
    if (nextStart - prevEnd <= 180 && currentMs - prevEnd < 180) {
      return { activeIndex: lastStarted, passedThroughIndex: lastStarted };
    }
  }

  return { activeIndex: -1, passedThroughIndex: lastStarted };
}

/**
 * O(log N) binary search over chronological `line.cues` when present (handles waqf/ibtida
 * word repetitions seamlessly without overlap artifacts), falling back to `line.words`.
 */
function findActiveCueMatch(
  line: SyncedLyricLine | undefined,
  currentMs: number
): { activeIndex: number; passedThroughIndex: number; cueIndex: number } {
  const cues = line?.cues;
  if (!cues || cues.length === 0) {
    const fallback = findActiveWordMatch(line?.words, currentMs);
    return { ...fallback, cueIndex: fallback.activeIndex };
  }
  const n = cues.length;
  let lo = 0;
  let hi = n - 1;
  let lastCue = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const [, s, e] = cues[mid];
    if (currentMs >= s && currentMs < e) {
      const wi = cues[mid][0];
      return { activeIndex: wi, passedThroughIndex: wi, cueIndex: mid };
    }
    if (currentMs < s) {
      hi = mid - 1;
    } else {
      lastCue = mid;
      lo = mid + 1;
    }
  }

  // Smooth tiny natural gap (<= 180ms) between adjacent spoken cues
  if (lastCue >= 0 && lastCue < n - 1) {
    const prevEnd = cues[lastCue][2];
    const nextStart = cues[lastCue + 1][1];
    if (nextStart - prevEnd <= 180 && currentMs - prevEnd < 180) {
      const wi = cues[lastCue][0];
      return { activeIndex: wi, passedThroughIndex: wi, cueIndex: lastCue };
    }
  }

  const passedWi = lastCue >= 0 ? cues[lastCue][0] : -1;
  return { activeIndex: -1, passedThroughIndex: passedWi, cueIndex: lastCue };
}

function binarySearchActiveWord(words: SyncedWord[] | undefined, currentMs: number): number {
  return findActiveWordMatch(words, currentMs).activeIndex;
}

/**
 * Shared hook that reads preloaded/IndexedDB synced lyrics (< 10ms reopen),
 * supports any of the 35 translation/transliteration languages, auto-polls `202 processing`
 * jobs, and runs a 60fps `requestAnimationFrame` clock via direct ref callbacks without
 * triggering per-frame React state re-renders.
 */
export function useSyncedLyricsEngine(
  track: Track | null,
  active: boolean,
  lang = 'original',
  onFrameTimeMsRef?: React.MutableRefObject<((nowMs: number) => void) | null>
) {
  const initialCached = track ? getCachedLyricsSync(track.id, lang) : null;
  const [payload, setPayload] = useState<LyricsPayload | null>(initialCached);
  const [loading, setLoading] = useState<boolean>(Boolean(track && active && !initialCached));
  const [translating, setTranslating] = useState<boolean>(false);
  const [activeLineIndex, setActiveLineIndex] = useState<number>(() => {
    const lines = initialCached?.lines || [];
    return binarySearchActiveLine(lines, Math.round(mediaEngine.getPreciseCurrentTimeMs()));
  });
  const [lineSyncSec, setLineSyncSec] = useState<number>(() =>
    Math.round(mediaEngine.getPreciseCurrentTimeMs()) / 1000
  );

  const payloadRef = useRef<LyricsPayload | null>(payload);
  payloadRef.current = payload;

  useEffect(() => {
    if (!track || !active) return;
    let cancelled = false;
    let pollTimer: any = null;
    let pollCount = 0;

    // Instant synchronous render if background preload already cached this (track, lang)
    const memHit = getCachedLyricsSync(track.id, lang);
    if (memHit) {
      setPayload(memHit);
      setLoading(false);
      setTranslating(false);
      return;
    }

    const load = async (isPoll = false) => {
      if (!isPoll) {
        if (payloadRef.current && payloadRef.current.lines.length > 0 && lang !== 'original') {
          setTranslating(true);
        } else {
          setLoading(true);
        }
      }
      try {
        const res = await fetchSyncedLyrics(track, track.duration_sec || 0, lang);
        if (cancelled) return;
        setPayload(res);
        setLoading(false);
        setTranslating(false);
        const nowMs = Math.round(mediaEngine.getPreciseCurrentTimeMs());
        setActiveLineIndex(binarySearchActiveLine(res.lines || [], nowMs));
        setLineSyncSec(nowMs / 1000);

        if ((res.status === 'processing' || res.status === 'generating') && pollCount < 15) {
          pollCount += 1;
          const retryMs = Math.max(4000, Math.min(15000, (res.retry_after_sec || 8) * 1000));
          pollTimer = setTimeout(() => load(true), retryMs);
        }
      } catch {
        if (!cancelled) {
          setTranslating(false);
          if (!payloadRef.current || payloadRef.current.lines.length === 0) {
            setPayload({ source: 'r2_whisper', status: 'unavailable', is_rtl: false, lines: [] });
          }
          setLoading(false);
        }
      }
    };

    load(false);
    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [track?.id, active, lang]);

  // 60fps requestAnimationFrame loop driving direct DOM word illumination + React state ONLY on line transition
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined') return;
    let rafId = 0;
    let lastReportedLineIdx = -99;

    const tick = () => {
      const nowMs = mediaEngine.getPreciseCurrentTimeMs();
      onFrameTimeMsRef?.current?.(nowMs);
      const lines = payloadRef.current?.lines || [];
      const nextLineIdx = binarySearchActiveLine(lines, nowMs);
      if (nextLineIdx !== lastReportedLineIdx) {
        lastReportedLineIdx = nextLineIdx;
        setActiveLineIndex(nextLineIdx);
        setLineSyncSec(nowMs / 1000);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, track?.id]);

  const currentMsSnapshot = Math.round(mediaEngine.getPreciseCurrentTimeMs());
  const activeWordIndex = useMemo(() => {
    if (activeLineIndex < 0) return -1;
    const line = payload?.lines?.[activeLineIndex];
    return line?.cues && line.cues.length > 0
      ? findActiveCueMatch(line, currentMsSnapshot).activeIndex
      : binarySearchActiveWord(line?.words, currentMsSnapshot);
  }, [payload?.lines, activeLineIndex, lineSyncSec]);

  return {
    payload,
    loading,
    translating,
    currentTimeMs: currentMsSnapshot,
    currentTimeSec: lineSyncSec,
    activeLineIndex,
    activeWordIndex,
  };
}

/**
 * Generates a crisp Spotify-style PNG quote card from 1–4 selected lines and downloads/shares it.
 */
async function exportSpotifyQuotePng(
  track: Track,
  selectedLines: SyncedLyricLine[],
  bgColor: string,
  isRtl: boolean,
  showTranslation: boolean,
  lang: 'ur' | 'en'
): Promise<boolean> {
  if (typeof document === 'undefined' || selectedLines.length === 0) return false;
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Solid calm mid-dark Spotify quote card canvas
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, bgColor);
  grad.addColorStop(1, '#0F0F0F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle card frame
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  // Top header: Track + Scholar
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 28px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(track.reciter?.name || 'Taffarus', 96, 140);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px "Inter", sans-serif';
  ctx.fillText(track.title.slice(0, 48), 96, 194);

  // Quote body
  const wrapText = (text: string, maxW: number, font: string) => {
    ctx.font = font;
    const words = text.split(/\s+/);
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxW && current) {
        out.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) out.push(current);
    return out;
  };

  let y = 320;
  const maxWidth = W - 192;
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  const xPos = isRtl ? W - 96 : 96;

  for (const line of selectedLines.slice(0, 4)) {
    const mainFont = isRtl
      ? '700 46px "Amiri Quran", "Scheherazade New", "Noto Naskh Arabic", "Noto Nastaliq Urdu", serif'
      : '800 44px "Inter", sans-serif';
    const wrapped = wrapText(line.text, maxWidth, mainFont);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = mainFont;
    for (const row of wrapped) {
      if (y > H - 220) break;
      ctx.fillText(row, xPos, y);
      y += isRtl ? 78 : 62;
    }

    if (showTranslation) {
      const trans = lang === 'en' ? line.translationEn || line.translation : line.translation || line.translationEn;
      if (trans && y < H - 190) {
        const transFont = '500 26px "Inter", "Noto Naskh Arabic", sans-serif';
        const transWrapped = wrapText(trans, maxWidth, transFont);
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = transFont;
        for (const tRow of transWrapped.slice(0, 3)) {
          if (y > H - 170) break;
          ctx.fillText(tRow, xPos, y);
          y += 40;
        }
      }
    }
    y += 28;
  }

  // Footer brand stamp
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = getResolvedPalette('dark').accentPrimary;
  ctx.font = '800 30px "Inter", sans-serif';
  ctx.fillText('TAFFARUS', 96, H - 96);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 24px "Inter", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('taffarus.com · 100% Free & Ad-Free', W - 96, H - 96);

  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return false;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lawaih-quote-${track.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return true;
}

interface MemoLyricLineProps {
  line: SyncedLyricLine;
  idx: number;
  isStatic: boolean;
  isSelected: boolean;
  isRtl: boolean;
  isQuranPayload: boolean;
  showTranslation: boolean;
  quranTranslationMode: 'ur' | 'en' | 'both';
  selectedLang: string;
  scriptClass: string;
  lineLang: string;
  transScriptClass: string;
  transRtl: boolean;
  compactMobileFullscreen: boolean;
  shareMode: boolean;
  registerLineEl: (idx: number, el: HTMLDivElement | null) => void;
  registerWordEl: (lineIdx: number, wordIdx: number, el: HTMLSpanElement | null) => void;
  onLineClick: (line: SyncedLyricLine, idx: number) => void;
  onWordSeek: (startMs: number) => void;
}

const MemoLyricLine: React.FC<MemoLyricLineProps> = React.memo(
  ({
    line,
    idx,
    isStatic,
    isSelected,
    isRtl,
    isQuranPayload,
    showTranslation,
    quranTranslationMode,
    selectedLang,
    scriptClass,
    lineLang,
    transScriptClass,
    transRtl,
    compactMobileFullscreen,
    shareMode,
    registerLineEl,
    registerWordEl,
    onLineClick,
    onWordSeek,
  }) => {
    const isUrduOrPersian =
      scriptClass === 'lawaih-script-urdu' || scriptClass === 'lawaih-script-persian';
    const isArabic = scriptClass === 'lawaih-script-arabic';

    const urduKanzText = line.translations?.ur || line.translation || '';
    const englishKanzText = line.translations?.en || line.translationEn || '';
    const usingSpecificAltLang =
      isQuranPayload &&
      selectedLang !== 'original' &&
      selectedLang !== 'ar' &&
      selectedLang !== 'ur' &&
      selectedLang !== 'en';
    const dynamicAltTr =
      line.tr &&
      selectedLang !== 'original' &&
      selectedLang !== 'ar' &&
      (!isQuranPayload || usingSpecificAltLang)
        ? line.tr
        : '';

    return (
      <div
        ref={(el) => registerLineEl(idx, el)}
        className={`lawaih-lyric-line ${scriptClass}`}
        data-line-active={isStatic ? 'true' : undefined}
        role="button"
        tabIndex={0}
        onClick={() => onLineClick(line, idx)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onLineClick(line, idx);
          }
        }}
        dir={isArabic || isUrduOrPersian ? 'rtl' : 'auto'}
        lang={lineLang}
        style={{
          textAlign: isArabic || isUrduOrPersian ? 'right' : 'start',
          unicodeBidi: isArabic || isUrduOrPersian ? undefined : 'plaintext',
          fontSize: compactMobileFullscreen
            ? isRtl
              ? 24
              : 23
            : isUrduOrPersian
            ? 'clamp(22px, 2.8vw, 31px)'
            : isRtl
            ? 'clamp(26px, 3.2vw, 38px)'
            : 'clamp(24px, 3vw, 36px)',
          fontWeight: isUrduOrPersian ? 500 : isArabic ? 400 : 700,
          lineHeight: isUrduOrPersian ? 2.55 : isArabic ? 2.15 : 1.5,
          letterSpacing: isRtl ? 0 : '-0.02em',
          marginBottom: isUrduOrPersian ? 28 : 26,
          paddingTop: isUrduOrPersian ? '0.35em' : 4,
          paddingBottom: isUrduOrPersian ? '0.35em' : 4,
          overflow: 'visible',
          cursor: 'pointer',
          userSelect: 'text',
          borderRadius: 4,
          paddingLeft: shareMode ? 16 : 0,
          paddingRight: shareMode ? 16 : 0,
          backgroundColor: shareMode && isSelected ? 'rgba(0, 0, 0, 0.36)' : 'transparent',
          outline: shareMode && isSelected ? '1px solid rgba(255,255,255,0.55)' : undefined,
        }}
      >
        {Array.isArray(line.words) && line.words.length > 0 ? (
          <span>
            {line.words.map((w, wi) => {
              const wStartMs = w.startMs ?? Math.round(w.start * 1000);
              return (
                <span
                  key={wi}
                  ref={(el) => registerWordEl(idx, wi, el)}
                  className="lawaih-word"
                  data-state={isStatic ? 'past' : undefined}
                  onClick={(e) => {
                    if (shareMode) return;
                    e.stopPropagation();
                    onWordSeek(wStartMs);
                  }}
                >
                  {w.word}
                  {wi < line.words!.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </span>
        ) : (
          <span>{line.text}</span>
        )}

        {/* Quran Kanz-ul-Iman quick toggle translations (hidden when another specific language is selected) */}
        {isQuranPayload && !usingSpecificAltLang && selectedLang !== 'ar' && showTranslation && (quranTranslationMode === 'ur' || quranTranslationMode === 'both') && urduKanzText ? (
          <div className="lawaih-trans-subline lawaih-script-urdu" dir="rtl" lang="ur">
            {urduKanzText}
          </div>
        ) : null}

        {isQuranPayload && !usingSpecificAltLang && selectedLang !== 'ar' && showTranslation && (quranTranslationMode === 'en' || quranTranslationMode === 'both') && englishKanzText ? (
          <div className="lawaih-trans-subline lawaih-script-latin" dir="ltr" lang="en">
            {englishKanzText}
          </div>
        ) : null}

        {/* Dynamic R2-cached multi-language translation subline */}
        {dynamicAltTr ? (
          <div
            className={`lawaih-trans-subline ${transScriptClass}`}
            dir={transRtl ? 'rtl' : 'ltr'}
            lang={selectedLang}
          >
            {dynamicAltTr}
          </div>
        ) : null}
      </div>
    );
  }
);

interface LyricsViewProps {
  compactMobileFullscreen?: boolean;
  onClose?: () => void;
}

/**
 * Exact 1:1 Spotify Lyrics View (Desktop Main Stage & Mobile Fullscreen)
 */
export const LyricsView: React.FC<LyricsViewProps> = ({
  compactMobileFullscreen = false,
  onClose,
}) => {
  const { playback, seekTo, togglePlayPause, showToast } = useLawaih();
  const track = playback.currentTrack;

  const MUSHAF_LANG_KEY = 'lawaih_mushaf_lang_v1';
  const [mushafPref, setMushafPref] = useState<'ur' | 'en' | 'both' | 'off'>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(MUSHAF_LANG_KEY);
        if (saved === 'ur' || saved === 'en' || saved === 'both' || saved === 'off') {
          return saved;
        }
      }
    } catch {}
    return 'ur';
  });
  const showTranslation = mushafPref !== 'off';
  const quranTranslationMode: 'ur' | 'en' | 'both' = mushafPref === 'off' ? 'ur' : mushafPref;
  const setMushafLangPreference = useCallback((next: 'ur' | 'en' | 'both' | 'off') => {
    setMushafPref(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUSHAF_LANG_KEY, next);
      }
    } catch {}
  }, []);

  const isQuranTrack = useMemo(() => isQuranTaggedTrack(track), [track]);
  const [selectedLang, setSelectedLang] = useState<string>(() =>
    sanitizeLyricsLanguageForTrack(getSavedLyricsLang(), true)
  );
  const effectiveLang = useMemo(
    () => sanitizeLyricsLanguageForTrack(selectedLang, isQuranTrack),
    [selectedLang, isQuranTrack]
  );
  const [langMenuOpen, setLangMenuOpen] = useState<boolean>(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const frameCallbackRef = useRef<((nowMs: number) => void) | null>(null);

  const bgColor = useDominantLyricsColor(track);
  const lyricColors = useMemo(() => computeWcagLyricColors(bgColor), [bgColor]);

  useEffect(() => {
    if (effectiveLang === 'dv') {
      ensureThaanaFontLoaded();
    }
  }, [effectiveLang]);

  useEffect(() => {
    if (!langMenuOpen || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (langMenuRef.current && langMenuRef.current.contains(target)) return;
      if (target?.closest?.('[data-lyrics-lang-sheet="1"]')) return;
      setLangMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => {
      document.addEventListener('click', onOutsideClick);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onOutsideClick);
    };
  }, [langMenuOpen]);
  const {
    payload,
    loading,
    translating,
    currentTimeMs,
    currentTimeSec,
    activeLineIndex,
    activeWordIndex,
  } = useSyncedLyricsEngine(track, Boolean(track), effectiveLang, frameCallbackRef);

  const [shareMode, setShareMode] = useState<boolean>(false);
  const [shareAspect, setShareAspect] = useState<ShareCardAspect>('story');
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [exportingQuote, setExportingQuote] = useState<boolean>(false);
  const [manualScrollPaused, setManualScrollPaused] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const wordRefs = useRef<Array<Array<HTMLSpanElement | null>>>([]);
  const prevLineRef = useRef<number>(-1);
  const prevWordRef = useRef<number>(-1);
  const prevCueRef = useRef<number>(-1);
  const mobileProgressFillRef = useRef<HTMLDivElement | null>(null);
  const mobileTimeTextRef = useRef<HTMLSpanElement | null>(null);
  const manualPauseTimerRef = useRef<any>(null);
  const isAutoScrollingRef = useRef<boolean>(false);
  const lastScrolledIdxRef = useRef<number>(-1);

  const registerLineEl = useCallback((idx: number, el: HTMLDivElement | null) => {
    lineRefs.current[idx] = el;
  }, []);

  const registerWordEl = useCallback(
    (lineIdx: number, wordIdx: number, el: HTMLSpanElement | null) => {
      if (!wordRefs.current[lineIdx]) wordRefs.current[lineIdx] = [];
      wordRefs.current[lineIdx][wordIdx] = el;
    },
    []
  );

  const applySyncToDomRef = useRef<((nowMs: number, forceAll?: boolean) => void) | null>(null);

  const handleSelectLanguage = useCallback(
    (code: string) => {
      const safeCode = sanitizeLyricsLanguageForTrack(code, isQuranTrack);
      saveLyricsLang(safeCode);
      setSelectedLang(safeCode);
      if (safeCode === 'ur' || safeCode === 'en') {
        setMushafLangPreference(safeCode);
      } else if (safeCode === 'original' || safeCode === 'ar') {
        setMushafLangPreference('off');
      } else {
        setMushafLangPreference('ur');
      }
      setLangMenuOpen(false);
    },
    [isQuranTrack, setMushafLangPreference]
  );

  const handleWordSeek = useCallback(
    (wStartMs: number) => {
      if (manualPauseTimerRef.current) clearTimeout(manualPauseTimerRef.current);
      setManualScrollPaused(false);
      seekTo(wStartMs);
      applySyncToDomRef.current?.(wStartMs, true);
      if (!playback.isPlaying) {
        mediaEngine.play();
      }
    },
    [seekTo, playback.isPlaying]
  );

  useEffect(() => {
    setShareMode(false);
    setSelectedIndices([]);
    setManualScrollPaused(false);
    setLangMenuOpen(false);
    lastScrolledIdxRef.current = -1;
    prevLineRef.current = -1;
    prevWordRef.current = -1;
    prevCueRef.current = -1;
    lineRefs.current = [];
    wordRefs.current = [];
  }, [track?.id]);

  const { durationMillis: progressDurationMillis, isBuffering: progressIsBuffering } =
    usePlaybackProgress();

  // Bind 60fps imperative DOM attribute updater as SINGLE source of truth (zero React state conflict)
  useEffect(() => {
    const lines = payload?.lines || [];
    const isStatic = Boolean(payload?.isStaticKalam);
    const totalSec =
      progressDurationMillis > 0 ? progressDurationMillis / 1000 : track?.duration_sec || 0;

    // Trim stale refs and force a full clean sweep whenever payload/lines/language swap
    lineRefs.current.length = lines.length;
    wordRefs.current.length = lines.length;
    prevLineRef.current = -1;
    prevWordRef.current = -1;
    prevCueRef.current = -1;

    const setLineWordStates = (lineIdx: number, state: 'past' | 'future') => {
      const words = wordRefs.current[lineIdx];
      if (!words) return;
      for (let wi = 0; wi < words.length; wi += 1) {
        words[wi]?.setAttribute('data-state', state);
      }
    };

    const applySyncToDom = (nowMs: number, forceAll = false) => {
      if (compactMobileFullscreen && totalSec > 0) {
        const pct = Math.max(0, Math.min(100, (nowMs / 1000 / totalSec) * 100));
        if (mobileProgressFillRef.current) {
          mobileProgressFillRef.current.style.width = `${pct.toFixed(1)}%`;
        }
        if (mobileTimeTextRef.current) {
          mobileTimeTextRef.current.textContent = formatPosition(nowMs / 1000);
        }
      }

      if (lines.length === 0) return;
      if (isStatic) {
        if (forceAll) {
          for (let li = 0; li < lines.length; li += 1) {
            lineRefs.current[li]?.setAttribute('data-line-active', 'true');
            setLineWordStates(li, 'past');
          }
        }
        return;
      }

      const nextLine = binarySearchActiveLine(lines, nowMs);
      const wordMatch =
        nextLine >= 0
          ? findActiveCueMatch(lines[nextLine], nowMs)
          : { activeIndex: -1, passedThroughIndex: -1, cueIndex: -1 };
      const nextWord = wordMatch.activeIndex;
      const nextCue = wordMatch.cueIndex;
      const prevLine = prevLineRef.current;
      const prevWord = prevWordRef.current;

      if (!forceAll && nextLine === prevLine && nextWord === prevWord && nextCue === prevCueRef.current) {
        return;
      }

      const needsFullSweep =
        forceAll || prevLine === -1 || Math.abs(nextLine - prevLine) > 1;

      if (needsFullSweep) {
        for (let li = 0; li < lines.length; li += 1) {
          const el = lineRefs.current[li];
          if (li === nextLine) {
            el?.setAttribute('data-line-active', 'true');
          } else {
            el?.setAttribute('data-line-active', 'false');
            setLineWordStates(li, nextLine >= 0 && li < nextLine ? 'past' : 'future');
          }
        }
      } else if (prevLine >= 0 && prevLine !== nextLine) {
        lineRefs.current[prevLine]?.setAttribute('data-line-active', 'false');
        setLineWordStates(prevLine, nextLine >= 0 && prevLine < nextLine ? 'past' : 'future');
      }

      if (nextLine >= 0) {
        lineRefs.current[nextLine]?.setAttribute('data-line-active', 'true');
        const nWords = wordRefs.current[nextLine] || [];
        for (let wi = 0; wi < nWords.length; wi += 1) {
          const wEl = nWords[wi];
          if (!wEl) continue;
          const state =
            wi === nextWord
              ? 'active'
              : wi <= wordMatch.passedThroughIndex
              ? 'past'
              : 'future';
          wEl.setAttribute('data-state', state);
        }
      }

      prevLineRef.current = nextLine;
      prevWordRef.current = nextWord;
      prevCueRef.current = nextCue;
    };

    applySyncToDomRef.current = applySyncToDom;
    frameCallbackRef.current = (nowMs: number) => applySyncToDom(nowMs, false);

    // Sync immediately on mount / payload load / language switch (after refs attach)
    applySyncToDom(mediaEngine.getPreciseCurrentTimeMs(), true);

    return () => {
      frameCallbackRef.current = null;
      applySyncToDomRef.current = null;
    };
  }, [payload, effectiveLang, compactMobileFullscreen, progressDurationMillis, track?.duration_sec]);

  // Smart auto-scroll active line to vertical center unless user manually scrolled
  useEffect(() => {
    if (
      manualScrollPaused ||
      shareMode ||
      activeLineIndex < 0 ||
      activeLineIndex === lastScrolledIdxRef.current
    ) {
      return;
    }
    const targetEl = lineRefs.current[activeLineIndex];
    if (!targetEl) return;
    lastScrolledIdxRef.current = activeLineIndex;
    isAutoScrollingRef.current = true;
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => {
      isAutoScrollingRef.current = false;
    }, 550);
    return () => clearTimeout(t);
  }, [activeLineIndex, manualScrollPaused, shareMode]);

  const handleManualScrollIntent = useCallback(() => {
    if (isAutoScrollingRef.current) return;
    setManualScrollPaused(true);
    if (manualPauseTimerRef.current) clearTimeout(manualPauseTimerRef.current);
    manualPauseTimerRef.current = setTimeout(() => {
      setManualScrollPaused(false);
    }, 5000);
  }, []);

  const handleSyncToAudio = useCallback(() => {
    if (manualPauseTimerRef.current) clearTimeout(manualPauseTimerRef.current);
    setManualScrollPaused(false);
    const targetEl = lineRefs.current[activeLineIndex];
    if (targetEl) {
      isAutoScrollingRef.current = true;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => {
        isAutoScrollingRef.current = false;
      }, 550);
    }
  }, [activeLineIndex]);

  const handleLineClick = useCallback(
    (line: SyncedLyricLine, idx: number) => {
      if (shareMode) {
        setSelectedIndices((prev) => {
          if (prev.includes(idx)) return prev.filter((i) => i !== idx);
          if (prev.length >= 4) {
            showToast('Select up to 4 lines for your quote card');
            return prev;
          }
          return [...prev, idx].sort((a, b) => a - b);
        });
        return;
      }
      if (manualPauseTimerRef.current) clearTimeout(manualPauseTimerRef.current);
      setManualScrollPaused(false);
      const targetMs = line.startMs ?? Math.round((line.start || 0) * 1000);
      seekTo(targetMs);
      applySyncToDomRef.current?.(targetMs, true);
      if (!playback.isPlaying) {
        mediaEngine.play();
      }
    },
    [shareMode, seekTo, playback.isPlaying, showToast]
  );

  const handleExportQuote = async () => {
    if (!track || !payload) return;
    const chosen =
      selectedIndices.length > 0
        ? selectedIndices.map((i) => payload.lines[i]).filter(Boolean)
        : payload.lines.slice(Math.max(0, activeLineIndex), Math.max(0, activeLineIndex) + 2);
    if (chosen.length === 0) return;
    setExportingQuote(true);
    try {
      const startSec = Math.max(0, Math.floor(chosen[0].start || 0));
      const lang = quranTranslationMode === 'en' ? 'en' : 'ur';
      const arabicText = payload.is_rtl ? chosen.map((l) => l.text).join(' ') : undefined;
      const translationText = showTranslation
        ? chosen
            .map((l) => (lang === 'en' ? l.translationEn || l.translation : l.translation || l.translationEn))
            .filter(Boolean)
            .join(' ')
        : undefined;
      const quoteLines = !payload.is_rtl ? chosen.map((l) => l.text) : undefined;
      const surahRef = track.surah_number
        ? `Surah ${track.surah_number}${chosen[0].ayahNumber ? ` · Ayah ${chosen[0].ayahNumber}` : ''}`
        : `${track.category?.name || 'Taffarus'} · ${formatDuration(startSec)}`;

      const { dataUrl, blob, deepLink } = await generateQuoteShareCard({
        arabicText,
        translationText,
        quoteLines,
        title: track.title,
        subtitle: track.reciter?.name || 'Taffarus',
        surahOrReference: surahRef,
        artworkUrl: track.cover_url || track.reciter?.avatar_url || null,
        trackId: track.id,
        startSec,
        aspect: shareAspect,
      });

      const outcome = await downloadOrShareCardPng(
        dataUrl,
        blob,
        `lawaih-${shareAspect}-${track.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}.png`,
        `${track.title} — ${track.reciter?.name || 'Taffarus'} (${deepLink})`,
        deepLink
      );
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(deepLink).catch(() => {});
      }
      showToast(
        outcome === 'shared'
          ? 'Quote card shared & deep clip link copied'
          : 'Quote card PNG saved & deep link copied'
      );
      setShareMode(false);
      setSelectedIndices([]);
    } catch {
      // Fallback to legacy canvas if needed
      const ok = await exportSpotifyQuotePng(
        track,
        chosen,
        bgColor,
        payload.is_rtl,
        showTranslation,
        quranTranslationMode === 'en' ? 'en' : 'ur'
      );
      if (ok) {
        showToast('Quote card PNG downloaded');
        setShareMode(false);
        setSelectedIndices([]);
      }
    } finally {
      setExportingQuote(false);
    }
  };

  if (Platform.OS !== 'web') return null;
  if (!track) {
    return (
      <div
        style={{
          height: '100%',
          backgroundColor: ENCORE.bgBase,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: ENCORE.textSecondary,
          fontSize: 16,
        }}
      >
        Play a recitation, naat, or bayan to open synced lyrics.
      </div>
    );
  }

  const isQuranPayload = isQuranTaggedTrack(track, payload?.source);
  const blockedQuranWhisper = isForbiddenPayloadForQuranTrack(isQuranTrack, payload?.source);
  const lines = blockedQuranWhisper ? [] : payload?.lines || [];
  const isRtl = Boolean(payload?.is_rtl);
  const hasTranslation = isQuranPayload && lines.some((l) => Boolean(l.translation || l.translationEn || l.tr));
  const isProcessing = !blockedQuranWhisper && (payload?.status === 'processing' || payload?.status === 'generating');
  const isGenerating = loading || (isProcessing && lines.length === 0);

  const firstSample = lines[0]?.text || '';
  const lineScriptClass = detectScriptClass(payload?.script, payload?.language, isRtl, firstSample);
  const lineLangAttr = payload?.language || (isQuranPayload ? 'ar' : isRtl ? 'ar' : 'en');
  const firstTrSample = lines.find((l) => Boolean(l.tr))?.tr || '';
  const selectedQuranOption = QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.find((o) => o.code === effectiveLang);
  const transOpt = LYRICS_LANGUAGES_BY_CODE[effectiveLang];
  const transScriptClass = detectScriptClass(
    payload?.translation_script || transOpt?.script,
    effectiveLang,
    payload?.translation_is_rtl ?? selectedQuranOption?.rtl ?? transOpt?.isRtl,
    firstTrSample
  );
  const transIsRtl =
    Boolean(payload?.translation_is_rtl) ||
    Boolean(selectedQuranOption?.rtl) ||
    Boolean(transOpt?.isRtl) ||
    transScriptClass === 'lawaih-script-urdu' ||
    transScriptClass === 'lawaih-script-arabic' ||
    transScriptClass === 'lawaih-script-persian' ||
    transScriptClass === 'lawaih-script-thaana';

  const durationSec =
    progressDurationMillis > 0
      ? progressDurationMillis / 1000
      : track.duration_sec || 0;
  const progressRatio =
    durationSec > 0 ? Math.max(0, Math.min(1, currentTimeSec / durationSec)) : 0;

  return (
    <div
      style={{
        position: compactMobileFullscreen ? 'fixed' : 'relative',
        inset: compactMobileFullscreen ? 0 : undefined,
        height: compactMobileFullscreen ? '100dvh' : '100%',
        width: '100%',
        zIndex: compactMobileFullscreen ? Z_INDEX.DRAWER_PANEL : Z_INDEX.BASE,
        backgroundColor: bgColor,
        transition: 'background-color 260ms cubic-bezier(0.2, 0, 0, 1)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        paddingTop: compactMobileFullscreen ? 'var(--sat)' : 0,
        paddingBottom: compactMobileFullscreen ? 'var(--sab)' : 0,
        ['--lawaih-lyric-active-word' as any]: lyricColors.activeWord,
        ['--lawaih-lyric-past-word' as any]: lyricColors.pastWord,
        ['--lawaih-lyric-future-word' as any]: lyricColors.futureWord,
        ['--lawaih-lyric-active-line' as any]: lyricColors.activeLine,
        ['--lawaih-lyric-inactive-line' as any]: lyricColors.inactiveLine,
      }}
    >
      {/* Top Bar: Clean 2-Row Mobile Header (Zero Overlap) OR Desktop Floating Utility Pills */}
      <div
        style={{
          position: 'relative',
          zIndex: Z_LOCAL.CONTENT + 2,
          display: 'flex',
          flexDirection: compactMobileFullscreen ? 'column' : 'row',
          alignItems: compactMobileFullscreen ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: compactMobileFullscreen ? 10 : 12,
          padding: compactMobileFullscreen ? '10px 14px 8px' : '16px 24px 0',
          flexShrink: 0,
        }}
      >
        {compactMobileFullscreen ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, width: '100%' }}>
            <button
              type="button"
              aria-label="Close fullscreen lyrics"
              data-testid="lyrics-mobile-close-btn"
              onClick={onClose}
              style={{
                width: 40,
                height: 40,
                minWidth: 40,
                minHeight: 40,
                borderRadius: 2,
                backgroundColor: 'rgba(0,0,0,0.38)',
                border: 'none',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Ionicons name="chevron-down" size={20} color="#FFFFFF" />
            </button>
            <div style={{ flexShrink: 0 }}>
              <SmartArtwork
                uri={track.cover_url}
                title={track.title}
                subtitle={track.reciter?.name}
                size={36}
                borderRadius={6}
              />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                dir="auto"
                style={{
                  color: '#FFFFFF',
                  fontSize: 14,
                  fontWeight: 600,
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {track.title}
              </div>
              <div
                style={{
                  color: 'rgba(255,255,255,0.72)',
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {track.reciter?.name || 'Taffarus'}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span
              style={{
                color: 'rgba(255,255,255,0.92)',
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              {isQuranPayload
                ? payload?.isQuranFollowAlong
                  ? 'Verified Quran text · 13-language database'
                  : 'Synced Mushaf · Verified database'
                : payload?.source === 'track_lyrics'
                ? payload.poetName
                  ? `Verified kalam · ${payload.poetName}`
                  : 'Verified kalam & lyrics'
                : getTrackTextTabLabel(track) === 'Transcript'
                ? 'Transcript & notes'
                : 'Synced lyrics'}
            </span>
          </div>
        )}

        {/* Action Toolbar — Translation pill ONLY renders for Quran-tagged tracks */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
            flexWrap: 'wrap',
            justifyContent: compactMobileFullscreen ? 'flex-start' : 'flex-end',
          }}
        >
          {isQuranTrack ? (
            <div ref={langMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="lyrics-quran-translate-btn"
                aria-expanded={langMenuOpen}
                aria-label="Select verified Quran translation language"
                onClick={() => setLangMenuOpen((prev) => !prev)}
                style={{
                  height: compactMobileFullscreen ? 36 : 32,
                  padding: '0 12px',
                  borderRadius: 2,
                  border: 'none',
                  backgroundColor:
                    effectiveLang !== 'original' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.42)',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                  maxWidth: compactMobileFullscreen ? 'calc(100vw - 180px)' : 220,
                }}
              >
                <Ionicons name="language-outline" size={14} color="#FFFFFF" />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {effectiveLang === 'original'
                    ? 'Translate (13)'
                    : selectedQuranOption?.label || selectedQuranOption?.nativeLabel || effectiveLang}
                </span>
                {translating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons
                    name={langMenuOpen ? 'chevron-up' : 'chevron-down'}
                    size={13}
                    color="rgba(255,255,255,0.8)"
                  />
                )}
              </button>

              {langMenuOpen && !compactMobileFullscreen ? (
                <div
                  role="menu"
                  data-testid="lyrics-quran-lang-menu"
                  aria-label="Verified Quran translations (13 ecosystem languages)"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 38,
                    width: 280,
                    maxWidth: 'calc(100vw - 24px)',
                    maxHeight: 390,
                    overflowY: 'auto',
                    backgroundColor: '#141416',
                    border: 'none',
                    borderRadius: 4,
                    padding: '8px 6px',
                    boxShadow: 'none',
                    zIndex: Z_LOCAL.CHROME_TOP + 15,
                  }}
                >
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: '#8E9696',
                      padding: '4px 10px 6px',
                    }}
                  >
                    Verified Quran Translations (13)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.map((opt) => {
                      const isPicked = effectiveLang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isPicked}
                          data-testid={`lyrics-lang-opt-${opt.code}`}
                          onClick={() => handleSelectLanguage(opt.code)}
                          style={{
                            width: '100%',
                            minHeight: 38,
                            padding: '8px 10px',
                            borderRadius: 4,
                            border: 'none',
                            backgroundColor: isPicked ? 'rgba(255,255,255,0.12)' : 'transparent',
                            color: '#F4F4F5',
                            fontFamily:
                              "'Noto Sans Thaana', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Inter', sans-serif",
                            fontSize: 13,
                            fontWeight: isPicked ? 600 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: 1 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{opt.label}</span>
                              {opt.nativeLabel && opt.nativeLabel !== opt.label ? (
                                <span style={{ fontSize: 12, color: '#A1A1AA', fontWeight: 400 }}>
                                  {opt.nativeLabel}
                                </span>
                              ) : null}
                            </span>
                            <span style={{ fontSize: 10.5, color: '#71717A' }}>
                              {opt.isQuarantined ? 'Edition verification pending' : opt.translator}
                            </span>
                          </span>
                          {isPicked ? (
                            <Ionicons name="checkmark" size={16} color="#348888" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {lines.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                let copyText = '';
                let toastMsg = 'Text copied to clipboard';
                if (isQuranPayload) {
                  const surahNum = payload?.surahNumber || track.surah_number;
                  const formatAyah = (l: SyncedLyricLine, i: number) => {
                    const ayahNum = l.ayahNumber || i + 1;
                    const ref = surahNum ? `Surah ${surahNum}:${ayahNum}` : `Ayah ${ayahNum}`;
                    const parts: string[] = [l.text.trim()];
                    if (showTranslation) {
                      const ur = l.translations?.ur || l.translation || '';
                      const en = l.translations?.en || l.translationEn || '';
                      if ((quranTranslationMode === 'ur' || quranTranslationMode === 'both') && ur) {
                        parts.push(ur.trim());
                      }
                      if ((quranTranslationMode === 'en' || quranTranslationMode === 'both') && en) {
                        parts.push(en.trim());
                      }
                    }
                    parts.push(`— ${ref} (${track.title})`);
                    return parts.join('\n');
                  };
                  if (activeLineIndex >= 0 && lines[activeLineIndex] && (playback.isPlaying || currentTimeSec > 0)) {
                    copyText = formatAyah(lines[activeLineIndex], activeLineIndex);
                    toastMsg = 'Ayah, translation & reference copied';
                  } else {
                    copyText = lines.map((l, i) => formatAyah(l, i)).join('\n\n');
                    toastMsg = 'Surah text & references copied';
                  }
                } else {
                  const body = lines
                    .map((l) => (isQuranPayload && l.tr && effectiveLang !== 'original' ? `${l.text}\n${l.tr}` : l.text))
                    .join('\n');
                  copyText = `${body}\n\n— ${track.title}${track.reciter?.name ? ` (${track.reciter.name})` : ''}`;
                  toastMsg = 'Transcript copied to clipboard';
                }
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(copyText).catch(() => {});
                  showToast(toastMsg);
                }
              }}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 2,
                border: 'none',
                backgroundColor: 'rgba(0,0,0,0.42)',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                whiteSpace: 'nowrap',
              }}
            >
              <Ionicons name="copy-outline" size={14} color="#FFFFFF" />
              <span>Copy</span>
            </button>
          ) : null}

          {lines.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (shareMode) {
                  setShareMode(false);
                  setSelectedIndices([]);
                } else {
                  setShareMode(true);
                  setSelectedIndices(activeLineIndex >= 0 ? [activeLineIndex] : [0]);
                }
              }}
              style={{
                height: 32,
                padding: '0 16px',
                borderRadius: 2,
                border: 'none',
                backgroundColor: shareMode ? '#FFFFFF' : 'rgba(0,0,0,0.42)',
                color: shareMode ? '#111111' : '#FFFFFF',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <Ionicons
                name="share-outline"
                size={14}
                color={shareMode ? '#111111' : '#FFFFFF'}
              />
              <span>{shareMode ? 'Cancel' : 'Share quote'}</span>
            </button>
          ) : null}

          {!compactMobileFullscreen && onClose ? (
            <button
              type="button"
              aria-label="Close lyrics"
              onClick={onClose}
              style={{
                width: 32,
                height: 32,
                borderRadius: 2,
                border: 'none',
                backgroundColor: 'rgba(0,0,0,0.42)',
                color: '#FFFFFF',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Scrollable Lyrics Column with Smooth Top/Bottom Fade Mask */}
      <div
        ref={scrollContainerRef}
        onWheel={handleManualScrollIntent}
        onTouchMove={handleManualScrollIntent}
        onScroll={handleManualScrollIntent}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 12%, black 85%, transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 12%, black 85%, transparent 100%)',
        }}
      >
        <div
          style={{
            maxWidth: 840,
            margin: '0 auto',
            padding: compactMobileFullscreen ? '36px 22px 140px' : '64px 48px 160px',
          }}
        >
          {payload?.translation_unavailable && payload?.translation_notice ? (
            <div
              role="status"
              style={{
                color: lyricColors.inactiveLine,
                fontSize: 13,
                fontWeight: 500,
                marginBottom: 20,
              }}
            >
              {payload.translation_notice}
            </div>
          ) : null}
          {isGenerating ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div
                style={{
                  color: 'rgba(255,255,255,0.78)',
                  fontSize: 14,
                  fontWeight: 600,
                  marginBottom: 8,
                }}
              >
                {isProcessing
                  ? 'Aligning words with audio…'
                  : 'Loading synced lyrics…'}
              </div>
              {[72, 88, 64, 92, 58, 84, 70].map((w, idx) => (
                <div
                  key={idx}
                  className="encore-skeleton"
                  style={{
                    height: 32,
                    width: `${w}%`,
                    borderRadius: 4,
                    backgroundColor: 'rgba(255,255,255,0.16)',
                  }}
                />
              ))}
            </div>
          ) : lines.length === 0 ? (
            <div
              style={{
                paddingTop: 48,
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  color: '#FFFFFF',
                  fontSize: 24,
                  fontWeight: 600,
                  letterSpacing: '-0.02em',
                }}
              >
                Synced lyrics are not available for this recording yet
              </div>
              <div
                style={{
                  color: 'rgba(255,255,255,0.72)',
                  fontSize: 16,
                  marginTop: 12,
                  lineHeight: 1.6,
                }}
              >
                Quran Tilawat displays verified Uthmani script with Kanz-ul-Iman translation, and non-Quran kalam appears once human-verified.
              </div>
            </div>
          ) : (
            lines.map((line, idx) => {
              const isStatic = Boolean(payload?.isStaticKalam);
              const isSelected = selectedIndices.includes(idx);

              return (
                <MemoLyricLine
                  key={`${line.ayahNumber ?? idx}-${idx}`}
                  line={line}
                  idx={idx}
                  isStatic={isStatic}
                  isSelected={isSelected}
                  isRtl={isRtl}
                  isQuranPayload={isQuranPayload}
                  showTranslation={isQuranTrack && effectiveLang !== 'original' && showTranslation}
                  quranTranslationMode={quranTranslationMode}
                  selectedLang={effectiveLang}
                  scriptClass={lineScriptClass}
                  lineLang={lineLangAttr}
                  transScriptClass={transScriptClass}
                  transRtl={transIsRtl}
                  compactMobileFullscreen={compactMobileFullscreen}
                  shareMode={shareMode}
                  registerLineEl={registerLineEl}
                  registerWordEl={registerWordEl}
                  onLineClick={handleLineClick}
                  onWordSeek={handleWordSeek}
                />
              );
            })
          )}
        </div>
      </div>

      {/* Floating "Resume Sync" pill when user scrolled manually */}
      {manualScrollPaused && !shareMode && lines.length > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: compactMobileFullscreen ? 112 : 28,
            transform: 'translateX(-50%)',
            zIndex: Z_LOCAL.CHROME,
          }}
        >
          <button
            type="button"
            onClick={handleSyncToAudio}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 2,
              border: 'none',
              backgroundColor: 'rgba(19, 19, 19, 0.92)',
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              whiteSpace: 'nowrap',
              boxShadow: 'none',
            }}
          >
            <Ionicons name="sync-outline" size={15} color="#FFFFFF" />
            <span>Resume sync</span>
          </button>
        </div>
      ) : null}

      {/* Floating Share Quote Confirm Bar */}
      {shareMode && lines.length > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: compactMobileFullscreen ? 112 : 24,
            transform: 'translateX(-50%)',
            zIndex: Z_LOCAL.CHROME_TOP,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: 'rgba(0,0,0,0.88)',
            border: 'none',
            padding: '8px 16px',
            borderRadius: 2,
            maxWidth: '94%',
          }}
        >
          <span
            style={{
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {selectedIndices.length}/4 lines
          </span>
          <button
            type="button"
            onClick={() => setShareAspect((a) => (a === 'story' ? 'square' : 'story'))}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 2,
              border: 'none',
              backgroundColor: 'rgba(255,255,255,0.12)',
              color: '#FFFFFF',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {shareAspect === 'story' ? '9:16 story' : '1:1 square'}
          </button>
          <button
            type="button"
            onClick={() => {
              const firstIdx = selectedIndices[0] ?? Math.max(0, activeLineIndex);
              const startSec = Math.floor(lines[firstIdx]?.start || 0);
              const link = buildDeepClipLink(track.id, startSec);
              navigator.clipboard?.writeText(link).catch(() => {});
              showToast('Clip deep link copied');
            }}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 2,
              border: 'none',
              backgroundColor: 'rgba(255,255,255,0.14)',
              color: '#FFFFFF',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Copy clip link
          </button>
          <button
            type="button"
            disabled={selectedIndices.length === 0 || exportingQuote}
            onClick={handleExportQuote}
            style={{
              height: 34,
              padding: '0 16px',
              borderRadius: 2,
              border: 'none',
              backgroundColor: '#FFFFFF',
              color: '#111111',
              fontSize: 13,
              fontWeight: 600,
              cursor: selectedIndices.length > 0 && !exportingQuote ? 'pointer' : 'not-allowed',
              opacity: selectedIndices.length > 0 && !exportingQuote ? 1 : 0.45,
            }}
          >
            {exportingQuote ? 'Rendering…' : 'Share card PNG'}
          </button>
        </div>
      ) : null}

      {/* Mobile Fullscreen Compact Bottom Controls (Scrubber + Play/Pause) */}
      {compactMobileFullscreen ? (
        <div
          style={{
            padding: '12px 20px 16px',
            backgroundColor: 'rgba(0,0,0,0.22)',
            flexShrink: 0,
          }}
        >
          <div
            onClick={(e) => {
              if (durationSec <= 0 || track.is_live_stream) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const targetMs = ratio * durationSec * 1000;
              seekTo(targetMs);
              applySyncToDomRef.current?.(targetMs, true);
            }}
            style={{ padding: '8px 0', cursor: 'pointer' }}
          >
            <div
              style={{
                height: 4,
                borderRadius: 4,
                backgroundColor: 'rgba(255,255,255,0.28)',
                overflow: 'hidden',
              }}
            >
              <div
                ref={mobileProgressFillRef}
                style={{
                  height: '100%',
                  width: `${Math.round(progressRatio * 1000) / 10}%`,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 4,
            }}
          >
            <span
              ref={mobileTimeTextRef}
              style={{
                color: 'rgba(255,255,255,0.75)',
                fontSize: 12,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatPosition(currentTimeSec)}
            </span>

            <button
              type="button"
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlayPause}
              style={{
                width: 48,
                height: 48,
                borderRadius: 2,
                backgroundColor: '#FFFFFF',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {progressIsBuffering ? (
                <ActivityIndicator size="small" color="#111111" />
              ) : (
                <Ionicons
                  name={playback.isPlaying ? 'pause' : 'play'}
                  size={22}
                  color="#111111"
                  style={playback.isPlaying ? undefined : { marginLeft: 2 }}
                />
              )}
            </button>

            <span
              style={{
                color: 'rgba(255,255,255,0.75)',
                fontSize: 12,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatDuration(durationSec, Boolean(track.is_live_stream))}
            </span>
          </div>
        </div>
      ) : null}

      {/* Mobile Viewport-Safe Dark Bottom Sheet for Verified 13-Language Quran Translations */}
      {compactMobileFullscreen && isQuranTrack && langMenuOpen ? (
        <div
          data-lyrics-lang-sheet="1"
          data-testid="lyrics-quran-lang-sheet-backdrop"
          onClick={() => setLangMenuOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT + 20,
            backgroundColor: 'rgba(0, 0, 0, 0.62)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '16px 12px calc(16px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div
            role="menu"
            data-testid="lyrics-quran-lang-menu"
            aria-label="Verified Quran translations (13 ecosystem languages)"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              maxHeight: '64dvh',
              overflowY: 'auto',
              backgroundColor: '#141416',
              border: 'none',
              borderRadius: 4,
              padding: '12px 10px 14px',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '2px 8px 8px',
                borderBottom: 'none',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#F4F4F5' }}>
                  Quran Translations
                </span>
                <span style={{ fontSize: 11, color: '#8E9696' }}>
                  13 verified database editions · Zero AI
                </span>
              </div>
              <button
                type="button"
                aria-label="Close translation menu"
                onClick={() => setLangMenuOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 2,
                  border: 'none',
                  backgroundColor: '#1C1D20',
                  color: '#E5E5E7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="close" size={16} color="#E5E5E7" />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.map((opt) => {
                const isPicked = effectiveLang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isPicked}
                    data-testid={`lyrics-lang-opt-${opt.code}`}
                    onClick={() => handleSelectLanguage(opt.code)}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: 'none',
                      backgroundColor: isPicked ? 'rgba(52,136,136,0.18)' : 'transparent',
                      color: '#F4F4F5',
                      fontFamily:
                        "'Noto Sans Thaana', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Inter', sans-serif",
                      fontSize: 13.5,
                      fontWeight: isPicked ? 600 : 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: 2 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>{opt.label}</span>
                        {opt.nativeLabel && opt.nativeLabel !== opt.label ? (
                          <span style={{ fontSize: 12.5, color: '#A1A1AA', fontWeight: 400 }}>
                            {opt.nativeLabel}
                          </span>
                        ) : null}
                      </span>
                      <span style={{ fontSize: 11, color: '#71717A' }}>
                        {opt.isQuarantined ? 'Edition verification pending' : opt.translator}
                      </span>
                    </span>
                    {isPicked ? (
                      <Ionicons name="checkmark" size={18} color="#348888" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

/**
 * Mobile 1:1 Spotify Lyrics Preview Card (< 768px) inside Mobile Now Playing Sheet
 */
export const MobileLyricsPreviewCard: React.FC<{
  track: Track;
  onExpand: () => void;
}> = ({ track, onExpand }) => {
  const bgColor = useDominantLyricsColor(track);
  const lyricColors = useMemo(() => computeWcagLyricColors(bgColor), [bgColor]);
  const isQuranPreview = useMemo(() => isQuranTaggedTrack(track), [track]);
  const preferredLang = useMemo(
    () => sanitizeLyricsLanguageForTrack(getSavedLyricsLang(), isQuranPreview),
    [track?.id, isQuranPreview]
  );
  const { payload, loading, currentTimeSec, activeLineIndex } = useSyncedLyricsEngine(
    track,
    true,
    preferredLang
  );

  if (Platform.OS !== 'web') return null;

  const lines = payload?.lines || [];
  const isRtl = Boolean(payload?.is_rtl);
  const startIdx = Math.max(0, activeLineIndex >= 0 ? activeLineIndex - 1 : 0);
  const previewLines = lines.slice(startIdx, startIdx + 5);

  return (
    <div
      onClick={onExpand}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onExpand();
        }
      }}
      style={{
        borderRadius: 4,
        padding: 16,
        height: 280,
        backgroundColor: bgColor,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <span style={{ color: '#FFFFFF', fontSize: 16, fontWeight: 600 }}>
          {getTrackTextTabLabel(track)}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpand();
          }}
          style={{
            height: 28,
            padding: '0 12px',
            borderRadius: 2,
            border: 'none',
            backgroundColor: 'rgba(0,0,0,0.35)',
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Expand
        </button>
      </div>

      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {loading || payload?.status === 'processing' || payload?.status === 'generating' ? (
          [80, 92, 68, 76].map((w, i) => (
            <div
              key={i}
              className="encore-skeleton"
              style={{
                height: 20,
                width: `${w}%`,
                borderRadius: 4,
                backgroundColor: 'rgba(255,255,255,0.18)',
              }}
            />
          ))
        ) : previewLines.length === 0 ? (
          <div
            style={{
              color: 'rgba(255,255,255,0.72)',
              fontSize: 14,
              fontWeight: 600,
              lineHeight: 1.5,
            }}
          >
            Open synced lyrics and transcript.
          </div>
        ) : (
          previewLines.map((line, i) => {
            const globalIdx = startIdx + i;
            const isActive =
              (currentTimeSec >= line.start && currentTimeSec <= line.end) ||
              globalIdx === activeLineIndex;
            const isPassed = currentTimeSec > line.end;
            const isUrduPreview =
              payload?.script === 'urdu_nastaliq' ||
              payload?.language === 'ur' ||
              /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2]/.test(line.text || '');
            return (
                <div
                  key={`${globalIdx}-${line.start}`}
                  className={isUrduPreview ? 'lawaih-script-urdu' : undefined}
                  dir={isRtl || isUrduPreview ? 'rtl' : 'ltr'}
                  lang={payload?.language || (isRtl ? 'ar' : 'en')}
                  style={{
                    textAlign: isRtl || isUrduPreview ? 'right' : 'left',
                    fontFamily: isUrduPreview
                      ? "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif"
                      : isRtl
                      ? "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif"
                      : ENCORE.fontSans,
                    fontSize: isUrduPreview ? 18 : 20,
                    fontWeight: isUrduPreview ? 500 : isRtl ? 400 : 600,
                    lineHeight: isUrduPreview ? 2.55 : isRtl ? 2.2 : 1.35,
                    letterSpacing: isRtl || isUrduPreview ? 0 : undefined,
                    fontSynthesis: isRtl || isUrduPreview ? 'none' : undefined,
                    unicodeBidi: 'isolate',
                    paddingTop: isUrduPreview ? 4 : 0,
                    paddingBottom: isUrduPreview ? 4 : 0,
                    color: isActive
                      ? lyricColors.activeWord
                      : isPassed
                      ? lyricColors.pastWord
                      : lyricColors.futureWord,
                    whiteSpace: 'nowrap',
                    overflow: isUrduPreview ? 'visible' : 'hidden',
                    textOverflow: isUrduPreview ? 'clip' : 'ellipsis',
                  }}
                >
                  {line.text}
                </div>
            );
          })
        )}
      </div>
    </div>
  );
};
