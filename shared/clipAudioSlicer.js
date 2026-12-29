/**
 * Smart Silence/Hook Audio Slicing Metadata Helper (Pillar 7).
 *
 * Snaps clip start/end boundaries to natural silence pauses (>350ms RMS drop
 * or Ayah pause boundaries) inside an 18s-40s window so clips never start or
 * cut mid-word, while ranking high-energy hooks first.
 */

export const MIN_CLIP_SEC = 18;
export const MAX_CLIP_SEC = 40;
export const MIN_SILENCE_MS = 350;

/**
 * Estimates exact byte offsets for a clip time window using bitrate/total size.
 */
export function estimateClipByteRange({
  startSec,
  endSec,
  durationSec,
  totalBytes,
  bitrateKbps = 96,
}) {
  const s = Math.max(0, Number(startSec) || 0);
  const e = Math.max(s + 1, Number(endSec) || s + 25);

  if (totalBytes > 0 && durationSec > 0) {
    const bytesPerSec = totalBytes / durationSec;
    const startByte = Math.max(0, Math.floor(s * bytesPerSec));
    const endByte = Math.min(totalBytes - 1, Math.ceil(e * bytesPerSec));
    return { start_byte: startByte, end_byte: Math.max(startByte, endByte) };
  }

  const bytesPerSec = (Math.max(32, bitrateKbps) * 1000) / 8;
  const startByte = Math.max(0, Math.floor(s * bytesPerSec));
  const endByte = Math.max(startByte, Math.ceil(e * bytesPerSec));
  return { start_byte: startByte, end_byte: endByte };
}

/**
 * Given an RMS energy envelope (array of `{ timeSec, rms }`) and sample step,
 * finds natural silence gaps (>350ms below threshold) and emits snapped 18s-40s
 * clip windows ranked by `peak_energy_score`.
 */
export function sliceAudioBySilenceAndEnergy({
  rmsFrames = [],
  durationSec = 0,
  totalBytes = 0,
  bitrateKbps = 96,
  silenceThreshold = 0.04,
  minSilenceMs = MIN_SILENCE_MS,
  minClipSec = MIN_CLIP_SEC,
  maxClipSec = MAX_CLIP_SEC,
  ayahPausesSec = [],
} = {}) {
  const dur = Math.max(0, Number(durationSec) || 0);
  if (dur <= 0) return [];

  if (dur <= maxClipSec) {
    const bytes = estimateClipByteRange({
      startSec: 0,
      endSec: dur,
      durationSec: dur,
      totalBytes,
      bitrateKbps,
    });
    return [
      {
        start_sec: 0,
        end_sec: Number(dur.toFixed(3)),
        ...bytes,
        peak_energy_score: computePeakEnergy(rmsFrames, 0, dur),
      },
    ];
  }

  const pauseAnchors = new Set();
  for (const p of ayahPausesSec) {
    if (Number.isFinite(p) && p >= 0 && p <= dur) {
      pauseAnchors.add(Number(p.toFixed(2)));
    }
  }

  // Detect >350ms contiguous RMS silence drops
  let silenceStart = null;
  for (let i = 0; i < rmsFrames.length; i += 1) {
    const frame = rmsFrames[i];
    if (!frame || !Number.isFinite(frame.timeSec) || !Number.isFinite(frame.rms)) continue;
    if (frame.rms <= silenceThreshold) {
      if (silenceStart === null) silenceStart = frame.timeSec;
    } else if (silenceStart !== null) {
      const gapMs = (frame.timeSec - silenceStart) * 1000;
      if (gapMs >= minSilenceMs) {
        const midpoint = (silenceStart + frame.timeSec) / 2;
        pauseAnchors.add(Number(midpoint.toFixed(2)));
      }
      silenceStart = null;
    }
  }

  const sortedPauses = Array.from(pauseAnchors).sort((a, b) => a - b);
  const windows = [];
  let cursor = 0;

  while (cursor + minClipSec <= dur) {
    const targetMin = cursor + minClipSec;
    const targetMax = Math.min(dur, cursor + maxClipSec);

    // Snap start to closest pause near cursor
    const snappedStart = findClosestAnchor(sortedPauses, cursor, 3.0) ?? cursor;
    // Snap end to a natural pause inside [targetMin, targetMax]
    const candidates = sortedPauses.filter((p) => p >= snappedStart + minClipSec && p <= targetMax);
    const snappedEnd = candidates.length > 0
      ? candidates[candidates.length - 1]
      : Math.min(dur, snappedStart + Math.min(maxClipSec, 30));

    if (snappedEnd - snappedStart >= minClipSec - 0.5) {
      const s = Number(Math.max(0, snappedStart).toFixed(3));
      const e = Number(Math.min(dur, snappedEnd).toFixed(3));
      const bytes = estimateClipByteRange({
        startSec: s,
        endSec: e,
        durationSec: dur,
        totalBytes,
        bitrateKbps,
      });
      windows.push({
        start_sec: s,
        end_sec: e,
        ...bytes,
        peak_energy_score: computePeakEnergy(rmsFrames, s, e),
      });
    }

    if (snappedEnd <= cursor) break;
    cursor = snappedEnd;
  }

  // Rank high-energy hooks first (deterministic tie-break on start_sec)
  return windows.sort(
    (a, b) => b.peak_energy_score - a.peak_energy_score || a.start_sec - b.start_sec
  );
}

function findClosestAnchor(sorted, target, maxDeltaSec) {
  let best = null;
  let bestDist = maxDeltaSec;
  for (const val of sorted) {
    const d = Math.abs(val - target);
    if (d <= bestDist) {
      bestDist = d;
      best = val;
    }
  }
  return best;
}

function computePeakEnergy(rmsFrames, startSec, endSec) {
  if (!Array.isArray(rmsFrames) || rmsFrames.length === 0) return 0.5;
  let sum = 0;
  let peak = 0;
  let count = 0;
  for (const f of rmsFrames) {
    if (!f || f.timeSec < startSec || f.timeSec > endSec) continue;
    const v = Math.max(0, Math.min(1, Number(f.rms) || 0));
    sum += v;
    if (v > peak) peak = v;
    count += 1;
  }
  if (count === 0) return 0.5;
  const mean = sum / count;
  // Blend peak hook strength (60%) + sustained energy (40%)
  return Number((peak * 0.6 + mean * 0.4).toFixed(4));
}
