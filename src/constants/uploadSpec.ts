export const UPLOAD_MAX_AUDIO_BYTES = 300 * 1024 * 1024; // 300 MB
export const UPLOAD_MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB
export const UPLOAD_MAX_BOOK_BYTES = 150 * 1024 * 1024; // 150 MB (Creator Portal)
export const UPLOAD_MAX_DURATION_SEC = 12 * 60 * 60; // 12 hours sanity ceiling
export const CLIP_MAX_DURATION_SEC = 45;

export const UPLOAD_AUDIO_FORMATS = [
  { ext: '.mp3', label: 'MP3', mimes: ['audio/mpeg', 'audio/mp3'] },
  { ext: '.m4a', label: 'M4A', mimes: ['audio/mp4', 'audio/x-m4a', 'audio/aac'] },
  { ext: '.ogg', label: 'OGG', mimes: ['audio/ogg', 'audio/opus'] },
  { ext: '.wav', label: 'WAV', mimes: ['audio/wav', 'audio/x-wav'] },
  { ext: '.flac', label: 'FLAC', mimes: ['audio/flac', 'audio/x-flac'] },
] as const;

export const UPLOAD_VIDEO_FORMATS = [
  { ext: '.mp4', label: 'MP4', mimes: ['video/mp4'] },
  { ext: '.mov', label: 'MOV', mimes: ['video/quicktime'] },
  { ext: '.webm', label: 'WebM', mimes: ['video/webm'] },
] as const;

export const UPLOAD_INPUT_ACCEPT = [
  ...UPLOAD_AUDIO_FORMATS.map((f) => f.ext),
  ...UPLOAD_VIDEO_FORMATS.map((f) => f.ext),
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/wav',
  'audio/flac',
  'video/mp4',
  'video/quicktime',
  'video/webm',
].join(',');

export const UPLOAD_FORMAT_SUMMARY = `${UPLOAD_AUDIO_FORMATS.map((f) => f.label).join(', ')} (up to 300 MB) · ${UPLOAD_VIDEO_FORMATS.map((f) => f.label).join(', ')} (up to 150 MB)`;

export const GUIDELINES_AUDIO_SUMMARY =
  `Supported web formats: ${UPLOAD_AUDIO_FORMATS.map((f) => f.label).join(', ')} up to 300 MB; short video Clips (${UPLOAD_VIDEO_FORMATS.map((f) => f.label).join(', ')}) up to 150 MB.`;

export type MediaFileValidationResult =
  | { ok: true; isVideo: boolean; mimeType: string }
  | { ok: false; reason: 'book' | 'format' | 'size'; message: string };

export function validateMediaUploadFile(file: File): MediaFileValidationResult {
  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();

  if (lowerName.endsWith('.pdf') || mime === 'application/pdf') {
    return {
      ok: false,
      reason: 'book',
      message: 'PDF manuscripts are submitted through the Book upload workflow in Creator Portal.',
    };
  }

  const matchedAudio = UPLOAD_AUDIO_FORMATS.find(
    (fmt) => lowerName.endsWith(fmt.ext) || (mime ? (fmt.mimes as readonly string[]).includes(mime) : false)
  );
  const matchedVideo = UPLOAD_VIDEO_FORMATS.find(
    (fmt) => lowerName.endsWith(fmt.ext) || (mime ? (fmt.mimes as readonly string[]).includes(mime) : false)
  );

  if (!matchedAudio && !matchedVideo) {
    return {
      ok: false,
      reason: 'format',
      message: `Unsupported format. Choose ${UPLOAD_FORMAT_SUMMARY}.`,
    };
  }

  const isVideo = Boolean(matchedVideo);
  const maxBytes = isVideo ? UPLOAD_MAX_VIDEO_BYTES : UPLOAD_MAX_AUDIO_BYTES;
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      reason: 'size',
      message: 'This file is empty (0 bytes). Select a valid recording.',
    };
  }
  if (file.size > maxBytes) {
    const mb = Math.round(file.size / (1024 * 1024));
    const limitLabel = isVideo ? '150 MB' : '300 MB';
    return {
      ok: false,
      reason: 'size',
      message: `File is ${mb} MB, which exceeds the ${limitLabel} ${isVideo ? 'video' : 'audio'} limit.`,
    };
  }

  const resolvedMime = isVideo
    ? (mime && (matchedVideo!.mimes as readonly string[]).includes(mime) ? mime : matchedVideo!.mimes[0])
    : (mime && (matchedAudio!.mimes as readonly string[]).includes(mime) ? mime : matchedAudio!.mimes[0]);

  return { ok: true, isVideo, mimeType: resolvedMime };
}

export function validateMediaDurationSec(durationSec: number): string | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 'Could not read audio or video duration from this file. Check that the media file is playable and uncorrupted.';
  }
  if (durationSec > UPLOAD_MAX_DURATION_SEC) {
    return 'Recording exceeds the 12-hour maximum duration.';
  }
  return null;
}
