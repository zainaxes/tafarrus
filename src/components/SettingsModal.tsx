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
  TextInput,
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
import { LawaihPlatform, getApiOrigin } from '../platform/detect';
import { creatorSupabase } from '../services/creatorService';
import { purgeUserSessionState } from '../utils/sessionPurge';
import { useBlockedCreators } from '../features/moderation/BlockedCreatorsStore';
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
  const { blockedCreators, unblockCreator } = useBlockedCreators();
  const [subView, setSubView] = useState<
    'main' | 'feed_preferences' | 'reading_language' | 'notifications' | 'blocked_creators' | 'delete_account'
  >('main');
  const [prefLanguages, setPrefLanguages] = useState<string[]>(() => onboarding.languages || ['Arabic', 'Urdu', 'English']);
  const [prefIntents, setPrefIntents] = useState<string[]>(() => onboarding.intents || ['Quran Tilawat', 'Bayans', 'Naats']);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const showDevTools =
    process.env.NODE_ENV === 'development' ||
    (Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');

  const handleClose = () => {
    setSubView('main');
    setDeleteConfirmText('');
    setDeleteAccountError(null);
    closeSettings();
    onAfterClose?.();
  };

  useEffect(() => {
    if (!settingsOpen && !asPage) return;
    let active = true;
    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const sess = data?.session || null;
        setSessionEmail(sess?.user?.email || null);
        setSessionToken(sess?.access_token || null);
      })
      .catch(() => {
        if (!active) return;
        setSessionEmail(null);
        setSessionToken(null);
      });
    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_event, sess) => {
      if (!active) return;
      setSessionEmail(sess?.user?.email || null);
      setSessionToken(sess?.access_token || null);
    });
    return () => {
      active = false;
      authSub?.subscription?.unsubscribe();
    };
  }, [settingsOpen, asPage]);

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

  const handleDeleteAccount = async () => {
    if (deletingAccount) return;
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteAccountError('Type DELETE in all caps to confirm permanent deletion.');
      return;
    }
    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      const { data } = await creatorSupabase.auth.getSession().catch(() => ({ data: { session: null } }));
      const token = data?.session?.access_token || sessionToken;
      if (!token) {
        setDeleteAccountError('Your session has expired. Please sign in again to delete your account.');
        return;
      }
      const apiBase = getApiOrigin() || '';
      const res = await fetch(`${apiBase}/api/v1/account`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const msg = body?.error || `Account deletion failed (${res.status}). Please try again or email contact@taffarus.com.`;
        setDeleteAccountError(msg);
        return;
      }
      await vaultStore.clearAllLocalForReset().catch(() => {});
      await purgeUserSessionState({ reason: 'sign_out' }).catch(() => {});
      await creatorSupabase.auth.signOut().catch(() => {});
      setSessionEmail(null);
      setSessionToken(null);
      setDeleteConfirmText('');
      setSubView('main');
      showToast('Account permanently deleted');
      closeSettings();
      onAfterClose?.();
      onNavigate?.('/');
    } catch (e: any) {
      setDeleteAccountError(
        e?.message || 'Could not reach the server. Please check your connection and try again.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const settingsContent = (
    <View style={[styles.card, (isMobile || asPage) && styles.cardMobile, asPage && styles.cardPage]}>
      <View style={[styles.headerRow, (isMobile || asPage) && styles.headerRowMobile, asPage && styles.headerRowPage]}>
        <View style={styles.brandRow}>
          {subView !== 'main' ? (
            <TouchableOpacity
              onPress={() => setSubView('main')}
              style={styles.iconActionBtn}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Back to Settings"
            >
              <Ionicons name="arrow-back" size={20} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          ) : asPage ? (
            <TouchableOpacity
              onPress={handleClose}
              style={styles.iconActionBtn}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={20} color={LAWAIH_TOKENS.textPrimary} />
            </TouchableOpacity>
          ) : null}
          <Text style={styles.title}>
            {subView === 'feed_preferences'
              ? 'Feed preferences'
              : subView === 'reading_language'
              ? 'Reading language'
              : subView === 'notifications'
              ? 'Notifications'
              : subView === 'blocked_creators'
              ? 'Blocked creators'
              : subView === 'delete_account'
              ? 'Delete account'
              : 'Settings'}
          </Text>
        </View>
        {!asPage ? (
          <TouchableOpacity
            onPress={handleClose}
            style={styles.iconActionBtn}
            hitSlop={10}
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
                            borderWidth: 0,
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
                            borderWidth: 0,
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
              <View style={styles.list}>
                {tadabburLanguages.map((item) => {
                  const active = item.code === tadabburLanguage;
                  return (
                    <TouchableOpacity
                      key={item.code}
                      testID={`settings-lang-option-${item.code}`}
                      style={styles.row}
                      onPress={() => {
                        selectTadabburLanguage(item.code);
                        showToast(`Reading language set to ${item.englishName}`);
                        setSubView('main');
                      }}
                    >
                      <Ionicons
                        name="globe-outline"
                        size={19}
                        color={active ? ENCORE.textPrimary : ENCORE.textSecondary}
                      />
                      <Text
                        style={[
                          styles.rowTitle,
                          { fontWeight: active ? '600' : '400' },
                        ]}
                      >
                        {item.nativeName}
                      </Text>
                      {active ? (
                        <Ionicons name="checkmark" size={18} color={ENCORE.textPrimary} />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : subView === 'blocked_creators' ? (
              <View style={styles.list}>
                <Text style={styles.subViewLead}>
                  Blocked creators are hidden from your Home feed, Lamhat clips, search results, and playback queues on this device{sessionEmail ? ' and synced to your account' : ''}.
                </Text>
                {blockedCreators.length === 0 ? (
                  <View style={styles.emptyBlockBox}>
                    <Ionicons name="ban-outline" size={24} color={ENCORE.textSubdued} />
                    <Text style={styles.emptyBlockTitle}>No blocked creators</Text>
                    <Text style={styles.emptyBlockBody}>
                      Use the menu on any track, clip, or reciter profile to block a creator.
                    </Text>
                  </View>
                ) : (
                  blockedCreators.map((entry) => (
                    <View key={entry.id} style={styles.blockedRow} testID={`blocked-creator-row-${entry.id}`}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.blockedName} numberOfLines={1}>
                          {entry.displayName}
                        </Text>
                        <Text style={styles.blockedMeta} numberOfLines={1}>
                          {entry.reason ? entry.reason : entry.id}
                        </Text>
                      </View>
                      <TouchableOpacity
                        testID={`unblock-creator-btn-${entry.id}`}
                        style={styles.unblockBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Unblock ${entry.displayName}`}
                        onPress={async () => {
                          await unblockCreator(entry.id);
                          showToast(`Unblocked ${entry.displayName}`);
                        }}
                      >
                        <Text style={styles.unblockBtnText}>Unblock</Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>
            ) : subView === 'delete_account' ? (
              <View style={{ gap: 14 }}>
                <View style={styles.dangerCallout}>
                  <Text style={styles.dangerTitle}>Permanent action</Text>
                  <Text style={styles.dangerBody}>
                    Deleting <Text style={{ color: ENCORE.textPrimary, fontWeight: '600' }}>{sessionEmail || 'your account'}</Text> permanently removes:
                  </Text>
                  <Text style={styles.dangerBullet}>• Your sign-in identity and profile details</Text>
                  <Text style={styles.dangerBullet}>• Synced vault bookmarks, likes, playlists, history, and notifications</Text>
                  <Text style={styles.dangerBullet}>• Your blocked creators list</Text>
                  <Text style={styles.dangerBullet}>• Any tracks, books, or avatars uploaded by this account</Text>
                  <Text style={styles.dangerNote}>
                    The shared public library catalog is never affected. Local data on this device will also be wiped immediately.
                  </Text>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={styles.sectionLabel}>Type DELETE to confirm</Text>
                  <TextInput
                    testID="settings-delete-confirm-input"
                    value={deleteConfirmText}
                    onChangeText={(val) => {
                      setDeleteConfirmText(val);
                      if (deleteAccountError) setDeleteAccountError(null);
                    }}
                    placeholder="DELETE"
                    placeholderTextColor={ENCORE.textSubdued}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    editable={!deletingAccount}
                    style={styles.dangerInput}
                    accessibilityLabel="Type DELETE to confirm account deletion"
                  />
                </View>

                {deleteAccountError ? (
                  <Text style={styles.statusErrorText} accessibilityRole="alert">
                    {deleteAccountError}
                  </Text>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <TouchableOpacity
                    style={[styles.updateSecondaryBtn, { flex: 1, minHeight: 44 }]}
                    disabled={deletingAccount}
                    onPress={() => {
                      setDeleteConfirmText('');
                      setDeleteAccountError(null);
                      setSubView('main');
                    }}
                  >
                    <Text style={styles.updateSecondaryBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="settings-delete-confirm-btn"
                    style={[
                      styles.dangerBtn,
                      { flex: 1, minHeight: 44 },
                      (deleteConfirmText.trim() !== 'DELETE' || deletingAccount) && { opacity: 0.45 },
                    ]}
                    disabled={deleteConfirmText.trim() !== 'DELETE' || deletingAccount}
                    onPress={handleDeleteAccount}
                    accessibilityRole="button"
                    accessibilityLabel="Delete account permanently"
                  >
                    <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.dangerBtnText}>
                      {deletingAccount ? 'Deleting…' : 'Delete account'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.list}>
                <TouchableOpacity
                  testID="settings-reading-language-row"
                  style={styles.row}
                  onPress={() => setSubView('reading_language')}
                >
                  <Ionicons name="globe-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Reading language</Text>
                  <Text style={styles.rowMeta}>{tadabburLanguageMeta.nativeName}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="settings-notifications-row"
                  style={styles.row}
                  onPress={() => setSubView('notifications')}
                >
                  <Ionicons name="notifications-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Notifications</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.row}
                  onPress={() => setSubView('feed_preferences')}
                >
                  <Ionicons name="options-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Feed preferences</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="settings-comfort-view-row"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: comfortView }}
                  style={styles.row}
                  onPress={() => {
                    const next = !comfortView;
                    setComfortView(next);
                    showToast(next ? 'Comfort View enabled' : 'Standard View restored');
                  }}
                >
                  <Ionicons
                    name="reader-outline"
                    size={19}
                    color={comfortView ? ENCORE.textPrimary : ENCORE.textSecondary}
                  />
                  <Text style={styles.rowTitle}>Comfort View</Text>
                  <Text style={[styles.rowMeta, comfortView && styles.rowMetaActive]}>
                    {comfortView ? 'On' : 'Off'}
                  </Text>
                </TouchableOpacity>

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
                  <Ionicons
                    name="sparkles-outline"
                    size={19}
                    color={uiPrefs.showHomeRecommendations ? ENCORE.textPrimary : ENCORE.textSecondary}
                  />
                  <Text style={styles.rowTitle}>Home recommendations</Text>
                  <Text style={[styles.rowMeta, uiPrefs.showHomeRecommendations && styles.rowMetaActive]}>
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
                  <Ionicons
                    name="play-circle-outline"
                    size={19}
                    color={uiPrefs.showMiniPlayerOnReturn ? ENCORE.textPrimary : ENCORE.textSecondary}
                  />
                  <Text style={styles.rowTitle}>Resume mini-player</Text>
                  <Text style={[styles.rowMeta, uiPrefs.showMiniPlayerOnReturn && styles.rowMetaActive]}>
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
                  <Ionicons
                    name="cloud-download-outline"
                    size={19}
                    color={uiPrefs.autoDownloadOnRepeatVisit ? ENCORE.textPrimary : ENCORE.textSecondary}
                  />
                  <Text style={styles.rowTitle}>Auto-download</Text>
                  <Text style={[styles.rowMeta, uiPrefs.autoDownloadOnRepeatVisit && styles.rowMetaActive]}>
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
                  <Ionicons
                    name="volume-mute-outline"
                    size={19}
                    color={autoPauseAdhan ? ENCORE.textPrimary : ENCORE.textSecondary}
                  />
                  <Text style={styles.rowTitle}>Auto-pause on Adhan</Text>
                  <Text style={[styles.rowMeta, autoPauseAdhan && styles.rowMetaActive]}>
                    {autoPauseAdhan ? 'On' : 'Off'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.row} onPress={handleExport}>
                  <Ionicons name="download-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Export backup</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.row}
                  onPress={() => setRestoreModalOpen(true)}
                >
                  <Ionicons name="cloud-upload-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Import backup</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="settings-offline-storage-row"
                  style={styles.row}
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
                  <Ionicons name="cloud-offline-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Offline storage</Text>
                  {clearingOffline || offlineBytes > 0 ? (
                    <Text style={styles.rowMeta}>
                      {clearingOffline ? 'Clearing…' : formatBytesCompact(offlineBytes)}
                    </Text>
                  ) : null}
                </TouchableOpacity>

                {showDevTools ? (
                  <TouchableOpacity style={styles.row} onPress={handleRefreshCatalog}>
                    <Ionicons name="sync-outline" size={19} color={ENCORE.textSecondary} />
                    <Text style={styles.rowTitle}>
                      {refreshing ? 'Syncing…' : 'Sync catalog'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={styles.row}
                  onPress={updateSnap.readyToApply ? handleApplyOrForceSync : handleCheckUpdate}
                  disabled={isUpdateBusy}
                >
                  <Ionicons name="arrow-up-circle-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>App updates</Text>
                  {updateSnap.status === 'checking' || showUpdateProgress || updateSnap.readyToApply ? (
                    <Text style={styles.rowMeta}>
                      {updateSnap.status === 'checking'
                        ? 'Checking…'
                        : showUpdateProgress
                        ? `${Math.round(effectiveProgressPct)}%`
                        : 'Update'}
                    </Text>
                  ) : null}
                </TouchableOpacity>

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
                  <Ionicons name="mic-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Taffarus for Creators</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="settings-blocked-creators-row"
                  style={styles.row}
                  onPress={() => setSubView('blocked_creators')}
                >
                  <Ionicons name="ban-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Blocked creators</Text>
                  {blockedCreators.length > 0 ? (
                    <Text style={styles.rowMeta}>{blockedCreators.length}</Text>
                  ) : null}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.row}
                  onPress={() => {
                    closeSettings();
                    openReportModal(null);
                  }}
                >
                  <Ionicons name="flag-outline" size={19} color={ENCORE.textSecondary} />
                  <Text style={styles.rowTitle}>Report an issue</Text>
                </TouchableOpacity>

                {(
                  [
                    ...(!isAppRunningInstalled()
                      ? [{ label: 'Download app', path: '/download', icon: 'laptop-outline' as const }]
                      : []),
                    { label: 'About', path: '/about', icon: 'information-circle-outline' as const },
                    { label: 'Privacy', path: '/privacy', icon: 'shield-checkmark-outline' as const },
                    { label: 'Terms', path: '/terms', icon: 'document-text-outline' as const },
                    { label: 'Contact', path: '/contact', icon: 'mail-outline' as const },
                  ] as const
                ).map((item) => (
                  <TouchableOpacity
                    key={item.path}
                    style={styles.row}
                    onPress={() => navigateItem(item.path)}
                  >
                    <Ionicons name={item.icon} size={19} color={ENCORE.textSecondary} />
                    <Text style={styles.rowTitle}>{item.label}</Text>
                  </TouchableOpacity>
                ))}

                {sessionEmail ? (
                  <View style={styles.dangerSection}>
                    <Text style={[styles.sectionLabel, { color: ENCORE.stateDanger, marginTop: 4 }]}>
                      Danger zone
                    </Text>
                    <TouchableOpacity
                      testID="settings-delete-account-row"
                      style={styles.row}
                      onPress={() => {
                        setDeleteConfirmText('');
                        setDeleteAccountError(null);
                        setSubView('delete_account');
                      }}
                    >
                      <Ionicons name="trash-outline" size={19} color={ENCORE.stateDanger} />
                      <Text style={[styles.rowTitle, { color: ENCORE.stateDanger, fontWeight: '500' }]}>
                        Delete account
                      </Text>
                      <Ionicons name="chevron-forward" size={16} color={ENCORE.stateDanger} />
                    </TouchableOpacity>
                  </View>
                ) : null}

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
              </View>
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
    borderRadius: 0,
    maxWidth: 480,
    maxHeight: '88%',
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 0,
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
    backgroundColor: ENCORE.bgBase,
    alignItems: 'stretch',
  },
  cardPage: {
    backgroundColor: ENCORE.bgBase,
    flex: 1,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderRadius: 0,
    borderWidth: 0,
  },
  headerRowPage: {
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    width: '100%',
  },
  scrollBodyPage: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 112,
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
    zIndex: Z_INDEX.STICKY_HEADER,
  },
  headerRowMobile: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
  },
  scrollBodyMobile: {
    paddingHorizontal: 16,
    paddingBottom: 56,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  title: {
    color: ENCORE.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  sectionLabel: {
    color: ENCORE.textSubdued,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 14,
    marginBottom: 8,
  },
  list: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 50,
    paddingVertical: 13,
    paddingHorizontal: 4,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
  },
  rowTitle: {
    flex: 1,
    color: ENCORE.textPrimary,
    fontSize: 15,
    fontWeight: '400',
    letterSpacing: -0.1,
  },
  rowMeta: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '400',
    ...TABULAR_NUMS_STYLE,
  },
  rowMetaActive: {
    color: ENCORE.textPrimary,
    fontWeight: '500',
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
    borderWidth: 0,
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
  subViewLead: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  emptyBlockBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 16,
    backgroundColor: ENCORE.bgCharcoal,
    borderRadius: 12,
  },
  emptyBlockTitle: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyBlockBody: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: LAWAIH_TOKENS.borderSubtle,
  },
  blockedName: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  blockedMeta: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  unblockBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: ENCORE.bgCharcoal,
  },
  unblockBtnText: {
    color: ENCORE.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  dangerSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(239, 68, 68, 0.28)',
  },
  dangerCallout: {
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.32)',
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  dangerTitle: {
    color: ENCORE.stateDanger,
    fontSize: 14,
    fontWeight: '700',
  },
  dangerBody: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  dangerBullet: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  dangerNote: {
    color: ENCORE.textSubdued,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  dangerInput: {
    color: ENCORE.textPrimary,
    backgroundColor: ENCORE.bgCharcoal,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ENCORE.stateDanger,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  dangerBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});
