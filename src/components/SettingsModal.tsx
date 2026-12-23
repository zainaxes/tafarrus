import React, { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, TABULAR_NUMS_STYLE } from '../constants/encoreTheme';
import { Z_INDEX } from '../theme/zIndex';
import { useLawaih } from '../context/LawaihContext';
import { useTadabburLanguage } from '../context/TadabburLanguageContext';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { RestoreBackupModal } from './RestoreBackupModal';
import { vaultStore } from '../features/vault/VaultStore';
import { exportVaultBackupToPlatform } from '../features/vault/VaultBackup';
import { VaultBackupModal } from '../features/vault/VaultBackupModal';
import { NotificationSettingsPanel } from '../features/notifications/NotificationSettingsPanel';
import { useComfortMode } from '../features/comfort/ComfortModeProvider';
import { adhanAudioGuard } from '../features/audio/AdhanAudioGuard';
import { formatBytesCompact, offlineShield } from '../features/offline/OfflineShield';
import {
  checkForAppUpdates,
  forceRefreshAppBundle,
  getUpdateSnapshot,
  subscribeUpdateSnapshot,
  UpdateSnapshot,
} from '../platform/otaUpdater';
import { isAppRunningInstalled } from '../hooks/usePWAInstall';
import { LawaihPlatform } from '../platform/detect';
import {
  setAutoDownloadOnRepeatVisit,
  setShowHomeRecommendations,
  setShowMiniPlayerOnReturn,
  useUiPreferences,
} from '../features/preferences/uiPreferences';

const LAWAIH_LOGO = require('../assets/images/lawaih-logo.png');

const PLATFORM_LABELS: Record<LawaihPlatform, string> = {
  android: 'Android App',
  ios: 'iPhone (iOS)',
  ipados: 'iPad (iPadOS)',
  macos: 'macOS Desktop',
  windows: 'Windows Desktop',
  linux: 'Linux Desktop',
  web: 'Web / Installed PWA',
};

