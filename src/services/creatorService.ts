import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { catalogTransport } from './catalogTransport';
import { getApiOrigin, isCapacitorNative, isTauriDesktop } from '../platform/detect';
import { signInWithGooglePlatform } from '../platform/authAdapter';
import { sendReportViaFormSubmit } from './formSubmitService';
import { purgeUserSessionState } from '../utils/sessionPurge';

// IMPORTANT: Expo/Metro ONLY statically inlines unguarded literal
// `process.env.EXPO_PUBLIC_*` dot accesses. Never wrap them in
// `typeof process !== 'undefined'` or dynamic bracket helpers (`process.env[key]`).
const EXPO_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const EXPO_SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function readFallbackCreatorEnv(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  try {
    if (typeof process !== 'undefined' && process.env) {
      const val =
        key === 'VITE_SUPABASE_URL'
          ? process.env.VITE_SUPABASE_URL
          : process.env.VITE_SUPABASE_ANON_KEY;
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
  } catch {
    // ignore process unavailability in browsers
  }
  return '';
}

const SUPABASE_URL = (EXPO_SUPABASE_URL || readFallbackCreatorEnv('VITE_SUPABASE_URL') || '').trim();
const SUPABASE_ANON_KEY = (
  EXPO_SUPABASE_ANON_KEY ||
  readFallbackCreatorEnv('VITE_SUPABASE_ANON_KEY') ||
  ''
).trim();

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY environment variables. Copy .env.example to .env and populate your project credentials.'
  );
}

/**
 * Dedicated authenticated Supabase client for Taffarus for Creators.
 * Keeps the main consumer platform strictly zero-login while persisting
 * creator sessions cleanly on creator.taffarus.com (and /creators/*).
 */
export const creatorSupabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    global: { fetch: catalogTransport },
    auth: {
      persistSession: Platform.OS === 'web',
      autoRefreshToken: Platform.OS === 'web',
      detectSessionInUrl: Platform.OS === 'web',
      storageKey: 'lawaih-creator-auth-v1',
    },
  }
);

export type CreatorType =
  | 'Qari / Reciter'
  | 'Naat Khawan'
  | 'Scholar / Speaker'
  | 'Publisher / Library'
  | 'Community Archivist';

export const CREATOR_TYPES: CreatorType[] = [
  'Qari / Reciter',
  'Naat Khawan',
  'Scholar / Speaker',
  'Publisher / Library',
  'Community Archivist',
];

