import type { LamhatClip } from '../services/phase2Service';
import type { LyricsPayload } from '../services/lyricsService';
import { buildShortClipFilename } from '../utils/clipTitleFormat';
import {
  drawClipFrame,
  toImageCorsUrl,
  toSameOriginOrCorsUrl,
} from './clipFrameRenderer';

export interface FastExportInput {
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

export function supportsWebCodecsMp4(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    'VideoEncoder' in window &&
    'AudioEncoder' in window &&
    'VideoFrame' in window &&
    'AudioData' in window
  );
}

// Prefer H.264 Baseline / Main for broad compatibility, then VP9 / AV1 in MP4 so all WebCodecs devices succeed.
const VIDEO_CODEC_CANDIDATES: Array<{ codec: string; muxCodec: 'avc' | 'vp9' | 'av1' }> = [
  { codec: 'avc1.42E01F', muxCodec: 'avc' }, // H.264 Baseline Level 3.1
  { codec: 'avc1.4D001F', muxCodec: 'avc' }, // H.264 Main Level 3.1
  { codec: 'avc1.4D0028', muxCodec: 'avc' }, // H.264 Main Level 4.0
  { codec: 'avc1.640028', muxCodec: 'avc' }, // H.264 High Level 4.0
  { codec: 'vp09.00.31.08', muxCodec: 'vp9' }, // VP9 Profile 0 Level 3.1 in MP4
  { codec: 'av01.0.04M.08', muxCodec: 'av1' }, // AV1 Main Profile in MP4
];

async function selectSupportedVideoConfig(
  width: number,
  height: number,
  framerate: number,
  bitrate: number
): Promise<{ config: VideoEncoderConfig; muxCodec: 'avc' | 'vp9' | 'av1' }> {
  const hwModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  for (const hardwareAcceleration of hwModes) {
    for (const entry of VIDEO_CODEC_CANDIDATES) {
      const candidate: VideoEncoderConfig = {
        codec: entry.codec,
        width,
        height,
        bitrate,
        framerate,
        hardwareAcceleration,
      };
      try {
        const res = await VideoEncoder.isConfigSupported(candidate);
        if (res.supported && res.config) {
          return { config: res.config, muxCodec: entry.muxCodec };
        }
      } catch {
        // try next candidate
      }
    }
  }
  throw new Error('WebCodecs MP4 video encoder is unsupported on this device');
}

// Prefer AAC (`mp4a.40.2`); fall back to Opus-in-MP4 whenever AAC is unavailable (Chrome/Linux/Android/Firefox).
async function selectMp4AudioConfig(
  channels: number,
  sourceSampleRate: number
): Promise<{ config: AudioEncoderConfig; targetSampleRate: number }> {
  const sampleRates = Array.from(new Set([sourceSampleRate, 48_000, 44_100])).filter(
    (sr) => Number.isFinite(sr) && sr >= 8_000
  );

  for (const sr of sampleRates) {
    const candidate: AudioEncoderConfig = {
      codec: 'mp4a.40.2',
      numberOfChannels: channels,
      sampleRate: sr,
      bitrate: 128_000,
    };
    try {
      const res = await AudioEncoder.isConfigSupported(candidate);
      if (res.supported && res.config) {
        return { config: res.config, targetSampleRate: res.config.sampleRate || sr };
      }
    } catch {
      // try next sample rate
    }
  }

  try {
    const opus = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: 48_000,
      numberOfChannels: channels,
      bitrate: 128_000,
    });
    if (opus.supported && opus.config) {
      return { config: opus.config, targetSampleRate: opus.config.sampleRate || 48_000 };
    }
  } catch {
    // ignore
  }
  throw new Error('WebCodecs MP4 audio encoding unavailable');
}

