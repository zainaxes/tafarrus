/**
 * Taffarus Zero-RAM Upload Security, Magic-Byte Validation, Canonical R2 URLs
 * & Pure Web Crypto AWS Signature V4 Presigning for Cloudflare R2.
 *
 * Zero Node.js or AWS SDK bloat — runs identically in Cloudflare Workers and Node.js tests.
 */

export const UPLOAD_LIMITS = Object.freeze({
  audio: 300 * 1024 * 1024, // 300 MB
  video: 150 * 1024 * 1024, // 150 MB
  book: 150 * 1024 * 1024, // 150 MB (PDF)
  image: 10 * 1024 * 1024, // 10 MB (cover / poster)
  avatar: 2 * 1024 * 1024, // 2 MB (profile avatar)
});

export const ALLOWED_MIME_CATALOG = Object.freeze({
  'audio/mpeg': { ext: '.mp3', kind: 'audio' },
  'audio/mp3': { ext: '.mp3', kind: 'audio' },
  'audio/mp4': { ext: '.m4a', kind: 'audio' },
  'audio/x-m4a': { ext: '.m4a', kind: 'audio' },
  'audio/aac': { ext: '.aac', kind: 'audio' },
  'audio/ogg': { ext: '.ogg', kind: 'audio' },
  'audio/opus': { ext: '.opus', kind: 'audio' },
  'audio/wav': { ext: '.wav', kind: 'audio' },
  'audio/x-wav': { ext: '.wav', kind: 'audio' },
  'audio/flac': { ext: '.flac', kind: 'audio' },
  'audio/x-flac': { ext: '.flac', kind: 'audio' },
  'audio/webm': { ext: '.webm', kind: 'audio' },
  'video/mp4': { ext: '.mp4', kind: 'video' },
  'video/quicktime': { ext: '.mov', kind: 'video' },
  'video/webm': { ext: '.webm', kind: 'video' },
  'application/pdf': { ext: '.pdf', kind: 'book' },
  'image/png': { ext: '.png', kind: 'image' },
  'image/jpeg': { ext: '.jpg', kind: 'image' },
  'image/webp': { ext: '.webp', kind: 'image' },
});

export const STAGING_MARKER_PREFIX = 'uploads-staging-meta/';
export const ORPHAN_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export class UploadValidationError extends Error {
  constructor(status, message, code = 'UPLOAD_VALIDATION_ERROR') {
    super(message);
    this.name = 'UploadValidationError';
    this.status = status;
    this.code = code;
  }
}

export function getMaxBytesForKind(kind) {
  const k = String(kind || 'audio').toLowerCase();
  if (k === 'avatar') return UPLOAD_LIMITS.avatar;
  if (k === 'image' || k === 'cover') return UPLOAD_LIMITS.image;
  if (k === 'book' || k === 'pdf') return UPLOAD_LIMITS.book;
  if (k === 'video') return UPLOAD_LIMITS.video;
  return UPLOAD_LIMITS.audio;
}

export function normalizeMime(rawMime) {
  return String(rawMime || '').split(';')[0].trim().toLowerCase();
}

