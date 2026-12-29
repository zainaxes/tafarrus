/**
 * Taffarus Clips v2 — Singleton 3-Decoder Media Pool, Backdrop LRU Cache,
 * Byte-Range Prefetcher & 60fps Caption Sync Loop (Pillars 1, 2, 3, 4).
 *
 * Strictly zero visual/UI opinions and zero React state churn during drag/playback.
 */

export interface PooledAudioSlot {
  slotIndex: 0 | 1 | 2;
  el: HTMLAudioElement;
  clipId: string | null;
  startSec: number;
  boundUrl: string | null;
}

export interface PooledVideoSlot {
  slotIndex: 0 | 1 | 2;
  el: HTMLVideoElement;
  backdropUrl: string | null;
}

export interface PrefetchClipTarget {
  clipId: string;
  audioUrl: string;
  startSec: number;
  startByte?: number;
  endByte?: number;
  captionsUrl?: string | null;
}

export interface TimedCaptionLine {
  start: number;
  end: number;
  text: string;
  words?: Array<{ word: string; start: number; end: number }>;
}

const BACKDROP_CACHE_NAME = 'taffarus-clip-backdrops-v1';
const AUDIO_RANGE_CACHE_NAME = 'taffarus-clip-ranges-v1';
const MAX_CACHED_BACKDROPS = 12;
const PREFETCH_BYTES_N1 = 128 * 1024; // 128 KB (~3s @ 96-320kbps)
const PREFETCH_BYTES_N2 = 64 * 1024;  // 64 KB warm header

/**
 * Decoupled Category Backdrop LRU Cache backed by Cache Storage (0ms disk read).
 */
export class BackdropLruCache {
  private readonly lruOrder: string[] = [];
  private readonly maxItems: number;

  constructor(maxItems = MAX_CACHED_BACKDROPS) {
    this.maxItems = maxItems;
  }

  private touch(url: string): void {
    const idx = this.lruOrder.indexOf(url);
    if (idx >= 0) this.lruOrder.splice(idx, 1);
    this.lruOrder.push(url);
  }

  async resolveOrCache(url: string, signal?: AbortSignal): Promise<string> {
    if (!url || typeof caches === 'undefined') return url;
    try {
      const cache = await caches.open(BACKDROP_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) {
        this.touch(url);
        return url;
      }

      const res = await fetch(url, { mode: 'cors', signal });
      if (res.ok) {
        await cache.put(url, res.clone());
        this.touch(url);
        await this.evictOverflow(cache);
      }
    } catch {
      // Non-fatal fallback to direct network URL
    }
    return url;
  }

  private async evictOverflow(cache: Cache): Promise<void> {
    while (this.lruOrder.length > this.maxItems) {
      const oldest = this.lruOrder.shift();
      if (oldest) {
        await cache.delete(oldest).catch(() => false);
      }
    }
  }
}

/**
 * Singleton pre-warmed decoder pool:
 * - 3 <audio> elements recycled across [prev, active, next]
 * - 3 muted <video> backdrop elements recycled across [prev, active, next]
 * - Explicit src detachment (`removeAttribute('src') + load()`) on slot eviction
 * - Per-clip AbortController canceling abandoned fast-fling prefetches
 */
export class ClipMediaPool {
  private static _instance: ClipMediaPool | null = null;

  public static getInstance(): ClipMediaPool {
    if (!ClipMediaPool._instance) {
      ClipMediaPool._instance = new ClipMediaPool();
    }
    return ClipMediaPool._instance;
  }

  public readonly audioSlots: PooledAudioSlot[] = [];
  public readonly videoSlots: PooledVideoSlot[] = [];
  public readonly backdropCache = new BackdropLruCache();

  private readonly prefetchControllers = new Map<string, AbortController>();
  private readonly captionCache = new Map<string, unknown>();
  private activeSlotIdx: 0 | 1 | 2 = 1;

  // Web Audio fade-in & voice energy analyzer
  private audioCtx: AudioContext | null = null;
  private gainNodes: Array<GainNode | null> = [null, null, null];
  private analyser: AnalyserNode | null = null;
  private energyBuf: Uint8Array<ArrayBuffer> | null = null;
  private sourceNodes: Array<MediaElementAudioSourceNode | null> = [null, null, null];

  constructor() {
    if (typeof document === 'undefined') return;
    for (let i = 0; i < 3; i += 1) {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.crossOrigin = 'anonymous';
      this.audioSlots.push({
        slotIndex: i as 0 | 1 | 2,
        el: audio,
        clipId: null,
        startSec: 0,
        boundUrl: null,
      });

      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      this.videoSlots.push({
        slotIndex: i as 0 | 1 | 2,
        el: video,
        backdropUrl: null,
      });
    }
  }

  public getActiveAudio(): HTMLAudioElement | null {
    return this.audioSlots[this.activeSlotIdx]?.el ?? null;
  }

