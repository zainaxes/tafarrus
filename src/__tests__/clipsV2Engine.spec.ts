import { capOpenEndedRangeHeader, OPEN_RANGE_CAP_HIGH_BYTES, OPEN_RANGE_CAP_LOW_BYTES } from '../../worker/streamProxy.js';
import { estimateClipByteRange, sliceAudioBySilenceAndEnergy } from '../../shared/clipAudioSlicer.js';
import { binarySearchCaptionIndex } from '../features/clips/engine/ClipMediaPool';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

// 1. Open-ended Range capping (Pillar 3)
assert(
  capOpenEndedRangeHeader('bytes=0-', 'high') === `bytes=0-${OPEN_RANGE_CAP_HIGH_BYTES - 1}`,
  'Open-ended high-tier Range must cap to 512 KB'
);
assert(
  capOpenEndedRangeHeader('bytes=1024-', 'low') === `bytes=1024-${1024 + OPEN_RANGE_CAP_LOW_BYTES - 1}`,
  'Open-ended low-tier Range must cap to 256 KB'
);
assert(
  capOpenEndedRangeHeader('bytes=0-65535', 'high') === 'bytes=0-65535',
  'Explicit closed Range must remain untouched'
);

// 2. Smart Silence/Hook Slicer (Pillar 7)
const rmsFrames = [
  { timeSec: 0, rms: 0.2 },
  { timeSec: 10, rms: 0.35 },
  { timeSec: 22.0, rms: 0.01 },
  { timeSec: 22.6, rms: 0.01 }, // 600ms silence (>350ms)
  { timeSec: 23.0, rms: 0.7 },
  { timeSec: 35.0, rms: 0.92 }, // high-energy hook
  { timeSec: 46.0, rms: 0.01 },
  { timeSec: 46.7, rms: 0.01 }, // 700ms silence
  { timeSec: 50.0, rms: 0.2 },
];
const windows = sliceAudioBySilenceAndEnergy({
  rmsFrames,
  durationSec: 65,
  totalBytes: 650_000,
});
assert(windows.length >= 2, 'Should produce >=2 clip windows');
assert(
  windows[0].peak_energy_score >= windows[1].peak_energy_score,
  'Highest energy hook window must be ranked first'
);
const br = estimateClipByteRange({ startSec: 10, endSec: 30, durationSec: 100, totalBytes: 1_000_000 });
assert(br.start_byte === 100_000 && br.end_byte === 300_000, 'Byte-range mapping must match duration ratio');

// 3. Binary search 60fps caption sync (Pillar 4)
const lines = [
  { start: 0, end: 3.5, text: 'Line 1' },
  { start: 3.5, end: 8.0, text: 'Line 2' },
  { start: 8.0, end: 12.0, text: 'Line 3' },
];
assert(binarySearchCaptionIndex(lines, 1.0) === 0, 't=1.0s -> line 0');
assert(binarySearchCaptionIndex(lines, 5.2) === 1, 't=5.2s -> line 1');
assert(binarySearchCaptionIndex(lines, 10.5) === 2, 't=10.5s -> line 2');

console.log('clipsV2Engine.spec: ALL CHECKS PASSED');
