import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UPLOAD_LIMITS,
  UploadValidationError,
  buildCanonicalR2PublicUrl,
  classifyUploadMedia,
  createR2PresignedUrl,
  createValidatedUploadStream,
  validateMagicBytes,
} from './r2UploadSecurity.js';

function asciiBytes(text: string, padTo = 32): Uint8Array {
  const out = new Uint8Array(Math.max(text.length, padTo));
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

test('buildCanonicalR2PublicUrl emits clean canonical CDN URL without double slashes', () => {
  const url = buildCanonicalR2PublicUrl(
    { ASSETS_ORIGIN: 'https://cdn.taffarus.com/' },
    '/uploads/user-1/my track (1).mp3',
    'lawaih'
  );
  assert.equal(url, 'https://cdn.taffarus.com/uploads/user-1/my%20track%20(1).mp3');

  const localFallback = buildCanonicalR2PublicUrl({}, 'uploads/user-1/file.mp3', 'lawaih');
  assert.equal(localFallback, '/r2/uploads/user-1/file.mp3');
});

test('validateMagicBytes accepts authentic media headers and rejects spoofed files', () => {
  // Valid MP3 ID3
  assert.equal(validateMagicBytes(asciiBytes('ID3\x03\x00\x00\x00'), 'audio').valid, true);
  // Valid MP3 MPEG frame sync (FF FB)
  const mp3Frame = new Uint8Array(32);
  mp3Frame[0] = 0xff;
  mp3Frame[1] = 0xfb;
  assert.equal(validateMagicBytes(mp3Frame, 'audio').valid, true);
  // Valid M4A/MP4 ftyp
  const mp4 = new Uint8Array(32);
  mp4.set([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70], 0);
  assert.equal(validateMagicBytes(mp4, 'audio').valid, true);
  assert.equal(validateMagicBytes(mp4, 'video').valid, true);
  // Valid WAV
  const wav = asciiBytes('RIFF\x24\x00\x00\x00WAVEfmt ');
  assert.equal(validateMagicBytes(wav, 'audio').valid, true);
  // Valid OGG & FLAC & WebM
  assert.equal(validateMagicBytes(asciiBytes('OggS\x00\x02'), 'audio').valid, true);
  assert.equal(validateMagicBytes(asciiBytes('fLaC\x00\x00'), 'audio').valid, true);
  assert.equal(validateMagicBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]), 'video').valid, true);
  // Valid PDF
  assert.equal(validateMagicBytes(asciiBytes('%PDF-1.7\n'), 'book').valid, true);
  // Valid PNG / JPEG / WEBP
  assert.equal(
    validateMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]), 'avatar').valid,
    true
  );
  assert.equal(validateMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]), 'image').valid, true);
  assert.equal(validateMagicBytes(asciiBytes('RIFF\x10\x00\x00\x00WEBPVP8 '), 'avatar').valid, true);

  // Spoofed payloads MUST be rejected
  assert.equal(validateMagicBytes(asciiBytes('<!DOCTYPE html><html>'), 'audio').valid, false);
  assert.equal(validateMagicBytes(asciiBytes('MZ\x90\x00\x03\x00\x00\x00'), 'book').valid, false);
  assert.equal(validateMagicBytes(asciiBytes('%PDF-1.7\n'), 'audio').valid, false);
  assert.equal(validateMagicBytes(asciiBytes('ID3\x03\x00\x00'), 'book').valid, false);
});

test('createValidatedUploadStream aborts with 413 on byte overflow and 415 on spoofed header', async () => {
  // 1. Valid stream passes through cleanly
  const validPayload = asciiBytes('ID3\x03\x00\x00\x00\x00\x00\x00valid-audio-bytes', 64);
  const guardedOk = createValidatedUploadStream({ maxBytes: 128, expectedKind: 'audio' });
  const readableOk = new ReadableStream({
    start(controller) {
      controller.enqueue(validPayload);
      controller.close();
    },
  }).pipeThrough(guardedOk);
  const chunks: Uint8Array[] = [];
  for await (const chunk of readableOk) chunks.push(chunk);
  assert.equal(guardedOk.state.bytesRead, 64);
  assert.equal(guardedOk.state.detectedFormat, 'mp3');

  // 2. Spoofed HTML file disguised as MP3 aborts with 415
  const guardedSpoof = createValidatedUploadStream({ maxBytes: 1024, expectedKind: 'audio' });
  const spoofStream = new ReadableStream({
    start(controller) {
      controller.enqueue(asciiBytes('<html><script>alert(1)</script></html>', 40));
      controller.close();
    },
  }).pipeThrough(guardedSpoof);
  await assert.rejects(
    async () => {
      for await (const _ of spoofStream) {
        // consume
      }
    },
    (err: unknown) => err instanceof UploadValidationError && err.status === 415
  );

  // 3. Oversized stream (lying about Content-Length) aborts immediately with 413
  const guardedBig = createValidatedUploadStream({ maxBytes: 50, expectedKind: 'audio' });
  const bigStream = new ReadableStream({
    start(controller) {
      controller.enqueue(validPayload); // 64 bytes > 50 limit
      controller.close();
    },
  }).pipeThrough(guardedBig);
  await assert.rejects(
    async () => {
      for await (const _ of bigStream) {
        // consume
      }
    },
    (err: unknown) => err instanceof UploadValidationError && err.status === 413
  );
});

test('createR2PresignedUrl generates deterministic AWS SigV4 URL with required params', async () => {
  const fixedNow = new Date('2026-05-01T12:00:00.000Z');
  const signed = await createR2PresignedUrl({
    accountId: 'acc123456',
    accessKeyId: 'AKIAEXAMPLEKEY',
    secretAccessKey: 'SECRETEXAMPLEKEY',
    bucketName: 'lawaih-updates',
    objectKey: 'uploads/user-1/track-abc.mp3',
    method: 'PUT',
    expiresSec: 900,
    now: fixedNow,
  });

  const parsed = new URL(signed);
  assert.equal(parsed.origin, 'https://acc123456.r2.cloudflarestorage.com');
  assert.equal(parsed.pathname, '/lawaih-updates/uploads/user-1/track-abc.mp3');
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsed.searchParams.get('X-Amz-Credential'), 'AKIAEXAMPLEKEY/20260501/auto/s3/aws4_request');
  assert.equal(parsed.searchParams.get('X-Amz-Date'), '20260501T120000Z');
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '900');
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'host');
  assert.match(parsed.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
});

test('classifyUploadMedia enforces per-media-type byte caps', () => {
  assert.equal(classifyUploadMedia('audio/mpeg')?.maxBytes, UPLOAD_LIMITS.audio);
  assert.equal(classifyUploadMedia('application/pdf')?.maxBytes, UPLOAD_LIMITS.book);
  assert.equal(classifyUploadMedia('image/webp', '', 'avatar')?.maxBytes, UPLOAD_LIMITS.avatar);
  assert.equal(classifyUploadMedia('image/png', '', 'image')?.maxBytes, UPLOAD_LIMITS.image);
  assert.equal(classifyUploadMedia('application/x-msdownload', 'evil.exe'), null);
});
