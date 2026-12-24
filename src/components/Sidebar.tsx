import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { SolarIcon, type SolarIconName } from './icons/SolarIcons';
import { useLawaih } from '../context/LawaihContext';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { Z_INDEX, Z_LAYERS } from '../theme/zIndex';

import { shellLabel } from '../modules/tadabbur/language/shellLabels';
import type { TadabburLanguageCode } from '../modules/tadabbur/language/tadabburLanguageRegistry';
import { FEATURE_FLAGS } from '../config/featureFlags';

interface SidebarProps {
  language?: TadabburLanguageCode;
  tadabburTitle?: string;
  currentPath: string;
  onNavigate: (path: string) => void;
}

interface FlyoutItem {
  label: string;
  path: string;
  icon: SolarIconName;
}

const COLLECTION_FLYOUT_ITEMS: FlyoutItem[] = [
  { label: 'Mixes & radio', path: '/collection/mixes', icon: 'radio' },
  { label: 'Playlists', path: '/collection/playlists', icon: 'playlist' },
  { label: 'Albums', path: '/collection/albums', icon: 'album' },
  { label: 'Tracks', path: '/collection/tracks', icon: 'list' },
  { label: 'Books', path: '/collection/books', icon: 'book' },
  { label: 'Profiles', path: '/collection/profiles', icon: 'user' },
  { label: 'Save for later', path: '/collection/saved', icon: 'bookmark' },
];

