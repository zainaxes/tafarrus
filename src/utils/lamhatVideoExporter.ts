import type { LamhatClip } from '../services/phase2Service';
import type { LyricsPayload } from '../services/lyricsService';
import { drawClipFrame, toImageCorsUrl, toSameOriginOrCorsUrl } from '../lib/clipFrameRenderer';
import { buildShortClipFilename, formatShortClipTitle } from './clipTitleFormat';

export interface LamhatExportOptions {
  clip: LamhatClip;
  audioUrl: string;
  backdropVideoUrl?: string | null;
  backdropPosterUrl?: string | null;
  lyrics?: LyricsPayload | null;
  translationLang?: string;
  audioCtx?: AudioContext | null;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

export interface LamhatExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

export type NativeShareOutcome = 'shared' | 'aborted' | 'unsupported';

/**
 * Strips `;codecs=...` parameters so Android Web Share API, intent resolvers,
 * Gallery, WhatsApp, and Instagram always receive a bare standard MIME type.
 */
export function normalizeShareMimeType(mime?: string | null): 'video/mp4' {
  const base = String(mime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'video/mp4') return base;
  throw new Error('Unsupported clip video format');
}

// Verify the ISO base media file type box before any browser or native save.
export async function validateMp4Clip(blob: Blob, filename: string): Promise<void> {
  normalizeShareMimeType(blob.type);
  const header = new DataView(await blob.slice(0, 12).arrayBuffer());
  if (
    !filename.endsWith('.mp4') ||
    header.byteLength < 12 ||
    header.getUint32(4) !== 0x66747970 || // ftyp
    header.getUint32(0) < 16 ||
    header.getUint32(0) > blob.size
  ) {
    throw new Error('Invalid MP4 clip. Nothing was saved.');
  }
}

export function createUnlockedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

export function triggerVideoDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const cleanMime = normalizeShareMimeType(blob.type);
  const cleanBlob = blob.type === cleanMime ? blob : new Blob([blob], { type: cleanMime });
  const url = URL.createObjectURL(cleanBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'taffarus-clip.mp4';
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

export async function tryNativeVideoShareDetailed(opts: {
  blob: Blob;
  filename: string;
  title?: string;
}): Promise<NativeShareOutcome> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    const cleanMime = normalizeShareMimeType(opts.blob.type);
    const file = new File([opts.blob], opts.filename, { type: cleanMime });
    const shareTitle = formatShortClipTitle(opts.title || 'Taffarus Clip', null, 50);
    // Deliberately omit `url` when sharing `files` for maximum Android & iOS Web Share compatibility
    const shareData: ShareData = {
      files: [file],
      title: shareTitle,
    };
    if (typeof navigator.canShare === 'function' && !navigator.canShare(shareData)) {
      return 'unsupported';
    }
    await navigator.share(shareData);
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return 'aborted';
    }
    return 'unsupported';
  }
}

export async function tryNativeVideoShare(opts: {
  blob: Blob;
  filename: string;
  title?: string;
  text?: string;
  url?: string;
}): Promise<boolean> {
  const outcome = await tryNativeVideoShareDetailed({
    blob: opts.blob,
    filename: opts.filename,
    title: opts.title,
  });
  return outcome === 'shared' || outcome === 'aborted';
}

async function loadImageSafe(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = toImageCorsUrl(url);
  });
}

function waitForMedia(
  el: HTMLMediaElement,
  event: 'loadedmetadata' | 'seeked' | 'canplay',
  signal?: AbortSignal
) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      el.removeEventListener(event, ready);
      el.removeEventListener('error', failed);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error('Could not load clip media'));
    const abort = () => finish(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(failed, event === 'canplay' ? 5000 : 15000);
    el.addEventListener(event, ready);
    el.addEventListener('error', failed);
    signal?.addEventListener('abort', abort);
    if (signal?.aborted) abort();
  });
}

