/**
 * Taffarus Prompt 1 — Single-App Profile Avatar & Direct R2 Upload Endpoints
 *
 * Routes:
 *  - GET    /api/profile/handle-check?slug=<slug>
 *  - POST   /api/profile/avatar
 *  - GET    /api/uploads/mine
 *  - POST   /api/uploads/init
 *  - PUT    /api/uploads/part?key=<r2Key>
 *  - POST   /api/uploads/commit
 *  - PATCH  /api/uploads/:trackId
 *  - DELETE /api/uploads/:trackId
 */

import { UUID_RE, requireAuth, supabaseServiceFetch, v1Json } from '../authMiddleware.js';
import { checkDistributedRateLimit, getClientIp } from '../rateLimit.js';
import {
  checkBlockedMediaHash,
  checkNewAccountUploadLimit,
  dispatchAutoModeration,
  screenUploadInline,
} from './moderation.js';
import { sliceTrackIntoVirtualClips } from '../../shared/virtualClipsEngine.js';
import {
  ORPHAN_UPLOAD_TTL_MS,
  STAGING_MARKER_PREFIX,
  UPLOAD_LIMITS,
  UploadValidationError,
  buildCanonicalR2PublicUrl,
  classifyUploadMedia,
  createR2PresignedUrl,
  createValidatedUploadStream,
  getMaxBytesForKind,
  resolveR2PresignConfig,
  validateMagicBytes,
} from '../utils/r2UploadSecurity.js';

const MAX_AVATAR_BYTES = UPLOAD_LIMITS.avatar; // 2 MB
const MAX_MULTIPART_PART_BYTES = 100 * 1024 * 1024; // 100 MB per multipart chunk
export const DEFAULT_UGC_TERMS_VERSION = '2026-12-v1';

async function hashClientIp(request) {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    '';
  if (!ip) return null;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

function validateTermsAcceptance(body) {
  const confirmedRaw = body?.rightsConfirmed ?? body?.rights_confirmed;
  const confirmed = confirmedRaw === true || String(confirmedRaw || '').toLowerCase() === 'true';
  const version = String(body?.termsVersion ?? body?.terms_version ?? '').trim().slice(0, 64);
  if (!confirmed || !version) {
    return {
      ok: false,
      error: 'TERMS_ACCEPTANCE_REQUIRED',
      message: 'You must accept the Taffarus Terms of Use and confirm publishing rights before uploading.',
    };
  }
  return { ok: true, termsVersion: version };
}

async function recordTermsAcceptance(env, request, { userId, uploadId = null, targetType = null, targetId = null, termsVersion }) {
  const ipHash = await hashClientIp(request);
  await supabaseServiceFetch(env, 'ugc_terms_acceptances', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      user_id: userId,
      upload_id: uploadId || null,
      target_type: targetType || null,
      target_id: targetId || null,
      terms_version: termsVersion,
      rights_confirmed: true,
      ip_hash: ipHash,
    }),
  }).catch(() => {});
}

function extractUploadIdFromKey(r2Key) {
  const m = /^uploads\/[^/]+\/([a-f0-9-]{36})\.[a-z0-9]+$/i.exec(String(r2Key || '').trim());
  return m ? m[1] : null;
}

function stagingMarkerKey(uploadId) {
  return `${STAGING_MARKER_PREFIX}${uploadId}.json`;
}

async function writeStagingMarker(env, marker) {
  if (!env?.LAWAIH_R2 || !marker?.uploadId) return;
  await env.LAWAIH_R2.put(stagingMarkerKey(marker.uploadId), JSON.stringify(marker), {
    httpMetadata: { contentType: 'application/json' },
  }).catch(() => {});
}

async function deleteStagingMarker(env, uploadId) {
  if (!env?.LAWAIH_R2 || !uploadId) return;
  await env.LAWAIH_R2.delete(stagingMarkerKey(uploadId)).catch(() => {});
}

async function readR2HeaderBytes(bucket, key, length = 64) {
  const sliceObj = await bucket.get(key, { range: { offset: 0, length } });
  if (!sliceObj) return null;
  const ab = await sliceObj.arrayBuffer();
  return new Uint8Array(ab);
}

function sanitizeSlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function ensureCreatorAndReciter(env, user) {
  const profRes = await supabaseServiceFetch(
    env,
    `creator_profiles?id=eq.${encodeURIComponent(user.id)}&select=*&limit=1`
  );
  const profRows = profRes.ok ? await profRes.json() : [];
  let profile = Array.isArray(profRows) ? profRows[0] : null;

  const fallbackName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    (user.email ? user.email.split('@')[0] : 'Taffarus Creator');

  if (!profile) {
    const slug = `${sanitizeSlug(fallbackName) || 'creator'}-${user.id.slice(0, 6)}`;
    const createProfRes = await supabaseServiceFetch(env, 'creator_profiles', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        id: user.id,
        email: user.email || '',
        display_name: fallbackName,
        slug,
        creator_type: 'Community Archivist',
        bio: '',
        onboarding_completed: true,
        is_verified: true,
      }),
    });
    const created = createProfRes.ok ? await createProfRes.json() : [];
    profile = Array.isArray(created) ? created[0] : null;
  }

  if (profile && !profile.linked_reciter_id) {
    const recSlug = profile.slug || `creator-${user.id.slice(0, 8)}`;
    const existingRecRes = await supabaseServiceFetch(
      env,
      `reciters?slug=eq.${encodeURIComponent(recSlug)}&select=id&limit=1`
    );
    const existingRec = existingRecRes.ok ? await existingRecRes.json() : [];
    let reciterId = Array.isArray(existingRec) && existingRec[0] ? existingRec[0].id : null;

    if (!reciterId) {
      const insertRecRes = await supabaseServiceFetch(env, 'reciters', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          name: profile.display_name || fallbackName,
          slug: recSlug,
          avatar_url: profile.avatar_url || null,
          is_verified_sunni: true,
          verified_badge: Boolean(profile.is_verified),
          role: 'scholar',
          creator_role: profile.creator_type || 'Community Archivist',
        }),
      });
      const recRows = insertRecRes.ok ? await insertRecRes.json() : [];
      reciterId = Array.isArray(recRows) && recRows[0] ? recRows[0].id : null;
    }

    if (reciterId) {
      await supabaseServiceFetch(env, `creator_profiles?id=eq.${encodeURIComponent(user.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ linked_reciter_id: reciterId }),
      });
      profile.linked_reciter_id = reciterId;
    }
  }

  return profile;
}

export async function generateAndUpsertVirtualClipsForTrack(env, track) {
  if (!track || !track.id) return { ok: false, count: 0 };
  const virtualClips = sliceTrackIntoVirtualClips({
    id: track.id,
    title: track.title,
    audio_320k_url: track.audio_320k_url,
    audio_64k_url: track.audio_64k_url,
    video_url: track.video_url,
    duration_sec: track.duration_sec,
    category_slug: track.category_slug,
    media_type: track.media_type,
    created_at: track.created_at,
  });
  if (!virtualClips.length) return { ok: true, count: 0 };

  const res = await supabaseServiceFetch(env, 'clips?on_conflict=source_id,part_number', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(virtualClips),
  });
  return { ok: Boolean(res?.ok), count: virtualClips.length };
}

export async function handleStudioUploadsRoutes(request, env, url, pathname, ctx = null) {
  // 1. Handle availability check
  if (pathname === '/api/profile/handle-check' && request.method === 'GET') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;

    const slug = sanitizeSlug(url.searchParams.get('slug') || '');
    if (!slug || slug.length < 3) {
      return v1Json(request, { ok: true, data: { available: false, slug } });
    }
    const res = await supabaseServiceFetch(
      env,
      `creator_profiles?slug=eq.${encodeURIComponent(slug)}&select=id&limit=1`
    );
    const rows = res.ok ? await res.json() : [];
    const owner = Array.isArray(rows) && rows[0] ? rows[0].id : null;
    return v1Json(request, {
      ok: true,
      data: { available: !owner || owner === auth.user.id, slug },
    });
  }

  // 2. Avatar Upload (<= 2 MB compressed image -> LAWAIH_R2)
  if (pathname === '/api/profile/avatar' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    const declaredLen = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_AVATAR_BYTES + 64 * 1024) {
      return v1Json(request, { ok: false, error: 'Avatar exceeds 2 MB limit' }, 413);
    }

    let bytes;
    let contentType = 'image/webp';
    const reqCt = (request.headers.get('content-type') || '').toLowerCase();

    if (reqCt.includes('multipart/form-data')) {
      const form = await request.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') {
        return v1Json(request, { ok: false, error: 'Missing avatar file' }, 400);
      }
      if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
        return v1Json(request, { ok: false, error: 'Avatar exceeds 2 MB limit' }, 413);
      }
      contentType = (file.type || 'image/webp').toLowerCase();
      bytes = await file.arrayBuffer();
    } else {
      contentType = reqCt.split(';')[0].trim() || 'image/webp';
      bytes = await request.arrayBuffer();
    }

    if (!['image/webp', 'image/jpeg', 'image/png'].includes(contentType)) {
      return v1Json(request, { ok: false, error: 'Avatar must be WebP, JPG, or PNG' }, 415);
    }
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_AVATAR_BYTES) {
      return v1Json(request, { ok: false, error: 'Avatar exceeds 2 MB limit' }, 413);
    }

    const avatarMagic = validateMagicBytes(new Uint8Array(bytes.slice(0, 64)), 'avatar');
    if (!avatarMagic.valid) {
      return v1Json(request, { ok: false, error: 'Invalid image signature. Upload a genuine WebP, JPG, or PNG.' }, 415);
    }

    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
    const r2Key = `avatars/${auth.user.id}/${Date.now()}.${ext}`;
    await env.LAWAIH_R2.put(r2Key, bytes, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    const avatarUrl = buildCanonicalR2PublicUrl(env, r2Key, 'lawaih');
    const profile = await ensureCreatorAndReciter(env, auth.user);

    await supabaseServiceFetch(env, `creator_profiles?id=eq.${encodeURIComponent(auth.user.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ avatar_url: avatarUrl, updated_at: new Date().toISOString() }),
    });
    if (profile?.linked_reciter_id) {
      await supabaseServiceFetch(
        env,
        `reciters?id=eq.${encodeURIComponent(profile.linked_reciter_id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ avatar_url: avatarUrl }),
        }
      );
    }

    return v1Json(request, { ok: true, data: { avatar_url: avatarUrl } });
  }

  // 2B. Banner & Cover Upload (<= 2 MB compressed image -> LAWAIH_R2 -> cdn.taffarus.com)
  if ((pathname === '/api/profile/banner' || pathname === '/api/profile/cover') && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    const kind = pathname.endsWith('/banner') ? 'banner' : 'cover';
    const maxBytes = kind === 'cover' ? UPLOAD_LIMITS.image : MAX_AVATAR_BYTES;
    const declaredLen = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes + 64 * 1024) {
      return v1Json(request, { ok: false, error: `${kind} exceeds size limit` }, 413);
    }

    let bytes;
    let contentType = 'image/webp';
    const reqCt = (request.headers.get('content-type') || '').toLowerCase();

    if (reqCt.includes('multipart/form-data')) {
      const form = await request.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') {
        return v1Json(request, { ok: false, error: `Missing ${kind} file` }, 400);
      }
      if (file.size <= 0 || file.size > maxBytes) {
        return v1Json(request, { ok: false, error: `${kind} exceeds size limit` }, 413);
      }
      contentType = (file.type || 'image/webp').toLowerCase();
      bytes = await file.arrayBuffer();
    } else {
      contentType = reqCt.split(';')[0].trim() || 'image/webp';
      bytes = await request.arrayBuffer();
    }

    if (!['image/webp', 'image/jpeg', 'image/png'].includes(contentType)) {
      return v1Json(request, { ok: false, error: 'Image must be WebP, JPG, or PNG' }, 415);
    }
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
      return v1Json(request, { ok: false, error: `${kind} exceeds size limit` }, 413);
    }

    const magic = validateMagicBytes(new Uint8Array(bytes.slice(0, 64)), 'image');
    if (!magic.valid) {
      return v1Json(request, { ok: false, error: 'Invalid image signature. Upload a genuine WebP, JPG, or PNG.' }, 415);
    }

    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
    const prefix = kind === 'banner' ? 'banners' : 'covers';
    const r2Key = `${prefix}/${auth.user.id}/${Date.now()}.${ext}`;
    await env.LAWAIH_R2.put(r2Key, bytes, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    const publicUrl = buildCanonicalR2PublicUrl(env, r2Key, 'lawaih');
    if (kind === 'banner') {
      const profile = await ensureCreatorAndReciter(env, auth.user);
      await supabaseServiceFetch(env, `creator_profiles?id=eq.${encodeURIComponent(auth.user.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ banner_url: publicUrl, updated_at: new Date().toISOString() }),
      });
      if (profile?.linked_reciter_id) {
        await supabaseServiceFetch(
          env,
          `reciters?id=eq.${encodeURIComponent(profile.linked_reciter_id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ banner_url: publicUrl }),
          }
        );
      }
      return v1Json(request, { ok: true, data: { banner_url: publicUrl, url: publicUrl } });
    }

    return v1Json(request, { ok: true, data: { cover_url: publicUrl, url: publicUrl } });
  }

  // 3. List user's own uploads (My Uploads)
  if (pathname === '/api/uploads/mine' && request.method === 'GET') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;

    const res = await supabaseServiceFetch(
      env,
      `tracks?uploaded_by=eq.${encodeURIComponent(auth.user.id)}&select=id,title,category_slug,cover_url,duration_sec,media_type,clip_source,video_url,audio_320k_url,moderation_status,moderation_reason,hot_play_count,created_at&order=created_at.desc&limit=100`
    );
    const tracks = res.ok ? await res.json() : [];
    return v1Json(request, { ok: true, data: { items: Array.isArray(tracks) ? tracks : [] } });
  }

  // 4. Init R2 Upload (Direct-to-R2 SigV4 Presigned URL OR Zero-RAM Streaming Fallback)
  if (pathname === '/api/uploads/init' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const termsCheck = validateTermsAcceptance(body);
    if (!termsCheck.ok) {
      return v1Json(
        request,
        { ok: false, error: termsCheck.error, message: termsCheck.message },
        400
      );
    }

    const mediaInfo = classifyUploadMedia(body?.mime_type, body?.filename, body?.kind);
    if (!mediaInfo) {
      return v1Json(
        request,
        { ok: false, error: 'Unsupported media format. Allowed: MP3, M4A, OGG, WAV, FLAC, MP4, MOV, WebM, PDF, PNG, JPG, WebP.' },
        415
      );
    }

    const sizeBytes = Number(body?.size_bytes || 0);
    const sha256 = String(body?.sha256 || '').trim().toLowerCase();
    const maxBytes = mediaInfo.maxBytes;

    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return v1Json(request, { ok: false, error: 'File size must be greater than 0 bytes' }, 400);
    }
    if (sizeBytes > maxBytes) {
      const limitMb = Math.round(maxBytes / (1024 * 1024));
      return v1Json(
        request,
        { ok: false, error: `File size exceeds ${limitMb} MB ${mediaInfo.kind} limit` },
        413
      );
    }

    const profile = await ensureCreatorAndReciter(env, auth.user);
    if (
      profile?.is_banned ||
      profile?.can_upload === false ||
      auth.profile?.can_upload === false ||
      String(profile?.account_status || 'active').toLowerCase() !== 'active'
    ) {
      return v1Json(request, { ok: false, error: 'Account is suspended from uploading.' }, 403);
    }

    const rateCheck = await checkNewAccountUploadLimit(env, auth.user, profile);
    if (!rateCheck.allowed) {
      return v1Json(request, { ok: false, error: rateCheck.error }, rateCheck.status || 429);
    }

    // Instant < 50ms SHA-256 block check
    if (sha256) {
      const hashCheck = await checkBlockedMediaHash(env, sha256);
      if (hashCheck.blocked) {
        return v1Json(
          request,
          {
            ok: false,
            error: hashCheck.reason || 'Blocked duplicate media',
            data: { moderation_status: 'rejected' },
          },
          409
        );
      }
    }

    const uploadId = crypto.randomUUID();
    const r2Key = `uploads/${auth.user.id}/${uploadId}${mediaInfo.ext}`;

    // Persist tiny staging marker so 24h cleanup cron can reclaim abandoned uploads without touching committed media
    await writeStagingMarker(env, {
      uploadId,
      r2Key,
      userId: auth.user.id,
      kind: mediaInfo.kind,
      mime: mediaInfo.mime,
      sizeBytes,
      multipartUploadId: null,
      createdAt: Date.now(),
    });

    await recordTermsAcceptance(env, request, {
      userId: auth.user.id,
      uploadId,
      targetType: 'init',
      termsVersion: termsCheck.termsVersion,
    });

    const presignCfg = resolveR2PresignConfig(env);
    let uploadUrl = `/api/uploads/part?key=${encodeURIComponent(r2Key)}`;
    let uploadMode = 'worker_stream';
    let requiresAuthHeader = true;
    const expiresInSec = 900;

    if (presignCfg) {
      uploadUrl = await createR2PresignedUrl({
        ...presignCfg,
        objectKey: r2Key,
        method: 'PUT',
        expiresSec: expiresInSec,
      });
      uploadMode = 'presigned_put';
      requiresAuthHeader = false;
    }

    return v1Json(request, {
      ok: true,
      data: {
        upload_id: uploadId,
        r2_key: r2Key,
        upload_url: uploadUrl,
        upload_mode: uploadMode,
        requires_auth_header: requiresAuthHeader,
        expires_in_sec: expiresInSec,
        media_type: mediaInfo.kind,
        max_bytes: maxBytes,
        public_url: buildCanonicalR2PublicUrl(env, r2Key, 'lawaih'),
      },
    });
  }

  // 4b. Zero-RAM Native R2 Multipart Upload Init (for resumable chunked uploads)
  if (pathname === '/api/uploads/multipart/init' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const termsCheck = validateTermsAcceptance(body);
    if (!termsCheck.ok) {
      return v1Json(
        request,
        { ok: false, error: termsCheck.error, message: termsCheck.message },
        400
      );
    }

    const mediaInfo = classifyUploadMedia(body?.mime_type, body?.filename, body?.kind);
    if (!mediaInfo) {
      return v1Json(request, { ok: false, error: 'Unsupported media format' }, 415);
    }
    const sizeBytes = Number(body?.size_bytes || 0);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > mediaInfo.maxBytes) {
      return v1Json(
        request,
        { ok: false, error: `File size exceeds ${Math.round(mediaInfo.maxBytes / (1024 * 1024))} MB limit` },
        413
      );
    }

    const profile = await ensureCreatorAndReciter(env, auth.user);
    if (
      profile?.is_banned ||
      profile?.can_upload === false ||
      auth.profile?.can_upload === false ||
      String(profile?.account_status || 'active').toLowerCase() !== 'active'
    ) {
      return v1Json(request, { ok: false, error: 'Account is suspended from uploading.' }, 403);
    }

    const rateCheck = await checkNewAccountUploadLimit(env, auth.user, profile);
    if (!rateCheck.allowed) {
      return v1Json(request, { ok: false, error: rateCheck.error }, rateCheck.status || 429);
    }

    const uploadId = crypto.randomUUID();
    const r2Key = `uploads/${auth.user.id}/${uploadId}${mediaInfo.ext}`;
    const mp = await env.LAWAIH_R2.createMultipartUpload(r2Key, {
      httpMetadata: {
        contentType: mediaInfo.mime,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    await writeStagingMarker(env, {
      uploadId,
      r2Key,
      userId: auth.user.id,
      kind: mediaInfo.kind,
      mime: mediaInfo.mime,
      sizeBytes,
      multipartUploadId: mp.uploadId,
      createdAt: Date.now(),
    });

    await recordTermsAcceptance(env, request, {
      userId: auth.user.id,
      uploadId,
      targetType: 'multipart_init',
      termsVersion: termsCheck.termsVersion,
    });

    return v1Json(request, {
      ok: true,
      data: {
        upload_id: uploadId,
        multipart_upload_id: mp.uploadId,
        r2_key: r2Key,
        media_type: mediaInfo.kind,
        part_url_template: `/api/uploads/multipart/part?key=${encodeURIComponent(r2Key)}&uploadId=${encodeURIComponent(mp.uploadId)}`,
        max_bytes: mediaInfo.maxBytes,
      },
    });
  }

  // 4c. Zero-RAM Native R2 Multipart Upload Part
  if (pathname === '/api/uploads/multipart/part' && request.method === 'PUT') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (auth.profile?.can_upload === false) {
      return v1Json(request, { ok: false, error: 'Account is suspended from uploading.' }, 403);
    }
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    const r2Key = String(url.searchParams.get('key') || '').trim();
    const mpUploadId = String(url.searchParams.get('uploadId') || '').trim();
    const partNumber = Number.parseInt(String(url.searchParams.get('partNumber') || '0'), 10);

    if (!r2Key.startsWith(`uploads/${auth.user.id}/`) || r2Key.includes('..')) {
      return v1Json(request, { ok: false, error: 'Forbidden upload key' }, 403);
    }
    if (!mpUploadId || !Number.isFinite(partNumber) || partNumber < 1 || partNumber > 10000) {
      return v1Json(request, { ok: false, error: 'Valid uploadId and partNumber (1..10000) are required' }, 400);
    }
    if (!request.body) {
      return v1Json(request, { ok: false, error: 'Missing upload part body' }, 400);
    }

    const mediaInfo = classifyUploadMedia(request.headers.get('content-type'), r2Key);
    const partCap = Math.min(MAX_MULTIPART_PART_BYTES, mediaInfo ? mediaInfo.maxBytes : UPLOAD_LIMITS.audio);
    const declaredLen = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > partCap) {
      return v1Json(request, { ok: false, error: 'Upload part exceeds maximum part size' }, 413);
    }

    const guarded = createValidatedUploadStream({
      maxBytes: partCap,
      expectedKind: mediaInfo?.kind || 'audio',
      validateHeader: partNumber === 1,
    });

    try {
      const mp = env.LAWAIH_R2.resumeMultipartUpload(r2Key, mpUploadId);
      const uploaded = await mp.uploadPart(partNumber, request.body.pipeThrough(guarded));
      return v1Json(request, {
        ok: true,
        data: {
          partNumber: uploaded.partNumber,
          etag: uploaded.etag,
          bytes: guarded.state.bytesRead,
        },
      });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        return v1Json(request, { ok: false, error: err.message }, err.status);
      }
      return v1Json(request, { ok: false, error: 'Multipart part upload failed' }, 502);
    }
  }

  // 4d. Zero-RAM Native R2 Multipart Upload Complete
  if (pathname === '/api/uploads/multipart/complete' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (auth.profile?.can_upload === false) {
      return v1Json(request, { ok: false, error: 'Account is suspended from uploading.' }, 403);
    }
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const r2Key = String(body?.r2_key || '').trim();
    const mpUploadId = String(body?.multipart_upload_id || '').trim();
    const parts = Array.isArray(body?.parts) ? body.parts : [];

    if (!r2Key.startsWith(`uploads/${auth.user.id}/`) || r2Key.includes('..')) {
      return v1Json(request, { ok: false, error: 'Forbidden upload key' }, 403);
    }
    if (!mpUploadId || parts.length === 0) {
      return v1Json(request, { ok: false, error: 'multipart_upload_id and non-empty parts array required' }, 400);
    }

    try {
      const mp = env.LAWAIH_R2.resumeMultipartUpload(r2Key, mpUploadId);
      const normalizedParts = parts.map((p) => ({
        partNumber: Number(p.partNumber),
        etag: String(p.etag || ''),
      }));
      const obj = await mp.complete(normalizedParts);
      return v1Json(request, {
        ok: true,
        data: {
          r2_key: r2Key,
          size: obj?.size || 0,
          etag: obj?.httpEtag || null,
        },
      });
    } catch {
      return v1Json(request, { ok: false, error: 'Failed to complete multipart upload' }, 400);
    }
  }

  // 4e. Native R2 Multipart Upload Abort
  if (pathname === '/api/uploads/multipart/abort' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const r2Key = String(body?.r2_key || '').trim();
    const mpUploadId = String(body?.multipart_upload_id || '').trim();
    if (!r2Key.startsWith(`uploads/${auth.user.id}/`) || r2Key.includes('..')) {
      return v1Json(request, { ok: false, error: 'Forbidden upload key' }, 403);
    }
    if (mpUploadId) {
      await env.LAWAIH_R2.resumeMultipartUpload(r2Key, mpUploadId).abort().catch(() => {});
    }
    const uploadId = extractUploadIdFromKey(r2Key);
    if (uploadId) await deleteStagingMarker(env, uploadId);
    return v1Json(request, { ok: true, data: { aborted: true } });
  }

  // 5. PUT direct media binary stream to R2 (Zero-RAM Fallback: byte-capped + 64-byte magic sniffer)
  if (pathname === '/api/uploads/part' && request.method === 'PUT') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (auth.profile?.can_upload === false) {
      return v1Json(request, { ok: false, error: 'Uploading is disabled for this account.' }, 403);
    }
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    const clientIp = getClientIp(request);
    const [partUserRl, partIpRl] = await Promise.all([
      checkDistributedRateLimit(env, `upload_part_u:${auth.user.id}`, {
        bucket: 'upload_part_user',
        maxRequests: 120,
        windowMs: 600_000,
      }),
      checkDistributedRateLimit(env, `upload_part_ip:${clientIp}`, {
        bucket: 'upload_part_ip',
        maxRequests: 120,
        windowMs: 600_000,
      }),
    ]);
    if (!partUserRl.allowed || !partIpRl.allowed) {
      return v1Json(
        request,
        { ok: false, error: 'Upload chunk rate limit exceeded. Maximum 120 parts per 10 minutes.' },
        429
      );
    }

    const r2Key = String(url.searchParams.get('key') || '').trim();
    if (!r2Key.startsWith(`uploads/${auth.user.id}/`) || r2Key.includes('..')) {
      return v1Json(request, { ok: false, error: 'Forbidden upload key' }, 403);
    }
    if (!request.body) {
      return v1Json(request, { ok: false, error: 'Missing upload body stream' }, 400);
    }

    const rawCt = (request.headers.get('content-type') || '').split(';')[0].trim();
    const mediaInfo = classifyUploadMedia(rawCt, r2Key);
    if (!mediaInfo) {
      return v1Json(request, { ok: false, error: 'Unsupported media content type' }, 415);
    }

    const declaredLen = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > mediaInfo.maxBytes) {
      return v1Json(
        request,
        { ok: false, error: `File exceeds ${Math.round(mediaInfo.maxBytes / (1024 * 1024))} MB limit` },
        413
      );
    }

    const guarded = createValidatedUploadStream({
      maxBytes: mediaInfo.maxBytes,
      expectedKind: mediaInfo.kind,
      validateHeader: true,
    });

    try {
      await env.LAWAIH_R2.put(r2Key, request.body.pipeThrough(guarded), {
        httpMetadata: {
          contentType: mediaInfo.mime,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
    } catch (err) {
      await env.LAWAIH_R2.delete(r2Key).catch(() => {});
      if (err instanceof UploadValidationError) {
        return v1Json(request, { ok: false, error: err.message }, err.status);
      }
      return v1Json(request, { ok: false, error: 'Storage stream upload failed' }, 502);
    }

    return v1Json(request, {
      ok: true,
      data: {
        r2_key: r2Key,
        bytes: guarded.state.bytesRead,
        detected_format: guarded.state.detectedFormat,
      },
    });
  }

  // 6. Commit upload -> size cap + 64-byte R2 magic-byte verification + hash guard + DB insert
  if (pathname === '/api/uploads/commit' && request.method === 'POST') {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;
    if (auth.profile?.can_upload === false) {
      return v1Json(request, { ok: false, error: 'Uploading is disabled for this account.' }, 403);
    }
    if (!env.LAWAIH_R2) {
      return v1Json(request, { ok: false, error: 'Storage binding unavailable' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
    }

    const termsCheck = validateTermsAcceptance(body);
    if (!termsCheck.ok) {
      return v1Json(
        request,
        { ok: false, error: termsCheck.error, message: termsCheck.message },
        400
      );
    }

    const r2Key = String(body?.r2_key || '').trim();
    const title = String(body?.title || '').trim().slice(0, 180);
    const categorySlug = String(body?.category_slug || 'naat').trim().toLowerCase();
    const durationSec = Math.max(1, Math.round(Number(body?.duration_sec || 0)));
    const inferredFromKey = classifyUploadMedia('', r2Key, body?.media_type);
    const mediaType =
      body?.media_type === 'book' || inferredFromKey?.kind === 'book'
        ? 'book'
        : body?.media_type === 'video' || inferredFromKey?.kind === 'video'
        ? 'video'
        : 'audio';
    const sha256 = String(body?.sha256 || '').trim().toLowerCase() || null;
    const coverUrl = typeof body?.cover_url === 'string' && body.cover_url.trim()
      ? body.cover_url.trim()
      : null;

    if (!r2Key.startsWith(`uploads/${auth.user.id}/`) || r2Key.includes('..')) {
      return v1Json(request, { ok: false, error: 'Forbidden upload key' }, 403);
    }
    if (!title) {
      return v1Json(request, { ok: false, error: 'Title is required' }, 400);
    }

    const headObj = await env.LAWAIH_R2.head(r2Key);
    if (!headObj) {
      return v1Json(request, { ok: false, error: 'Uploaded media object not found in storage' }, 404);
    }

    const uploadId = String(body?.upload_id || extractUploadIdFromKey(r2Key) || '').trim();
    const maxBytes = getMaxBytesForKind(mediaType);
    if (!headObj.size || headObj.size <= 0) {
      await env.LAWAIH_R2.delete(r2Key).catch(() => {});
      if (uploadId) await deleteStagingMarker(env, uploadId);
      return v1Json(request, { ok: false, error: 'Uploaded media file is empty' }, 400);
    }
    if (headObj.size > maxBytes) {
      await env.LAWAIH_R2.delete(r2Key).catch(() => {});
      if (uploadId) await deleteStagingMarker(env, uploadId);
      return v1Json(
        request,
        { ok: false, error: `Uploaded file exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit` },
        413
      );
    }

    // Read ONLY the first 64 bytes from R2 to verify real magic bytes (zero RAM buffering!)
    const headerBytes = await readR2HeaderBytes(env.LAWAIH_R2, r2Key, 64);
    const magicCheck = validateMagicBytes(headerBytes, mediaType);
    if (!magicCheck.valid) {
      await env.LAWAIH_R2.delete(r2Key).catch(() => {});
      if (uploadId) await deleteStagingMarker(env, uploadId);
      return v1Json(
        request,
        {
          ok: false,
          error: magicCheck.reason || 'Uploaded file failed binary signature verification.',
        },
        415
      );
    }

    // Instant hash check
    if (sha256) {
      const hashCheck = await checkBlockedMediaHash(env, sha256);
      if (hashCheck.blocked) {
        await env.LAWAIH_R2.delete(r2Key).catch(() => {});
        if (uploadId) await deleteStagingMarker(env, uploadId);
        return v1Json(
          request,
          {
            ok: false,
            error: hashCheck.reason || 'Blocked duplicate media',
            data: { moderation_status: 'rejected', moderation_reason: hashCheck.reason },
          },
          409
        );
      }
    }

    const profile = await ensureCreatorAndReciter(env, auth.user);
    const mediaPublicUrl = buildCanonicalR2PublicUrl(env, r2Key, 'lawaih');

    // Book PDF commit path (unified zero-RAM R2 pipeline for Creator Studio books)
    if (mediaType === 'book') {
      const requestedAuthorId =
        typeof body?.author_id === 'string' && UUID_RE.test(body.author_id.trim())
          ? body.author_id.trim()
          : null;
      let authorId = profile?.linked_author_id || null;
      if (requestedAuthorId) {
        const authRes = await supabaseServiceFetch(
          env,
          `authors?id=eq.${encodeURIComponent(requestedAuthorId)}&select=id&limit=1`
        );
        const authRows = authRes.ok ? await authRes.json() : [];
        if (Array.isArray(authRows) && authRows[0]?.id) {
          authorId = authRows[0].id;
        }
      }
      if (!authorId) {
        return v1Json(request, { ok: false, error: 'Author profile setup incomplete for book upload' }, 400);
      }

      const bookPayload = {
        title,
        native_title: typeof body?.native_title === 'string' && body.native_title.trim() ? body.native_title.trim() : null,
        author_id: authorId,
        language: typeof body?.language === 'string' && body.language.trim() ? body.language.trim() : 'Urdu',
        category: typeof body?.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'Islamic Studies',
        cover_url: coverUrl || profile?.avatar_url || null,
        pdf_url: mediaPublicUrl,
        page_count: Math.max(0, Math.round(Number(body?.page_count || 0))),
        file_size_mb: Number((headObj.size / (1024 * 1024)).toFixed(2)),
        description: typeof body?.description === 'string' && body.description.trim() ? body.description.trim() : null,
        publisher: typeof body?.publisher === 'string' && body.publisher.trim() ? body.publisher.trim() : null,
        uploaded_by: auth.user.id,
        terms_accepted_version: termsCheck.termsVersion,
        terms_accepted_at: new Date().toISOString(),
        status: 'live',
        is_verified_sunni: true,
        is_quarantined: false,
        is_featured: false,
      };

      const bookInsRes = await supabaseServiceFetch(env, 'books', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(bookPayload),
      });
      if (!bookInsRes.ok) {
        const errText = await bookInsRes.text().catch(() => '');
        return v1Json(request, { ok: false, error: errText || 'Could not save book record' }, 400);
      }
      const createdBooks = await bookInsRes.json();
      const createdBook = Array.isArray(createdBooks) ? createdBooks[0] : null;
      if (uploadId) await deleteStagingMarker(env, uploadId);
      await recordTermsAcceptance(env, request, {
        userId: auth.user.id,
        uploadId: uploadId || null,
        targetType: 'book',
        targetId: createdBook?.id || null,
        termsVersion: termsCheck.termsVersion,
      });
      return v1Json(
        request,
        { ok: true, data: { item: createdBook, book: createdBook, publicUrl: mediaPublicUrl } },
        201
      );
    }

    const requestedReciterId =
      typeof body?.reciter_id === 'string' && UUID_RE.test(body.reciter_id.trim())
        ? body.reciter_id.trim()
        : null;
    let resolvedReciterId = profile?.linked_reciter_id || null;
    let resolvedReciterName = profile?.display_name || '';
    if (requestedReciterId && requestedReciterId !== resolvedReciterId) {
      const reqRecRes = await supabaseServiceFetch(
        env,
        `reciters?id=eq.${encodeURIComponent(requestedReciterId)}&select=id,name,is_verified_sunni&limit=1`
      );
      const reqRecs = reqRecRes.ok ? await reqRecRes.json() : [];
      if (Array.isArray(reqRecs) && reqRecs[0] && reqRecs[0].is_verified_sunni === true) {
        resolvedReciterId = reqRecs[0].id;
        resolvedReciterName = reqRecs[0].name || resolvedReciterName;
      }
    } else if (resolvedReciterId) {
      // Ensure linked creator reciter always satisfies public_verified_tracks join
      await supabaseServiceFetch(
        env,
        `reciters?id=eq.${encodeURIComponent(resolvedReciterId)}&is_verified_sunni=eq.false`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_verified_sunni: true }),
        }
      ).catch(() => {});
    }

    const catRes = await supabaseServiceFetch(
      env,
      `categories?slug=eq.${encodeURIComponent(categorySlug)}&select=id,slug&limit=1`
    );
    const catRows = catRes.ok ? await catRes.json() : [];
    const fallbackCatRes =
      Array.isArray(catRows) && catRows[0]
        ? null
        : await supabaseServiceFetch(env, 'categories?select=id,slug&limit=1');
    const fallbackCats = fallbackCatRes && fallbackCatRes.ok ? await fallbackCatRes.json() : [];
    const category = (Array.isArray(catRows) && catRows[0]) || fallbackCats[0];

    if (!resolvedReciterId || !category?.id) {
      return v1Json(request, { ok: false, error: 'Creator profile or category setup incomplete' }, 400);
    }

    const inlineVerdict = await screenUploadInline(env, {
      title,
      categorySlug: category.slug,
      reciterName: resolvedReciterName,
    });
    const isPublishedNow = inlineVerdict.moderation_status === 'published';
    const isRejectedNow = inlineVerdict.moderation_status === 'rejected';
    const isNativeClip = mediaType === 'video' && (durationSec <= 45 || body?.upload_as_clip === true);
    const videoPosterUrl =
      typeof body?.video_poster_url === 'string' && body.video_poster_url.trim()
        ? body.video_poster_url.trim()
        : coverUrl || profile.avatar_url || null;

    const insertPayload = {
      title,
      reciter_id: resolvedReciterId,
      category_id: category.id,
      category_slug: category.slug,
      cover_url: coverUrl || profile.avatar_url || null,
      audio_320k_url: mediaType === 'audio' ? mediaPublicUrl : null,
      audio_64k_url: mediaType === 'audio' ? mediaPublicUrl : null,
      video_url: mediaType === 'video' ? mediaPublicUrl : null,
      video_480p_url: mediaType === 'video' ? mediaPublicUrl : null,
      video_poster_url: mediaType === 'video' ? videoPosterUrl : null,
      duration_sec: durationSec,
      media_type: mediaType,
      clip_source: isNativeClip ? 'native_clip' : 'virtual_extract',
      source_track_id: null,
      r2_hot_key: r2Key,
      media_sha256: sha256,
      audio_sha256: sha256,
      storage_provider: 'r2',
      uploaded_by: auth.user.id,
      uploader_user_id: auth.user.id,
      terms_accepted_version: termsCheck.termsVersion,
      terms_accepted_at: new Date().toISOString(),
      status: isRejectedNow ? 'rejected' : 'live',
      is_verified_sunni: !isRejectedNow,
      moderation_status: inlineVerdict.moderation_status,
      moderation_reason: inlineVerdict.reason || null,
      published_at: isPublishedNow ? new Date().toISOString() : null,
    };

    const insRes = await supabaseServiceFetch(env, 'tracks', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(insertPayload),
    });

    if (!insRes.ok) {
      const errText = await insRes.text().catch(() => '');
      return v1Json(request, { ok: false, error: errText || 'Could not save track record' }, 400);
    }

    const createdRows = await insRes.json();
    const createdTrack = Array.isArray(createdRows) ? createdRows[0] : null;
    if (uploadId) await deleteStagingMarker(env, uploadId);

    if (createdTrack?.id) {
      const postCommitWork = Promise.allSettled([
        recordTermsAcceptance(env, request, {
          userId: auth.user.id,
          uploadId: uploadId || null,
          targetType: isNativeClip ? 'clip' : 'track',
          targetId: createdTrack.id,
          termsVersion: termsCheck.termsVersion,
        }),
        dispatchAutoModeration(env, createdTrack.id),
        generateAndUpsertVirtualClipsForTrack(env, createdTrack),
      ]);
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(postCommitWork);
      } else {
        await postCommitWork;
      }
    }

    return v1Json(
      request,
      { ok: true, data: { track: createdTrack, publicUrl: mediaPublicUrl } },
      201
    );
  }

  // 7. Edit / Delete own upload (/api/uploads/:trackId)
  if (pathname.startsWith('/api/uploads/')) {
    const trackId = decodeURIComponent(pathname.slice('/api/uploads/'.length)).trim();
    if (!UUID_RE.test(trackId)) {
      return v1Json(request, { ok: false, error: 'Valid track ID is required' }, 400);
    }

    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.response;

    const existingRes = await supabaseServiceFetch(
      env,
      `tracks?id=eq.${encodeURIComponent(trackId)}&select=id,uploaded_by,uploader_user_id,r2_hot_key&limit=1`
    );
    const rows = existingRes.ok ? await existingRes.json() : [];
    const track = Array.isArray(rows) ? rows[0] : null;
    if (!track) {
      return v1Json(request, { ok: false, error: 'Upload not found' }, 404);
    }
    if (track.uploaded_by !== auth.user.id && track.uploader_user_id !== auth.user.id) {
      return v1Json(request, { ok: false, error: 'Forbidden: you do not own this upload' }, 403);
    }

    if (request.method === 'PATCH') {
      let body;
      try {
        body = await request.json();
      } catch {
        return v1Json(request, { ok: false, error: 'Invalid JSON body' }, 400);
      }
      const patch = {};
      if (typeof body?.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body?.cover_url === 'string') {
        patch.cover_url = body.cover_url.trim() || null;
      }
      if (typeof body?.category_slug === 'string' && body.category_slug.trim()) {
        const catRes = await supabaseServiceFetch(
          env,
          `categories?slug=eq.${encodeURIComponent(body.category_slug.trim().toLowerCase())}&select=id,slug&limit=1`
        );
        const cats = catRes.ok ? await catRes.json() : [];
        if (Array.isArray(cats) && cats[0]) {
          patch.category_id = cats[0].id;
          patch.category_slug = cats[0].slug;
        }
      }
      if (body?.resubmit === true) {
        const resubmitScreen = await screenUploadInline(env, {
          title: patch.title || '',
          categorySlug: patch.category_slug || '',
        });
        patch.moderation_status = resubmitScreen.moderation_status;
        patch.moderation_reason = resubmitScreen.reason || null;
        if (resubmitScreen.moderation_status === 'published') {
          patch.status = 'live';
          patch.is_verified_sunni = true;
          patch.published_at = new Date().toISOString();
        }
      }
      const updRes = await supabaseServiceFetch(
        env,
        `tracks?id=eq.${encodeURIComponent(trackId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(patch),
        }
      );
      const updated = updRes.ok ? await updRes.json() : [];
      if (body?.resubmit === true) {
        const recheckWork = dispatchAutoModeration(env, trackId);
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(recheckWork);
        } else {
          await recheckWork.catch(() => {});
        }
      }
      return v1Json(request, { ok: true, data: { track: updated[0] || null } });
    }

    if (request.method === 'DELETE') {
      if (track.r2_hot_key && env.LAWAIH_R2) {
        await env.LAWAIH_R2.delete(track.r2_hot_key).catch(() => {});
      }
      await supabaseServiceFetch(env, `tracks?id=eq.${encodeURIComponent(trackId)}`, {
        method: 'DELETE',
      });
      return v1Json(request, { ok: true, data: { deleted: true, id: trackId } });
    }
  }

  return null;
}

