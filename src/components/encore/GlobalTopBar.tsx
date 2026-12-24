import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform } from 'react-native';
import { DecorativeIonicons as Ionicons } from '../DecorativeIonicons';
import { ENCORE, Z_INDEX } from '../../constants/encoreTheme';
import { getPlatform, isTauriDesktop } from '../../platform/detect';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import { ThemeToggle } from './ThemeToggle';
import { DaroodPillAndPanel } from '../../features/darood/DaroodPillAndPanel';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
const GlobalNotificationBell = lazyWithRetry(() =>
  import('../../features/notifications/GlobalNotificationBell').then((m) => ({
    default: m.GlobalNotificationBell,
  }))
);
import { SolarIcon } from '../icons/SolarIcons';
import { buildCreatorHref } from '../../services/creatorService';
import { useComfortMode } from '../../features/comfort/ComfortModeProvider';

const LAWAIH_MARK_NATIVE = require('../../assets/images/lawaih-logo.png');

import { shellLabel } from '../../modules/tadabbur/language/shellLabels';
import type { TadabburLanguageCode } from '../../modules/tadabbur/language/tadabburLanguageRegistry';
import { FEATURE_FLAGS } from '../../config/featureFlags';

interface GlobalTopBarProps {
  language?: TadabburLanguageCode;
  rtl?: boolean;
  searchQuery: string;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoHome: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onSearchChange: (q: string) => void;
  onOpenBrowse: () => void;
  onOpenSettings: () => void;
  onOpenLawaihPlus?: () => void;
  onNavigate?: (path: string) => void;
  onInstallApp: () => void;
  isInstalled?: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  profileMenuOpen?: boolean;
  onToggleProfileMenu?: () => void;
  onClosePopover?: () => void;
  isSignedIn?: boolean;
  userEmail?: string | null;
  onOpenAuth?: (mode: 'signin' | 'signup') => void;
  onSignOut?: () => void;
}

export interface ProfileDropdownButtonProps {
  isProfileOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  isSignedIn?: boolean;
  userEmail?: string | null;
  onNavigate?: (path: string) => void;
  onOpenSettings: () => void;
  onOpenLawaihPlus?: () => void;
  onOpenAuth?: (mode: 'signin' | 'signup') => void;
  onSignOut?: () => void;
  compact?: boolean;
}

