import type { LamhatClip } from '../services/phase2Service';
import type { LyricsPayload } from '../services/lyricsService';
import { isCapacitorNative, isTauriDesktop } from '../platform/detect';
import { buildShortShareMeta } from '../utils/clipTitleFormat';

export type ExportJobStatus = 'queued' | 'fetching' | 'rendering' | 'saving' | 'ready' | 'error';

export interface ExportJob {
  clipId: string;
  title: string;
  mode: 'share' | 'download';
  status: ExportJobStatus;
  progress: number;
  blob?: Blob;
  filename?: string;
  mimeType?: string;
  error?: string;
  savedNativePath?: string;
  shareTitle?: string;
  shareText?: string;
  shareUrl?: string;
}

export interface EnqueueExportOptions {
  clip: LamhatClip;
  audioUrl: string;
  backdropVideoUrl?: string | null;
  backdropPosterUrl?: string | null;
  lyrics?: LyricsPayload | null;
  translationLang?: string;
  audioCtx?: AudioContext | null;
  mode: 'share' | 'download';
  autoTriggerIfOnClips?: () => boolean;
}

const jobs = new Map<string, ExportJob>();
const controllers = new Map<string, AbortController>();
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

export function subscribeExportJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getExportJobsSnapshot(): ExportJob[] {
  return Array.from(jobs.values());
}

export function cancelExportJob(clipId: string) {
  controllers.get(clipId)?.abort();
  controllers.delete(clipId);
  jobs.delete(clipId);
  notify();
}

export function dismissExportJob(clipId: string) {
  jobs.delete(clipId);
  notify();
}

