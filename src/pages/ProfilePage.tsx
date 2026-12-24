import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import Ionicons from '@expo/vector-icons/Ionicons';
import { buildCreatorHref, creatorSupabase, uploadCreatorImageAsset } from '../services/creatorService';
import {
  cancelPendingNativeOAuth,
  signInWithGooglePlatform,
} from '../platform/authAdapter';
import { getApiOrigin } from '../platform/detect';
import { ImageCropModal } from '../components/ImageCropModal';
import { NotificationCenter } from '../components/NotificationCenter';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { TadabburProfileLanguageCard } from '../modules/tadabbur/components/TadabburLanguageSelector';
import { vaultStore } from '../features/vault/VaultStore';
import { purgeUserSessionState } from '../utils/sessionPurge';

interface ProfilePageProps {
  onNavigate: (path: string) => void;
}

interface MyUploadItem {
  id: string;
  title: string;
  category_slug: string;
  cover_url: string | null;
  duration_sec: number;
  media_type: 'audio' | 'video';
  clip_source: 'virtual_extract' | 'native_clip';
  moderation_status: 'scanning' | 'published' | 'rejected' | 'under_review';
  moderation_reason: string | null;
  hot_play_count: number;
  created_at: string;
}

const CATEGORIES = [
  { slug: 'quran', label: 'Quran Tilawat' },
  { slug: 'naat', label: 'Naat Sharif' },
  { slug: 'bayans', label: 'Bayans & Lectures' },
  { slug: 'dua', label: 'Dua & Azkar' },
  { slug: 'nasheeds', label: 'Nasheeds' },
];