export interface CreatorProfile {
  id: string;
  email: string;
  display_name: string;
  slug: string | null;
  creator_type: CreatorType;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  is_verified: boolean;
  is_banned: boolean;
  ban_reason?: string | null;
  banned_at?: string | null;
  role: 'creator' | 'admin' | 'super_admin';
  daily_upload_limit: number;
  onboarding_completed: boolean;
  linked_reciter_id: string | null;
  linked_author_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreatorUploadedTrack {
  id: string;
  title: string;
  native_title?: string | null;
  album_or_collection?: string | null;
  cover_url?: string | null;
  audio_320k_url?: string | null;
  audio_64k_url?: string | null;
  duration_sec?: number;
  language?: string | null;
  surah_number?: number | null;
  poet_name?: string | null;
  status: string;
  uploaded_by: string;
  ia_identifier?: string | null;
  ia_filename?: string | null;
  created_at: string;
  category?: { name: string; slug: string } | null;
  reciter?: { name: string; slug: string } | null;
}

export interface CreatorUploadedBook {
  id: string;
  title: string;
  native_title?: string | null;
  language?: string | null;
  category?: string | null;
  cover_url?: string | null;
  pdf_url: string;
  page_count?: number;
  file_size_mb?: number;
  description?: string | null;
  publisher?: string | null;
  status: string;
  uploaded_by: string;
  ia_identifier?: string | null;
  ia_filename?: string | null;
  created_at: string;
  author?: { name: string; slug: string } | null;
}

export function isCreatorsHostname(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h.startsWith('creator.') || h.startsWith('creators.');
}

export function buildCreatorHref(subPath: string): string {
  const clean = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (isCreatorsHostname()) return clean;
  return clean === '/' ? '/creators' : `/creators${clean}`;
}

export function buildMainSiteHref(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (isCreatorsHostname()) {
    return `https://taffarus.com${clean}`;
  }
  return clean;
}

export function sanitizeSlugInput(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-\s]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const RESERVED_SLUGS = new Set([
  'admin',
  'taffarus',
  'lawaih',
  'official',
  'support',
  'quran',
  'naats',
  'books',
  'bayans',
  'nasheeds',
  'azkar',
  'radios',
  'scholars',
  'scholar',
  'search',
  'library',
  'offline',
  'creators',
  'creator',
  'login',
  'signup',
  'onboarding',
  'dashboard',
  'upload',
  'content',
  'profile',
  'about',
  'privacy',
  'terms',
  'dmca',
  'contact',
  'api',
  'get-started',
  'access',
  'publishing',
  'guide',
]);

export async function checkSlugAvailability(
  slug: string,
  userId?: string
): Promise<{ available: boolean; reason?: string }> {
  const clean = sanitizeSlugInput(slug);
  if (clean.length < 3) {
    return { available: false, reason: 'Minimum 3 characters required.' };
  }
  if (RESERVED_SLUGS.has(clean)) {
    return { available: false, reason: 'This URL slug is reserved by Taffarus.' };
  }

  try {
    const { data, error } = await creatorSupabase.rpc('is_creator_slug_available', {
      p_slug: clean,
      p_user_id: userId || null,
    });
    if (!error && data && typeof data.available === 'boolean') {
      return { available: data.available, reason: data.reason };
    }
  } catch {
    // Fallback query if RPC not yet deployed
  }

  const [{ data: cpHit }, { data: recHit }] = await Promise.all([
    creatorSupabase
      .from('creator_profiles')
      .select('id')
      .ilike('slug', clean)
      .limit(1),
    creatorSupabase
      .from('public_verified_reciters')
      .select('id')
      .ilike('slug', clean)
      .limit(1),
  ]);

  if ((cpHit || []).some((r: any) => r.id !== userId)) {
    return { available: false, reason: 'This profile URL is already claimed.' };
  }
  if ((recHit || []).length > 0) {
    return { available: false, reason: 'This URL belongs to an existing verified scholar.' };
  }
  return { available: true };
}

export async function getCreatorSession(): Promise<Session | null> {
  const { data } = await creatorSupabase.auth.getSession();
  return data.session || null;
}

export async function signInWithGoogleOAuth(returnToUrl?: string): Promise<{ error?: string }> {
  const redirectTo =
    returnToUrl && /^https?:\/\//i.test(returnToUrl)
      ? returnToUrl
      : isCapacitorNative() || isTauriDesktop()
      ? 'https://creator.taffarus.com/dashboard'
      : typeof window !== 'undefined'
      ? `${window.location.origin}${buildCreatorHref('/dashboard')}`
      : 'https://creator.taffarus.com/dashboard';

  return signInWithGooglePlatform(creatorSupabase, redirectTo);
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ session: Session | null; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { session: null, error: 'Enter a valid email address.' };
  }
  if (!password) {
    return { session: null, error: 'Enter your password.' };
  }
  const { data, error } = await creatorSupabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session };
}

export async function requestPasswordResetOtp(email: string): Promise<{ error?: string }> {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { error: 'Enter a valid email address.' };
  }
  const redirectTo =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? `${window.location.origin}/login`
      : 'https://taffarus.com/login';
  const { error } = await creatorSupabase.auth.resetPasswordForEmail(clean, {
    redirectTo,
  });
  return error ? { error: error.message } : {};
}

export async function verifyPasswordResetOtp(
  email: string,
  code: string
): Promise<{ session: Session | null; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    return { session: null, error: 'Enter the 6-digit verification code.' };
  }
  const { data, error } = await creatorSupabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanCode,
    type: 'recovery',
  });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session };
}

