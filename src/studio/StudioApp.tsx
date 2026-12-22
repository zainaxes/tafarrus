import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { StudioDateRange } from '../../shared/telemetry';
import { getStoredThemeMode } from '../theme/tokens';
import { creatorSupabase } from '../services/creatorService';
import { NotificationCenter } from '../components/NotificationCenter';
import { SolarIcon, type SolarIconName } from '../components/icons/SolarIcons';
import {
  fetchStudioAudience,
  fetchStudioOverview,
  type StudioAudiencePayload,
  type StudioOverviewPayload,
} from './studioApi';
import {
  formatStudioCompact,
  getStudioPalette,
  getTitleTypographyStyle,
  STUDIO_MOTION,
  type StudioThemeMode,
} from './studioTheme';
import { downloadAnalyticsExport } from './utils/exportAnalytics';
import { OverviewPage } from './pages/OverviewPage';
import { ContentManagerPage } from './pages/ContentManagerPage';
import { TrackAnalyticsPage } from './pages/TrackAnalyticsPage';
import { AudiencePage } from './pages/AudiencePage';
import { CommunityPage } from './pages/CommunityPage';

export type StudioSection =
  | 'overview'
  | 'content'
  | 'track_analytics'
  | 'audience'
  | 'community'
  | 'settings';

export interface StudioAppProps {
  /** Current subpath under `/studio` (e.g. `/`, `/content`, `/analytics/track/123`, `/audience`, `/community`) */
  subPath?: string;
  /** When true, renders embedded seamlessly inside the user's `/profile` page */
  embeddedInProfile?: boolean;
  onNavigate: (path: string) => void;
}

const VALID_RANGES: StudioDateRange[] = ['7d', '28d', '90d', '365d', 'lifetime', 'since_published', 'custom'];
const RANGE_LABELS: Record<StudioDateRange, string> = {
  '7d': 'Last 7 days',
  '28d': 'Last 28 days',
  '90d': 'Last 90 days',
  '365d': 'Last 365 days',
  lifetime: 'Lifetime',
  since_published: 'Since published',
  custom: 'Custom range',
};

