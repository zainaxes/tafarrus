import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLawaih } from '../context/LawaihContext';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { Z_INDEX, Z_LAYERS } from '../theme/zIndex';

import { shellLabel } from '../modules/tadabbur/language/shellLabels';
import type { TadabburLanguageCode } from '../modules/tadabbur/language/tadabburLanguageRegistry';

interface SidebarProps {
  language?: TadabburLanguageCode;
  tadabburTitle?: string;
  currentPath: string;
  onNavigate: (path: string) => void;
}

interface FlyoutItem {
  label: string;
  path: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const COLLECTION_FLYOUT_ITEMS: FlyoutItem[] = [
  { label: 'Mixes & radio', path: '/collection/mixes', icon: 'radio-outline' },
  { label: 'Playlists', path: '/collection/playlists', icon: 'musical-notes-outline' },
  { label: 'Albums', path: '/collection/albums', icon: 'disc-outline' },
  { label: 'Tracks', path: '/collection/tracks', icon: 'list-outline' },
  { label: 'Books', path: '/collection/books', icon: 'book-outline' },
  { label: 'Profiles', path: '/collection/profiles', icon: 'person-outline' },
  { label: 'Save for later', path: '/collection/saved', icon: 'bookmark-outline' },
];

export const Sidebar: React.FC<SidebarProps> = ({ currentPath, onNavigate, language = 'en', tadabburTitle }) => {
  const text = (label: string) => shellLabel(language, label);
  const { playlists, createPlaylist, showToast } = useLawaih();

  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [flyoutTop, setFlyoutTop] = useState<number>(170);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [sortOrder, setSortOrder] = useState<'recents' | 'az'>('recents');
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('lawaih_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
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
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-lawaih-collection-flyout="1"]')) return;
      setFlyoutOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown, true);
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
  const isLikedActive = currentPath === '/liked';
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
    icon: keyof typeof Ionicons.glyphMap,
    activeIcon: keyof typeof Ionicons.glyphMap,
    active: boolean
  ) => (
    <a
      key={path}
      href={path}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(path);
      }}
      className="lawaih-sidebar-item"
      aria-current={active ? 'page' : undefined}
      title={text(label)}
      style={{
        width: '100%',
        height: 40,
        padding: collapsed ? 0 : '0 12px',
        boxSizing: 'border-box',
        borderRadius: 8,
        textDecoration: 'none',
        backgroundColor: active ? LAWAIH_TOKENS.bgFlyout : 'transparent',
        color: active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: collapsed ? 0 : 12,
        fontSize: 14,
        fontWeight: active ? 600 : 500,
        cursor: 'pointer',
        textAlign: 'start',
        transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      <Ionicons
        name={active ? activeIcon : icon}
        size={18}
        color={active ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued}
        aria-hidden={true}
      />
      {!collapsed ? (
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
        width: collapsed ? 68 : 220,
        flexShrink: 0,
        backgroundColor: LAWAIH_TOKENS.bgSidebar,
        borderInlineEnd: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        userSelect: 'none',
        position: 'relative',
        zIndex: Z_LAYERS.sidebar,
        transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
      }}
    >
      {/* 1. Top Brand Mark + Collapse/Expand Toggle */}
      <div
        style={{
          padding: collapsed ? '16px 8px 12px' : '16px 12px 12px 16px',
          flexShrink: 0,
          display: 'flex',
          flexDirection: collapsed ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: collapsed ? 12 : 8,
        }}
      >
        {!collapsed && <a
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
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="lawaih-sidebar-item"
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            backgroundColor: 'transparent',
            color: LAWAIH_TOKENS.textSubdued,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <Ionicons
            name={collapsed !== ['ar', 'ur', 'dv'].includes(language) ? 'chevron-forward' : 'chevron-back'}
            size={15}
            color="currentColor"
            aria-hidden={true}
          />
        </button>
      </div>

      {/* 2. Primary Navigation Stack */}
      <nav aria-label="Main navigation" style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 8px' }}>
        {renderPrimaryItem('Home', '/', 'home-outline', 'home', isHomeActive)}
        {renderPrimaryItem('Explore', '/explore', 'compass-outline', 'compass', isExploreActive)}
        {renderPrimaryItem('Clips', '/clips', 'play-circle-outline', 'play-circle', isClipsActive)}
        {renderPrimaryItem(language !== 'en' && tadabburTitle ? tadabburTitle : 'Tadabbur', '/tadabbur', 'book-outline', 'book', isTadabburActive)}
        {renderPrimaryItem('Social Corner', '/social-corner', 'images-outline', 'images', isSocialCornerActive)}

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
            title={text('Collection')}
            onClick={() => (flyoutOpen ? setFlyoutOpen(false) : openFlyout())}
            style={{
              width: '100%',
              height: 40,
              padding: collapsed ? 0 : '0 12px',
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
              justifyContent: collapsed ? 'center' : 'space-between',
              fontSize: 14,
              fontWeight: isCollectionActive || flyoutOpen ? 600 : 500,
              cursor: 'pointer',
              textAlign: 'start',
              transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 12, minWidth: 0 }}>
              <Ionicons
                name={isCollectionActive ? 'albums' : 'albums-outline'}
                size={18}
                color={
                  isCollectionActive || flyoutOpen
                    ? LAWAIH_TOKENS.textPrimary
                    : LAWAIH_TOKENS.textSubdued
                }
                aria-hidden={true}
              />
              {!collapsed ? <span>{text('Collection')}</span> : null}
            </span>
            {!collapsed ? (
              <Ionicons
                name="chevron-forward"
                size={14}
                color={LAWAIH_TOKENS.textSubdued}
                aria-hidden={true}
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
                insetInlineStart: collapsed ? 62 : 214,
                top: flyoutTop,
                paddingInlineStart: 12,
                zIndex: Z_INDEX.POPOVER_MENU,
              }}
            >
              <div
                style={{
                  width: 216,
                  backgroundColor: LAWAIH_TOKENS.bgFlyout,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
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
                      <Ionicons
                        name={item.icon}
                        size={17}
                        color={
                          itemActive
                            ? LAWAIH_TOKENS.textPrimary
                            : LAWAIH_TOKENS.textSubdued
                        }
                        aria-hidden={true}
                      />
                      <span>{text(item.label)}</span>
                    </button>
                  );
                })}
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
                  <Ionicons
                    name="school-outline"
                    size={17}
                    color={
                      currentPath === '/courses'
                        ? LAWAIH_TOKENS.textPrimary
                        : LAWAIH_TOKENS.textSubdued
                    }
                    aria-hidden={true}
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
              </div>
            </div>
          ) : null}
        </div>
      </nav>

      {/* Subtle 1px Divider */}
      <div
        style={{
          height: 1,
          backgroundColor: LAWAIH_TOKENS.borderSubtle,
          margin: '12px 16px',
          flexShrink: 0,
        }}
      />

      {/* 3. Minimal Single-Row Liked */}
      <div style={{ padding: '0 8px', flexShrink: 0 }}>
        <button
          type="button"
          className="lawaih-sidebar-item"
          onClick={() => onNavigate('/liked')}
          aria-current={isLikedActive ? 'page' : undefined}
          title={text('Liked')}
          style={{
            width: '100%',
            height: 36,
            padding: collapsed ? 0 : '0 12px',
            borderRadius: 8,
            border: 'none',
            backgroundColor: isLikedActive ? LAWAIH_TOKENS.bgFlyout : 'transparent',
            color: isLikedActive ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued,
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: collapsed ? 0 : 12,
            fontSize: 14,
            fontWeight: isLikedActive ? 600 : 500,
            cursor: 'pointer',
            textAlign: 'start',
            transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <Ionicons
            name={isLikedActive ? 'heart' : 'heart-outline'}
            size={16}
            color={isLikedActive ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.textSubdued}
            aria-hidden={true}
          />
          {!collapsed ? <span>{text('Liked')}</span> : null}
        </button>
      </div>

      {/* 4. Playlists Header (+ Create & Sort) + Compact Text-Only List */}
      {collapsed ? (
        <div style={{ padding: '12px 8px', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
          <button
            type="button"
            aria-label="Create playlist"
            title="Create playlist"
            onClick={() => {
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
            <Ionicons name="add" size={18} color="currentColor" aria-hidden={true} />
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
                <Ionicons name="add" size={16} color="currentColor" aria-hidden={true} />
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
                <Ionicons name="swap-vertical-outline" size={14} color="currentColor" aria-hidden={true} />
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
    </aside>
  );
};