export function classifyUploadMedia(rawMime, filename = '', explicitKind = '') {
  const mime = normalizeMime(rawMime);
  const direct = ALLOWED_MIME_CATALOG[mime];
  if (direct) {
    const kind = explicitKind === 'avatar' && direct.kind === 'image' ? 'avatar' : direct.kind;
    return { mime, ext: direct.ext, kind, maxBytes: getMaxBytesForKind(kind) };
  }

  const lower = String(filename || '').toLowerCase();
  const extMap = {
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/opus',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': explicitKind === 'audio' ? 'audio/webm' : 'video/webm',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  for (const [ext, inferredMime] of Object.entries(extMap)) {
    if (lower.endsWith(ext)) {
      const entry = ALLOWED_MIME_CATALOG[inferredMime];
      const kind = explicitKind === 'avatar' && entry.kind === 'image' ? 'avatar' : entry.kind;
      return { mime: inferredMime, ext: entry.ext, kind, maxBytes: getMaxBytesForKind(kind) };
    }
  }
  return null;
}

/**
 * Emits a canonical public CDN/R2 URL matching the target R2 bucket binding,
 * cleanly encoding path segments and never producing double slashes.
 * Falls back to `/r2/<key>` only in local development when no public origin is configured.
 */
export function buildCanonicalR2PublicUrl(env, r2Key, bucketKind = 'lawaih') {
  const cleanKey = String(r2Key || '')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  let base = '';
  if (bucketKind === 'books') {
    base = String(env?.R2_PUBLIC_BASE_URL || env?.ASSETS_ORIGIN || '').trim();
  } else if (bucketKind === 'main') {
    base = String(env?.MEDIA_ORIGIN || env?.ASSETS_ORIGIN || '').trim();
  } else {
    // LAWAIH_R2 (`lawaih-updates` bucket) maps to cdn.taffarus.com (ASSETS_ORIGIN / R2_PUBLIC_URL)
    base = String(
      env?.LAWAIH_R2_PUBLIC_BASE_URL ||
        env?.R2_PUBLIC_URL ||
        env?.ASSETS_ORIGIN ||
        env?.MEDIA_ORIGIN ||
        env?.R2_PUBLIC_BASE_URL ||
        ''
    ).trim();
  }

  if (!base) {
    return `/r2/${cleanKey}`;
  }
  return `${base.replace(/\/+$/, '')}/${cleanKey}`;
}

function matchAscii(bytes, offset, text) {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Inspects the leading bytes (typically first 64 bytes) of an uploaded file and
 * verifies its actual binary magic signature against the expected media family.
 */
export function detectMagicSignature(rawBytes) {
  if (!rawBytes || rawBytes.length < 4) return null;
  const b = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return { format: 'png', kinds: ['image', 'avatar'] };
  }

  // JPEG: FF D8 FF
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { format: 'jpeg', kinds: ['image', 'avatar'] };
  }

  // RIFF containers: WAV (RIFF....WAVE) or WEBP (RIFF....WEBP)
  if (b.length >= 12 && matchAscii(b, 0, 'RIFF')) {
    if (matchAscii(b, 8, 'WAVE')) {
      return { format: 'wav', kinds: ['audio'] };
    }
    if (matchAscii(b, 8, 'WEBP')) {
      return { format: 'webp', kinds: ['image', 'avatar'] };
    }
  }

  // PDF: %PDF- (allow optional UTF-8 BOM or up to 16 bytes leading whitespace)
  const pdfLimit = Math.min(b.length - 5, 16);
  for (let offset = 0; offset <= pdfLimit; offset++) {
    if (matchAscii(b, offset, '%PDF-')) {
      return { format: 'pdf', kinds: ['book'] };
    }
  }

  // OGG / OPUS: OggS
  if (matchAscii(b, 0, 'OggS')) {
    return { format: 'ogg', kinds: ['audio', 'video'] };
  }

  // FLAC: fLaC
  if (matchAscii(b, 0, 'fLaC')) {
    return { format: 'flac', kinds: ['audio'] };
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return { format: 'webm', kinds: ['audio', 'video'] };
  }

  // ISO Base Media / QuickTime (M4A, MP4, MOV): box type at bytes 4..7
  if (
    b.length >= 8 &&
    (matchAscii(b, 4, 'ftyp') ||
      matchAscii(b, 4, 'moov') ||
      matchAscii(b, 4, 'mdat') ||
      matchAscii(b, 4, 'wide') ||
      matchAscii(b, 4, 'free'))
  ) {
    return { format: 'isobmff', kinds: ['audio', 'video'] };
  }

  // MP3 with ID3v2 header
  if (matchAscii(b, 0, 'ID3')) {
    return { format: 'mp3', kinds: ['audio'] };
  }

  // Raw ADTS AAC frame sync: 12-bit syncword 0xFFF with layer bits == 00 (FF F1 / FF F9)
  if (b[0] === 0xff && (b[1] === 0xf1 || b[1] === 0xf9)) {
    return { format: 'aac', kinds: ['audio'] };
  }

  // Raw MPEG Audio frame sync (MP3 without ID3): 11-bit syncword (FF E0..FF), valid version & layer
  if (
    b[0] === 0xff &&
    (b[1] & 0xe0) === 0xe0 &&
    (b[1] & 0x18) !== 0x08 &&
    (b[1] & 0x06) !== 0x00
  ) {
    return { format: 'mp3', kinds: ['audio'] };
  }

  return null;
}

export function validateMagicBytes(rawBytes, expectedKind = 'audio') {
  const normalizedKind = String(expectedKind || 'audio').toLowerCase();
  const targetKind =
    normalizedKind === 'pdf'
      ? 'book'
      : normalizedKind === 'cover'
      ? 'image'
      : normalizedKind;

  const detected = detectMagicSignature(rawBytes);
  if (!detected) {
    return {
      valid: false,
      detected: null,
      reason: 'Unrecognized or spoofed binary file header',
    };
  }
  if (!detected.kinds.includes(targetKind)) {
    return {
      valid: false,
      detected: detected.format,
      reason: `File header (${detected.format}) does not match expected media type (${targetKind})`,
    };
  }
  return { valid: true, detected: detected.format, reason: null };
}

