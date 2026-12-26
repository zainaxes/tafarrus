import { installTitle, installSummary } from '../../shared/installOptions.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { DecorativeIonicons as Ionicons } from './DecorativeIonicons';
import { ENCORE, slugifyLabel } from '../constants/encoreTheme';
import { Z_INDEX } from '../theme/zIndex';
import { useLawaih } from '../context/LawaihContext';
import { injectEncoreStyles } from '../styles/injectEncoreStyles';
import { useWebRouter } from '../hooks/useWebRouter';
import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useSilentAutoUpdate } from '../hooks/useSilentAutoUpdate';
import { Book, Track } from '../types/catalog';
import { fetchBookByIdOrSlug } from '../services/catalogService';
import { resolvePlaybackShortcut } from '../utils/keyboardShortcuts';
import {
  buildMainCanonicalUrl,
  getCategoryClientSeo,
  isCleanClientScholarSlug,
  isNoIndexRouteName,
  shouldDeferClientHeadUpdate,
  shouldSuppressAutoOnboarding,
} from '../utils/clientSeo';

import { ThemeToggle } from './encore/ThemeToggle';
import { DaroodPillAndPanel } from '../features/darood/DaroodPillAndPanel';
import { SolarIcon, type SolarIconName } from './icons/SolarIcons';
import { GlobalTopBar, LawaihMarkSvg, ProfileDropdownButton } from './encore/GlobalTopBar';
import { AppShellLayoutProvider, useAppShellLayout } from '../context/AppShellLayoutContext';
import { shellLabel } from '../modules/tadabbur/language/shellLabels';
import { TadabburLanguageProvider, useTadabburLanguage } from '../context/TadabburLanguageContext';
import { ComfortModeProvider } from '../features/comfort/ComfortModeProvider';
import { resolveMasailRedirectPath } from '../utils/phase1ShellLogic';
import { Sidebar } from './Sidebar';
import { AppFooter } from './AppFooter';
import { EncorePlayerBar } from './encore/EncorePlayerBar';
import {
  SocialErrorToast,
  realtimeSocialStore,
  registerAuthPromptOpener,
  initEngagementOfflineSync,
  executePendingSocialAuthIntent,
  flushOfflineMutationQueue,
} from './social';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const RightNowPlayingPanel = lazyWithRetry(() =>
  import('./encore/RightNowPlayingPanel').then((m) => ({ default: m.RightNowPlayingPanel }))
);
const ContextMenuModal = lazyWithRetry(() =>
  import('./encore/ContextMenuModal').then((m) => ({ default: m.ContextMenuModal }))
);