function parseStudioSubPath(subPath: string): { section: StudioSection; trackId?: string } {
  const clean = (subPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/content') return { section: 'content' };
  if (clean === '/audience') return { section: 'audience' };
  if (clean === '/community') return { section: 'community' };
  if (clean === '/settings') return { section: 'settings' };
  const trackMatch = clean.match(/^\/analytics\/track\/([^/]+)$/);
  if (trackMatch) {
    return { section: 'track_analytics', trackId: decodeURIComponent(trackMatch[1]) };
  }
  return { section: 'overview' };
}

function readInitialRange(): StudioDateRange {
  if (typeof window !== 'undefined') {
    const r = new URLSearchParams(window.location.search).get('range') as StudioDateRange | null;
    if (r && VALID_RANGES.includes(r)) return r;
  }
  return '28d';
}

export const StudioApp: React.FC<StudioAppProps> = ({
  subPath = '/',
  embeddedInProfile = false,
  onNavigate,
}) => {
  const parsedRoute = useMemo(() => parseStudioSubPath(subPath), [subPath]);
  const [section, setSection] = useState<StudioSection>(parsedRoute.section);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(parsedRoute.trackId ?? null);

  useEffect(() => {
    if (!embeddedInProfile) {
      setSection(parsedRoute.section);
      setActiveTrackId(parsedRoute.trackId ?? null);
    }
  }, [parsedRoute, embeddedInProfile]);

  const [themeMode, setThemeMode] = useState<StudioThemeMode>(() => {
    try {
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem('taffarus_studio_theme') : null;
      if (stored === 'light' || stored === 'dark') return stored;
      return getStoredThemeMode();
    } catch {
      return 'dark';
    }
  });
  const palette = useMemo(() => getStudioPalette(themeMode), [themeMode]);

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [range, setRange] = useState<StudioDateRange>(readInitialRange);
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [creatorHandle, setCreatorHandle] = useState<string>('');
  const [creatorName, setCreatorName] = useState<string>('');
  const [creatorAvatar, setCreatorAvatar] = useState<string | null>(null);

  const [overview, setOverview] = useState<StudioOverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [audience, setAudience] = useState<StudioAudiencePayload | null>(null);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [audienceError, setAudienceError] = useState<string | null>(null);

  // Command Palette (`Cmd/Ctrl + K`)
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIndex, setPaletteIndex] = useState(0);

  // Auth listener
  useEffect(() => {
    let mounted = true;
    creatorSupabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthChecked(true);
    });
    const { data: sub } = creatorSupabase.auth.onAuthStateChange((_ev, next) => {
      if (!mounted) return;
      setSession(next ?? null);
      setAuthChecked(true);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Load creator profile metadata
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    creatorSupabase
      .from('creator_profiles')
      .select('display_name,slug,avatar_url')
      .eq('id', uid)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setCreatorName(data.display_name || session.user.email?.split('@')[0] || 'Creator');
          setCreatorHandle(data.slug ? `@${data.slug}` : '');
          setCreatorAvatar(data.avatar_url || null);
        } else {
          setCreatorName(session.user.email?.split('@')[0] || 'Creator');
        }
      });
  }, [session]);

  // Persist URL `?range=` query param cleanly
  const handleRangeChange = useCallback(
    (nextRange: StudioDateRange) => {
      setRange(nextRange);
      if (typeof window !== 'undefined' && !embeddedInProfile) {
        const url = new URL(window.location.href);
        url.searchParams.set('range', nextRange);
        window.history.replaceState(null, '', `${url.pathname}${url.search}`);
      }
    },
    [embeddedInProfile]
  );

  // Fetch Overview when signed in
  const loadOverview = useCallback(async () => {
    if (!session?.access_token) return;
    setOverviewLoading(true);
    setOverviewError(null);
    const res = await fetchStudioOverview(session.access_token, range);
    if (!res.ok || !res.data) {
      setOverviewError(res.error || 'Could not load overview');
    } else {
      setOverview(res.data);
    }
    setOverviewLoading(false);
  }, [session?.access_token, range]);

  useEffect(() => {
    if (session?.access_token) {
      void loadOverview();
    }
  }, [session?.access_token, loadOverview]);

  // Fetch Audience when Audience section is active
  const loadAudience = useCallback(async () => {
    if (!session?.access_token) return;
    setAudienceLoading(true);
    setAudienceError(null);
    const res = await fetchStudioAudience(session.access_token, range);
    if (!res.ok || !res.data) {
      setAudienceError(res.error || 'Could not load audience analytics');
    } else {
      setAudience(res.data);
    }
    setAudienceLoading(false);
  }, [session?.access_token, range]);

  useEffect(() => {
    if (session?.access_token && section === 'audience') {
      void loadAudience();
    }
  }, [session?.access_token, section, loadAudience]);

  // Keyboard shortcut: Cmd/Ctrl+K opens Command Palette
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setPaletteQuery('');
        setPaletteIndex(0);
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen]);

  const navigateStudio = useCallback(
    (nextSection: StudioSection, trackId?: string) => {
      setSection(nextSection);
      setActiveTrackId(trackId ?? null);
      if (!embeddedInProfile) {
        const suffix =
          nextSection === 'overview'
            ? ''
            : nextSection === 'track_analytics' && trackId
            ? `/analytics/track/${encodeURIComponent(trackId)}`
            : `/${nextSection}`;
        const qs = `?range=${encodeURIComponent(range)}`;
        onNavigate(`/studio${suffix}${qs}`);
      }
    },
    [embeddedInProfile, onNavigate, range]
  );

  const toggleTheme = () => {
    const next: StudioThemeMode = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    try {
      window.localStorage.setItem('taffarus_studio_theme', next);
    } catch {
      // ignore
    }
  };

  // Command palette entries (routes + creator tracks)
  const paletteItems = useMemo(() => {
    const routes: Array<{ id: string; label: string; meta: string; run: () => void }> = [
      { id: 'r-overview', label: 'Overview', meta: 'Studio', run: () => navigateStudio('overview') },
      { id: 'r-content', label: 'Content Manager', meta: 'Studio', run: () => navigateStudio('content') },
      { id: 'r-audience', label: 'Audience & Regions', meta: 'Studio', run: () => navigateStudio('audience') },
      { id: 'r-community', label: 'Community Moderation', meta: 'Studio', run: () => navigateStudio('community') },
      { id: 'r-settings', label: 'Studio Settings', meta: 'Studio', run: () => navigateStudio('settings') },
      { id: 'r-upload', label: 'Upload Track', meta: 'Action', run: () => onNavigate('/upload') },
    ];
    const trackEntries = (overview?.top_tracks ?? []).map((t) => ({
      id: `t-${t.id}`,
      label: t.title,
      meta: 'Track analytics',
      run: () => navigateStudio('track_analytics', t.id),
    }));
    const all = [...routes, ...trackEntries];
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((item) => item.label.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q));
  }, [overview?.top_tracks, paletteQuery, navigateStudio, onNavigate]);

  if (!authChecked) {
    return (
      <div
        style={{
          minHeight: embeddedInProfile ? 320 : '100vh',
          backgroundColor: palette.canvas,
          color: palette.textSecondary,
          padding: 24,
          fontSize: 13,
        }}
      >
        Loading Studio...
      </div>
    );
  }

  if (!session) {
    return (
      <div
        style={{
          minHeight: embeddedInProfile ? 300 : '100%',
          backgroundColor: palette.canvas,
          color: palette.textPrimary,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          borderRadius: embeddedInProfile ? 12 : 0,
          border: embeddedInProfile ? `1px solid ${palette.border}` : 'none',
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Taffarus Studio</h2>
        <div style={{ fontSize: 13, color: palette.textSecondary, textAlign: 'center', maxWidth: 360 }}>
          Sign in to access your real-time analytics, content manager, audience regions, and moderation inbox.
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/profile')}
          style={{
            height: 38,
            padding: '0 18px',
            borderRadius: 6,
            border: 'none',
            backgroundColor: palette.accent,
            color: palette.accentOn,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Sign in via Profile
        </button>
      </div>
    );
  }

  const navItems: Array<{ key: StudioSection; label: string; icon: SolarIconName }> = [
    { key: 'overview', label: 'Overview', icon: 'widget' },
    { key: 'content', label: 'Content', icon: 'music-library' },
    { key: 'audience', label: 'Audience', icon: 'users-group' },
    { key: 'community', label: 'Community', icon: 'chat-dots' },
    { key: 'settings', label: 'Settings', icon: 'settings' },
  ];

  const railWidth = railCollapsed ? 64 : 220;

  return (
    <div
      className="taffarus-studio-root"
      data-studio-theme={themeMode}
      data-testid="taffarus-studio-root"
      style={{
        minHeight: embeddedInProfile ? 580 : '100%',
        backgroundColor: palette.canvas,
        color: palette.textPrimary,
        fontFamily: palette.fontSans,
        display: 'flex',
        flexDirection: 'row',
        border: 'none',
        borderRadius: 0,
        overflow: 'hidden',
      }}
    >
      {/* Responsive helper CSS for mobile nav */}
      <style>{`
        @media (max-width: 767px) {
          .studio-desktop-rail { display: none !important; }
          .studio-mobile-nav { display: flex !important; }
        }
      `}</style>

      {/* LEFT NAVIGATION RAIL (Desktop 220px collapsible to 64px) */}
      <aside
        className="studio-desktop-rail"
        aria-label="Studio navigation"
        style={{
          width: railWidth,
          flexShrink: 0,
          backgroundColor: palette.sidebar,
          borderRight: `1px solid ${palette.border}`,
          display: 'flex',
          flexDirection: 'column',
          padding: 12,
          gap: 12,
          transition: `width ${STUDIO_MOTION}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: railCollapsed ? 'center' : 'space-between', height: 36, padding: '0 4px' }}>
          {!railCollapsed ? (
            <span style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: '-0.015em', color: palette.textPrimary, whiteSpace: 'nowrap' }}>
              Taffarus Studio
            </span>
          ) : null}
          <button
            type="button"
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!railCollapsed}
            onClick={() => setRailCollapsed((c) => !c)}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: 'none',
              backgroundColor: 'transparent',
              color: palette.textSecondary,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SolarIcon name={railCollapsed ? 'double-right' : 'double-left'} weight="LineDuotone" size={16} color="currentColor" />
          </button>
        </div>

        {/* Creator identity + live follower count */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: railCollapsed ? '6px 0 12px' : '6px 6px 14px',
            justifyContent: railCollapsed ? 'center' : 'flex-start',
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          <img
            src={creatorAvatar || '/logo-mark.png'}
            alt={creatorName}
            referrerPolicy="no-referrer"
            style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
          />
          {!railCollapsed ? (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {creatorName}
              </div>
              <div style={{ fontSize: 11, color: palette.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
                {creatorHandle ? `${creatorHandle} · ` : ''}
                {formatStudioCompact(overview?.kpis?.followers_total ?? 0)} followers
              </div>
            </div>
          ) : null}
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
          {navItems.map((item) => {
            const active =
              section === item.key || (section === 'track_analytics' && item.key === 'content');
            return (
              <button
                key={item.key}
                type="button"
                aria-label={railCollapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateStudio(item.key)}
                className="studio-nav-item"
                style={{
                  height: 38,
                  padding: railCollapsed ? '0' : '0 10px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: active ? palette.hover : 'transparent',
                  color: active ? palette.textPrimary : palette.textSecondary,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: railCollapsed ? 'center' : 'flex-start',
                  gap: 10,
                  transition: `background-color ${STUDIO_MOTION}, color ${STUDIO_MOTION}`,
                }}
              >
                <SolarIcon
                  name={item.icon}
                  weight={active ? 'BoldDuotone' : 'LineDuotone'}
                  size={18}
                  color={active ? palette.textPrimary : palette.textSecondary}
                />
                {!railCollapsed ? <span>{item.label}</span> : null}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          aria-label={railCollapsed ? 'Upload' : undefined}
          onClick={() => onNavigate('/upload')}
          style={{
            height: 38,
            borderRadius: 9999,
            border: 'none',
            backgroundColor: palette.accent,
            color: palette.accentOn,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
          }}
        >
          <SolarIcon name="cloud-upload" weight="BoldDuotone" size={16} color="currentColor" />
          {!railCollapsed ? <span>Upload</span> : null}
        </button>
      </aside>

      {/* MAIN COLUMN: 52px Top Bar + Active Page */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header
          style={{
            height: 54,
            padding: '0 24px',
            borderBottom: `1px solid ${palette.border}`,
            backgroundColor: palette.canvas,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          {/* Cmd/Ctrl+K Search Trigger */}
          <button
            type="button"
            className="studio-btn-subtle"
            aria-label="Open quick search command palette"
            onClick={() => {
              setPaletteOpen(true);
              setPaletteQuery('');
              setPaletteIndex(0);
            }}
            style={{
              height: 34,
              padding: '0 10px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: 'transparent',
              color: palette.textSecondary,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              whiteSpace: 'nowrap',
            }}
          >
            <SolarIcon name="search" weight="LineDuotone" size={16} color="currentColor" />
            <span>Jump to track or view...</span>
            <kbd
              style={{
                fontSize: 10.5,
                color: palette.textMuted,
                padding: '1px 5px',
                fontFamily: 'inherit',
              }}
            >
              Ctrl K
            </kbd>
          </button>

          {/* Right Controls: Range selector, Export, Notifications, Theme */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <select
              aria-label="Date range"
              value={range}
              onChange={(e) => handleRangeChange(e.target.value as StudioDateRange)}
              style={{
                height: 34,
                padding: '0 10px',
                borderRadius: 8,
                border: `1px solid ${palette.border}`,
                backgroundColor: palette.surface1,
                color: palette.textPrimary,
                fontSize: 12.5,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              {VALID_RANGES.map((r) => (
                <option key={r} value={r}>
                  {RANGE_LABELS[r]}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="studio-btn-subtle"
              aria-label="Export CSV"
              onClick={() => downloadAnalyticsExport('csv', { range, overview, audience })}
              style={{
                height: 34,
                padding: '0 10px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textSecondary,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                whiteSpace: 'nowrap',
              }}
            >
              <SolarIcon name="export" weight="LineDuotone" size={15} color="currentColor" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              className="studio-btn-subtle"
              aria-label="Export JSON"
              onClick={() => downloadAnalyticsExport('json', { range, overview, audience })}
              style={{
                height: 34,
                padding: '0 10px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textSecondary,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              JSON
            </button>

            <NotificationCenter
              userId={session.user.id}
              palette={palette}
              onNavigate={(p) => {
                if (p === '/studio/community') navigateStudio('community');
                else onNavigate(p);
              }}
            />

            <button
              type="button"
              className="studio-btn-subtle"
              aria-label="Switch Studio theme"
              onClick={toggleTheme}
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                border: 'none',
                backgroundColor: 'transparent',
                color: palette.textSecondary,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <SolarIcon name={themeMode === 'dark' ? 'sun' : 'moon'} weight="LineDuotone" size={17} color="currentColor" />
            </button>

            {embeddedInProfile ? (
              <button
                type="button"
                className="studio-btn-subtle"
                onClick={() => onNavigate('/studio')}
                style={{
                  height: 34,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: palette.textPrimary,
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Full view</span>
                <SolarIcon name="external-link" weight="LineDuotone" size={14} color="currentColor" />
              </button>
            ) : null}
          </div>
        </header>

        {/* Active Studio Page Content */}
        <main style={{ flex: 1, padding: '24px 28px 64px', overflowY: 'auto' }}>
          {section === 'overview' ? (
            <OverviewPage
              palette={palette}
              creatorId={session.user.id}
              data={overview}
              loading={overviewLoading}
              error={overviewError}
              onRetry={() => void loadOverview()}
              onOpenTrackAnalytics={(id) => navigateStudio('track_analytics', id)}
            />
          ) : section === 'content' ? (
            <ContentManagerPage
              palette={palette}
              creatorId={session.user.id}
              accessToken={session.access_token}
              onOpenTrackAnalytics={(id) => navigateStudio('track_analytics', id)}
              onOpenPublicTrack={(id) => onNavigate(`/track/${encodeURIComponent(id)}`)}
            />
          ) : section === 'track_analytics' && activeTrackId ? (
            <TrackAnalyticsPage
              palette={palette}
              trackId={activeTrackId}
              creatorId={session.user.id}
              accessToken={session.access_token}
              initialRange={range}
              onBack={() => navigateStudio('content')}
            />
          ) : section === 'audience' ? (
            <AudiencePage
              palette={palette}
              data={audience}
              loading={audienceLoading}
              error={audienceError}
              onRetry={() => void loadAudience()}
            />
          ) : section === 'community' ? (
            <CommunityPage
              palette={palette}
              creatorId={session.user.id}
              onOpenTrackAnalytics={(id) => navigateStudio('track_analytics', id)}
            />
          ) : (
            <section
              style={{
                maxWidth: 540,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>Studio settings</h2>
              <div style={{ fontSize: 13, color: palette.textSecondary, paddingBottom: 14, borderBottom: `1px solid ${palette.border}` }}>
                Account: {session.user.email} {creatorHandle ? `(${creatorHandle})` : ''}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => onNavigate('/profile')}
                  style={{
                    height: 36,
                    padding: '0 18px',
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: palette.accent,
                    color: palette.accentOn,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  style={{
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9999,
                    border: `1px solid ${palette.borderStrong}`,
                    backgroundColor: 'transparent',
                    color: palette.textPrimary,
                    fontSize: 13,
                    fontWeight: 500,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <SolarIcon name={themeMode === 'dark' ? 'moon' : 'sun'} weight="LineDuotone" size={15} color="currentColor" />
                  <span>{themeMode === 'dark' ? 'Dark' : 'Light'} theme</span>
                </button>
              </div>
            </section>
          )}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          className="studio-mobile-nav"
          aria-label="Mobile Studio navigation"
          style={{
            display: 'none',
            borderTop: `1px solid ${palette.border}`,
            backgroundColor: palette.sidebar,
            height: 58,
            alignItems: 'center',
            justifyContent: 'space-around',
          }}
        >
          {navItems.slice(0, 4).map((item) => {
            const active =
              section === item.key || (section === 'track_analytics' && item.key === 'content');
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateStudio(item.key)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: active ? palette.textPrimary : palette.textSecondary,
                  fontSize: 11,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  padding: '6px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <SolarIcon
                  name={item.icon}
                  weight={active ? 'BoldDuotone' : 'LineDuotone'}
                  size={18}
                  color="currentColor"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Cmd/Ctrl+K Command Palette */}
      {paletteOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Studio command palette"
          onClick={() => setPaletteOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
            zIndex: 1500,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            paddingTop: '12vh',
            paddingLeft: 16,
            paddingRight: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 480,
              backgroundColor: palette.surface1,
              border: `1px solid ${palette.borderStrong}`,
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            <input
              autoFocus
              type="text"
              aria-label="Search tracks and Studio routes"
              placeholder="Jump to track analytics or Studio route..."
              value={paletteQuery}
              onChange={(e) => {
                setPaletteQuery(e.target.value);
                setPaletteIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setPaletteIndex((i) => Math.min(Math.max(0, paletteItems.length - 1), i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setPaletteIndex((i) => Math.max(0, i - 1));
                } else if (e.key === 'Enter' && paletteItems[paletteIndex]) {
                  e.preventDefault();
                  paletteItems[paletteIndex].run();
                  setPaletteOpen(false);
                }
              }}
              style={{
                width: '100%',
                height: 44,
                padding: '0 14px',
                border: 'none',
                borderBottom: `1px solid ${palette.border}`,
                backgroundColor: palette.surface1,
                color: palette.textPrimary,
                fontSize: 13,
                outline: 'none',
              }}
            />
            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {paletteItems.length === 0 ? (
                <div style={{ padding: 16, fontSize: 12, color: palette.textMuted }}>No matches</div>
              ) : (
                paletteItems.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.run();
                      setPaletteOpen(false);
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      border: 'none',
                      backgroundColor: idx === paletteIndex ? palette.hover : 'transparent',
                      color: palette.textPrimary,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                    }}
                  >
                    <span dir="auto" style={getTitleTypographyStyle(item.label)}>
                      {item.label}
                    </span>
                    <span style={{ fontSize: 11, color: palette.textMuted, flexShrink: 0 }}>
                      {item.meta}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
