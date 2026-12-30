import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX, slugifyLabel } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { vaultStore } from '../features/vault/VaultStore';
import { blockedCreatorsStore } from '../features/moderation/BlockedCreatorsStore';
import { audioPhysics } from '../services/audioPhysics';
import { telemetryService } from '../services/telemetryService';
import { fetchPublicLikeCount, toggleTrackReaction } from '../services/reactionsAndAnalyticsService';
import {
  LyricsPayload,
  fetchSyncedLyrics,
} from '../services/lyricsService';
import {
  BackdropManifest,
  ResolvedBackdrop,
  fetchBackdropManifest,
  getCachedBackdropManifest,
  prefetchClipBackdropAsset,
  resolveClipBackdrop,
  selectInitialBackdropTier,
  snapClipWindowToLyricLines,
} from '../services/clipBackdropService';
import {
  LamhatClip,
  consumePrewarmedLamhatFeed,
  lamhatClipToTrack,
  markSessionClipSeen,
  pinTrackToQuickPicks,
} from '../services/phase2Service';
import { adaptiveStreamService } from '../services/adaptiveStreamService';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { Z_LOCAL } from '../theme/zIndex';
import '../styles/lamhatPlayer.css';
import { getApiOrigin } from '../platform/detect';
import {
  dismissExportJob,
  enqueueBackgroundClipExport,
  getExportJobsSnapshot,
  subscribeExportJobs,
  type ExportJob,
} from '../lib/backgroundExportQueue';
import { createUnlockedAudioContext } from '../utils/lamhatVideoExporter';
import { buildShortShareMeta, formatShortClipTitle } from '../utils/clipTitleFormat';
import { useSmartClipBuffering } from '../hooks/useSmartClipBuffering';
import { resolveFullTrackCtaLabel } from '../../shared/virtualClipsEngine';
import { creatorSupabase } from '../services/creatorService';
import {
  ClipFeedTab,
  ClipItem,
} from '../features/clips/engine/ClipFeedEngine';
import {
  createDefaultClipFeedEngine,
  normalizeRawClipItem,
  useClipFeedEngine,
} from '../features/clips/engine/useClipFeedEngine';
import { ClipMediaPool, type PrefetchClipTarget } from '../features/clips/engine/ClipMediaPool';
import {
  AtomicClipLikeController,
  SeenClipViewSync,
  loadClipFeedState,
  saveClipFeedState,
} from '../features/clips/engine/ClipPersistence';
import { ClipDownloadQueueManager } from '../features/clips/engine/ClipDownloadQueue';
import {
  type LamhatPlayerProps,
  hasReliableSyncedLyricsForWindow,
  loadInitialTranslationLang,
  normalizeInlineLyricsSlice,
  resolveClipAudioUrl,
  resolveClipStreamUrl,
  resolveLyricsForTrack,
} from './lamhat/lamhatHelpers';
import { ClipSlide } from './lamhat/LamhatSafeZoneOverlay';
import { LamhatOverlaySheets } from './lamhat/LamhatSheets';
import { SlidingIndicator, TAFFARUS_MOTION, type IndicatorLayout } from '../motion';
import { ThemeToggle } from './encore/ThemeToggle';