/**
 * Zero-RAM TransformStream that enforces a hard streaming byte ceiling (preventing
 * clients from lying about Content-Length) AND validates magic bytes using only
 * a 64-byte header buffer.
 */
export function createValidatedUploadStream({
  maxBytes,
  expectedKind = 'audio',
  validateHeader = true,
}) {
  const headerBuf = new Uint8Array(64);
  let headerLen = 0;
  let headerChecked = false;
  let totalBytes = 0;

  const state = {
    get bytesRead() {
      return totalBytes;
    },
    get detectedFormat() {
      return state._detectedFormat;
    },
    _detectedFormat: null,
  };

  const transform = new TransformStream({
    transform(chunk, controller) {
      const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      totalBytes += bytes.byteLength;

      if (totalBytes > maxBytes) {
        controller.error(
          new UploadValidationError(
            413,
            `Upload exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
            'PAYLOAD_TOO_LARGE'
          )
        );
        return;
      }

      if (validateHeader && headerLen < headerBuf.length) {
        const take = Math.min(headerBuf.length - headerLen, bytes.byteLength);
        headerBuf.set(bytes.subarray(0, take), headerLen);
        headerLen += take;

        // Once we have at least 16 bytes, validate immediately so spoofed uploads abort on chunk 1
        if (!headerChecked && headerLen >= 16) {
          headerChecked = true;
          const check = validateMagicBytes(headerBuf.subarray(0, headerLen), expectedKind);
          if (!check.valid) {
            controller.error(
              new UploadValidationError(415, check.reason || 'Unsupported media signature', 'INVALID_MAGIC_BYTES')
            );
            return;
          }
          state._detectedFormat = check.detected;
        }
      }

      controller.enqueue(bytes);
    },
    flush(controller) {
      if (totalBytes === 0) {
        controller.error(new UploadValidationError(400, 'Upload body is empty.', 'EMPTY_UPLOAD'));
        return;
      }
      if (validateHeader && !headerChecked) {
        headerChecked = true;
        const check = validateMagicBytes(headerBuf.subarray(0, headerLen), expectedKind);
        if (!check.valid) {
          controller.error(
            new UploadValidationError(415, check.reason || 'Unsupported media signature', 'INVALID_MAGIC_BYTES')
          );
          return;
        }
        state._detectedFormat = check.detected;
      }
    },
  });

  return { readable: transform.readable, writable: transform.writable, state };
}

// =============================================================================
// Lightweight Web Crypto AWS Signature V4 Presigner for Cloudflare R2 (Zero SDK)
// =============================================================================

const TEXT_ENCODER = new TextEncoder();

function toHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(input) {
  const data = typeof input === 'string' ? TEXT_ENCODER.encode(input) : input;
  const hash = await crypto.subtle.digest('SHA-256', data);
  return toHex(hash);
}

async function hmacSha256Raw(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, TEXT_ENCODER.encode(message));
  return new Uint8Array(sig);
}

function awsUriEncode(str) {
  return encodeURIComponent(String(str)).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function formatAmzDate(date) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8), // YYYYMMDD
  };
}

export function resolveR2PresignConfig(env) {
  const accountId = String(env?.R2_ACCOUNT_ID || env?.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const accessKeyId = String(env?.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(env?.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = String(env?.R2_BUCKET_NAME || env?.LAWAIH_R2_BUCKET_NAME || 'lawaih-updates').trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

export function hasR2PresignConfig(env) {
  return resolveR2PresignConfig(env) !== null;
}

/**
 * Generates an AWS SigV4 presigned URL directly targeting Cloudflare R2 S3 API.
 * Supports single-shot PUT uploads as well as multipart UploadPart PUTs (`queryParams: { partNumber, uploadId }`).
 */
export async function createR2PresignedUrl({
  accountId,
  accessKeyId,
  secretAccessKey,
  bucketName,
  objectKey,
  method = 'PUT',
  expiresSec = 900,
  queryParams = {},
  now = new Date(),
}) {
  const region = 'auto';
  const service = 's3';
  const clampedExpires = Math.max(60, Math.min(3600, Math.floor(Number(expiresSec) || 900)));
  const { amzDate, dateStamp } = formatAmzDate(now);

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const encodedBucket = awsUriEncode(bucketName);
  const encodedKey = String(objectKey || '')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .map(awsUriEncode)
    .join('/');
  const canonicalUri = `/${encodedBucket}/${encodedKey}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const allQuery = {
    ...queryParams,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(clampedExpires),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQueryString = Object.keys(allQuery)
    .sort()
    .map((k) => `${awsUriEncode(k)}=${awsUriEncode(allQuery[k])}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256Raw(TEXT_ENCODER.encode(`AWS4${secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, 'aws4_request');
  const signature = toHex(await hmacSha256Raw(kSigning, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}