// Prefer H.264/AAC. Browsers without an AAC encoder can still save a real video.
export async function exportLamhatClipVideo(
  opts: LamhatExportOptions
): Promise<LamhatExportResult> {
  const format =
    typeof MediaRecorder !== 'undefined' &&
    [
      'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1,opus',
      'video/mp4',
    ].find((m) => MediaRecorder.isTypeSupported(m));
  if (!format || typeof document === 'undefined') {
    throw new Error('MP4 export is unavailable on this device. Try a browser with MP4 encoding.');
  }

  const canvas = document.createElement('canvas');
  const W = (canvas.width = 720);
  const H = (canvas.height = 1280);
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.captureStream) throw new Error('Video capture unavailable');
  const sourceVideo = opts.clip.clip_source === 'native_clip';
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.muted = video.loop = !sourceVideo;
  // Use one playback clock for an uploaded video's picture and its audio.
  const audio = sourceVideo ? video : new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'auto';
  const start = Math.max(0, Number(opts.clip.clip_start_sec) || 0);
  const end = Number(opts.clip.clip_end_sec) || start + 15;
  const duration = Math.max(3, Math.min(57, end - start));
  const stream = canvas.captureStream(30);
  const audioCtx = opts.audioCtx || createUnlockedAudioContext();
  const { signal } = opts;
  let recorder: MediaRecorder | undefined;
  try {
    if (!audioCtx) throw new Error('Audio capture unavailable');
    opts.onProgress?.(0.06);
    audio.src = toSameOriginOrCorsUrl(opts.audioUrl);
    const loadBackdrop = async () => {
      if (sourceVideo || !opts.backdropVideoUrl) return;
      video.src = toSameOriginOrCorsUrl(opts.backdropVideoUrl);
      await waitForMedia(video, 'canplay', signal).catch(() => {});
    };
    const [backdropPosterImg, logoImg] = await Promise.all([
      loadImageSafe(opts.backdropPosterUrl),
      loadImageSafe('/logo-mark.png'),
      waitForMedia(audio, 'loadedmetadata', signal),
      loadBackdrop(),
    ]);
    opts.onProgress?.(0.14);
    if (start >= audio.duration) throw new Error('Clip starts beyond the audio track');
    if (start > 0) {
      audio.currentTime = start;
      await waitForMedia(audio, 'seeked', signal);
    }
    opts.onProgress?.(0.18);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (audioCtx.state !== 'running') throw new Error('Audio capture paused. Tap download again.');
    const dest = audioCtx.createMediaStreamDestination();
    audioCtx.createMediaElementSource(audio).connect(dest);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    const capture = (recorder = new MediaRecorder(stream, { mimeType: format }));
    const draw = (progress: number, elapsedSec = 0) =>
      drawClipFrame({
        ctx,
        W,
        H,
        progress,
        backdropVideo: video,
        backdropPosterImg,
        logoImg,
        lyrics: opts.lyrics,
        currentTimeSec: start + elapsedSec,
        translationLang: opts.translationLang,
      });
    draw(0, 0);
    if (!sourceVideo && video.readyState >= 2) void video.play().catch(() => {});
    const chunks: Blob[] = [];
    capture.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    await new Promise<void>((resolve, reject) => {
      let raf = 0;
      const abort = () => finish(new DOMException('Aborted', 'AbortError'));
      const finish = (error?: unknown) => {
        clearTimeout(timeout);
        cancelAnimationFrame(raf);
        signal?.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve();
      };
      const timeout = setTimeout(
        () => finish(new Error('Clip recording timed out')),
        (duration + 15) * 1000
      );
      const tick = () => {
        if (capture.state === 'inactive') return;
        const elapsed = audio.currentTime - start;
        if (elapsed >= duration || audio.ended) {
          capture.stop();
          return;
        }
        const progress = Math.max(0, Math.min(1, elapsed / duration));
        draw(progress, elapsed);
        opts.onProgress?.(0.18 + progress * 0.78);
        raf = requestAnimationFrame(tick);
      };
      signal?.addEventListener('abort', abort, { once: true });
      capture.onstop = () => finish();
      capture.onerror = () => finish(new Error('Video recording failed'));
      audio.onerror = () => finish(new Error('Clip audio failed'));
      try {
        capture.start(250);
        audio.play().catch(finish);
        tick();
      } catch (err) {
        finish(err);
      }
    });
    if (!chunks.length) throw new Error('Video recording was empty');
    const mimeType = normalizeShareMimeType(chunks[0].type || capture.mimeType || format);
    return {
      blob: new Blob(chunks, { type: mimeType }),
      filename: buildShortClipFilename(opts.clip.title, opts.clip.reciter_name),
      mimeType,
    };
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const el of new Set([audio, video])) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    stream.getTracks().forEach((t) => t.stop());
    if (audioCtx && !opts.audioCtx) void audioCtx.close();
  }
}