async function acquireWakeLock(): Promise<{ release: () => Promise<void> } | null> {
  if (typeof navigator === 'undefined') return null;
  const wl = (
    navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    }
  ).wakeLock;
  if (!wl?.request) return null;
  try {
    return await wl.request('screen');
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function enqueueBackgroundClipExport(opts: EnqueueExportOptions): Promise<void> {
  const clipId = opts.clip.clip_id || opts.clip.track_id;
  if (!clipId) return;
  const existingStatus = jobs.get(clipId)?.status;
  if (
    existingStatus === 'fetching' ||
    existingStatus === 'rendering' ||
    existingStatus === 'saving'
  ) {
    return;
  }

  const ctrl = new AbortController();
  controllers.set(clipId, ctrl);

  const shareUrl =
    opts.clip.deep_link || `https://taffarus.com/clips/${encodeURIComponent(opts.clip.track_id)}`;
  const { shortTitle, shareTitle, shareText } = buildShortShareMeta(
    opts.clip.title,
    opts.clip.reciter_name,
    shareUrl
  );

  const updateJob = (patch: Partial<ExportJob>) => {
    const prev = jobs.get(clipId) || {
      clipId,
      title: shortTitle,
      mode: opts.mode,
      status: 'queued' as ExportJobStatus,
      progress: 0,
      shareTitle,
      shareText,
      shareUrl,
    };
    jobs.set(clipId, { ...prev, ...patch });
    notify();
  };

  updateJob({ status: 'fetching', progress: 0.04, error: undefined, mode: opts.mode });

  const wakeLock = await acquireWakeLock();
  const capPlugins = (
    window as unknown as {
      Capacitor?: {
        Plugins?: {
          LawaihExport?: {
            startForeground?: (o: { title: string; progress: number }) => Promise<void>;
            updateProgress?: (o: { title: string; progress: number }) => Promise<void>;
            saveToMovies?: (o: {
              base64: string;
              filename: string;
              title: string;
            }) => Promise<{ uri?: string }>;
            shareVideo?: (o: {
              uri: string;
              title?: string;
              text?: string;
            }) => Promise<void>;
            stopForeground?: () => Promise<void>;
          };
        };
      };
    }
  ).Capacitor?.Plugins;

  if (isCapacitorNative() && capPlugins?.LawaihExport?.startForeground) {
    capPlugins.LawaihExport.startForeground({ title: shortTitle, progress: 5 }).catch(() => {});
  }

  try {
    const fastMod = await import('./clipExporter');
    const legacyMod = await import('../utils/lamhatVideoExporter');

    let maxProgress = 0.02;
    const onProgress = (ratio: number) => {
      const clamped = Math.max(maxProgress, Math.min(0.99, ratio));
      maxProgress = clamped;
      const pct = Math.round(clamped * 100);
      updateJob({ status: clamped < 0.36 ? 'fetching' : 'rendering', progress: clamped });
      if (isCapacitorNative() && capPlugins?.LawaihExport?.updateProgress) {
        capPlugins.LawaihExport.updateProgress({ title: shortTitle, progress: pct }).catch(
          () => {}
        );
      }
    };

    const input = { ...opts, onProgress, signal: ctrl.signal };
    const record = () => legacyMod.exportLamhatClipVideo(input);
    const encodeFallback = () =>
      fastMod.supportsWebCodecsMp4()
        ? fastMod.exportFastWebCodecsMp4(input).catch((err) => {
            if (ctrl.signal.aborted) throw err;
            return record();
          })
        : record();

    const directMp4Url =
      opts.clip.clip_source === 'native_clip'
        ? opts.clip.video_url || opts.backdropVideoUrl || opts.audioUrl
        : null;

    const result = directMp4Url
      ? await fastMod
          .downloadDirectMp4Clip({
            clip: opts.clip,
            videoUrl: directMp4Url,
            onProgress,
            signal: ctrl.signal,
          })
          .catch((err) => {
            if (ctrl.signal.aborted) throw err;
            return encodeFallback();
          })
      : await encodeFallback();

    updateJob({ status: 'saving', progress: 0.98 });
    await legacyMod.validateMp4Clip(result.blob, result.filename);
    const cleanMime = 'video/mp4';
    const cleanBlob = result.blob;

    // Platform-specific background save guarantees
    if (isCapacitorNative() && capPlugins?.LawaihExport?.saveToMovies) {
      const base64 = await blobToBase64(cleanBlob);
      const saved = await capPlugins.LawaihExport.saveToMovies({
        base64,
        filename: result.filename,
        title: shortTitle,
      });
      const savedUri = saved?.uri || 'Movies/Taffarus';
      updateJob({
        status: 'ready',
        progress: 1,
        blob: cleanBlob,
        filename: result.filename,
        mimeType: cleanMime,
        savedNativePath: savedUri,
      });
      if (opts.mode === 'share' && capPlugins.LawaihExport.shareVideo && saved?.uri) {
        await capPlugins.LawaihExport.shareVideo({
          uri: saved.uri,
          title: shareTitle,
          text: shareText,
        }).catch(() => {});
      }
      return;
    }

    if (isTauriDesktop()) {
      try {
        const fsMod = await import('@tauri-apps/plugin-fs');
        const bytes = new Uint8Array(await cleanBlob.arrayBuffer());
        await fsMod
          .mkdir('Taffarus', { baseDir: fsMod.BaseDirectory.Download, recursive: true })
          .catch(() => {});
        await fsMod.writeFile(`Taffarus/${result.filename}`, bytes, {
          baseDir: fsMod.BaseDirectory.Download,
        });
        updateJob({
          status: 'ready',
          progress: 1,
          blob: cleanBlob,
          filename: result.filename,
          mimeType: cleanMime,
          savedNativePath: `Downloads/Taffarus/${result.filename}`,
        });
        return;
      } catch {
        // Fallback to browser download below
      }
    }

    updateJob({
      status: 'ready',
      progress: 1,
      blob: cleanBlob,
      filename: result.filename,
      mimeType: cleanMime,
    });

    // On Web: trigger MP4 download immediately, and keep the Ready pill visible briefly
    // so iOS Safari / mobile browsers that block async auto-download give an instant 1-tap Save/Share.
    if (opts.mode === 'download' && opts.autoTriggerIfOnClips?.()) {
      legacyMod.triggerVideoDownload(cleanBlob, result.filename);
      window.setTimeout(() => dismissExportJob(clipId), 20_000);
    }
  } catch (err: any) {
    if (ctrl.signal.aborted) {
      jobs.delete(clipId);
      notify();
    } else {
      updateJob({ status: 'error', error: err?.message || 'Clip export failed' });
    }
    if (isCapacitorNative() && capPlugins?.LawaihExport?.stopForeground) {
      capPlugins.LawaihExport.stopForeground().catch(() => {});
    }
  } finally {
    controllers.delete(clipId);
    wakeLock?.release().catch(() => {});
    if (opts.audioCtx && opts.audioCtx.state !== 'closed') {
      opts.audioCtx.close().catch(() => {});
    }
  }
}