export const LawaihMarkSvg: React.FC<{ size?: number }> = ({ size = 36 }) => {
  if (Platform.OS === 'web') {
    return (
      <img
        src="/logo-mark.png"
        alt="Taffarus"
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          display: 'block',
          userSelect: 'none',
          pointerEvents: 'none',
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <Image
      source={LAWAIH_MARK_NATIVE}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityLabel="Taffarus"
    />
  );
};

export const ProfileDropdownButton: React.FC<ProfileDropdownButtonProps> = ({
  isProfileOpen,
  onToggle,
  onClose,
  isSignedIn = false,
  userEmail = null,
  onNavigate,
  onOpenSettings,
  onOpenLawaihPlus,
  onOpenAuth,
  onSignOut,
  compact = false,
}) => {
  const { comfortView, toggleComfortView } = useComfortMode();
  if (Platform.OS !== 'web') return null;

  return (
    <div data-lawaih-popover-root="profile" style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        aria-label="Account"
        title="Account"
        data-tooltip="Account"
        data-tooltip-align="right"
        aria-haspopup="menu"
        aria-expanded={isProfileOpen}
        onClick={onToggle}
        className="encore-home-btn lawaih-tooltip"
        style={{
          width: compact ? 44 : 36,
          height: compact ? 44 : 36,
          borderRadius: '50%',
          backgroundColor: isProfileOpen ? ENCORE.bgCharcoal : ENCORE.bgElevated,
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          color: isProfileOpen ? ENCORE.textPrimary : ENCORE.textSecondary,
          transition: `background-color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
        }}
      >
        <Ionicons name="person-circle-outline" size={20} color="currentColor" aria-hidden={true} />
      </button>

      {isProfileOpen ? (
        <div
          role="menu"
          aria-label="Account menu"
          data-testid="profile-dropdown-menu"
          style={{
            position: 'absolute',
            top: 44,
            right: 0,
            width: 248,
            backgroundColor: ENCORE.bgCharcoal,
            borderRadius: ENCORE.radiusCard,
            padding: 4,
            boxShadow: ENCORE.shadowLg,
            border: `1px solid ${ENCORE.borderSubtle}`,
            zIndex: Z_INDEX.POPOVER_MENU,
          }}
        >
          {isSignedIn && userEmail ? (
            <div
              style={{
                padding: '8px 12px',
                borderBottom: 'none',
                marginBottom: 4,
                fontSize: 12,
                color: ENCORE.textSecondary,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {userEmail}
            </div>
          ) : null}

          {/* Prominent Relocated Upload Entry */}
          <button
            type="button"
            role="menuitem"
            data-testid="profile-menu-upload"
            onClick={() => {
              onClose();
              onNavigate?.('/upload');
            }}
            className="encore-sidebar-row"
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 6,
              border: 'none',
              background: ENCORE.bgSurface,
              color: ENCORE.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              textAlign: 'left',
              cursor: 'pointer',
              marginBottom: 4,
            }}
          >
            <Ionicons name="cloud-upload-outline" size={17} color={ENCORE.textPrimary} aria-hidden={true} />
            <div style={{ fontSize: 13, fontWeight: 600 }}>Upload</div>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="profile-menu-creator-studio"
            onClick={() => {
              onClose();
              onNavigate?.(buildCreatorHref('/dashboard'));
            }}
            className="encore-sidebar-row"
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 4,
              border: 'none',
              background: 'transparent',
              color: ENCORE.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <Ionicons name="analytics-outline" size={17} color={ENCORE.textPrimary} aria-hidden={true} />
            <div style={{ fontSize: 13, fontWeight: 600 }}>Creator Studio</div>
          </button>

          {!isSignedIn ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  if (onOpenAuth) onOpenAuth('signin');
                  else onNavigate?.('/login');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="log-in-outline" size={17} color={ENCORE.textPrimary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Sign in</div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  if (onOpenAuth) onOpenAuth('signup');
                  else onNavigate?.('/login');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-add-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Create account</div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onNavigate?.('/profile');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-circle-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Profile</div>
              </button>

              <div style={{ height: 8 }} />

              <button
                type="button"
                role="menuitem"
                data-testid="profile-menu-collections"
                onClick={() => {
                  onClose();
                  onNavigate?.('/saved');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="heart-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Collections &amp; Saved</div>
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={comfortView}
                data-testid="profile-menu-comfort-view"
                onClick={() => {
                  onClose();
                  toggleComfortView();
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="reader-outline" size={17} color={comfortView ? ENCORE.textPrimary : ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>Comfort View</div>
                <span style={{ fontSize: 11, color: comfortView ? ENCORE.textPrimary : ENCORE.textSecondary, fontWeight: comfortView ? 700 : 400 }}>
                  {comfortView ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="settings-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Settings</div>
              </button>

              {FEATURE_FLAGS.enableTaffarusPlus && onOpenLawaihPlus ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onOpenLawaihPlus();
                  }}
                  className="encore-sidebar-row"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: ENCORE.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="sparkles-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Taffarus Plus</div>
                    <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>Coming soon</div>
                  </div>
                </button>
              ) : null}
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onNavigate?.('/profile');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-circle-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Profile</div>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="profile-menu-collections"
                onClick={() => {
                  onClose();
                  onNavigate?.('/saved');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="heart-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Collections &amp; Saved</div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onNavigate?.('/recap');
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="bar-chart-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Reflection recap</div>
              </button>

              {FEATURE_FLAGS.enableTaffarusPlus && onOpenLawaihPlus ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onOpenLawaihPlus();
                  }}
                  className="encore-sidebar-row"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: ENCORE.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="sparkles-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Taffarus Plus</div>
                    <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>Coming soon</div>
                  </div>
                </button>
              ) : null}

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={comfortView}
                data-testid="profile-menu-comfort-view"
                onClick={() => {
                  onClose();
                  toggleComfortView();
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="reader-outline" size={17} color={comfortView ? ENCORE.textPrimary : ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>Comfort View</div>
                <span style={{ fontSize: 11, color: comfortView ? ENCORE.textPrimary : ENCORE.textSecondary, fontWeight: comfortView ? 700 : 400 }}>
                  {comfortView ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="encore-sidebar-row"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="settings-outline" size={17} color={ENCORE.textSecondary} aria-hidden={true} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Settings</div>
              </button>

              {onSignOut ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="encore-sidebar-row"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: ENCORE.stateDanger,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="log-out-outline" size={17} color={ENCORE.stateDanger} aria-hidden={true} />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Sign out</div>
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};

export const GlobalTopBar: React.FC<GlobalTopBarProps> = ({
  language = 'en',
  rtl = false,
  searchQuery,
  canGoBack,
  canGoForward,
  onGoHome,
  onGoBack,
  onGoForward,
  onSearchChange,
  onOpenBrowse,
  onOpenSettings,
  onOpenLawaihPlus,
  onNavigate,
  onInstallApp,
  isInstalled = false,
  searchInputRef,
  profileMenuOpen,
  onToggleProfileMenu,
  onClosePopover,
  isSignedIn = false,
  userEmail = null,
  onOpenAuth,
  onSignOut,
}) => {
  const [localProfileMenuOpen, setLocalProfileMenuOpen] = useState(false);
  const isProfileOpen = profileMenuOpen ?? localProfileMenuOpen;
  const toggleProfileMenu = () => {
    if (onToggleProfileMenu) {
      onToggleProfileMenu();
    } else {
      setLocalProfileMenuOpen((v) => !v);
    }
  };
  const closeProfileMenu = () => {
    if (onClosePopover) {
      onClosePopover();
    } else {
      setLocalProfileMenuOpen(false);
    }
  };

  const voice = useVoiceSearch((transcript) => {
    onSearchChange(transcript);
    onNavigate?.(`/search?q=${encodeURIComponent(transcript)}`);
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname === '/search' && params.get('voice') === '1') {
      voice.startVoiceSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const localRef = useRef<HTMLInputElement | null>(null);
  const inputRef = searchInputRef || localRef;
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        return;
      }
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputRef]);

  if (Platform.OS !== 'web') return null;

  const isMacDesktop = isTauriDesktop() && getPlatform() === 'macos';

  return (
    <header
      data-testid="global-top-bar"
      data-tauri-drag-region={isTauriDesktop() ? '' : undefined}
      style={{
        minHeight: 'calc(56px + var(--sat))',
        paddingTop: 'max(4px, var(--sat))',
        paddingBottom: 4,
        paddingLeft: isMacDesktop
          ? 'max(80px, env(safe-area-inset-left))'
          : 'max(8px, env(safe-area-inset-left))',
        paddingRight: 'max(8px, env(safe-area-inset-right))',
        display: 'grid',
        gridTemplateColumns: 'minmax(max-content, 1fr) minmax(0, 520px) minmax(max-content, 1fr)',
        alignItems: 'center',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        flexShrink: 0,
        gap: 12,
        position: 'relative',
        zIndex: isProfileOpen ? Z_INDEX.POPOVER_MENU : Z_INDEX.STICKY_HEADER,
      }}
    >
      {/* Left Zone: Brand Logo + History Arrows (< >) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minWidth: 0,
          justifySelf: 'start',
        }}
      >
        <a
          href="/"
          aria-label="Taffarus Home"
          title="Taffarus Home"
          data-tooltip="Taffarus Home"
          data-tooltip-align="left"
          onClick={(e) => {
            e.preventDefault();
            closeProfileMenu();
            onGoHome();
          }}
          className="encore-icon-hover lawaih-tooltip"
          style={{
            marginLeft: 8,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            textDecoration: 'none',
            flexShrink: 0,
            transition: `transform ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}, opacity ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}`,
          }}
        >
          <LawaihMarkSvg size={38} />
        </a>

        <button
          type="button"
          aria-label={shellLabel(language, 'Back')}
          title={shellLabel(language, 'Back')}
          data-tooltip={shellLabel(language, 'Back')}
          disabled={!canGoBack}
          onClick={() => {
            closeProfileMenu();
            onGoBack();
          }}
          className="encore-icon-hover lawaih-tooltip"
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            backgroundColor: ENCORE.bgElevated,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: ENCORE.textSecondary,
            cursor: canGoBack ? 'pointer' : 'not-allowed',
            opacity: canGoBack ? 1 : 0.4,
            marginLeft: 4,
          }}
        >
          <SolarIcon name={rtl ? 'chevron-right' : 'chevron-left'} weight="LineDuotone" size={18} color="currentColor" />
        </button>

        <button
          type="button"
          aria-label={shellLabel(language, 'Forward')}
          title={shellLabel(language, 'Forward')}
          data-tooltip={shellLabel(language, 'Forward')}
          disabled={!canGoForward}
          onClick={() => {
            closeProfileMenu();
            onGoForward();
          }}
          className="encore-icon-hover lawaih-tooltip"
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            backgroundColor: ENCORE.bgElevated,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: ENCORE.textSecondary,
            cursor: canGoForward ? 'pointer' : 'not-allowed',
            opacity: canGoForward ? 1 : 0.4,
          }}
        >
          <SolarIcon name={rtl ? 'chevron-left' : 'chevron-right'} weight="LineDuotone" size={18} color="currentColor" />
        </button>

        <DaroodPillAndPanel onNavigate={onNavigate} />
      </div>

      {/* Center Zone: Expanded Global Pill Search Bar */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%',
          maxWidth: 480,
          justifySelf: 'center',
          minWidth: 0,
        }}
      >
        <div
          className="encore-search-pill"
          style={{
            flex: 1,
            height: 46,
            borderRadius: 9999,
            backgroundColor: ENCORE.bgElevated,
            padding: '0 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            border: focused ? `1px solid ${ENCORE.borderStrong}` : '1px solid transparent',
            transition: `background-color ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}, border-color ${ENCORE.MOTION.base}ms ${ENCORE.MOTION.easing}`,
            minWidth: 0,
          }}
        >
          <SolarIcon
            name="search"
            weight={focused ? 'BoldDuotone' : 'LineDuotone'}
            size={20}
            color={focused ? ENCORE.textPrimary : ENCORE.textSecondary}
          />
          <input
            ref={inputRef as any}
            type="text"
            value={searchQuery}
            onFocus={() => {
              setFocused(true);
              closeProfileMenu();
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={shellLabel(language, 'Search') + '…'}
            aria-label={shellLabel(language, 'Search')}
            style={{
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: ENCORE.textPrimary,
              fontSize: 14,
              fontWeight: 400,
            }}
          />
          <button
            type="button"
            aria-label={voice.listening ? 'Stop voice search' : 'Voice search'}
            title={voice.error || (voice.listening ? 'Listening… tap to stop' : voice.processing ? 'Transcribing…' : 'Voice search')}
            onClick={() => (voice.listening ? voice.stopVoiceSearch() : voice.startVoiceSearch())}
            className="encore-icon-hover"
            style={{
              background: voice.listening ? ENCORE.bgSurfaceHover : 'transparent',
              border: 'none',
              borderRadius: '50%',
              padding: 4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: voice.listening || voice.processing ? ENCORE.textPrimary : ENCORE.textSecondary,
              flexShrink: 0,
            }}
          >
            <SolarIcon
              name="mic"
              weight={voice.listening ? 'BoldDuotone' : 'LineDuotone'}
              size={19}
              color="currentColor"
            />
          </button>
          {voice.listening || voice.processing || voice.error ? (
            <div
              role="status"
              aria-live="polite"
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                left: 0,
                right: 0,
                padding: '6px 12px',
                fontSize: 12,
                color: ENCORE.textPrimary,
                backgroundColor: ENCORE.bgElevated,
                borderBottom: 'none',
                zIndex: Z_INDEX.POPOVER_MENU + 1,
                pointerEvents: 'none',
              }}
            >
              {voice.error
                ? voice.error
                : voice.processing
                ? 'Transcribing voice query…'
                : 'Listening… speak now'}
            </div>
          ) : null}
          {searchQuery.trim().length > 0 ? (
            <button
              type="button"
              aria-label="Clear search"
              title="Clear search"
              data-tooltip="Clear search"
              onClick={() => onSearchChange('')}
              className="encore-icon-hover lawaih-tooltip"
              style={{
                background: 'transparent',
                border: 'none',
                padding: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: ENCORE.textSecondary,
              }}
            >
              <SolarIcon name="close" weight="LineDuotone" size={19} color="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={shellLabel(language, 'Browse categories')}
              title={shellLabel(language, 'Browse categories')}
              data-tooltip={shellLabel(language, 'Browse categories')}
              onClick={() => {
                closeProfileMenu();
                onOpenBrowse();
              }}
              className="encore-icon-hover lawaih-tooltip"
              style={{
                background: ENCORE.bgSurface,
                border: 'none',
                borderRadius: 6,
                padding: '4px 9px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                color: ENCORE.textSecondary,
                flexShrink: 0,
              }}
            >
              <SolarIcon name="layers" weight="LineDuotone" size={16} color="currentColor" />
              <span>Browse</span>
            </button>
          )}
        </div>
      </div>

      {/* Right Zone: Darood Counter Pill + Theme Toggle + Notifications + Install App + Profile Menu */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 8,
          minWidth: 0,
          justifySelf: 'end',
        }}
      >
        <ThemeToggle />

        <React.Suspense
          fallback={
            <button
              type="button"
              aria-label="Notifications"
              style={{
                width: 34,
                height: 34,
                borderRadius: 999,
                border: 'none',
                background: 'transparent',
                color: 'var(--taffarus-text-secondary, #8E9696)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <SolarIcon name="bell" weight="LineDuotone" size={18} color="currentColor" />
            </button>
          }
        >
          <GlobalNotificationBell
            onNavigate={onNavigate}
            onOpenSettings={() => {
              closeProfileMenu();
              onOpenSettings();
            }}
          />
        </React.Suspense>

        {!isInstalled ? (
          <button
            type="button"
            aria-label={shellLabel(language, 'Install')}
            title={shellLabel(language, 'Install')}
            data-tooltip={shellLabel(language, 'Install')}
            onClick={() => {
              closeProfileMenu();
              onInstallApp();
            }}
            className="encore-icon-hover lawaih-tooltip"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'transparent',
              border: 'none',
              color: ENCORE.textSecondary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              padding: '8px',
              whiteSpace: 'nowrap',
              transition: `color ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}, transform ${ENCORE.MOTION.fast}ms ${ENCORE.MOTION.easing}`,
            }}
          >
            <SolarIcon name="download" weight="LineDuotone" size={18} color="currentColor" />
            <span>{shellLabel(language, 'Install')}</span>
          </button>
        ) : null}

        <ProfileDropdownButton
          isProfileOpen={isProfileOpen}
          onToggle={toggleProfileMenu}
          onClose={closeProfileMenu}
          isSignedIn={isSignedIn}
          userEmail={userEmail}
          onNavigate={onNavigate}
          onOpenSettings={onOpenSettings}
          onOpenLawaihPlus={onOpenLawaihPlus}
          onOpenAuth={onOpenAuth}
          onSignOut={onSignOut}
        />
      </div>
    </header>
  );
};