async function extractAndResampleSlice(
  decoded: AudioBuffer,
  startSample: number,
  sliceSamples: number,
  channels: number,
  targetSampleRate: number
): Promise<AudioBuffer> {
  const srcRate = decoded.sampleRate;
  if (targetSampleRate === srcRate || typeof OfflineAudioContext === 'undefined') {
    return decoded;
  }
  const durationSec = sliceSamples / srcRate;
  const targetLength = Math.max(1, Math.ceil(durationSec * targetSampleRate));
  const offline = new OfflineAudioContext(channels, targetLength, targetSampleRate);
  const sliceBuf = offline.createBuffer(channels, sliceSamples, srcRate);
  for (let ch = 0; ch < channels; ch += 1) {
    const src = decoded.getChannelData(Math.min(ch, decoded.numberOfChannels - 1));
    sliceBuf.copyToChannel(src.subarray(startSample, startSample + sliceSamples), ch, 0);
  }
  const srcNode = offline.createBufferSource();
  srcNode.buffer = sliceBuf;
  srcNode.connect(offline.destination);
  srcNode.start(0);
  return offline.startRendering();
}

const MAX_FULL_AUDIO_BYTES = 40 * 1024 * 1024;
const RANGE_THRESHOLD_BYTES = 16 * 1024 * 1024;

// MPEG-1 / MPEG-2 Layer III bitrate & sample-rate tables for exact MP3 header parsing
const MPEG1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG1_SAMPLE_RATES = [44100, 48000, 32000, 0];
const MPEG2_SAMPLE_RATES = [22050, 24000, 16000, 0];
const MPEG25_SAMPLE_RATES = [11025, 12000, 8000, 0];

interface Mp3FrameHeader {
  offset: number;
  versionId: number; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  bitrateBps: number;
  sampleRate: number;
  samplesPerFrame: number;
  frameLength: number;
  channelMode: number;
}

function parseMp3FrameHeader(bytes: Uint8Array, offset: number): Mp3FrameHeader | null {
  if (offset + 4 > bytes.length) return null;
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionId = (b1 >> 3) & 0x03;
  const layer = (b1 >> 1) & 0x03;
  if (versionId === 1 || layer !== 1) return null; // Layer III only

  const bitrateIdx = (b2 >> 4) & 0x0f;
  const sampleRateIdx = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;
  const channelMode = (b3 >> 6) & 0x03;

  const bitrateKbps =
    versionId === 3 ? MPEG1_L3_BITRATES[bitrateIdx] : MPEG2_L3_BITRATES[bitrateIdx];
  const sampleRate =
    versionId === 3
      ? MPEG1_SAMPLE_RATES[sampleRateIdx]
      : versionId === 2
      ? MPEG2_SAMPLE_RATES[sampleRateIdx]
      : MPEG25_SAMPLE_RATES[sampleRateIdx];

  if (!bitrateKbps || !sampleRate) return null;
  const samplesPerFrame = versionId === 3 ? 1152 : 576;
  const bitrateBps = bitrateKbps * 1000;
  const frameLength = Math.floor((samplesPerFrame / 8) * (bitrateBps / sampleRate)) + padding;
  if (frameLength < 24 || frameLength > 4096) return null;

  return {
    offset,
    versionId,
    bitrateBps,
    sampleRate,
    samplesPerFrame,
    frameLength,
    channelMode,
  };
}

function findVerifiedMp3SyncOffset(bytes: Uint8Array, startFrom = 0): Mp3FrameHeader | null {
  const limit = Math.min(bytes.length - 8, startFrom + 32_768);
  for (let i = startFrom; i < limit; i += 1) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;
    const h1 = parseMp3FrameHeader(bytes, i);
    if (!h1) continue;
    const nextPos = i + h1.frameLength;
    if (nextPos + 4 <= bytes.length) {
      const h2 = parseMp3FrameHeader(bytes, nextPos);
      if (h2 && h2.sampleRate === h1.sampleRate && h2.versionId === h1.versionId) {
        return h1;
      }
    }
  }
  return null;
}

interface Mp3SeekIndex {
  kind: 'xing_toc' | 'cbr';
  audioStartByte: number;
  audioTotalBytes: number;
  durationSec: number;
  bitrateBps?: number;
  toc?: Uint8Array; // 100 entries for Xing TOC
}