async function compressAvatarImage(file: File): Promise<Blob> {
  if (typeof document === 'undefined') return file;
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = imgUrl;
    });
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
    const w = Math.max(1, Math.round((img.width || maxDim) * scale));
    const h = Math.max(1, Math.round((img.height || maxDim) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.86)
    );
    if (blob && blob.size <= 2 * 1024 * 1024) return blob;
    const jpgBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
    );
    return jpgBlob || file;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [waitingGoogle, setWaitingGoogle] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const [activeTab, setActiveTab] = useState<'uploads' | 'profile'>(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'profile') return 'profile';
    }
    return 'uploads';
  });
  const [displayName, setDisplayName] = useState('');
  const [slug, setSlug] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [cropState, setCropState] = useState<{
    target: 'avatar' | 'banner';
    file: File;
  } | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [emailFieldError, setEmailFieldError] = useState<string | null>(null);
  const [passwordFieldError, setPasswordFieldError] = useState<string | null>(null);
  const [resetSending, setResetSending] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const [uploads, setUploads] = useState<MyUploadItem[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(false);
  const [uploadsError, setUploadsError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<MyUploadItem | null>(null);
  const [resubmitMode, setResubmitMode] = useState(false);
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('naat');
  const [openMoreId, setOpenMoreId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MyUploadItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const restoreTriggerFocus = useCallback(() => {
    const el = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (el && typeof el.focus === 'function') {
      window.requestAnimationFrame(() => el.focus());
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    if (deletingAccount) return;
    if (deleteAccountConfirm.trim() !== 'DELETE') {
      setDeleteAccountError('Type DELETE in all caps to confirm permanent deletion.');
      return;
    }
    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      const { data } = await creatorSupabase.auth.getSession().catch(() => ({ data: { session: null } }));
      const token = data?.session?.access_token || session?.access_token;
      if (!token) {
        setDeleteAccountError('Your session has expired. Please sign in again to delete your account.');
        return;
      }
      const apiBase = getApiOrigin() || '';
      const res = await fetch(`${apiBase}/api/v1/account`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setDeleteAccountError(
          body?.error || `Account deletion failed (${res.status}). Please try again or email contact@taffarus.com.`
        );
        return;
      }
      await vaultStore.clearAllLocalForReset().catch(() => {});
      await purgeUserSessionState({ reason: 'sign_out' }).catch(() => {});
      await creatorSupabase.auth.signOut().catch(() => {});
      setSession(null);
      setDeleteAccountOpen(false);
      setDeleteAccountConfirm('');
      onNavigate('/');
    } catch (e: any) {
      setDeleteAccountError(
        e?.message || 'Could not reach the server. Please check your connection and try again.'
      );
    } finally {
      setDeletingAccount(false);
    }
  }, [deleteAccountConfirm, deletingAccount, onNavigate, session]);

  const loadProfileAndUploads = useCallback(async (sess: Session) => {
    const uid = sess.user.id;
    const { data: prof } = await creatorSupabase
      .from('creator_profiles')
      .select('display_name,slug,bio,avatar_url,banner_url')
      .eq('id', uid)
      .maybeSingle();

    if (prof) {
      setDisplayName(prof.display_name || '');
      setSlug(prof.slug || '');
      setBio(prof.bio || '');
      setAvatarUrl(prof.avatar_url || null);
      setBannerUrl(prof.banner_url || null);
    } else {
      const metaName =
        sess.user.user_metadata?.full_name ||
        sess.user.user_metadata?.name ||
        sess.user.email?.split('@')[0] ||
        '';
      setDisplayName(metaName);
      setAvatarUrl(sess.user.user_metadata?.avatar_url || null);
      setBannerUrl(null);
    }

    setLoadingUploads(true);
    setUploadsError(null);
    try {
      const res = await fetch(`${getApiOrigin()}/api/uploads/mine`, {
        headers: { Authorization: `Bearer ${sess.access_token}` },
      });
      if (res.status === 401) {
        setUploadsError('Your session expired. Sign in again to manage uploads.');
        await creatorSupabase.auth.signOut().catch(() => {});
        return;
      }
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data?.items)) {
        setUploads(json.data.items);
      } else {
        setUploadsError(json?.error || `Could not load uploads (HTTP ${res.status}).`);
      }
    } catch {
      setUploadsError('Network error while loading your uploads.');
    } finally {
      setLoadingUploads(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthErr =
      sp.get('error_description') ||
      sp.get('error') ||
      hashParams.get('error_description') ||
      hashParams.get('error');
    if (oauthErr) {
      setAuthError(
        /access_denied|cancel/i.test(oauthErr)
          ? 'Sign-in was cancelled. You can try again below.'
          : oauthErr
      );
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    creatorSupabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setLoadingAuth(false);
      if (data.session) loadProfileAndUploads(data.session);
    });
    const { data: sub } = creatorSupabase.auth.onAuthStateChange((_ev, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setWaitingGoogle(false);
      if (nextSession) loadProfileAndUploads(nextSession);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfileAndUploads]);

  // Live Realtime + polling updates for scanning items
  useEffect(() => {
    if (!session) return;
    const channel = creatorSupabase
      .channel(`profile-uploads-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tracks',
          filter: `uploaded_by=eq.${session.user.id}`,
        },
        () => {
          loadProfileAndUploads(session);
        }
      )
      .subscribe();

    const hasScanning = uploads.some((u) => u.moderation_status === 'scanning');
    const poll = hasScanning
      ? window.setInterval(() => loadProfileAndUploads(session), 6000)
      : null;

    return () => {
      creatorSupabase.removeChannel(channel);
      if (poll) window.clearInterval(poll);
    };
  }, [session, uploads, loadProfileAndUploads]);

  // Live slug availability check
  useEffect(() => {
    if (!session || !slug.trim() || slug.trim().length < 3) {
      setSlugAvailable(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `${getApiOrigin()}/api/profile/handle-check?slug=${encodeURIComponent(slug.trim())}`,
          { headers: { Authorization: `Bearer ${session.access_token}` } }
        );
        const json = await res.json();
        if (json?.ok) setSlugAvailable(Boolean(json.data?.available));
      } catch {
        setSlugAvailable(null);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [slug, session]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    const res = await signInWithGooglePlatform(
      creatorSupabase,
      `${window.location.origin}/profile`,
      { onWaitingChange: setWaitingGoogle }
    );
    if (res.error) setAuthError(res.error);
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetNotice(null);
    const cleanedEmail = emailInput.trim();
    let hasErr = false;
    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setEmailFieldError('Enter a valid email address.');
      hasErr = true;
    } else {
      setEmailFieldError(null);
    }
    if (!passwordInput) {
      setPasswordFieldError('Enter your password.');
      hasErr = true;
    } else {
      setPasswordFieldError(null);
    }
    if (hasErr) return;

    const { error } = await creatorSupabase.auth.signInWithPassword({
      email: cleanedEmail,
      password: passwordInput,
    });
    if (error) setAuthError(error.message);
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setResetNotice(null);
    const cleanedEmail = emailInput.trim();
    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setEmailFieldError('Enter your account email first to send a recovery link.');
      return;
    }
    setEmailFieldError(null);
    setResetSending(true);
    try {
      const { error } = await creatorSupabase.auth.resetPasswordForEmail(cleanedEmail, {
        redirectTo: `${window.location.origin}/profile`,
      });
      if (error) {
        setAuthError(error.message);
      } else {
        setResetNotice(`Password recovery link sent to ${cleanedEmail}. Check your inbox.`);
      }
    } finally {
      setResetSending(false);
    }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !session) return;
    setCropState({ target: 'avatar', file });
  };

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !session) return;
    setCropState({ target: 'banner', file });
  };

  const handleCropConfirmed = async (croppedFile: File) => {
    const activeCrop = cropState;
    setCropState(null);
    if (!activeCrop || !session) return;

    if (activeCrop.target === 'avatar') {
      setUploadingAvatar(true);
      try {
        const compressed = await compressAvatarImage(croppedFile);
        const form = new FormData();
        form.append('file', compressed, 'avatar.webp');
        const res = await fetch(`${getApiOrigin()}/api/profile/avatar`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: form,
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok && json.data?.avatar_url) {
          setAvatarUrl(json.data.avatar_url);
          showToast('Profile photo updated');
        } else {
          // Fallback to direct Supabase storage bucket upload
          const fallback = await uploadCreatorImageAsset(
            session.user.id,
            'creator-avatars',
            croppedFile
          );
          if (fallback.publicUrl) {
            await creatorSupabase
              .from('creator_profiles')
              .update({ avatar_url: fallback.publicUrl, updated_at: new Date().toISOString() })
              .eq('id', session.user.id);
            setAvatarUrl(fallback.publicUrl);
            showToast('Profile photo updated');
          } else {
            showToast(json?.error || fallback.error || 'Avatar upload failed');
          }
        }
      } catch {
        showToast('Avatar upload failed');
      } finally {
        setUploadingAvatar(false);
      }
      return;
    }

    setUploadingBanner(true);
    try {
      const uploaded = await uploadCreatorImageAsset(
        session.user.id,
        'creator-banners',
        croppedFile
      );
      if (uploaded.error || !uploaded.publicUrl) {
        showToast(uploaded.error || 'Banner upload failed');
        return;
      }
      const { error } = await creatorSupabase
        .from('creator_profiles')
        .update({ banner_url: uploaded.publicUrl, updated_at: new Date().toISOString() })
        .eq('id', session.user.id);
      if (error) {
        showToast(error.message);
      } else {
        setBannerUrl(uploaded.publicUrl);
        showToast('Cover banner updated');
      }
    } catch {
      showToast('Banner upload failed');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setSavingProfile(true);
    try {
      const cleanSlug = slug
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const { error } = await creatorSupabase
        .from('creator_profiles')
        .update({
          display_name: displayName.trim(),
          slug: cleanSlug || undefined,
          bio: bio.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', session.user.id);
      if (error) showToast(error.message);
      else showToast('Profile saved');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 8) {
      setNewPasswordError('Password must be at least 8 characters.');
      return;
    }
    setNewPasswordError(null);
    setSavingPassword(true);
    try {
      const { error } = await creatorSupabase.auth.updateUser({ password: newPassword });
      if (error) setNewPasswordError(error.message);
      else {
        setNewPassword('');
        showToast('Password updated for email sign-in');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const hasUnsavedEdit = editingItem
    ? editTitle.trim() !== editingItem.title || editCategory !== (editingItem.category_slug || 'naat')
    : false;

  const requestCloseEdit = useCallback(() => {
    if (!editingItem) return;
    if (hasUnsavedEdit && !confirmDiscardEdit) {
      setConfirmDiscardEdit(true);
      return;
    }
    setEditingItem(null);
    setResubmitMode(false);
    setConfirmDiscardEdit(false);
    setEditError(null);
    restoreTriggerFocus();
  }, [editingItem, hasUnsavedEdit, confirmDiscardEdit, restoreTriggerFocus]);

  const closeDeleteModal = useCallback(() => {
    setDeleteTarget(null);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget) {
        e.preventDefault();
        closeDeleteModal();
      } else if (editingItem) {
        e.preventDefault();
        requestCloseEdit();
      } else if (openMoreId) {
        setOpenMoreId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteTarget, editingItem, openMoreId, closeDeleteModal, requestCloseEdit]);

  const handleSaveEditUpload = async () => {
    if (!session || !editingItem) return;
    if (!editTitle.trim()) {
      setEditError('Title is required before saving.');
      return;
    }
    setEditError(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`${getApiOrigin()}/api/uploads/${encodeURIComponent(editingItem.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: editTitle.trim(),
          category_slug: editCategory,
          ...(resubmitMode ? { resubmit: true } : {}),
        }),
      });
      if (res.status === 401) {
        setEditError('Session expired. Sign in again to save changes.');
        return;
      }
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        const wasResubmit = resubmitMode;
        setEditingItem(null);
        setResubmitMode(false);
        setConfirmDiscardEdit(false);
        showToast(wasResubmit ? 'Resubmitted for moderation review' : 'Upload updated');
        loadProfileAndUploads(session);
        restoreTriggerFocus();
      } else {
        setEditError(json?.error || 'Could not update upload');
      }
    } catch {
      setEditError('Network error while saving upload.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!session || !deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      const res = await fetch(`${getApiOrigin()}/api/uploads/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.status === 401) {
        showToast('Session expired — sign in again to delete.');
        closeDeleteModal();
        return;
      }
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        const deletedId = deleteTarget.id;
        setDeleteTarget(null);
        lastTriggerRef.current = null;
        setUploads((prev) => prev.filter((x) => x.id !== deletedId));
        showToast('Upload deleted');
      } else {
        showToast(json?.error || 'Delete failed');
      }
    } catch {
      showToast('Network error while deleting upload');
    } finally {
      setDeletingId(null);
    }
  };

  const renderStatusPill = (status: MyUploadItem['moderation_status']) => {
    if (status === 'published') {
      return (
        <span
          style={{
            padding: '3px 10px',
            borderRadius: 9999,
            fontSize: 11,
            fontWeight: 600,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            color: LAWAIH_TOKENS.accentPrimary,
            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
          }}
        >
          Live
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span
          style={{
            padding: '3px 10px',
            borderRadius: 9999,
            fontSize: 11,
            fontWeight: 600,
            backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
            color: LAWAIH_TOKENS.stateDanger,
            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
          }}
        >
          Rejected
        </span>
      );
    }
    if (status === 'under_review') {
      return (
        <span
          style={{
            padding: '3px 10px',
            borderRadius: 9999,
            fontSize: 11,
            fontWeight: 600,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            color: LAWAIH_TOKENS.textSecondary,
            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
          }}
        >
          Under Review
        </span>
      );
    }
    return (
      <span
        style={{
          padding: '3px 10px',
          borderRadius: 9999,
          fontSize: 11,
          fontWeight: 600,
          backgroundColor: LAWAIH_TOKENS.stateWarningSurface,
          color: LAWAIH_TOKENS.stateWarning,
          border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
        }}
      >
        Checking
      </span>
    );
  };

  if (loadingAuth) {
    return (
      <div style={{ minHeight: '100%', backgroundColor: LAWAIH_TOKENS.bgBase, color: LAWAIH_TOKENS.textSecondary, padding: 32 }}>
        Loading profile...
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        color: LAWAIH_TOKENS.textPrimary,
        padding: '28px 18px 120px',
      }}
    >
      <div
        style={{
          maxWidth: 820,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {!session ? (
          <div
            style={{
              padding: '20px 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              maxWidth: 460,
              margin: '24px auto',
              width: '100%',
            }}
          >
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: LAWAIH_TOKENS.textPrimary }}>
              Account, Studio &amp; Preferences
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: LAWAIH_TOKENS.textSecondary, lineHeight: 1.55 }}>
              Sign in to sync your listener identity, creator profile, and uploads. Returns to /profile after sign-in with guest library saves preserved.
            </p>

            <button
              type="button"
              data-testid="profile-page-upload-btn"
              onClick={() => onNavigate('/upload')}
              style={{
                height: 44,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                color: LAWAIH_TOKENS.accentPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Ionicons aria-hidden={true} name="cloud-upload-outline" size={17} color={LAWAIH_TOKENS.accentPrimary} />
              <span>Upload / Creator Studio</span>
            </button>

            {authError ? (
              <div
                role="alert"
                style={{
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  color: LAWAIH_TOKENS.stateDanger,
                  padding: '10px 12px',
                  borderRadius: 12,
                  fontSize: 13,
                }}
              >
                {authError}
              </div>
            ) : null}

            {resetNotice ? (
              <div
                role="status"
                style={{
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '10px 12px',
                  borderRadius: 12,
                  fontSize: 13,
                }}
              >
                {resetNotice}
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              style={{
                height: 46,
                borderRadius: 9999,
                border: 'none',
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
              }}
            >
              <Ionicons aria-hidden={true} name="logo-google" size={18} color="currentColor" />
              <span>Continue with Google</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: LAWAIH_TOKENS.textSecondary, fontSize: 12 }}>
              <div style={{ flex: 1, height: 1, backgroundColor: LAWAIH_TOKENS.bgSurface }} />
              <span>or email &amp; password</span>
              <div style={{ flex: 1, height: 1, backgroundColor: LAWAIH_TOKENS.bgSurface }} />
            </div>

            <form onSubmit={handlePasswordSignIn} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
                <span>Email address</span>
                <input
                  aria-label="Email"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  type="email"
                  placeholder="name@example.com"
                  aria-invalid={Boolean(emailFieldError)}
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (emailFieldError) setEmailFieldError(null);
                  }}
                  style={{
                    height: 42,
                    borderRadius: 12,
                    border: `1px solid ${emailFieldError ? LAWAIH_TOKENS.stateDanger : LAWAIH_TOKENS.borderSubtle}`,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    color: LAWAIH_TOKENS.textPrimary,
                    padding: '0 12px',
                    fontSize: 14,
                    fontWeight: 400,
                  }}
                />
                {emailFieldError ? (
                  <span role="alert" style={{ fontSize: 12, fontWeight: 500, color: LAWAIH_TOKENS.stateDanger }}>
                    {emailFieldError}
                  </span>
                ) : null}
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
                <span>Password</span>
                <input
                  aria-label="Password"
                  autoComplete="current-password"
                  type="password"
                  placeholder="Enter your password"
                  aria-invalid={Boolean(passwordFieldError)}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (passwordFieldError) setPasswordFieldError(null);
                  }}
                  style={{
                    height: 42,
                    borderRadius: 12,
                    border: `1px solid ${passwordFieldError ? LAWAIH_TOKENS.stateDanger : LAWAIH_TOKENS.borderSubtle}`,
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    color: LAWAIH_TOKENS.textPrimary,
                    padding: '0 12px',
                    fontSize: 14,
                    fontWeight: 400,
                  }}
                />
                {passwordFieldError ? (
                  <span role="alert" style={{ fontSize: 12, fontWeight: 500, color: LAWAIH_TOKENS.stateDanger }}>
                    {passwordFieldError}
                  </span>
                ) : null}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="profile-forgot-password-btn"
                  disabled={resetSending}
                  onClick={handleForgotPassword}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: LAWAIH_TOKENS.textSecondary,
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: 'underline',
                    cursor: resetSending ? 'wait' : 'pointer',
                  }}
                >
                  {resetSending ? 'Sending recovery link…' : 'Forgot password?'}
                </button>
              </div>
              <button
                type="submit"
                style={{
                  height: 42,
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign In with Password
              </button>
            </form>
            <div style={{ marginTop: 12, paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary, marginBottom: 8 }}>
                Reading preferences (saved locally on this device)
              </div>
              <TadabburProfileLanguageCard />
            </div>
          </div>
        ) : (
          <>
            <header
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: '8px 0 12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <img
                  src={avatarUrl || '/logo-mark.png'}
                  alt={displayName || 'Profile'}
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    objectFit: 'cover',
                  }}
                />
                <div>
                  <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                    {displayName || 'Taffarus Account'}
                  </h1>
                  <div style={{ fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
                    Listener: {session.user.email || 'Signed in'}{slug ? ` · Creator: @${slug}` : ''}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <NotificationCenter userId={session.user.id} onNavigate={onNavigate} />
                <button
                  type="button"
                  data-testid="profile-open-creator-studio-btn"
                  onClick={() => onNavigate(buildCreatorHref('/dashboard'))}
                  style={{
                    height: 38,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Ionicons aria-hidden={true} name="analytics-outline" size={15} color={LAWAIH_TOKENS.textPrimary} />
                  <span>Creator Studio</span>
                </button>
                <button
                  type="button"
                  data-testid="profile-page-upload-btn"
                  onClick={() => onNavigate('/upload')}
                  style={{
                    height: 38,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.accentPrimary,
                    color: LAWAIH_TOKENS.accentOnPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Ionicons aria-hidden={true} name="cloud-upload-outline" size={16} color={LAWAIH_TOKENS.accentOnPrimary} />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => creatorSupabase.auth.signOut()}
                  style={{
                    height: 38,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: LAWAIH_TOKENS.bgElevated,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Sign Out
                </button>
              </div>
            </header>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['uploads', 'profile'] as const).map((tab) => {
                const selected = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-testid={`profile-tab-${tab}`}
                    onClick={() => setActiveTab(tab)}
                    style={{
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: selected ? LAWAIH_TOKENS.accentPrimary : LAWAIH_TOKENS.bgElevated,
                      color: selected ? LAWAIH_TOKENS.accentOnPrimary : LAWAIH_TOKENS.textSecondary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {tab === 'uploads' ? `My Uploads (${uploads.length})` : 'Profile & Password'}
                  </button>
                );
              })}
            </div>

            {activeTab === 'uploads' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {uploadsError ? (
                  <div
                    role="alert"
                    data-testid="profile-uploads-error"
                    style={{
                      backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                      border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                      color: LAWAIH_TOKENS.stateDanger,
                      borderRadius: 12,
                      padding: '12px 14px',
                      fontSize: 13,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span>{uploadsError}</span>
                    <button
                      type="button"
                      onClick={() => session && loadProfileAndUploads(session)}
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
                      Retry
                    </button>
                  </div>
                ) : null}
                {loadingUploads ? (
                  <div style={{ color: LAWAIH_TOKENS.textSecondary, padding: 20 }}>Loading your uploads...</div>
                ) : uploads.length === 0 ? (
                  <div
                    style={{
                      padding: '28px 0',
                      textAlign: 'center',
                      color: LAWAIH_TOKENS.textSecondary,
                    }}
                  >
                    No uploads yet. Share a clean Quran recitation, Naat, Bayan, or short Clip.
                  </div>
                ) : (
                  uploads.map((item) => (
                    <div
                      key={item.id}
                      data-testid={`upload-row-${item.id}`}
                      style={{
                        padding: '12px 0',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        position: 'relative',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 220 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 16, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                            {item.title}
                          </span>
                          {renderStatusPill(item.moderation_status)}
                          <span style={{ fontSize: 11, color: LAWAIH_TOKENS.textSecondary }}>
                            {item.clip_source === 'native_clip' ? 'Short Clip' : 'Audio'} ·{' '}
                            {item.hot_play_count || 0} plays
                          </span>
                        </div>
                        {item.moderation_status === 'rejected' ? (
                          <div
                            data-testid={`upload-rejection-reason-${item.id}`}
                            style={{ fontSize: 12, color: LAWAIH_TOKENS.stateDanger }}
                          >
                            Reason: {item.moderation_reason || 'Did not meet publishing guidelines — update details and resubmit.'}
                          </div>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
                        {item.moderation_status === 'rejected' ? (
                          <button
                            type="button"
                            data-testid={`upload-fix-resubmit-${item.id}`}
                            onClick={(e) => {
                              lastTriggerRef.current = e.currentTarget;
                              setOpenMoreId(null);
                              setEditingItem(item);
                              setResubmitMode(true);
                              setConfirmDiscardEdit(false);
                              setEditError(null);
                              setEditTitle(item.title);
                              setEditCategory(item.category_slug || 'naat');
                            }}
                            style={{
                              height: 32,
                              padding: '0 12px',
                              borderRadius: 8,
                              border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                              backgroundColor: LAWAIH_TOKENS.accentPrimary,
                              color: LAWAIH_TOKENS.accentOnPrimary,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Fix and resubmit
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`upload-edit-${item.id}`}
                            onClick={(e) => {
                              lastTriggerRef.current = e.currentTarget;
                              setOpenMoreId(null);
                              setEditingItem(item);
                              setResubmitMode(false);
                              setConfirmDiscardEdit(false);
                              setEditError(null);
                              setEditTitle(item.title);
                              setEditCategory(item.category_slug || 'naat');
                            }}
                            style={{
                              height: 32,
                              padding: '0 12px',
                              borderRadius: 8,
                              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                              backgroundColor: LAWAIH_TOKENS.bgSurface,
                              color: LAWAIH_TOKENS.textPrimary,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`More actions for ${item.title}`}
                          aria-haspopup="menu"
                          aria-expanded={openMoreId === item.id}
                          data-testid={`upload-more-${item.id}`}
                          onClick={(e) => {
                            lastTriggerRef.current = e.currentTarget;
                            setOpenMoreId((prev) => (prev === item.id ? null : item.id));
                          }}
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                            backgroundColor: LAWAIH_TOKENS.bgSurface,
                            color: LAWAIH_TOKENS.textPrimary,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Ionicons name="ellipsis-horizontal" size={16} color="currentColor" aria-hidden={true} />
                        </button>
                        {openMoreId === item.id ? (
                          <div
                            role="menu"
                            data-testid={`upload-more-menu-${item.id}`}
                            style={{
                              position: 'absolute',
                              right: 0,
                              top: 38,
                              minWidth: 140,
                              backgroundColor: LAWAIH_TOKENS.bgSurface,
                              border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                              borderRadius: 10,
                              padding: 4,
                              zIndex: 50,
                              boxShadow: '0 8px 20px rgba(0,0,0,0.28)',
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              data-testid={`upload-delete-${item.id}`}
                              onClick={() => {
                                setOpenMoreId(null);
                                setDeleteTarget(item);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                height: 34,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: 'none',
                                backgroundColor: 'transparent',
                                color: LAWAIH_TOKENS.stateDanger,
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Delete upload
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <TadabburProfileLanguageCard />
                <form
                  onSubmit={handleSaveProfile}
                  style={{
                    padding: '8px 0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                    Public Profile
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <img
                      src={avatarUrl || '/logo-mark.png'}
                      alt={displayName || 'Profile'}
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                      }}
                    />
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      <label
                        style={{
                          height: 36,
                          padding: '0 16px',
                          borderRadius: 9999,
                          border: 'none',
                          backgroundColor: LAWAIH_TOKENS.bgElevated,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          cursor: uploadingAvatar ? 'wait' : 'pointer',
                          opacity: uploadingAvatar ? 0.65 : 1,
                        }}
                      >
                        <span>{uploadingAvatar ? 'Uploading...' : 'Profile Photo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingAvatar}
                          onChange={handleAvatarChange}
                          style={{ display: 'none' }}
                        />
                      </label>
                      <label
                        style={{
                          height: 36,
                          padding: '0 16px',
                          borderRadius: 9999,
                          border: 'none',
                          backgroundColor: LAWAIH_TOKENS.bgElevated,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          cursor: uploadingBanner ? 'wait' : 'pointer',
                          opacity: uploadingBanner ? 0.65 : 1,
                        }}
                      >
                        <span>{uploadingBanner ? 'Uploading...' : 'Cover Banner'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingBanner}
                          onChange={handleBannerChange}
                          style={{ display: 'none' }}
                        />
                      </label>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: LAWAIH_TOKENS.textSecondary }}>
                    JPG, PNG, or WebP · Max 2 MB
                  </div>
                  {bannerUrl ? (
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '4 / 1',
                        borderRadius: 12,
                        overflow: 'hidden',
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      }}
                    >
                      <img
                        src={bannerUrl}
                        alt="Cover banner"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  ) : null}

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
                    <span>Display Name</span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      style={{
                        height: 40,
                        borderRadius: 12,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        color: LAWAIH_TOKENS.textPrimary,
                        padding: '0 12px',
                      }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
                    <span>
                      Handle / Slug{' '}
                      {slugAvailable === true ? (
                        <strong style={{ color: LAWAIH_TOKENS.stateSuccess }}>· Available</strong>
                      ) : slugAvailable === false ? (
                        <strong style={{ color: LAWAIH_TOKENS.stateDanger }}>· Already taken</strong>
                      ) : null}
                    </span>
                    <input spellCheck={false} autoCapitalize="none"
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      style={{
                        height: 40,
                        borderRadius: 12,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        color: LAWAIH_TOKENS.textPrimary,
                        padding: '0 12px',
                      }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
                    <span>Bio</span>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      style={{
                        borderRadius: 12,
                        border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                        backgroundColor: LAWAIH_TOKENS.bgSurface,
                        color: LAWAIH_TOKENS.textPrimary,
                        padding: 12,
                        resize: 'vertical',
                      }}
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={savingProfile || slugAvailable === false}
                    style={{
                      alignSelf: 'flex-start',
                      height: 40,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.accentPrimary,
                      color: LAWAIH_TOKENS.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {savingProfile ? 'Saving...' : 'Save Profile'}
                  </button>
                </form>

                <form
                  onSubmit={handleSetPassword}
                  noValidate
                  style={{
                    padding: '16px 0 0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                    Email Password
                  </h2>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <label style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
                      <span>New password (minimum 8 characters)</span>
                      <input
                        aria-label="New password"
                        autoComplete="new-password"
                        type="password"
                        placeholder="Minimum 8 characters"
                        aria-invalid={Boolean(newPasswordError)}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          if (newPasswordError) setNewPasswordError(null);
                        }}
                        style={{
                          height: 40,
                          borderRadius: 12,
                          border: `1px solid ${newPasswordError ? LAWAIH_TOKENS.stateDanger : LAWAIH_TOKENS.borderSubtle}`,
                          backgroundColor: LAWAIH_TOKENS.bgSurface,
                          color: LAWAIH_TOKENS.textPrimary,
                          padding: '0 12px',
                          fontWeight: 400,
                        }}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingPassword}
                      style={{
                        height: 40,
                        padding: '0 18px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: LAWAIH_TOKENS.bgElevated,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {savingPassword ? 'Updating...' : 'Set Password'}
                    </button>
                  </div>
                  {newPasswordError ? (
                    <div role="alert" style={{ fontSize: 12, color: LAWAIH_TOKENS.stateDanger }}>
                      {newPasswordError}
                    </div>
                  ) : null}
                </form>

                {/* Danger Zone — Permanent Account Deletion */}
                <section
                  aria-label="Danger zone"
                  style={{
                    marginTop: 8,
                    backgroundColor: 'rgba(239, 68, 68, 0.06)',
                    border: '1px solid rgba(239, 68, 68, 0.32)',
                    borderRadius: 16,
                    padding: 20,
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'grid', gap: 4 }}>
                      <div style={{ fontSize: 15, fontWeight: 700, color: LAWAIH_TOKENS.stateDanger }}>
                        Danger Zone — Delete Account
                      </div>
                      <div style={{ fontSize: 13, color: LAWAIH_TOKENS.textSecondary, lineHeight: 1.5 }}>
                        Permanently removes your account, synced vault, playlists, notifications, blocks, and any content you uploaded. The shared public catalog is untouched.
                      </div>
                    </div>
                    {!deleteAccountOpen ? (
                      <button
                        type="button"
                        data-testid="profile-delete-account-open-btn"
                        onClick={() => {
                          setDeleteAccountConfirm('');
                          setDeleteAccountError(null);
                          setDeleteAccountOpen(true);
                        }}
                        style={{
                          height: 40,
                          padding: '0 18px',
                          borderRadius: 9999,
                          border: `1px solid ${LAWAIH_TOKENS.stateDanger}`,
                          backgroundColor: 'transparent',
                          color: LAWAIH_TOKENS.stateDanger,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Delete account
                      </button>
                    ) : null}
                  </div>

                  {deleteAccountOpen ? (
                    <div style={{ display: 'grid', gap: 10, paddingTop: 6, borderTop: '1px solid rgba(239, 68, 68, 0.22)' }}>
                      <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                        Type DELETE to confirm permanent removal of {session.user.email || 'your account'}
                        <input
                          type="text"
                          data-testid="profile-delete-confirm-input"
                          value={deleteAccountConfirm}
                          onChange={(e) => {
                            setDeleteAccountConfirm(e.target.value);
                            if (deleteAccountError) setDeleteAccountError(null);
                          }}
                          placeholder="DELETE"
                          autoComplete="off"
                          disabled={deletingAccount}
                          style={{
                            height: 40,
                            borderRadius: 10,
                            border: `1px solid ${LAWAIH_TOKENS.stateDanger}`,
                            backgroundColor: LAWAIH_TOKENS.bgSurface,
                            color: LAWAIH_TOKENS.textPrimary,
                            padding: '0 12px',
                            fontWeight: 600,
                            letterSpacing: '0.06em',
                            maxWidth: 260,
                          }}
                        />
                      </label>
                      {deleteAccountError ? (
                        <div role="alert" style={{ fontSize: 12, color: LAWAIH_TOKENS.stateDanger }}>
                          {deleteAccountError}
                        </div>
                      ) : null}
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          disabled={deletingAccount}
                          onClick={() => {
                            setDeleteAccountOpen(false);
                            setDeleteAccountConfirm('');
                            setDeleteAccountError(null);
                          }}
                          style={{
                            height: 40,
                            padding: '0 18px',
                            borderRadius: 9999,
                            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                            backgroundColor: 'transparent',
                            color: LAWAIH_TOKENS.textPrimary,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid="profile-delete-confirm-btn"
                          disabled={deleteAccountConfirm.trim() !== 'DELETE' || deletingAccount}
                          onClick={handleDeleteAccount}
                          style={{
                            height: 40,
                            padding: '0 20px',
                            borderRadius: 9999,
                            border: 'none',
                            backgroundColor: LAWAIH_TOKENS.stateDanger,
                            color: '#FFFFFF',
                            fontSize: 13,
                            fontWeight: 600,
                            cursor:
                              deleteAccountConfirm.trim() !== 'DELETE' || deletingAccount
                                ? 'not-allowed'
                                : 'pointer',
                            opacity:
                              deleteAccountConfirm.trim() !== 'DELETE' || deletingAccount ? 0.45 : 1,
                          }}
                        >
                          {deletingAccount ? 'Deleting...' : 'Delete account permanently'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </section>
              </div>
            )}
          </>
        )}
      </div>

      <ImageCropModal
        visible={Boolean(cropState)}
        file={cropState?.file ?? null}
        aspect={cropState?.target === 'banner' ? 4 : 1}
        shape={cropState?.target === 'banner' ? 'rect' : 'circle'}
        outputWidth={cropState?.target === 'banner' ? 1600 : 512}
        outputHeight={cropState?.target === 'banner' ? 400 : 512}
        title={cropState?.target === 'banner' ? 'Adjust Cover Banner' : 'Adjust Profile Photo'}
        onCancel={() => setCropState(null)}
        onConfirm={handleCropConfirmed}
      />

      {/* Waiting for Google Sign-In Modal */}
      {waitingGoogle ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: LAWAIH_TOKENS.bgOverlay,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              borderRadius: 16,
              padding: 24,
              maxWidth: 360,
              width: '100%',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
              Waiting for Google Sign-In…
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
              Complete sign-in in the browser tab to return automatically.
            </p>
            <button
              type="button"
              onClick={() => cancelPendingNativeOAuth({ onWaitingChange: setWaitingGoogle })}
              style={{
                height: 40,
                borderRadius: 9999,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                backgroundColor: LAWAIH_TOKENS.bgSurface,
                color: LAWAIH_TOKENS.textPrimary,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Edit / Resubmit Modal */}
      {editingItem ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={resubmitMode ? 'Fix and resubmit upload' : 'Edit upload'}
          data-testid="upload-edit-modal"
          onClick={requestCloseEdit}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: LAWAIH_TOKENS.bgOverlay,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            zIndex: 9999,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              borderRadius: 16,
              padding: 24,
              maxWidth: 440,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
              {resubmitMode ? 'Fix & Resubmit Upload' : 'Edit Upload'}
            </h3>
            {resubmitMode ? (
              <div
                style={{
                  fontSize: 12,
                  color: LAWAIH_TOKENS.stateDanger,
                  backgroundColor: LAWAIH_TOKENS.stateDangerSurface,
                  padding: '8px 10px',
                  borderRadius: 8,
                }}
              >
                Rejection note: {editingItem.moderation_reason || 'Update title or category and resubmit for moderation review.'}
              </div>
            ) : null}
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
              <span>Upload title</span>
              <input
                aria-label="Upload title"
                type="text"
                autoFocus
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  setConfirmDiscardEdit(false);
                  if (editError) setEditError(null);
                }}
                style={{
                  height: 40,
                  borderRadius: 12,
                  border: `1px solid ${editError ? LAWAIH_TOKENS.stateDanger : LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '0 12px',
                  fontWeight: 400,
                }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: LAWAIH_TOKENS.textSecondary }}>
              <span>Category</span>
              <select
                aria-label="Upload category"
                value={editCategory}
                onChange={(e) => {
                  setEditCategory(e.target.value);
                  setConfirmDiscardEdit(false);
                }}
                style={{
                  height: 40,
                  borderRadius: 12,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '0 10px',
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
            {editError ? (
              <div role="alert" style={{ fontSize: 12, color: LAWAIH_TOKENS.stateDanger }}>
                {editError}
              </div>
            ) : null}
            {confirmDiscardEdit ? (
              <div
                data-testid="upload-discard-confirm"
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  fontSize: 13,
                  color: LAWAIH_TOKENS.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span>Discard unsaved changes?</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardEdit(false)}
                    style={{
                      height: 30,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                      backgroundColor: 'transparent',
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    data-testid="upload-discard-confirm-btn"
                    onClick={() => {
                      setEditingItem(null);
                      setResubmitMode(false);
                      setConfirmDiscardEdit(false);
                      setEditError(null);
                      restoreTriggerFocus();
                    }}
                    style={{
                      height: 30,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.stateDanger,
                      color: LAWAIH_TOKENS.accentOnPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Discard
                  </button>
                </div>
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button
                type="button"
                data-testid="upload-edit-cancel-btn"
                onClick={requestCloseEdit}
                style={{
                  height: 36,
                  padding: '0 14px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="upload-edit-save-btn"
                disabled={savingEdit}
                onClick={handleSaveEditUpload}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  fontWeight: 600,
                  cursor: savingEdit ? 'wait' : 'pointer',
                  opacity: savingEdit ? 0.65 : 1,
                }}
              >
                {savingEdit ? 'Saving…' : resubmitMode ? 'Resubmit for review' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Dull-black Delete Confirmation Dialog */}
      {deleteTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete upload confirmation"
          data-testid="upload-delete-modal"
          onClick={closeDeleteModal}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: LAWAIH_TOKENS.bgOverlay,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            zIndex: 9999,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
              borderRadius: 16,
              padding: 24,
              maxWidth: 400,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
              Delete Upload?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: LAWAIH_TOKENS.textSecondary }}>
              Permanently remove "{deleteTarget.title}" from Taffarus and storage?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button
                type="button"
                data-testid="upload-delete-cancel-btn"
                autoFocus
                onClick={closeDeleteModal}
                style={{
                  height: 36,
                  padding: '0 14px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="upload-delete-confirm-btn"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDelete}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.stateDanger,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  fontWeight: 600,
                  cursor: deletingId ? 'wait' : 'pointer',
                }}
              >
                {deletingId ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="profile-toast"
          style={{
            position: 'fixed',
            bottom: 92,
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
            color: LAWAIH_TOKENS.textPrimary,
            padding: '10px 18px',
            borderRadius: 9999,
            fontSize: 13,
            fontWeight: 600,
            zIndex: 10000,
          }}
        >
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
};
