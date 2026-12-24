import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { ENCORE, Z_INDEX } from '../../constants/encoreTheme';
import { SolarIcon, type SolarIconName } from '../../components/icons/SolarIcons';
import { LawaihMarkSvg } from '../../components/encore/GlobalTopBar';
import { useLawaih } from '../../context/LawaihContext';
import { invalidateCatalogCache } from '../../services/catalogService';
import {
  CREATOR_TYPES,
  CreatorProfile,
  CreatorType,
  CreatorUploadedBook,
  CreatorUploadedTrack,
  UserModerationNotification,
  buildMainSiteHref,
  creatorSupabase,
  deleteMediaViaEdgeFunction,
  extractAudioDurationSec,
  extractVideoMetadata,
  fetchCreatorUploads,
  fetchUserModerationAlerts,
  markModerationAlertsRead,
  signOutCreator,
  updateCreatorProfile,
  updateUploadedItemMetadata,
  uploadCreatorImageAsset,
  uploadMediaViaEdgeFunction,
} from '../../services/creatorService';
import { ImageCropModal } from '../../components/ImageCropModal';
import { NotificationCenter } from '../../components/NotificationCenter';
import { formatMinimalProfileName } from '../../utils/minimalDisplay';
import { getStoredThemeMode, LAWAIH_TOKENS } from '../../theme/tokens';
import type { ContentFormat, StudioDateRange } from '../../../shared/telemetry';
import {
  fetchStudioAudience,
  fetchStudioContentAnalytics,
  fetchStudioOverview,
  type StudioAudiencePayload,
  type StudioContentAnalyticsPayload,
  type StudioDateOptions,
  type StudioOverviewPayload,
} from '../../studio/studioApi';
import { getStudioPalette, type StudioThemeMode } from '../../studio/studioTheme';
import { downloadAnalyticsExport } from '../../studio/utils/exportAnalytics';
import { OverviewPage } from '../../studio/pages/OverviewPage';
import { ContentManagerPage } from '../../studio/pages/ContentManagerPage';
import { ContentAnalyticsPage } from '../../studio/pages/ContentAnalyticsPage';
import { TrackAnalyticsPage } from '../../studio/pages/TrackAnalyticsPage';
import { AudiencePage } from '../../studio/pages/AudiencePage';
import { EngagementAnalyticsPage } from '../../studio/pages/EngagementAnalyticsPage';
import { AdvancedModePage } from '../../studio/pages/AdvancedModePage';
import { CommunityPage } from '../../studio/pages/CommunityPage';
import {
  StudioCommandPalette,
  type StudioAnalyticsTab,
} from '../../studio/components/StudioCommandPalette';

import {
  AUDIO_CATEGORIES,
  BOOK_SUBJECTS,
  LANGUAGES,
  SURAH_NAMES,
  VerifiedTick,
  type StudioSection,
} from './studio/studioConstants';

export type { StudioSection };