function parseId3v2Size(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const syncSafeSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const hasFooter = (bytes[5] & 0x10) !== 0;
    return 10 + syncSafeSize + (hasFooter ? 10 : 0);
  }
  return 0;
}

function readUint32BE(bytes: Uint8Array, off: number): number {
  return (
    ((bytes[off] << 24) >>> 0) |
    (bytes[off + 1] << 16) |
    (bytes[off + 2] << 8) |
    bytes[off + 3]
  );
}

/**
 * Probes the MP3 header (skipping any ID3v2 cover-art tag) to build an accurate seek index:
 * - If a Xing/Info VBR TOC is present, uses exact TOC interpolation & inversion.
 * - If verified CBR (no Xing/VBRI header and byte-rate duration agrees within 3%), uses exact CBR byte math.
 * - Returns null for unindexed VBR MP3 or non-MP3 files so the caller avoids linear-ratio timestamp drift.
 */
async function probeMp3SeekIndex(
  proxiedUrl: string,
  totalBytes: number,
  knownDur: number,
  signal?: AbortSignal
): Promise<Mp3SeekIndex | null> {
  try {
    const headRes = await fetch(proxiedUrl, {
      headers: { Range: 'bytes=0-16383' },
      signal,
    });
    if (headRes.status !== 206 && !headRes.ok) return null;
    let probeBytes = new Uint8Array(await headRes.arrayBuffer());
    const id3Size = parseId3v2Size(probeBytes);
    let baseOffset = 0;

    if (id3Size >= probeBytes.length - 4096 && id3Size < totalBytes - 4096) {
      const end = Math.min(totalBytes - 1, id3Size + 16383);
      const afterId3 = await fetch(proxiedUrl, {
        headers: { Range: `bytes=${id3Size}-${end}` },
        signal,
      });
      if (afterId3.status !== 206 && !afterId3.ok) return null;
      probeBytes = new Uint8Array(await afterId3.arrayBuffer());
      baseOffset = id3Size;
    }

    const localStart = baseOffset === 0 ? id3Size : 0;
    const firstFrame = findVerifiedMp3SyncOffset(probeBytes, localStart);
    if (!firstFrame) return null;

    const audioStartByte = baseOffset + firstFrame.offset;
    const audioTotalBytes = Math.max(1, totalBytes - audioStartByte);

    // Side-info size before Xing/Info tag
    const sideInfoSize =
      firstFrame.versionId === 3
        ? firstFrame.channelMode === 3
          ? 17
          : 32
        : firstFrame.channelMode === 3
        ? 9
        : 17;
    const xingOff = firstFrame.offset + 4 + sideInfoSize;

    if (xingOff + 16 <= probeBytes.length) {
      const tag = String.fromCharCode(
        probeBytes[xingOff],
        probeBytes[xingOff + 1],
        probeBytes[xingOff + 2],
        probeBytes[xingOff + 3]
      );
      if (tag === 'Xing' || tag === 'Info') {
        const flags = readUint32BE(probeBytes, xingOff + 4);
        let cursor = xingOff + 8;
        let framesCount = 0;
        let headerBytes = audioTotalBytes;
        if (flags & 0x01) {
          framesCount = readUint32BE(probeBytes, cursor);
          cursor += 4;
        }
        if (flags & 0x02) {
          const b = readUint32BE(probeBytes, cursor);
          if (b > 0) headerBytes = b;
          cursor += 4;
        }
        const exactDur =
          framesCount > 0
            ? (framesCount * firstFrame.samplesPerFrame) / firstFrame.sampleRate
            : knownDur;

        if ((flags & 0x04) && cursor + 100 <= probeBytes.length && exactDur > 5) {
          const toc = probeBytes.slice(cursor, cursor + 100);
          return {
            kind: 'xing_toc',
            audioStartByte,
            audioTotalBytes: headerBytes,
            durationSec: exactDur,
            toc,
          };
        }
        // "Info" tag indicates CBR LAME MP3; verify byte-rate duration matches
        if (tag === 'Info' && firstFrame.bitrateBps > 0 && exactDur > 5) {
          const cbrDur = (audioTotalBytes * 8) / firstFrame.bitrateBps;
          if (Math.abs(cbrDur - exactDur) / exactDur <= 0.03) {
            return {
              kind: 'cbr',
              audioStartByte,
              audioTotalBytes,
              durationSec: cbrDur,
              bitrateBps: firstFrame.bitrateBps,
            };
          }
        }
        // VBR Xing header without TOC: cannot safely range-slice accurately
        return null;
      }
    }

    // Check VBRI tag (32 bytes after frame header) — if present without parser, avoid linear guess
    const vbriOff = firstFrame.offset + 4 + 32;
    if (vbriOff + 4 <= probeBytes.length) {
      const vbriTag = String.fromCharCode(
        probeBytes[vbriOff],
        probeBytes[vbriOff + 1],
        probeBytes[vbriOff + 2],
        probeBytes[vbriOff + 3]
      );
      if (vbriTag === 'VBRI') return null;
    }

    // Pure CBR verification: sample first several frames to verify constant bitrate AND match knownDur within 3%
    let pos = firstFrame.offset;
    let isConstantBitrate = true;
    for (let k = 0; k < 8; k += 1) {
      const h = parseMp3FrameHeader(probeBytes, pos);
      if (!h) break;
      if (h.bitrateBps !== firstFrame.bitrateBps) {
        isConstantBitrate = false;
        break;
      }
      pos += h.frameLength;
      if (pos + 4 > probeBytes.length) break;
    }

    if (isConstantBitrate && firstFrame.bitrateBps > 0 && knownDur > 5) {
      const cbrDur = (audioTotalBytes * 8) / firstFrame.bitrateBps;
      if (Math.abs(cbrDur - knownDur) / knownDur <= 0.03) {
        return {
          kind: 'cbr',
          audioStartByte,
          audioTotalBytes,
          durationSec: cbrDur,
          bitrateBps: firstFrame.bitrateBps,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function secToByteOffset(idx: Mp3SeekIndex, sec: number): number {
  const clampedSec = Math.max(0, Math.min(idx.durationSec, sec));
  if (idx.kind === 'cbr' && idx.bitrateBps) {
    return idx.audioStartByte + Math.floor((clampedSec * idx.bitrateBps) / 8);
  }
  const toc = idx.toc!;
  const pct = Math.max(0, Math.min(99.999, (clampedSec / idx.durationSec) * 100));
  const i = Math.floor(pct);
  const frac = pct - i;
  const fa = toc[i];
  const fb = i < 99 ? toc[i + 1] : 256;
  const fx = fa + frac * (fb - fa);
  return idx.audioStartByte + Math.floor((fx / 256) * idx.audioTotalBytes);
}

function byteOffsetToSec(idx: Mp3SeekIndex, absByte: number): number {
  const relBytes = Math.max(0, absByte - idx.audioStartByte);
  if (idx.kind === 'cbr' && idx.bitrateBps) {
    return (relBytes * 8) / idx.bitrateBps;
  }
  const toc = idx.toc!;
  const targetF = Math.max(0, Math.min(256, (relBytes / Math.max(1, idx.audioTotalBytes)) * 256));
  for (let i = 0; i < 100; i += 1) {
    const fa = toc[i];
    const fb = i < 99 ? toc[i + 1] : 256;
    if (targetF <= fb || i === 99) {
      const span = Math.max(0.0001, fb - fa);
      const frac = Math.max(0, Math.min(1, (targetF - fa) / span));
      return ((i + frac) / 100) * idx.durationSec;
    }
  }
  return idx.durationSec;
}

async function readResponseWithProgress(
  res: Response,
  expectedBytes: number,
  onProgress?: (fraction: number) => void,
  maxBytes?: number
): Promise<Uint8Array> {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(1);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmit = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      loaded += value.byteLength;
      if (maxBytes && loaded > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Media payload exceeds safe memory limit');
      }
      chunks.push(value);
      const now = Date.now();
      if (now - lastEmit >= 80) {
        lastEmit = now;
        const frac =
          expectedBytes > 0
            ? Math.min(0.98, loaded / expectedBytes)
            : Math.min(0.92, 1 - Math.exp(-loaded / (2 * 1024 * 1024)));
        onProgress?.(frac);
      }
    }
  }

  const out = new Uint8Array(new ArrayBuffer(loaded));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.(1);
  return out;
}

/**
 * Direct fast streaming download when a clip is already an MP4 (`native_clip`).
 * Emits smooth real-time progress without slow frame-by-frame re-encoding.
 */
export async function downloadDirectMp4Clip(opts: {
  clip: LamhatClip;
  videoUrl: string;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const { clip, videoUrl, onProgress, signal } = opts;
  const resolvedUrl = toSameOriginOrCorsUrl(videoUrl);
  onProgress?.(0.04);

  const res = await fetch(resolvedUrl, { signal });
  if (!res.ok) {
    throw new Error(`MP4 download failed (${res.status})`);
  }
  const contentLen = Number(res.headers.get('content-length') || 0) || 0;
  const bytes = await readResponseWithProgress(
    res,
    contentLen,
    (frac) => onProgress?.(0.05 + frac * 0.91),
    90 * 1024 * 1024
  );

  // Verify ISO BMFF 'ftyp' box so we never deliver HTML/WebM masquerading as MP4
  const hasFtyp =
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70;
  if (!hasFtyp) {
    throw new Error('Source video is not a valid MP4 container');
  }

  onProgress?.(0.98);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
  onProgress?.(1);
  return {
    blob,
    filename: buildShortClipFilename(clip.title, clip.reciter_name),
    mimeType: 'video/mp4',
  };
}

async function decodeClipAudioSlice(opts: {
  audioUrl: string;
  clipStart: number;
  durationSec: number;
  trackDurationSec?: number | null;
  providedAudioCtx?: AudioContext | null;
  onFetchProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<{ decoded: AudioBuffer; relativeStartSec: number }> {
  const {
    audioUrl,
    clipStart,
    durationSec,
    trackDurationSec,
    providedAudioCtx,
    onFetchProgress,
    signal,
  } = opts;
  const proxiedUrl = toSameOriginOrCorsUrl(audioUrl);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ownsCtx = !(providedAudioCtx && providedAudioCtx.state !== 'closed');
  const decodeCtx = ownsCtx ? new AudioCtx() : providedAudioCtx!;

  try {
    let totalBytes = 0;
    try {
      const headRes = await fetch(proxiedUrl, { method: 'HEAD', signal });
      if (headRes.ok) {
        totalBytes = Number(headRes.headers.get('content-length') || 0) || 0;
      }
    } catch {
      // ignore HEAD probe errors; proceed with GET
    }

    const knownDur = Number(trackDurationSec) || 0;
    if (totalBytes > RANGE_THRESHOLD_BYTES && knownDur > 30 && clipStart + durationSec <= knownDur + 10) {
      // Only range-slice when we have an exact Xing TOC or verified CBR layout so VBR MP3 never drifts!
      const seekIndex = await probeMp3SeekIndex(proxiedUrl, totalBytes, knownDur, signal);
      if (seekIndex) {
        const padBeforeSec = 6;
        const padAfterSec = 6;
        const sliceStartSec = Math.max(0, clipStart - padBeforeSec);
        const sliceEndSec = Math.min(seekIndex.durationSec, clipStart + durationSec + padAfterSec);
        const rawStartByte = Math.max(
          seekIndex.audioStartByte,
          secToByteOffset(seekIndex, sliceStartSec) - 8192
        );
        const rawEndByte = Math.min(
          totalBytes - 1,
          secToByteOffset(seekIndex, sliceEndSec) + 16384
        );

        if (rawEndByte > rawStartByte && rawEndByte - rawStartByte <= 14 * 1024 * 1024) {
          try {
            const rangeRes = await fetch(proxiedUrl, {
              headers: { Range: `bytes=${rawStartByte}-${rawEndByte}` },
              signal,
            });
            if (rangeRes.status === 206) {
              const rangeTotal = Number(rangeRes.headers.get('content-length') || rawEndByte - rawStartByte + 1) || 0;
              const partialBytes = await readResponseWithProgress(rangeRes, rangeTotal, onFetchProgress);
              const firstSync = findVerifiedMp3SyncOffset(partialBytes, 0);
              const syncOffset = firstSync ? firstSync.offset : 0;
              const alignedBuf = partialBytes.slice(syncOffset).buffer;
              const decoded = await decodeCtx.decodeAudioData(alignedBuf);
              const actualStartSec = byteOffsetToSec(seekIndex, rawStartByte + syncOffset);
              const relativeStartSec = Math.max(0, clipStart - actualStartSec);
              if (relativeStartSec + Math.min(durationSec, 5) <= decoded.duration + 0.5) {
                return { decoded, relativeStartSec };
              }
            }
          } catch {
            // fall through to full fetch guard for 100% sample accuracy
          }
        }
      }
    }

    if (totalBytes > MAX_FULL_AUDIO_BYTES) {
      throw new Error('Audio track too large for full RAM decode; falling back to streaming exporter');
    }

    const audioRes = await fetch(proxiedUrl, { signal });
    if (!audioRes.ok) throw new Error(`Audio fetch failed (${audioRes.status})`);
    const contentLen = Number(audioRes.headers.get('content-length') || totalBytes || 0) || 0;
    if (contentLen > MAX_FULL_AUDIO_BYTES) {
      throw new Error('Audio track exceeds safe memory limit; falling back to streaming exporter');
    }
    const audioBytes = await readResponseWithProgress(
      audioRes,
      contentLen,
      onFetchProgress,
      MAX_FULL_AUDIO_BYTES
    );
    const decoded = await decodeCtx.decodeAudioData(audioBytes.slice().buffer);
    return { decoded, relativeStartSec: clipStart };
  } finally {
    if (ownsCtx) {
      await decodeCtx.close().catch(() => {});
    }
  }
}

async function fetchImageBitmap(rawUrl: string | null | undefined, signal?: AbortSignal): Promise<ImageBitmap | null> {
  if (!rawUrl || typeof createImageBitmap === 'undefined') return null;
  try {
    const res = await fetch(toImageCorsUrl(rawUrl), { signal });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

/**
 * Hardware-accelerated offline WebCodecs + mp4-muxer 9:16 MP4 export (~1.5-3s).
 * Outputs H.264 with AAC or Opus in bare `video/mp4`.
 */
export async function exportFastWebCodecsMp4(opts: FastExportInput): Promise<{
  blob: Blob;
  filename: string;
  mimeType: string;
}> {
  const {
    clip,
    audioUrl,
    backdropVideoUrl,
    backdropPosterUrl,
    lyrics,
    translationLang,
    audioCtx: providedAudioCtx,
    onProgress,
    signal,
  } = opts;

  const W = 720;
  const H = 1280;
  const FPS = 30;
  const FRAME_DURATION_US = Math.round(1_000_000 / FPS);
  const clipStart = Math.max(0, Number(clip.clip_start_sec) || 0);
  const rawEnd = Number(clip.clip_end_sec) || clipStart + 15;
  const durationSec = Math.min(57, Math.max(3, rawEnd - clipStart));
  const totalFrames = Math.round(durationSec * FPS);

  onProgress?.(0.03);

  // Check both encoders before fetching or decoding a potentially hour-long track.
  const [videoChoice] = await Promise.all([
    selectSupportedVideoConfig(W, H, FPS, 3_000_000),
    selectMp4AudioConfig(2, 48_000),
  ]);
  onProgress?.(0.05);
  const [audioResult, bgPosterBitmap, logoBitmap] = await Promise.all([
    decodeClipAudioSlice({
      audioUrl,
      clipStart,
      durationSec,
      trackDurationSec: clip.duration_sec,
      providedAudioCtx,
      onFetchProgress: (frac) => onProgress?.(0.05 + frac * 0.30),
      signal,
    }),
    fetchImageBitmap(backdropPosterUrl, signal),
    fetchImageBitmap('/logo-mark.png', signal),
  ]);
  onProgress?.(0.38);

  if (signal?.aborted) throw new Error('Export cancelled');

  const { decoded, relativeStartSec } = audioResult;
  const channels = Math.min(2, decoded.numberOfChannels || 1);
  const srcRate = decoded.sampleRate;
  const rawStartSample = Math.min(
    Math.max(0, decoded.length - 1),
    Math.floor(relativeStartSec * srcRate)
  );
  const rawSliceSamples = Math.min(
    decoded.length - rawStartSample,
    Math.floor(durationSec * srcRate)
  );

  const { config: audioConfig, targetSampleRate } = await selectMp4AudioConfig(
    channels,
    srcRate
  );

  const resampled =
    targetSampleRate !== srcRate
      ? await extractAndResampleSlice(decoded, rawStartSample, rawSliceSamples, channels, targetSampleRate)
      : decoded;
  const encodeSampleRate = resampled.sampleRate;
  const encodeStartSample = resampled === decoded ? rawStartSample : 0;
  const encodeSliceSamples =
    resampled === decoded
      ? rawSliceSamples
      : Math.min(resampled.length, Math.floor(durationSec * encodeSampleRate));

  let bgVideoEl: HTMLVideoElement | null = null;
  if (backdropVideoUrl && typeof document !== 'undefined') {
    bgVideoEl = await new Promise<HTMLVideoElement | null>((resolve) => {
      const v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      const t = window.setTimeout(() => resolve(null), 4500);
      v.oncanplay = () => {
        window.clearTimeout(t);
        resolve(v);
      };
      v.onerror = () => {
        window.clearTimeout(t);
        resolve(null);
      };
      v.src = toSameOriginOrCorsUrl(backdropVideoUrl);
      v.load();
    });
  }

  if (clip.clip_source === 'native_clip' && !bgVideoEl) {
    throw new Error('Unable to decode source video');
  }

  const { ArrayBufferTarget, Muxer } = await import('mp4-muxer');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: videoChoice.muxCodec, width: W, height: H },
    audio: {
      codec: audioConfig.codec === 'opus' ? 'opus' : 'aac',
      numberOfChannels: channels,
      sampleRate: encodeSampleRate,
    },
    fastStart: 'in-memory',
  });
  onProgress?.(0.42);

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoChoice.config);

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  audioEncoder.configure(audioConfig);

  const frameChunkSize = 1024;
  for (let offset = 0; offset < encodeSliceSamples; offset += frameChunkSize) {
    if (signal?.aborted) throw new Error('Export cancelled');
    if (encoderError) throw encoderError;
    const len = Math.min(frameChunkSize, encodeSliceSamples - offset);
    const planar = new Float32Array(len * channels);
    for (let ch = 0; ch < channels; ch += 1) {
      const channelData = resampled.getChannelData(Math.min(ch, resampled.numberOfChannels - 1));
      planar.set(
        channelData.subarray(encodeStartSample + offset, encodeStartSample + offset + len),
        ch * len
      );
    }
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate: encodeSampleRate,
      numberOfFrames: len,
      numberOfChannels: channels,
      timestamp: Math.round((offset / encodeSampleRate) * 1_000_000),
      data: planar,
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas 2D unavailable');

  // Reusable steady frame cache so mid-seek frames NEVER flash back to a poster image
  const lastVideoCanvas = new OffscreenCanvas(W, H);
  const lastVideoCtx = lastVideoCanvas.getContext('2d');
  let hasLastVideoFrame = false;

  // Ensure web fonts (Inter / Noto Nastaliq Urdu / Noto Naskh Arabic) are ready before rendering frame 0
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready.catch(() => {}),
      new Promise<void>((r) => setTimeout(r, 2000)),
    ]);
  }

  const seekVideoFrameCleanly = async (video: HTMLVideoElement, targetSec: number) => {
    if (video.error) return;
    const clampedTarget = Math.max(0, targetSec);
    if (Math.abs(video.currentTime - clampedTarget) <= 0.02 && !video.seeking && video.readyState >= 2) {
      return;
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        video.removeEventListener('seeked', finish);
        video.removeEventListener('error', finish);
        resolve();
      };
      const timer = window.setTimeout(finish, 800);
      video.addEventListener('seeked', finish, { once: true });
      video.addEventListener('error', finish, { once: true });
      try {
        video.currentTime = clampedTarget;
      } catch {
        finish();
      }
    });
  };

  const rawBgDur =
    bgVideoEl && Number.isFinite(bgVideoEl.duration) && bgVideoEl.duration > 1 ? bgVideoEl.duration : 14;
  // Clamp just before EOF so looping never triggers an end-of-stream stall
  const safeBgDur = Math.max(1, rawBgDur - 0.08);

  try {
    for (let f = 0; f < totalFrames; f += 1) {
      if (signal?.aborted) throw new Error('Export cancelled');
      if (encoderError) throw encoderError;
      const elapsedSec = f / FPS;

      if (bgVideoEl && !bgVideoEl.error) {
        const targetBgTime = elapsedSec % safeBgDur;
        await seekVideoFrameCleanly(bgVideoEl, targetBgTime);
        if (
          lastVideoCtx &&
          bgVideoEl.readyState >= 2 &&
          !bgVideoEl.seeking &&
          bgVideoEl.videoWidth > 0 &&
          bgVideoEl.videoHeight > 0
        ) {
          try {
            const s = Math.max(W / bgVideoEl.videoWidth, H / bgVideoEl.videoHeight);
            const dw = Math.ceil(bgVideoEl.videoWidth * s);
            const dh = Math.ceil(bgVideoEl.videoHeight * s);
            lastVideoCtx.drawImage(
              bgVideoEl,
              Math.floor((W - dw) / 2),
              Math.floor((H - dh) / 2),
              dw,
              dh
            );
            hasLastVideoFrame = true;
          } catch {
            // Retain previous frame cleanly
          }
        }
      }

      drawClipFrame({
        ctx,
        W,
        H,
        progress: f / totalFrames,
        backdropVideo: hasLastVideoFrame ? null : bgVideoEl,
        lastVideoFrame: hasLastVideoFrame ? lastVideoCanvas : null,
        backdropPosterImg: bgPosterBitmap,
        logoImg: logoBitmap,
        lyrics,
        currentTimeSec: clipStart + elapsedSec,
        translationLang,
      });

      const vf = new VideoFrame(canvas, {
        timestamp: Math.round(elapsedSec * 1_000_000),
        duration: FRAME_DURATION_US,
      });
      videoEncoder.encode(vf, { keyFrame: f % 60 === 0 });
      vf.close();

      if (f % 4 === 0) {
        onProgress?.(0.42 + 0.53 * (f / totalFrames));
      }
      if (f % 10 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.(0.96);
    if (encoderError) throw encoderError;
    await videoEncoder.flush();
    await audioEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
    onProgress?.(0.99);
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    if (bgVideoEl) {
      bgVideoEl.removeAttribute('src');
      bgVideoEl.load();
    }
    bgPosterBitmap?.close?.();
    logoBitmap?.close?.();
  }

  const { buffer } = muxer.target;
  onProgress?.(1);
  return {
    blob: new Blob([buffer], { type: 'video/mp4' }),
    filename: buildShortClipFilename(clip.title, clip.reciter_name),
    mimeType: 'video/mp4',
  };
}