export const Sidebar: React.FC<SidebarProps> = ({ currentPath, onNavigate, language = 'en', tadabburTitle }) => {
  const text = (label: string) => shellLabel(language, label);
  const { playlists, createPlaylist, showToast } = useLawaih();

  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [flyoutTop, setFlyoutTop] = useState<number>(170);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [sortOrder, setSortOrder] = useState<'recents' | 'az'>('recents');
  const [hoverTip, setHoverTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const { width } = useWindowDimensions();
  const isTabletWidth = width >= 768 && width < 1024;
  const [tabletOverride, setTabletOverride] = useState<boolean | null>(null);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('lawaih_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isTabletWidth) {
      setTabletOverride(null);
    }
  }, [isTabletWidth]);

  const isCollapsed = isTabletWidth ? (tabletOverride ?? true) : collapsed;

  const showRailTip = (label: string, el: HTMLElement) => {
    if (!isCollapsed) return;
    const r = el.getBoundingClientRect();
    setHoverTip({ label, top: r.top + r.height / 2, left: r.right + 10 });
  };
  const hideRailTip = () => setHoverTip(null);

  useEffect(() => {
    if (!isCollapsed) setHoverTip(null);
  }, [isCollapsed]);

  const toggleCollapsed = () => {
    if (isTabletWidth) {
      setTabletOverride((prev) => !(prev ?? true));
      return;
    }
    setCollapsed((prev) => {
      const next = !prev;
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('lawaih_sidebar_collapsed', next ? '1' : '0');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const collectionRowRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openFlyout = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (collectionRowRef.current) {
      const rect = collectionRowRef.current.getBoundingClientRect();
      setFlyoutTop(Math.max(56, Math.min(window.innerHeight - 340, rect.top - 8)));
    }
    setFlyoutOpen(true);
  };

  const scheduleCloseFlyout = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setFlyoutOpen(false);
    }, 160);
  };

  useEffect(() => {
    setFlyoutOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!flyoutOpen || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyoutOpen(false);
    };
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-lawaih-collection-flyout="1"]')) return;
      setFlyoutOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => {
      window.addEventListener('click', onOutsideClick);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onOutsideClick);
    };
  }, [flyoutOpen]);

  const sortedPlaylists = useMemo(() => {
    const list = [...playlists];
    if (sortOrder === 'az') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    return list;
  }, [playlists, sortOrder]);

  if (Platform.OS !== 'web') return null;

  const isHomeActive = currentPath === '/' || currentPath === '/listen';
  const isClipsActive = currentPath.startsWith('/clips') || currentPath.startsWith('/lamhat');
  const isExploreActive = currentPath.startsWith('/explore');
  const isCollectionActive =
    currentPath.startsWith('/collection/mixes') ||
    currentPath.startsWith('/collection/playlists') ||
    currentPath.startsWith('/collection/albums') ||
    currentPath.startsWith('/collection/tracks') ||
    currentPath.startsWith('/collection/books') ||
    currentPath.startsWith('/collection/profiles') ||
    currentPath.startsWith('/collection/saved') ||
    currentPath === '/library';
  const isLikedActive =
    currentPath === '/saved' || currentPath.startsWith('/saved/') || currentPath === '/liked';
  const isTadabburActive =
    currentPath === '/tadabbur' ||
    currentPath.startsWith('/tadabbur/') ||
    currentPath === '/fiqh' ||
    currentPath.startsWith('/fiqh/') ||
    currentPath === '/masail' ||
    currentPath.startsWith('/masail/');
  const isSocialCornerActive =
    currentPath === '/social-corner' ||
    currentPath.startsWith('/social-corner/') ||
    currentPath === '/social';

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newPlaylistName.trim();
    if (!title) return;
    setNewPlaylistName('');
    setCreatingPlaylist(false);
    const created = await createPlaylist(title);
    showToast(`Created "${created.name}"`);
    onNavigate(`/playlist/${encodeURIComponent(created.id)}`);
  };

  const renderPrimaryItem = (
    label: string,
    path: string,
    icon: SolarIconName,
    active: boolean
  ) => (
    <a
      key={path}
      href={path}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        hideRailTip();
        onNavigate(path);
      }}
      onMouseEnter={(e) => showRailTip(text(label), e.currentTarget)}
      onMouseLeave={hideRailTip}
      onFocus={(e) => showRailTip(text(label), e.currentTarget)}
      onBlur={hideRailTip}
      className="lawaih-sidebar-item"
      aria-current={active ? 'page' : undefined}
      aria-label={isCollapsed ? text(label) : undefined}
      style={{
        width: '100%',
        height: 40,
        padding: isCollapsed ? 0 : '0 12px',
        boxSizing: 'border-box',
        borderRadius: 8,
        textDecoration: 'none',
        backgroundColor: active ? LAWAIH_TOKENS.bgFlyout : 'transparent',
        color: active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
        display: 'flex',
        alignItems: 'center',
        justifyContent: isCollapsed ? 'center' : 'flex-start',
        gap: isCollapsed ? 0 : 12,
        fontSize: 14,
        fontWeight: active ? 600 : 500,
        cursor: 'pointer',
        textAlign: 'start',
        transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      <SolarIcon
        name={icon}
        weight={active ? 'BoldDuotone' : 'LineDuotone'}
        size={20}
        color={active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued}
      />
      {!isCollapsed ? (
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {text(label)}
        </span>
      ) : null}
    </a>
  );

  return (
    <aside
      aria-label="Primary Sidebar"
      style={{
        width: isCollapsed ? 68 : 260,
        flexShrink: 0,
        backgroundColor: LAWAIH_TOKENS.bgSidebar,
        borderRadius: 12,
        border: 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        userSelect: 'none',
        position: 'relative',
        zIndex: Z_LAYERS.sidebar,
        overflow: 'hidden',
      }}
    >
      {/* 1. Top Brand Mark + Collapse/Expand Toggle */}
      <div
        style={{
          padding: isCollapsed ? '16px 8px 12px' : '16px 12px 12px 16px',
          flexShrink: 0,
          display: 'flex',
          flexDirection: isCollapsed ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'space-between',
          gap: isCollapsed ? 12 : 8,
        }}
      >
        {!isCollapsed && <a
          href="/"
          aria-label="Taffarus"
          title="Taffarus"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            textDecoration: 'none',
            color: LAWAIH_TOKENS.textPrimary,
            minWidth: 0,
          }}
        >
            <span
              style={{
                fontSize: 16,
                fontWeight: 600,
                letterSpacing: '-0.02em',
                color: LAWAIH_TOKENS.textPrimary,
              }}
            >
              Taffarus
            </span>
        </a>}
        <button
          type="button"
          onClick={() => {
            hideRailTip();
            toggleCollapsed();
          }}
          onMouseEnter={(e) => showRailTip('Expand sidebar', e.currentTarget)}
          onMouseLeave={hideRailTip}
          onFocus={(e) => showRailTip('Expand sidebar', e.currentTarget)}
          onBlur={hideRailTip}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? undefined : 'Collapse sidebar'}
          className="lawaih-sidebar-item"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            border: 'none',
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            color: LAWAIH_TOKENS.textSubdued,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <SolarIcon
            name={isCollapsed !== ['ar', 'ur', 'dv'].includes(language) ? 'chevron-right' : 'chevron-left'}
            weight="LineDuotone"
            size={16}
            color="currentColor"
          />
        </button>
      </div>

      {/* 2. Primary Navigation Stack */}
      <nav aria-label="Main navigation" style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 8px' }}>
        {renderPrimaryItem('Home', '/', 'home', isHomeActive)}
        {renderPrimaryItem('Explore', '/explore', 'compass', isExploreActive)}
        {renderPrimaryItem('Clips', '/clips', 'play-circle', isClipsActive)}
        {renderPrimaryItem(language !== 'en' && tadabburTitle ? tadabburTitle : 'Tadabbur', '/tadabbur', 'book', isTadabburActive)}
        {renderPrimaryItem('Social Corner', '/social-corner', 'gallery', isSocialCornerActive)}

        {/* Collection > Trigger + Floating Flyout */}
        <div
          data-lawaih-collection-flyout="1"
          onMouseEnter={openFlyout}
          onMouseLeave={scheduleCloseFlyout}
          style={{ position: 'relative' }}
        >
          <button
            ref={collectionRowRef}
            type="button"
            className="lawaih-sidebar-item"
            aria-haspopup="menu"
            aria-expanded={flyoutOpen}
            aria-label={isCollapsed ? text('Collection') : undefined}
            onMouseEnter={(e) => showRailTip(text('Collection'), e.currentTarget)}
            onMouseLeave={hideRailTip}
            onFocus={(e) => showRailTip(text('Collection'), e.currentTarget)}
            onBlur={hideRailTip}
            onClick={() => {
              hideRailTip();
              if (flyoutOpen) setFlyoutOpen(false);
              else openFlyout();
            }}
            style={{
              width: '100%',
              height: 40,
              padding: isCollapsed ? 0 : '0 12px',
              borderRadius: 8,
              border: 'none',
              backgroundColor:
                isCollectionActive || flyoutOpen ? LAWAIH_TOKENS.bgFlyout : 'transparent',
              color:
                isCollectionActive || flyoutOpen
                  ? LAWAIH_TOKENS.textPrimary
                  : LAWAIH_TOKENS.textSubdued,
              display: 'flex',
              alignItems: 'center',
              justifyContent: isCollapsed ? 'center' : 'space-between',
              fontSize: 14,
              fontWeight: isCollectionActive || flyoutOpen ? 600 : 500,
              cursor: 'pointer',
              textAlign: 'start',
              transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? 0 : 12, minWidth: 0 }}>
              <SolarIcon
                name="layers"
                weight={isCollectionActive || flyoutOpen ? 'BoldDuotone' : 'LineDuotone'}
                size={20}
                color={
                  isCollectionActive || flyoutOpen
                    ? LAWAIH_TOKENS.textPrimary
                    : LAWAIH_TOKENS.textSubdued
                }
              />
              {!isCollapsed ? <span>{text('Collection')}</span> : null}
            </span>
            {!isCollapsed ? (
              <SolarIcon
                name="chevron-right"
                weight="LineDuotone"
                size={15}
                color={LAWAIH_TOKENS.textSubdued}
              />
            ) : null}
          </button>

          {flyoutOpen ? (
            <div
              role="menu"
              aria-label="Collection menu"
              data-lawaih-collection-flyout="1"
              onMouseEnter={openFlyout}
              onMouseLeave={scheduleCloseFlyout}
              style={{
                position: 'fixed',
                insetInlineStart: isCollapsed ? 68 : 262,
                top: flyoutTop,
                paddingInlineStart: 12,
                zIndex: Z_INDEX.POPOVER_MENU,
              }}
            >
              <div
                style={{
                  width: 216,
                  backgroundColor: LAWAIH_TOKENS.bgFlyout,
                  border: 'none',
                  borderRadius: 12,
                  boxShadow: LAWAIH_TOKENS.shadowLg,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                {COLLECTION_FLYOUT_ITEMS.map((item) => {
                  const itemActive = currentPath === item.path;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      role="menuitem"
                      className="lawaih-flyout-item"
                      onClick={() => {
                        setFlyoutOpen(false);
                        onNavigate(item.path);
                      }}
                      style={{
                        width: '100%',
                        height: 38,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: itemActive ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
                        color: LAWAIH_TOKENS.textPrimary,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        fontSize: 14,
                        fontWeight: itemActive ? 600 : 500,
                        cursor: 'pointer',
                        textAlign: 'start',
                        transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
                      }}
                    >
                      <SolarIcon
                        name={item.icon}
                        weight={itemActive ? 'BoldDuotone' : 'LineDuotone'}
                        size={18}
                        color={
                          itemActive
                            ? LAWAIH_TOKENS.textPrimary
                            : LAWAIH_TOKENS.textSubdued
                        }
                      />
                      <span>{text(item.label)}</span>
                    </button>
                  );
                })}
                {FEATURE_FLAGS.enableCourses ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="lawaih-flyout-item"
                    onClick={() => {
                      setFlyoutOpen(false);
                      onNavigate('/courses');
                    }}
                    style={{
                      width: '100%',
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor:
                        currentPath === '/courses' ? LAWAIH_TOKENS.bgSurfaceHover : 'transparent',
                      color: LAWAIH_TOKENS.textPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      fontSize: 14,
                      fontWeight: currentPath === '/courses' ? 600 : 500,
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <SolarIcon
                      name="academic"
                      weight={currentPath === '/courses' ? 'BoldDuotone' : 'LineDuotone'}
                      size={18}
                      color={
                        currentPath === '/courses'
                          ? LAWAIH_TOKENS.textPrimary
                          : LAWAIH_TOKENS.textSubdued
                      }
                    />
                    <span style={{ flex: 1 }}>Courses</span>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 9999,
                        backgroundColor: LAWAIH_TOKENS.bgCharcoal,
                        color: LAWAIH_TOKENS.textSecondary,
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      Soon
                    </span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </nav>

      {/* Clean Spacer (zero divider hairline) */}
      <div style={{ height: 14, flexShrink: 0 }} />

      {/* 3. Minimal Single-Row Saved Library (Universal Vault) */}
      <div style={{ padding: '0 8px', flexShrink: 0 }}>
        <button
          type="button"
          className="lawaih-sidebar-item"
          onClick={() => {
            hideRailTip();
            onNavigate('/saved');
          }}
          onMouseEnter={(e) => showRailTip(text('Saved'), e.currentTarget)}
          onMouseLeave={hideRailTip}
          onFocus={(e) => showRailTip(text('Saved'), e.currentTarget)}
          onBlur={hideRailTip}
          aria-current={isLikedActive ? 'page' : undefined}
          aria-label={isCollapsed ? text('Saved') : undefined}
          style={{
            width: '100%',
            height: 38,
            padding: isCollapsed ? 0 : '0 12px',
            borderRadius: 8,
            border: 'none',
            backgroundColor: isLikedActive ? LAWAIH_TOKENS.bgFlyout : 'transparent',
            color: isLikedActive ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
            display: 'flex',
            alignItems: 'center',
            justifyContent: isCollapsed ? 'center' : 'flex-start',
            gap: isCollapsed ? 0 : 12,
            fontSize: 14,
            fontWeight: isLikedActive ? 600 : 500,
            cursor: 'pointer',
            textAlign: 'start',
            transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <SolarIcon
            name="heart"
            weight={isLikedActive ? 'BoldDuotone' : 'LineDuotone'}
            size={19}
            color={isLikedActive ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued}
          />
          {!isCollapsed ? <span>{text('Saved')}</span> : null}
        </button>
      </div>

      {/* 4. Playlists Header (+ Create & Sort) + Compact Text-Only List */}
      {isCollapsed ? (
        <div style={{ padding: '12px 8px', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
          <button
            type="button"
            aria-label="Create playlist"
            onMouseEnter={(e) => showRailTip('Create playlist', e.currentTarget)}
            onMouseLeave={hideRailTip}
            onFocus={(e) => showRailTip('Create playlist', e.currentTarget)}
            onBlur={hideRailTip}
            onClick={() => {
              hideRailTip();
              toggleCollapsed();
              setCreatingPlaylist(true);
            }}
            className="lawaih-sidebar-item"
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: 'none',
              background: 'transparent',
              color: LAWAIH_TOKENS.textSubdued,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <SolarIcon name="add" weight="LineDuotone" size={18} color="currentColor" />
          </button>
        </div>
      ) : (
        <>
          <div
            style={{
              padding: '16px 16px 8px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: LAWAIH_TOKENS.textSubdued,
              }}
            >
              {text('Playlists')}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                aria-label="Create playlist"
                title="Create playlist"
                onClick={() => setCreatingPlaylist((v) => !v)}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  color: LAWAIH_TOKENS.textSubdued,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SolarIcon name="add" weight="LineDuotone" size={16} color="currentColor" />
              </button>
              <button
                type="button"
                aria-label={`Sort playlists (${sortOrder === 'recents' ? 'Recents' : 'A–Z'})`}
                title={`Sort: ${sortOrder === 'recents' ? 'Recents' : 'A–Z'}`}
                onClick={() => setSortOrder((s) => (s === 'recents' ? 'az' : 'recents'))}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  color: LAWAIH_TOKENS.textSubdued,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SolarIcon name="list" weight="LineDuotone" size={15} color="currentColor" />
              </button>
            </div>
          </div>

          {creatingPlaylist ? (
            <form onSubmit={handleCreateSubmit} style={{ padding: '4px 12px 8px', flexShrink: 0 }}>
              <input
                type="text"
                autoComplete="off"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setCreatingPlaylist(false);
                    setNewPlaylistName('');
                  }
                }}
                placeholder="Playlist name…"
                aria-label="New playlist name"
                autoFocus
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
                  backgroundColor: LAWAIH_TOKENS.bgFlyout,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                }}
              />
            </form>
          ) : null}

          <div
            className="encore-no-scrollbar"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '2px 8px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {sortedPlaylists.map((pl) => {
              const plPath = `/playlist/${encodeURIComponent(pl.id)}`;
              const active = currentPath === plPath;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onNavigate(plPath)}
                  className="lawaih-sidebar-item"
                  title={pl.name}
                  style={{
                    width: '100%',
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: active ? LAWAIH_TOKENS.bgFlyout : 'transparent',
                    color: active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
                    fontSize: 13,
                    fontWeight: active ? 600 : 400,
                    cursor: 'pointer',
                    textAlign: 'start',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    flexShrink: 0,
                    transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
                  }}
                >
                  {pl.name}
                </button>
              );
            })}
          </div>
        </>
      )}
      {isCollapsed && hoverTip ? (
        <div
          role="tooltip"
          style={{
            position: 'fixed',
            top: hoverTip.top,
            left: hoverTip.left,
            transform: 'translateY(-50%)',
            zIndex: 2000,
            backgroundColor: '#1C1D20',
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: 500,
            padding: '6px 12px',
            borderRadius: 9999,
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.24)',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {hoverTip.label}
        </div>
      ) : null}
    </aside>
  );
};