const STUDIO_RANGES: Array<{ value: StudioDateRange; label: string }> = [
  { value: '7d', label: 'Last 7 days' },
  { value: '28d', label: 'Last 28 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '365d', label: 'Last 365 days' },
  { value: 'lifetime', label: 'Lifetime' },
  { value: 'custom', label: 'Custom range' },
];

interface CreatorStudioScreenProps {
  section: StudioSection;
  analyticsTrackId?: string | null;
  session: Session;
  profile: CreatorProfile;
  onProfileUpdated: (updated: CreatorProfile) => void;
  onNavigateCreator: (subPath: string) => void;
  onSignedOut: () => void;
}

export const CreatorStudioScreen: React.FC<CreatorStudioScreenProps> = ({
  section,
  analyticsTrackId = null,
  session,
  profile,
  onProfileUpdated,
  onNavigateCreator,
  onSignedOut,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const { catalog, refreshCatalog } = useLawaih();

  const [tracks, setTracks] = useState<CreatorUploadedTrack[]>([]);
  const [books, setBooks] = useState<CreatorUploadedBook[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(true);
  const [moderationAlerts, setModerationAlerts] = useState<UserModerationNotification[]>([]);
  const [cropState, setCropState] = useState<{
    bucket: 'creator-avatars' | 'creator-banners';
    file: File;
  } | null>(null);

  const loadUploads = useCallback(async () => {
    setLoadingUploads(true);
    const data = await fetchCreatorUploads(profile.id);
    setTracks(data.tracks);
    setBooks(data.books);
    setLoadingUploads(false);
  }, [profile.id]);

  const [studioRange, setStudioRange] = useState<StudioDateRange>(() => {
    if (typeof window !== 'undefined') {
      const r = new URLSearchParams(window.location.search).get('range') as StudioDateRange | null;
      if (r && STUDIO_RANGES.some((item) => item.value === r)) return r;
    }
    return '28d';
  });
  const [studioTheme, setStudioTheme] = useState<StudioThemeMode>(() => {
    try {
      const stored =
        typeof window !== 'undefined' ? window.localStorage.getItem('taffarus_studio_theme') : null;
      if (stored === 'light' || stored === 'dark') return stored;
      return getStoredThemeMode();
    } catch {
      return 'dark';
    }
  });
  const studioPalette = useMemo(() => getStudioPalette(studioTheme), [studioTheme]);

  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date(Date.now() - 28 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const dateOpts = useMemo<StudioDateOptions | undefined>(
    () => (studioRange === 'custom' ? { start: customStart, end: customEnd } : undefined),
    [studioRange, customStart, customEnd]
  );

  const [analyticsTab, setAnalyticsTab] = useState<StudioAnalyticsTab>('overview');
  const [contentFormat, setContentFormat] = useState<'all' | ContentFormat>('all');
  const [cmdOpen, setCmdOpen] = useState(false);

  const [overviewData, setOverviewData] = useState<StudioOverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [contentData, setContentData] = useState<StudioContentAnalyticsPayload | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);

  const [audienceData, setAudienceData] = useState<StudioAudiencePayload | null>(null);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [contentViewMode, setContentViewMode] = useState<'analytics' | 'catalog'>('analytics');

  // Global Cmd/Ctrl+K Studio command palette shortcut
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStudioRangeChange = useCallback((nextRange: StudioDateRange) => {
    setStudioRange(nextRange);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('range', nextRange);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  }, []);

  const toggleStudioTheme = useCallback(() => {
    setStudioTheme((prev) => {
      const next: StudioThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('taffarus_studio_theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const loadStudioOverview = useCallback(async () => {
    if (!session?.access_token) return;
    setOverviewLoading(true);
    setOverviewError(null);
    const res = await fetchStudioOverview(session.access_token, studioRange, dateOpts);
    if (!res.ok || !res.data) {
      setOverviewError(res.error || 'Could not load real-time analytics overview');
    } else {
      setOverviewData(res.data);
    }
    setOverviewLoading(false);
  }, [session?.access_token, studioRange, dateOpts]);

  const loadStudioContent = useCallback(async () => {
    if (!session?.access_token) return;
    setContentLoading(true);
    setContentError(null);
    const res = await fetchStudioContentAnalytics(session.access_token, contentFormat, studioRange, dateOpts);
    if (!res.ok || !res.data) {
      setContentError(res.error || 'Could not load content reach analytics');
    } else {
      setContentData(res.data);
    }
    setContentLoading(false);
  }, [session?.access_token, contentFormat, studioRange, dateOpts]);

  const loadStudioAudience = useCallback(async () => {
    if (!session?.access_token) return;
    setAudienceLoading(true);
    setAudienceError(null);
    const res = await fetchStudioAudience(session.access_token, studioRange, dateOpts);
    if (!res.ok || !res.data) {
      setAudienceError(res.error || 'Could not load audience analytics');
    } else {
      setAudienceData(res.data);
    }
    setAudienceLoading(false);
  }, [session?.access_token, studioRange, dateOpts]);

  useEffect(() => {
    loadUploads();
  }, [loadUploads]);

  useEffect(() => {
    if (section === 'dashboard' || section === 'analytics') {
      void loadStudioOverview();
    }
  }, [section, loadStudioOverview]);

  useEffect(() => {
    if (section === 'analytics' && (analyticsTab === 'content' || analyticsTab === 'advanced')) {
      void loadStudioContent();
    }
  }, [section, analyticsTab, loadStudioContent]);

  useEffect(() => {
    if (section === 'audience' || (section === 'analytics' && (analyticsTab === 'audience' || analyticsTab === 'advanced'))) {
      void loadStudioAudience();
    }
  }, [section, analyticsTab, loadStudioAudience]);

  useEffect(() => {
    let active = true;
    fetchUserModerationAlerts(profile.id).then((list) => {
      if (active) setModerationAlerts(list.filter((a) => !a.is_read));
    });

    const channel = creatorSupabase
      .channel(`studio-moderation-${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${profile.id}` },
        (payload) => {
          const item = payload.new as UserModerationNotification;
          if (item && !item.is_read) {
            setModerationAlerts((prev) => [item, ...prev.filter((p) => p.id !== item.id)]);
            if (item.kind === 'content_removed') {
              loadUploads();
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'creator_profiles', filter: `id=eq.${profile.id}` },
        (payload) => {
          const updated = payload.new as CreatorProfile;
          if (updated && updated.id === profile.id) {
            onProfileUpdated({ ...profile, ...updated });
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      creatorSupabase.removeChannel(channel);
    };
  }, [profile.id, loadUploads, onProfileUpdated, profile]);

  const handleDismissAlert = async (alertId: string) => {
    setModerationAlerts((prev) => prev.filter((a) => a.id !== alertId));
    await markModerationAlertsRead(profile.id, [alertId]);
  };

  const todayUploadsCount = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const cutoff = startOfToday.getTime();
    const tCount = tracks.filter((t) => new Date(t.created_at).getTime() >= cutoff).length;
    const bCount = books.filter((b) => new Date(b.created_at).getTime() >= cutoff).length;
    return tCount + bCount;
  }, [tracks, books]);

  const publicProfileHref = profile.slug
    ? buildMainSiteHref(`/scholar/${profile.slug}`)
    : buildMainSiteHref('/scholars');

  // ==================== UPLOAD FORM STATE ====================
  const [uploadTab, setUploadTab] = useState<'audio' | 'book'>('audio');
  const [file, setFile] = useState<File | null>(null);
  const [isVideoFile, setIsVideoFile] = useState(false);
  const [uploadAsClip, setUploadAsClip] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [nativeTitle, setNativeTitle] = useState('');
  const [categorySlug, setCategorySlug] = useState('naats');
  const [bookSubject, setBookSubject] = useState('Fiqh & Fatawa');
  const [language, setLanguage] = useState('Urdu');
  const [attributionMode, setAttributionMode] = useState<'self' | 'scholar'>('self');
  const [selectedReciterId, setSelectedReciterId] = useState('');
  const [selectedAuthorId, setSelectedAuthorId] = useState('');
  const [scholarSearch, setScholarSearch] = useState('');
  const [collection, setCollection] = useState('');
  const [publisher, setPublisher] = useState('');
  const [pageCount, setPageCount] = useState('');
  const [surahNumber, setSurahNumber] = useState<string>('');
  const [poetName, setPoetName] = useState('');
  const [kalamLang, setKalamLang] = useState<'ur' | 'ar' | 'en'>('ur');
  const [kalamText, setKalamText] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<{
    title: string;
    publicUrl?: string;
    notice?: string;
  } | null>(null);

  const filteredReciters = useMemo(() => {
    const q = scholarSearch.trim().toLowerCase();
    const list = catalog?.reciters || [];
    if (!q) return list.slice(0, 40);
    return list.filter((r) => r.name.toLowerCase().includes(q)).slice(0, 40);
  }, [catalog?.reciters, scholarSearch]);

  const filteredAuthors = useMemo(() => {
    const q = scholarSearch.trim().toLowerCase();
    const list = catalog?.authors || [];
    if (!q) return list.slice(0, 40);
    return list.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 40);
  }, [catalog?.authors, scholarSearch]);

  const handleMediaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] || null;
    setUploadError(null);
    setUploadSuccess(null);
    if (!picked) {
      setFile(null);
      setIsVideoFile(false);
      setUploadAsClip(false);
      setDurationSec(0);
      return;
    }
    if (picked.size > 50 * 1024 * 1024) {
      setUploadError('File exceeds the 50 MB maximum limit.');
      setFile(null);
      setIsVideoFile(false);
      setUploadAsClip(false);
      return;
    }
    const lower = picked.name.toLowerCase();
    const mime = (picked.type || '').toLowerCase();
    const pickedIsVideo =
      mime === 'video/mp4' ||
      mime === 'video/webm' ||
      mime === 'video/quicktime' ||
      lower.endsWith('.mp4') ||
      lower.endsWith('.webm') ||
      lower.endsWith('.mov');
    const pickedIsAudio =
      mime === 'audio/mpeg' ||
      mime === 'audio/mp4' ||
      lower.endsWith('.mp3') ||
      lower.endsWith('.m4a');

    if (uploadTab === 'audio' && !pickedIsAudio && !pickedIsVideo) {
      setUploadError('Media uploads must be MP3, M4A, MP4, WebM, or MOV.');
      setFile(null);
      setIsVideoFile(false);
      setUploadAsClip(false);
      return;
    }
    if (uploadTab === 'book' && !lower.endsWith('.pdf')) {
      setUploadError('Book uploads must be PDF files.');
      setFile(null);
      setIsVideoFile(false);
      setUploadAsClip(false);
      return;
    }
    setFile(picked);
    setIsVideoFile(uploadTab === 'audio' && pickedIsVideo);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
    if (uploadTab === 'audio') {
      if (pickedIsVideo) {
        const meta = await extractVideoMetadata(picked);
        setDurationSec(meta.durationSec);
        setUploadAsClip(meta.durationSec > 0 && meta.durationSec <= 45);
      } else {
        const dur = await extractAudioDurationSec(picked);
        setDurationSec(dur);
        setUploadAsClip(false);
      }
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setUploadingCover(true);
    setUploadError(null);
    const res = await uploadCreatorImageAsset(profile.id, 'creator-covers', picked);
    setUploadingCover(false);
    if (res.error || !res.publicUrl) {
      setUploadError(res.error || 'Cover artwork upload failed.');
      return;
    }
    setCoverUrl(res.publicUrl);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!file) {
      setUploadError(`Select a ${uploadTab === 'audio' ? 'MP3/M4A audio' : 'PDF book'} file first.`);
      return;
    }
    if (!title.trim()) {
      setUploadError('Enter a clear title.');
      return;
    }
    if (!rightsConfirmed) {
      setUploadError('Confirm rights and Ahl-us-Sunnah wal-Jama’ah guidelines before publishing.');
      return;
    }
    if (attributionMode === 'scholar') {
      if (uploadTab === 'audio' && !selectedReciterId) {
        setUploadError('Select the scholar/reciter you are publishing on behalf of.');
        return;
      }
      if (uploadTab === 'book' && !selectedAuthorId) {
        setUploadError('Select the author you are publishing on behalf of.');
        return;
      }
    }

    if (uploadTab === 'audio' && categorySlug === 'quran' && !surahNumber) {
      setUploadError('Quran Tilawat uploads must select a Surah number (1–114).');
      return;
    }

    setUploading(true);
    setUploadProgress(4);

    const willPublishToClips = uploadTab === 'audio' && isVideoFile && ((durationSec > 0 && durationSec <= 45) || uploadAsClip);
    const res = await uploadMediaViaEdgeFunction(
      session.access_token,
      {
        kind: uploadTab === 'book' ? 'book' : isVideoFile ? 'video' : 'audio',
        file,
        title: title.trim(),
        nativeTitle: nativeTitle.trim() || undefined,
        categorySlug: uploadTab === 'audio' ? categorySlug : undefined,
        subject: uploadTab === 'book' ? bookSubject : undefined,
        language,
        attributionMode,
        reciterId: uploadTab === 'audio' && attributionMode === 'scholar' ? selectedReciterId : undefined,
        authorId: uploadTab === 'book' && attributionMode === 'scholar' ? selectedAuthorId : undefined,
        rightsConfirmed: true,
        termsVersion: '2026-12-v1',
        coverUrl: coverUrl || undefined,
        videoPosterUrl: isVideoFile && coverUrl ? coverUrl : undefined,
        collection: collection.trim() || undefined,
        publisher: publisher.trim() || undefined,
        pageCount: pageCount ? parseInt(pageCount, 10) || undefined : undefined,
        description: description.trim() || undefined,
        durationSec: uploadTab === 'audio' ? durationSec || undefined : undefined,
        uploadAsClip: willPublishToClips || undefined,
        surahNumber:
          uploadTab === 'audio' && categorySlug === 'quran' && surahNumber
            ? parseInt(surahNumber, 10)
            : undefined,
        poetName:
          uploadTab === 'audio' && (categorySlug === 'naats' || categorySlug === 'nasheeds')
            ? poetName.trim() || undefined
            : undefined,
        kalamText:
          uploadTab === 'audio' && (categorySlug === 'naats' || categorySlug === 'nasheeds')
            ? kalamText.trim() || undefined
            : undefined,
        kalamLang,
      },
      setUploadProgress
    );

    setUploading(false);
    if (!res.ok) {
      setUploadError(res.error || 'Upload failed.');
      return;
    }

    setUploadSuccess({
      title: title.trim(),
      publicUrl: res.publicUrl,
      notice:
        res.propagationNotice ||
        'Finalizing archive (~20–30 seconds). Your file is live in Taffarus and Internet Archive edge nodes are completing propagation.',
    });
    setFile(null);
    setIsVideoFile(false);
    setUploadAsClip(false);
    setDurationSec(0);
    setTitle('');
    setNativeTitle('');
    setCollection('');
    setDescription('');
    setPoetName('');
    setKalamText('');
    setSurahNumber('');
    setCoverUrl('');
    setRightsConfirmed(false);
    loadUploads();
    void invalidateCatalogCache().then(() => refreshCatalog()).catch(() => {});
  };

  // ==================== CONTENT MANAGEMENT STATE ====================
  const [contentFilter, setContentFilter] = useState<'all' | 'audio' | 'book' | 'pending'>('all');
  const [contentQuery, setContentQuery] = useState('');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [contentNotice, setContentNotice] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<{
    kind: 'audio' | 'book';
    id: string;
    title: string;
    native_title: string;
    language: string;
    extra: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const combinedItems = useMemo(() => {
    const q = contentQuery.trim().toLowerCase();
    const list: Array<{
      kind: 'audio' | 'book';
      id: string;
      title: string;
      nativeTitle?: string | null;
      status: string;
      language?: string | null;
      createdAt: string;
      extra?: string | null;
      href: string;
    }> = [
      ...tracks.map((t) => ({
        kind: 'audio' as const,
        id: t.id,
        title: t.title,
        nativeTitle: t.native_title,
        status: t.status || 'live',
        language: t.language,
        createdAt: t.created_at,
        extra: t.album_or_collection || t.poet_name || '',
        href: publicProfileHref,
      })),
      ...books.map((b) => ({
        kind: 'book' as const,
        id: b.id,
        title: b.title,
        nativeTitle: b.native_title,
        status: b.status || 'live',
        language: b.language,
        createdAt: b.created_at,
        extra: b.publisher || b.category || '',
        href: buildMainSiteHref(`/book/${b.id}`),
      })),
    ];

    return list
      .filter((item) => {
        if (contentFilter === 'audio' && item.kind !== 'audio') return false;
        if (contentFilter === 'book' && item.kind !== 'book') return false;
        if (contentFilter === 'pending' && item.status !== 'pending_ia_delete') return false;
        if (q && !item.title.toLowerCase().includes(q) && !(item.nativeTitle || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tracks, books, contentFilter, contentQuery, publicProfileHref]);

  const handleDeleteItem = async (kind: 'audio' | 'book', id: string) => {
    const key = `${kind}:${id}`;
    setDeletingKey(key);
    setContentNotice(null);
    const res = await deleteMediaViaEdgeFunction(session.access_token, kind, id);
    setDeletingKey(null);
    setConfirmDeleteKey(null);
    if (!res.ok) {
      setContentNotice(res.error || 'Could not remove this release.');
      return;
    }
    setContentNotice(
      res.status === 'pending_ia_delete'
        ? 'Hidden immediately from Taffarus. Internet Archive cleanup queued for retry.'
        : 'Release permanently removed from Taffarus and Internet Archive.'
    );
    loadUploads();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    const patch =
      editingItem.kind === 'audio'
        ? {
            title: editingItem.title.trim(),
            native_title: editingItem.native_title.trim() || null,
            language: editingItem.language,
            album_or_collection: editingItem.extra.trim() || null,
          }
        : {
            title: editingItem.title.trim(),
            native_title: editingItem.native_title.trim() || null,
            language: editingItem.language,
            publisher: editingItem.extra.trim() || null,
          };
    const res = await updateUploadedItemMetadata(editingItem.kind, editingItem.id, patch);
    setSavingEdit(false);
    if (res.error) {
      setContentNotice(res.error);
      return;
    }
    setEditingItem(null);
    setContentNotice('Metadata updated.');
    loadUploads();
  };

  // ==================== PROFILE SETTINGS STATE ====================
  const [editName, setEditName] = useState(profile.display_name);
  const [editRole, setEditRole] = useState<CreatorType>(profile.creator_type);
  const [editBio, setEditBio] = useState(profile.bio || '');
  const [editAvatar, setEditAvatar] = useState(profile.avatar_url || '');
  const [editBanner, setEditBanner] = useState(profile.banner_url || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMessage(null);
    const res = await updateCreatorProfile(profile.id, {
      display_name: editName.trim(),
      creator_type: editRole,
      bio: editBio.trim().slice(0, 500),
      avatar_url: editAvatar || null,
      banner_url: editBanner || null,
    });
    setSavingProfile(false);
    if (res.error || !res.profile) {
      setProfileMessage(res.error || 'Could not update profile.');
      return;
    }
    onProfileUpdated(res.profile);
    setProfileMessage('Profile saved and synced to your public scholar page.');
  };

  const handleProfileImage = (
    bucket: 'creator-avatars' | 'creator-banners',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setCropState({ bucket, file: picked });
  };

  const handleCropConfirmed = async (croppedFile: File) => {
    const activeCrop = cropState;
    setCropState(null);
    if (!activeCrop) return;
    setProfileMessage('Uploading image…');
    const res = await uploadCreatorImageAsset(profile.id, activeCrop.bucket, croppedFile);
    if (res.error || !res.publicUrl) {
      setProfileMessage(res.error || 'Image upload failed.');
      return;
    }
    if (activeCrop.bucket === 'creator-avatars') setEditAvatar(res.publicUrl);
    else setEditBanner(res.publicUrl);
    setProfileMessage('Image ready. Save profile changes to publish.');
  };

  const handleSignOut = async () => {
    await signOutCreator();
    onSignedOut();
  };

  const navItems: Array<{ id: StudioSection; label: string; icon: SolarIconName; path: string }> = [
    { id: 'dashboard', label: 'Overview', icon: 'widget', path: '/dashboard' },
    { id: 'content', label: 'Content', icon: 'music-library', path: '/content' },
    { id: 'analytics', label: 'Analytics', icon: 'graph-up', path: '/analytics' },
    { id: 'audience', label: 'Audience', icon: 'users-group', path: '/audience' },
    { id: 'community', label: 'Community', icon: 'chat-dots', path: '/community' },
    { id: 'upload', label: 'Upload', icon: 'cloud-upload', path: '/upload' },
    { id: 'profile', label: 'Profile', icon: 'user', path: '/profile' },
  ];

  const isAnalyticsSection =
    section === 'dashboard' ||
    section === 'content' ||
    section === 'analytics' ||
    section === 'audience' ||
    section === 'community';

  const openTrackAnalytics = useCallback(
    (trackId: string) => {
      onNavigateCreator(`/analytics/track/${encodeURIComponent(trackId)}`);
    },
    [onNavigateCreator]
  );

  const openPublicTrack = useCallback((trackId: string) => {
    if (typeof window !== 'undefined') {
      window.location.assign(buildMainSiteHref(`/track/${encodeURIComponent(trackId)}`));
    }
  }, []);

  const sidebarBg = studioPalette.sidebar;
  const topbarBg = studioPalette.canvas;

  return (
    <div
      className="taffarus-studio-root"
      data-studio-theme={studioTheme}
      style={{
        minHeight: '100dvh',
        backgroundColor: studioPalette.canvas,
        color: studioPalette.textPrimary,
        colorScheme: studioTheme,
        fontFamily: studioPalette.fontSans,
        display: 'flex',
        flexDirection: isDesktop ? 'row' : 'column',
      }}
    >
      {/* Desktop Left Sidebar */}
      {isDesktop ? (
        <aside
          style={{
            width: 236,
            flexShrink: 0,
            backgroundColor: sidebarBg,
            borderRight: `1px solid ${studioPalette.border}`,
            display: 'flex',
            flexDirection: 'column',
            padding: '20px 12px 16px',
            position: 'sticky',
            top: 0,
            height: '100dvh',
            boxSizing: 'border-box',
          }}
        >
          <button
            type="button"
            onClick={() => onNavigateCreator('/')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '2px 10px 22px',
              background: 'transparent',
              border: 'none',
              color: studioPalette.textPrimary,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <LawaihMarkSvg size={24} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                Taffarus Studio
              </div>
              <div style={{ fontSize: 11.5, color: studioPalette.textMuted, fontWeight: 500, marginTop: 1 }}>
                Creator workspace
              </div>
            </div>
          </button>

          <nav aria-label="Studio navigation" style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="studio-nav-item"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigateCreator(item.path)}
                  style={{
                    height: 40,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: active ? studioPalette.hover : 'transparent',
                    color: active ? studioPalette.textPrimary : studioPalette.textSecondary,
                    fontSize: 13.5,
                    fontWeight: active ? 600 : 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 140ms ease, color 140ms ease',
                  }}
                >
                  <SolarIcon
                    name={item.icon}
                    weight={active ? 'BoldDuotone' : 'LineDuotone'}
                    size={19}
                    color={active ? studioPalette.textPrimary : studioPalette.textSecondary}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {profile.role === 'admin' ? (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${studioPalette.border}` }}>
                <button
                  type="button"
                  className="studio-nav-item"
                  onClick={() => onNavigateCreator('/admin')}
                  style={{
                    width: '100%',
                    height: 40,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: studioPalette.textSecondary,
                    fontSize: 13.5,
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <SolarIcon name="shield-check" weight="LineDuotone" size={19} color={studioPalette.textPrimary} />
                  <span>Admin Console</span>
                </button>
              </div>
            ) : null}
          </nav>

          {/* Clean Borderless Sidebar Account Footer */}
          <div
            style={{
              padding: '14px 8px 4px',
              borderTop: `1px solid ${studioPalette.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9999,
                  backgroundColor: studioPalette.surface2,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: studioPalette.textMuted,
                }}
              >
                {profile.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.display_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <SolarIcon name="user" weight="LineDuotone" size={18} color="currentColor" />
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 13,
                    fontWeight: 600,
                    color: studioPalette.textPrimary,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {formatMinimalProfileName(profile.display_name, 20)}
                  </span>
                  {profile.is_verified ? <VerifiedTick size={14} color={studioPalette.textPrimary} /> : null}
                </div>
                <div style={{ fontSize: 11.5, color: studioPalette.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profile.creator_type}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <a
                href={publicProfileHref}
                className="studio-btn-subtle"
                style={{
                  height: 32,
                  padding: '0 8px',
                  marginLeft: -8,
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  fontSize: 12.5,
                  fontWeight: 500,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <SolarIcon name="external-link" weight="LineDuotone" size={14} color="currentColor" />
                <span>Public page</span>
              </a>
              <button
                type="button"
                className="studio-btn-subtle"
                onClick={handleSignOut}
                style={{
                  height: 32,
                  padding: '0 8px',
                  marginRight: -8,
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <SolarIcon name="logout" weight="LineDuotone" size={14} color="currentColor" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </aside>
      ) : (
        /* Mobile Top Header */
        <header
          style={{
            height: 56,
            padding: '0 16px',
            backgroundColor: sidebarBg,
            borderBottom: `1px solid ${studioPalette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: Z_INDEX.STICKY_HEADER,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LawaihMarkSvg size={22} />
            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em', color: studioPalette.textPrimary }}>Taffarus Studio</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              aria-label="Switch Studio theme"
              onClick={toggleStudioTheme}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: 'none',
                backgroundColor: 'transparent',
                color: studioPalette.textSecondary,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <SolarIcon name={studioTheme === 'dark' ? 'sun' : 'moon'} weight="LineDuotone" size={18} color="currentColor" />
            </button>
            {profile.role === 'admin' ? (
              <button
                type="button"
                aria-label="Admin Console"
                onClick={() => onNavigateCreator('/admin')}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textPrimary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SolarIcon name="shield-check" weight="LineDuotone" size={18} color="currentColor" />
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Sign out"
              onClick={handleSignOut}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: 'none',
                backgroundColor: 'transparent',
                color: studioPalette.textSecondary,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <SolarIcon name="logout" weight="LineDuotone" size={18} color="currentColor" />
            </button>
          </div>
        </header>
      )}

      {/* Right Column: Integrated Studio Top Bar + Main Stage */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {isAnalyticsSection ? (
          <div
            data-testid="creator-studio-analytics-toolbar"
            style={{
              position: isDesktop ? 'sticky' : 'relative',
              top: 0,
              zIndex: 20,
              minHeight: 56,
              padding: isDesktop ? '0 36px' : '10px 16px',
              backgroundColor: topbarBg,
              borderBottom: `1px solid ${studioPalette.border}`,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: studioPalette.textPrimary,
                }}
              >
                {navItems.find((n) => n.id === section)?.label ?? 'Studio'}
              </span>
              <span style={{ color: studioPalette.textMuted, fontSize: 13 }} aria-hidden="true">
                /
              </span>
              <select
                aria-label="Analytics date range"
                value={studioRange}
                onChange={(e) => handleStudioRangeChange(e.target.value as StudioDateRange)}
                style={{
                  height: 32,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: `1px solid ${studioPalette.border}`,
                  backgroundColor: studioPalette.surface1,
                  color: studioPalette.textPrimary,
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {STUDIO_RANGES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {studioRange === 'custom' ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="date"
                    aria-label="Custom start date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    style={{
                      height: 30,
                      padding: '0 8px',
                      borderRadius: 7,
                      border: `1px solid ${studioPalette.border}`,
                      backgroundColor: studioPalette.surface1,
                      color: studioPalette.textPrimary,
                      fontSize: 12,
                    }}
                  />
                  <span style={{ fontSize: 11, color: studioPalette.textMuted }}>to</span>
                  <input
                    type="date"
                    aria-label="Custom end date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    style={{
                      height: 30,
                      padding: '0 8px',
                      borderRadius: 7,
                      border: `1px solid ${studioPalette.border}`,
                      backgroundColor: studioPalette.surface1,
                      color: studioPalette.textPrimary,
                      fontSize: 12,
                    }}
                  />
                </div>
              ) : null}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="studio-btn-subtle"
                aria-label="Open Studio command palette"
                onClick={() => setCmdOpen(true)}
                style={{
                  height: 34,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <SolarIcon name="command" weight="LineDuotone" size={16} color="currentColor" />
                <span>Jump</span>
              </button>
              <button
                type="button"
                className="studio-btn-subtle"
                aria-label="Export CSV"
                onClick={() =>
                  downloadAnalyticsExport('csv', {
                    range: studioRange,
                    overview: overviewData,
                    audience: audienceData,
                    content: contentData,
                  })
                }
                style={{
                  height: 34,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <SolarIcon name="export" weight="LineDuotone" size={16} color="currentColor" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                className="studio-btn-subtle"
                aria-label="Export JSON"
                onClick={() =>
                  downloadAnalyticsExport('json', {
                    range: studioRange,
                    overview: overviewData,
                    audience: audienceData,
                    content: contentData,
                  })
                }
                style={{
                  height: 34,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                JSON
              </button>
              <NotificationCenter
                userId={profile.id}
                palette={studioPalette}
                onNavigate={(p) => {
                  if (p === '/studio/community') onNavigateCreator('/community');
                  else if (typeof window !== 'undefined') window.location.assign(buildMainSiteHref(p));
                }}
              />
              <button
                type="button"
                className="studio-btn-subtle"
                aria-label="Switch Studio analytics theme"
                onClick={toggleStudioTheme}
                title={studioTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: studioPalette.textSecondary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SolarIcon
                  name={studioTheme === 'dark' ? 'sun' : 'moon'}
                  weight="LineDuotone"
                  size={18}
                  color="currentColor"
                />
              </button>
            </div>
          </div>
        ) : null}

      {/* Main Content Stage */}
      <main
        style={{
          flex: 1,
          padding: isDesktop ? '32px 36px 80px' : '22px 16px 96px',
          maxWidth: 1200,
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {moderationAlerts.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
            {moderationAlerts.map((alert) => (
              <div
                key={alert.id}
                role="alert"
                style={{
                  borderBottom: `1px solid ${studioPalette.borderStrong}`,
                  padding: '10px 0 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: studioPalette.textPrimary,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <SolarIcon name="danger-circle" weight="BoldDuotone" size={16} color="currentColor" />
                    <span>{alert.title}</span>
                  </div>
                  <div style={{ fontSize: 13, color: studioPalette.textSecondary, marginTop: 2 }}>{alert.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissAlert(alert.id)}
                  style={{
                    height: 30,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: `1px solid ${studioPalette.borderStrong}`,
                    backgroundColor: 'transparent',
                    color: studioPalette.textPrimary,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {/* ==================== DASHBOARD (REAL-TIME OVERVIEW) ==================== */}
        {section === 'dashboard' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
              <div>
                <h1 style={{ margin: 0, fontSize: isDesktop ? 28 : 22, fontWeight: 700, letterSpacing: '-0.03em', color: studioPalette.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Assalamu Alaikum, {formatMinimalProfileName(profile.display_name, 22)}
                </h1>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 13, color: studioPalette.textSecondary }}>
                  {profile.is_verified ? (
                    <>
                      <VerifiedTick size={15} color={studioPalette.textPrimary} />
                      <span>Verified creator</span>
                    </>
                  ) : (
                    <span>Standard account · Verification pending</span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => {
                    setUploadTab('audio');
                    onNavigateCreator('/upload');
                  }}
                  style={{
                    height: 38,
                    padding: '0 20px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: studioPalette.accent,
                    color: studioPalette.accentOn,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  <SolarIcon name="cloud-upload" weight="BoldDuotone" size={16} color="currentColor" />
                  <span>Upload release</span>
                </button>
                <a
                  href={publicProfileHref}
                  className="studio-btn-subtle"
                  style={{
                    height: 38,
                    padding: '0 14px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: studioPalette.textPrimary,
                    fontSize: 13,
                    fontWeight: 500,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>View profile</span>
                  <SolarIcon name="external-link" weight="LineDuotone" size={15} color="currentColor" />
                </a>
              </div>
            </div>

            {/* Real-Time Monochrome Studio Overview */}
            <div data-testid="creator-studio-overview-analytics">
              <OverviewPage
                palette={studioPalette}
                creatorId={profile.id}
                data={overviewData}
                loading={overviewLoading}
                error={overviewError}
                onRetry={() => void loadStudioOverview()}
                onOpenTrackAnalytics={openTrackAnalytics}
                onSelectFormat={(fmt) => {
                  setContentFormat(fmt);
                  setAnalyticsTab('content');
                  onNavigateCreator('/analytics');
                }}
              />
            </div>

            {/* Catalog & Daily Quota Strip (open row, zero cards) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop ? 'repeat(4, 1fr)' : 'repeat(2, 1fr)',
                gap: 24,
                paddingTop: 28,
                borderTop: `1px solid ${studioPalette.border}`,
              }}
            >
              {[
                { label: 'Published audio', value: String(tracks.filter((t) => t.status === 'live').length), sub: 'Quran, Naat & Bayans' },
                { label: 'Published Kutub', value: String(books.filter((b) => b.status === 'live').length), sub: 'Sunni PDF books' },
                { label: 'Daily quota used', value: `${todayUploadsCount} / ${profile.daily_upload_limit}`, sub: 'Resets every 24h UTC' },
                {
                  label: 'Verification status',
                  value: profile.is_verified ? 'Verified' : 'Standard',
                  sub: profile.is_verified ? 'Blue Tick active' : 'Reviewed by Taffarus',
                },
              ].map((stat) => (
                <div key={stat.label}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: studioPalette.textSecondary }}>
                    {stat.label}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.025em', marginTop: 6, color: studioPalette.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
                    {stat.value}
                  </div>
                  <div style={{ fontSize: 12, color: studioPalette.textMuted, marginTop: 3 }}>
                    {stat.sub}
                  </div>
                </div>
              ))}
            </div>

            {/* Recent Releases (open hairline rows, zero boxes) */}
            <section style={{ paddingTop: 28, borderTop: `1px solid ${studioPalette.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, letterSpacing: '-0.015em', color: studioPalette.textPrimary }}>Recent uploads</h2>
                <button
                  type="button"
                  onClick={() => onNavigateCreator('/content')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: studioPalette.textSecondary,
                    fontSize: 13,
                    fontWeight: 500,
                    fontVariantNumeric: 'tabular-nums',
                    cursor: 'pointer',
                  }}
                >
                  Manage all ({tracks.length + books.length})
                </button>
              </div>

              {loadingUploads ? (
                <div style={{ color: studioPalette.textSecondary, fontSize: 13.5, padding: '16px 0' }}>
                  Loading your catalog…
                </div>
              ) : combinedItems.length === 0 ? (
                <div style={{ padding: '28px 0', textAlign: 'left' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6, color: studioPalette.textPrimary }}>
                    No releases published yet
                  </div>
                  <div style={{ fontSize: 13.5, color: studioPalette.textSecondary, marginBottom: 16 }}>
                    Upload your first Quran Tilawat, Naat Sharif, Bayan, or classical Sunni PDF book.
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateCreator('/upload')}
                    style={{
                      height: 38,
                      padding: '0 22px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: studioPalette.accent,
                      color: studioPalette.accentOn,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Upload your first item
                  </button>
                </div>
              ) : (
                <div>
                  {combinedItems.slice(0, 6).map((item) => (
                    <div
                      key={`${item.kind}:${item.id}`}
                      className="studio-table-row"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                        padding: '13px 0',
                        borderBottom: `1px solid ${studioPalette.border}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <span style={{ color: studioPalette.textSecondary, display: 'inline-flex', flexShrink: 0 }}>
                          <SolarIcon
                            name={item.kind === 'audio' ? 'music' : 'book'}
                            weight="LineDuotone"
                            size={19}
                            color="currentColor"
                          />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: studioPalette.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.title}
                          </div>
                          <div style={{ fontSize: 12, color: studioPalette.textMuted, marginTop: 2 }}>
                            {item.kind === 'audio' ? 'Audio' : 'PDF book'} · {item.language || 'Arabic/Urdu'} ·{' '}
                            {new Date(item.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: item.status === 'live' ? studioPalette.textPrimary : studioPalette.textMuted,
                          textTransform: 'capitalize',
                          flexShrink: 0,
                        }}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}

        {/* ==================== UPLOAD ==================== */}
        {section === 'upload' ? (
          <div style={{ maxWidth: 760 }}>
            <h1 style={{ margin: '0 0 8px', fontSize: 32, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Publish to Taffarus
            </h1>
            <p style={{ margin: '0 0 20px', color: ENCORE.textSecondary, fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
              Daily quota remaining: <strong style={{ color: LAWAIH_TOKENS.textPrimary }}>{Math.max(0, profile.daily_upload_limit - todayUploadsCount)}</strong> of {profile.daily_upload_limit}
            </p>

            {/* Tab Switcher */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
              {(['audio', 'book'] as const).map((tab) => {
                const active = uploadTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setUploadTab(tab);
                      setFile(null);
                      setIsVideoFile(false);
                      setUploadAsClip(false);
                      setDurationSec(0);
                      setUploadError(null);
                      setUploadSuccess(null);
                    }}
                    style={{
                      height: 44,
                      padding: '0 24px',
                      borderRadius: 9999,
                      border: active ? 'none' : `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: active ? ENCORE.accentPrimary : 'transparent',
                      color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {tab === 'audio' ? 'Upload audio / clip (MP3, M4A, MP4)' : 'Upload Sunni book (PDF)'}
                  </button>
                );
              })}
            </div>

            {uploadError ? (
              <div
                role="alert"
                style={{
                  marginBottom: 16,
                  padding: '12px 16px',
                  borderRadius: 8,
                  backgroundColor: ENCORE.stateDangerSurface,
                  border: `1px solid ${ENCORE.stateDanger}`,
                  color: ENCORE.stateDanger,
                  fontSize: 14,
                }}
              >
                {uploadError}
              </div>
            ) : null}

            {uploadSuccess ? (
              <div
                role="status"
                aria-live="polite"
                style={{
                  marginBottom: 24,
                  padding: 16,
                  borderRadius: 8,
                  backgroundColor: ENCORE.stateSuccessSurface,
                  border: `1px solid ${ENCORE.stateSuccess}`,
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 600, color: ENCORE.stateSuccess, marginBottom: 8 }}>
                  Published: {uploadSuccess.title}
                </div>
                <div style={{ fontSize: 14, color: ENCORE.textPrimary, lineHeight: 1.55, marginBottom: 12 }}>
                  {uploadSuccess.notice}
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <a
                    href={uploadSuccess.publicUrl || publicProfileHref}
                    style={{
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9999,
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    Open on Taffarus
                  </a>
                  <button
                    type="button"
                    onClick={() => onNavigateCreator('/content')}
                    style={{
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      background: 'transparent',
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    View in My content
                  </button>
                </div>
              </div>
            ) : null}

            <form
              onSubmit={handleUploadSubmit}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 24,
              }}
            >
              {/* File Dropzone */}
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>
                  {uploadTab === 'audio'
                    ? 'Audio or short video file'
                    : 'PDF manuscript'}
                </div>
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '32px 16px',
                    borderRadius: 10,
                    border: file ? `1.5px solid ${studioPalette.accent}` : `1.5px dashed ${studioPalette.borderStrong}`,
                    backgroundColor: studioPalette.surface1,
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  <SolarIcon
                    name={
                      uploadTab === 'book'
                        ? 'document'
                        : isVideoFile
                        ? 'videocam'
                        : 'music'
                    }
                    weight={file ? 'BoldDuotone' : 'LineDuotone'}
                    size={28}
                    color={file ? studioPalette.textPrimary : studioPalette.textSecondary}
                  />
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {file
                      ? file.name
                      : `Choose ${uploadTab === 'audio' ? 'audio or video' : 'PDF'} file`}
                  </div>
                  <div style={{ fontSize: 12, color: studioPalette.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                    {file
                      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB${durationSec > 0 ? ` · ${Math.floor(durationSec / 60)}m ${durationSec % 60}s` : ''}`
                      : uploadTab === 'audio'
                      ? 'MP3, M4A, MP4, WebM, MOV, max 50 MB'
                      : 'PDF, max 50 MB'}
                  </div>
                  <input
                    type="file"
                    accept={
                      uploadTab === 'audio'
                        ? '.mp3,.m4a,.mp4,.webm,.mov,audio/mpeg,audio/mp4,video/mp4,video/webm,video/quicktime'
                        : '.pdf,application/pdf'
                    }
                    onChange={handleMediaFileChange}
                    style={{ display: 'none' }}
                  />
                </label>

                {uploadTab === 'audio' && isVideoFile ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: `1px solid ${studioPalette.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    {(durationSec > 0 && durationSec <= 45) || uploadAsClip ? (
                      <div
                        data-short-video-badge="1"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          color: studioPalette.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        <SolarIcon name="film" weight="BoldDuotone" size={16} color={studioPalette.textPrimary} />
                        <span>Short video (&le;45s), publishes to Clips</span>
                      </div>
                    ) : null}

                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        color: LAWAIH_TOKENS.textPrimary,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={uploadAsClip}
                        onChange={(ev) => setUploadAsClip(ev.target.checked)}
                      />
                      <span>Upload as Clip (publish to Clips feed)</span>
                    </label>
                  </div>
                ) : null}
              </div>

              {/* Title + Native RTL Title */}
              <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap: 16 }}>
                <div>
                  <label htmlFor="upload-title" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    Title (English / romanized) *
                  </label>
                  <input
                    id="upload-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={uploadTab === 'audio' ? 'e.g. Mustafa Jaan-e-Rehmat' : 'e.g. Bahar-e-Shariat Vol. 1'}
                    style={{
                      width: '100%',
                      height: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 14,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="upload-native-title" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    Arabic / Urdu title (optional)
                  </label>
                  <input
                    id="upload-native-title"
                    type="text"
                    dir="auto"
                    value={nativeTitle}
                    onChange={(e) => setNativeTitle(e.target.value)}
                    placeholder="مصطفیٰ جانِ رحمت / بہارِ شریعت"
                    style={{
                      width: '100%',
                      height: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 14,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {/* Category/Subject + Language */}
              <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap: 16 }}>
                <div>
                  <label htmlFor="upload-cat" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    {uploadTab === 'audio' ? 'Category *' : 'Subject / section *'}
                  </label>
                  {uploadTab === 'audio' ? (
                    <select
                      id="upload-cat"
                      value={categorySlug}
                      onChange={(e) => setCategorySlug(e.target.value)}
                      style={{
                        width: '100%',
                        height: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    >
                      {AUDIO_CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      id="upload-cat"
                      value={bookSubject}
                      onChange={(e) => setBookSubject(e.target.value)}
                      style={{
                        width: '100%',
                        height: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    >
                      {BOOK_SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label htmlFor="upload-lang" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    Language *
                  </label>
                  <select
                    id="upload-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    style={{
                      width: '100%',
                      height: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 14,
                    }}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Attribution Mode (open hairline section, zero nested boxes) */}
              <div
                style={{
                  paddingTop: 20,
                  borderTop: `1px solid ${studioPalette.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600 }}>Attribution</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    aria-pressed={attributionMode === 'self'}
                    onClick={() => setAttributionMode('self')}
                    style={{
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: attributionMode === 'self' ? 'none' : `1px solid ${studioPalette.borderStrong}`,
                      backgroundColor: attributionMode === 'self' ? studioPalette.accent : 'transparent',
                      color: attributionMode === 'self' ? studioPalette.accentOn : studioPalette.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Publish under my profile ({profile.display_name})
                  </button>
                  <button
                    type="button"
                    aria-pressed={attributionMode === 'scholar'}
                    onClick={() => setAttributionMode('scholar')}
                    style={{
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: attributionMode === 'scholar' ? 'none' : `1px solid ${studioPalette.borderStrong}`,
                      backgroundColor: attributionMode === 'scholar' ? studioPalette.accent : 'transparent',
                      color: attributionMode === 'scholar' ? studioPalette.accentOn : studioPalette.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Publish on behalf of an existing {uploadTab === 'audio' ? 'scholar' : 'author'}
                  </button>
                </div>

                {attributionMode === 'scholar' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      type="text"
                      aria-label={`Filter existing ${uploadTab === 'audio' ? 'scholars' : 'authors'}`}
                      autoComplete="off"
                      value={scholarSearch}
                      onChange={(e) => setScholarSearch(e.target.value)}
                      placeholder={`Filter existing ${uploadTab === 'audio' ? 'scholars' : 'authors'}…`}
                      style={{
                        height: 40,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    />
                    <select
                      aria-label={`Select ${uploadTab === 'audio' ? 'scholar or Qari' : 'book author'}`}
                      value={uploadTab === 'audio' ? selectedReciterId : selectedAuthorId}
                      onChange={(e) =>
                        uploadTab === 'audio'
                          ? setSelectedReciterId(e.target.value)
                          : setSelectedAuthorId(e.target.value)
                      }
                      style={{
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    >
                      <option value="">
                        Select {uploadTab === 'audio' ? 'scholar / Qari' : 'book author'}
                      </option>
                      {uploadTab === 'audio'
                        ? filteredReciters.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))
                        : filteredAuthors.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                    </select>
                  </div>
                ) : null}
              </div>

              {/* Conditional Quran Surah Selector (Required for Quran Tilawat) */}
              {uploadTab === 'audio' && categorySlug === 'quran' ? (
                <div>
                  <label htmlFor="upload-surah" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    Surah number * (loads authentic Mushaf & Kanz-ul-Iman follow-along)
                  </label>
                  <select
                    id="upload-surah"
                    required
                    value={surahNumber}
                    onChange={(e) => setSurahNumber(e.target.value)}
                    style={{
                      width: '100%',
                      height: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 14,
                    }}
                  >
                    <option value="">Select Surah (1–114)</option>
                    {SURAH_NAMES.map((sName, idx) => (
                      <option key={idx + 1} value={String(idx + 1)}>
                        {idx + 1}. Surah {sName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {/* Conditional Naat Kalam & Poet (open hairline section, zero nested boxes) */}
              {uploadTab === 'audio' && (categorySlug === 'naats' || categorySlug === 'nasheeds') ? (
                <div
                  style={{
                    paddingTop: 20,
                    borderTop: `1px solid ${studioPalette.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    Attach kalam / lyrics (optional)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1fr 160px' : '1fr', gap: 12 }}>
                    <input
                      type="text"
                      aria-label="Poet name"
                      dir="auto"
                      value={poetName}
                      onChange={(e) => setPoetName(e.target.value)}
                      placeholder="Poet name (e.g. Imam Ahmad Raza Khan)"
                      style={{
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    />
                    <select
                      aria-label="Kalam language"
                      value={kalamLang}
                      onChange={(e) => setKalamLang(e.target.value as 'ur' | 'ar' | 'en')}
                      style={{
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgEditorial,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                      }}
                    >
                      <option value="ur">Urdu (Nastaliq)</option>
                      <option value="ar">Arabic</option>
                      <option value="en">English / Roman</option>
                    </select>
                  </div>
                  <textarea
                    aria-label="Kalam or lyrics text"
                    rows={5}
                    dir="auto"
                    value={kalamText}
                    onChange={(e) => setKalamText(e.target.value)}
                    placeholder="Paste Urdu or Arabic stanzas (optional [mm:ss] LRC timestamps supported)…"
                    style={{
                      width: '100%',
                      padding: 12,
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      backgroundColor: LAWAIH_TOKENS.bgEditorial,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 16,
                      lineHeight: kalamLang === 'ur' ? 2.2 : 1.7,
                      fontFamily:
                        kalamLang === 'ur'
                          ? "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif"
                          : undefined,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              ) : null}

              {/* Extra Metadata + Cover Artwork */}
              <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap: 16 }}>
                {uploadTab === 'audio' ? (
                  <div>
                    <label htmlFor="upload-collection" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                      Series / album / collection (optional)
                    </label>
                    <input
                      id="upload-collection"
                      type="text"
                      value={collection}
                      onChange={(e) => setCollection(e.target.value)}
                      placeholder="e.g. Ramadan 1447 Majalis"
                      style={{
                        width: '100%',
                        height: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 12 }}>
                    <div>
                      <label htmlFor="upload-publisher" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                        Publisher (optional)
                      </label>
                      <input
                        id="upload-publisher"
                        type="text"
                        value={publisher}
                        onChange={(e) => setPublisher(e.target.value)}
                        placeholder="e.g. Maktaba-tul-Madina"
                        style={{
                          width: '100%',
                          height: 44,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: `1px solid ${ENCORE.borderStrong}`,
                          backgroundColor: LAWAIH_TOKENS.bgBase,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 14,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="upload-pages" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                        Pages
                      </label>
                      <input
                        id="upload-pages"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={pageCount}
                        onChange={(e) => setPageCount(e.target.value)}
                        placeholder="480"
                        style={{
                          width: '100%',
                          height: 44,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: `1px solid ${ENCORE.borderStrong}`,
                          backgroundColor: LAWAIH_TOKENS.bgBase,
                          color: LAWAIH_TOKENS.textPrimary,
                          fontSize: 14,
                          fontVariantNumeric: 'tabular-nums',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                    Cover artwork (optional WebP ≤ 250 KB)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <label
                      style={{
                        height: 44,
                        padding: '0 16px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        cursor: uploadingCover ? 'wait' : 'pointer',
                      }}
                    >
                      <span>{uploadingCover ? 'Compressing…' : coverUrl ? 'Cover ready (change)' : 'Upload cover'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleCoverUpload}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt="Cover preview"
                        style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover' }}
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label htmlFor="upload-desc" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                  Notes / description (optional)
                </label>
                <textarea
                  id="upload-desc"
                  rows={3}
                  dir="auto"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Context, edition details, or lecture date…"
                  style={{
                    width: '100%',
                    padding: 12,
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderStrong}`,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Mandatory Rights & Doctrinal Checkbox */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  paddingTop: 20,
                  borderTop: `1px solid ${studioPalette.border}`,
                  cursor: 'pointer',
                  fontSize: 14,
                  lineHeight: 1.55,
                  color: studioPalette.textSecondary,
                }}
              >
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16, accentColor: studioPalette.accent }}
                />
                <span>
                  I confirm that I own or have permission to upload this content, it contains{' '}
                  <strong style={{ color: studioPalette.textPrimary }}>no musical instruments or unlawful material</strong>, and I agree to the Taffarus{' '}
                  <a
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: studioPalette.accent, textDecoration: 'underline' }}
                  >
                    Terms of Use
                  </a>{' '}
                  and{' '}
                  <a
                    href="/dmca"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: studioPalette.accent, textDecoration: 'underline' }}
                  >
                    Copyright/DMCA Policy
                  </a>
                  .
                </span>
              </label>

              {/* Progress Bar */}
              {uploading ? (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8, fontVariantNumeric: 'tabular-nums' }}>
                    <span>Uploading…</span>
                    <span style={{ fontWeight: 600 }}>{uploadProgress}%</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 9999, backgroundColor: LAWAIH_TOKENS.bgCharcoal, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${uploadProgress}%`,
                        height: '100%',
                        backgroundColor: ENCORE.accentPrimary,
                        transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
                      }}
                    />
                  </div>
                </div>
              ) : null}

              <div>
                <button
                  type="submit"
                  disabled={uploading || !file || !rightsConfirmed}
                  style={{
                    height: 50,
                    padding: '0 32px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 16,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    cursor: uploading ? 'wait' : !file || !rightsConfirmed ? 'not-allowed' : 'pointer',
                    opacity: uploading || !file || !rightsConfirmed ? 0.5 : 1,
                  }}
                >
                  {uploading ? `Uploading (${uploadProgress}%)…` : 'Publish release'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* ==================== MY CONTENT ==================== */}
        {section === 'content' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 650, letterSpacing: '-0.02em', color: studioPalette.textPrimary }}>
                  My content
                </h1>
                <div
                  role="tablist"
                  aria-label="Content view mode"
                  style={{
                    display: 'inline-flex',
                    backgroundColor: studioPalette.surface2,
                    borderRadius: 8,
                    padding: 3,
                    gap: 2,
                  }}
                >
                  {(
                    [
                      { id: 'analytics', label: 'Analytics' },
                      { id: 'catalog', label: `Catalog (${tracks.length + books.length})` },
                    ] as const
                  ).map((mode) => {
                    const active = contentViewMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setContentViewMode(mode.id)}
                        style={{
                          height: 28,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: 'none',
                          backgroundColor: active ? studioPalette.surface1 : 'transparent',
                          color: active ? studioPalette.textPrimary : studioPalette.textSecondary,
                          fontSize: 12.5,
                          fontWeight: active ? 600 : 500,
                          cursor: 'pointer',
                          boxShadow: active ? (studioTheme === 'light' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none') : 'none',
                        }}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateCreator('/upload')}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: studioPalette.accent,
                  color: studioPalette.accentOn,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                + New upload
              </button>
            </div>

            {contentViewMode === 'analytics' ? (
              <div data-testid="creator-studio-content-analytics">
                <ContentManagerPage
                  palette={studioPalette}
                  creatorId={profile.id}
                  accessToken={session.access_token}
                  onOpenTrackAnalytics={openTrackAnalytics}
                  onOpenPublicTrack={openPublicTrack}
                />
              </div>
            ) : null}

            {contentViewMode === 'catalog' ? (
            <>

            {contentNotice ? (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '12px 16px',
                  borderRadius: 8,
                  backgroundColor: LAWAIH_TOKENS.bgEditorial,
                  border: `1px solid ${ENCORE.borderHover}`,
                  fontSize: 14,
                  color: LAWAIH_TOKENS.textPrimary,
                }}
              >
                {contentNotice}
              </div>
            ) : null}

            {/* Filters + Search */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'all', label: `All (${tracks.length + books.length})` },
                    { id: 'audio', label: `Audio (${tracks.length})` },
                    { id: 'book', label: `Books (${books.length})` },
                    { id: 'pending', label: 'Pending IA delete' },
                  ] as const
                ).map((f) => {
                  const active = contentFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setContentFilter(f.id)}
                      style={{
                        height: 36,
                        padding: '0 16px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: active ? ENCORE.accentPrimary : LAWAIH_TOKENS.bgCharcoal,
                        color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                        fontSize: 13,
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        cursor: 'pointer',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <input
                type="search"
                aria-label="Filter releases by title"
                autoComplete="off"
                value={contentQuery}
                onChange={(e) => setContentQuery(e.target.value)}
                placeholder="Filter by title…"
                style={{
                  height: 38,
                  width: isDesktop ? 260 : '100%',
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${ENCORE.borderStrong}`,
                  backgroundColor: LAWAIH_TOKENS.bgEditorial,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 14,
                }}
              />
            </div>

            {loadingUploads ? (
              <div style={{ color: studioPalette.textSecondary, padding: '24px 0' }}>Loading releases…</div>
            ) : combinedItems.length === 0 ? (
              <div
                style={{
                  padding: '44px 0',
                  borderTop: `1px solid ${studioPalette.border}`,
                  textAlign: 'center',
                  color: studioPalette.textSecondary,
                }}
              >
                No matching uploads found.
              </div>
            ) : (
              <div style={{ borderTop: `1px solid ${studioPalette.border}` }}>
                {combinedItems.map((item) => {
                  const key = `${item.kind}:${item.id}`;
                  const isDeleting = deletingKey === key;
                  const isConfirming = confirmDeleteKey === key;
                  return (
                    <div
                      key={key}
                      className="studio-table-row"
                      style={{
                        borderBottom: `1px solid ${studioPalette.border}`,
                        padding: '16px 0',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                      }}
                    >
                      <div style={{ minWidth: 220, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              textTransform: 'uppercase',
                              color: ENCORE.textPrimary,
                            }}
                          >
                            {item.kind === 'audio' ? 'Audio' : 'Book'}
                          </span>
                          <span style={{ color: ENCORE.textSubdued }}>·</span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: item.status === 'live' ? ENCORE.stateSuccess : ENCORE.stateWarning,
                            }}
                          >
                            {item.status}
                          </span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>{item.title}</div>
                        {item.nativeTitle ? (
                          <div dir="auto" style={{ fontSize: 14, color: ENCORE.textSecondary, marginTop: 2 }}>
                            {item.nativeTitle}
                          </div>
                        ) : null}
                        <div style={{ fontSize: 12, color: ENCORE.textSubdued, marginTop: 4 }}>
                          {item.language || 'Arabic/Urdu'} · Published {new Date(item.createdAt).toLocaleDateString()}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <a
                          href={item.href}
                          style={{
                            height: 34,
                            padding: '0 16px',
                            borderRadius: 9999,
                            border: `1px solid ${ENCORE.borderStrong}`,
                            color: LAWAIH_TOKENS.textPrimary,
                            fontSize: 12,
                            fontWeight: 600,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          Open
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingItem({
                              kind: item.kind,
                              id: item.id,
                              title: item.title,
                              native_title: item.nativeTitle || '',
                              language: item.language || 'Urdu',
                              extra: item.extra || '',
                            })
                          }
                          style={{
                            height: 34,
                            padding: '0 16px',
                            borderRadius: 9999,
                            border: `1px solid ${ENCORE.borderStrong}`,
                            background: 'transparent',
                            color: LAWAIH_TOKENS.textPrimary,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Edit
                        </button>
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteItem(item.kind, item.id)}
                              style={{
                                height: 34,
                                padding: '0 16px',
                                borderRadius: 9999,
                                border: 'none',
                                backgroundColor: ENCORE.stateDanger,
                                color: ENCORE.textInverse,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: isDeleting ? 'wait' : 'pointer',
                                opacity: isDeleting ? 0.5 : 1,
                              }}
                            >
                              {isDeleting
                                ? 'Deleting…'
                                : item.kind === 'book'
                                ? 'Delete book permanently'
                                : 'Delete track permanently'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              style={{
                                height: 34,
                                padding: '0 12px',
                                borderRadius: 9999,
                                border: 'none',
                                backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                                color: LAWAIH_TOKENS.textPrimary,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={
                              item.kind === 'book'
                                ? `Delete book permanently: ${item.title}`
                                : `Delete track permanently: ${item.title}`
                            }
                            onClick={() => setConfirmDeleteKey(key)}
                            style={{
                              height: 34,
                              padding: '0 16px',
                              borderRadius: 9999,
                              border: `1px solid ${ENCORE.stateDanger}`,
                              background: 'transparent',
                              color: ENCORE.stateDanger,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {item.kind === 'book' ? 'Delete book permanently' : 'Delete track permanently'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Edit Metadata Modal */}
            {editingItem ? (
              <div
                role="dialog"
                aria-modal="true"
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: Z_INDEX.MODAL_CONTENT,
                  backgroundColor: ENCORE.bgOverlay,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 16,
                }}
              >
                <form
                  onSubmit={handleSaveEdit}
                  style={{
                    width: '100%',
                    maxWidth: 480,
                    backgroundColor: ENCORE.bgElevated,
                    borderRadius: ENCORE.radiusPanel,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    boxShadow: ENCORE.shadowLg,
                    padding: 24,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                    overscrollBehavior: 'contain',
                  }}
                >
                  <div style={{ fontSize: 18, fontWeight: 600 }}>Edit release metadata</div>
                  <div>
                    <label htmlFor="edit-item-title" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Title</label>
                    <input
                      id="edit-item-title"
                      type="text"
                      required
                      value={editingItem.title}
                      onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                      style={{
                        width: '100%',
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-item-native-title" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                      Native Arabic / Urdu title
                    </label>
                    <input
                      id="edit-item-native-title"
                      type="text"
                      dir="auto"
                      value={editingItem.native_title}
                      onChange={(e) => setEditingItem({ ...editingItem, native_title: e.target.value })}
                      style={{
                        width: '100%',
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        color: LAWAIH_TOKENS.textPrimary,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label htmlFor="edit-item-lang" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Language</label>
                      <select
                        id="edit-item-lang"
                        value={editingItem.language}
                        onChange={(e) => setEditingItem({ ...editingItem, language: e.target.value })}
                        style={{
                          width: '100%',
                          height: 42,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: `1px solid ${ENCORE.borderStrong}`,
                          backgroundColor: LAWAIH_TOKENS.bgBase,
                          color: LAWAIH_TOKENS.textPrimary,
                        }}
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="edit-item-extra" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                        {editingItem.kind === 'audio' ? 'Collection / series' : 'Publisher'}
                      </label>
                      <input
                        id="edit-item-extra"
                        type="text"
                        value={editingItem.extra}
                        onChange={(e) => setEditingItem({ ...editingItem, extra: e.target.value })}
                        style={{
                          width: '100%',
                          height: 42,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: `1px solid ${ENCORE.borderStrong}`,
                          backgroundColor: LAWAIH_TOKENS.bgBase,
                          color: LAWAIH_TOKENS.textPrimary,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingTop: 8 }}>
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      style={{
                        height: 40,
                        padding: '0 16px',
                        borderRadius: 9999,
                        border: `1px solid ${ENCORE.borderStrong}`,
                        background: 'transparent',
                        color: LAWAIH_TOKENS.textPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      style={{
                        height: 40,
                        padding: '0 24px',
                        borderRadius: 9999,
                        border: 'none',
                        backgroundColor: ENCORE.accentPrimary,
                        color: ENCORE.accentOnPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: savingEdit ? 'wait' : 'pointer',
                        opacity: savingEdit ? 0.5 : 1,
                      }}
                    >
                      {savingEdit ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
            </>
            ) : null}
          </div>
        ) : null}

        {/* ==================== ANALYTICS ENGINE (5-TAB PARITY HUB + TRACK DRILL-DOWN) ==================== */}
        {section === 'analytics' ? (
          <div data-testid="creator-studio-track-analytics" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {analyticsTrackId ? (
              <TrackAnalyticsPage
                palette={studioPalette}
                trackId={analyticsTrackId}
                creatorId={profile.id}
                accessToken={session.access_token}
                initialRange={studioRange}
                dateOpts={dateOpts}
                onBack={() => onNavigateCreator('/analytics')}
              />
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    borderBottom: `1px solid ${studioPalette.border}`,
                    flexWrap: 'wrap',
                  }}
                >
                  <div role="tablist" aria-label="Creator analytics tabs" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(
                      [
                        { key: 'overview' as const, label: 'Overview' },
                        { key: 'content' as const, label: 'Content' },
                        { key: 'audience' as const, label: 'Audience' },
                        { key: 'engagement' as const, label: 'Engagement' },
                      ]
                    ).map((t) => {
                      const active = analyticsTab === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setAnalyticsTab(t.key)}
                          style={{
                            height: 40,
                            padding: '0 14px',
                            border: 'none',
                            borderBottom: active ? `2px solid ${studioPalette.accent}` : '2px solid transparent',
                            backgroundColor: 'transparent',
                            color: active ? studioPalette.textPrimary : studioPalette.textSecondary,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    aria-pressed={analyticsTab === 'advanced'}
                    onClick={() => setAnalyticsTab('advanced')}
                    style={{
                      height: 30,
                      padding: '0 12px',
                      marginBottom: 6,
                      borderRadius: 6,
                      border: `1px solid ${analyticsTab === 'advanced' ? studioPalette.accent : studioPalette.borderStrong}`,
                      backgroundColor: analyticsTab === 'advanced' ? studioPalette.surface2 : 'transparent',
                      color: analyticsTab === 'advanced' ? studioPalette.textPrimary : studioPalette.textSecondary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Advanced Mode
                  </button>
                </div>

                {analyticsTab === 'overview' ? (
                  <OverviewPage
                    palette={studioPalette}
                    creatorId={profile.id}
                    data={overviewData}
                    loading={overviewLoading}
                    error={overviewError}
                    onRetry={() => void loadStudioOverview()}
                    onOpenTrackAnalytics={openTrackAnalytics}
                    onSelectFormat={(fmt) => {
                      setContentFormat(fmt);
                      setAnalyticsTab('content');
                    }}
                  />
                ) : null}

                {analyticsTab === 'content' ? (
                  <ContentAnalyticsPage
                    palette={studioPalette}
                    format={contentFormat}
                    onChangeFormat={setContentFormat}
                    data={contentData}
                    loading={contentLoading}
                    error={contentError}
                    onRetry={() => void loadStudioContent()}
                    onOpenTrackAnalytics={openTrackAnalytics}
                  />
                ) : null}

                {analyticsTab === 'audience' ? (
                  <AudiencePage
                    palette={studioPalette}
                    data={audienceData}
                    loading={audienceLoading}
                    error={audienceError}
                    onRetry={() => void loadStudioAudience()}
                  />
                ) : null}

                {analyticsTab === 'engagement' ? (
                  <EngagementAnalyticsPage
                    palette={studioPalette}
                    data={overviewData}
                    loading={overviewLoading}
                    onOpenTrackAnalytics={openTrackAnalytics}
                  />
                ) : null}

                {analyticsTab === 'advanced' ? (
                  <AdvancedModePage
                    palette={studioPalette}
                    accessToken={session.access_token}
                    range={studioRange}
                    dateOpts={dateOpts}
                    overview={overviewData}
                    content={contentData}
                    audience={audienceData}
                    onOpenTrackAnalytics={openTrackAnalytics}
                  />
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {/* ==================== AUDIENCE INSIGHTS ==================== */}
        {section === 'audience' ? (
          <div data-testid="creator-studio-audience-analytics">
            <AudiencePage
              palette={studioPalette}
              data={audienceData}
              loading={audienceLoading}
              error={audienceError}
              onRetry={() => void loadStudioAudience()}
            />
          </div>
        ) : null}

        {/* ==================== COMMUNITY MODERATION ==================== */}
        {section === 'community' ? (
          <div data-testid="creator-studio-community-inbox">
            <CommunityPage
              palette={studioPalette}
              creatorId={profile.id}
              onOpenTrackAnalytics={openTrackAnalytics}
            />
          </div>
        ) : null}

        {/* ==================== PROFILE SETTINGS ==================== */}
        {section === 'profile' ? (
          <div style={{ maxWidth: 680 }}>
            <h1 style={{ margin: '0 0 20px', fontSize: 32, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Public profile
            </h1>

            {/* Shareable Permanent URL (open row, zero box) */}
            <div
              style={{
                marginBottom: 28,
                paddingBottom: 20,
                borderBottom: `1px solid ${studioPalette.border}`,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: studioPalette.textMuted, fontWeight: 500 }}>
                  Permanent scholar URL
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 600, marginTop: 4, color: studioPalette.textPrimary }}>
                  https://taffarus.com/scholar/{profile.slug || 'unclaimed'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`https://taffarus.com/scholar/${profile.slug || ''}`);
                    setCopiedUrl(true);
                    window.setTimeout(() => setCopiedUrl(false), 1800);
                  }}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${studioPalette.borderStrong}`,
                    background: 'transparent',
                    color: studioPalette.textPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <SolarIcon name={copiedUrl ? 'check-circle' : 'copy'} weight={copiedUrl ? 'BoldDuotone' : 'LineDuotone'} size={15} color="currentColor" />
                  <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
                </button>
                <a
                  href={publicProfileHref}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    backgroundColor: studioPalette.accent,
                    color: studioPalette.accentOn,
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>Open</span>
                  <SolarIcon name="external-link" weight="LineDuotone" size={14} color="currentColor" />
                </a>
              </div>
            </div>

            {profileMessage ? (
              <div
                role="status"
                aria-live="polite"
                style={{
                  marginBottom: 20,
                  paddingBottom: 12,
                  borderBottom: `1px solid ${studioPalette.borderStrong}`,
                  fontSize: 13.5,
                  color: studioPalette.textPrimary,
                }}
              >
                {profileMessage}
              </div>
            ) : null}

            <form
              onSubmit={handleProfileSave}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: 80,
                    height: 80,
                    borderRadius: 9999,
                    backgroundColor: studioPalette.surface2,
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: studioPalette.textMuted,
                  }}
                >
                  {editAvatar ? (
                    <img src={editAvatar} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <SolarIcon name="user" weight="LineDuotone" size={32} color="currentColor" />
                  )}
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <label
                    style={{
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <span>Update portrait</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleProfileImage('creator-avatars', e)}
                      style={{ display: 'none' }}
                    />
                  </label>
                  <label
                    style={{
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9999,
                      border: `1px solid ${ENCORE.borderStrong}`,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <span>Update banner</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleProfileImage('creator-banners', e)}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              {editBanner ? (
                <div style={{ height: 90, borderRadius: 8, overflow: 'hidden', backgroundColor: LAWAIH_TOKENS.bgBase }}>
                  <img src={editBanner} alt="Banner" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              ) : null}

              <div>
                <label htmlFor="profile-display-name" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                  Display name
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={80}
                  dir="auto"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderStrong}`,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label htmlFor="profile-role" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                  Creator role
                </label>
                <select
                  id="profile-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as CreatorType)}
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderStrong}`,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                  }}
                >
                  {CREATOR_TYPES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="profile-bio" style={{ display: 'block', marginBottom: 8, fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  Biography ({editBio.length}/500)
                </label>
                <textarea
                  id="profile-bio"
                  rows={4}
                  maxLength={500}
                  dir="auto"
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  style={{
                    width: '100%',
                    padding: 12,
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderStrong}`,
                    backgroundColor: LAWAIH_TOKENS.bgBase,
                    color: LAWAIH_TOKENS.textPrimary,
                    lineHeight: 1.65,
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  style={{
                    height: 46,
                    padding: '0 28px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: ENCORE.accentPrimary,
                    color: ENCORE.accentOnPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: savingProfile ? 'wait' : 'pointer',
                    opacity: savingProfile ? 0.5 : 1,
                  }}
                >
                  {savingProfile ? 'Saving…' : 'Save profile changes'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </main>
      </div>

      {/* Mobile Bottom Nav */}
      {!isDesktop ? (
        <nav
          aria-label="Studio navigation"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: 62,
            backgroundColor: studioPalette.sidebar,
            borderTop: `1px solid ${studioPalette.border}`,
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            zIndex: Z_INDEX.PLAYER_BAR,
          }}
        >
          {navItems
            .filter((item) => ['dashboard', 'content', 'analytics', 'audience', 'upload'].includes(item.id))
            .map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigateCreator(item.path)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: active ? studioPalette.textPrimary : studioPalette.textSecondary,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    fontSize: 10.5,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                  }}
                >
                  <SolarIcon
                    name={item.icon}
                    weight={active ? 'BoldDuotone' : 'LineDuotone'}
                    size={20}
                    color="currentColor"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>
      ) : null}
      <ImageCropModal
        visible={Boolean(cropState)}
        file={cropState?.file ?? null}
        aspect={cropState?.bucket === 'creator-banners' ? 4 : 1}
        shape={cropState?.bucket === 'creator-banners' ? 'rect' : 'circle'}
        outputWidth={cropState?.bucket === 'creator-banners' ? 1600 : 512}
        outputHeight={cropState?.bucket === 'creator-banners' ? 400 : 512}
        title={cropState?.bucket === 'creator-banners' ? 'Adjust cover banner' : 'Adjust profile photo'}
        onCancel={() => setCropState(null)}
        onConfirm={handleCropConfirmed}
      />
      <StudioCommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        palette={studioPalette}
        tracks={overviewData?.top_tracks ?? []}
        onSelectAnalyticsTab={(tabKey) => {
          setAnalyticsTab(tabKey);
          onNavigateCreator('/analytics');
        }}
        onSelectTrack={(tid) => openTrackAnalytics(tid)}
        onSelectRange={handleStudioRangeChange}
        onExportCsv={() =>
          downloadAnalyticsExport('csv', {
            range: studioRange,
            overview: overviewData,
            audience: audienceData,
            content: contentData,
          })
        }
        onExportJson={() =>
          downloadAnalyticsExport('json', {
            range: studioRange,
            overview: overviewData,
            audience: audienceData,
            content: contentData,
          })
        }
        onToggleTheme={toggleStudioTheme}
      />
    </div>
  );
};