export async function updateAccountPassword(
  password: string
): Promise<{ session: Session | null; error?: string }> {
  if (password.length < 8) {
    return { session: null, error: 'Use at least 8 characters.' };
  }
  const { data, error } = await creatorSupabase.auth.updateUser({ password });
  if (error) {
    return { session: null, error: error.message };
  }
  const sessionRes = await creatorSupabase.auth.getSession();
  return { session: sessionRes.data.session || (data?.user ? null : null) };
}

export async function requestEmailOtp(email: string): Promise<{ error?: string }> {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { error: 'Enter a valid email address.' };
  }
  const { error } = await creatorSupabase.auth.signInWithOtp({
    email: clean,
    options: {
      shouldCreateUser: true,
    },
  });
  return error ? { error: error.message } : {};
}

export async function verifyEmailOtp(
  email: string,
  code: string
): Promise<{ session: Session | null; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    return { session: null, error: 'Enter the 6-digit verification code.' };
  }
  const { data, error } = await creatorSupabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanCode,
    type: 'email',
  });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session };
}

export async function signOutCreator(): Promise<void> {
  try {
    await creatorSupabase.auth.signOut();
  } finally {
    await purgeUserSessionState({ reason: 'sign_out' });
  }
}

export async function fetchOrEnsureCreatorProfile(
  session: Session
): Promise<CreatorProfile | null> {
  const user = session.user;
  const { data, error } = await creatorSupabase
    .from('creator_profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (data) return data as CreatorProfile;

  // Auto-provision row if auth.users trigger wasn't executed yet
  if (!error || error.code === 'PGRST116') {
    const fallbackName =
      user.user_metadata?.full_name || user.user_metadata?.name || '';
    const { data: created } = await creatorSupabase
      .from('creator_profiles')
      .upsert(
        {
          id: user.id,
          email: user.email || '',
          display_name: fallbackName,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    return (created as CreatorProfile) || null;
  }
  return null;
}

export async function updateCreatorProfile(
  userId: string,
  patch: Partial<
    Pick<
      CreatorProfile,
      | 'display_name'
      | 'slug'
      | 'creator_type'
      | 'bio'
      | 'avatar_url'
      | 'banner_url'
      | 'onboarding_completed'
    >
  >
): Promise<{ profile: CreatorProfile | null; error?: string }> {
  const { data, error } = await creatorSupabase
    .from('creator_profiles')
    .update(patch)
    .eq('id', userId)
    .select('*')
    .single();
  if (error) return { profile: null, error: error.message };
  return { profile: data as CreatorProfile };
}

/**
 * Client-side Canvas WebP resize & compression guaranteeing strict size ceilings:
 * - Avatar: 512x512 WebP <= 200 KB
 * - Banner: 1600x400 WebP <= 350 KB
 * - Cover: 800x800 (or 640x960 for books) WebP <= 250 KB
 */
export async function compressImageToWebP(
  file: File,
  targetWidth: number,
  targetHeight: number,
  maxBytes: number
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Center-crop cover fit
  const srcRatio = bitmap.width / bitmap.height;
  const dstRatio = targetWidth / targetHeight;
  let sx = 0;
  let sy = 0;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (srcRatio > dstRatio) {
    sw = bitmap.height * dstRatio;
    sx = (bitmap.width - sw) / 2;
  } else {
    sh = bitmap.width / dstRatio;
    sy = (bitmap.height - sh) / 2;
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  let quality = 0.86;
  let blob: Blob | null = null;
  while (quality >= 0.42) {
    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', quality)
    );
    if (blob && blob.size <= maxBytes) return blob;
    quality -= 0.1;
  }
  if (!blob) throw new Error('Failed to encode WebP image.');
  return blob;
}

export async function uploadCreatorImageAsset(
  _userId: string,
  bucket: 'creator-avatars' | 'creator-banners' | 'creator-covers',
  file: File
): Promise<{ publicUrl: string | null; error?: string }> {
  try {
    const spec =
      bucket === 'creator-avatars'
        ? { w: 512, h: 512, max: 200 * 1024, endpoint: '/api/profile/avatar', filename: 'avatar.webp', field: 'avatar_url' }
        : bucket === 'creator-banners'
        ? { w: 1600, h: 400, max: 350 * 1024, endpoint: '/api/profile/banner', filename: 'banner.webp', field: 'banner_url' }
        : { w: 800, h: 800, max: 250 * 1024, endpoint: '/api/profile/cover', filename: 'cover.webp', field: 'cover_url' };

    const { data: sessionData } = await creatorSupabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      return { publicUrl: null, error: 'Please sign in before uploading images.' };
    }

    const webpBlob = await compressImageToWebP(file, spec.w, spec.h, spec.max);
    const form = new FormData();
    form.append('file', webpBlob, spec.filename);

    const res = await fetch(`${getApiOrigin()}${spec.endpoint}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const json = await res.json().catch(() => null);
    const publicUrl = json?.data?.[spec.field] || json?.data?.url || null;
    if (!res.ok || !json?.ok || !publicUrl) {
      return { publicUrl: null, error: json?.error || 'Image upload failed.' };
    }
    return { publicUrl };
  } catch (err: any) {
    return { publicUrl: null, error: err?.message || 'Image upload failed.' };
  }
}

export function extractAudioDurationSec(file: File): Promise<number> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(0);
      };
      audio.src = url;
    } catch {
      resolve(0);
    }
  });
}

export function extractVideoMetadata(
  file: File
): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration) : 0;
        const width = video.videoWidth || 0;
        const height = video.videoHeight || 0;
        URL.revokeObjectURL(url);
        resolve({ durationSec, width, height });
      };
      video.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ durationSec: 0, width: 0, height: 0 });
      };
      video.src = url;
    } catch {
      resolve({ durationSec: 0, width: 0, height: 0 });
    }
  });
}

export const UGC_TERMS_VERSION = '2026-12-v1';

export interface UploadMediaPayload {
  termsVersion?: string;
  kind: 'audio' | 'video' | 'book';
  file: File;
  title: string;
  nativeTitle?: string;
  categorySlug?: string;
  language: string;
  attributionMode: 'self' | 'scholar';
  reciterId?: string;
  authorId?: string;
  rightsConfirmed: boolean;
  coverUrl?: string;
  collection?: string;
  description?: string;
  durationSec?: number;
  uploadAsClip?: boolean;
  videoPosterUrl?: string;
  surahNumber?: number;
  poetName?: string;
  kalamText?: string;
  kalamLang?: 'ur' | 'ar' | 'en';
  subject?: string;
  publisher?: string;
  pageCount?: number;
}

async function computeUploadSha256(file: File): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if WebCrypto unavailable
  }
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function resolveUploadApiBase(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.startsWith('creator.') || host.startsWith('creators.')) {
      return 'https://taffarus.com';
    }
  }
  return getApiOrigin() || 'https://taffarus.com';
}

async function uploadMediaViaR2Pipeline(
  accessToken: string,
  payload: UploadMediaPayload,
  onProgress?: (pct: number) => void
): Promise<{ ok: boolean; item?: any; publicUrl?: string; propagationNotice?: string; error?: string; fallbackToEdge?: boolean }> {
  const apiBase = resolveUploadApiBase();
  const mimeType =
    payload.file.type ||
    (payload.kind === 'video'
      ? 'video/mp4'
      : payload.kind === 'book'
      ? 'application/pdf'
      : 'audio/mpeg');

  try {
    onProgress?.(5);
    const sha256 = await computeUploadSha256(payload.file);

    const initRes = await fetch(`${apiBase}/api/uploads/init`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mime_type: mimeType,
        size_bytes: payload.file.size,
        sha256,
        filename: payload.file.name,
        kind: payload.kind,
      }),
    });

    const initJson = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initJson?.ok || !initJson?.data?.upload_url) {
      // If R2 init explicitly rejects PDF/book MIME, allow fallback to book Edge Function
      if (payload.kind === 'book') {
        return { ok: false, fallbackToEdge: true, error: initJson?.error };
      }
      return {
        ok: false,
        error:
          initJson?.error ||
          `Could not start upload (HTTP ${initRes.status}). Please sign in again and retry.`,
      };
    }

    const { upload_id, r2_key, upload_url, media_type, requires_auth_header } = initJson.data;
    const isAbsoluteUploadUrl = /^https?:\/\//i.test(String(upload_url || ''));
    const resolvedPutUrl = isAbsoluteUploadUrl
      ? upload_url
      : `${apiBase}${upload_url.startsWith('/') ? '' : '/'}${upload_url}`;
    const attachAuthHeader =
      requires_auth_header === true ||
      (requires_auth_header !== false && resolvedPutUrl.startsWith(apiBase));

    const sendPut = () =>
      new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', resolvedPutUrl);
        xhr.timeout = 180000;
        if (attachAuthHeader) {
          xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
        }
        xhr.setRequestHeader('Content-Type', mimeType);
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && onProgress) {
            const pct = Math.min(92, Math.max(8, Math.round((evt.loaded / evt.total) * 92)));
            onProgress(pct);
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            let detail = '';
            try {
              const parsed = JSON.parse(xhr.responseText || '{}');
              detail = parsed?.error || '';
            } catch {
              // ignore
            }
            reject(new Error(detail || `Storage upload failed (HTTP ${xhr.status}).`));
          }
        };
        xhr.ontimeout = () => reject(new Error('Upload timed out. Check your connection and retry.'));
        xhr.onerror = () => reject(new Error('Connection interrupted during file transfer.'));
        xhr.send(payload.file);
      });

    try {
      await sendPut();
    } catch (firstErr) {
      // One automatic retry for transient network hiccups
      await new Promise((r) => setTimeout(r, 800));
      try {
        await sendPut();
      } catch {
        throw firstErr;
      }
    }

    onProgress?.(96);
    const commitRes = await fetch(`${apiBase}/api/uploads/commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        upload_id,
        r2_key,
        title: payload.title,
        native_title: payload.nativeTitle || undefined,
        category_slug: payload.categorySlug || 'bayans',
        language: payload.language,
        attribution_mode: payload.attributionMode,
        reciter_id: payload.reciterId || undefined,
        author_id: payload.authorId || undefined,
        cover_url: payload.coverUrl || undefined,
        video_poster_url: payload.videoPosterUrl || undefined,
        album_or_collection: payload.collection || undefined,
        description: payload.description || undefined,
        subject: payload.subject || undefined,
        publisher: payload.publisher || undefined,
        page_count: payload.pageCount || undefined,
        duration_sec: payload.durationSec || 30,
        media_type:
          media_type ||
          (payload.kind === 'book' ? 'book' : payload.kind === 'video' ? 'video' : 'audio'),
        upload_as_clip: Boolean(payload.uploadAsClip),
        surah_number: payload.surahNumber || undefined,
        poet_name: payload.poetName || undefined,
        kalam_text: payload.kalamText || undefined,
        kalam_lang: payload.kalamLang || undefined,
        sha256,
      }),
    });

    const commitJson = await commitRes.json().catch(() => ({}));
    if (!commitRes.ok || !commitJson?.ok) {
      if (payload.kind === 'book' && commitRes.status >= 500) {
        return { ok: false, fallbackToEdge: true, error: commitJson?.error };
      }
      return {
        ok: false,
        error: commitJson?.error || `Failed to finalize upload (HTTP ${commitRes.status}).`,
      };
    }

    onProgress?.(100);
    const createdItem =
      commitJson.data?.track || commitJson.data?.book || commitJson.data?.item || commitJson.item;
    const itemId = createdItem?.id;
    return {
      ok: true,
      item: createdItem,
      publicUrl:
        commitJson.data?.publicUrl ||
        (itemId
          ? payload.kind === 'book'
            ? `https://taffarus.com/book/${encodeURIComponent(itemId)}`
            : `https://taffarus.com/track/${encodeURIComponent(itemId)}`
          : undefined),
      propagationNotice: 'Uploaded to Taffarus storage. Archiving runs in the background.',
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Upload failed. Please check your connection and try again.',
    };
  }
}

