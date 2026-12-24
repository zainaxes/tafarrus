import React, { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import Ionicons from '@expo/vector-icons/Ionicons';
import { UGC_TERMS_VERSION, creatorSupabase } from '../services/creatorService';
import { invalidateCatalogCache } from '../services/catalogService';
import { useOptionalLawaih } from '../context/LawaihContext';
import { signInWithGooglePlatform } from '../platform/authAdapter';
import { getApiOrigin } from '../platform/detect';
import { LAWAIH_TOKENS } from '../theme/tokens';
import {
  CLIP_MAX_DURATION_SEC,
  UPLOAD_FORMAT_SUMMARY,
  UPLOAD_INPUT_ACCEPT,
  validateMediaDurationSec,
  validateMediaUploadFile,
} from '../constants/uploadSpec';

interface UploadPageProps {
  onNavigate: (path: string) => void;
}

const UPLOAD_DRAFT_STORAGE_KEY = 'taffarus_upload_draft_v1';

interface UploadDraftState {
  title: string;
  categorySlug: string;
  lastFileName?: string;
  lastFileSize?: number;
}

function readUploadDraft(): UploadDraftState | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(UPLOAD_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      categorySlug: typeof parsed.categorySlug === 'string' ? parsed.categorySlug : 'naat',
      lastFileName: typeof parsed.lastFileName === 'string' ? parsed.lastFileName : undefined,
      lastFileSize: typeof parsed.lastFileSize === 'number' ? parsed.lastFileSize : undefined,
    };
  } catch {
    return null;
  }
}

function writeUploadDraft(draft: UploadDraftState | null): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!draft) {
      window.sessionStorage.removeItem(UPLOAD_DRAFT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(UPLOAD_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    }
  } catch {
    // ignore storage limits
  }
}

const CATEGORIES = [
  { slug: 'quran', label: 'Quran Tilawat' },
  { slug: 'naat', label: 'Naat Sharif' },
  { slug: 'bayans', label: 'Bayans & Lectures' },
  { slug: 'dua', label: 'Dua & Azkar' },
  { slug: 'nasheeds', label: 'Nasheeds' },
];