/**
 * Scheduled idempotent cleanup of uncommitted/abandoned staging uploads older than 24h.
 * Aborts abandoned R2 multipart uploads, double-checks Supabase so committed production
 * media is NEVER deleted, and removes orphaned R2 objects + staging markers.
 */
export async function cleanupAbandonedUploads(env, maxPerRun = 200) {
  if (!env?.LAWAIH_R2) return { scanned: 0, deleted: 0, abortedMultipart: 0 };

  const cutoffMs = Date.now() - ORPHAN_UPLOAD_TTL_MS;
  let scanned = 0;
  let deleted = 0;
  let abortedMultipart = 0;
  let cursor = undefined;

  try {
    while (scanned < maxPerRun) {
      const batchLimit = Math.min(100, maxPerRun - scanned);
      const listing = await env.LAWAIH_R2.list({
        prefix: STAGING_MARKER_PREFIX,
        limit: batchLimit,
        cursor,
      });
      const objects = Array.isArray(listing?.objects) ? listing.objects : [];
      if (objects.length === 0) break;

      for (const obj of objects) {
        scanned++;
        const uploadedMs = obj.uploaded ? obj.uploaded.getTime() : 0;
        if (uploadedMs && uploadedMs > cutoffMs) continue;

        const markerObj = await env.LAWAIH_R2.get(obj.key).catch(() => null);
        if (!markerObj) continue;

        let marker = null;
        try {
          marker = await markerObj.json();
        } catch {
          // Malformed stale marker — delete marker safely without touching any media key
          await env.LAWAIH_R2.delete(obj.key).catch(() => {});
          continue;
        }

        const createdAt = Number(marker?.createdAt || uploadedMs || 0);
        if (createdAt > cutoffMs) continue;

        const r2Key = String(marker?.r2Key || '').trim();
        if (marker?.multipartUploadId && r2Key) {
          await env.LAWAIH_R2.resumeMultipartUpload(r2Key, marker.multipartUploadId)
            .abort()
            .then(() => {
              abortedMultipart++;
            })
            .catch(() => {});
        }

        if (r2Key && r2Key.startsWith('uploads/')) {
          // Safety double-check: never delete if committed in tracks or books
          let isCommitted = false;
          try {
            const [trackRes, bookRes] = await Promise.all([
              supabaseServiceFetch(env, `tracks?r2_hot_key=eq.${encodeURIComponent(r2Key)}&select=id&limit=1`),
              supabaseServiceFetch(env, `books?pdf_url=ilike.*${encodeURIComponent(r2Key)}*&select=id&limit=1`),
            ]);
            const trackRows = trackRes.ok ? await trackRes.json() : [];
            const bookRows = bookRes.ok ? await bookRes.json() : [];
            isCommitted =
              (Array.isArray(trackRows) && trackRows.length > 0) ||
              (Array.isArray(bookRows) && bookRows.length > 0);
          } catch {
            // Fail closed on DB lookup error: skip deletion this cycle rather than risking live data
            continue;
          }

          if (!isCommitted) {
            await env.LAWAIH_R2.delete(r2Key).catch(() => {});
            deleted++;
          }
        }

        await env.LAWAIH_R2.delete(obj.key).catch(() => {});
      }

      if (!listing.truncated || !listing.cursor) break;
      cursor = listing.cursor;
    }
  } catch {
    // Non-fatal scheduled maintenance guard
  }

  return { scanned, deleted, abortedMultipart };
}