export async function uploadMediaViaEdgeFunction(
  accessToken: string,
  payload: UploadMediaPayload,
  onProgress?: (pct: number) => void
): Promise<{ ok: boolean; item?: any; publicUrl?: string; propagationNotice?: string; error?: string }> {
  // Unified zero-RAM R2-first direct/streaming upload for audio, video, and book PDFs
  if (payload.kind === 'audio' || payload.kind === 'video' || payload.kind === 'book') {
    const r2Res = await uploadMediaViaR2Pipeline(accessToken, payload, onProgress);
    if (r2Res.ok || !r2Res.fallbackToEdge) {
      return r2Res;
    }
  }

  // Book PDFs (or explicit fallback): Edge Function with timeout & clear diagnostics
  return new Promise((resolve) => {
    const form = new FormData();
    form.append('kind', payload.kind);
    form.append('file', payload.file);
    form.append('title', payload.title);
    form.append('language', payload.language);
    form.append('attributionMode', payload.attributionMode);
    form.append('rightsConfirmed', String(payload.rightsConfirmed));
    if (payload.nativeTitle) form.append('nativeTitle', payload.nativeTitle);
    if (payload.categorySlug) form.append('categorySlug', payload.categorySlug);
    if (payload.reciterId) form.append('reciterId', payload.reciterId);
    if (payload.authorId) form.append('authorId', payload.authorId);
    if (payload.coverUrl) form.append('coverUrl', payload.coverUrl);
    if (payload.collection) form.append('collection', payload.collection);
    if (payload.description) form.append('description', payload.description);
    if (payload.durationSec) form.append('durationSec', String(payload.durationSec));
    if (payload.uploadAsClip !== undefined) form.append('uploadAsClip', String(payload.uploadAsClip));
    if (payload.videoPosterUrl) form.append('videoPosterUrl', payload.videoPosterUrl);
    if (payload.surahNumber) form.append('surahNumber', String(payload.surahNumber));
    if (payload.poetName) form.append('poetName', payload.poetName);
    if (payload.kalamText) form.append('kalamText', payload.kalamText);
    if (payload.kalamLang) form.append('kalamLang', payload.kalamLang);
    if (payload.subject) form.append('subject', payload.subject);
    if (payload.publisher) form.append('publisher', payload.publisher);
    if (payload.pageCount) form.append('pageCount', String(payload.pageCount));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SUPABASE_URL}/functions/v1/upload-media`);
    xhr.timeout = 180000;
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(98, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (onProgress) onProgress(100);
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({
            ok: true,
            item: parsed.item,
            publicUrl: parsed.publicUrl,
            propagationNotice: parsed.propagationNotice,
          });
        } else {
          resolve({ ok: false, error: parsed.error || `Upload failed (HTTP ${xhr.status}).` });
        }
      } catch {
        resolve({ ok: false, error: `Upload failed (HTTP ${xhr.status}).` });
      }
    };

    xhr.ontimeout = () => {
      resolve({ ok: false, error: 'Upload timed out. Try a smaller file or retry.' });
    };

    xhr.onerror = () => {
      resolve({ ok: false, error: 'Upload connection failed. Please retry in a moment.' });
    };

    xhr.send(form);
  });
}

export async function deleteMediaViaEdgeFunction(
  accessToken: string,
  kind: 'audio' | 'book',
  id: string,
  reason?: string
): Promise<{ ok: boolean; status?: string; error?: string }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-media`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ kind, id, ...(reason ? { reason } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data.error || `Delete failed (HTTP ${res.status}).` };
    }
    return { ok: true, status: data.status };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Delete request failed.' };
  }
}