  public bindAndPlayActive(target: PrefetchClipTarget, muted = false): HTMLAudioElement | null {
    if (this.audioSlots.length === 0) return null;
    const existingIdx = this.audioSlots.findIndex((s) => s.clipId === target.clipId);
    const slotIdx = (existingIdx >= 0 ? existingIdx : this.activeSlotIdx) as 0 | 1 | 2;
    this.activeSlotIdx = slotIdx;

    // Pause all non-active pooled decoders immediately
    for (const s of this.audioSlots) {
      if (s.slotIndex !== slotIdx) {
        try {
          s.el.pause();
        } catch {
          // ignore
        }
      }
    }

    const slot = this.audioSlots[slotIdx];
    const needsBind = slot.boundUrl !== target.audioUrl || slot.clipId !== target.clipId;
    if (needsBind) {
      slot.clipId = target.clipId;
      slot.boundUrl = target.audioUrl;
      slot.startSec = target.startSec;
      slot.el.src = target.audioUrl;
      slot.el.currentTime = Math.max(0, target.startSec);
    }

    slot.el.muted = muted;
    this.applySmoothFadeIn(slotIdx, slot.el);
    slot.el.play().catch(() => {});
    return slot.el;
  }

  /**
   * 150ms TikTok Trick coordinator:
   *  - N+1: warm standby pooled <audio> seeked to start_sec + first 128 KB byte-range
   *  - N+2: prefetch captions JSON + first 64 KB audio range into Cache Storage
   *  - N-2 / outside window: immediately abort stale network requests & detach src
   */
  public coordinatePrefetch(params: {
    activeIndex: number;
    prev?: PrefetchClipTarget | null;
    active?: PrefetchClipTarget | null;
    next1?: PrefetchClipTarget | null;
    next2?: PrefetchClipTarget | null;
  }): void {
    const keepIds = new Set<string>();
    if (params.prev) keepIds.add(params.prev.clipId);
    if (params.active) keepIds.add(params.active.clipId);
    if (params.next1) keepIds.add(params.next1.clipId);
    if (params.next2) keepIds.add(params.next2.clipId);

    // Abort abandoned fast-fling requests immediately (backpressure protection)
    for (const [clipId, ctrl] of this.prefetchControllers.entries()) {
      if (!keepIds.has(clipId)) {
        ctrl.abort();
        this.prefetchControllers.delete(clipId);
      }
    }

    // Explicit src detachment for any pooled decoder outside the 3-node window
    const windowIds = new Set<string>();
    if (params.prev) windowIds.add(params.prev.clipId);
    if (params.active) windowIds.add(params.active.clipId);
    if (params.next1) windowIds.add(params.next1.clipId);

    for (const slot of this.audioSlots) {
      if (slot.clipId && !windowIds.has(slot.clipId)) {
        this.detachAudioSlot(slot);
      }
    }

    // Warm N+1 standby pooled <audio> + 128 KB byte-range
    if (params.next1) {
      this.warmStandbyAudioSlot(params.next1);
      void this.prefetchRange(params.next1, PREFETCH_BYTES_N1);
    }

    // Warm N+2 metadata JSON + 64 KB audio byte-range
    if (params.next2) {
      void this.prefetchRange(params.next2, PREFETCH_BYTES_N2);
      if (params.next2.captionsUrl) {
        void this.prefetchCaptions(params.next2.clipId, params.next2.captionsUrl);
      }
    }
  }

  public detachAudioSlot(slot: PooledAudioSlot): void {
    try {
      slot.el.pause();
      slot.el.removeAttribute('src');
      slot.el.load();
    } catch {
      // ignore
    }
    slot.clipId = null;
    slot.boundUrl = null;
    slot.startSec = 0;
  }

  public detachVideoSlot(slot: PooledVideoSlot): void {
    try {
      slot.el.pause();
      slot.el.removeAttribute('src');
      slot.el.load();
    } catch {
      // ignore
    }
    slot.backdropUrl = null;
  }

  private warmStandbyAudioSlot(target: PrefetchClipTarget): void {
    if (this.audioSlots.length < 3) return;
    const already = this.audioSlots.find((s) => s.clipId === target.clipId);
    if (already) return;
    const free = this.audioSlots.find(
      (s) => s.slotIndex !== this.activeSlotIdx && s.clipId === null
    ) ?? this.audioSlots[(this.activeSlotIdx + 1) % 3];
    if (!free || free.slotIndex === this.activeSlotIdx) return;

    free.clipId = target.clipId;
    free.boundUrl = target.audioUrl;
    free.startSec = target.startSec;
    free.el.preload = 'metadata';
    free.el.src = target.audioUrl;
    free.el.currentTime = Math.max(0, target.startSec);
    free.el.pause();
  }