const LyricsView = lazyWithRetry(() =>
  import('./encore/LyricsView').then((m) => ({ default: m.LyricsView }))
);
const QualityPickerSheet = lazyWithRetry(() =>
  import('./QualityPickerSheet').then((m) => ({ default: m.QualityPickerSheet }))
);
const ReportModal = lazyWithRetry(() =>
  import('./ReportModal').then((m) => ({ default: m.ReportModal }))
);
const SaveToPlaylistModal = lazyWithRetry(() =>
  import('./SaveToPlaylistModal').then((m) => ({ default: m.SaveToPlaylistModal }))
);
const SettingsModal = lazyWithRetry(() =>
  import('./SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const SyncedMushafSheet = lazyWithRetry(() =>
  import('./SyncedMushafSheet').then((m) => ({ default: m.SyncedMushafSheet }))
);
const OnboardingFlow = lazyWithRetry(() =>
  import('./onboarding/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
const FirstLaunchOverlay = lazyWithRetry(() =>
  import('../features/onboarding/FirstLaunchOverlay').then((m) => ({ default: m.FirstLaunchOverlay }))
);
const LamhatPlayer = lazyWithRetry(() =>
  import('./LamhatPlayer').then((m) => ({ default: m.LamhatPlayer }))
);
const HalqahRoom = lazyWithRetry(() =>
  import('./HalqahRoom').then((m) => ({ default: m.HalqahRoom }))
);
const BlendView = lazyWithRetry(() =>
  import('./BlendView').then((m) => ({ default: m.BlendView }))
);
const RecapStories = lazyWithRetry(() =>
  import('./RecapStories').then((m) => ({ default: m.RecapStories }))
);
const LawaihPlusModal = lazyWithRetry(() =>
  import('./LawaihPlusModal').then((m) => ({ default: m.LawaihPlusModal }))
);
const SupportModalHost = lazyWithRetry(() =>
  import('./SupportModal').then((m) => ({ default: m.SupportModalHost }))
);
const MigrationImporter = lazyWithRetry(() =>
  import('./MigrationImporter').then((m) => ({ default: m.MigrationImporter }))
);
const AdminMLOpsDashboard = lazyWithRetry(() =>
  import('./AdminMLOpsDashboard').then((m) => ({ default: m.AdminMLOpsDashboard }))
);
const SuperAdminScreen = lazyWithRetry(() =>
  import('../screens/SuperAdminScreen').then((m) => ({ default: m.SuperAdminScreen }))
);
const SocialCornerScreen = lazyWithRetry(() =>
  import('../screens/SocialCornerScreen').then((m) => ({ default: m.SocialCornerScreen }))
);
const DevicePickerPopover = lazyWithRetry(() =>
  import('./DevicePickerPopover').then((m) => ({ default: m.DevicePickerPopover }))
);
const DriveModeOverlay = lazyWithRetry(() =>
  import('./DriveModeOverlay').then((m) => ({ default: m.DriveModeOverlay }))
);
import { connectService } from '../services/connectService';
import { mediaSessionController } from '../services/mediaSessionController';
import { mediaEngine } from '../services/mediaEngine';
import { offlineAutoCache } from '../services/offlineAutoCache';
import { prewarmLamhatFirstClip } from '../services/phase2Service';
import { recommendationSdk } from '../services/recommendationSdk';
import { vaultStore } from '../features/vault/VaultStore';

import { HomeScreen } from '../screens/HomeScreen';
const ExploreScreen = lazyWithRetry(() =>
  import('../screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen }))
);
const ReleaseScreen = lazyWithRetry(() =>
  import('../screens/ReleaseScreen').then((m) => ({ default: m.ReleaseScreen }))
);
const CategoryScreen = lazyWithRetry(() =>
  import('../screens/CategoryScreen').then((m) => ({ default: m.CategoryScreen }))
);
const SearchScreen = lazyWithRetry(() =>
  import('../screens/SearchScreen').then((m) => ({ default: m.SearchScreen }))
);
const BooksScreen = lazyWithRetry(() =>
  import('../screens/BooksScreen').then((m) => ({ default: m.BooksScreen }))
);
const BookReaderScreen = lazyWithRetry(() =>
  import('../screens/BookReaderScreen').then((m) => ({ default: m.BookReaderScreen }))
);
const LibraryScreen = lazyWithRetry(() =>
  import('../screens/LibraryScreen').then((m) => ({ default: m.LibraryScreen }))
);
const UniversalVaultScreen = lazyWithRetry(() =>
  import('../screens/UniversalVaultScreen').then((m) => ({ default: m.UniversalVaultScreen }))
);
const ReciterScreen = lazyWithRetry(() =>
  import('../screens/ReciterScreen').then((m) => ({ default: m.ReciterScreen }))
);
const ScholarsScreen = lazyWithRetry(() =>
  import('../screens/ScholarsScreen').then((m) => ({ default: m.ScholarsScreen }))
);
const CollectionScreen = lazyWithRetry(() =>
  import('../screens/CollectionScreen').then((m) => ({ default: m.CollectionScreen }))
);
const NowPlayingModal = lazyWithRetry(() =>
  import('../screens/NowPlayingModal').then((m) => ({ default: m.NowPlayingModal }))
);
const SalahScreen = lazyWithRetry(() =>
  import('../screens/companion/SalahScreen').then((m) => ({ default: m.SalahScreen }))
);
const TasbihScreen = lazyWithRetry(() =>
  import('../screens/companion/TasbihScreen').then((m) => ({ default: m.TasbihScreen }))
);
const HijriScreen = lazyWithRetry(() =>
  import('../screens/companion/HijriScreen').then((m) => ({ default: m.HijriScreen }))
);
const LegalPageScreen = lazyWithRetry(() =>
  import('../screens/LegalPageScreen').then((m) => ({ default: m.LegalPageScreen }))
);
const AboutPage = lazyWithRetry(() =>
  import('../pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const DownloadPage = lazyWithRetry(() =>
  import('../pages/DownloadPage').then((m) => ({ default: m.DownloadPage }))
);
const EmbedTrackPage = lazyWithRetry(() =>
  import('../pages/EmbedTrackPage').then((m) => ({ default: m.EmbedTrackPage }))
);
const UserCollectionScreen = lazyWithRetry(() =>
  import('../screens/UserCollectionScreen').then((m) => ({ default: m.UserCollectionScreen }))
);
const UnifiedAuthPage = lazyWithRetry(() =>
  import('./auth/UnifiedAuthPage').then((m) => ({ default: m.UnifiedAuthPage }))
);
const ProfilePage = lazyWithRetry(() =>
  import('../pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const UploadPage = lazyWithRetry(() =>
  import('../pages/UploadPage').then((m) => ({ default: m.UploadPage }))
);
const MobileAuthReturnPage = lazyWithRetry(() =>
  import('../pages/MobileAuthReturnPage').then((m) => ({ default: m.MobileAuthReturnPage }))
);
const CoursesComingSoonPage = lazyWithRetry(() =>
  import('../pages/CoursesComingSoonPage').then((m) => ({ default: m.CoursesComingSoonPage }))
);
const CreatorGuidelinesScreen = lazyWithRetry(() =>
  import('../screens/CreatorGuidelinesScreen').then((m) => ({ default: m.CreatorGuidelinesScreen }))
);
const UserProfileScreen = lazyWithRetry(() =>
  import('../screens/UserProfileScreen').then((m) => ({ default: m.UserProfileScreen }))
);
const NotFoundScreen = lazyWithRetry(() =>
  import('../screens/NotFoundScreen').then((m) => ({ default: m.NotFoundScreen }))
);
const CreatorPortalApp = lazyWithRetry(() =>
  import('../screens/creators/CreatorPortalApp').then((m) => ({ default: m.CreatorPortalApp }))
);
const CreatorLandingScreen = lazyWithRetry(() =>
  import('../screens/creators/CreatorLandingScreen').then((m) => ({ default: m.CreatorLandingScreen }))
);
const LawaihTadabburRoute = lazyWithRetry(() =>
  import('../adapters/LawaihTadabburRoute').then((m) => ({ default: m.LawaihTadabburRoute }))
);
const VerifyScreen = lazyWithRetry(() =>
  import('../modules/tadabbur/verify/VerifyScreen').then((m) => ({ default: m.VerifyScreen }))
);
const TopicHubScreen = lazyWithRetry(() =>
  import('../modules/tadabbur/topics/TopicHubScreen').then((m) => ({ default: m.TopicHubScreen }))
);
import { isTadabburEnabled } from '../modules/tadabbur/bridge';
import { FEATURE_FLAGS } from '../config/featureFlags';

const CoursesDisabledRedirect: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  React.useEffect(() => {
    onNavigate('/explore');
  }, [onNavigate]);
  return null;
};
import { App as CapApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { bindNativeOAuthListeners } from '../platform/authAdapter';
import { getApiOrigin, isCapacitorNative, isTauriDesktop } from '../platform/detect';
import {
  AuthoritativeRuntimeConfig,
  evaluateRuntimePolicy,
  fetchAuthoritativeRuntimeConfig,
} from '../services/opsRuntimeGuard';
import { LawaihMediaBridge } from '../platform/mediaAdapter';
import { startWidgetSyncCoordinator } from '../platform/widgetSyncCoordinator';
import { UniversalSelectionActionBar } from '../modules/tadabbur/progress/UniversalSelectionActionBar';
import {
  initPlatformUpdater,
  PendingUpdateState,
  subscribeUpdateSnapshot,
} from '../platform/otaUpdater';
import {
  creatorSupabase,
  fetchUserModerationAlerts,
  UserModerationNotification,
} from '../services/creatorService';
import {
  cancelExportJob,
  dismissExportJob,
  ExportJob,
  getExportJobsSnapshot,
  subscribeExportJobs,
} from '../lib/backgroundExportQueue';
import { LAWAIH_TOKENS } from '../theme/tokens';

const MOBILE_TOP_CHIPS = [
  { key: 'all', label: 'All', path: '/' },
  { key: 'quran', label: 'Quran', path: '/quran' },
  { key: 'bayans', label: 'Bayans', path: '/bayans' },
  { key: 'naats', label: 'Naat & Nasheed', path: '/naats' },
  { key: 'books', label: 'Books', path: '/books' },
];

const AppShellInner: React.FC = () => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const isWideDesktop = width >= 1280;
  // Non-blocking docked right panel on all desktop viewports >= 1024px
  const canDockRightPanel = width >= 1024;

  const router = useWebRouter();
  const keyboardOpen = useKeyboardOpen();
  const reading = useTadabburLanguage();
  const inReader = router.route.name === 'tadabbur' && isTadabburEnabled();
  // Keep the global app shell strictly LTR/English; TadabburDirScope scopes RTL inside Tadabbur surfaces only.
  const shellLanguage = 'en';
  const shellDir = 'ltr';
  const { effectiveHideGlobalTopBar, setHideGlobalTopBar, setRouteMeta } = useAppShellLayout();
  const [runtimeConfig, setRuntimeConfig] = useState<AuthoritativeRuntimeConfig | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthoritativeRuntimeConfig(getApiOrigin()).then((cfg) => {
      if (active) setRuntimeConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const runtimePolicy = useMemo(
    () =>
      evaluateRuntimePolicy(runtimeConfig, {
        platform: isCapacitorNative() ? 'android' : isTauriDesktop() ? 'tauri' : 'web',
        appVersion: '1.0.32',
        pathname: router.path,
      }),
    [runtimeConfig, router.path]
  );

  useEffect(() => {
    setHideGlobalTopBar(false);
    setRouteMeta({ hideGlobalTopBar: false });
  }, [router.path, setHideGlobalTopBar, setRouteMeta]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const redirectTarget = resolveMasailRedirectPath(
      window.location.pathname,
      window.location.search
    );
    if (redirectTarget) {
      router.replace(redirectTarget);
    }
  }, [router.path, router.replace]);

  const {
    catalog,
    isCatalogLoading,
    isOnline,
    offlineBooks,
    playback,
    playTrack,
    playNext,
    playPrevious,
    togglePlayPause,
    seekTo,
    toggleMute,
    setVolume,
    toggleLike,
    setPlaybackRate,
    recentTrackIds,
    homeRecFeed,
    sharedPlaylist,
    dismissSharedPlaylist,
    createPlaylist,
    settingsOpen,
    openSettings,
    closeSettings,
    downloadSheetTrack,
    reportModalOpen,
    saveToPlaylistTrack,
    onboardingOpen,
    toastMessage,
    toastAction,
    showToast,
  } = useLawaih();

  const pwa = usePWAInstall();
  useSilentAutoUpdate(playback.isPlaying);
  const [offlineToastDismissed, setOfflineToastDismissed] = useState<boolean>(false);
  const [pendingNativeUpdate, setPendingNativeUpdate] = useState<PendingUpdateState | null>(null);
  const [exportJobs, setExportJobs] = useState<ExportJob[]>(() => getExportJobsSnapshot());
  const [exportToastVisible, setExportToastVisible] = useState<boolean>(false);
  const exportToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevExportJobCountRef = useRef<number>(exportJobs.length);

  const revealExportToastBriefly = useCallback((durationMs = 3200) => {
    setExportToastVisible(true);
    if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    exportToastTimerRef.current = setTimeout(() => {
      setExportToastVisible(false);
      exportToastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return subscribeExportJobs(() => {
      const next = getExportJobsSnapshot();
      setExportJobs(next);
      const latest = next[next.length - 1];
      if (next.length > prevExportJobCountRef.current) {
        if (latest && (latest.status === 'ready' || latest.status === 'error')) {
          setExportToastVisible(true);
          if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
        } else {
          revealExportToastBriefly(3200);
        }
      } else if (latest && (latest.status === 'ready' || latest.status === 'error')) {
        setExportToastVisible(true);
        if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
      } else if (next.length === 0) {
        setExportToastVisible(false);
        if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
      }
      prevExportJobCountRef.current = next.length;
    });
  }, [revealExportToastBriefly]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onPeek = () => revealExportToastBriefly(3200);
    window.addEventListener('taffarus:show-export-progress', onPeek);
    return () => {
      window.removeEventListener('taffarus:show-export-progress', onPeek);
      if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    };
  }, [revealExportToastBriefly]);

  const [iosInstallModalOpen, setIosInstallModalOpen] = useState<boolean>(false);
  const [shortcutsModalVisible, setShortcutsModalVisible] = useState<boolean>(false);
  const [connectOpen, setConnectOpen] = useState<boolean>(false);
  const [driveModeOpen, setDriveModeOpen] = useState<boolean>(false);
  const [plusModalOpen, setPlusModalOpen] = useState<boolean>(false);
  const [companionDrawerOpen, setCompanionDrawerOpen] = useState<boolean>(false);
  const [companionTab, setCompanionTab] = useState<'salah' | 'tasbih' | 'hijri'>('salah');
  const [companionSalahSection, setCompanionSalahSection] = useState<'times' | 'qibla'>('times');

  const syncCompanionUrl = useCallback(
    (open: boolean, tab: 'salah' | 'tasbih' | 'hijri', push = false) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      if (open) {
        url.searchParams.set('tool', 'salah');
        url.searchParams.set('tab', tab);
      } else {
        url.searchParams.delete('tool');
        url.searchParams.delete('tab');
      }
      const next = `${url.pathname}${url.search}${url.hash}`;
      if (push) {
        window.history.pushState({ taffarusTool: true }, '', next);
      } else {
        window.history.replaceState(window.history.state, '', next);
      }
    },
    []
  );

  const openCompanionDrawer = useCallback(
    (tab?: 'salah' | 'tasbih' | 'hijri' | 'qibla') => {
      const target =
        tab === 'qibla'
          ? '/tools/qibla'
          : tab === 'tasbih'
          ? '/tools/tasbih'
          : tab === 'hijri'
          ? '/tools/hijri'
          : '/tools/salah';
      setCompanionDrawerOpen(false);
      router.navigate(target);
    },
    [router]
  );

  const closeCompanionDrawer = useCallback(() => {
    setCompanionDrawerOpen(false);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.history.state?.taffarusTool) {
        window.history.back();
      } else {
        syncCompanionUrl(false, companionTab, false);
      }
    }
  }, [companionTab, syncCompanionUrl]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const applyFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tool') === 'salah') {
        const rawTab = params.get('tab');
        const target =
          rawTab === 'qibla'
            ? '/tools/qibla'
            : rawTab === 'tasbih'
            ? '/tools/tasbih'
            : rawTab === 'hijri'
            ? '/tools/hijri'
            : '/tools/salah';
        setCompanionDrawerOpen(false);
        router.replace(target);
      } else {
        setCompanionDrawerOpen(false);
      }
    };
    applyFromUrl();
    window.addEventListener('popstate', applyFromUrl);
    return () => window.removeEventListener('popstate', applyFromUrl);
  }, []);
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(false);
  const [rightPanelTouched, setRightPanelTouched] = useState<boolean>(false);
  const [rightPanelMode, setRightPanelMode] = useState<'now-playing' | 'queue'>('now-playing');
  const [fullPlayerVisible, setFullPlayerVisible] = useState<boolean>(false);
  const [fullPlayerMounted, setFullPlayerMounted] = useState<boolean>(false);
  useEffect(() => {
    if (fullPlayerVisible && !fullPlayerMounted) {
      setFullPlayerMounted(true);
    }
  }, [fullPlayerVisible, fullPlayerMounted]);
  const [mushafModalVisible, setMushafModalVisible] = useState<boolean>(false);
  const [lyricsOpen, setLyricsOpen] = useState<boolean>(false);
  const lyricsPrevUrlRef = useRef<string | null>(null);
  const [activePopover, setActivePopover] = useState<'profile' | 'library-create' | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | null>(null);
  const [authSession, setAuthSession] = useState<{ user?: { id?: string; email?: string | null } } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    track: Track;
    coords?: { x: number; y: number };
  } | null>(null);

  const mainStageRef = useRef<HTMLDivElement | null>(null);
  const [firstLaunchPending, setFirstLaunchPending] = useState<boolean>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return false;
    try {
      return window.localStorage.getItem('taffarus_onboarding_v1') !== 'done';
    } catch {
      return false;
    }
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Apply the complete palette before the first shell paint.
  React.useLayoutEffect(() => {
    injectEncoreStyles();
  }, []);

  // Dedicated mount-once cross-platform remote updater (Android, Apple iOS/iPadOS, macOS, Windows, Linux, PWA)
  useEffect(() => {
    let cleanupUpdater: (() => void) | undefined;
    let active = true;

    const unsubSnap = subscribeUpdateSnapshot((snap) => {
      if (!active) return;
      if (snap.readyToApply && snap.applyNow) {
        setPendingNativeUpdate({
          ready: true,
          version: snap.latestVersion,
          notes: snap.releaseNotes,
          downloadUrl: snap.downloadUrl,
          isNativeInstaller: snap.status === 'native_available',
          applyNow: snap.applyNow,
        });
      }
    });

    initPlatformUpdater((next) => {
      if (active) setPendingNativeUpdate(next);
    }).then((fn) => {
      if (active) cleanupUpdater = fn;
      else fn?.();
    });

    return () => {
      active = false;
      unsubSnap();
      cleanupUpdater?.();
    };
  }, []);

  // Phase 2 Real-Time Social Graph: register guest auth opener & offline replay listener
  const prevSocialAuthUidRef = useRef<string | null>(null);
  useEffect(() => {
    initEngagementOfflineSync();
    registerAuthPromptOpener((mode) => setAuthModalMode(mode));
    return () => {
      registerAuthPromptOpener(null);
    };
  }, []);

  useEffect(() => {
    const uid = authSession?.user?.id ?? null;
    if (uid) {
      prevSocialAuthUidRef.current = uid;
      void realtimeSocialStore
        .hydrateUserSocialState(uid)
        .then(() => executePendingSocialAuthIntent())
        .catch(() => {});
      void flushOfflineMutationQueue().catch(() => {});
    } else if (prevSocialAuthUidRef.current) {
      prevSocialAuthUidRef.current = null;
      realtimeSocialStore.resetUserState();
    }
  }, [authSession?.user?.id]);

  // Native mobile & desktop bootstrap: status bar, splash screen, OAuth deep links, hardware back
  useEffect(() => {
    let active = true;

    if (isCapacitorNative()) {
      StatusBar.setStyle({ style: StatusBarStyle.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: LAWAIH_TOKENS.bgBase }).catch(() => {});
      SplashScreen.hide().catch(() => {});
    }

    const unbindOAuth = bindNativeOAuthListeners(creatorSupabase, () => {
      router.navigate('/profile');
    });

    // Listen for live moderation alerts (account ban / content removal) while signed in
    vaultStore.attachRealtimeClient(creatorSupabase);
    void vaultStore.hydrate();
    // Silent Masjid & Travel Offline Shield pre-caching (respects navigator.connection.saveData)
    if (Platform.OS === 'web') {
      const idleRun = () => {
        import('../features/offline/OfflineShield')
          .then(({ offlineShield }) => {
            const ctxRaw =
              typeof window !== 'undefined' && window.localStorage
                ? window.localStorage.getItem('taffarus_notif_tadabbur_ctx_v1')
                : null;
            let activeSurah: number | null = null;
            try {
              const parsed = ctxRaw ? JSON.parse(ctxRaw) : null;
              if (Number.isFinite(parsed?.quranLastRead?.surahNum)) {
                activeSurah = Number(parsed.quranLastRead.surahNum);
              }
            } catch {
              // ignore malformed reading context
            }
            void offlineShield.precacheEssentials({
              contentLanguage: reading.language,
              activeSurah,
            });
          })
          .catch(() => {});
      };
      if (typeof window !== 'undefined' && typeof (window as any).requestIdleCallback === 'function') {
        (window as any).requestIdleCallback(idleRun, { timeout: 4000 });
      } else {
        setTimeout(idleRun, 2500);
      }
    }
    const syncNotifEngine = (
      sessionObj: { userId: string; accessToken: string } | null
    ) => {
      import('../features/notifications/NotificationEngine')
        .then(({ notificationEngine }) => {
          void notificationEngine.hydrate();
          notificationEngine.bindAuth(sessionObj);
        })
        .catch(() => {});
    };
    let modChannel: ReturnType<typeof creatorSupabase.channel> | null = null;
    creatorSupabase.auth.getSession().then(({ data }) => {
      if (active) setAuthSession(data.session ?? null);
      const boundSession =
        data.session?.user?.id && data.session?.access_token
          ? { userId: data.session.user.id, accessToken: data.session.access_token }
          : null;
      void vaultStore.bindAuthSession(boundSession);
      syncNotifEngine(boundSession);
      const uid = data.session?.user?.id;
      if (!uid || !active) return;
      fetchUserModerationAlerts(uid).then((alerts) => {
        const unread = alerts.filter((a) => !a.is_read);
        if (unread.length > 0 && active) {
          showToast(`${unread[0].title}: ${unread[0].message}`);
        }
      });
      modChannel = creatorSupabase
        .channel(`app-moderation-${uid}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${uid}` },
          (payload) => {
            const alert = payload.new as UserModerationNotification;
            if (alert && active) {
              showToast(`${alert.title}: ${alert.message}`);
            }
          }
        )
        .subscribe();
    });

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setAuthSession(nextSession ?? null);
      const boundSession =
        nextSession?.user?.id && nextSession?.access_token
          ? { userId: nextSession.user.id, accessToken: nextSession.access_token }
          : null;
      void vaultStore.bindAuthSession(boundSession);
      syncNotifEngine(boundSession);
    });

    const normalizeDeepLinkPath = (raw: string): string | null => {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('/')) {
        if (trimmed.startsWith('/auth/callback')) return null;
        return trimmed;
      }
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'com.zainaxes.tafarrus:' || parsed.protocol === 'com.zainaxes.lawaih:') return null;
        if (parsed.protocol === 'taffarus:' || parsed.protocol === 'lawaih:') {
          const hostPart = parsed.hostname ? `/${parsed.hostname}` : '';
          const pathPart = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
          const next = `${hostPart}${pathPart}${parsed.search}` || '/';
          return next;
        }
        if (parsed.hostname.toLowerCase() === 'taffarus.com') {
          return `${parsed.pathname || '/'}${parsed.search}`;
        }
      } catch {
        // ignore malformed URL
      }
      return null;
    };

    let bridgeDeepLinkHandle: { remove: () => Promise<void> } | null = null;
    const appUrlOpenSub = isCapacitorNative()
      ? CapApp.addListener('appUrlOpen', ({ url }) => {
          const target = normalizeDeepLinkPath(url || '');
          if (target) router.navigate(target);
        })
      : null;

    const stopWidgetSync = isCapacitorNative() ? startWidgetSyncCoordinator() : () => {};

    if (isCapacitorNative()) {
      // Cold-start queued deep link from Android Quick Search / Now Playing widgets
      LawaihMediaBridge.getPendingDeepLink()
        .then((res) => {
          const target = normalizeDeepLinkPath(res?.path || '');
          if (target && active) router.navigate(target);
        })
        .catch(() => {});

      LawaihMediaBridge.addListener('deepLink', (payload) => {
        const target = normalizeDeepLinkPath(payload?.path || '');
        if (target && active) {
          router.navigate(target);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('taffarus:deeplink', { detail: target }));
          }
        }
      })
        .then((handle) => {
          if (active) bridgeDeepLinkHandle = handle;
          else void handle.remove().catch(() => {});
        })
        .catch(() => {});
    }

    const backSub = isCapacitorNative()
      ? CapApp.addListener('backButton', ({ canGoBack }) => {
          if (fullPlayerVisible) {
            setFullPlayerVisible(false);
          } else if (lyricsOpen) {
            setLyricsOpen(false);
          } else if (contextMenu) {
            setContextMenu(null);
          } else if (mushafModalVisible) {
            setMushafModalVisible(false);
          } else if (router.canGoBack || canGoBack) {
            router.goBack();
          } else {
            CapApp.exitApp().catch(() => {});
          }
        })
      : null;

    return () => {
      active = false;
      unbindOAuth();
      authSub?.subscription?.unsubscribe?.();
      if (modChannel) creatorSupabase.removeChannel(modChannel);
      backSub?.then((s) => s.remove()).catch(() => {});
      appUrlOpenSub?.then((s) => s.remove()).catch(() => {});
      void bridgeDeepLinkHandle?.remove().catch(() => {});
      stopWidgetSync();
    };
  }, [
    contextMenu,
    fullPlayerVisible,
    lyricsOpen,
    mushafModalVisible,
    router.navigate,
    router.goBack,
    router.canGoBack,
  ]);

  // Mobile viewport & soft-keyboard sync:
  // 1) Capacitor Android sets StatusBar.overlaysWebView = false, so Android already insets the WebView below the status bar.
  //    Normalizing --taffarus-safe-top to 0px eliminates duplicate blank top safe-area padding on Android APK.
  // 2) Keep --vv-keyboard-inset synchronized with window.visualViewport and gently reveal focused inputs above the keyboard.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const root = document.documentElement;
    if (isCapacitorNative() && /android/i.test(navigator.userAgent || '')) {
      root.style.setProperty('--taffarus-safe-top', '0px');
    }

    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const syncKeyboardInset = () => {
      const vv = window.visualViewport;
      if (!vv) {
        root.style.setProperty('--vv-keyboard-inset', '0px');
        return;
      }
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--vv-keyboard-inset', inset >= 80 ? `${inset}px` : '0px');
    };

    const onFocusIn = (ev: FocusEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
      if (!isEditable || window.innerWidth >= 1024) return;
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        try {
          target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch {
          // ignore unsupported scrollIntoView options
        }
      }, 220);
    };

    syncKeyboardInset();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncKeyboardInset);
    vv?.addEventListener('scroll', syncKeyboardInset);
    window.addEventListener('resize', syncKeyboardInset, { passive: true });
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      vv?.removeEventListener('resize', syncKeyboardInset);
      vv?.removeEventListener('scroll', syncKeyboardInset);
      window.removeEventListener('resize', syncKeyboardInset);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);

  // Auto-open Right Now Playing Panel only on wide desktops (>=1280px) once a track starts playing
  useEffect(() => {
    if (!rightPanelTouched && isWideDesktop && playback.currentTrack) {
      setRightPanelOpen(true);
    }
  }, [isWideDesktop, playback.currentTrack, rightPanelTouched]);

  // Auto-open Now Playing Panel once on wide desktop, and open UnifiedAuthPage on /login or /signup
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (router.path === '/login') {
      setAuthModalMode('signin');
    } else if (router.path === '/signup') {
      setAuthModalMode('signup');
    }
  }, [router.path]);

  // /offline alias to /library?tab=offline (Settings now renders as a full standalone /settings page)
  useEffect(() => {
    if (router.route.name === 'offline') {
      router.replace('/library?tab=offline');
    }
  }, [router.route.name, router.replace]);

  // Offline mode detection: strictly bound to genuine browser/network offline status
  const isBrowserOffline =
    Platform.OS === 'web'
      ? typeof navigator !== 'undefined' && navigator.onLine === false && !isOnline
      : !isOnline;
  const isEffectivelyOffline = isBrowserOffline;
  const isPlayingOfflineTrack = Boolean(
    isBrowserOffline && playback.currentTrack && playback.isOfflinePlayback
  );

  const showOfflineNotice = isEffectivelyOffline;
  useEffect(() => {
    if (!showOfflineNotice) {
      setOfflineToastDismissed(false);
      return;
    }
    setOfflineToastDismissed(false);
    const timer = setTimeout(() => {
      setOfflineToastDismissed(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [showOfflineNotice]);

  // Global popover manager: close Profile / Sidebar '+' menus on outside click
  useEffect(() => {
    if (Platform.OS !== 'web' || !activePopover || typeof document === 'undefined') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-lawaih-popover-root]')) return;
      setActivePopover(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [activePopover]);

  // Phase 4: Bind OS MediaSession lock-screen controls, headphone disconnect & cursor persistence
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    return mediaSessionController.bind({
      onPlay: () => {
        if (!playbackRef.current.isPlaying) togglePlayPause();
      },
      onPause: () => {
        if (playbackRef.current.isPlaying) togglePlayPause();
      },
      onNext: () => playNext(),
      onPrevious: () => playPrevious(),
      onSeekTo: (ms) => seekTo(ms),
      getCurrentTrack: () => playbackRef.current.currentTrack,
      getCurrentPositionMillis: () => playbackRef.current.positionMillis,
      getCurrentDurationMillis: () => playbackRef.current.durationMillis,
      persistCursorNow: (tr, posMs) => {
        connectService.reportPlaybackState({
          trackId: tr.id,
          positionMs: posMs,
          isPlaying: playbackRef.current.isPlaying,
          playbackRate: playbackRef.current.playbackRate,
          queueIds: playbackRef.current.queue.map((q) => q.id),
        });
      },
    });
  }, [togglePlayPause, playNext, playPrevious, seekTo]);

  useEffect(() => {
    mediaSessionController.updateMetadata(playback.currentTrack);
  }, [playback.currentTrack]);

  useEffect(() => {
    mediaSessionController.updatePlaybackState(
      playback.isPlaying,
      playback.positionMillis,
      playback.durationMillis,
      playback.playbackRate
    );
  }, [playback.isPlaying, playback.positionMillis, playback.durationMillis, playback.playbackRate]);

  // Phase 4: Taffarus Connect atomic cross-device handoff & remote commands
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    connectService.setHandlers({
      onPauseLocal: () => {
        if (playbackRef.current.isPlaying) {
          togglePlayPause();
        }
      },
      onStartAtPosition: (payload) => {
        const all = catalogRef.current?.tracks || [];
        const target = payload.track_id ? all.find((t) => t.id === payload.track_id) : null;
        if (target) {
          const queueMap = new Map(all.map((t) => [t.id, t]));
          const hydratedQueue = (payload.queue_ids || [])
            .map((id) => queueMap.get(id))
            .filter((t): t is Track => Boolean(t));
          playTrack(target, hydratedQueue.length > 0 ? hydratedQueue : [target]);
          setTimeout(() => {
            if (payload.position_ms > 0) seekTo(payload.position_ms);
            if (!payload.is_playing && playbackRef.current.isPlaying) togglePlayPause();
          }, 120);
        }
      },
      onRemoteCommand: (cmd, value) => {
        if (cmd === 'play' && !playbackRef.current.isPlaying) togglePlayPause();
        else if (cmd === 'pause' && playbackRef.current.isPlaying) togglePlayPause();
        else if (cmd === 'next') playNext();
        else if (cmd === 'prev') playPrevious();
        else if (cmd === 'seek' && typeof value === 'number') seekTo(value);
        else if (cmd === 'volume' && typeof value === 'number') setVolume(value);
        else if (cmd === 'playback_rate' && typeof value === 'number') setPlaybackRate(value);
      },
    });
  }, [togglePlayPause, playTrack, playNext, playPrevious, seekTo, setVolume, setPlaybackRate]);

  // Report local playback transitions to Taffarus Connect
  useEffect(() => {
    if (Platform.OS !== 'web' || !playback.currentTrack) return;
    connectService.reportPlaybackState({
      trackId: playback.currentTrack.id,
      trackMeta: { title: playback.currentTrack.title, reciter: playback.currentTrack.reciter?.name },
      positionMs: playback.positionMillis,
      isPlaying: playback.isPlaying,
      playbackRate: playback.playbackRate,
      queueIds: playback.queue.map((q) => q.id),
      claimActive: playback.isPlaying,
    });
  }, [playback.currentTrack?.id, playback.isPlaying, playback.playbackRate]);

  // Phase 4: Quiet Wi-Fi background auto-caching (Jumu'ah Surah Al-Kahf + Continue Listening + Daily Mix)
  useEffect(() => {
    if (Platform.OS !== 'web' || !catalog?.tracks?.length || !isOnline) return;
    const timer = setTimeout(() => {
      const byId = new Map(catalog.tracks.map((t) => [t.id, t]));
      const continueTracks = recentTrackIds
        .map((id) => byId.get(id))
        .filter((t): t is Track => Boolean(t));
      const dailyMixTracks = homeRecFeed?.shelves?.[0]?.tracks || catalog.tracks.slice(0, 10);
      void offlineAutoCache.runWifiBackgroundCycle({
        surahKahfTrack: homeRecFeed?.surahKahfTrack || null,
        continueListeningTracks: continueTracks,
        dailyMixTracks,
      });
    }, 8000);
    return () => clearTimeout(timer);
  }, [catalog?.tracks?.length, isOnline, recentTrackIds.length, homeRecFeed?.surahKahfTrack?.id]);

  // Phase 2 Addendum: Idle pre-warming for Lamhat Clip #1 (<50ms tab launch) + Rec SDK init
  useEffect(() => {
    recommendationSdk.init();
    if (Platform.OS !== 'web' || !catalog?.tracks?.length || !isOnline) return;
    if (router.route.name !== 'home') return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const timer = setTimeout(() => {
      void prewarmLamhatFirstClip(catalog.tracks);
    }, 3000);
    return () => clearTimeout(timer);
  }, [catalog?.tracks?.length, isOnline, router.route.name]);

  // Permanent /lamhat -> /clips alias redirect
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const pathOnly = window.location.pathname.replace(/\/+$/, '') || '/';
    if (pathOnly === '/lamhat') {
      router.replace('/clips' + (window.location.search || ''));
    }
  }, [router.path, router.replace]);

  // Phase 2 Addendum: Atomic main-player save/pause on entering Lamhat & restore on exit (unless promoted)
  const prevRouteNameRef = useRef<string>(router.route.name);
  const lamhatSavedMainRef = useRef<{
    wasPlaying: boolean;
    trackId: string | null;
    positionMillis: number;
    promotedFullTrack: boolean;
  } | null>(null);

  useEffect(() => {
    const prevName = prevRouteNameRef.current;
    const nextName = router.route.name;
    prevRouteNameRef.current = nextName;

    if (prevName !== 'lamhat' && nextName === 'lamhat') {
      const snap = {
        wasPlaying: playbackRef.current.isPlaying,
        trackId: playbackRef.current.currentTrack?.id || null,
        positionMillis: playbackRef.current.positionMillis,
        promotedFullTrack: false,
      };
      lamhatSavedMainRef.current = snap;
      if (snap.wasPlaying) {
        togglePlayPause().catch(() => {});
      }
    } else if (prevName === 'lamhat' && nextName !== 'lamhat') {
      // Restore bottom Player Bar in its paused state right where the listener left off
      lamhatSavedMainRef.current = null;
    }
  }, [router.route.name, togglePlayPause]);

  // Reset center stage scroll, close popovers & lyrics overlay on route change
  useEffect(() => {
    setActivePopover(null);
    lyricsPrevUrlRef.current = null;
    setLyricsOpen(false);
    if (mainStageRef.current) {
      mainStageRef.current.scrollTop = 0;
    }
  }, [router.path]);

  // Keep browser address bar synced with active playing track while viewing Synced Lyrics / Mushaf
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !isDesktop) return;
    if (lyricsOpen && playback.currentTrack && !playback.currentTrack.is_live_stream) {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      const targetUrl = `/track/${encodeURIComponent(playback.currentTrack.id)}?view=lyrics`;
      if (!currentUrl.includes('view=lyrics') && !lyricsPrevUrlRef.current) {
        lyricsPrevUrlRef.current = currentUrl;
      }
      if (currentUrl !== targetUrl) {
        try {
          window.history.replaceState(
            { ...(window.history.state || {}), taffarusLyrics: true },
            '',
            targetUrl
          );
        } catch {
          // ignore history errors
        }
      }
      document.title = `${playback.currentTrack.title} · Taffarus`;
    } else if (!lyricsOpen && lyricsPrevUrlRef.current) {
      const restoreUrl = lyricsPrevUrlRef.current;
      lyricsPrevUrlRef.current = null;
      if (window.location.search.includes('view=lyrics')) {
        try {
          window.history.replaceState(window.history.state, '', restoreUrl);
        } catch {
          // ignore history errors
        }
      }
    }
  }, [isDesktop, lyricsOpen, playback.currentTrack?.id, playback.currentTrack?.title]);

  // Global desktop keyboard shortcuts (Space, Arrows ±10s/Vol, Shift+Arrows next/prev, M, L, /, ?, Esc)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const action = resolvePlaybackShortcut(
        e,
        document.activeElement as HTMLElement | null,
        {
          hasCurrentTrack: Boolean(playback.currentTrack),
          isLiveStream: Boolean(playback.currentTrack?.is_live_stream),
          isBookRoute: router.route.name === 'book',
        }
      );
      if (!action) return;

      switch (action.type) {
        case 'escape':
          if (activePopover) setActivePopover(null);
          else if (companionDrawerOpen) closeCompanionDrawer();
          else if (driveModeOpen) setDriveModeOpen(false);
          else if (connectOpen) setConnectOpen(false);
          else if (shortcutsModalVisible) setShortcutsModalVisible(false);
          else if (iosInstallModalOpen) setIosInstallModalOpen(false);
          else if (contextMenu) setContextMenu(null);
          else if (mushafModalVisible) setMushafModalVisible(false);
          else if (lyricsOpen) setLyricsOpen(false);
          else if (fullPlayerVisible) setFullPlayerVisible(false);
          return;
        case 'open_settings':
          e.preventDefault();
          router.navigate('/settings');
          return;
        case 'focus_search':
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        case 'toggle_shortcuts_help':
          e.preventDefault();
          setShortcutsModalVisible((v) => !v);
          return;
        case 'toggle_play_pause':
          e.preventDefault();
          e.stopPropagation();
          togglePlayPause();
          return;
        case 'play_next':
          e.preventDefault();
          playNext();
          return;
        case 'play_previous':
          e.preventDefault();
          playPrevious();
          return;
        case 'seek_relative':
          e.preventDefault();
          seekTo(Math.max(0, playback.positionMillis + action.deltaMillis));
          return;
        case 'volume_relative': {
          e.preventDefault();
          const nextVol = Math.max(
            0,
            Math.min(1, Math.round((playback.volume + action.deltaVolume) * 100) / 100)
          );
          setVolume(nextVol);
          return;
        }
        case 'toggle_mute':
          e.preventDefault();
          toggleMute();
          return;
        case 'toggle_like':
          if (playback.currentTrack) {
            e.preventDefault();
            toggleLike(playback.currentTrack.id);
          }
          return;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    activePopover,
    companionDrawerOpen,
    driveModeOpen,
    connectOpen,
    shortcutsModalVisible,
    iosInstallModalOpen,
    contextMenu,
    mushafModalVisible,
    lyricsOpen,
    fullPlayerVisible,
    router.route.name,
    playback.currentTrack,
    playback.positionMillis,
    playback.volume,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleMute,
    toggleLike,
  ]);

  const searchQuery = router.route.name === 'search' ? router.route.query : '';

  const handleSearchChange = useCallback(
    (nextQuery: string) => {
      const encoded = nextQuery.trim().length > 0 ? `?q=${encodeURIComponent(nextQuery)}` : '';
      const target = `/search${encoded}`;
      if (router.route.name === 'search') {
        router.replace(target);
      } else {
        router.navigate(target);
      }
    },
    [router]
  );

  const handleToggleRightPanel = useCallback(
    (mode: 'now-playing' | 'queue') => {
      setRightPanelTouched(true);
      if (rightPanelOpen && rightPanelMode === mode) {
        setRightPanelOpen(false);
      } else {
        setRightPanelMode(mode);
        setRightPanelOpen(true);
      }
    },
    [rightPanelOpen, rightPanelMode]
  );

  const handleInstallApp = useCallback(async () => {
    if (pwa.isInstallable) {
      const outcome = await pwa.install();
      if (outcome === 'accepted') {
        showToast('Taffarus installed for offline use');
      }
      return;
    }
    if (pwa.isIOS) {
      setIosInstallModalOpen(true);
      return;
    }
    showToast('Use your browser menu to install Taffarus to your Home Screen');
  }, [pwa, showToast]);

  const handleOpenMenu = useCallback(
    (track: Track, coords?: { x: number; y: number }) => {
      if (isCapacitorNative()) {
        Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      }
      setContextMenu({ track, coords });
    },
    []
  );

  const sharedTracks = useMemo(() => {
    if (!sharedPlaylist || !catalog) return [];
    const byId = new Map(catalog.tracks.map((t) => [t.id, t]));
    return sharedPlaylist.trackIds
      .map((id) => byId.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [sharedPlaylist, catalog]);

  const [remoteBook, setRemoteBook] = useState<Book | null>(null);
  const [loadingRemoteBook, setLoadingRemoteBook] = useState<boolean>(false);

  const bookSlug = router.route.name === 'book' ? router.route.slug : null;

  const cachedBook = useMemo(() => {
    if (!bookSlug) return null;
    const key = bookSlug.toLowerCase();
    const fromCatalog = (catalog?.books || []).find(
      (b) => b.id === bookSlug || slugifyLabel(b.title) === key
    );
    if (fromCatalog) return fromCatalog;
    const fromOffline = offlineBooks.find(
      (ob) => ob.bookId === bookSlug || slugifyLabel(ob.book.title) === key
    );
    return fromOffline?.book || null;
  }, [bookSlug, catalog, offlineBooks]);

  useEffect(() => {
    let active = true;
    if (!bookSlug || cachedBook) {
      setRemoteBook(null);
      setLoadingRemoteBook(false);
      return;
    }
    setLoadingRemoteBook(true);
    fetchBookByIdOrSlug(bookSlug, catalog)
      .then((found) => {
        if (active) setRemoteBook(found);
      })
      .catch(() => {
        if (active) setRemoteBook(null);
      })
      .finally(() => {
        if (active) setLoadingRemoteBook(false);
      });
    return () => {
      active = false;
    };
  }, [bookSlug, cachedBook, catalog]);

  const activeBook = useMemo(() => {
    if (cachedBook) return cachedBook;
    if (!remoteBook || !bookSlug) return null;
    const key = bookSlug.toLowerCase();
    return remoteBook.id === bookSlug || slugifyLabel(remoteBook.title) === key
      ? remoteBook
      : null;
  }, [cachedBook, remoteBook, bookSlug]);

  // Sync browser document title, meta description, robots, and canonical on SPA route changes
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const route = router.route;
    if (route.name === 'creators') return;

    const currentPathname = typeof window !== 'undefined' ? window.location.pathname : router.path;
    const isNotFound = route.name === 'notfound';

    // Lookup loaded entity records for dynamic routes so we never overwrite SSR metadata with homepage fallback text
    const activeTrack =
      route.name === 'track'
        ? (catalog?.tracks || []).find((t) => t.id === route.slug) ||
          (playback.currentTrack?.id === route.slug ? playback.currentTrack : null)
        : null;
    const activeScholar =
      route.name === 'scholar'
        ? (catalog?.reciters || []).find(
            (r) => r.slug.toLowerCase() === route.slug.toLowerCase() || r.id === route.slug
          ) ||
          (catalog?.authors || []).find(
            (a) => a.slug.toLowerCase() === route.slug.toLowerCase() || a.id === route.slug
          ) ||
          null
        : null;

    const hasEntityData =
      route.name === 'book'
        ? Boolean(activeBook)
        : route.name === 'track'
        ? Boolean(activeTrack)
        : route.name === 'scholar'
        ? Boolean(activeScholar)
        : route.name === 'topic_hub' || route.name === 'tadabbur'
        ? false
        : true;

    const dirtyScholar = route.name === 'scholar' && !isCleanClientScholarSlug(route.slug);
    const isNoIndex = isNoIndexRouteName(route.name, currentPathname) || dirtyScholar;

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const existingCanonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;

    if (isNoIndex) {
      if (existingCanonical) existingCanonical.remove();
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.setAttribute('name', 'robots');
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.setAttribute('content', 'noindex, follow');
    } else {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.setAttribute('name', 'robots');
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.setAttribute('content', 'index, follow');

      // Keep SSR canonical intact while dynamic entities load; normalize canonical otherwise
      if (hasEntityData) {
        const canonicalUrl = buildMainCanonicalUrl(
          currentPathname,
          typeof window !== 'undefined' ? window.location.origin : undefined
        );
        let canonicalLink = existingCanonical;
        if (!canonicalLink) {
          canonicalLink = document.createElement('link');
          canonicalLink.setAttribute('rel', 'canonical');
          document.head.appendChild(canonicalLink);
        }
        canonicalLink.setAttribute('href', canonicalUrl);

        let ogUrl = document.querySelector('meta[property="og:url"]');
        if (!ogUrl) {
          ogUrl = document.createElement('meta');
          ogUrl.setAttribute('property', 'og:url');
          document.head.appendChild(ogUrl);
        }
        ogUrl.setAttribute('content', canonicalUrl);
      }
    }

    // Do not overwrite server-rendered title/description on /book/:id, /track/:id, or /scholar/:slug before data loads
    if (shouldDeferClientHeadUpdate(route.name, hasEntityData)) {
      if (playback.isPlaying && playback.currentTrack) {
        document.title = `▶ ${playback.currentTrack.title} · Taffarus`;
      }
      return;
    }

    let title = 'Taffarus — Ahl-us-Sunnah Audio, Quran & Books';
    let desc =
      '100% Free, Zero-Ads Ahl-us-Sunnah wal-Jama’ah Quran Tilawat, Bayans, Naats, and Classical Books.';

    if (route.name === 'landing') {
      const landingMeta = {
        home: {
          title: 'Taffarus — Ahl-us-Sunnah Audio, Quran & Books',
          desc: 'Free, zero-ads Ahl-us-Sunnah wal-Jama’ah Quran Tilawat, Naat Sharif, Bayans, and Classical PDF Books.',
        },
        about: {
          title: 'About · Taffarus',
          desc: 'Preserving authentic Ahl-us-Sunnah audio and classical books with zero ads.',
        },
        events: {
          title: 'Listen on Taffarus · Web player',
          desc: 'Explore recitations, Bayans, Naats and radio on the Taffarus web player.',
        },
        legal: {
          title: 'Legal & Publishing Notice · Taffarus',
          desc: 'Taffarus privacy, terms, and copyright removal policies.',
        },
      }[route.page];
      title = landingMeta.title;
      desc = landingMeta.desc;
    } else if (isNotFound) {
      title = 'Page Not Found · Taffarus';
      desc = 'The requested Taffarus page could not be found.';
    } else if (route.name === 'explore') {
      const exploreTitles = {
        home: 'Explore — New Releases, Charts & Moods · Taffarus',
        'new-releases': 'New Releases · Taffarus',
        charts: 'Charts — Top Tracks & Creators · Taffarus',
        moods: 'Moods & Genres · Taffarus',
        'mood-detail': `${(route.moodSlug || 'Mood').replace(/-/g, ' ')} · Explore · Taffarus`,
      };
      title = exploreTitles[route.mode];
      desc = 'Discover verified Ahl-us-Sunnah releases, daily/weekly/monthly charts, and curated spiritual moods on Taffarus.';
    } else if (route.name === 'release') {
      title = `${route.slug.replace(/-/g, ' ')} · Official Release · Taffarus`;
      desc = `Stream ${route.slug.replace(/-/g, ' ')} free and ad-free on Taffarus.`;
    } else if (route.name === 'social_corner') {
      title = 'Social Corner — Official Islamic Posters · Taffarus';
      desc = 'Download and share official Tafarrus posters for Jumma, Ramadan, Eid, Ahadeeth, Ayahs, and gatherings.';
    } else if (route.name === 'admin_panel') {
      title = 'Page Not Found · Taffarus';
      desc = 'The requested Taffarus page could not be found.';
    } else if (route.name === 'search') {
      title = route.query.trim()
        ? `Search: ${route.query.trim()} · Taffarus`
        : 'Search · Taffarus';
    } else if (route.name === 'books') {
      title = route.subject
        ? `${route.subject} Books · Taffarus`
        : 'Books — Classical Islamic Library · Taffarus';
      desc = 'Read and save authentic classical PDF books offline on Taffarus.';
    } else if (route.name === 'book' && activeBook) {
      const authorLabel = activeBook.author?.name || 'Classical Sunni Scholar';
      title = `${activeBook.title} by ${authorLabel} · Taffarus Books`;
      desc = `Read or download ${activeBook.title} by ${authorLabel} (${activeBook.language || 'Islamic'}, ${activeBook.category || 'Islamic Books'}) free and ad-free on Taffarus.`;
    } else if (route.name === 'track' && activeTrack) {
      const reciterLabel = activeTrack.reciter?.name || 'Taffarus';
      const catLabel = activeTrack.category?.name || activeTrack.category_slug || 'Islamic Audio';
      title = `${activeTrack.title} — ${reciterLabel} · Taffarus`;
      desc = `Listen to ${activeTrack.title} by ${reciterLabel} (${catLabel}) free and ad-free on Taffarus.`;
    } else if (route.name === 'scholars') {
      title = 'Scholars & Reciters · Taffarus';
      desc = 'Browse Qaris, Naat Khawans, and classical Ahl-us-Sunnah scholars on Taffarus.';
    } else if (route.name === 'scholar' && activeScholar) {
      title = `${activeScholar.name} — Recitations, Bayans & Books · Taffarus`;
      desc =
        ('bio' in activeScholar && activeScholar.bio && activeScholar.bio.trim()) ||
        `Explore recordings and books by ${activeScholar.name} on Taffarus.`;
    } else if (route.name === 'category') {
      const catSeo = getCategoryClientSeo(route.slug);
      title = catSeo.title;
      desc = catSeo.desc;
    } else if (route.name === 'library') {
      title = 'Collection · Taffarus';
    } else if (route.name === 'user_collection') {
      const collectionLabels = {
        mixes: 'Mixes & Radio',
        playlists: 'Playlists',
        albums: 'Albums',
        tracks: 'Tracks',
        books: 'Books',
        profiles: 'Profiles',
        saved: 'Save for Later',
      };
      title = `${collectionLabels[route.section]} · Collection · Taffarus`;
    } else if (route.name === 'upload') {
      title = 'Upload · Taffarus for Creators';
    } else if (route.name === 'creator_guidelines') {
      title = 'Creator & Submission Guidelines · Taffarus';
      desc =
        'Accepted audio and PDF formats, Ahl-us-Sunnah verification standards, metadata rules, and copyright policy for Taffarus Creators.';
    } else if (route.name === 'user_profile') {
      title = 'Listener profile · Taffarus';
    } else if (route.name === 'lamhat') {
      title = 'Clips — Short Islamic Reflections · Taffarus';
      desc = 'Discover short Quran Tilawat, Naat, and scholarly reflection clips on Taffarus.';
    } else if (route.name === 'offline') {
      title = 'Offline Downloads · Taffarus';
    } else if (route.name === 'halqah') {
      title = route.code ? `Halqah #${route.code} · Live Listening Room · Taffarus` : 'Taffarus Halqah · Live Synced Rooms';
    } else if (route.name === 'blend') {
      title = 'Taffarus Blend · Shared Spiritual Taste Mix';
    } else if (route.name === 'recap') {
      title = 'Taffarus Reflection Recap · Your Journey';
    } else if (route.name === 'studio') {
      title = 'Taffarus Scholar & Creator Studio';
    } else if (route.name === 'download') {
      title = installTitle;
      desc = installSummary;
    } else if (route.name === 'tool') {
      const toolMeta = {
        salah: {
          title: 'Salah Times & Qibla · Taffarus',
          desc: 'Accurate Hanafi and Shafi’i daily prayer times and Qibla direction on Taffarus.',
        },
        qibla: {
          title: 'Qibla Compass · Taffarus',
          desc: 'Exact Great-Circle Qibla direction from anywhere worldwide on Taffarus.',
        },
        tasbih: {
          title: 'Digital Tasbih · Taffarus',
          desc: 'Distraction-free Zikr and Durood Shareef counter on Taffarus.',
        },
        hijri: {
          title: 'Hijri Calendar & Islamic Events · Taffarus',
          desc: 'Hijri calendar dates and notable Ahl-us-Sunnah Islamic occasions on Taffarus.',
        },
      }[route.tool];
      title = toolMeta.title;
      desc = toolMeta.desc;
    } else if (route.name === 'import') {
      title = 'Import from Spotify & YouTube · Taffarus';
      desc = 'Migrate your playlists or favorite Sunni Qaris and scholars into Taffarus in 15 seconds — no login required.';
    } else if (route.name === 'settings') {
      title = 'Settings · Taffarus';
      desc = 'Manage Taffarus library backups, feed preferences, and offline settings.';
    } else if (route.name === 'legal') {
      const legalMeta = {
        about: {
          title: 'About Taffarus · ZainAxes',
          desc: 'Taffarus by ZainAxes — free, ad-free Ahl-us-Sunnah Islamic audio and classical PDF books.',
        },
        privacy: {
          title: 'Privacy Policy · Taffarus',
          desc: 'How Taffarus handles user data: zero ads, local device storage, and transparent privacy practices.',
        },
        terms: {
          title: 'Terms & Conditions · Taffarus',
          desc: 'Terms of use for Taffarus. All licenses belong to respective owners; no third-party media is hosted.',
        },
        dmca: {
          title: 'Copyright, DMCA & Content Removal · Taffarus',
          desc: 'Rights-holder copyright notices, counter-notifications, and content removal requests via contact@taffarus.com.',
        },
        contact: {
          title: 'Contact · Taffarus',
          desc: 'Contact Zain Ul Abidin (ZainAxes) for Taffarus support, privacy, and copyright reports at contact@taffarus.com.',
        },
      }[route.page];
      title = legalMeta.title;
      desc = legalMeta.desc;
    } else if (route.name === 'verify') {
      title = 'Verify a Hadith or Quran Quote — Reference Checker · Taffarus';
      desc = 'Paste any forwarded Islamic quote, Arabic snippet, Urdu/Roman Urdu text, or reference (e.g. Bukhari 6116, Quran 2:255) to verify sources on Taffarus.';
    } else if (route.name === 'topics') {
      title = 'Islamic Topics — Quran Verses, Graded Hadiths & Bayans · Taffarus';
      desc = 'Explore curated Islamic topic hubs uniting exact Quran Ayahs, graded Ahl-us-Sunnah Hadiths, and scholar Bayans.';
    }

    if (playback.isPlaying && playback.currentTrack) {
      document.title = `▶ ${playback.currentTrack.title} · Taffarus`;
    } else {
      document.title = title;
    }

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', desc);
    }

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
  }, [
    router.route,
    router.path,
    activeBook,
    catalog?.tracks,
    catalog?.reciters,
    catalog?.authors,
    playback.isPlaying,
    playback.currentTrack,
  ]);

  const renderMainRoute = () => {
    const { route } = router;
    switch (route.name) {
      case 'home':
        return (
          <HomeScreen
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'explore':
        return (
          <ExploreScreen
            mode={route.mode}
            moodSlug={route.moodSlug}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'release':
        return (
          <ReleaseScreen
            releaseSlug={route.slug}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'search':
        return (
          <SearchScreen
            query={route.query}
            onQueryChange={handleSearchChange}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'category':
        return (
          <CategoryScreen
            slug={route.slug}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'scholars':
        return <ScholarsScreen onNavigate={router.navigate} />;
      case 'scholar':
        return (
          <ReciterScreen
            reciterSlug={route.slug}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'collection':
        return (
          <CollectionScreen
            mode="collection"
            slugOrId={route.slug}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'playlist':
        return (
          <CollectionScreen
            mode="playlist"
            slugOrId={route.id}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'track':
        return (
          <CollectionScreen
            mode="track"
            slugOrId={route.slug}
            startSec={route.startSec}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'books':
        return (
          <BooksScreen
            initialSubject={route.subject}
            onNavigate={router.navigate}
          />
        );
      case 'book':
        if (activeBook) {
          return (
            <BookReaderScreen
              book={activeBook}
              onBack={() => router.navigate('/books')}
            />
          );
        }
        if (loadingRemoteBook || isCatalogLoading) {
          if (Platform.OS === 'web') {
            return (
              <div style={{ minHeight: '100%', backgroundColor: ENCORE.bgBase, padding: isDesktop ? 24 : 16 }}>
                <div className="encore-skeleton" style={{ width: 140, height: 18, borderRadius: 4, marginBottom: 16 }} />
                <div className="encore-skeleton" style={{ width: '100%', height: 420, borderRadius: 4 }} />
              </div>
            );
          }
          return (
            <View style={{ flex: 1, backgroundColor: ENCORE.bgBase, padding: 24 }}>
              <Text style={{ color: ENCORE.textSecondary }}>Loading book…</Text>
            </View>
          );
        }
        if (Platform.OS === 'web') {
          return (
            <div
              style={{
                minHeight: '100%',
                backgroundColor: ENCORE.bgBase,
                padding: 32,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 12,
              }}
            >
              <div style={{ color: ENCORE.textPrimary, fontSize: 20, fontWeight: 600 }}>
                Book not found
              </div>
              <div style={{ color: ENCORE.textSecondary, fontSize: 14 }}>
                This book isn&apos;t in the library.
              </div>
              <button
                type="button"
                onClick={() => router.navigate('/books')}
                style={{
                  height: 36,
                  padding: '0 16px',
                  borderRadius: 2,
                  border: 'none',
                  backgroundColor: ENCORE.accentPrimary,
                  color: ENCORE.accentOnPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: `background-color ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}, opacity ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                Browse books
              </button>
            </div>
          );
        }
        return (
          <BooksScreen
            onNavigate={router.navigate}
          />
        );
      case 'vault':
        return (
          <UniversalVaultScreen
            initialTab={route.tab || 'all'}
            initialAudioSub={route.audioSub || 'all'}
            isSignedIn={Boolean(authSession?.user?.id)}
            onRequireSignIn={authSession?.user?.id ? undefined : () => setAuthModalMode('signin')}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'library':
        return (
          <UniversalVaultScreen
            initialTab={route.tab === 'offline' ? 'audio' : 'all'}
            initialAudioSub={route.tab === 'offline' ? 'offline' : 'all'}
            isSignedIn={Boolean(authSession?.user?.id)}
            onRequireSignIn={authSession?.user?.id ? undefined : () => setAuthModalMode('signin')}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'user_collection':
        return (
          <UserCollectionScreen
            key={authSession?.user?.id ?? 'guest'}
            onRequireSignIn={authSession?.user?.id ? undefined : () => setAuthModalMode('signin')}
            section={route.section}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'profile':
        return <ProfilePage onNavigate={router.navigate} />;
      case 'courses':
        return FEATURE_FLAGS.enableCourses ? (
          <CoursesComingSoonPage onNavigate={router.navigate} />
        ) : (
          <CoursesDisabledRedirect onNavigate={router.navigate} />
        );
      case 'upload':
        return <UploadPage onNavigate={router.navigate} />;
      case 'creator_guidelines':
        return <CreatorGuidelinesScreen onNavigate={router.navigate} />;
      case 'user_profile':
        return (
          <UserProfileScreen
            key={`${route.handle}:${authSession?.user?.id ?? 'guest'}`}
            handle={route.handle}
            onNavigate={router.navigate}
          />
        );
      case 'offline':
        return (
          <UniversalVaultScreen
            initialTab="audio"
            initialAudioSub="offline"
            isSignedIn={Boolean(authSession?.user?.id)}
            onRequireSignIn={authSession?.user?.id ? undefined : () => setAuthModalMode('signin')}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'tool': {
        const handleToolBack = () =>
          router.canGoBack ? router.goBack() : router.navigate('/library');
        if (route.tool === 'salah' || route.tool === 'qibla') {
          return (
            <SalahScreen
              initialSection={route.tool === 'qibla' ? 'qibla' : 'times'}
              onBack={handleToolBack}
            />
          );
        }
        if (route.tool === 'tasbih') {
          return <TasbihScreen onBack={handleToolBack} />;
        }
        return (
          <HijriScreen
            onBack={handleToolBack}
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      }
      case 'halqah':
        return <HalqahRoom roomCode={route.code} onNavigate={router.navigate} />;
      case 'blend':
        return <BlendView key={route.token} inviteToken={route.token} onNavigate={router.navigate} />;
      case 'recap':
        return <RecapStories initialPeriod={route.period} onNavigate={router.navigate} />;
      case 'download':
        return <DownloadPage onNavigate={router.navigate} />;
      case 'social_corner':
        return <SocialCornerScreen onNavigate={router.navigate} />;
      case 'admin_panel':
        return <SuperAdminScreen onNavigate={router.navigate} />;
      case 'admin_mlops':
        return <AdminMLOpsDashboard onNavigate={router.navigate} />;
      case 'verify':
        return <VerifyScreen onNavigate={router.navigate} />;
      case 'topics':
        return <TopicHubScreen onNavigate={router.navigate} />;
      case 'topic_hub':
        return <TopicHubScreen slug={route.slug} onNavigate={router.navigate} />;
      case 'tadabbur':
        if (!isTadabburEnabled()) {
          return (
            <NotFoundScreen
              attemptedPath={router.path}
              onNavigate={router.navigate}
            />
          );
        }
        return (
          <LawaihTadabburRoute
            subPath={route.subPath}
            routeBase={route.routeBase}
            onNavigate={router.navigate}
            onGoBack={router.goBack}
            onOpenCompanionTools={(tab) => openCompanionDrawer(tab)}
          />
        );
      case 'legal':
        if (route.page === 'about') {
          return <AboutPage onNavigate={router.navigate} />;
        }
        return (
          <LegalPageScreen
            page={route.page}
            onNavigate={router.navigate}
          />
        );
      case 'settings':
        return (
          <SettingsModal
            asPage
            onNavigate={router.navigate}
            onAfterClose={() => {
              if (router.canGoBack) router.goBack();
              else router.replace('/');
            }}
          />
        );
      case 'import':
        return (
          <HomeScreen
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
      case 'notfound':
        return (
          <NotFoundScreen
            attemptedPath={route.path}
            onNavigate={router.navigate}
          />
        );
      default:
        return (
          <HomeScreen
            onNavigate={router.navigate}
            onOpenMenu={handleOpenMenu}
          />
        );
    }
  };

  const showRightPanel =
    isDesktop &&
    router.route.name !== 'lamhat' &&
    rightPanelOpen &&
    (width >= 1280 || rightPanelTouched || width >= 1024);
  const isRightPanelOverlay = showRightPanel && !canDockRightPanel;

  // WEB SHELL (Desktop 4-Region & Mobile Touch Shell + Editorial Landing + Creators Portal)
  if (Platform.OS === 'web') {
    const webPlayerHome = '/';

    if (router.route.name === 'landing') {
      return (
        <React.Suspense
          fallback={<div style={{ minHeight: '100dvh', backgroundColor: ENCORE.bgBlack }} />}
        >
          <CreatorLandingScreen
            isSignedIn={false}
            page={router.route.page}
            onNavigateCreator={router.navigate}
          />
        </React.Suspense>
      );
    }

    if (router.route.name === 'embed_track') {
      return (
        <React.Suspense
          fallback={<div style={{ minHeight: '100dvh', backgroundColor: ENCORE.bgBlack }} />}
        >
          <EmbedTrackPage trackId={router.route.id} />
        </React.Suspense>
      );
    }

    if (router.route.name === 'mobile_auth_return') {
      return (
        <React.Suspense
          fallback={<div style={{ minHeight: '100dvh', backgroundColor: ENCORE.bgBlack }} />}
        >
          <MobileAuthReturnPage />
        </React.Suspense>
      );
    }

    if (router.route.name === 'creators' || router.route.name === 'studio') {
      const portalSubPath =
        router.route.name === 'studio'
          ? !router.route.subPath || router.route.subPath === '/'
            ? '/dashboard'
            : router.route.subPath
          : router.route.subPath;
      return (
        <React.Suspense
          fallback={<div style={{ minHeight: '100dvh', backgroundColor: ENCORE.bgBlack }} />}
        >
          <CreatorPortalApp
            subPath={portalSubPath}
            onNavigateAppPath={router.navigate}
          />
        </React.Suspense>
      );
    }

    const isTadabburRoute = inReader;
    const mobileTabActive = (
      tab: 'home' | 'explore' | 'lamhat' | 'tadabbur' | 'social' | 'library'
    ) => {
      if (tab === 'home') return router.route.name === 'home';
      if (tab === 'explore') {
        return router.route.name === 'explore' || router.route.name === 'release';
      }
      if (tab === 'lamhat') return router.route.name === 'lamhat';
      if (tab === 'tadabbur') return isTadabburRoute;
      if (tab === 'social') return router.route.name === 'social_corner';
      return (
        router.route.name === 'vault' ||
        router.route.name === 'library' ||
        router.route.name === 'offline' ||
        router.route.name === 'playlist' ||
        router.route.name === 'tool' ||
        router.route.name === 'books' ||
        router.route.name === 'book'
      );
    };

    if (router.route.name === 'admin_panel') {
      return (
        <React.Suspense fallback={<div style={{ minHeight: '100dvh', backgroundColor: '#0A0B0C' }} />}>
          <SuperAdminScreen onNavigate={router.navigate} />
        </React.Suspense>
      );
    }

    if (runtimePolicy.blocked) {
      return (
        <main
          style={{
            minHeight: '100dvh',
            backgroundColor: '#0A0B0C',
            color: '#E5E5E7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            style={{
              maxWidth: 460,
              width: '100%',
              backgroundColor: '#141416',
              border: 'none',
              borderRadius: 4,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>
              {runtimePolicy.gate === 'force_update' ? 'Update Required' : 'Scheduled Maintenance'}
            </h1>
            <p style={{ fontSize: 14, color: '#8E9696', margin: 0, lineHeight: 1.55 }}>
              {runtimePolicy.message}
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              {runtimePolicy.gate === 'force_update' ? (
                <a
                  href={runtimePolicy.updateUrl}
                  style={{
                    backgroundColor: '#348888',
                    color: '#FFFFFF',
                    textDecoration: 'none',
                    padding: '9px 16px',
                    borderRadius: 4,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Download Update
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    fetchAuthoritativeRuntimeConfig(getApiOrigin()).then(setRuntimeConfig);
                  }}
                  style={{
                    backgroundColor: '#348888',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '9px 16px',
                    borderRadius: 4,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Check Again
                </button>
              )}
            </div>
          </div>
        </main>
      );
    }

    return (
      <div
        style={{
          height: '100dvh',
          width: '100%',
          backgroundColor: LAWAIH_TOKENS.bgVoid,
          display: 'flex',
          flexDirection: 'column',
          gap: isDesktop ? 8 : 0,
          padding: isDesktop ? 8 : 0,
          overflow: 'hidden',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        {/* Shared Playlist Banner (if opened via deep link) */}
        {sharedPlaylist && sharedTracks.length > 0 ? (
          <div
            style={{
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              Shared playlist: {sharedPlaylist.name} ({sharedTracks.length} tracks)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  playTrack(sharedTracks[0], sharedTracks);
                  dismissSharedPlaylist();
                }}
                style={{
                  backgroundColor: ENCORE.accentOnPrimary,
                  color: ENCORE.accentPrimary,
                  border: 'none',
                  borderRadius: 2,
                  padding: '4px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}, opacity ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                Play
              </button>
              <button
                type="button"
                onClick={async () => {
                  const pl = await createPlaylist(
                    sharedPlaylist.name,
                    undefined,
                    sharedTracks.map((t) => t.id)
                  );
                  dismissSharedPlaylist();
                  router.navigate(`/playlist/${encodeURIComponent(pl.id)}`);
                }}
                style={{
                  backgroundColor: 'rgba(128, 128, 128, 0.24)',
                  color: ENCORE.accentOnPrimary,
                  border: 'none',
                  borderRadius: 2,
                  padding: '4px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}, opacity ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                Save
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={dismissSharedPlaylist}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderRadius: 2,
                  minWidth: 32,
                  minHeight: 32,
                  padding: 4,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: `opacity ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                <Ionicons name="close" size={18} color={ENCORE.accentOnPrimary} />
              </button>
            </div>
          </div>
        ) : null}

        {/* Region 1: Desktop Global Top Bar OR Mobile Top Bar (hidden on desktop /clips for full-height Instagram-style stage) */}
        {!effectiveHideGlobalTopBar && !(isDesktop && router.route.name === 'lamhat') ? (
          isDesktop ? (
            <GlobalTopBar
              language={shellLanguage}
              rtl={false}
              searchQuery={searchQuery}
              canGoBack={router.canGoBack}
              canGoForward={router.canGoForward}
              onGoHome={() => router.navigate(webPlayerHome)}
              onGoBack={router.goBack}
              onGoForward={router.goForward}
              onSearchChange={handleSearchChange}
              onOpenBrowse={() => router.navigate('/search')}
              onOpenSettings={() => router.navigate('/settings')}
              onOpenLawaihPlus={FEATURE_FLAGS.enableTaffarusPlus ? () => setPlusModalOpen(true) : undefined}
              onNavigate={router.navigate}
              onInstallApp={handleInstallApp}
              isInstalled={pwa.isInstalled}
              searchInputRef={searchInputRef}
              profileMenuOpen={activePopover === 'profile'}
              onToggleProfileMenu={() =>
                setActivePopover((prev) => (prev === 'profile' ? null : 'profile'))
              }
              onClosePopover={() => setActivePopover(null)}
              isSignedIn={Boolean(authSession)}
              userEmail={authSession?.user?.email || null}
              onOpenAuth={(mode) => setAuthModalMode(mode)}
              onSignOut={() => {
                creatorSupabase.auth.signOut().catch(() => {});
                setAuthSession(null);
                showToast('Signed out');
              }}
            />
          ) : (
            <header
              data-testid="mobile-top-bar"
              style={{
                paddingTop: 'var(--taffarus-safe-top, env(safe-area-inset-top, var(--sat)))',
                backgroundColor: LAWAIH_TOKENS.bgSidebar,
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
                borderBottom: 'none',
                position: 'relative',
                zIndex: Z_INDEX.POPOVER_MENU,
              }}
            >
              {/* Compact Top Row: Brand left, Search + Theme + Profile right */}
              <div
                style={{
                  height: 48,
                  paddingLeft: 'max(16px, env(safe-area-inset-left))',
                  paddingRight: 'max(12px, env(safe-area-inset-right))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div className="taffarus-brand-slot" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <button
                    type="button"
                    aria-label="Taffarus Home"
                    onClick={() => router.navigate('/')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      minHeight: 44,
                      minWidth: 44,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexShrink: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <LawaihMarkSvg size={30} />
                    <span
                      className="taffarus-brand-text"
                      style={{
                        color: ENCORE.textPrimary,
                        fontSize: 18,
                        fontWeight: 600,
                        letterSpacing: '-0.01em',
                      }}
                    >
                      Taffarus
                    </span>
                  </button>
                  <DaroodPillAndPanel compact onNavigate={router.navigate} />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    aria-label="Search"
                    onClick={() => router.navigate('/search?focus=1')}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
                      border: 'none',
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                    }}
                  >
                    <Ionicons name="search-outline" size={20} color={ENCORE.textPrimary} />
                  </button>
                  <ThemeToggle />
                  <ProfileDropdownButton
                    compact
                    isProfileOpen={activePopover === 'profile'}
                    onToggle={() =>
                      setActivePopover((prev) => (prev === 'profile' ? null : 'profile'))
                    }
                    onClose={() => setActivePopover(null)}
                    onNavigate={router.navigate}
                    onOpenSettings={() => router.navigate('/settings')}
                    isSignedIn={Boolean(authSession)}
                    userEmail={authSession?.user?.email || null}
                    onOpenAuth={(mode) => setAuthModalMode(mode)}
                    onSignOut={() => {
                      creatorSupabase.auth.signOut().catch(() => {});
                      setAuthSession(null);
                      showToast('Signed out');
                    }}
                  />
                </div>
              </div>

              {/* Full-Width Edge-to-Edge Category Strip on Category / Books pages (Home renders its own sticky strip directly below) */}
              {router.route.name === 'category' || router.route.name === 'books' ? (
                <div
                  className="encore-no-scrollbar"
                  style={{
                    display: 'flex',
                    flexWrap: 'nowrap',
                    alignItems: 'center',
                    gap: 8,
                    overflowX: 'auto',
                    padding: '4px 16px 8px',
                  }}
                >
                  {MOBILE_TOP_CHIPS.map((chip) => {
                    const targetPath = chip.path === '/' ? webPlayerHome : chip.path;
                    const active = router.path === targetPath;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => router.navigate(targetPath)}
                        style={{
                          height: 36,
                          padding: '0 4px',
                          borderRadius: 0,
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: active ? ENCORE.textPrimary : ENCORE.textSecondary,
                          fontSize: 13,
                          fontWeight: active ? 600 : 400,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          cursor: 'pointer',
                          transition: `color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                        }}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </header>
          )
        ) : null}

        {/* Non-Blocking Slim Top Offline Bar inside layout flow — shown ONLY when genuinely offline */}
        {(isEffectivelyOffline || isPlayingOfflineTrack) &&
        !offlineToastDismissed &&
        router.route.name !== 'lamhat' ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              backgroundColor: LAWAIH_TOKENS.bgEditorial,
              borderBottom: 'none',
              color: LAWAIH_TOKENS.textPrimary,
              padding: '8px 16px',
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: 2,
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                flexShrink: 0,
              }}
            />
            <span>
              {isPlayingOfflineTrack
                ? 'Offline. Playing from your library'
                : 'Offline. Saved library available'}
            </span>
            <button
              type="button"
              aria-label="Dismiss offline notice"
              onClick={() => setOfflineToastDismissed(true)}
              style={{
                background: 'transparent',
                border: 'none',
                borderRadius: 2,
                color: ENCORE.textSecondary,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 4,
                minWidth: 28,
                minHeight: 28,
                marginLeft: 4,
                transition: `color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
              }}
            >
              <Ionicons name="close" size={14} color="currentColor" />
            </button>
          </div>
        ) : null}

        {/* Region 2: Edge-to-Edge Sidebar + Main Content Stage */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'row',
            gap: 0,
            padding: 0,
            overflow: 'hidden',
          }}
        >
          {isDesktop ? (
            <Sidebar
              language={shellLanguage}
              currentPath={router.path}
              onNavigate={router.navigate}
            />
          ) : null}

          <main
            ref={mainStageRef}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              backgroundColor: LAWAIH_TOKENS.bgCanvas,
              borderRadius: 0,
              overflowY:
                isTadabburRoute ||
                router.route.name === 'lamhat' ||
                (isDesktop && lyricsOpen && playback.currentTrack)
                  ? 'hidden'
                  : 'auto',
              overflowX: 'hidden',
              position: 'relative',
              display:
                isTadabburRoute ||
                router.route.name === 'lamhat' ||
                (isDesktop && lyricsOpen && playback.currentTrack)
                  ? 'flex'
                  : 'block',
              flexDirection: 'column',
              paddingBottom:
                isTadabburRoute && !isDesktop && !effectiveHideGlobalTopBar
                  ? 'calc(60px + var(--sab, 0px))'
                  : 0,
              boxSizing: 'border-box',
            }}
          >
            {isDesktop && lyricsOpen && playback.currentTrack ? (
              <React.Suspense
                fallback={<div style={{ minHeight: '60vh', backgroundColor: ENCORE.bgBase }} />}
              >
                <LyricsView onClose={() => setLyricsOpen(false)} />
              </React.Suspense>
            ) : router.route.name === 'lamhat' ? (
              <React.Suspense
                fallback={
                  <div
                    style={{
                      flex: 1,
                      width: '100%',
                      height: '100%',
                      backgroundColor: ENCORE.bgCanvas,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: ENCORE.textPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                    }}
                  >
                    Loading clips…
                  </div>
                }
              >
                <LamhatPlayer
                  seedTrackId={router.route.clipId}
                  manageMainAudioInShell
                  onNavigate={router.navigate}
                  onClose={() => (router.canGoBack ? router.goBack() : router.navigate(webPlayerHome))}
                  onHandoffToFullTrack={(track, ms, _openMushaf) => {
                    if (lamhatSavedMainRef.current) {
                      lamhatSavedMainRef.current.promotedFullTrack = true;
                    }
                    const targetId = track.source_track_id || track.id;
                    const sec = Math.max(0, Math.floor(ms / 1000));
                    router.navigate(`/track/${encodeURIComponent(targetId)}${sec > 0 ? `?t=${sec}` : ''}`);
                  }}
                />
              </React.Suspense>
            ) : (
              <>
                <React.Suspense
                  fallback={
                    <div
                      style={{
                        minHeight: '60vh',
                        backgroundColor: ENCORE.bgBase,
                        padding: isDesktop ? 24 : 16,
                      }}
                    >
                      <div className="encore-skeleton" style={{ width: 180, height: 20, borderRadius: 4, marginBottom: 16 }} />
                      <div className="encore-skeleton" style={{ width: '100%', height: 220, borderRadius: 4 }} />
                    </div>
                  }
                >
                  <div
                    key={`${router.route.name}:${router.path}`}
                    className="taffarus-screen-enter"
                    style={{ width: '100%', minHeight: '100%' }}
                  >
                    {renderMainRoute()}
                  </div>
                </React.Suspense>
                {router.route.name !== 'book' &&
                router.route.name !== 'tadabbur' ? (
                  <AppFooter onNavigate={router.navigate} />
                ) : null}
              </>
            )}
          </main>

          {showRightPanel && !isRightPanelOverlay ? (
            <React.Suspense fallback={null}>
              <RightNowPlayingPanel
                mode={rightPanelMode}
                onChangeMode={setRightPanelMode}
                onClose={() => {
                  setRightPanelTouched(true);
                  setRightPanelOpen(false);
                }}
                onNavigate={router.navigate}
                onOpenMushaf={() => {
                  if (isDesktop && playback.currentTrack) {
                    setLyricsOpen(true);
                  } else {
                    setMushafModalVisible(true);
                  }
                }}
              />
            </React.Suspense>
          ) : null}
        </div>

        {/* Overlay Slide-Over Now Playing Drawer on < 1280px desktop widths to prevent center squish */}
        {isRightPanelOverlay ? (
          <div
            onClick={() => {
              setRightPanelTouched(true);
              setRightPanelOpen(false);
            }}
            style={{
              position: 'fixed',
              top: 64,
              left: 0,
              right: 0,
              bottom: 72,
              backgroundColor: ENCORE.bgOverlay,
              zIndex: Z_INDEX.DRAWER_PANEL,
              display: 'flex',
              justifyContent: 'flex-end',
              padding: 0,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ height: '100%', display: 'flex' }}
            >
              <React.Suspense fallback={null}>
                <RightNowPlayingPanel
                  mode={rightPanelMode}
                  isOverlay
                  onChangeMode={setRightPanelMode}
                  onClose={() => {
                    setRightPanelTouched(true);
                    setRightPanelOpen(false);
                  }}
                  onNavigate={(p) => {
                    setRightPanelTouched(true);
                    setRightPanelOpen(false);
                    router.navigate(p);
                  }}
                  onOpenMushaf={() => {
                    setRightPanelTouched(true);
                    setRightPanelOpen(false);
                    if (isDesktop && playback.currentTrack) {
                      setLyricsOpen(true);
                    } else {
                      setMushafModalVisible(true);
                    }
                  }}
                />
              </React.Suspense>
            </div>
          </div>
        ) : null}

        {/* Region 3: Persistent Audio Player Bar (hidden while viewing /clips for exclusive audio handoff) */}
        {router.route.name !== 'lamhat' && playback.currentTrack && (!isTadabburRoute || playback.isPlaying) ? (
          <EncorePlayerBar
            rightPanelOpen={showRightPanel}
            rightPanelMode={rightPanelMode}
            lyricsOpen={isDesktop && lyricsOpen && Boolean(playback.currentTrack)}
            keyboardOpen={keyboardOpen}
            hideMobileMini={false}
            onToggleRightPanel={handleToggleRightPanel}
            onToggleLyrics={() => {
              if (!playback.currentTrack) return;
              if (isDesktop) {
                setLyricsOpen((v) => !v);
              } else {
                setFullPlayerVisible(true);
              }
            }}
            onOpenFullPlayer={() => {
              if (!playback.currentTrack) return;
              setFullPlayerVisible(true);
            }}
            onOpenMushaf={() => setMushafModalVisible(true)}
            onNavigate={router.navigate}
            connectOpen={connectOpen}
            onToggleConnect={() => setConnectOpen((v) => !v)}
            onOpenDriveMode={() => setDriveModeOpen(true)}
          />
        ) : null}

        {/* Mobile Bottom Navigation Bar — Faded gradient scrim, larger bold high-contrast icons, 5 evenly spaced (Clips centered) */}
        {!isDesktop && !keyboardOpen && !effectiveHideGlobalTopBar ? (
          <nav
            aria-label="Primary navigation"
            data-testid="mobile-bottom-nav"
            data-on-media={router.route.name === 'lamhat' ? 'true' : 'false'}
            className="taffarus-mobile-bottom-nav"
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              bottom: 0,
              height: 'calc(82px + var(--sab))',
              paddingTop: 12,
              paddingBottom: 'var(--sab)',
              paddingLeft: 'max(8px, env(safe-area-inset-left))',
              paddingRight: 'max(8px, env(safe-area-inset-right))',
              borderTop: 'none',
              boxShadow:'none',
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              alignItems: 'center',
              zIndex: Z_INDEX.PLAYER_BAR,
              pointerEvents: 'none',
            }}
          >
            {(
              [
                {
                  key: 'home',
                  label: 'Home',
                  shortLabel: 'Home',
                  path: webPlayerHome,
                  icon: 'home' as SolarIconName,
                  isCenter: false,
                },
                {
                  key: 'tadabbur',
                  label: 'Tadabbur',
                  shortLabel: 'Tadabbur',
                  path: '/tadabbur',
                  icon: 'book' as SolarIconName,
                  isCenter: false,
                },
                {
                  key: 'lamhat',
                  label: 'Clips',
                  shortLabel: 'Clips',
                  path: '/clips',
                  icon: 'play-circle' as SolarIconName,
                  isCenter: true,
                },
                {
                  key: 'explore',
                  label: 'Explore',
                  shortLabel: 'Explore',
                  path: '/explore',
                  icon: 'compass' as SolarIconName,
                  isCenter: false,
                },
                {
                  key: 'social',
                  label: 'Social Corner',
                  shortLabel: 'Social',
                  path: '/social-corner',
                  icon: 'gallery' as SolarIconName,
                  isCenter: false,
                },
              ] as const
            ).map((tab) => {
              const active = mobileTabActive(tab.key);
              const iconSize = tab.isCenter ? 38 : 30;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-label={shellLabel(shellLanguage, tab.label)}
                  aria-current={active ? 'page' : undefined}
                  className="taffarus-nav-icon-btn"
                  onMouseEnter={() => {
                    if (tab.key === 'lamhat') import('./LamhatPlayer').catch(() => {});
                  }}
                  onTouchStart={() => {
                    if (tab.key === 'lamhat') import('./LamhatPlayer').catch(() => {});
                  }}
                  onClick={() => router.navigate(tab.path)}
                  style={{
                    height: 62,
                    width: '100%',
                    minWidth: 0,
                    padding: '4px 0',
                    background: 'transparent',
                    border: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    cursor: 'pointer',
                    pointerEvents: 'auto',
                    opacity: 1,
                  }}
                >
                  <SolarIcon
                    name={tab.icon}
                    weight="Bold"
                    size={iconSize}
                    color="currentColor"
                  />
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: active ? 600 : 500,
                      lineHeight: 1.1,
                      letterSpacing: '0.01em',
                      whiteSpace: 'nowrap',
                      opacity: active ? 1 : 0.82,
                    }}
                  >
                    {shellLabel(shellLanguage, tab.shortLabel)}
                  </span>
                </button>
              );
            })}
          </nav>
        ) : null}

        {/* Single Unified Download Progress Popup (auto-hides after 3.2s; tap Download again to peek) */}
        {exportJobs.length > 0 && exportToastVisible ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: 'fixed',
              left: isDesktop ? undefined : 16,
              right: 16,
              bottom: isDesktop ? 86 : 'calc(74px + var(--sab))',
              zIndex: Z_INDEX.PLAYER_BAR + 5,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              maxWidth: isDesktop ? 320 : undefined,
            }}
          >
            {exportJobs.slice(-1).map((job) => (
              <div
                key={job.clipId}
                style={{
                  backgroundColor: ENCORE.bgElevated,
                  border: 'none',
                  borderRadius: 4,
                  padding: '12px 16px',
                  boxShadow:'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: job.status === 'error' ? ENCORE.stateDanger : ENCORE.textPrimary,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {job.status === 'ready'
                      ? job.savedNativePath
                        ? `Saved to ${job.savedNativePath}`
                        : 'Clip ready'
                      : job.status === 'error'
                      ? `Download error: ${job.error || 'failed'}`
                      : `Downloading (${Math.round(job.progress * 100)}%)…`}
                  </span>
                  {job.status === 'ready' ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      {job.blob && job.filename && !job.savedNativePath ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const mod = await import('../utils/lamhatVideoExporter');
                            mod.triggerVideoDownload(job.blob!, job.filename!);
                            dismissExportJob(job.clipId);
                          }}
                          style={{
                            border: 'none',
                            borderRadius: 2,
                            backgroundColor: ENCORE.accentPrimary,
                            color: ENCORE.accentOnPrimary,
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '4px 12px',
                            cursor: 'pointer',
                            transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                          }}
                        >
                          Download
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => dismissExportJob(job.clipId)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: ENCORE.textSecondary,
                          fontSize: 11,
                          fontWeight: 500,
                          padding: '4px 8px',
                          cursor: 'pointer',
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : job.status === 'error' ? (
                    <button
                      type="button"
                      onClick={() => dismissExportJob(job.clipId)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: ENCORE.textSecondary,
                        fontSize: 11,
                        fontWeight: 500,
                        padding: '4px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      Close
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => cancelExportJob(job.clipId)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: ENCORE.textSecondary,
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '4px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
                {job.status !== 'ready' && job.status !== 'error' ? (
                  <div style={{ height: 2, borderRadius: 0, backgroundColor: 'rgba(128,128,128,0.28)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(5, Math.round(job.progress * 100))}%`,
                        height: '100%',
                        backgroundColor: ENCORE.textPrimary,
                        transition: `width ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Synced Mushaf Modal Overlay */}
        {mushafModalVisible && playback.currentTrack ? (
          <div
            onClick={() => setMushafModalVisible(false)}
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
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="mushaf-modal-title"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 640,
                maxHeight: '84dvh',
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                backgroundColor: ENCORE.bgElevated,
                borderRadius: 4,
                padding: 20,
                border: 'none',
                boxShadow:'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <span
                  id="mushaf-modal-title"
                  style={{ color: ENCORE.textPrimary, fontSize: 16, fontWeight: 600 }}
                >
                  Synced Mushaf · {playback.currentTrack.title}
                </span>
                <button
                  type="button"
                  aria-label="Close Synced Mushaf"
                  onClick={() => setMushafModalVisible(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 2,
                    cursor: 'pointer',
                    padding: 8,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="close" size={20} color={ENCORE.textPrimary} />
                </button>
              </div>
              <React.Suspense fallback={null}>
                <SyncedMushafSheet
                  track={playback.currentTrack}
                  positionMillis={playback.positionMillis}
                  durationMillis={playback.durationMillis}
                  onSeekTo={seekTo}
                  onShareAyah={(quote) => {
                    if (navigator.clipboard) {
                      navigator.clipboard.writeText(quote).catch((err) => {
                        console.warn('[AppShell] Clipboard copy failed:', err);
                      });
                      showToast('Ayah copied to clipboard');
                    }
                  }}
                />
              </React.Suspense>
            </div>
          </div>
        ) : null}

        {/* Global Overlays */}
        <React.Suspense fallback={null}>
          {contextMenu ? (
            <ContextMenuModal
              track={contextMenu?.track || null}
              coords={contextMenu?.coords || null}
              source="row"
              onClose={() => setContextMenu(null)}
              onNavigate={router.navigate}
              onToggleQueue={() => handleToggleRightPanel('queue')}
              onOpenCarMode={() => setDriveModeOpen(true)}
              onOpenConnect={() => setConnectOpen((v) => !v)}
            />
          ) : null}
          {saveToPlaylistTrack ? <SaveToPlaylistModal /> : null}
          {downloadSheetTrack ? <QualityPickerSheet /> : null}
          {reportModalOpen ? <ReportModal /> : null}
          {settingsOpen && router.route.name !== 'settings' ? (
            <SettingsModal
              onNavigate={router.navigate}
              onAfterClose={() => {
                if (router.canGoBack) router.goBack();
                else router.replace('/');
              }}
            />
          ) : null}
          {fullPlayerMounted ? (
            <NowPlayingModal
              visible={fullPlayerVisible}
              onClose={() => setFullPlayerVisible(false)}
              onNavigate={router.navigate}
            />
          ) : null}
          {firstLaunchPending &&
          !shouldSuppressAutoOnboarding(
            router.route.name,
            typeof navigator !== 'undefined' ? navigator.userAgent : ''
          ) ? (
            <FirstLaunchOverlay onDone={() => setFirstLaunchPending(false)} />
          ) : onboardingOpen &&
          !shouldSuppressAutoOnboarding(
            router.route.name,
            typeof navigator !== 'undefined' ? navigator.userAgent : ''
          ) ? (
            <OnboardingFlow onNavigate={router.navigate} />
          ) : null}
        </React.Suspense>

        {/* Phase 4: Taffarus Connect Device Picker & Car / Drive Mode */}
        <React.Suspense fallback={null}>
          {connectOpen ? (
            <DevicePickerPopover
              open={connectOpen}
              onClose={() => setConnectOpen(false)}
              onOpenDriveMode={() => setDriveModeOpen(true)}
              onShowToast={showToast}
            />
          ) : null}
          {driveModeOpen ? (
            <DriveModeOverlay
              visible={driveModeOpen}
              onClose={() => setDriveModeOpen(false)}
            />
          ) : null}
          {FEATURE_FLAGS.enableTaffarusPlus && plusModalOpen ? (
            <LawaihPlusModal
              visible={plusModalOpen}
              onClose={() => setPlusModalOpen(false)}
              onShowToast={showToast}
            />
          ) : null}
          <SupportModalHost
            hasActiveMembership={Boolean(
              (authSession?.user as Record<string, any> | undefined)?.app_metadata?.is_supporter ||
                (authSession?.user as Record<string, any> | undefined)?.app_metadata?.active_membership ||
                (authSession?.user as Record<string, any> | undefined)?.user_metadata?.is_supporter
            )}
          />
        </React.Suspense>
        {router.route.name === 'import' ? (
          <React.Suspense fallback={null}>
            <MigrationImporter
              visible
              onClose={() => {
                if (router.canGoBack) router.goBack();
                else router.replace('/');
              }}
              onComplete={({ playlistId }) => {
                if (playlistId) {
                  router.navigate(`/playlist/${encodeURIComponent(playlistId)}`);
                } else {
                  router.navigate('/library');
                }
              }}
            />
          </React.Suspense>
        ) : null}

        {/* Desktop Keyboard Shortcuts Overlay (?) */}
        {shortcutsModalVisible ? (
          <div
            onClick={() => setShortcutsModalVisible(false)}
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
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="shortcuts-modal-title"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 420,
                overscrollBehavior: 'contain',
                backgroundColor: ENCORE.bgElevated,
                borderRadius: 4,
                padding: 24,
                border: 'none',
                boxShadow:'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                }}
              >
                <span
                  id="shortcuts-modal-title"
                  style={{ color: ENCORE.textPrimary, fontSize: 18, fontWeight: 600 }}
                >
                  Keyboard shortcuts
                </span>
                <button
                  type="button"
                  aria-label="Close shortcuts"
                  onClick={() => setShortcutsModalVisible(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 2,
                    cursor: 'pointer',
                    padding: 8,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="close" size={20} color={ENCORE.textPrimary} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {[
                  { keys: 'Space', label: 'Play / pause' },
                  { keys: '← / →', label: 'Seek -10s / +10s (or flip book page)' },
                  { keys: 'Shift + ← / →', label: 'Previous / next track' },
                  { keys: 'M', label: 'Mute / unmute' },
                  { keys: 'L', label: 'Toggle lyrics & Synced Mushaf' },
                  { keys: '/', label: 'Focus global search' },
                  { keys: 'B / + / −', label: 'Bookmark & zoom in book reader' },
                  { keys: '?', label: 'Show / hide shortcuts' },
                ].map((row) => (
                  <div
                    key={row.keys}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span style={{ color: ENCORE.textSecondary, fontSize: 14 }}>
                      {row.label}
                    </span>
                    <kbd
                      style={{
                        backgroundColor: ENCORE.bgElevated,
                        color: ENCORE.textPrimary,
                        border: 'none',
                        borderRadius: 4,
                        padding: '4px 8px',
                        fontSize: 12,
                        fontWeight: 600,
                        fontFamily: 'inherit',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* Guided iOS Safari PWA Install Modal */}
        {iosInstallModalOpen ? (
          <div
            onClick={() => setIosInstallModalOpen(false)}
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
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-modal-title"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 380,
                overscrollBehavior: 'contain',
                backgroundColor: ENCORE.bgElevated,
                borderRadius: 4,
                padding: 24,
                border: 'none',
                boxShadow:'none',
              }}
            >
              <div
                id="ios-install-modal-title"
                style={{ color: ENCORE.textPrimary, fontSize: 18, fontWeight: 600, marginBottom: 12 }}
              >
                Install Taffarus on iPhone / iPad
              </div>
              <div
                style={{
                  color: ENCORE.textSecondary,
                  fontSize: 14,
                  lineHeight: 1.65,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                1. Tap the <strong style={{ color: ENCORE.textPrimary }}>Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong style={{ color: ENCORE.textPrimary }}>Add to Home Screen</strong>.
                <br />
                3. Open Taffarus anytime for full-screen and offline listening.
              </div>
              <button
                type="button"
                onClick={() => setIosInstallModalOpen(false)}
                style={{
                  marginTop: 20,
                  width: '100%',
                  height: 44,
                  borderRadius: 2,
                  border: 'none',
                  backgroundColor: ENCORE.accentPrimary,
                  color: ENCORE.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}

        {authModalMode ? (
          <React.Suspense fallback={null}>
            <UnifiedAuthPage
              visible={Boolean(authModalMode)}
              initialMode={authModalMode || 'signin'}
              googleRedirectTo={
                typeof window !== 'undefined'
                  ? router.path === '/login' || router.path === '/signup'
                    ? `${window.location.origin}/`
                    : `${window.location.origin}${window.location.pathname}${window.location.search}`
                  : undefined
              }
              onClose={() => {
                setAuthModalMode(null);
                if (router.path === '/login' || router.path === '/signup') {
                  router.replace('/');
                }
              }}
              onAuthenticated={() => {
                setAuthModalMode(null);
                showToast('Signed in to Taffarus');
                if (router.path === '/login' || router.path === '/signup') {
                  router.replace('/');
                }
              }}
            />
          </React.Suspense>
        ) : null}

        {/* Companion Tools Slide-Over Drawer (Salah & Qibla, Digital Tasbih, Hijri Calendar) */}
        {companionDrawerOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Companion Tools"
            onClick={closeCompanionDrawer}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: ENCORE.bgOverlay,
              zIndex: Z_INDEX.DRAWER_PANEL,
              display: 'flex',
              justifyContent: 'flex-end',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(480px, 100vw)',
                height: '100%',
                overscrollBehavior: 'contain',
                backgroundColor: ENCORE.bgElevated,
                borderLeft: 'none',
                boxShadow:'none',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '12px 16px',
                  borderBottom: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {(
                    [
                      { key: 'salah', label: 'Salah' },
                      { key: 'tasbih', label: 'Tasbih' },
                      { key: 'hijri', label: 'Hijri' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      data-testid={`companion-tab-${t.key}`}
                      aria-pressed={companionTab === t.key}
                      onClick={() => {
                        setCompanionTab(t.key);
                        setCompanionSalahSection('times');
                        syncCompanionUrl(true, t.key, false);
                      }}
                      style={{
                        height: 32,
                        padding: '0 4px',
                        borderRadius: 0,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: companionTab === t.key ? ENCORE.textPrimary : ENCORE.textSecondary,
                        fontSize: 13,
                        fontWeight: companionTab === t.key ? 600 : 400,
                        cursor: 'pointer',
                        transition: `color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                  <div
                    role="group"
                    aria-label="Language"
                    data-testid="companion-lang-pill"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 10,
                      borderRadius: 0,
                      backgroundColor: 'transparent',
                      padding: 0,
                      marginInlineStart: 8,
                    }}
                  >
                    {(
                      [
                        { code: 'en', label: 'EN' },
                        { code: 'ur', label: 'اردو' },
                        { code: 'ar', label: 'العربية' },
                      ] as const
                    ).map((opt) => {
                      const active = reading.language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          data-testid={`companion-lang-${opt.code}`}
                          aria-pressed={active}
                          onClick={() => reading.selectLanguage(opt.code)}
                          style={{
                            height: 26,
                            padding: 0,
                            borderRadius: 0,
                            border: 'none',
                            backgroundColor: 'transparent',
                            color: active ? ENCORE.textPrimary : ENCORE.textSecondary,
                            fontSize: 12,
                            fontWeight: active ? 600 : 400,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            fontFamily:
                              opt.code === 'ur'
                                ? "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', sans-serif"
                                : opt.code === 'ar'
                                ? "'Noto Naskh Arabic', sans-serif"
                                : 'inherit',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close companion tools"
                  onClick={closeCompanionDrawer}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 2,
                    color: ENCORE.textSecondary,
                    cursor: 'pointer',
                    padding: 8,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="close" size={20} color="currentColor" />
                </button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto' }}>
                <React.Suspense fallback={
                  <div role="status" style={{ padding: 24 }}>
                    {reading.dict.loading}
                    {[80, 55, 95, 70].map(width => (
                      <div key={width} className="encore-skeleton" style={{ width: width + '%', height: 18, marginBlock: 20 }} />
                    ))}
                  </div>
                }>
                  {companionTab === 'salah' ? (
                    <SalahScreen initialSection={companionSalahSection} />
                  ) : companionTab === 'tasbih' ? (
                    <TasbihScreen onBack={closeCompanionDrawer} />
                  ) : (
                    <HijriScreen
                      onBack={closeCompanionDrawer}
                      onNavigate={(p) => {
                        setCompanionDrawerOpen(false);
                        syncCompanionUrl(false, companionTab, false);
                        router.navigate(p);
                      }}
                      onOpenMenu={handleOpenMenu}
                    />
                  )}
                </React.Suspense>
              </div>
            </div>
          </div>
        ) : null}

        {/* Cross-Platform OTA / Desktop / PWA Update Ready Banner */}
        {pendingNativeUpdate?.ready ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: 'fixed',
              right: isDesktop && rightPanelOpen ? 344 : 20,
              bottom: isDesktop ? 92 : 132,
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              padding: '8px 8px 8px 16px',
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 600,
              zIndex: Z_INDEX.TOAST,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow:'none',
            }}
          >
            <button
              type="button"
              onClick={() => void pendingNativeUpdate.applyNow()}
              style={{
                background: 'none',
                border: 'none',
                color: ENCORE.accentOnPrimary,
                fontSize: 13,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                cursor: 'pointer',
                padding: '4px 2px',
              }}
            >
              {pendingNativeUpdate.isNativeInstaller ? 'Install update' : 'Update ready'}
              {pendingNativeUpdate.version ? ` (v${pendingNativeUpdate.version.replace(/^v/i, '')})` : ''}
              {' · '}
              {pendingNativeUpdate.isNativeInstaller ? 'Download' : 'Restart'}
            </button>
            <button
              type="button"
              aria-label="Dismiss update notice"
              onClick={() => setPendingNativeUpdate(null)}
              style={{
                backgroundColor: ENCORE.accentPrimaryHover,
                border: 'none',
                color: ENCORE.accentOnPrimary,
                width: 32,
                height: 32,
                borderRadius: 4,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                lineHeight: 1,
                transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        ) : null}

        {/* Global Toast Pill (Always above modals & drawers via Z_INDEX.TOAST) */}
        {toastMessage || playback.error ? (
          <div
            role={playback.error ? 'alert' : 'status'}
            aria-live={playback.error ? 'assertive' : 'polite'}
            style={{
              position: 'fixed',
              left: '50%',
              bottom: isDesktop ? 92 : 132,
              transform: 'translateX(-50%)',
              backgroundColor: playback.error ? LAWAIH_TOKENS.bgElevated : ENCORE.bgInverse,
              color: playback.error ? LAWAIH_TOKENS.textPrimary : ENCORE.textInverse,
              border: 'none',
              padding: playback.error ? '8px 12px 8px 16px' : toastAction ? '8px 12px 8px 16px' : '8px 16px',
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 500,
              zIndex: Z_INDEX.TOAST,
              boxShadow:'none',
              pointerEvents: playback.error || toastAction ? 'auto' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              maxWidth: 'calc(100vw - 32px)',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {toastMessage || playback.error}
            </span>
            {toastAction && !playback.error ? (
              <button
                type="button"
                onClick={toastAction.onPress}
                style={{
                  border: 'none',
                  borderRadius: 2,
                  backgroundColor: ENCORE.textInverse,
                  color: ENCORE.bgInverse,
                  padding: '4px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: `opacity ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                {toastAction.label}
              </button>
            ) : null}
            {playback.error && playback.currentTrack ? (
              <button
                type="button"
                onClick={() => {
                  mediaEngine.retryCurrentTrack().catch(() => {});
                }}
                style={{
                  border: 'none',
                  borderRadius: 2,
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  padding: '4px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
                }}
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        <SocialErrorToast />
        <UniversalSelectionActionBar activePath={router.path} />
      </div>
    );
  }

  // NATIVE SHELL
  return (
    <SafeAreaView style={styles.nativeRoot}>
      <View style={styles.nativeMain}>
        <React.Suspense fallback={<View style={{ flex: 1, backgroundColor: ENCORE.bgBase }} />}>
          {renderMainRoute()}
        </React.Suspense>
      </View>

      <EncorePlayerBar
        rightPanelOpen={false}
        rightPanelMode="now-playing"
        lyricsOpen={false}
        keyboardOpen={keyboardOpen}
        onToggleRightPanel={handleToggleRightPanel}
        onToggleLyrics={() => setFullPlayerVisible(true)}
        onOpenFullPlayer={() => setFullPlayerVisible(true)}
        onOpenMushaf={() => setMushafModalVisible(true)}
        onNavigate={router.navigate}
      />

      {!keyboardOpen ? (
        <View style={styles.nativeTabBar}>
          {(
            [
              { key: '/', label: 'Home', icon: 'home-outline' as const, activeIcon: 'home' as const },
              { key: '/clips', label: 'Clips', icon: 'play-circle-outline' as const, activeIcon: 'play-circle' as const },
              { key: '/search', label: 'Search', icon: 'search-outline' as const, activeIcon: 'search' as const },
              { key: '/social-corner', label: 'Social', icon: 'images-outline' as const, activeIcon: 'images' as const },
              { key: '/library', label: 'Library', icon: 'library-outline' as const, activeIcon: 'library' as const },
            ] as const
          ).map((t) => {
            const active = router.path === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={styles.nativeTabBtn}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: active }}
                onPress={() => router.navigate(t.key)}
              >
                <Ionicons
                  name={active ? t.activeIcon : t.icon}
                  size={22}
                  color={active ? ENCORE.textPrimary : ENCORE.textSecondary}
                />
                <Text
                  style={[
                    styles.nativeTabLabel,
                    active && { color: LAWAIH_TOKENS.textPrimary },
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      <React.Suspense fallback={null}>
        {contextMenu ? (
          <ContextMenuModal
            track={contextMenu?.track || null}
            coords={null}
            onClose={() => setContextMenu(null)}
            onNavigate={router.navigate}
          />
        ) : null}
        {downloadSheetTrack ? <QualityPickerSheet /> : null}
        {reportModalOpen ? <ReportModal /> : null}
        {settingsOpen ? <SettingsModal onNavigate={router.navigate} /> : null}
        {fullPlayerMounted ? (
          <NowPlayingModal
            visible={fullPlayerVisible}
            onClose={() => setFullPlayerVisible(false)}
            onNavigate={router.navigate}
          />
        ) : null}
        {onboardingOpen ? <OnboardingFlow onNavigate={router.navigate} /> : null}
      </React.Suspense>

      <SocialErrorToast />
      <UniversalSelectionActionBar activePath={router.path} />
    </SafeAreaView>
  );
};

export const AppShell: React.FC = () => (
  <ComfortModeProvider>
    <TadabburLanguageProvider>
      <AppShellLayoutProvider>
        <AppShellInner />
      </AppShellLayoutProvider>
    </TadabburLanguageProvider>
  </ComfortModeProvider>
);

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
    backgroundColor: ENCORE.bgBlack,
  },
  nativeMain: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  nativeTabBar: {
    height: 60,
    flexDirection: 'row',
    backgroundColor: LAWAIH_TOKENS.bgSidebar,
    borderTopWidth: 0,
  },
  nativeTabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  nativeTabLabel: {
    color: ENCORE.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
});
