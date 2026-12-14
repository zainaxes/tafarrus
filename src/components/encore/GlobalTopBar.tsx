import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../../constants/encoreTheme';
import { getPlatform, isTauriDesktop } from '../../platform/detect';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import { LAWAIH_TOKENS } from '../../theme/tokens';

const LAWAIH_MARK_NATIVE = require('../../assets/images/lawaih-logo.png');

interface GlobalTopBarProps {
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
          width: compact ? 38 : 36,
          height: compact ? 38 : 36,
          borderRadius: '50%',
          backgroundColor: isProfileOpen ? ENCORE.bgCharcoal : ENCORE.bgElevated,
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          color: isProfileOpen ? ENCORE.textPrimary : ENCORE.textSecondary,
          transition: 'background-color 150ms ease',
        }}
      >
        <Ionicons name="person-circle-outline" size={20} color="currentColor" />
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
            boxShadow: '0 16px 32px rgba(0,0,0,0.6)',
            border: `1px solid ${ENCORE.borderSubtle}`,
            zIndex: Z_INDEX.POPOVER_MENU,
          }}
        >
          {isSignedIn && userEmail ? (
            <div
              style={{
                padding: '8px 12px',
                borderBottom: `1px solid ${ENCORE.borderSubtle}`,
                marginBottom: 4,
                fontSize: 11.5,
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
              padding: '10px 12px',
              borderRadius: 6,
              border: '1px solid rgba(52, 136, 136, 0.35)',
              background: 'rgba(52, 136, 136, 0.16)',
              color: ENCORE.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              textAlign: 'left',
              cursor: 'pointer',
              marginBottom: 4,
            }}
          >
            <Ionicons name="cloud-upload-outline" size={17} color="#6FB3B3" />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Upload</div>
              <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                Creator Studio &amp; submissions
              </div>
            </div>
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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="log-in-outline" size={17} color="#6FB3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Sign In</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Sync likes &amp; bookmarks
                  </div>
                </div>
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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-add-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Create Account</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Free personal library sync
                  </div>
                </div>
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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-circle-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Profile &amp; Studio</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Account &amp; creator hub
                  </div>
                </div>
              </button>

              <div style={{ height: 1, backgroundColor: ENCORE.borderSubtle, margin: '4px 8px' }} />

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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="settings-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Settings</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Playback &amp; preferences
                  </div>
                </div>
              </button>

              {onOpenLawaihPlus ? (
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
                    padding: '10px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: ENCORE.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="sparkles-outline" size={17} color="#B3B3B3" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>Taffarus Plus</div>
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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="person-circle-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Studio &amp; My Profile</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Manage uploads &amp; profile
                  </div>
                </div>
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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="bar-chart-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Reflection Recap</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Your listening journey
                  </div>
                </div>
              </button>

              {onOpenLawaihPlus ? (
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
                    padding: '10px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: ENCORE.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="sparkles-outline" size={17} color="#B3B3B3" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>Taffarus Plus</div>
                    <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>Coming soon</div>
                  </div>
                </button>
              ) : null}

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
                  padding: '10px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="settings-outline" size={17} color="#B3B3B3" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Settings</div>
                  <div style={{ fontSize: 11, color: ENCORE.textSecondary }}>
                    Playback &amp; preferences
                  </div>
                </div>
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
                    padding: '10px 12px',
                    borderRadius: 4,
                    border: 'none',
                    background: 'transparent',
                    color: '#FCA5A5',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Ionicons name="log-out-outline" size={17} color="#FCA5A5" />
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Sign Out</div>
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
        minHeight: 'calc(64px + var(--sat))',
        paddingTop: 'max(8px, var(--sat))',
        paddingBottom: 8,
        paddingLeft: isMacDesktop
          ? 'max(80px, env(safe-area-inset-left))'
          : 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
        display: 'grid',
        gridTemplateColumns: 'minmax(120px, 1fr) minmax(260px, 640px) minmax(120px, 1fr)',
        alignItems: 'center',
        backgroundColor: LAWAIH_TOKENS.bgSidebar,
        flexShrink: 0,
        gap: 12,
        position: 'relative',
        zIndex: Z_INDEX.STICKY_HEADER,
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
            marginLeft: 6,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            textDecoration: 'none',
            flexShrink: 0,
            transition: 'transform 160ms ease, opacity 160ms ease',
          }}
        >
          <LawaihMarkSvg size={38} />
        </a>

        <button
          type="button"
          aria-label="Back"
          title="Back"
          data-tooltip="Back"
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
            backgroundColor: ENCORE.bgBase,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: ENCORE.textSecondary,
            cursor: canGoBack ? 'pointer' : 'not-allowed',
            opacity: canGoBack ? 1 : 0.45,
            marginLeft: 8,
          }}
        >
          <Ionicons name="chevron-back" size={18} color="currentColor" />
        </button>

        <button
          type="button"
          aria-label="Forward"
          title="Forward"
          data-tooltip="Forward"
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
            backgroundColor: ENCORE.bgBase,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: ENCORE.textSecondary,
            cursor: canGoForward ? 'pointer' : 'not-allowed',
            opacity: canGoForward ? 1 : 0.45,
          }}
        >
          <Ionicons name="chevron-forward" size={18} color="currentColor" />
        </button>
      </div>

      {/* Center Zone: Expanded Global Pill Search Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          width: '100%',
          maxWidth: 640,
          justifySelf: 'center',
          minWidth: 0,
        }}
      >
        <div
          className="encore-search-pill"
          style={{
            flex: 1,
            height: 48,
            borderRadius: 500,
            backgroundColor: ENCORE.bgElevated,
            padding: '0 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            border: '2px solid transparent',
            transition: 'background-color 150ms ease, border-color 150ms ease',
            minWidth: 0,
          }}
        >
          <Ionicons
            name="search"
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
            placeholder="Search audio, videos, books, or Tadabbur..."
            aria-label="Search audio, videos, books, or Tadabbur"
            style={{
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: ENCORE.textPrimary,
              fontSize: 15,
              fontWeight: 400,
            }}
          />
          <button
            type="button"
            aria-label={voice.listening ? 'Stop voice search' : 'Voice search'}
            title={voice.listening ? 'Listening… tap to stop' : voice.processing ? 'Transcribing…' : 'Voice search'}
            onClick={() => (voice.listening ? voice.stopVoiceSearch() : voice.startVoiceSearch())}
            className="encore-icon-hover"
            style={{
              background: voice.listening ? 'rgba(52, 136, 136, 0.22)' : 'transparent',
              border: 'none',
              borderRadius: '50%',
              padding: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: voice.listening || voice.processing ? '#6FB3B3' : ENCORE.textSecondary,
              flexShrink: 0,
            }}
          >
            <Ionicons
              name={voice.listening ? 'mic' : 'mic-outline'}
              size={19}
              color="currentColor"
            />
          </button>
          <div
            style={{
              width: 1,
              height: 22,
              backgroundColor: '#7C7C7C',
              flexShrink: 0,
            }}
          />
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
              <Ionicons name="close" size={20} color="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Browse Categories"
              title="Browse Categories"
              data-tooltip="Browse Categories"
              onClick={() => {
                closeProfileMenu();
                onOpenBrowse();
              }}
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
              <Ionicons name="albums-outline" size={20} color="currentColor" />
            </button>
          )}
        </div>
      </div>

      {/* Right Zone: Install App (auto-hidden when PWA installed) + Profile Menu */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 10,
          minWidth: 0,
          justifySelf: 'end',
        }}
      >
        {!isInstalled ? (
          <button
            type="button"
            aria-label="Install App"
            title="Install App"
            data-tooltip="Install App"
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
              fontWeight: 700,
              cursor: 'pointer',
              padding: '6px 8px',
              whiteSpace: 'nowrap',
              transition: 'color 150ms ease, transform 150ms ease',
            }}
          >
            <Ionicons name="arrow-down-circle-outline" size={16} color="currentColor" />
            <span>Install</span>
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