  private async prefetchRange(target: PrefetchClipTarget, windowBytes: number): Promise<void> {
    if (!target.audioUrl || this.prefetchControllers.has(target.clipId)) return;
    const ctrl = new AbortController();
    this.prefetchControllers.set(target.clipId, ctrl);

    const startByte = Math.max(0, target.startByte ?? 0);
    const endByte = startByte + windowBytes - 1;

    try {
      const res = await fetch(target.audioUrl, {
        headers: { Range: `bytes=${startByte}-${endByte}` },
        signal: ctrl.signal,
      });
      if ((res.status === 206 || res.ok) && typeof caches !== 'undefined') {
        const cache = await caches.open(AUDIO_RANGE_CACHE_NAME);
        const key = `${target.audioUrl}#b=${startByte}-${endByte}`;
        await cache.put(key, res.clone());
      }
    } catch {
      // Expected on AbortController cancellation or offline
    } finally {
      if (this.prefetchControllers.get(target.clipId) === ctrl) {
        this.prefetchControllers.delete(target.clipId);
      }
    }
  }

  private async prefetchCaptions(clipId: string, url: string): Promise<void> {
    if (this.captionCache.has(clipId)) return;
    const ctrl = new AbortController();
    this.prefetchControllers.set(`cap:${clipId}`, ctrl);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (res.ok) {
        const json = await res.json();
        this.captionCache.set(clipId, json);
        if (this.captionCache.size > 40) {
          const oldest = this.captionCache.keys().next().value;
          if (oldest) this.captionCache.delete(oldest);
        }
      }
    } catch {
      // ignore abort/network errors
    } finally {
      this.prefetchControllers.delete(`cap:${clipId}`);
    }
  }

  private applySmoothFadeIn(slotIdx: 0 | 1 | 2, audio: HTMLAudioElement): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 64;
        this.energyBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      if (!this.sourceNodes[slotIdx]) {
        const src = this.audioCtx.createMediaElementSource(audio);
        const gain = this.audioCtx.createGain();
        src.connect(gain);
        gain.connect(this.analyser!);
        this.analyser!.connect(this.audioCtx.destination);
        this.sourceNodes[slotIdx] = src;
        this.gainNodes[slotIdx] = gain;
      }
      const g = this.gainNodes[slotIdx];
      if (g && this.audioCtx) {
        const now = this.audioCtx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(0.01, now);
        g.gain.linearRampToValueAtTime(1.0, now + 0.12); // 120ms smooth fade-in
      }
    } catch {
      // Fallback cleanly when CORS/WebAudio is unavailable
    }
  }

  /**
   * Returns normalized voice energy [0..1] for rAF `--voice-energy` pulse.
   */
  public sampleVoiceEnergy(): number {
    if (!this.analyser || !this.energyBuf) return 0;
    this.analyser.getByteFrequencyData(this.energyBuf);
    let sum = 0;
    for (let i = 0; i < this.energyBuf.length; i += 1) {
      sum += this.energyBuf[i];
    }
    return sum / (this.energyBuf.length * 255);
  }

  public disposeAll(): void {
    for (const ctrl of this.prefetchControllers.values()) {
      ctrl.abort();
    }
    this.prefetchControllers.clear();
    for (const s of this.audioSlots) this.detachAudioSlot(s);
    for (const v of this.videoSlots) this.detachVideoSlot(v);
  }
}

/**
 * Binary search active caption line index at `currentTimeSec` (O(log N), 60fps safe).
 */
export function binarySearchCaptionIndex(
  lines: TimedCaptionLine[],
  currentTimeSec: number
): number {
  if (!lines.length) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const line = lines[mid];
    if (currentTimeSec < line.start) {
      hi = mid - 1;
    } else if (currentTimeSec > line.end) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return Math.max(0, Math.min(lines.length - 1, hi));
}

/**
 * 60fps rAF caption + `--voice-energy` sync driver (replaces 4Hz onTimeUpdate).
 */
export function startCaptionRafSync(params: {
  getAudio: () => HTMLAudioElement | null;
  getLines: () => TimedCaptionLine[];
  stageElement?: HTMLElement | null;
  onActiveLineChange: (lineIdx: number) => void;
  sampleEnergy?: () => number;
}): () => void {
  let rafId = 0;
  let lastLineIdx = -1;
  let cancelled = false;

  const tick = () => {
    if (cancelled) return;
    const audio = params.getAudio();
    if (audio && !audio.paused) {
      const idx = binarySearchCaptionIndex(params.getLines(), audio.currentTime);
      if (idx !== lastLineIdx) {
        lastLineIdx = idx;
        params.onActiveLineChange(idx);
      }
      if (params.stageElement && params.sampleEnergy) {
        const energy = params.sampleEnergy();
        params.stageElement.style.setProperty('--voice-energy', energy.toFixed(3));
      }
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}