interface SettingsModalProps {
  onNavigate?: (path: string) => void;
  onAfterClose?: () => void;
  /** When true, renders as a dedicated full page (no Modal/backdrop overlay). */
  asPage?: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  onNavigate,
  onAfterClose,
  asPage = false,
}) => {
  const {
    settingsOpen,
    closeSettings,
    catalog,
    refreshCatalog,
    exportBackupJson,
    openReportModal,
    likedTracks,
    playlists,
    downloads,
    offlineBooks,
    onboarding,
    completeOnboarding,
    showToast,
  } = useLawaih();

  const {
    language: tadabburLanguage,
    languageMeta: tadabburLanguageMeta,
    languages: tadabburLanguages,
    selectLanguage: selectTadabburLanguage,
  } = useTadabburLanguage();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const { comfortView, setComfortView } = useComfortMode();
  const uiPrefs = useUiPreferences();
  const [autoPauseAdhan, setAutoPauseAdhan] = useState<boolean>(() => adhanAudioGuard.isEnabled());
  const [offlineBytes, setOfflineBytes] = useState<number>(() => offlineShield.getTotalCachedBytes());
  const [clearingOffline, setClearingOffline] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [updateSnap, setUpdateSnap] = useState<UpdateSnapshot>(() => getUpdateSnapshot());
  const [refreshing, setRefreshing] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [subView, setSubView] = useState<'main' | 'feed_preferences' | 'reading_language' | 'notifications'>('main');
  const [prefLanguages, setPrefLanguages] = useState<string[]>(() => onboarding.languages || ['Arabic', 'Urdu', 'English']);
  const [prefIntents, setPrefIntents] = useState<string[]>(() => onboarding.intents || ['Quran Tilawat', 'Bayans', 'Naats']);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const showDevTools =
    process.env.NODE_ENV === 'development' ||
    (Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');

  const handleClose = () => {
    setSubView('main');
    closeSettings();
    onAfterClose?.();
  };

  useEffect(() => {
    if (!settingsOpen) return;
    setSubView('main');
    setPrefLanguages(
      Array.isArray(onboarding.languages) && onboarding.languages.length > 0
        ? onboarding.languages
        : ['Arabic', 'Urdu', 'English']
    );
    setPrefIntents(
      Array.isArray(onboarding.intents) && onboarding.intents.length > 0
        ? onboarding.intents
        : ['Quran Tilawat', 'Bayans', 'Naats']
    );
    setAutoPauseAdhan(adhanAudioGuard.isEnabled());
    setOfflineBytes(offlineShield.getTotalCachedBytes());
    const unsubOffline = offlineShield.subscribe(() => {
      setOfflineBytes(offlineShield.getTotalCachedBytes());
    });
    const unsubAdhan = adhanAudioGuard.subscribePref((enabled) => {
      setAutoPauseAdhan(enabled);
    });
    const unsubUpdate = subscribeUpdateSnapshot((snap) => setUpdateSnap(snap));
    return () => {
      unsubOffline();
      unsubAdhan();
      unsubUpdate();
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!settingsOpen || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSettings();
        onAfterClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, closeSettings, onAfterClose]);

  if (!asPage && !settingsOpen) return null;

  const handleExport = async () => {
    try {
      const res = await exportVaultBackupToPlatform(vaultStore);
      const count = res.summary.total_items;
      const msg = `Backup saved (${count} ${count === 1 ? 'item' : 'items'})`;
      setStatusMsg({ text: msg, tone: 'success' });
      showToast(msg);
    } catch (e: any) {
      setStatusMsg({ text: e?.message || 'Export failed.', tone: 'error' });
    }
  };

  const handleCheckUpdate = async () => {
    if (updateSnap.status === 'checking' || updateSnap.status === 'downloading') return;
    const snap = await checkForAppUpdates({ manual: true });
    if (snap.status === 'ready') {
      showToast('Update ready to install');
    } else if (snap.status === 'native_available') {
      showToast(`New version v${snap.latestVersion || ''} available`);
    } else if (snap.status === 'up_to_date') {
      showToast('Taffarus is up to date');
    }
  };

  const handleApplyOrForceSync = async () => {
    if (applyingUpdate) return;
    setApplyingUpdate(true);
    setStatusMsg(null);
    try {
      await forceRefreshAppBundle();
    } catch (e: any) {
      setStatusMsg({
        text: e?.message || 'Could not apply update. Please try again.',
        tone: 'error',
      });
    } finally {
      setApplyingUpdate(false);
    }
  };

  const isUpdateBusy =
    applyingUpdate ||
    updateSnap.status === 'checking' ||
    updateSnap.status === 'downloading' ||
    updateSnap.status === 'applying';
  const showUpdateProgress =
    isUpdateBusy &&
    (updateSnap.status === 'downloading' ||
      updateSnap.status === 'applying' ||
      applyingUpdate);
  const effectiveProgressPct =
    typeof updateSnap.progressPct === 'number'
      ? Math.max(6, Math.min(100, updateSnap.progressPct))
      : updateSnap.status === 'applying' || applyingUpdate
      ? 25
      : 10;

  const handleRefreshCatalog = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshCatalog();
      showToast('Catalog synced');
      setStatusMsg({ text: 'Catalog updated.', tone: 'success' });
    } finally {
      setRefreshing(false);
    }
  };

  const navigateItem = (path: string) => {
    closeSettings();
    if (onNavigate) onNavigate(path);
  };

  const settingsContent = (
    <View style={[styles.card, (isMobile || asPage) && styles.cardMobile, asPage && styles.cardPage]}>
      <View style={[styles.headerRow, (isMobile || asPage) && styles.headerRowMobile, asPage && styles.headerRowPage]}>
        <View style={styles.brandRow}>
          {subView !== 'main' ? (
            <TouchableOpacity
              onPress={() => setSubView('main')}
              style={[styles.closeBtn, (isMobile || asPage) && styles.closeBtnMobile]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back to Settings"
            >
              <Ionicons name="arrow-back" size={18} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          ) : asPage ? (
            <TouchableOpacity
              onPress={handleClose}
              style={[styles.closeBtn, styles.closeBtnMobile]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={18} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          ) : (
            <Image
              source={LAWAIH_LOGO}
              style={styles.logo}
              resizeMode="contain"
            />
          )}
          <Text style={styles.title}>
            {subView === 'feed_preferences'
              ? 'Feed preferences'
              : subView === 'reading_language'
              ? 'Reading language'
              : subView === 'notifications'
              ? 'Notifications'
              : 'Settings'}
          </Text>
        </View>
        {!asPage ? (
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.closeBtn, isMobile && styles.closeBtnMobile]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close Settings"
          >
            <Ionicons name="close" size={20} color={LAWAIH_TOKENS.textPrimary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollBody,
          (isMobile || asPage) && styles.scrollBodyMobile,
          asPage && styles.scrollBodyPage,
        ]}
      >
            {subView === 'notifications' ? (
              <NotificationSettingsPanel />
            ) : subView === 'feed_preferences' ? (
              <View style={{ gap: 16 }}>
                <Text style={{ color: ENCORE.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  Personalizes recommendations across Home and Explore.
                </Text>

                <View>
                  <Text style={styles.sectionLabel}>Preferred languages</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {['Arabic', 'Urdu', 'English', 'Turkish', 'Indonesian', 'Persian'].map((lang) => {
                      const active = prefLanguages.includes(lang);
                      return (
                        <TouchableOpacity
                          key={lang}
                          onPress={() =>
                            setPrefLanguages((prev) =>
                              prev.includes(lang)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== lang)
                                  : prev
                                : [...prev, lang]
                            )
                          }
                          style={{
                            paddingHorizontal: 16,
                            paddingVertical: 8,
                            borderRadius: 9999,
                            backgroundColor: active ? ENCORE.accentPrimary : ENCORE.bgCharcoal,
                            borderWidth: 1,
                            borderColor: active ? ENCORE.accentPrimary : ENCORE.borderSubtle,
                          }}
                        >
                          <Text style={{ color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary, fontSize: 13, fontWeight: '600' }}>
                            {lang}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View>
                  <Text style={styles.sectionLabel}>Topics &amp; categories</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {['Quran Tilawat', 'Bayans', 'Naats', 'Azkar', 'Tafsir & Dars', 'Sunni Kutub'].map((topic) => {
                      const active = prefIntents.includes(topic);
                      return (
                        <TouchableOpacity
                          key={topic}
                          onPress={() =>
                            setPrefIntents((prev) =>
                              prev.includes(topic)
                                ? prev.filter((x) => x !== topic)
                                : [...prev, topic]
                            )
                          }
                          style={{
                            paddingHorizontal: 16,
                            paddingVertical: 8,
                            borderRadius: 9999,
                            backgroundColor: active ? ENCORE.accentPrimary : ENCORE.bgCharcoal,
                            borderWidth: 1,
                            borderColor: active ? ENCORE.accentPrimary : ENCORE.borderSubtle,
                          }}
                        >
                          <Text style={{ color: active ? ENCORE.accentOnPrimary : ENCORE.textPrimary, fontSize: 13, fontWeight: '600' }}>
                            {topic}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.updatePrimaryBtn, { marginTop: 8 }, savingPrefs && { opacity: 0.5 }]}
                  disabled={savingPrefs}
                  onPress={async () => {
                    setSavingPrefs(true);
                    try {
                      await completeOnboarding({
                        scholarIds: onboarding.scholarIds || [],
                        languages: prefLanguages,
                        intents: prefIntents,
                      });
                      setStatusMsg({ text: 'Feed preferences saved.', tone: 'success' });
                      showToast('Feed preferences saved');
                      setSubView('main');
                    } finally {
                      setSavingPrefs(false);
                    }
                  }}
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color={ENCORE.accentOnPrimary} />
                  <Text style={styles.updatePrimaryBtnText}>
                    {savingPrefs ? 'Saving…' : 'Save preferences'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : subView === 'reading_language' ? (
              <View style={{ gap: 12 }}>
                <Text style={{ color: ENCORE.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  Applies to Quran, Ahadith, Fiqh, Ibadah, Names, and Books in Tadabbur.
                </Text>
                <View style={styles.group}>
                  {tadabburLanguages.map((item, idx) => {
                    const active = item.code === tadabburLanguage;
                    const isLast = idx === tadabburLanguages.length - 1;
                    return (
                      <TouchableOpacity
                        key={item.code}
                        testID={`settings-lang-option-${item.code}`}
                        style={[
                          styles.row,
                          isLast ? styles.rowLast : null,
                          active ? { backgroundColor: ENCORE.bgSurfaceHover } : null,
                        ]}
                        onPress={() => {
                          selectTadabburLanguage(item.code);
                          showToast(`Reading language set to ${item.englishName}`);
                          setSubView('main');
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { fontWeight: active ? '600' : '500' }]}>
                            {item.nativeName}
                          </Text>
                          <Text style={styles.updateSubText}>{item.englishName}</Text>
                        </View>
                        {active ? (
                          <Ionicons name="checkmark-circle" size={18} color={ENCORE.accentPrimary} />
                        ) : (
                          <Ionicons name="chevron-forward" size={15} color={ENCORE.textSubdued} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : (
              <>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{likedTracks.length}</Text>
                <Text style={styles.statLabel}>Liked</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{playlists.length}</Text>
                <Text style={styles.statLabel}>Playlists</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{downloads.length + offlineBooks.length}</Text>
                <Text style={styles.statLabel}>Offline</Text>
              </View>
            </View>

            <Text style={styles.sectionLabel}>Data &amp; Sync</Text>
            <View style={styles.group}>
              <TouchableOpacity style={styles.row} onPress={handleExport}>
                <Ionicons name="download-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Export Backup</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.row}
                onPress={() => setRestoreModalOpen(true)}
              >
                <Ionicons name="cloud-upload-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Import Backup</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-offline-storage-row"
                style={[styles.row, styles.rowLast]}
                disabled={clearingOffline}
                onPress={async () => {
                  if (clearingOffline) return;
                  setClearingOffline(true);
                  try {
                    const cleared = await offlineShield.clearOfflineMediaCache();
                    setOfflineBytes(0);
                    const msg = cleared > 0
                      ? `Cleared ${formatBytesCompact(cleared)} of offline files`
                      : 'Offline media cache is already clear';
                    setStatusMsg({ text: msg, tone: 'success' });
                    showToast(msg);
                  } finally {
                    setClearingOffline(false);
                  }
                }}
              >
                <Ionicons name="cloud-offline-outline" size={18} color={ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Offline Storage</Text>
                  <Text style={styles.updateSubText}>
                    Clears cached media only — saved bookmarks stay intact
                  </Text>
                </View>
                <Text style={styles.rowMeta}>
                  {clearingOffline ? 'Clearing…' : `${formatBytesCompact(offlineBytes)} · Clear`}
                </Text>
              </TouchableOpacity>
            </View>

            {statusMsg ? (
              <Text
                style={statusMsg.tone === 'error' ? styles.statusErrorText : styles.statusText}
                accessibilityRole={statusMsg.tone === 'error' ? 'alert' : undefined}
              >
                {statusMsg.text}
              </Text>
            ) : null}

            {Platform.OS === 'web' ? (
              <VaultBackupModal
                visible={restoreModalOpen}
                onClose={() => setRestoreModalOpen(false)}
                onToast={(msg) => {
                  setStatusMsg({ text: msg, tone: 'success' });
                  showToast(msg);
                }}
              />
            ) : (
              <RestoreBackupModal
                visible={restoreModalOpen}
                onClose={() => setRestoreModalOpen(false)}
                onRestored={() => setStatusMsg({ text: 'Library restored.', tone: 'success' })}
              />
            )}

            <Text style={styles.sectionLabel}>Appearance</Text>
            <View style={styles.group}>
              <TouchableOpacity
                testID="settings-comfort-view-row"
                accessibilityRole="switch"
                accessibilityState={{ checked: comfortView }}
                style={[styles.row, styles.rowLast]}
                onPress={() => {
                  const next = !comfortView;
                  setComfortView(next);
                  showToast(next ? 'Comfort View enabled' : 'Standard View restored');
                }}
              >
                <Ionicons name="reader-outline" size={18} color={comfortView ? ENCORE.textPrimary : ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Comfort View</Text>
                  <Text style={styles.updateSubText}>
                    Larger Arabic &amp; Urdu type, spacious cards &amp; 56px targets
                  </Text>
                </View>
                <Text style={[styles.rowMeta, comfortView ? { color: ENCORE.textPrimary, fontWeight: '700' } : null]}>
                  {comfortView ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionLabel}>Preferences</Text>
            <View style={styles.group}>
              <TouchableOpacity
                testID="settings-home-recs-row"
                accessibilityRole="switch"
                accessibilityState={{ checked: uiPrefs.showHomeRecommendations }}
                style={styles.row}
                onPress={() => {
                  const next = !uiPrefs.showHomeRecommendations;
                  setShowHomeRecommendations(next);
                  if (next && typeof window !== 'undefined') {
                    try {
                      window.sessionStorage?.removeItem('taffarus_home_hero_dismissed');
                      window.sessionStorage?.removeItem('taffarus_home_resume_dismissed');
                    } catch {
                      // ignore
                    }
                  }
                  showToast(next ? 'Home recommendations enabled' : 'Home recommendations hidden');
                }}
              >
                <Ionicons name="sparkles-outline" size={18} color={uiPrefs.showHomeRecommendations ? ENCORE.textPrimary : ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Home recommendations</Text>
                  <Text style={styles.updateSubText}>
                    Top recommendation strip &amp; continue where you left off
                  </Text>
                </View>
                <Text style={[styles.rowMeta, uiPrefs.showHomeRecommendations ? { color: ENCORE.textPrimary, fontWeight: '700' } : null]}>
                  {uiPrefs.showHomeRecommendations ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-mini-player-return-row"
                accessibilityRole="switch"
                accessibilityState={{ checked: uiPrefs.showMiniPlayerOnReturn }}
                style={styles.row}
                onPress={() => {
                  const next = !uiPrefs.showMiniPlayerOnReturn;
                  setShowMiniPlayerOnReturn(next);
                  showToast(next ? 'Mini-player will reopen on return' : 'Mini-player hidden on return');
                }}
              >
                <Ionicons name="play-circle-outline" size={18} color={uiPrefs.showMiniPlayerOnReturn ? ENCORE.textPrimary : ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Resume mini-player</Text>
                  <Text style={styles.updateSubText}>
                    Show the floating audio bar automatically when you return
                  </Text>
                </View>
                <Text style={[styles.rowMeta, uiPrefs.showMiniPlayerOnReturn ? { color: ENCORE.textPrimary, fontWeight: '700' } : null]}>
                  {uiPrefs.showMiniPlayerOnReturn ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-auto-download-row"
                accessibilityRole="switch"
                accessibilityState={{ checked: uiPrefs.autoDownloadOnRepeatVisit }}
                style={styles.row}
                onPress={() => {
                  const next = !uiPrefs.autoDownloadOnRepeatVisit;
                  setAutoDownloadOnRepeatVisit(next);
                  showToast(next ? 'Auto-download enabled' : 'Auto-download off');
                }}
              >
                <Ionicons name="cloud-download-outline" size={18} color={uiPrefs.autoDownloadOnRepeatVisit ? ENCORE.textPrimary : ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Auto-download</Text>
                  <Text style={styles.updateSubText}>
                    Silently save repeat-visited surahs &amp; books offline
                  </Text>
                </View>
                <Text style={[styles.rowMeta, uiPrefs.autoDownloadOnRepeatVisit ? { color: ENCORE.textPrimary, fontWeight: '700' } : null]}>
                  {uiPrefs.autoDownloadOnRepeatVisit ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-auto-pause-adhan-row"
                accessibilityRole="switch"
                accessibilityState={{ checked: autoPauseAdhan }}
                style={styles.row}
                onPress={() => {
                  const next = !autoPauseAdhan;
                  adhanAudioGuard.setEnabled(next);
                  setAutoPauseAdhan(next);
                  showToast(next ? 'Auto-pause on Adhan enabled' : 'Auto-pause on Adhan off');
                }}
              >
                <Ionicons name="volume-mute-outline" size={18} color={autoPauseAdhan ? ENCORE.textPrimary : ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>Auto-pause on Adhan</Text>
                  <Text style={styles.updateSubText}>
                    Smooth 6s fade-out when local Adhan begins
                  </Text>
                </View>
                <Text style={[styles.rowMeta, autoPauseAdhan ? { color: ENCORE.textPrimary, fontWeight: '700' } : null]}>
                  {autoPauseAdhan ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-reading-language-row"
                style={styles.row}
                onPress={() => setSubView('reading_language')}
              >
                <Ionicons name="globe-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Reading language</Text>
                <Text style={styles.rowMeta}>{tadabburLanguageMeta.nativeName}</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              <TouchableOpacity
                testID="settings-notifications-row"
                style={styles.row}
                onPress={() => setSubView('notifications')}
              >
                <Ionicons name="notifications-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Notifications</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.row}
                onPress={() => setSubView('feed_preferences')}
              >
                <Ionicons name="options-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Feed preferences</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              {showDevTools ? (
                <TouchableOpacity style={styles.row} onPress={handleRefreshCatalog}>
                  <Ionicons name="sync-outline" size={18} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>
                    {refreshing ? 'Syncing…' : 'Sync catalog'}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={[styles.row, styles.rowLast]}
                onPress={handleCheckUpdate}
                disabled={isUpdateBusy}
              >
                <Ionicons name="arrow-up-circle-outline" size={18} color={ENCORE.textSecondary} />
                <View style={styles.updateTextCol}>
                  <Text style={styles.rowTitle}>App updates</Text>
                  <Text
                    style={[
                      styles.updateSubText,
                      updateSnap.status === 'error' && { color: ENCORE.stateDanger },
                    ]}
                  >
                    {PLATFORM_LABELS[updateSnap.platform]} ·{' '}
                    {applyingUpdate && updateSnap.status !== 'applying' && updateSnap.status !== 'downloading'
                      ? 'Applying update…'
                      : updateSnap.message}
                  </Text>
                  {showUpdateProgress ? (
                    <View
                      style={styles.progressTrack}
                      accessibilityRole="progressbar"
                      accessibilityValue={{ min: 0, max: 100, now: Math.round(effectiveProgressPct) }}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${effectiveProgressPct}%` },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
                <Text style={styles.rowMeta}>
                  {updateSnap.status === 'checking'
                    ? 'Checking…'
                    : showUpdateProgress
                    ? `${Math.round(effectiveProgressPct)}%`
                    : 'Check'}
                </Text>
              </TouchableOpacity>
            </View>

            {updateSnap.readyToApply || showDevTools ? (
              <View style={styles.updateActionsRow}>
                {updateSnap.readyToApply ? (
                  <TouchableOpacity
                    style={[styles.updatePrimaryBtn, isUpdateBusy && { opacity: 0.7 }]}
                    onPress={handleApplyOrForceSync}
                    disabled={isUpdateBusy}
                  >
                    <Ionicons name="refresh-circle-outline" size={16} color={ENCORE.accentOnPrimary} />
                    <Text style={styles.updatePrimaryBtnText}>
                      {isUpdateBusy
                        ? `Applying… ${Math.round(effectiveProgressPct)}%`
                        : updateSnap.status === 'native_available'
                        ? `Install v${(updateSnap.latestVersion || '').replace(/^v/i, '')}`
                        : 'Restart & apply update'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.updateSecondaryBtn,
                      isUpdateBusy && { opacity: 0.7 },
                    ]}
                    onPress={handleApplyOrForceSync}
                    disabled={isUpdateBusy}
                  >
                    <Ionicons name="cloud-download-outline" size={15} color={ENCORE.textPrimary} />
                    <Text style={styles.updateSecondaryBtnText}>
                      {isUpdateBusy ? `Syncing… ${Math.round(effectiveProgressPct)}%` : 'Force sync latest build'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}

            <Text style={styles.sectionLabel}>More</Text>
            <View style={styles.group}>
              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  closeSettings();
                  if (
                    Platform.OS === 'web' &&
                    typeof window !== 'undefined' &&
                    window.location.hostname.toLowerCase() === 'taffarus.com'
                  ) {
                    window.location.href = 'https://creator.taffarus.com/dashboard';
                  } else {
                    onNavigate?.('/creators/dashboard');
                  }
                }}
              >
                <Ionicons name="mic-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Taffarus for Creators</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  closeSettings();
                  openReportModal(null);
                }}
              >
                <Ionicons name="flag-outline" size={18} color={ENCORE.textSecondary} />
                <Text style={styles.rowTitle}>Report an issue</Text>
                <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
              </TouchableOpacity>

              {(
                [
                  ...(!isAppRunningInstalled()
                    ? [{ label: 'Download native app', path: '/download', icon: 'laptop-outline' as const }]
                    : []),
                  { label: 'About', path: '/about', icon: 'information-circle-outline' as const },
                  { label: 'Privacy', path: '/privacy', icon: 'shield-checkmark-outline' as const },
                  { label: 'Terms & copyright', path: '/terms', icon: 'document-text-outline' as const },
                  { label: 'Contact', path: '/contact', icon: 'mail-outline' as const },
                ] as const
              ).map((item, idx, arr) => (
                <TouchableOpacity
                  key={item.path}
                  style={[styles.row, idx === arr.length - 1 && styles.rowLast]}
                  onPress={() => navigateItem(item.path)}
                >
                  <Ionicons name={item.icon} size={18} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>{item.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={ENCORE.textSubdued} />
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.footerText}>Taffarus · ZainAxes</Text>
              </>
            )}
          </ScrollView>
    </View>
  );

  if (asPage) {
    return (
      <View style={styles.pageRoot}>
        {settingsContent}
      </View>
    );
  }

  return (
    <Modal
      visible={settingsOpen}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <Pressable
        style={[styles.backdrop, isMobile && styles.backdropMobile]}
        onPress={isMobile ? undefined : handleClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={isMobile ? { flex: 1, width: '100%' } : { width: '100%', alignItems: 'center' }}>
          {settingsContent}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: ENCORE.bgOverlay,
    justifyContent: 'center',
    padding: 16,
  },
  backdropMobile: {
    padding: 0,
    justifyContent: 'flex-start',
    backgroundColor: ENCORE.bgBase,
  },
  card: {
    backgroundColor: ENCORE.bgBase,
    borderRadius: 12,
    maxWidth: 460,
    maxHeight: '88%',
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  cardMobile: {
    flex: 1,
    maxWidth: '100%',
    maxHeight: '100%',
    width: '100%',
    height: '100%',
    borderRadius: 0,
    borderWidth: 0,
  },
  pageRoot: {
    flex: 1,
    width: '100%',
    minHeight: '100%',
    backgroundColor: ENCORE.bgCanvas,
    alignItems: 'stretch',
  },
  cardPage: {
    backgroundColor: ENCORE.bgCanvas,
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch',
    borderRadius: 0,
    borderWidth: 0,
  },
  headerRowPage: {
    backgroundColor: 'transparent',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
    paddingHorizontal: 32,
    paddingVertical: 20,
    width: '100%',
  },
  scrollBodyPage: {
    paddingHorizontal: 32,
    paddingTop: 12,
    paddingBottom: 112,
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: ENCORE.bgEditorial,
    borderBottomWidth: 1,
    borderBottomColor: ENCORE.borderSubtle,
    zIndex: Z_INDEX.STICKY_HEADER,
  },
  headerRowMobile: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...(Platform.OS === 'web'
      ? ({ paddingTop: 'max(12px, env(safe-area-inset-top))' } as any)
      : {}),
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  scrollBodyMobile: {
    paddingHorizontal: 16,
    paddingBottom: 44,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 30,
    height: 30,
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 9999,
    backgroundColor: ENCORE.bgSurfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnMobile: {
    width: 40,
    height: 40,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'transparent',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
    borderRadius: 0,
    paddingVertical: 18,
    marginBottom: 20,
  },
  statBox: {
    flex: 1,
    alignItems: 'flex-start',
  },
  statVal: {
    color: ENCORE.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    ...TABULAR_NUMS_STYLE,
  },
  statLabel: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  sectionLabel: {
    color: ENCORE.textSubdued,
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 20,
    marginBottom: 6,
  },
  group: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    overflow: 'visible',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 15,
    paddingHorizontal: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ENCORE.borderSubtle,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowTitle: {
    flex: 1,
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  rowMeta: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    ...TABULAR_NUMS_STYLE,
  },
  updateTextCol: {
    flex: 1,
    gap: 2,
  },
  updateSubText: {
    color: ENCORE.textSecondary,
    fontSize: 12,
  },
  progressTrack: {
    height: 4,
    borderRadius: 9999,
    backgroundColor: ENCORE.borderSubtle,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: 4,
    borderRadius: 9999,
    backgroundColor: ENCORE.accentPrimary,
  },
  updateActionsRow: {
    marginTop: -4,
    marginBottom: 12,
  },
  updatePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  updatePrimaryBtnText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  updateSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ENCORE.bgCharcoal,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  updateSecondaryBtnText: {
    color: ENCORE.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  importBox: {
    backgroundColor: ENCORE.bgCharcoal,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  importInput: {
    color: ENCORE.textPrimary,
    backgroundColor: ENCORE.bgBase,
    borderRadius: 8,
    padding: 12,
    minHeight: 84,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  restoreBtn: {
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 9999,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 12,
  },
  restoreBtnText: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
  statusText: {
    color: ENCORE.stateSuccess,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  statusErrorText: {
    color: ENCORE.stateDanger,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  footerText: {
    color: ENCORE.textSubdued,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
});