async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function probeMediaDuration(file: File, isVideo: boolean): Promise<number> {
  if (typeof document === 'undefined') return 30;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number>((resolve) => {
      const el = document.createElement(isVideo ? 'video' : 'audio');
      el.preload = 'metadata';
      const timer = window.setTimeout(() => resolve(0), 5000);
      el.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const d = Number(el.duration || 0);
        resolve(Number.isFinite(d) && d > 0 ? Math.round(d) : 0);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        resolve(0);
      };
      el.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const UploadPage: React.FC<UploadPageProps> = ({ onNavigate }) => {
  const lawaih = useOptionalLawaih();
  const initialDraft = readUploadDraft();
  const [session, setSession] = useState<Session | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>('');
  const [isVideo, setIsVideo] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [title, setTitle] = useState(initialDraft?.title || '');
  const [categorySlug, setCategorySlug] = useState(initialDraft?.categorySlug || 'naat');
  const [draftNotice, setDraftNotice] = useState<string | null>(
    initialDraft?.lastFileName
      ? `Draft restored: "${initialDraft.title || initialDraft.lastFileName}". Re-select "${initialDraft.lastFileName}" to resume upload.`
      : null
  );
  const [rejectedBookHint, setRejectedBookHint] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [committedTrack, setCommittedTrack] = useState<{
    id: string;
    moderation_status: string;
    moderation_reason: string | null;
  } | null>(null);

  useEffect(() => {
    creatorSupabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = creatorSupabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!committedTrack?.id || committedTrack.moderation_status !== 'scanning') return;
    const channel = creatorSupabase
      .channel(`upload-scan-${committedTrack.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tracks',
          filter: `id=eq.${committedTrack.id}`,
        },
        (payload) => {
          const next = payload.new as {
            id: string;
            moderation_status: string;
            moderation_reason: string | null;
          };
          if (next?.id) setCommittedTrack(next);
        }
      )
      .subscribe();

    const timer = window.setInterval(async () => {
      const { data } = await creatorSupabase
        .from('tracks')
        .select('id,moderation_status,moderation_reason')
        .eq('id', committedTrack.id)
        .maybeSingle();
      if (data) setCommittedTrack(data);
    }, 4500);

    return () => {
      creatorSupabase.removeChannel(channel);
      window.clearInterval(timer);
    };
  }, [committedTrack]);

  useEffect(() => {
    if (!title.trim() && !file && categorySlug === 'naat') return;
    writeUploadDraft({
      title,
      categorySlug,
      lastFileName: file?.name,
      lastFileSize: file?.size,
    });
  }, [title, categorySlug, file]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setErrorMsg(null);
    setRejectedBookHint(false);
    setCommittedTrack(null);
    setDraftNotice(null);

    const validation = validateMediaUploadFile(picked);
    if (!validation.ok) {
      setFile(null);
      setResolvedMime('');
      setIsVideo(false);
      setDurationSec(0);
      setErrorMsg(validation.message);
      setRejectedBookHint(validation.reason === 'book');
      return;
    }

    const nextTitle = title.trim()
      ? title
      : picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120);
    if (!title.trim()) setTitle(nextTitle);

    const dur = await probeMediaDuration(picked, validation.isVideo);
    const durError = validateMediaDurationSec(dur);
    if (durError) {
      setFile(null);
      setResolvedMime('');
      setIsVideo(false);
      setDurationSec(0);
      setErrorMsg(durError);
      return;
    }

    setFile(picked);
    setResolvedMime(validation.mimeType);
    setIsVideo(validation.isVideo);
    setDurationSec(dur);
  };

  const runUpload = async () => {
    if (!session || !file) return;
    if (!rightsConfirmed) {
      setErrorMsg('You must confirm publishing rights and accept the Terms of Use before uploading.');
      return;
    }
    setErrorMsg(null);
    setRejectedBookHint(false);
    setUploading(true);
    setProgress(2);

    try {
      const validation = validateMediaUploadFile(file);
      if (!validation.ok) {
        throw new Error(validation.message);
      }
      const durErr = validateMediaDurationSec(durationSec);
      if (durErr) {
        throw new Error(durErr);
      }

      const sha256 = await computeFileSha256(file);
      const mimeType = resolvedMime || validation.mimeType;

      const apiOrigin = getApiOrigin();
      const initRes = await fetch(`${apiOrigin}/api/uploads/init`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mime_type: mimeType,
          size_bytes: file.size,
          filename: file.name,
          sha256,
          rightsConfirmed: true,
          termsVersion: UGC_TERMS_VERSION,
        }),
      });
      const initJson = await initRes.json().catch(() => null);
      if (initRes.status === 401) {
        throw new Error('Your session expired. Sign in again to submit — your draft stays saved.');
      }
      if (!initRes.ok || !initJson?.ok) {
        throw new Error(initJson?.error || 'Could not initialize upload');
      }

      const { upload_id, r2_key, upload_url, media_type, requires_auth_header } = initJson.data;
      const isAbsoluteUploadUrl = /^https?:\/\//i.test(String(upload_url || ''));
      const resolvedUploadUrl = isAbsoluteUploadUrl ? upload_url : `${apiOrigin}${upload_url}`;
      const attachAuthHeader =
        requires_auth_header === true ||
        (requires_auth_header !== false && !isAbsoluteUploadUrl);

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', resolvedUploadUrl);
        if (attachAuthHeader) {
          xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
        }
        xhr.setRequestHeader('Content-Type', mimeType);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setProgress(Math.min(95, Math.max(5, Math.round((ev.loaded / ev.total) * 95))));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else if (xhr.status === 401) {
            reject(new Error('Your session expired during upload. Sign in again and retry — your draft stays saved.'));
          } else {
            let detail = '';
            try {
              const parsed = JSON.parse(xhr.responseText || '{}');
              detail = parsed?.error || '';
            } catch {}
            reject(new Error(detail || `Upload failed (HTTP ${xhr.status}). Check your connection and retry.`));
          }
        };
        xhr.onerror = () => reject(new Error('Network transfer interrupted. Your metadata is preserved — retry when ready.'));
        xhr.send(file);
      });

      setProgress(98);
      const commitRes = await fetch(`${apiOrigin}/api/uploads/commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          upload_id,
          r2_key,
          title: title.trim(),
          category_slug: categorySlug,
          duration_sec: durationSec,
          media_type,
          sha256,
          rightsConfirmed: true,
          termsVersion: UGC_TERMS_VERSION,
        }),
      });
      const commitJson = await commitRes.json().catch(() => null);
      if (!commitRes.ok || !commitJson?.ok) {
        throw new Error(commitJson?.error || 'Could not commit upload');
      }

      setProgress(100);
      setCommittedTrack(commitJson.data.track);
      writeUploadDraft(null);
      setDraftNotice(null);
      void invalidateCatalogCache()
        .then(() => lawaih?.refreshCatalog?.())
        .catch(() => {});
    } catch (err: any) {
      setErrorMsg(err?.message || 'Upload failed. Your form draft is saved.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runUpload();
  };

  const isShortClip = isVideo && durationSec > 0 && durationSec <= CLIP_MAX_DURATION_SEC;

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        color: LAWAIH_TOKENS.textPrimary,
        padding: '28px 18px 120px',
      }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: LAWAIH_TOKENS.textPrimary }}>
            Upload to Taffarus
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => onNavigate('/creator-guidelines')}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 9999,
                border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                color: LAWAIH_TOKENS.accentPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Creator Guidelines
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 9999,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                color: LAWAIH_TOKENS.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              My Uploads
            </button>
          </div>
        </div>

        {!session ? (
          <div
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              borderRadius: 16,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <p style={{ margin: 0, color: LAWAIH_TOKENS.textSecondary, fontSize: 14 }}>
              Sign in with Google to upload vocals-only audio or short Clips.
            </p>
            <button
              type="button"
              onClick={() => signInWithGooglePlatform(creatorSupabase, `${window.location.origin}/upload`)}
              style={{
                height: 44,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleUploadSubmit}
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              borderRadius: 16,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 12,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                fontSize: 13,
                color: LAWAIH_TOKENS.textSecondary,
              }}
            >
              <span>Submitting a classical PDF book manuscript?</span>
              <button
                type="button"
                data-testid="upload-route-books-btn"
                onClick={() => onNavigate('/creators/upload')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: LAWAIH_TOKENS.accentPrimaryHover,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                Upload books in Creator Portal
              </button>
            </div>

            {draftNotice ? (
              <div
                data-testid="upload-draft-banner"
                role="status"
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  fontSize: 13,
                  color: LAWAIH_TOKENS.textPrimary,
                }}
              >
                {draftNotice}
              </div>
            ) : null}

            <label
              style={{
                border: `1px dashed ${LAWAIH_TOKENS.borderStrong}`,
                borderRadius: 16,
                padding: 24,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                textAlign: 'center',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Ionicons aria-hidden={true} name="cloud-upload-outline" size={28} color={LAWAIH_TOKENS.accentPrimary} />
              <span style={{ fontSize: 14, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                {file ? file.name : 'Choose Audio or Video'}
              </span>
              <span style={{ fontSize: 12, color: LAWAIH_TOKENS.textSecondary }}>
                {UPLOAD_FORMAT_SUMMARY}
              </span>
              <input
                data-testid="upload-file-input"
                type="file"
                accept={UPLOAD_INPUT_ACCEPT}
                onChange={handleFileSelected}
                style={{ display: 'none' }}
              />
            </label>

            {isShortClip ? (
              <div
                style={{
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  color: LAWAIH_TOKENS.accentPrimary,
                  borderRadius: 12,
                  padding: '10px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Short video (≤45s) · Eligible for Clips after review
              </div>
            ) : null}

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
              <span>Title</span>
              <input
                aria-label="Title"
                type="text"
                placeholder="e.g., Surah Al-Mulk or Naat"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                style={{
                  height: 42,
                  borderRadius: 12,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '0 12px',
                  fontSize: 14,
                  fontWeight: 400,
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
              <span>Category</span>
              <select
                aria-label="Category"
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                style={{
                  height: 42,
                  borderRadius: 12,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '0 12px',
                  fontSize: 14,
                  fontWeight: 400,
                }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            {uploading || progress > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ height: 6, borderRadius: 9999, backgroundColor: LAWAIH_TOKENS.bgSurface, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${progress}%`,
                      height: '100%',
                      backgroundColor: LAWAIH_TOKENS.accentPrimary,
                      transition: 'width 180ms ease',
                    }}
                  />
                </div>
                <span style={{ fontSize: 12, color: LAWAIH_TOKENS.textSecondary }}>{progress}% uploaded</span>
              </div>
            ) : null}

            {errorMsg ? (
              <div
                role="alert"
                data-testid="upload-error-banner"
                style={{
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  color: LAWAIH_TOKENS.stateDanger,
                  padding: '12px 14px',
                  borderRadius: 12,
                  fontSize: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span>{errorMsg}</span>
                {rejectedBookHint ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('/creators/upload')}
                    style={{
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: `1px solid ${LAWAIH_TOKENS.stateDanger}`,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.stateDanger,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Open book upload
                  </button>
                ) : file ? (
                  <button
                    type="button"
                    data-testid="upload-retry-button"
                    onClick={runUpload}
                    disabled={uploading}
                    style={{
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: `1px solid ${LAWAIH_TOKENS.stateDanger}`,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.stateDanger,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Retry upload
                  </button>
                ) : null}
              </div>
            ) : null}

            {committedTrack ? (
              <div
                role="status"
                style={{
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  borderRadius: 12,
                  padding: 16,
                  fontSize: 14,
                  color: LAWAIH_TOKENS.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  {committedTrack.moderation_status === 'published'
                    ? 'Live on Taffarus'
                    : committedTrack.moderation_status === 'rejected'
                    ? `Rejected: ${committedTrack.moderation_reason || 'Policy check failed'}`
                    : 'Submitted for moderation review…'}
                </span>
                {committedTrack.moderation_status === 'published' && committedTrack.id ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(`/track/${encodeURIComponent(committedTrack.id)}`)}
                    style={{
                      height: 34,
                      padding: '0 14px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.accentPrimary,
                      color: LAWAIH_TOKENS.accentOnPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Listen now
                  </button>
                ) : null}
              </div>
            ) : null}

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 13,
                lineHeight: 1.5,
                color: LAWAIH_TOKENS.textSecondary,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                data-testid="upload-terms-checkbox"
                checked={rightsConfirmed}
                onChange={(e) => {
                  setRightsConfirmed(e.target.checked);
                  if (e.target.checked && errorMsg?.includes('Terms of Use')) {
                    setErrorMsg(null);
                  }
                }}
                style={{
                  marginTop: 3,
                  width: 16,
                  height: 16,
                  accentColor: LAWAIH_TOKENS.accentPrimary,
                  flexShrink: 0,
                  cursor: 'pointer',
                }}
              />
              <span>
                I confirm that I own or have permission to upload this content, it contains{' '}
                <strong style={{ color: LAWAIH_TOKENS.textPrimary }}>no musical instruments or unlawful material</strong>, and I agree to the Taffarus{' '}
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/terms');
                  }}
                  style={{ color: LAWAIH_TOKENS.accentPrimary, textDecoration: 'underline' }}
                >
                  Terms of Use
                </a>{' '}
                and{' '}
                <a
                  href="/dmca"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/dmca');
                  }}
                  style={{ color: LAWAIH_TOKENS.accentPrimary, textDecoration: 'underline' }}
                >
                  Copyright/DMCA Policy
                </a>
                .
              </span>
            </label>

            <div style={{ fontSize: 12, color: LAWAIH_TOKENS.textSecondary }}>
              Submissions enter automated &amp; editorial moderation review before appearing publicly.
            </div>

            <button
              type="submit"
              data-testid="upload-submit-button"
              disabled={!file || !title.trim() || !rightsConfirmed || uploading}
              style={{
                height: 44,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: !file || !title.trim() || !rightsConfirmed || uploading ? 'not-allowed' : 'pointer',
                opacity: !file || !title.trim() || !rightsConfirmed || uploading ? 0.5 : 1,
              }}
            >
              {uploading ? 'Uploading…' : 'Submit for review'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