export const LamhatPlayer: React.FC<LamhatPlayerProps> = ({
  seedTrackId,
  manageMainAudioInShell = false,
  onNavigate,
  onClose,
  onHandoffToFullTrack,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const isWideDesktop = width >= 1024;

  const {
    catalog,
    playback,
    playTrack,
    togglePlayPause,
    likedTrackIds,
    toggleLike,
    followedScholarIds,
    toggleFollowScholar,
    isCollectionItemSaved,
    toggleSaveCollectionItem,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
    addToQueue,
    onboarding,
    openReportModal,
    showToast,
  } = useLawaih();

  const followedSet = useMemo(() => new Set(followedScholarIds || []), [followedScholarIds]);
  const followedKey = useMemo(
    () => Array.from(followedSet).sort().join(','),
    [followedSet]
  );

  const feedEngineRef = useRef<ReturnType<typeof createDefaultClipFeedEngine> | null>(null);
  if (!feedEngineRef.current) {
    feedEngineRef.current = createDefaultClipFeedEngine();
  }
  const feedEngine = feedEngineRef.current;
  const engineSnap = useClipFeedEngine(feedEngine);

  // Clips v2 engine singletons (zero UI/visual change)
  const v2MediaPoolRef = useRef<ClipMediaPool | null>(null);
  const v2SeenSyncRef = useRef<SeenClipViewSync | null>(null);
  const v2LikeCtrlRef = useRef<AtomicClipLikeController | null>(null);
  const v2DownloadQueueRef = useRef<ClipDownloadQueueManager | null>(null);
  const v2RestoredRef = useRef<boolean>(false);
  const v2ClipEnteredAtRef = useRef<number>(Date.now());
  if (!v2MediaPoolRef.current && Platform.OS === 'web') {
    v2MediaPoolRef.current = ClipMediaPool.getInstance();
  }
  if (!v2SeenSyncRef.current && Platform.OS === 'web') {
    v2SeenSyncRef.current = new SeenClipViewSync();
  }
  if (!v2LikeCtrlRef.current) {
    v2LikeCtrlRef.current = new AtomicClipLikeController();
  }
  if (!v2DownloadQueueRef.current && Platform.OS === 'web') {
    v2DownloadQueueRef.current = ClipDownloadQueueManager.getInstance();
  }

  useEffect(() => {
    feedEngine.setFollowedCreatorIds(Array.from(followedSet));
  }, [feedEngine, followedKey]);

  const initialPrewarmClipsRef = useRef<LamhatClip[] | null | undefined>(undefined);
  if (initialPrewarmClipsRef.current === undefined) {
    initialPrewarmClipsRef.current = !seedTrackId ? consumePrewarmedLamhatFeed() : null;
  }
  const hasInitialPrewarm = Boolean(
    initialPrewarmClipsRef.current && initialPrewarmClipsRef.current.length > 0
  );
  const consumedPrewarmOnMountRef = useRef<boolean>(false);

  const [feedTab, setFeedTab] = useState<ClipFeedTab>('for_you');
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState<boolean>(false);
  const [clips, setClips] = useState<LamhatClip[]>(() => initialPrewarmClipsRef.current || []);
  const [loading, setLoading] = useState<boolean>(() => !hasInitialPrewarm);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const wheelLockUntilRef = useRef<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [streamFailedClipKey, setStreamFailedClipKey] = useState<string | null>(null);
  const [streamRetryNonce, setStreamRetryNonce] = useState<number>(0);
  const [backdropStallEpoch, setBackdropStallEpoch] = useState<number>(0);
  const [isHiddenDoc, setIsHiddenDoc] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [cleanView, setCleanView] = useState<boolean>(false);
  const [speed2xMode, setSpeed2xMode] = useState<'off' | 'hold' | 'locked'>('off');
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('taffarus_clips_autoscroll_v1') === '1';
    } catch {
      return false;
    }
  });
  const [tapPulse, setTapPulse] = useState<{ id: number; mode: 'play' | 'pause' } | null>(null);
  const tapPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabNavRef = useRef<HTMLElement | null>(null);
  const tabBtnRefs = useRef<Array<HTMLButtonElement | null>>([null, null]);
  const [tabLayouts, setTabLayouts] = useState<IndicatorLayout[]>([]);
  const [nativeDurSec, setNativeDurSec] = useState<number>(30);
  const [likesByTrackId, setLikesByTrackId] = useState<Record<string, number>>({});
  const [lyricsByKey, setLyricsByKey] = useState<Record<string, LyricsPayload>>({});
  const [backdropManifest, setBackdropManifest] = useState<BackdropManifest | null>(() =>
    getCachedBackdropManifest()
  );
  const [translationLang, setTranslationLang] = useState<string>(loadInitialTranslationLang);

  const [translateSheetOpen, setTranslateSheetOpen] = useState<boolean>(false);
  const [playlistPickerClip, setPlaylistPickerClip] = useState<LamhatClip | null>(null);
  const [shareSheetClip, setShareSheetClip] = useState<LamhatClip | null>(null);
  const [moreMenuClip, setMoreMenuClip] = useState<LamhatClip | null>(null);
  const [moreMenuAnchor, setMoreMenuAnchor] = useState<{
    left: number;
    right: number;
    top: number;
    bottom: number;
  } | null>(null);
  const [exportJobs, setExportJobs] = useState<ExportJob[]>(() => getExportJobsSnapshot());
  const activeExportJob = exportJobs[exportJobs.length - 1] || null;
  const exportState = useMemo(
    () =>
      activeExportJob &&
      (activeExportJob.status === 'fetching' ||
        activeExportJob.status === 'rendering' ||
        activeExportJob.status === 'saving')
        ? { trackId: activeExportJob.clipId, progress: activeExportJob.progress }
        : null,
    [activeExportJob]
  );

  useEffect(() => {
    setExportJobs(getExportJobsSnapshot());
    return subscribeExportJobs(() => {
      setExportJobs(getExportJobsSnapshot());
    });
  }, []);

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const persistentAudioRef = useRef<HTMLAudioElement | null>(null);
  const nextAudioRef = useRef<HTMLAudioElement | null>(null);
  const nextAudioClipKeyRef = useRef<string | null>(null);
  const audioLoadedClipKeyRef = useRef<string | null>(null);
  const consecutiveSkipsRef = useRef<number>(0);
  const audioUnlockedRef = useRef<boolean>(false);
  const volumeFadeRafRef = useRef<number>(0);
  const jumpToClipRef = useRef<(idx: number) => void>(() => {});
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const seenClipIdsRef = useRef<Set<string>>(new Set());
  const cursorRef = useRef<number>(0);
  const cursorRkRef = useRef<number | null>(null);
  const prefetchingRef = useRef<boolean>(false);
  const [savedClipIds, setSavedClipIds] = useState<Set<string>>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return new Set();
    try {
      const raw = window.localStorage.getItem('taffarus_saved_virtual_clips_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
      return new Set();
    }
  });
  const categoryFeedCacheRef = useRef<Map<string, { clips: LamhatClip[]; nextCursor: number; nextCursorRk?: number }>>(new Map());
  const activeClipStartWallRef = useRef<number>(Date.now());
  const watchAccumSecRef = useRef<number>(0);
  const lastTimeUpdateWallRef = useRef<number>(Date.now());
  const loopCountRef = useRef<number>(1);
  const replayReportedRef = useRef<Set<string>>(new Set());
  const completeReportedRef = useRef<Set<string>>(new Set());
  const exportAbortRef = useRef<AbortController | null>(null);

  const activeClipRef = useRef<LamhatClip | null>(null);
  const activeIndexRef = useRef<number>(0);
  const clipsRef = useRef<LamhatClip[]>([]);
  const clipsLengthRef = useRef<number>(0);
  const lyricsByKeyRef = useRef<Record<string, LyricsPayload>>({});
  const lyricsPrefetchInFlightRef = useRef<Set<string>>(new Set());
  const lyricsRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speedHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rightEdgeGestureRef = useRef<{ startY: number; startedLocked: boolean; pointerId: number } | null>(null);
  const speed2xModeRef = useRef<'off' | 'hold' | 'locked'>('off');
  const autoScrollRef = useRef<boolean>(autoScrollEnabled);
  const suppressClickUntilRef = useRef<number>(0);

  activeIndexRef.current = activeIndex;
  clipsRef.current = clips;
  clipsLengthRef.current = clips.length;
  lyricsByKeyRef.current = lyricsByKey;
  speed2xModeRef.current = speed2xMode;
  autoScrollRef.current = autoScrollEnabled;

  // Reset 2× playback rate when swiping to a new clip
  useEffect(() => {
    setSpeed2xMode('off');
  }, [activeIndex]);

  // Sync playbackRate across both audio and native video elements
  useEffect(() => {
    const rate = speed2xMode === 'off' ? 1.0 : 2.0;
    if (audioRef.current) audioRef.current.playbackRate = rate;
    if (nativeVideoRef.current) nativeVideoRef.current.playbackRate = rate;
  }, [speed2xMode, activeIndex]);

  const handleToggleAutoScroll = useCallback(() => {
    const next = !autoScrollRef.current;
    autoScrollRef.current = next;
    setAutoScrollEnabled(next);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('taffarus_clips_autoscroll_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
    }
    showToast(next ? 'Auto-scroll enabled' : 'Auto-scroll disabled');
  }, [showToast]);

  const reciterLookups = useMemo(() => {
    const byId = new Map<string, any>();
    const bySlug = new Map<string, any>();
    const list = catalog?.reciters || [];
    for (let i = 0; i < list.length; i += 1) {
      const r: any = list[i];
      if (r?.id) byId.set(String(r.id), r);
      if (r?.slug) bySlug.set(String(r.slug).toLowerCase(), r);
    }
    return { byId, bySlug };
  }, [catalog?.reciters]);

  const likedSet = useMemo(() => new Set(likedTrackIds), [likedTrackIds]);
  const activeClip = clips[activeIndex] || null;
  activeClipRef.current = activeClip;
  const clipsWithCta = useMemo(
    () =>
      clips.map((c) =>
        c.cta_label
          ? c
          : {
              ...c,
              cta_label: resolveFullTrackCtaLabel(
                c.content_type || c.category_slug,
                c.media_mode || c.media_type || 'audio',
                { surahNumber: c.surah_number ?? null }
              ),
            }
      ),
    [clips]
  );

  const activeBufferState = useSmartClipBuffering(
    activeClip ? `${activeClip.clip_id || activeClip.track_id}::${streamRetryNonce}` : null,
    isBuffering,
    isPaused,
    Boolean(activeClip && streamFailedClipKey === (activeClip.clip_id || activeClip.track_id))
  );

  const handleToggleSave = useCallback(
    (clip: LamhatClip) => {
      const cid = clip.clip_id || clip.track_id;
      const wasSaved = savedClipIds.has(cid);
      setSavedClipIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) {
          next.delete(cid);
        } else {
          next.add(cid);
        }
        try {
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.localStorage.setItem(
              'taffarus_saved_virtual_clips_v1',
              JSON.stringify(Array.from(next).slice(-400))
            );
          }
        } catch {
          // ignore storage errors
        }
        return next;
      });
      if (wasSaved) {
        vaultStore.removeVaultItem('clip', cid, 'save');
        showToast('Removed from saved clips');
      } else {
        feedEngine.recordAction(cid, 'saved');
        vaultStore.upsertVaultItem('clip', cid, 'save', {
          title: clip.title || 'Saved Clip',
          subtitle: clip.reciter_name || undefined,
          thumbnail_url: clip.artwork_url || clip.video_poster_url || clip.reciter_avatar_url || undefined,
          deep_link: `/clips/${encodeURIComponent(cid)}`,
          part_number: clip.part_number || undefined,
        });
        showToast('Saved clip');
      }
    },
    [feedEngine, savedClipIds, showToast]
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  // Fetch curated 9:16 R2 backdrop manifest once
  useEffect(() => {
    let alive = true;
    fetchBackdropManifest()
      .then((m) => {
        if (alive) setBackdropManifest(m);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Pause main global audio engine while viewing Clips
  useEffect(() => {
    if (!manageMainAudioInShell && playback.isPlaying) {
      togglePlayPause().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pause immediately when tab becomes hidden (`visibilitychange`)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onVisibility = () => {
      const hidden = document.hidden;
      setIsHiddenDoc(hidden);
      if (hidden) {
        audioRef.current?.pause();
        nativeVideoRef.current?.pause();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Lock outer html/body scrollbars while Clips stage is mounted
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.add('clips-active-lock');
    document.body.classList.add('clips-active-lock');
    return () => {
      document.documentElement.classList.remove('clips-active-lock');
      document.body.classList.remove('clips-active-lock');
    };
  }, []);

  // Guest-to-auth transition: merge pending signals without resetting queue or scroll position
  useEffect(() => {
    let alive = true;
    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        const s = data?.session;
        feedEngine.setAuthContext(s?.user?.id ?? null, s?.access_token ?? null);
      })
      .catch(() => {});
    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_event, nextSession) => {
      feedEngine.setAuthContext(nextSession?.user?.id ?? null, nextSession?.access_token ?? null);
    });
    return () => {
      alive = false;
      authSub?.subscription?.unsubscribe();
    };
  }, [feedEngine]);

  // Keep engine watch-time tracker strictly paused while paused, buffering, or backgrounded
  useEffect(() => {
    feedEngine.setPlaybackPaused(isPaused);
  }, [feedEngine, isPaused]);

  useEffect(() => {
    feedEngine.setPlaybackBuffering(isBuffering);
  }, [feedEngine, isBuffering]);

  useEffect(() => {
    feedEngine.setAppBackgrounded(isHiddenDoc);
  }, [feedEngine, isHiddenDoc]);

  // Mirror ClipFeedEngine snapshot into local slide list so purges & Part k+1 splices render instantaneously
  useEffect(() => {
    const applyFiltered = () => {
      setClips(blockedCreatorsStore.filterClips(engineSnap.queue as unknown as LamhatClip[]));
    };
    applyFiltered();
    setLoading(engineSnap.isInitialLoading);
    setFeedError(engineSnap.error);
    if (engineSnap.queue.length > 0 && engineSnap.currentIndex < engineSnap.queue.length) {
      if (engineSnap.currentIndex !== activeIndexRef.current && Math.abs(engineSnap.currentIndex - activeIndexRef.current) > 1) {
        activeIndexRef.current = engineSnap.currentIndex;
        setActiveIndex(engineSnap.currentIndex);
      }
    }
    return blockedCreatorsStore.subscribe(() => {
      setClips((prev) => blockedCreatorsStore.filterClips(prev));
    });
  }, [engineSnap]);

  // Initial engine load + tab/topic switching
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (nativeVideoRef.current) {
      nativeVideoRef.current.pause();
    }
    setIsPaused(false);
    if (feedContainerRef.current) feedContainerRef.current.scrollTop = 0;

    if (
      !consumedPrewarmOnMountRef.current &&
      feedTab === 'for_you' &&
      !topicFilter &&
      !seedTrackId &&
      initialPrewarmClipsRef.current &&
      initialPrewarmClipsRef.current.length > 0
    ) {
      consumedPrewarmOnMountRef.current = true;
      const warmed = initialPrewarmClipsRef.current.map((c) =>
        normalizeRawClipItem(c as unknown as Record<string, unknown>)
      );
      feedEngine.seedQueue(warmed, 'for_you', null);
      setActiveIndex(0);
      activeIndexRef.current = 0;
      return;
    }

    const contentLanguage =
      Array.isArray(onboarding.languages) && onboarding.languages.length === 1
        ? onboarding.languages[0]
        : null;

    let seedClip: ClipItem | null = null;
    if (seedTrackId && feedTab === 'for_you' && !topicFilter) {
      const match = (catalog?.tracks || []).find((t) => t.id === seedTrackId);
      if (match) {
        seedClip = normalizeRawClipItem({
          clip_id: `${match.id}::p1`,
          track_id: match.id,
          creator_id: match.reciter_id || match.id,
          creator_name: match.reciter?.name || 'Taffarus Scholar',
          creator_avatar: match.reciter?.avatar_url || null,
          creator_slug: match.reciter?.slug || null,
          title: match.title,
          category: match.category_slug || 'audio',
          part_number: 1,
          total_parts: Math.max(1, Math.ceil((match.duration_sec || 180) / 45)),
          start_sec: 0,
          end_sec: Math.min(match.duration_sec || 45, 45),
          duration_ms: Math.min(match.duration_sec || 45, 45) * 1000,
          media_url: match.audio_320k_url || match.audio_64k_url || match.video_url || '',
          media_mode: match.media_type === 'video' ? 'video' : 'audio',
          backdrop_url: match.cover_url || null,
          backdrop_type: 'image',
          track_duration_sec: match.duration_sec || 180,
          surah_number: match.surah_number ?? null,
        });
      }
    }

    void feedEngine.initialize({
      tab: feedTab,
      categoryFilter: topicFilter,
      contentLanguage,
      seedClip,
      forceReset: true,
    });
    setActiveIndex(0);
    activeIndexRef.current = 0;
  }, [feedEngine, feedTab, topicFilter, seedTrackId, onboarding.languages, feedTab === 'following' ? followedKey : '']);

  // Silent URL sync (`/clips/:clipId`) + telemetry seen + public like count
  useEffect(() => {
    if (!activeClip) return;
    const cid = activeClip.clip_id || activeClip.track_id;
    markSessionClipSeen(cid);

    if (Platform.OS === 'web' && typeof window !== 'undefined' && activeClip.track_id) {
      const targetPath = `/clips/${encodeURIComponent(activeClip.track_id)}`;
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    }

    if (likesByTrackId[activeClip.track_id] === undefined) {
      if (typeof activeClip.like_count === 'number') {
        setLikesByTrackId((p) => ({ ...p, [activeClip.track_id]: activeClip.like_count! }));
      } else {
        fetchPublicLikeCount(activeClip.track_id)
          .then((cnt) => setLikesByTrackId((p) => ({ ...p, [activeClip.track_id]: cnt })))
          .catch(() => {});
      }
    }
  }, [activeClip, likesByTrackId]);

  const requestedTransLang = translationLang === 'off' ? null : translationLang;
  const effectiveLyricsLang = requestedTransLang || 'original';

  // Two-stage fast-first synced lyrics loader for active `virtual_extract` clip:
  // Stage 1 loads `?lang=original` (~60-120ms from R2) so word-by-word lyrics appear almost instantly.
  // Stage 2 (only when translation is enabled) upgrades in the background without ever blocking or clearing Stage 1.
  const activeTrackId = activeClip?.track_id || null;
  const activeClipSource = activeClip?.clip_source || null;

  useEffect(() => {
    const clip = activeClipRef.current;
    if (!clip || !activeTrackId || activeClipSource === 'native_clip') return;

    let alive = true;
    const origKey = `${activeTrackId}::original`;
    const transKey = requestedTransLang ? `${activeTrackId}::${requestedTransLang}` : null;

    const existingOrig = lyricsByKeyRef.current[origKey];
    const hasReadyOrig = Boolean(
      existingOrig &&
        existingOrig.status !== 'processing' &&
        existingOrig.status !== 'generating' &&
        existingOrig.lines &&
        existingOrig.lines.length > 0
    );

    const existingTrans = transKey ? lyricsByKeyRef.current[transKey] : undefined;
    const hasReadyTrans = Boolean(
      existingTrans &&
        existingTrans.status !== 'processing' &&
        existingTrans.status !== 'generating' &&
        existingTrans.lines &&
        existingTrans.lines.length > 0
    );

    // Hydrate verified inline lyrics_slice immediately on frame 0 if present
    const normalizedInline = normalizeInlineLyricsSlice(
      clip.lyrics_slice,
      activeTrackId,
      effectiveLyricsLang
    );
    const hasInlineLines = Boolean(
      normalizedInline &&
        hasReliableSyncedLyricsForWindow(
          normalizedInline,
          clip.clip_start_sec,
          clip.clip_end_sec,
          clip.duration_sec
        )
    );

    let origSatisfied = hasReadyOrig;
    let transSatisfied = !requestedTransLang || hasReadyTrans;

    if (hasInlineLines && normalizedInline) {
      if (!origSatisfied) {
        lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [origKey]: normalizedInline };
        setLyricsByKey((prev) => ({ ...prev, [origKey]: normalizedInline }));
        origSatisfied = true;
      }
      if (transKey && !transSatisfied) {
        const inlineHasRequestedTranslation =
          normalizedInline.language === requestedTransLang ||
          (requestedTransLang === 'en' &&
            normalizedInline.lines.some((ln) => Boolean(ln.tr || ln.translationEn || ln.translation)));
        if (inlineHasRequestedTranslation) {
          lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [transKey]: normalizedInline };
          setLyricsByKey((prev) => ({ ...prev, [transKey]: normalizedInline }));
          transSatisfied = true;
        }
      }
    }

    if (origSatisfied && transSatisfied) {
      return;
    }

    const activeTrack = lamhatClipToTrack(clip);
    const startMs = Math.round((clip.clip_start_sec || 0) * 1000);
    const MAX_PROCESSING_RETRIES = 8;

    const clearPendingRetry = () => {
      if (lyricsRetryTimerRef.current) {
        clearTimeout(lyricsRetryTimerRef.current);
        lyricsRetryTimerRef.current = null;
      }
    };

    const loadTranslationInBackground = () => {
      if (!alive || !requestedTransLang || !transKey || transSatisfied) return;
      fetchSyncedLyrics(activeTrack, clip.duration_sec, requestedTransLang, startMs)
        .then((payload) => {
          if (!alive || !payload) return;
          if (payload.status === 'processing' || payload.status === 'generating') return;
          if (!payload.lines || payload.lines.length === 0) return;
          lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [transKey]: payload };
          setLyricsByKey((prev) => ({ ...prev, [transKey]: payload }));
        })
        .catch(() => {});
    };

    const loadOriginalFast = (attempt: number) => {
      if (!alive) return;
      fetchSyncedLyrics(activeTrack, clip.duration_sec, 'original', startMs)
        .then((payload) => {
          if (!alive || !payload) return;
          if (payload.status === 'processing' || payload.status === 'generating') {
            if (attempt < MAX_PROCESSING_RETRIES) {
              const rawRetry = Number(payload.retry_after_sec) || 5;
              const delayMs = Math.min(10, Math.max(3, rawRetry)) * 1000;
              clearPendingRetry();
              lyricsRetryTimerRef.current = setTimeout(() => {
                lyricsRetryTimerRef.current = null;
                loadOriginalFast(attempt + 1);
              }, delayMs);
            }
            return;
          }
          // Never cache empty/unavailable payloads as terminal
          if (!payload.lines || payload.lines.length === 0) {
            return;
          }
          lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [origKey]: payload };
          setLyricsByKey((prev) => ({ ...prev, [origKey]: payload }));
          // Once fast original is ready, kick off background translation upgrade if needed
          loadTranslationInBackground();
        })
        .catch(() => {});
    };

    if (!origSatisfied) {
      loadOriginalFast(0);
    } else if (!transSatisfied) {
      loadTranslationInBackground();
    }

    return () => {
      alive = false;
      clearPendingRetry();
    };
  }, [activeTrackId, activeClipSource, effectiveLyricsLang, requestedTransLang]);

  // Prebuffer audio + fast-first prefetch (`original` for N+1, N+2; optional translation for N+1)
  useEffect(() => {
    const currentClips = clipsRef.current;
    if (currentClips.length === 0) return;

    let alive = true;
    const upcoming = [currentClips[activeIndex + 1], currentClips[activeIndex + 2]].filter(
      Boolean
    ) as LamhatClip[];
    const upcomingAudio = upcoming.filter((c) => c.clip_source !== 'native_clip');
    if (upcomingAudio.length > 0) {
      audioPhysics.speculativePrefetchUpcoming(upcomingAudio.map(lamhatClipToTrack), 0);
    }

    upcoming.forEach((nextClip, offsetIdx) => {
      if (nextClip.clip_source === 'native_clip') return;
      const startMs = Math.round((nextClip.clip_start_sec || 0) * 1000);
      const nextTrack = lamhatClipToTrack(nextClip);
      const origKey = `${nextClip.track_id}::original`;
      const existingOrig = lyricsByKeyRef.current[origKey];
      const hasReadyOrig = Boolean(
        existingOrig &&
          existingOrig.status !== 'processing' &&
          existingOrig.status !== 'generating' &&
          existingOrig.lines &&
          existingOrig.lines.length > 0
      );

      if (!hasReadyOrig) {
        const normalizedNextInline = normalizeInlineLyricsSlice(
          nextClip.lyrics_slice,
          nextClip.track_id,
          'original'
        );
        if (
          normalizedNextInline &&
          hasReliableSyncedLyricsForWindow(
            normalizedNextInline,
            nextClip.clip_start_sec,
            nextClip.clip_end_sec,
            nextClip.duration_sec
          )
        ) {
          lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [origKey]: normalizedNextInline };
          setLyricsByKey((prev) =>
            prev[origKey] ? prev : { ...prev, [origKey]: normalizedNextInline }
          );
        } else if (!lyricsPrefetchInFlightRef.current.has(origKey)) {
          lyricsPrefetchInFlightRef.current.add(origKey);
          fetchSyncedLyrics(nextTrack, nextClip.duration_sec, 'original', startMs)
            .then((payload) => {
              if (!alive || !payload) return;
              if (payload.status === 'processing' || payload.status === 'generating') return;
              if (payload.lines && payload.lines.length > 0) {
                lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [origKey]: payload };
                setLyricsByKey((prev) => (prev[origKey] ? prev : { ...prev, [origKey]: payload }));
              }
            })
            .catch(() => {})
            .finally(() => {
              lyricsPrefetchInFlightRef.current.delete(origKey);
            });
        }
      }

      // Background-prefetch translation for immediate next slide (N+1) without delaying `original`
      if (offsetIdx === 0 && requestedTransLang) {
        const transKey = `${nextClip.track_id}::${requestedTransLang}`;
        const existingTrans = lyricsByKeyRef.current[transKey];
        const hasReadyTrans = Boolean(
          existingTrans &&
            existingTrans.status !== 'processing' &&
            existingTrans.status !== 'generating' &&
            existingTrans.lines &&
            existingTrans.lines.length > 0
        );
        if (!hasReadyTrans && !lyricsPrefetchInFlightRef.current.has(transKey)) {
          lyricsPrefetchInFlightRef.current.add(transKey);
          fetchSyncedLyrics(nextTrack, nextClip.duration_sec, requestedTransLang, startMs)
            .then((payload) => {
              if (!alive || !payload) return;
              if (payload.status === 'processing' || payload.status === 'generating') return;
              if (payload.lines && payload.lines.length > 0) {
                lyricsByKeyRef.current = { ...lyricsByKeyRef.current, [transKey]: payload };
                setLyricsByKey((prev) => (prev[transKey] ? prev : { ...prev, [transKey]: payload }));
              }
            })
            .catch(() => {})
            .finally(() => {
              lyricsPrefetchInFlightRef.current.delete(transKey);
            });
        }
      }
    });

    return () => {
      alive = false;
    };
  }, [activeIndex, clips.length, requestedTransLang]);

  // Compute deterministic resolved backdrops (~50% video / ~50% image) and silently preload N+1 & N+2
  const resolvedBackdrops = useMemo(() => {
    const out: ResolvedBackdrop[] = [];
    let prevUrl: string | null = null;
    for (let i = 0; i < clips.length; i += 1) {
      const c = clips[i];
      if (c.clip_source === 'native_clip') {
        out.push({ scene: 'minimal', item: null, backdropType: 'image', posterOnly: true, isMinimal: true });
        continue;
      }
      const res = resolveClipBackdrop({
        clipId: c.clip_id || c.track_id,
        categorySlug: c.category_slug,
        manifest: backdropManifest,
        prevLoopUrl: prevUrl,
        backdropType: c.backdrop_type ?? null,
        backdropId: c.backdrop_id ?? null,
      });
      const nextKey = res.item?.url || res.item?.posterUrl;
      if (nextKey) prevUrl = nextKey;
      out.push(res);
    }
    return out;
  }, [clips, backdropManifest]);

  useEffect(() => {
    const tier = selectInitialBackdropTier();
    prefetchClipBackdropAsset(resolvedBackdrops[activeIndex + 1], tier);
    prefetchClipBackdropAsset(resolvedBackdrops[activeIndex + 2], tier);
  }, [activeIndex, resolvedBackdrops]);

  // Line-boundary snapped [startSec, endSec] for the active `virtual_extract` clip
  const activeClipWindow = useMemo(() => {
    if (!activeClip) return { startSec: 0, endSec: 25 };
    if (activeClip.clip_source === 'native_clip') {
      return {
        startSec: 0,
        endSec: Math.max(1, Math.min(45, nativeDurSec || activeClip.duration_sec || 30)),
      };
    }
    const payload = resolveLyricsForTrack(
      lyricsByKey,
      activeClip.track_id,
      requestedTransLang,
      activeClip.clip_start_sec,
      activeClip.clip_end_sec,
      activeClip.duration_sec
    );
    const safeLines = hasReliableSyncedLyricsForWindow(
      payload,
      activeClip.clip_start_sec,
      activeClip.clip_end_sec,
      activeClip.duration_sec
    )
      ? payload?.lines
      : undefined;
    return snapClipWindowToLyricLines(
      activeClip.clip_start_sec,
      activeClip.clip_end_sec,
      safeLines
    );
  }, [activeClip, requestedTransLang, lyricsByKey, nativeDurSec]);

  const activeWindowRef = useRef(activeClipWindow);
  activeWindowRef.current = activeClipWindow;

  const flushPreviousClipSignal = useCallback(
    (_prevClip: LamhatClip | null) => {
      // Handled atomically & deterministically by ClipFeedEngine.onSwipeTo (batched via POST /api/clips/signals)
    },
    []
  );

  const getOrCreatePersistentAudio = useCallback((): HTMLAudioElement | null => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    if (!persistentAudioRef.current) {
      const el = document.createElement('audio');
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      el.preload = 'auto';
      persistentAudioRef.current = el;
    }
    return persistentAudioRef.current;
  }, []);

  const animateAudioVolume = useCallback(
    (el: HTMLAudioElement, fromVol: number, toVol: number, durationMs: number) => {
      if (volumeFadeRafRef.current) {
        window.cancelAnimationFrame(volumeFadeRafRef.current);
        volumeFadeRafRef.current = 0;
      }
      if (durationMs <= 0) {
        try {
          el.volume = toVol;
        } catch {
          // ignore on iOS read-only volume
        }
        return;
      }
      const startTs = performance.now();
      const step = (now: number) => {
        const ratio = Math.min(1, Math.max(0, (now - startTs) / durationMs));
        try {
          el.volume = fromVol + (toVol - fromVol) * ratio;
        } catch {
          // ignore on iOS read-only volume
        }
        if (ratio < 1) {
          volumeFadeRafRef.current = window.requestAnimationFrame(step);
        } else {
          volumeFadeRafRef.current = 0;
        }
      };
      volumeFadeRafRef.current = window.requestAnimationFrame(step);
    },
    []
  );

  // Pre-seek slot 2 (<audio>) for slide N+1 while slide N plays (0ms swipe-to-audio)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const nextClip = clips[activeIndex + 1];
    if (!nextClip || nextClip.clip_source === 'native_clip') return;

    const nextKey = nextClip.clip_id || nextClip.track_id;
    if (nextAudioClipKeyRef.current === nextKey && nextAudioRef.current) return;

    if (!nextAudioRef.current) {
      const preEl = document.createElement('audio');
      preEl.setAttribute('playsinline', '');
      preEl.setAttribute('webkit-playsinline', '');
      (preEl as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      preEl.preload = 'auto';
      nextAudioRef.current = preEl;
    }

    const preEl = nextAudioRef.current;
    const preSrc = resolveClipStreamUrl(nextClip, 0);
    if (!preSrc) return;

    const targetStart = Math.max(0, Number(nextClip.clip_start_sec) || 0);
    nextAudioClipKeyRef.current = nextKey;

    const onPreMeta = () => {
      if (nextAudioClipKeyRef.current !== nextKey) return;
      if (targetStart > 0.25 && Math.abs(preEl.currentTime - targetStart) > 0.75) {
        try {
          preEl.currentTime = targetStart;
        } catch {
          // ignore pre-seek error
        }
      }
    };

    preEl.pause();
    preEl.muted = true;
    preEl.addEventListener('loadedmetadata', onPreMeta, { once: true });
    preEl.src = preSrc;
    preEl.load();

    return () => {
      preEl.removeEventListener('loadedmetadata', onPreMeta);
    };
  }, [activeIndex, clips]);

  // Core 2-slot audio engine: swaps pre-seeked N+1 audio into active slot, never auto-skips on waiting/stalled,
  // retries 3-step URL ladder (0 -> 1 -> 2), and trips a Retry Stream circuit breaker after 2 hard failures.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !activeClip) return;

    if (volumeFadeRafRef.current) {
      window.cancelAnimationFrame(volumeFadeRafRef.current);
      volumeFadeRafRef.current = 0;
    }

    setStreamFailedClipKey(null);
    setIsBuffering(false);

    if (activeClip.clip_source === 'native_clip') {
      if (persistentAudioRef.current) {
        persistentAudioRef.current.pause();
      }
      audioRef.current = null;
      activeClipStartWallRef.current = Date.now();
      lastTimeUpdateWallRef.current = Date.now();
      watchAccumSecRef.current = 0;
      loopCountRef.current = 1;
      return;
    }

    const clipKey = activeClip.clip_id || activeClip.track_id;

    // Instant 0ms slot swap if nextAudioRef already preloaded & pre-seeked this clip
    let usedPreseekedSlot = false;
    let el: HTMLAudioElement | null = null;
    if (nextAudioRef.current && nextAudioClipKeyRef.current === clipKey) {
      const oldActive = persistentAudioRef.current;
      if (oldActive) oldActive.pause();
      el = nextAudioRef.current;
      persistentAudioRef.current = el;
      nextAudioRef.current = oldActive;
      nextAudioClipKeyRef.current = null;
      usedPreseekedSlot = true;
    } else {
      el = getOrCreatePersistentAudio();
    }
    if (!el) return;

    activeClipStartWallRef.current = Date.now();
    lastTimeUpdateWallRef.current = Date.now();
    watchAccumSecRef.current = 0;
    loopCountRef.current = 1;

    let retryAttempt = 0;
    let disposed = false;
    let initialLoadTimer: ReturnType<typeof setTimeout> | null = null;

    const clearInitialLoadTimer = () => {
      if (initialLoadTimer) {
        clearTimeout(initialLoadTimer);
        initialLoadTimer = null;
      }
    };

    const startInitialLoadTimer = () => {
      clearInitialLoadTimer();
      if (isPaused || isHiddenDoc) return;
      initialLoadTimer = setTimeout(() => {
        if (!disposed && !isPaused && !isHiddenDoc && el && el.readyState === 0) {
          handleStreamFailure();
        }
      }, 12000);
    };

    const handleStreamFailure = () => {
      if (disposed || !el) return;
      clearInitialLoadTimer();
      if (retryAttempt < 2) {
        retryAttempt += 1;
        const retrySrc = resolveClipStreamUrl(activeClip, retryAttempt);
        if (retrySrc) {
          hasStartedPlayback = false;
          setIsBuffering(true);
          el.src = retrySrc;
          el.load();
          startInitialLoadTimer();
          return;
        }
      }
      setIsBuffering(false);
      consecutiveSkipsRef.current += 1;
      if (
        consecutiveSkipsRef.current < 2 &&
        activeIndexRef.current + 1 < clipsLengthRef.current
      ) {
        showToast('Skipping unavailable stream');
        jumpToClipRef.current(activeIndexRef.current + 1);
      } else {
        setStreamFailedClipKey(clipKey);
      }
    };

    el.muted = isMuted;
    el.playbackRate = speed2xModeRef.current === 'off' ? 1.0 : 2.0;
    if (!usedPreseekedSlot) {
      const src = resolveClipStreamUrl(activeClip, 0);
      el.pause();
      if (src) {
        el.src = src;
      }
    }
    audioRef.current = el;
    audioLoadedClipKeyRef.current = clipKey;

    const triggerFadeIn = () => {
      if (isMuted) {
        try {
          el.volume = 0;
        } catch {
          // ignore
        }
        return;
      }
      animateAudioVolume(el, 0.05, 1.0, 250);
    };

    let hasStartedPlayback = false;

    const startPlaybackWithFallback = () => {
      if (disposed || isPaused || isHiddenDoc) return;
      if (hasStartedPlayback && !el.paused) return;
      hasStartedPlayback = true;
      triggerFadeIn();
      el.play().catch((err: any) => {
        hasStartedPlayback = false;
        if (err?.name === 'NotAllowedError') {
          el.muted = true;
          setIsMuted(true);
          setAutoplayMutedNotice(true);
          hasStartedPlayback = true;
          el.play().catch(() => {
            hasStartedPlayback = false;
          });
        }
      });
    };

    const ensureSeekedToStart = (): boolean => {
      const win = activeWindowRef.current;
      if (win.startSec <= 0.25) return true;
      if (Math.abs(el.currentTime - win.startSec) > 0.75) {
        try {
          el.currentTime = win.startSec;
          return false;
        } catch {
          return false;
        }
      }
      return true;
    };

    const onLoadedMetadata = () => {
      if (disposed) return;
      clearInitialLoadTimer();
      const alreadyAtStart = ensureSeekedToStart();
      if (alreadyAtStart && el.readyState >= 3) {
        startPlaybackWithFallback();
      }
    };

    const onCanPlayOrSeeked = () => {
      if (disposed) return;
      clearInitialLoadTimer();
      setIsBuffering(false);
      if (!hasStartedPlayback) {
        // Re-verify seek position before starting audio so we never play a 0:00 blip
        if (!ensureSeekedToStart()) return;
        startPlaybackWithFallback();
      }
    };

    const onPlaying = () => {
      clearInitialLoadTimer();
      consecutiveSkipsRef.current = 0;
      setIsBuffering(false);
      setStreamFailedClipKey(null);
    };

    // Never auto-skip on waiting/stalled: show subtle Ceramic Teal top bar + step down backdrop tier
    const onWaitingOrStalled = () => {
      if (disposed || isPaused || isHiddenDoc) return;
      setIsBuffering(true);
      adaptiveStreamService.recordStall();
      setBackdropStallEpoch((n) => n + 1);
    };

    const onError = () => handleStreamFailure();

    const onTimeUpdate = () => {
      clearInitialLoadTimer();
      const t = el.currentTime;
      const win = activeWindowRef.current;
      const span = Math.max(15, win.endSec - win.startSec);

      const now = Date.now();
      const dt = Math.min(1.5, Math.max(0, (now - lastTimeUpdateWallRef.current) / 1000));
      lastTimeUpdateWallRef.current = now;
      if (!el.paused) watchAccumSecRef.current += dt;

      // 400ms smooth volume fade-out near end of loop window
      const remaining = win.endSec - t;
      if (!isMuted && remaining <= 0.42 && remaining > 0.05) {
        if (volumeFadeRafRef.current) {
          window.cancelAnimationFrame(volumeFadeRafRef.current);
          volumeFadeRafRef.current = 0;
        }
        try {
          el.volume = Math.max(0.02, Math.min(1.0, remaining / 0.42));
        } catch {
          // ignore on iOS read-only volume
        }
      }

      if (t - win.startSec >= span * 0.8 && !completeReportedRef.current.has(clipKey)) {
        completeReportedRef.current.add(clipKey);
        // Completion + dynamic Part k+1 injection are batched atomically via ClipFeedEngine.onSwipeTo
      }

      const totalLoopsCompleted = watchAccumSecRef.current / span;
      if (totalLoopsCompleted >= 1.5 && !replayReportedRef.current.has(clipKey)) {
        replayReportedRef.current.add(clipKey);
        pinTrackToQuickPicks(activeClip.track_id);
        addToQueue(lamhatClipToTrack(activeClip));
        showToast('Added full track to Up Next');
      }

      // Seamless 300ms fade-out at clip boundary -> direct seek to start_sec -> 300ms fade-in
      if (t >= win.endSec - 0.32 && t < win.endSec - 0.06 && !el.muted) {
        const remainRatio = Math.max(0, (win.endSec - t) / 0.3);
        try {
          el.volume = Math.max(0.05, Math.min(1, remainRatio));
        } catch {
          // ignore
        }
      }

      if (t >= win.endSec - 0.06) {
        if (autoScrollRef.current && activeIndexRef.current + 1 < clipsLengthRef.current) {
          jumpToClipRef.current(activeIndexRef.current + 1);
          return;
        }
        loopCountRef.current += 1;
        feedEngine.recordLoop();
        try {
          el.currentTime = win.startSec;
        } catch {
          // ignore
        }
        triggerFadeIn();
      }
    };

    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('seeked', onCanPlayOrSeeked);
    el.addEventListener('canplay', onCanPlayOrSeeked);
    el.addEventListener('canplaythrough', onCanPlayOrSeeked);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('waiting', onWaitingOrStalled);
    el.addEventListener('stalled', onWaitingOrStalled);
    el.addEventListener('error', onError);
    el.addEventListener('timeupdate', onTimeUpdate);

    if (usedPreseekedSlot && el.readyState >= 2) {
      if (ensureSeekedToStart()) {
        startPlaybackWithFallback();
      }
    } else if (usedPreseekedSlot) {
      setIsBuffering(true);
      startInitialLoadTimer();
    } else {
      setIsBuffering(true);
      startInitialLoadTimer();
      el.load();
    }

    return () => {
      disposed = true;
      clearInitialLoadTimer();
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('seeked', onCanPlayOrSeeked);
      el.removeEventListener('canplay', onCanPlayOrSeeked);
      el.removeEventListener('canplaythrough', onCanPlayOrSeeked);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('waiting', onWaitingOrStalled);
      el.removeEventListener('stalled', onWaitingOrStalled);
      el.removeEventListener('error', onError);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClip?.clip_id || activeClip?.track_id, streamRetryNonce]);

  const handleRetryStream = useCallback(() => {
    consecutiveSkipsRef.current = 0;
    setStreamFailedClipKey(null);
    setStreamRetryNonce((n) => n + 1);
  }, []);

  // Sync play/pause & mute on active persistent audio element
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = isMuted;
    if (!isMuted) {
      try {
        el.volume = 1;
      } catch {
        // ignore
      }
    }
    if (isPaused || isHiddenDoc) {
      el.pause();
    } else if (el.readyState >= 2) {
      const win = activeWindowRef.current;
      if (win.startSec > 0.25 && el.currentTime < win.startSec - 0.75) {
        try {
          el.currentTime = win.startSec;
        } catch {
          // ignore
        }
      }
      el.play().catch(() => {});
    }
  }, [isPaused, isMuted, isHiddenDoc]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (lyricsRetryTimerRef.current) clearTimeout(lyricsRetryTimerRef.current);
      if (volumeFadeRafRef.current) window.cancelAnimationFrame(volumeFadeRafRef.current);
      exportAbortRef.current?.abort();
      void feedEngine.flushSignals(true);
      feedEngine.dispose();
      if (persistentAudioRef.current) {
        persistentAudioRef.current.pause();
        persistentAudioRef.current.removeAttribute('src');
        persistentAudioRef.current.load();
        persistentAudioRef.current = null;
      }
      if (nextAudioRef.current) {
        nextAudioRef.current.pause();
        nextAudioRef.current.removeAttribute('src');
        nextAudioRef.current.load();
        nextAudioRef.current = null;
        nextAudioClipKeyRef.current = null;
      }
      audioRef.current = null;
      if (nativeVideoRef.current) {
        nativeVideoRef.current.pause();
        nativeVideoRef.current.removeAttribute('src');
        nativeVideoRef.current.load();
        nativeVideoRef.current = null;
      }
    };
  }, []);

  // Clips v2: 150ms TikTok Trick byte-range prefetch + fast-fling AbortController backpressure
  useEffect(() => {
    if (Platform.OS !== 'web' || !v2MediaPoolRef.current || clips.length === 0) return;
    const toTarget = (c?: LamhatClip | null): PrefetchClipTarget | null => {
      if (!c) return null;
      const url = resolveClipStreamUrl(c, 0);
      if (!url) return null;
      return {
        clipId: c.clip_id || c.track_id,
        audioUrl: url,
        startSec: Number(c.clip_start_sec ?? 0),
        startByte: Number((c as unknown as Record<string, unknown>).start_byte ?? 0),
        endByte: Number((c as unknown as Record<string, unknown>).end_byte ?? 0) || undefined,
      };
    };
    v2MediaPoolRef.current.coordinatePrefetch({
      activeIndex,
      prev: toTarget(clips[activeIndex - 1]),
      active: toTarget(clips[activeIndex]),
      next1: toTarget(clips[activeIndex + 1]),
      next2: toTarget(clips[activeIndex + 2]),
    });
  }, [activeIndex, clips]);

  // Clips v2: 0ms IndexedDB position & history restore on cold mount (when unseeded/unprewarmed)
  useEffect(() => {
    if (Platform.OS !== 'web' || v2RestoredRef.current || seedTrackId || hasInitialPrewarm) return;
    v2RestoredRef.current = true;
    void loadClipFeedState().then((saved) => {
      if (!saved || !saved.feedClipIds.length || clipsRef.current.length > 0) return;
      const restored = saved.feedClipIds
        .map((id) => saved.clipsById[id])
        .filter((item): item is ClipItem => Boolean(item));
      if (!restored.length) return;
      feedEngine.seedQueue(restored, 'for_you', null);
      const safeIdx = Math.max(0, Math.min(restored.length - 1, saved.activeIndex || 0));
      activeIndexRef.current = safeIdx;
      setActiveIndex(safeIdx);
      setLoading(false);
    });
  }, [feedEngine, hasInitialPrewarm, seedTrackId]);

  const commitActiveIndex = useCallback(
    (nextIdx: number) => {
      const currentClips = clipsRef.current;
      if (nextIdx < 0 || nextIdx >= currentClips.length) return;
      if (nextIdx !== activeIndexRef.current) {
        // Record previous clip dwell time into seen ring buffer (>= 2500ms)
        const prevClip = currentClips[activeIndexRef.current];
        if (prevClip && v2SeenSyncRef.current) {
          const dwellMs = Date.now() - v2ClipEnteredAtRef.current;
          v2SeenSyncRef.current.record(prevClip.clip_id || prevClip.track_id, dwellMs, false);
        }
        v2ClipEnteredAtRef.current = Date.now();

        feedEngine.onSwipeTo(nextIdx);
        activeIndexRef.current = nextIdx;
        setActiveIndex(nextIdx);
        setIsPaused(false);

        // Persist feed history & exact activeIndex to IndexedDB for 0ms restore
        const windowStart = Math.max(0, nextIdx - 30);
        const windowEnd = Math.min(currentClips.length, nextIdx + 30);
        const clipsById: Record<string, ClipItem> = {};
        const feedClipIds: string[] = [];
        for (let i = windowStart; i < windowEnd; i += 1) {
          const raw = currentClips[i];
          const cid = raw.clip_id || raw.track_id;
          feedClipIds.push(cid);
          clipsById[cid] = normalizeRawClipItem(raw as unknown as Record<string, unknown>);
        }
        void saveClipFeedState({
          feedClipIds,
          clipsById,
          activeIndex: nextIdx - windowStart,
          cursor: null,
          savedAt: Date.now(),
        });
      }
    },
    [feedEngine]
  );

  // Commit activeIndex only after scroll-snap settles (IntersectionObserver + scrollend / 120ms debounce fallback).
  // Deliberately omits `activeIndex` from deps so observers are not torn down and rebuilt on every swipe.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const container = feedContainerRef.current;
    if (!container || clips.length === 0) return;

    const settleFromScrollTop = () => {
      const h = container.clientHeight || window.innerHeight;
      if (h <= 0) return;
      const nextIdx = Math.max(
        0,
        Math.min(clipsLengthRef.current - 1, Math.round(container.scrollTop / h))
      );
      commitActiveIndex(nextIdx);
    };

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const onScrollDebounced = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(settleFromScrollTop, 120);
    };
    const onScrollEnd = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      settleFromScrollTop();
    };
    const onWheelLock = (e: WheelEvent) => {
      // Desktop trackpad/mouse wheel debounce: 1 deliberate gesture = exactly 1 slide (380ms lock)
      if (Math.abs(e.deltaY) < 18) return;
      e.preventDefault();
      const nowMs = Date.now();
      if (nowMs < wheelLockUntilRef.current) return;
      wheelLockUntilRef.current = nowMs + 380;
      const dir = e.deltaY > 0 ? 1 : -1;
      jumpToClipRef.current(activeIndexRef.current + dir);
    };

    let io: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          let bestIdx = -1;
          let bestRatio = 0;
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.65 && entry.intersectionRatio > bestRatio) {
              const rawIdx = (entry.target as HTMLElement).dataset.clipSlide;
              const parsed = rawIdx !== undefined ? Number(rawIdx) : -1;
              if (Number.isInteger(parsed) && parsed >= 0) {
                bestIdx = parsed;
                bestRatio = entry.intersectionRatio;
              }
            }
          }
          if (bestIdx >= 0) {
            commitActiveIndex(bestIdx);
          }
        },
        { root: container, threshold: [0.65, 0.85] }
      );
      const slides = container.querySelectorAll<HTMLElement>('[data-clip-slide]');
      slides.forEach((el) => io!.observe(el));
    }

    container.addEventListener('scrollend', onScrollEnd, { passive: true });
    container.addEventListener('scroll', onScrollDebounced, { passive: true });
    container.addEventListener('wheel', onWheelLock, { passive: false });
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      io?.disconnect();
      container.removeEventListener('scrollend', onScrollEnd);
      container.removeEventListener('scroll', onScrollDebounced);
      container.removeEventListener('wheel', onWheelLock);
    };
  }, [clips.length, commitActiveIndex]);

  const jumpToClip = useCallback(
    (targetIdx: number) => {
      const clamped = Math.max(0, Math.min(clips.length - 1, targetIdx));
      if (feedContainerRef.current) {
        const h = feedContainerRef.current.clientHeight || window.innerHeight;
        feedContainerRef.current.scrollTo({
          top: clamped * h,
          behavior: 'smooth',
        });
      }
      if (clamped !== activeIndexRef.current) {
        feedEngine.onSwipeTo(clamped);
        activeIndexRef.current = clamped;
        setActiveIndex(clamped);
        setIsPaused(false);
      }
    },
    [clips.length, feedEngine]
  );
  jumpToClipRef.current = jumpToClip;

  const triggerLikeOnly = useCallback(
    (clip: LamhatClip) => {
      if (likedSet.has(clip.track_id)) return;
      const cid = clip.clip_id || clip.track_id;
      const currentCount = likesByTrackId[clip.track_id] ?? clip.like_count ?? 0;
      const likeCtrl = v2LikeCtrlRef.current;
      if (likeCtrl) {
        void likeCtrl.toggle({
          clipId: cid,
          currentLiked: false,
          currentCount,
          forceLike: true,
          onOptimistic: (liked, count) => {
            setLikesByTrackId((p) => ({ ...p, [clip.track_id]: count }));
            if (liked && !likedSet.has(clip.track_id)) {
              toggleLike(clip.track_id);
            }
          },
        });
      } else {
        toggleLike(clip.track_id);
        setLikesByTrackId((p) => ({
          ...p,
          [clip.track_id]: (p[clip.track_id] ?? 0) + 1,
        }));
      }
      feedEngine.recordAction(cid, 'liked');
      vaultStore.upsertVaultItem('clip', cid, 'like', {
        title: clip.title || 'Liked Clip',
        subtitle: clip.reciter_name || undefined,
        thumbnail_url: clip.artwork_url || clip.video_poster_url || clip.reciter_avatar_url || undefined,
        deep_link: `/clips/${encodeURIComponent(cid)}`,
        part_number: clip.part_number || undefined,
      });
      toggleTrackReaction(clip.track_id, telemetryService.getUserId(), 1).catch(() => {});
    },
    [feedEngine, likedSet, likesByTrackId, toggleLike]
  );

  const handleToggleLike = useCallback(
    (clip: LamhatClip) => {
      const wasLiked = likedSet.has(clip.track_id);
      const cid = clip.clip_id || clip.track_id;
      const currentCount = likesByTrackId[clip.track_id] ?? clip.like_count ?? 0;
      toggleLike(clip.track_id);
      if (!wasLiked) {
        feedEngine.recordAction(cid, 'liked');
        vaultStore.upsertVaultItem('clip', cid, 'like', {
          title: clip.title || 'Liked Clip',
          subtitle: clip.reciter_name || undefined,
          thumbnail_url: clip.artwork_url || clip.video_poster_url || clip.reciter_avatar_url || undefined,
          deep_link: `/clips/${encodeURIComponent(cid)}`,
          part_number: clip.part_number || undefined,
        });
      } else {
        vaultStore.removeVaultItem('clip', cid, 'like');
      }
      const likeCtrl = v2LikeCtrlRef.current;
      if (likeCtrl) {
        void likeCtrl.toggle({
          clipId: cid,
          currentLiked: wasLiked,
          currentCount,
          onOptimistic: (_liked, count) => {
            setLikesByTrackId((p) => ({ ...p, [clip.track_id]: count }));
          },
        });
      } else {
        setLikesByTrackId((p) => ({
          ...p,
          [clip.track_id]: Math.max(0, (p[clip.track_id] ?? 0) + (wasLiked ? -1 : 1)),
        }));
      }
      toggleTrackReaction(clip.track_id, telemetryService.getUserId(), wasLiked ? 0 : 1).catch(() => {});
      showToast(wasLiked ? 'Removed from Liked' : 'Added to Liked');
    },
    [feedEngine, likedSet, likesByTrackId, showToast, toggleLike]
  );

  const handleToggleFollow = useCallback(
    (clip: LamhatClip) => {
      const creatorId = clip.reciter_id || '';
      if (!creatorId) return;
      const wasFollowing = followedSet.has(creatorId);
      toggleFollowScholar(creatorId);
      if (!wasFollowing) {
        feedEngine.recordAction(clip.clip_id || clip.track_id, 'followed_creator');
      }
    },
    [feedEngine, followedSet, toggleFollowScholar]
  );

  // Right-edge press-and-hold (>= 260ms): 2× speed; pull down >= 56px to lock; pull up >= 56px while locked to unlock.
  // Left/center press-and-hold (>= 320ms): Clean View mode.
  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (speedHoldTimerRef.current) {
      clearTimeout(speedHoldTimerRef.current);
      speedHoldTimerRef.current = null;
    }
    rightEdgeGestureRef.current = null;

    const rect = e.currentTarget.getBoundingClientRect();
    const isRightEdge = rect.width > 0 && e.clientX - rect.left >= rect.width * 0.72;

    if (isRightEdge) {
      const startedLocked = speed2xModeRef.current === 'locked';
      rightEdgeGestureRef.current = {
        startY: e.clientY,
        startedLocked,
        pointerId: e.pointerId,
      };
      if (!startedLocked) {
        speedHoldTimerRef.current = setTimeout(() => {
          speedHoldTimerRef.current = null;
          suppressClickUntilRef.current = Date.now() + 360;
          setSpeed2xMode('hold');
        }, 260);
      }
      return;
    }

    holdTimerRef.current = setTimeout(() => {
      suppressClickUntilRef.current = Date.now() + 340;
      setCleanView(true);
    }, 320);
  }, []);

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const gesture = rightEdgeGestureRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId) return;
      const dy = e.clientY - gesture.startY;
      if (gesture.startedLocked && dy <= -56) {
        rightEdgeGestureRef.current = null;
        suppressClickUntilRef.current = Date.now() + 340;
        setSpeed2xMode('off');
        showToast('Normal speed (1×)');
      } else if (!gesture.startedLocked && speed2xModeRef.current === 'hold' && dy >= 56) {
        rightEdgeGestureRef.current = null;
        suppressClickUntilRef.current = Date.now() + 340;
        setSpeed2xMode('locked');
        showToast('2× speed locked');
      }
    },
    [showToast]
  );

  const handleStagePointerEnd = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (speedHoldTimerRef.current) {
      clearTimeout(speedHoldTimerRef.current);
      speedHoldTimerRef.current = null;
    }
    rightEdgeGestureRef.current = null;
    setSpeed2xMode((prev) => {
      if (prev === 'hold') {
        suppressClickUntilRef.current = Date.now() + 260;
        return 'off';
      }
      return prev;
    });
    setCleanView((wasClean) => {
      if (wasClean) suppressClickUntilRef.current = Date.now() + 260;
      return false;
    });
  }, []);

  const handleUnmuteTap = useCallback(() => {
    audioUnlockedRef.current = true;
    setIsMuted(false);
    setAutoplayMutedNotice(false);
    const el = audioRef.current || persistentAudioRef.current;
    if (el) {
      el.muted = false;
      try {
        el.volume = 1;
      } catch {
        // ignore
      }
      el.play().catch(() => {});
    }
    if (nativeVideoRef.current) {
      nativeVideoRef.current.muted = false;
      nativeVideoRef.current.play().catch(() => {});
    }
  }, []);

  // Deferred single-tap (~220ms) Play/Pause; Double tap cancels pending toggle and triggers Like without audio stutter
  const handleStageClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      const clip = activeClipRef.current;
      if (!clip) return;

      if (!audioUnlockedRef.current || (autoplayMutedNotice && isMuted)) {
        handleUnmuteTap();
        if (autoplayMutedNotice && isMuted) return;
      }

      const now = Date.now();
      if (now - lastTapRef.current.time < 220) {
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        setTapPulse(null);
        triggerLikeOnly(clip);
        return;
      }

      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
      }
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        setIsPaused((prev) => {
          const next = !prev;
          const pid = Date.now();
          if (tapPulseTimerRef.current) {
            clearTimeout(tapPulseTimerRef.current);
          }
          setTapPulse({ id: pid, mode: next ? 'pause' : 'play' });
          // Resume holds 320ms before exiting; pause clears cleanly after enter + brief hold
          const clearDelay = next ? 420 : 470;
          tapPulseTimerRef.current = setTimeout(() => {
            tapPulseTimerRef.current = null;
            setTapPulse((cur) => (cur?.id === pid ? null : cur));
          }, clearDelay);
          return next;
        });
      }, 220);
    },
    [autoplayMutedNotice, handleUnmuteTap, isMuted, triggerLikeOnly]
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const measureTabs = () => {
      const next: IndicatorLayout[] = [];
      for (let i = 0; i < 2; i += 1) {
        const el = tabBtnRefs.current[i];
        if (!el) return;
        next.push({ x: el.offsetLeft, width: el.offsetWidth });
      }
      setTabLayouts(next);
    };
    measureTabs();
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(measureTabs)
        : 0;
    const fontsReady =
      typeof document !== 'undefined'
        ? (document as Document & { fonts?: FontFaceSet }).fonts?.ready
        : undefined;
    if (fontsReady) {
      fontsReady.then(measureTabs).catch(() => {});
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', measureTabs);
    }
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(raf);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', measureTabs);
      }
    };
  }, [isDesktop, width]);

  useEffect(() => {
    return () => {
      if (tapPulseTimerRef.current) {
        clearTimeout(tapPulseTimerRef.current);
        tapPulseTimerRef.current = null;
      }
    };
  }, []);

  // Desktop keyboard shortcuts: ArrowDown/J, ArrowUp/K, Space, M, L, S, B, Esc
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = (activeEl?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        e.stopPropagation();
        jumpToClip(activeIndexRef.current + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        e.stopPropagation();
        jumpToClip(activeIndexRef.current - 1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        setIsPaused((p) => !p);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setIsMuted((m) => {
          const next = !m;
          if (!next) setAutoplayMutedNotice(false);
          return next;
        });
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        if (activeClipRef.current) handleToggleLike(activeClipRef.current);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        if (activeClipRef.current) {
          handleToggleSave(activeClipRef.current);
          feedEngine.recordAction(activeClipRef.current.clip_id || activeClipRef.current.track_id, 'saved');
        }
      } else if (e.key === 'Escape') {
        if (
          filterSheetOpen ||
          shareSheetClip ||
          moreMenuClip ||
          playlistPickerClip ||
          translateSheetOpen
        ) {
          setFilterSheetOpen(false);
          setShareSheetClip(null);
          setMoreMenuClip(null);
          setPlaylistPickerClip(null);
          setTranslateSheetOpen(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    feedEngine,
    filterSheetOpen,
    handleToggleLike,
    handleToggleSave,
    jumpToClip,
    moreMenuClip,
    onClose,
    playlistPickerClip,
    shareSheetClip,
    showToast,
    translateSheetOpen,
  ]);

  const handleConvertToFullTrack = useCallback(
    async (clip: LamhatClip) => {
      if (clip.clip_source === 'native_clip') return;
      const exactMillis = Math.max(
        0,
        Math.round((audioRef.current?.currentTime ?? clip.clip_start_sec) * 1000)
      );
      audioRef.current?.pause();
      const fullTrack = lamhatClipToTrack(clip);
      const upcomingFullTracks = clips
        .slice(activeIndex + 1, activeIndex + 8)
        .filter((c) => c.clip_source !== 'native_clip')
        .map(lamhatClipToTrack);

      pinTrackToQuickPicks(clip.track_id);
      feedEngine.recordAction(clip.clip_id || clip.track_id, 'clicked_full');
      void feedEngine.flushSignals(false);

      await playTrack(fullTrack, [fullTrack, ...upcomingFullTracks], exactMillis);

      if (onHandoffToFullTrack) {
        onHandoffToFullTrack(fullTrack, exactMillis, true);
      } else if (onClose) {
        onClose();
      }
    },
    [activeIndex, clips, onClose, onHandoffToFullTrack, playTrack]
  );

  // Strictly MP4 video download/share with synchronous gesture unlock + real-time progress
  const runClipExport = useCallback(
    (clip: LamhatClip, mode: 'share' | 'download') => {
      if (exportState) {
        // Re-reveal the single unified download progress popup with live progress, then auto-hide.
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('taffarus:show-export-progress'));
        }
        return;
      }
      if (activeExportJob && (activeExportJob.status === 'ready' || activeExportJob.status === 'error')) {
        dismissExportJob(activeExportJob.clipId);
      }

      const sourceVideo = clip.clip_source === 'native_clip' && clip.video_url
        ? resolveClipAudioUrl(clip.video_url)
        : null;
      const srcUrl = sourceVideo || (clip.track_id
        ? `${getApiOrigin()}/api/stream/${encodeURIComponent(clip.track_id)}`
        : clip.r2_audio_url || clip.audio_url);
      if (!srcUrl) {
        showToast('No audio source available for download');
        return;
      }

      // Unlock AudioContext synchronously inside user tap before any async work
      const unlockedAudioCtx = createUnlockedAudioContext();

      const slideIdx = clips.findIndex((c) => (c.clip_id || c.track_id) === (clip.clip_id || clip.track_id));
      const bd = slideIdx >= 0 ? resolvedBackdrops[slideIdx] : undefined;
      const winStart = activeClipWindow.startSec;
      const winEnd = activeClipWindow.endSec;

      let exportLyrics: LyricsPayload | null = null;
      if (clip.clip_source !== 'native_clip') {
        const resolved = resolveLyricsForTrack(
          lyricsByKeyRef.current,
          clip.track_id,
          requestedTransLang,
          winStart,
          winEnd,
          clip.duration_sec
        );
        if (
          resolved &&
          hasReliableSyncedLyricsForWindow(resolved, winStart, winEnd, clip.duration_sec)
        ) {
          exportLyrics = resolved;
        } else {
          const inline = normalizeInlineLyricsSlice(
            clip.lyrics_slice,
            clip.track_id,
            requestedTransLang || 'original'
          );
          if (
            inline &&
            hasReliableSyncedLyricsForWindow(inline, winStart, winEnd, clip.duration_sec)
          ) {
            exportLyrics = inline;
          }
        }
      }

      showToast(mode === 'share' ? 'Preparing clip to share…' : 'Downloading clip…');
      // Clips v2: enqueue lightweight byte-range offline audio copy concurrently (MAX_CONCURRENT=3)
      if (mode === 'download' && v2DownloadQueueRef.current && srcUrl) {
        const rawClip = clip as unknown as Record<string, unknown>;
        const startByte = Math.max(0, Number(rawClip.start_byte ?? 0));
        const endByte = Math.max(startByte + 1, Number(rawClip.end_byte ?? startByte + 512 * 1024));
        v2DownloadQueueRef.current.enqueue({
          clipId: clip.clip_id || clip.track_id,
          title: clip.title || 'Clip',
          audioUrl: srcUrl,
          startByte,
          endByte,
        });
      }
      const startExportWithLyrics = (finalLyrics: LyricsPayload | null) => {
        enqueueBackgroundClipExport({
          clip: {
            ...clip,
            clip_start_sec: winStart,
            clip_end_sec: winEnd,
          },
          audioUrl: srcUrl,
          backdropVideoUrl: sourceVideo || (!bd?.posterOnly ? bd?.item?.url : null) || null,
          backdropPosterUrl: bd?.item?.posterUrl || null,
          lyrics: finalLyrics,
          translationLang,
          audioCtx: unlockedAudioCtx,
          mode,
          autoTriggerIfOnClips: () =>
            typeof window !== 'undefined' && window.location.pathname.startsWith('/clips'),
        }).catch((err: any) => {
          showToast(err?.message || 'Clip download failed');
        });
      };

      if (clip.clip_source !== 'native_clip' && !exportLyrics) {
        const track = lamhatClipToTrack(clip);
        Promise.race([
          fetchSyncedLyrics(track, clip.duration_sec, requestedTransLang || 'original', Math.round(winStart * 1000)).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2500)),
        ]).then((fetched) => {
          const valid =
            fetched &&
            hasReliableSyncedLyricsForWindow(fetched, winStart, winEnd, clip.duration_sec)
              ? fetched
              : null;
          startExportWithLyrics(valid);
        });
      } else {
        startExportWithLyrics(exportLyrics);
      }
    },
    [
      activeClipWindow.endSec,
      activeClipWindow.startSec,
      activeExportJob,
      clips,
      exportState,
      requestedTransLang,
      resolvedBackdrops,
      showToast,
      translationLang,
    ]
  );

  const handleDownloadClip = useCallback(
    (clip: LamhatClip) => {
      runClipExport(clip, 'download');
    },
    [runClipExport]
  );

  const handleShareClip = useCallback(async (clip: LamhatClip) => {
    if (Platform.OS !== 'web') return;
    const shareUrl =
      clip.deep_link || `https://taffarus.com/clips/${encodeURIComponent(clip.track_id)}`;
    const { shareTitle, shareText } = buildShortShareMeta(
      clip.title,
      clip.reciter_name,
      shareUrl
    );
    feedEngine.recordAction(clip.clip_id || clip.track_id, 'shared');

    // Invoke native OS share sheet synchronously within the user tap gesture (never auto-downloads or blocks on video render)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    setShareSheetClip(clip);
  }, []);

  const handleDislikeOrNotInterested = useCallback(
    (clip: LamhatClip) => {
      setMoreMenuClip(null);
      const cid = clip.clip_id || clip.track_id;
      seenClipIdsRef.current.add(cid);
      toggleTrackReaction(clip.track_id, telemetryService.getUserId(), -1).catch(() => {});
      feedEngine.recordAction(cid, 'not_interested');
      setIsPaused(false);
      showToast('Fewer clips like this');
    },
    [feedEngine, showToast]
  );

  const handleScrubClip = useCallback(
    (clip: LamhatClip, frac: number) => {
      const clampedFrac = Math.max(0, Math.min(1, frac));
      if (clip.clip_source === 'native_clip') {
        const v = nativeVideoRef.current;
        if (!v) return;
        const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : nativeDurSec;
        const nextTime = clampedFrac * dur;
        try {
          v.currentTime = nextTime;
        } catch {
          // ignore
        }
        return;
      }
      const el = audioRef.current;
      if (!el) return;
      const { startSec, endSec } = activeWindowRef.current;
      const nextTime = startSec + clampedFrac * Math.max(1, endSec - startSec);
      try {
        el.currentTime = nextTime;
      } catch {
        // ignore
      }
    },
    [nativeDurSec]
  );

  const getMediaTimeSec = useCallback(() => {
    const clip = activeClipRef.current;
    if (clip?.clip_source === 'native_clip') {
      return nativeVideoRef.current?.currentTime ?? 0;
    }
    const win = activeWindowRef.current;
    const el = audioRef.current;
    const activeKey = clip ? clip.clip_id || clip.track_id : null;
    if (
      !el ||
      !activeKey ||
      audioLoadedClipKeyRef.current !== activeKey ||
      el.readyState < 2 ||
      el.seeking
    ) {
      return win.startSec;
    }
    const cur = el.currentTime;
    // Never expose pre-seek 0:00 timestamp while audio is still seeking into a mid-track clip window
    if (win.startSec > 0.5 && cur < win.startSec - 2.0) {
      return win.startSec;
    }
    return cur;
  }, []);

  const handleOpenTranslateMenu = useCallback(() => setTranslateSheetOpen(true), []);
  const handleOpenMoreMenu = useCallback((c: LamhatClip, anchorEl?: HTMLElement | null) => {
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const r = anchorEl.getBoundingClientRect();
      setMoreMenuAnchor({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    } else {
      setMoreMenuAnchor(null);
    }
    setMoreMenuClip(c);
  }, []);
  const handleOpenCreator = useCallback(
    (c: LamhatClip) => {
      const slug = c.reciter_slug || slugifyLabel(c.reciter_name || 'scholar');
      onNavigate?.(`/scholar/${encodeURIComponent(slug)}`);
    },
    [onNavigate]
  );
  const handleNativeVideoRef = useCallback((el: HTMLVideoElement | null) => {
    nativeVideoRef.current = el;
  }, []);
  const handleNativeTimeTick = useCallback((_cur: number, dur: number) => {
    if (dur > 0) setNativeDurSec((prev) => (prev === dur ? prev : dur));
  }, []);
  const handleNativeAutoplayBlocked = useCallback(() => {
    setIsMuted(true);
    setAutoplayMutedNotice(true);
  }, []);
  const handleNativeEndedLoop = useCallback(() => {
    if (autoScrollRef.current && activeIndexRef.current + 1 < clipsLengthRef.current) {
      jumpToClipRef.current(activeIndexRef.current + 1);
      return;
    }
    const v = nativeVideoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
  }, []);

  if (Platform.OS !== 'web') {
    return (
      <View style={nativeStyles.root}>
        <View style={nativeStyles.header}>
          <Text style={nativeStyles.title}>Clips</Text>
          {onClose ? (
            <TouchableOpacity
              onPress={onClose}
              style={nativeStyles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close Clips"
            >
              <Ionicons name="close" size={22} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          ) : null}
        </View>
        {activeClip ? (
          <View style={nativeStyles.card}>
            <Text style={nativeStyles.clipTitle}>
              {formatShortClipTitle(activeClip.title, activeClip.reciter_name, 52)}
            </Text>
            <Text style={nativeStyles.clipSub}>{activeClip.reciter_name}</Text>
            {activeClip.clip_source !== 'native_clip' ? (
              <TouchableOpacity
                style={nativeStyles.fullBtn}
                accessibilityRole="button"
                onPress={() => handleConvertToFullTrack(activeClip)}
              >
                <Text style={nativeStyles.fullBtnText}>Listen full track</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <div
      className="clips-viewport-lock"
      style={
        isDesktop
          ? {
              position: 'relative',
              flex: 1,
              height: '100%',
              width: '100%',
              zIndex: 'auto',
              backgroundColor: LAWAIH_TOKENS.bgCanvas,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }
          : {
              position: 'fixed',
              inset: 0,
              height: '100dvh',
              width: '100%',
              zIndex: Z_INDEX.DRAWER_PANEL,
              backgroundColor: '#0A0B0C',
              overflow: 'hidden',
            }
      }
    >
      {/* Floating Light/Dark Mode Switch Only on Desktop (no top bar on /clips) */}
      {isDesktop ? (
        <div
          data-clips-theme-switch="1"
          style={{
            position: 'absolute',
            top: 14,
            right: 16,
            zIndex: Z_LOCAL.CHROME_TOP,
            opacity: cleanView ? 0 : 1,
            pointerEvents: cleanView ? 'none' : 'auto',
            transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <ThemeToggle />
        </div>
      ) : null}

      {/* Following | For You Overlay — Pinned INSIDE the top center of the video frame on BOTH desktop & mobile */}
      {isDesktop ? (
        <div
          data-clips-header="1"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: Z_LOCAL.CHROME,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            gap: isWideDesktop ? 18 : 0,
            paddingInline: isWideDesktop ? 24 : 0,
            paddingTop: 12,
            paddingBottom: 12,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            opacity: cleanView ? 0 : 1,
            transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          {isWideDesktop ? <div className="clips-desktop-side-meta" aria-hidden="true" /> : null}
          <div
            style={{
              aspectRatio: '9 / 16',
              maxHeight: '100%',
              height: '100%',
              width: 'auto',
              maxWidth: isWideDesktop ? 'min(520px, calc(100% - 140px))' : 'calc(100% - 32px)',
              borderRadius: 4,
              overflow: 'hidden',
              position: 'relative',
              flexShrink: 0,
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                paddingTop: 14,
                paddingBottom: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background:
                  'linear-gradient(to bottom, rgba(0, 0, 0, 0.50) 0%, rgba(0, 0, 0, 0.16) 60%, transparent 100%)',
                pointerEvents: 'none',
              }}
            >
              <nav
                ref={tabNavRef}
                aria-label="Clips feed switcher"
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 22,
                  pointerEvents: cleanView ? 'none' : 'auto',
                }}
              >
                {(
                  [
                    { id: 'following' as ClipFeedTab, label: 'Following' },
                    { id: 'for_you' as ClipFeedTab, label: 'For You' },
                  ] as const
                ).map((t, idx) => {
                  const active = feedTab === t.id;
                  return (
                    <button
                      key={t.id}
                      ref={(el) => {
                        tabBtnRefs.current[idx] = el;
                      }}
                      type="button"
                      aria-pressed={active}
                      data-clips-tab={t.id}
                      onClick={() => setFeedTab(t.id)}
                      style={{
                        position: 'relative',
                        height: 30,
                        padding: '0 2px',
                        border: 'none',
                        borderRadius: 0,
                        background: 'transparent',
                        color: '#FFFFFF',
                        opacity: active ? 1 : 0.68,
                        fontSize: 15,
                        fontWeight: active ? 600 : 500,
                        textShadow: '0 1px 6px rgba(0, 0, 0, 0.72)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        transition: `opacity ${TAFFARUS_MOTION.duration.micro}ms ${TAFFARUS_MOTION.css.tactile}`,
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
                <SlidingIndicator
                  activeIndex={feedTab === 'following' ? 0 : 1}
                  layouts={tabLayouts}
                  variant="underline"
                  color="#FFFFFF"
                  style={{ bottom: 2 }}
                />
              </nav>
            </div>
          </div>
          {isWideDesktop ? (
            <>
              <div className="clips-desktop-action-rail" aria-hidden="true" />
              <div className="clips-desktop-side-meta-spacer" aria-hidden="true" />
            </>
          ) : null}
        </div>
      ) : (
        <header
          data-clips-header="1"
          style={{
            position: 'absolute',
            flexShrink: 0,
            top: 0,
            left: 0,
            right: 0,
            zIndex: Z_LOCAL.CHROME,
            paddingTop: 'max(14px, env(safe-area-inset-top, 0px))',
            paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))',
            paddingRight: 'max(16px, env(safe-area-inset-right, 0px))',
            paddingBottom: 10,
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            background: 'transparent',
            pointerEvents: 'none',
            opacity: cleanView ? 0 : 1,
            transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
            {onClose ? (
              <button
                type="button"
                aria-label="Close Clips"
                onClick={onClose}
                style={{
                  width: 36,
                  height: 36,
                  border: 'none',
                  background: 'transparent',
                  color: '#E5E5E7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  pointerEvents: cleanView ? 'none' : 'auto',
                  filter: 'none',
                }}
              >
                <Ionicons name="arrow-back" size={20} color="#E5E5E7" aria-hidden={true} />
              </button>
            ) : null}
          </div>

          <nav
            ref={tabNavRef}
            aria-label="Clips feed switcher"
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              pointerEvents: cleanView ? 'none' : 'auto',
            }}
          >
            {(
              [
                { id: 'following' as ClipFeedTab, label: 'Following' },
                { id: 'for_you' as ClipFeedTab, label: 'For You' },
              ] as const
            ).map((t, idx) => {
              const active = feedTab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabBtnRefs.current[idx] = el;
                  }}
                  type="button"
                  aria-pressed={active}
                  data-clips-tab={t.id}
                  onClick={() => setFeedTab(t.id)}
                  style={{
                    position: 'relative',
                    height: 32,
                    padding: '0 2px',
                    border: 'none',
                    borderRadius: 0,
                    background: 'transparent',
                    color: '#FFFFFF',
                    opacity: active ? 1 : 0.65,
                    fontSize: 15,
                    fontWeight: active ? 600 : 500,
                    textShadow: '0 1px 4px rgba(0, 0, 0, 0.65)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: `opacity ${TAFFARUS_MOTION.duration.micro}ms ${TAFFARUS_MOTION.css.tactile}`,
                  }}
                >
                  {t.label}
                </button>
              );
            })}
            <SlidingIndicator
              activeIndex={feedTab === 'following' ? 0 : 1}
              layouts={tabLayouts}
              variant="underline"
              color="#FFFFFF"
              style={{ bottom: 2 }}
            />
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
            <button
              type="button"
              aria-label="Filter clips"
              aria-expanded={filterSheetOpen}
              data-clips-filter-btn="1"
              onClick={() => setFilterSheetOpen((open) => !open)}
              style={{
                position: 'relative',
                width: 36,
                height: 36,
                border: 'none',
                background: 'transparent',
                color: '#E5E5E7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                pointerEvents: cleanView ? 'none' : 'auto',
                filter: 'none',
              }}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color="#E5E5E7"
                aria-hidden={true}
              />
              {topicFilter ? (
                <span
                  aria-hidden="true"
                  data-clips-filter-dot="1"
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    width: 6,
                    height: 6,
                    borderRadius: 2,
                    backgroundColor: 'var(--taffarus-accent-primary, #FFFFFF)',
                  }}
                />
              ) : null}
            </button>
          </div>
        </header>
      )}

      {/* Desktop Arrow Step Buttons (anchored cleanly to right edge inside Clips pane) */}
      {isDesktop && clips.length > 1 && !cleanView ? (
        <div
          style={{
            position: 'absolute',
            right: 20,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: Z_LOCAL.CHROME,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <button
            type="button"
            aria-label="Previous clip"
            disabled={activeIndex === 0}
            onClick={() => jumpToClip(activeIndex - 1)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 2,
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: 'none',
              color: LAWAIH_TOKENS.textPrimary,
              opacity: activeIndex === 0 ? 0.35 : 0.94,
              cursor: activeIndex === 0 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="chevron-up" size={20} color={LAWAIH_TOKENS.textPrimary} aria-hidden={true} />
          </button>
          <button
            type="button"
            aria-label="Next clip"
            disabled={activeIndex >= clips.length - 1}
            onClick={() => jumpToClip(activeIndex + 1)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 2,
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              border: 'none',
              color: LAWAIH_TOKENS.textPrimary,
              opacity: activeIndex >= clips.length - 1 ? 0.35 : 0.94,
              cursor: activeIndex >= clips.length - 1 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="chevron-down" size={20} color={LAWAIH_TOKENS.textPrimary} aria-hidden={true} />
          </button>
        </div>
      ) : null}

      {/* Main Scroll-Snap Feed */}
      {loading && clips.length === 0 ? (
        <div
          style={{
            flex: isDesktop ? 1 : undefined,
            minHeight: isDesktop ? 0 : undefined,
            height: isDesktop ? 'auto' : '100dvh',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBlock: isDesktop ? 10 : 0,
            backgroundColor: isDesktop ? LAWAIH_TOKENS.bgCanvas : '#0A0B0C',
          }}
        >
          <div
            className={isDesktop ? 'lawaih-clip-shimmer clips-desktop-stage-compact' : 'lawaih-clip-shimmer'}
            style={{
              ...(isDesktop
                ? {
                    aspectRatio: '9 / 16',
                    maxHeight: '100%',
                    height: '100%',
                    width: 'auto',
                    maxWidth: 'calc(100% - 32px)',
                    borderRadius: 4,
                  }
                : {
                    width: '100%',
                    height: '100dvh',
                  }),
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: '24px 20px',
              boxSizing: 'border-box',
              gap: 12,
              backgroundColor: '#141416',
            }}
          >
            <div style={{ width: '58%', height: 16, borderRadius: 4, backgroundColor: '#1C1D20' }} />
            <div style={{ width: '36%', height: 12, borderRadius: 4, backgroundColor: '#242528' }} />
          </div>
        </div>
      ) : clips.length === 0 ? (
        <div
          data-testid="clips-empty-or-error"
          style={{
            flex: isDesktop ? 1 : undefined,
            minHeight: isDesktop ? 0 : undefined,
            height: isDesktop ? 'auto' : '100dvh',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: '0 24px',
            textAlign: 'center',
            backgroundColor: isDesktop ? LAWAIH_TOKENS.bgCanvas : '#0A0B0C',
            color: isDesktop ? LAWAIH_TOKENS.textSecondary : '#8E9696',
          }}
        >
          <span
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: isDesktop ? LAWAIH_TOKENS.textPrimary : '#E5E5E7',
            }}
          >
            {feedTab === 'following' && !feedError
              ? 'Follow creators to populate Following'
              : feedError
              ? 'Unable to load clips'
              : 'Loading clips'}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {feedError ? (
              <button
                type="button"
                data-testid="clips-retry-button"
                onClick={() => {
                  void feedEngine.initialize({ tab: feedTab, categoryFilter: topicFilter, forceReset: true });
                }}
                style={{
                  minHeight: 38,
                  padding: '0 18px',
                  borderRadius: 2,
                  border: 'none',
                  backgroundColor: '#141416',
                  color: '#E5E5E7',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            ) : null}
            <button
              type="button"
              data-testid="clips-back-for-you"
              onClick={() => {
                setFeedTab('for_you');
                setTopicFilter(null);
                void feedEngine.initialize({ tab: 'for_you', categoryFilter: null, forceReset: true });
              }}
              style={{
                minHeight: 38,
                padding: '0 18px',
                borderRadius: 2,
                border: 'none',
                backgroundColor: '#1C1D20',
                color: '#E5E5E7',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              For You
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={feedContainerRef}
          className="clips-scroll-container"
          data-clips-feed="1"
          style={{
            flex: isDesktop ? 1 : undefined,
            minHeight: isDesktop ? 0 : undefined,
            height: isDesktop ? 'auto' : '100dvh',
            width: '100%',
            overflowY: 'scroll',
            overflowX: 'hidden',
            scrollSnapType: 'y mandatory',
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorY: 'contain',
            boxSizing: 'border-box',
            backgroundColor: isDesktop ? LAWAIH_TOKENS.bgCanvas : '#0A0B0C',
          }}
        >
          {clips.map((clip, idx) => {
            const slideKey = `${feedTab}-${topicFilter || 'all'}-${clip.clip_id || clip.track_id}-${idx}`;
            if (Math.abs(idx - activeIndex) > 2) {
              return (
                <section
                  key={slideKey}
                  className="clip-slide"
                  data-clip-slide={idx}
                  data-creator-id={clip.reciter_id || ''}
                  data-clip-id={clip.clip_id || clip.track_id}
                  style={{
                    height: isDesktop ? '100%' : '100dvh',
                    minHeight: isDesktop ? '100%' : '100dvh',
                    maxHeight: isDesktop ? '100%' : '100dvh',
                    width: '100%',
                    scrollSnapAlign: 'start',
                    scrollSnapStop: 'always',
                    backgroundColor: isDesktop ? LAWAIH_TOKENS.bgCanvas : '#0A0B0C',
                  }}
                />
              );
            }
            const isActiveSlide = idx === activeIndex;
            const winStart = isActiveSlide
              ? activeClipWindow.startSec
              : Math.max(0, Number(clip.clip_start_sec) || 0);
            const winEnd = isActiveSlide
              ? activeClipWindow.endSec
              : Math.max(winStart + 15, Number(clip.clip_end_sec) || winStart + 25);
            const resolvedSlideLyrics = resolveLyricsForTrack(
              lyricsByKey,
              clip.track_id,
              requestedTransLang,
              winStart,
              winEnd,
              clip.duration_sec
            );
            const reciterMeta =
              (clip.reciter_id && reciterLookups.byId.get(String(clip.reciter_id))) ||
              (clip.reciter_slug && reciterLookups.bySlug.get(String(clip.reciter_slug).toLowerCase())) ||
              null;
            const isVerifiedCreator = Boolean(
              reciterMeta?.verified_badge ||
                reciterMeta?.is_verified_sunni ||
                reciterMeta?.is_verified ||
                reciterMeta?.is_blue_tick
            );
            const isGreenTickCreator = Boolean(reciterMeta?.is_green_tick);
            return (
              <ClipSlide
                key={slideKey}
                clip={clipsWithCta[idx] || clip}
                idx={idx}
                isActive={isActiveSlide}
                isNextSlide={idx === activeIndex + 1}
                isDesktop={isDesktop}
                isWideDesktop={isWideDesktop}
                isVerified={isVerifiedCreator}
                isGreenTick={isGreenTickCreator}
                speed2xMode={isActiveSlide ? speed2xMode : 'off'}
                isPlaying={!isPaused}
                isMuted={isMuted}
                isHiddenDoc={isHiddenDoc}
                cleanView={cleanView}
                autoplayMutedNotice={autoplayMutedNotice}
                tapPulse={isActiveSlide ? tapPulse : null}
                backdrop={
                  resolvedBackdrops[idx] || {
                    scene: 'minimal',
                    item: null,
                    backdropType: 'image',
                    posterOnly: true,
                    isMinimal: true,
                  }
                }
                lyrics={resolvedSlideLyrics}
                translationLang={translationLang}
                isLiked={likedSet.has(clip.track_id)}
                isSaved={savedClipIds.has(clip.clip_id || clip.track_id)}
                isFollowing={Boolean(clip.reciter_id && followedSet.has(clip.reciter_id))}
                likeCount={likesByTrackId[clip.track_id] ?? 0}
                windowStartSec={winStart}
                windowEndSec={winEnd}
                getMediaTimeSec={getMediaTimeSec}
                onPointerDownStage={handleStagePointerDown}
                onPointerMoveStage={handleStagePointerMove}
                onPointerUpStage={handleStagePointerEnd}
                onClickStage={handleStageClick}
                onUnmuteTap={handleUnmuteTap}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onToggleFollow={handleToggleFollow}
                onToggleMute={handleToggleMute}
                onShare={handleShareClip}
                onDownload={handleDownloadClip}
                isDownloading={Boolean(
                  exportState &&
                    (exportState.trackId === (clip.clip_id || clip.track_id) ||
                      exportState.trackId === clip.track_id)
                )}
                downloadProgress={exportState?.progress ?? 0}
                onOpenTranslateMenu={handleOpenTranslateMenu}
                onOpenMoreMenu={handleOpenMoreMenu}
                onListenFullTrack={handleConvertToFullTrack}
                onOpenCreator={handleOpenCreator}
                onScrub={handleScrubClip}
                bufferState={
                  isActiveSlide
                    ? activeBufferState
                    : { visible: false, fadingOut: false, message: null, stageIndex: 0, showRecoveryActions: false }
                }
                backdropStallEpoch={backdropStallEpoch}
                onRetryStream={handleRetryStream}
                onJumpNextClip={() => jumpToClip(activeIndex + 1)}
                onNativeVideoRef={handleNativeVideoRef}
                onNativeTimeTick={handleNativeTimeTick}
                onNativeAutoplayBlocked={handleNativeAutoplayBlocked}
                onNativeEndedLoop={handleNativeEndedLoop}
              />
            );
          })}
        </div>
      )}


      <LamhatOverlaySheets
        isDesktop={isDesktop}
        filterSheetOpen={filterSheetOpen}
        setFilterSheetOpen={setFilterSheetOpen}
        topicFilter={topicFilter}
        setTopicFilter={setTopicFilter}
        translateSheetOpen={translateSheetOpen}
        setTranslateSheetOpen={setTranslateSheetOpen}
        translationLang={translationLang}
        setTranslationLang={setTranslationLang}
        shareSheetClip={shareSheetClip}
        setShareSheetClip={setShareSheetClip}
        moreMenuClip={moreMenuClip}
        setMoreMenuClip={setMoreMenuClip}
        moreMenuAnchor={moreMenuAnchor}
        playlistPickerClip={playlistPickerClip}
        setPlaylistPickerClip={setPlaylistPickerClip}
        exportState={exportState}
        isMuted={isMuted}
        setIsMuted={setIsMuted}
        autoScrollEnabled={autoScrollEnabled}
        onToggleAutoScroll={handleToggleAutoScroll}
        handleUnmuteTap={handleUnmuteTap}
        handleConvertToFullTrack={handleConvertToFullTrack}
        runClipExport={runClipExport}
        handleDislikeOrNotInterested={handleDislikeOrNotInterested}
        isCollectionItemSaved={isCollectionItemSaved}
        toggleSaveCollectionItem={toggleSaveCollectionItem}
        playlists={playlists}
        createPlaylist={createPlaylist}
        addTrackToPlaylist={addTrackToPlaylist}
        openReportModal={openReportModal}
        showToast={showToast}
        onNavigate={onNavigate}
        onClose={onClose}
      />

    </div>
  );
};

const nativeStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: LAWAIH_TOKENS.bgCanvas,
    padding: 20,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  title: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 8,
  },
  card: {
    backgroundColor: LAWAIH_TOKENS.bgSurface,
    borderRadius: 4,
    padding: 20,
    gap: 12,
    marginBottom: 40,
  },
  clipTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  clipSub: {
    color: LAWAIH_TOKENS.textSecondary,
    fontSize: 14,
  },
  fullBtn: {
    marginTop: 8,
    height: 46,
    borderRadius: 2,
    backgroundColor: LAWAIH_TOKENS.accentPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullBtnText: {
    color: LAWAIH_TOKENS.accentOnPrimary,
    fontWeight: '600',
    fontSize: 16,
  },
});