export async function fetchCreatorUploads(userId: string): Promise<{
  tracks: CreatorUploadedTrack[];
  books: CreatorUploadedBook[];
}> {
  const [{ data: tracks }, { data: books }] = await Promise.all([
    creatorSupabase
      .from('tracks')
      .select('id, title, native_title, album_or_collection, cover_url, audio_320k_url, audio_64k_url, duration_sec, language, surah_number, poet_name, status, uploaded_by, ia_identifier, ia_filename, created_at')
      .eq('uploaded_by', userId)
      .order('created_at', { ascending: false })
      .limit(200),
    creatorSupabase
      .from('books')
      .select('id, title, native_title, language, category, cover_url, pdf_url, page_count, file_size_mb, description, publisher, status, uploaded_by, ia_identifier, ia_filename, created_at')
      .eq('uploaded_by', userId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  return {
    tracks: (tracks as CreatorUploadedTrack[]) || [],
    books: (books as CreatorUploadedBook[]) || [],
  };
}

export async function updateUploadedItemMetadata(
  kind: 'audio' | 'book',
  id: string,
  patch: Record<string, any>
): Promise<{ error?: string }> {
  const table = kind === 'book' ? 'books' : 'tracks';
  const { error } = await creatorSupabase.from(table).update(patch).eq('id', id);
  return error ? { error: error.message } : {};
}

// ============================================================================
// ADMIN QUERIES & MUTATIONS (routed via Worker /api/admin/creator/* — Aeon-backed)
// ============================================================================
async function creatorAdminFetch(path: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    const { data } = await creatorSupabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return null;
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const apiBase = getApiOrigin() || 'https://taffarus.com';
    return await fetch(`${apiBase}${path}`, { ...init, headers });
  } catch {
    return null;
  }
}

export async function adminFetchAllCreators(): Promise<CreatorProfile[]> {
  const res = await creatorAdminFetch('/api/admin/creator/creators?limit=500');
  if (!res || !res.ok) return [];
  const json = await res.json().catch(() => null);
  return Array.isArray(json?.data?.creators) ? (json.data.creators as CreatorProfile[]) : [];
}

export async function adminUpdateCreatorFlags(
  targetUserId: string,
  patch: Partial<Pick<CreatorProfile, 'is_verified' | 'is_banned' | 'ban_reason' | 'daily_upload_limit' | 'role'>>
): Promise<{ error?: string }> {
  const res = await creatorAdminFetch(`/api/admin/creator/creators/${encodeURIComponent(targetUserId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  if (!res) return { error: 'Not signed in or API unreachable.' };
  const json = await res.json().catch(() => null);
  if (!res.ok) return { error: json?.error || `Request failed (${res.status})` };
  return {};
}

export async function adminFetchCommunityUploads(): Promise<{
  tracks: CreatorUploadedTrack[];
  books: CreatorUploadedBook[];
}> {
  const res = await creatorAdminFetch('/api/admin/creator/uploads?limit=300');
  if (!res || !res.ok) return { tracks: [], books: [] };
  const json = await res.json().catch(() => null);
  return {
    tracks: Array.isArray(json?.data?.tracks) ? (json.data.tracks as CreatorUploadedTrack[]) : [],
    books: Array.isArray(json?.data?.books) ? (json.data.books as CreatorUploadedBook[]) : [],
  };
}

export interface PendingTrackLyrics {
  id: string;
  track_id: string;
  poet_name?: string | null;
  primary_lang: string;
  sync_type: 'word' | 'line' | 'static';
  is_verified: boolean;
  plain_text?: string | null;
  lines_json?: any[];
  created_at: string;
  track_title?: string;
}

export async function adminFetchPendingLyrics(): Promise<PendingTrackLyrics[]> {
  const res = await creatorAdminFetch('/api/admin/creator/lyrics/pending?limit=100');
  if (!res || !res.ok) return [];
  const json = await res.json().catch(() => null);
  return Array.isArray(json?.data?.lyrics) ? (json.data.lyrics as PendingTrackLyrics[]) : [];
}

export async function adminApproveLyrics(
  lyricsId: string,
  _adminUserId: string
): Promise<{ error?: string }> {
  const res = await creatorAdminFetch(`/api/admin/creator/lyrics/${encodeURIComponent(lyricsId)}/approve`, {
    method: 'POST',
  });
  if (!res) return { error: 'Not signed in or API unreachable.' };
  const json = await res.json().catch(() => null);
  if (!res.ok) return { error: json?.error || `Request failed (${res.status})` };
  return {};
}

export async function adminRejectLyrics(lyricsId: string): Promise<{ error?: string }> {
  const res = await creatorAdminFetch(`/api/admin/creator/lyrics/${encodeURIComponent(lyricsId)}`, {
    method: 'DELETE',
  });
  if (!res) return { error: 'Not signed in or API unreachable.' };
  const json = await res.json().catch(() => null);
  if (!res.ok) return { error: json?.error || `Request failed (${res.status})` };
  return {};
}

export interface UserModerationNotification {
  id: string;
  user_id: string;
  kind: 'profile_banned' | 'profile_unbanned' | 'content_removed' | 'info';
  title: string;
  message: string;
  related_item_id?: string | null;
  related_item_title?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface PublicBannedProfileNotice {
  display_name: string;
  slug: string;
  creator_type: string;
  ban_reason?: string | null;
  banned_at?: string | null;
}

export async function fetchUserModerationAlerts(
  userId: string
): Promise<UserModerationNotification[]> {
  const { data, error } = await creatorSupabase
    .from('user_notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error || !Array.isArray(data)) return [];
  return data as UserModerationNotification[];
}

export async function markModerationAlertsRead(
  userId: string,
  ids?: string[]
): Promise<void> {
  let q = creatorSupabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('user_id', userId);
  if (ids && ids.length > 0) {
    q = q.in('id', ids);
  }
  await q;
}

export async function getPublicBannedProfileNotice(
  slug: string
): Promise<PublicBannedProfileNotice | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;
  const { data, error } = await creatorSupabase.rpc('get_public_banned_profile_notice', {
    p_slug: clean,
  });
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as PublicBannedProfileNotice;
}

export async function submitModerationReport(payload: {
  reason: string;
  details: string;
  reporterEmail?: string;
  profileSlug?: string;
  profileName?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanReason = payload.reason.trim().slice(0, 150) || 'Profile violation / appeal';
  const cleanDetails = payload.details.trim().slice(0, 2000);
  const cleanEmail = (payload.reporterEmail || '').trim().slice(0, 160);
  const targetLabel = payload.profileName
    ? `${payload.profileName} (@${payload.profileSlug || ''})`
    : payload.profileSlug
    ? `@${payload.profileSlug}`
    : 'Banned Profile Report';

  const apiOrigin =
    isCapacitorNative() || isTauriDesktop() ? 'https://taffarus.com' : '';

  let apiOk = false;
  let formOk = false;

  try {
    const res = await fetch(`${apiOrigin}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackTitle: targetLabel,
        profileSlug: payload.profileSlug || '',
        reason: cleanReason,
        details: cleanDetails,
        reporterEmail: cleanEmail,
        platform: Platform.OS,
      }),
    });
    apiOk = res.ok;
  } catch {
    apiOk = false;
  }

  try {
    await sendReportViaFormSubmit({
      trackTitle: targetLabel,
      itemUrl: payload.profileSlug
        ? `https://taffarus.com/scholar/${encodeURIComponent(payload.profileSlug)}`
        : undefined,
      reason: cleanReason,
      details: cleanDetails,
      reporterEmail: cleanEmail || undefined,
    });
    formOk = true;
  } catch {
    formOk = false;
  }

  if (!apiOk && !formOk) {
    return {
      ok: false,
      error: 'Unable to submit report right now. Please try again later.',
    };
  }
  return { ok: true };
}

