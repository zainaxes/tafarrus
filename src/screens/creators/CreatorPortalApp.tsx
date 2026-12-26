import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getCreatorPortalSeoState } from '../../utils/clientSeo';
import type { Session } from '@supabase/supabase-js';
import { ENCORE } from '../../constants/encoreTheme';
import {
  CreatorProfile,
  UserModerationNotification,
  buildCreatorHref,
  creatorSupabase,
  fetchOrEnsureCreatorProfile,
  fetchUserModerationAlerts,
  getCreatorSession,
  signOutCreator,
  submitModerationReport,
} from '../../services/creatorService';
import { CreatorLandingScreen, MarketingPageKey } from './CreatorLandingScreen';
import type { StudioSection } from './CreatorStudioScreen';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { bindNativeOAuthListeners } from '../../platform/authAdapter';
import { LAWAIH_TOKENS } from '../../theme/tokens';
import { handleAuthSessionTransition } from '../../utils/sessionPurge';

const CreatorGuidelinesScreen = lazyWithRetry(() =>
  import('../CreatorGuidelinesScreen').then((m) => ({ default: m.CreatorGuidelinesScreen }))
);
const UnifiedAuthPage = lazyWithRetry(() =>
  import('../../components/auth/UnifiedAuthPage').then((m) => ({ default: m.UnifiedAuthPage }))
);
const CreatorOnboardingScreen = lazyWithRetry(() =>
  import('./CreatorOnboardingScreen').then((m) => ({ default: m.CreatorOnboardingScreen }))
);
const CreatorStudioScreen = lazyWithRetry(() =>
  import('./CreatorStudioScreen').then((m) => ({ default: m.CreatorStudioScreen }))
);
const CreatorAdminScreen = lazyWithRetry(() =>
  import('./CreatorAdminScreen').then((m) => ({ default: m.CreatorAdminScreen }))
);

interface CreatorPortalAppProps {
  subPath: string;
  onNavigateAppPath: (path: string) => void;
}

const EDITORIAL_PAGE_MAP: Record<string, MarketingPageKey> = {
  '/': 'home',
  '/about-us': 'about',
  '/events': 'events',
  '/legal-notice': 'legal',
  '/get-started': 'get-started',
  '/access': 'access',
  '/publishing': 'publishing',
  '/guide': 'guide',
  '/support': 'support',
};

const ROUTE_META: Record<string, { title: string; desc: string }> = {
  '/': {
    title: 'Taffarus for Creators — Publish Quran, Naat, Bayans & Sunni Kutub',
    desc: '100% free, zero-ads Ahl-us-Sunnah wal-Jama’ah creator portal. Claim your verified scholar profile and publish audio & PDF Kutub permanently.',
  },
  '/about-us': {
    title: 'About Taffarus for Creators — ZainAxes',
    desc: 'Preserving authentic Ahl-us-Sunnah voices and classical Sunni Kutub permanently without ads or paywalls.',
  },
  '/events': {
    title: 'Listen on Taffarus · Web player',
    desc: 'Explore recitations, Bayans, Naats and radio on the Taffarus web player.',
  },
  '/legal-notice': {
    title: 'Legal & Publishing Notice — Taffarus for Creators',
    desc: 'Creator publishing terms, Ahl-us-Sunnah editorial standards, and copyright notice for Taffarus Creators.',
  },
  '/get-started': {
    title: 'Get Started — Taffarus for Creators',
    desc: 'Create your free Creator Studio account, claim your verified scholar URL, and publish your first release.',
  },
  '/access': {
    title: 'Get Access & Verification — Taffarus for Creators',
    desc: 'How scholar profile verification and the Taffarus Blue Tick work for Qaris, Naat Khawans, and Sunni publishers.',
  },
  '/publishing': {
    title: 'Publishing Guidelines & Formats — Taffarus for Creators',
    desc: 'Ahl-us-Sunnah wal-Jama’ah content standards, attribution rules, and Internet Archive preservation.',
  },
  '/guide': {
    title: 'Creator Handbook & Technical Specs — Taffarus for Creators',
    desc: 'Audio bitrates, PDF optimization, WebP artwork, Quran Surah sync, and Urdu Nastaliq Naat kalam formatting.',
  },
  '/support': {
    title: 'Creator Support & FAQ — Taffarus for Creators',
    desc: 'Answers to common Creator Studio questions and direct contact with the Taffarus moderation team.',
  },
  '/login': {
    title: 'Sign in — Taffarus for Creators',
    desc: 'Sign in with Google or a 6-digit email verification code to access Taffarus Creator Studio.',
  },
  '/onboarding': {
    title: 'Complete Your Profile — Taffarus for Creators',
    desc: 'Set up your public Taffarus scholar profile, portrait, and permanent URL.',
  },
  '/dashboard': {
    title: 'Studio Overview — Taffarus for Creators',
    desc: 'Manage your published Quran Tilawat, Naat Sharif, Bayans, and Sunni Kutub.',
  },
  '/studio': {
    title: 'Creator Studio — Taffarus for Creators',
    desc: 'Manage your published Quran Tilawat, Naat Sharif, Bayans, and Sunni Kutub.',
  },
  '/portal': {
    title: 'Creator Portal — Taffarus for Creators',
    desc: 'Manage your published Quran Tilawat, Naat Sharif, Bayans, and Sunni Kutub.',
  },
  '/auth/callback': {
    title: 'Completing Sign-In — Taffarus for Creators',
    desc: 'Finalizing your Taffarus for Creators sign-in session.',
  },
  '/upload': {
    title: 'Upload Audio or Book — Taffarus for Creators',
    desc: 'Stream MP3, M4A, or PDF releases directly to permanent archive storage.',
  },
  '/content': {
    title: 'My Content — Taffarus for Creators',
    desc: 'Edit metadata, monitor CTR and retention, or remove your published Taffarus releases.',
  },
  '/analytics': {
    title: 'Track Analytics — Taffarus for Creators',
    desc: 'Real-time views, watch time, retention curves, traffic sources, and geo analytics.',
  },
  '/audience': {
    title: 'Audience Insights — Taffarus for Creators',
    desc: 'Returning vs new listeners, active hours heatmap, and country-to-city audience breakdown.',
  },
  '/community': {
    title: 'Community & Comments — Taffarus for Creators',
    desc: 'Moderate listener comments, reply, pin, heart, and manage blocked users.',
  },
  '/profile': {
    title: 'Public Profile — Taffarus for Creators',
    desc: 'Customize your public Taffarus scholar profile, avatar, banner, and biography.',
  },
  '/admin': {
    title: 'Admin Console — Taffarus for Creators',
    desc: 'Creator verification, moderation, and Internet Archive deletion management.',
  },
};

interface OpsPreviewState {
  token: string;
  cid: string;
  actor: string;
  exp: number;
}

const OPS_PREVIEW_STORAGE_KEY = 'taffarus_ops_preview_token';

function parseOpsPreviewToken(rawToken: string | null): OpsPreviewState | null {
  if (!rawToken) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  try {
    const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as Partial<OpsPreviewState> & {
      mode?: string;
    };
    if (
      parsed.mode !== 'read_only' ||
      typeof parsed.cid !== 'string' ||
      typeof parsed.actor !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { token: rawToken, cid: parsed.cid, actor: parsed.actor, exp: parsed.exp };
  } catch {
    return null;
  }
}

const BLOCKED_PREVIEW_ACTION_RE =
  /\b(upload|publish|submit|save|update|delete|remove|create|edit|replace|reply|block|unblock|pin|unpin|heart|approve|reject|ban|unban|revoke|change avatar|change banner|crop)\b/i;

export const CreatorPortalApp: React.FC<CreatorPortalAppProps> = ({
  subPath,
  onNavigateAppPath,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const normalizedSub =
    !subPath || subPath === '/' ? '/' : subPath.replace(/\/+$/, '');

  const [opsPreview, setOpsPreview] = useState<OpsPreviewState | null>(() => {
    if (typeof window === 'undefined') return null;
    const urlToken = new URLSearchParams(window.location.search).get('ops_preview');
    if (urlToken) {
      const parsed = parseOpsPreviewToken(urlToken);
      if (parsed) {
        try {
          window.sessionStorage.setItem(OPS_PREVIEW_STORAGE_KEY, urlToken);
        } catch {
          // ignore storage quota errors
        }
        return parsed;
      }
      return null;
    }
    try {
      return parseOpsPreviewToken(window.sessionStorage.getItem(OPS_PREVIEW_STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const [opsPreviewNotice, setOpsPreviewNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !opsPreview) return;
    const remaining = opsPreview.exp - Date.now();
    if (remaining <= 0) {
      setOpsPreview(null);
      try {
        window.sessionStorage.removeItem(OPS_PREVIEW_STORAGE_KEY);
      } catch {
        // ignore
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setOpsPreview(null);
      try {
        window.sessionStorage.removeItem(OPS_PREVIEW_STORAGE_KEY);
      } catch {
        // ignore
      }
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [opsPreview]);

  const showPreviewBlocked = useCallback((reason: string) => {
    setOpsPreviewNotice(reason);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => setOpsPreviewNotice((cur) => (cur === reason ? null : cur)), 3200);
    }
  }, []);

  const exitOpsPreview = useCallback(() => {
    setOpsPreview(null);
    setOpsPreviewNotice(null);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(OPS_PREVIEW_STORAGE_KEY);
      } catch {
        // ignore
      }
      const url = new URL(window.location.href);
      if (url.searchParams.has('ops_preview')) {
        url.searchParams.delete('ops_preview');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }, []);

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [banAlerts, setBanAlerts] = useState<UserModerationNotification[]>([]);
  const [appealDetails, setAppealDetails] = useState('');
  const [appealEmail, setAppealEmail] = useState('');
  const [appealSending, setAppealSending] = useState(false);
  const [appealSent, setAppealSent] = useState(false);
  const [appealError, setAppealError] = useState<string | null>(null);

  const navigateCreator = useCallback(
    (targetSubPath: string) => {
      onNavigateAppPath(buildCreatorHref(targetSubPath));
      scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    },
    [onNavigateAppPath]
  );

  const hydrateSession = useCallback(async (nextSession: Session | null) => {
    await handleAuthSessionTransition(nextSession?.user?.id ?? null);
    setSession(nextSession);
    if (!nextSession) {
      setProfile(null);
      setBanAlerts([]);
      setAppealEmail('');
      setAuthReady(true);
      return;
    }
    const p = await fetchOrEnsureCreatorProfile(nextSession);
    setProfile(p);
    if (p) {
      setAppealEmail(p.email || nextSession.user.email || '');
      if (p.is_banned) {
        const alerts = await fetchUserModerationAlerts(p.id);
        setBanAlerts(alerts);
      }
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    getCreatorSession().then((s) => {
      if (active) hydrateSession(s);
    });

    const { data: listener } = creatorSupabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) hydrateSession(nextSession);
    });

    const unbindNativeOAuth = bindNativeOAuthListeners(creatorSupabase, () => {
      if (active) navigateCreator('/dashboard');
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      unbindNativeOAuth();
    };
  }, [hydrateSession, navigateCreator]);

  // Dynamic <title>, <meta name="description">, canonical, OG & robots for Creator Portal routes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const key = normalizedSub.startsWith('/admin')
      ? '/admin'
      : normalizedSub.startsWith('/analytics')
        ? '/analytics'
        : normalizedSub;
    const meta = ROUTE_META[key] || ROUTE_META['/'];
    document.title = meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', meta.desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', meta.title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', meta.desc);

    const seoState = getCreatorPortalSeoState(
      normalizedSub,
      typeof window !== 'undefined' ? window.location.origin : undefined
    );

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', seoState.noindex ? 'noindex, follow' : 'index, follow');

    const existingCanonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (seoState.canonical && !seoState.noindex) {
      let canonicalLink = existingCanonical;
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', seoState.canonical);
      let ogUrl = document.querySelector('meta[property="og:url"]');
      if (!ogUrl) {
        ogUrl = document.createElement('meta');
        ogUrl.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrl);
      }
      ogUrl.setAttribute('content', seoState.canonical);
    } else if (existingCanonical) {
      existingCanonical.remove();
    }
  }, [normalizedSub]);

  // Scroll to top when subPath changes
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [normalizedSub]);

  const handleAuthenticated = async (newSession: Session) => {
    setSession(newSession);
    const p = await fetchOrEnsureCreatorProfile(newSession);
    setProfile(p);
    setAuthReady(true);
    if (p && !p.onboarding_completed) {
      navigateCreator('/onboarding');
    } else {
      navigateCreator('/dashboard');
    }
  };

  const handleSignedOut = () => {
    setSession(null);
    setProfile(null);
    navigateCreator('/');
  };

  const isStudioRoute =
    normalizedSub === '/onboarding' ||
    normalizedSub === '/dashboard' ||
    normalizedSub === '/studio' ||
    normalizedSub === '/portal' ||
    normalizedSub === '/auth/callback' ||
    normalizedSub === '/upload' ||
    normalizedSub === '/content' ||
    normalizedSub === '/analytics' ||
    normalizedSub.startsWith('/analytics/track/') ||
    normalizedSub === '/audience' ||
    normalizedSub === '/community' ||
    normalizedSub === '/profile';

  const isAdminRoute =
    normalizedSub === '/admin' ||
    normalizedSub === '/admin/accounts' ||
    normalizedSub === '/admin/uploads';

  const isEditorialPage =
    normalizedSub !== '/guide' &&
    (Boolean(EDITORIAL_PAGE_MAP[normalizedSub]) ||
      (!isStudioRoute && !isAdminRoute && normalizedSub !== '/login'));

  const renderContent = () => {
    const isOAuthCallback =
      typeof window !== 'undefined' &&
      (window.location.search.includes('code=') ||
        window.location.hash.includes('access_token='));

    if (normalizedSub === '/guide') {
      return (
        <CreatorGuidelinesScreen
          onNavigate={(path) => {
            if (path === '/upload') {
              navigateCreator('/upload');
            } else if (path === '/dmca') {
              if (typeof window !== 'undefined') {
                window.open('https://taffarus.com/dmca', '_blank', 'noopener,noreferrer');
              }
            } else {
              onNavigateAppPath(path);
            }
          }}
        />
      );
    }

    // Public editorial landing, about, events, legal, and creator doc pages
    const editorialPageKey = EDITORIAL_PAGE_MAP[normalizedSub];
    if (editorialPageKey && !(normalizedSub === '/' && isOAuthCallback)) {
      return (
        <CreatorLandingScreen
          isSignedIn={Boolean(session)}
          page={editorialPageKey}
          onNavigateCreator={onNavigateAppPath}
        />
      );
    }

    if (normalizedSub === '/login') {
      if (authReady && session && profile) {
        if (!profile.onboarding_completed) {
          return (
            <CreatorOnboardingScreen
              profile={profile}
              onCompleted={(updated) => {
                setProfile(updated);
                navigateCreator('/dashboard');
              }}
              onSignedOut={handleSignedOut}
            />
          );
        }
        return (
          <CreatorStudioScreen
            section="dashboard"
            session={session}
            profile={profile}
            onProfileUpdated={setProfile}
            onNavigateCreator={navigateCreator}
            onSignedOut={handleSignedOut}
          />
        );
      }
      return (
        <UnifiedAuthPage
          initialMode="login"
          onClose={() => navigateCreator('/')}
          onAuthenticated={(s) => {
            if (s) handleAuthenticated(s);
          }}
        />
      );
    }

    // Authenticated Studio & Admin Guards
    if (isStudioRoute || isAdminRoute) {
      if (!authReady) {
        return (
          <div
            style={{
              minHeight: '100dvh',
              backgroundColor: LAWAIH_TOKENS.bgBase,
              color: ENCORE.textSecondary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            Loading Creator Studio…
          </div>
        );
      }

      if (!session || !profile) {
        return (
          <UnifiedAuthPage
            initialMode="login"
            onClose={() => navigateCreator('/')}
            onAuthenticated={(s) => {
              if (s) handleAuthenticated(s);
            }}
          />
        );
      }

      if (profile.is_banned) {
        const handleAppealSubmit = async (e: React.FormEvent) => {
          e.preventDefault();
          if (appealSending) return;
          setAppealSending(true);
          setAppealError(null);
          const res = await submitModerationReport({
            reason: 'Banned Profile Appeal / Report',
            details: appealDetails.trim() || 'Requesting review of banned account status.',
            reporterEmail: appealEmail.trim() || profile.email,
            profileSlug: profile.slug || undefined,
            profileName: profile.display_name,
          });
          setAppealSending(false);
          if (!res.ok) {
            setAppealError(res.error || 'Unable to submit report right now.');
            return;
          }
          setAppealSent(true);
          setAppealDetails('');
        };

        return (
          <div
            style={{
              minHeight: '100dvh',
              backgroundColor: LAWAIH_TOKENS.bgBase,
              color: LAWAIH_TOKENS.textPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 520,
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                borderRadius: 4,
                border: 'none',
                padding: 28,
              }}
            >
              <h1 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 700 }}>
                Profile banned due to violations
              </h1>
              <p style={{ margin: '0 0 16px', color: ENCORE.textSecondary, fontSize: 14, lineHeight: 1.55 }}>
                Uploads and public profile visibility are disabled.
              </p>

              {profile.ban_reason ? (
                <div
                  style={{
                    backgroundColor: ENCORE.stateDangerSurface,
                    borderRadius: 4,
                    padding: '12px 16px',
                    marginBottom: 16,
                    fontSize: 13,
                    color: ENCORE.stateDanger,
                  }}
                >
                  <strong>Violation reason:</strong> {profile.ban_reason}
                </div>
              ) : null}

              {banAlerts.length > 0 ? (
                <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {banAlerts.slice(0, 3).map((al) => (
                    <div
                      key={al.id}
                      style={{
                        backgroundColor: LAWAIH_TOKENS.bgBase,
                        borderRadius: 4,
                        padding: '12px 12px',
                        fontSize: 12,
                        color: ENCORE.textSecondary,
                      }}
                    >
                      <div style={{ color: LAWAIH_TOKENS.textPrimary, fontWeight: 600, marginBottom: 2 }}>
                        {al.title}
                      </div>
                      <div>{al.message}</div>
                    </div>
                  ))}
                </div>
              ) : null}

              {appealSent ? (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    backgroundColor: ENCORE.stateSuccessSurface,
                    color: ENCORE.stateSuccess,
                    borderRadius: 4,
                    padding: '12px 16px',
                    fontSize: 14,
                    fontWeight: 600,
                    marginBottom: 16,
                  }}
                >
                  Report submitted. A community member will contact you soon.
                </div>
              ) : (
                <form
                  onSubmit={handleAppealSubmit}
                  style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, color: LAWAIH_TOKENS.textPrimary }}>
                    Report or request review
                  </div>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    aria-label="Contact address for follow-up"
                    value={appealEmail}
                    onChange={(e) => setAppealEmail(e.target.value)}
                    placeholder="Contact address for follow-up"
                    style={{
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 4,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                    }}
                  />
                  <textarea
                    aria-label="Describe why this action should be reviewed"
                    value={appealDetails}
                    onChange={(e) => setAppealDetails(e.target.value)}
                    placeholder="Describe why this action should be reviewed…"
                    rows={3}
                    style={{
                      padding: '12px 12px',
                      borderRadius: 4,
                      border: 'none',
                      backgroundColor: LAWAIH_TOKENS.bgBase,
                      color: LAWAIH_TOKENS.textPrimary,
                      fontSize: 13,
                      resize: 'vertical',
                    }}
                  />
                  {appealError ? (
                    <div role="alert" style={{ color: ENCORE.stateDanger, fontSize: 12 }}>{appealError}</div>
                  ) : null}
                  <button
                    type="submit"
                    disabled={appealSending}
                    style={{
                      height: 40,
                      borderRadius: 2,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: appealSending ? 'wait' : 'pointer',
                      opacity: appealSending ? 0.5 : 1,
                    }}
                  >
                    {appealSending ? 'Submitting…' : 'Submit report'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={async () => {
                  await signOutCreator();
                  handleSignedOut();
                }}
                style={{
                  height: 38,
                  padding: '0 20px',
                  borderRadius: 2,
                  border: 'none',
                  background: 'transparent',
                  color: ENCORE.textSecondary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        );
      }

      if (!profile.onboarding_completed || normalizedSub === '/onboarding') {
        return (
          <CreatorOnboardingScreen
            profile={profile}
            onCompleted={(updated) => {
              setProfile(updated);
              navigateCreator('/dashboard');
            }}
            onSignedOut={handleSignedOut}
          />
        );
      }

      if (isAdminRoute) {
        if (profile.role !== 'admin' && profile.role !== 'super_admin') {
          return (
            <CreatorStudioScreen
              section="dashboard"
              session={session}
              profile={profile}
              onProfileUpdated={setProfile}
              onNavigateCreator={navigateCreator}
              onSignedOut={handleSignedOut}
            />
          );
        }
        return (
          <CreatorAdminScreen
            tab={normalizedSub === '/admin/uploads' ? 'uploads' : 'accounts'}
            session={session}
            adminProfile={profile}
            onNavigateCreator={navigateCreator}
          />
        );
      }

      const analyticsTrackId = normalizedSub.startsWith('/analytics/track/')
        ? decodeURIComponent(normalizedSub.slice('/analytics/track/'.length).split('/')[0] || '') || null
        : null;

      const sectionMap: Record<string, StudioSection> = {
        '/dashboard': 'dashboard',
        '/studio': 'dashboard',
        '/portal': 'dashboard',
        '/auth/callback': 'dashboard',
        '/upload': 'upload',
        '/content': 'content',
        '/analytics': 'analytics',
        '/audience': 'audience',
        '/community': 'community',
        '/profile': 'profile',
      };
      const resolvedSection: StudioSection = analyticsTrackId
        ? 'analytics'
        : sectionMap[normalizedSub] || 'dashboard';

      return (
        <CreatorStudioScreen
          section={resolvedSection}
          analyticsTrackId={analyticsTrackId}
          session={session}
          profile={profile}
          onProfileUpdated={setProfile}
          onNavigateCreator={navigateCreator}
          onSignedOut={handleSignedOut}
        />
      );
    }

    // Unknown creator subpath falls back cleanly to portal home
    return (
      <CreatorLandingScreen
        isSignedIn={Boolean(session)}
        onNavigateCreator={onNavigateAppPath}
      />
    );
  };

  const suspenseFallback = (
    <div
      style={{
        minHeight: '100dvh',
        backgroundColor: LAWAIH_TOKENS.bgBase,
        color: ENCORE.textSecondary,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        fontWeight: 600,
      }}
    >
      Loading Creator Studio…
    </div>
  );

  if (isEditorialPage) {
    return <React.Suspense fallback={suspenseFallback}>{renderContent()}</React.Suspense>;
  }

  return (
    <div
      ref={scrollRef}
      onSubmitCapture={(e) => {
        if (!opsPreview) return;
        e.preventDefault();
        e.stopPropagation();
        showPreviewBlocked('Read-only Ops preview: form submissions are disabled.');
      }}
      onChangeCapture={(e) => {
        if (!opsPreview) return;
        const target = e.target as HTMLInputElement | null;
        if (target?.tagName === 'INPUT' && target.type === 'file') {
          target.value = '';
          e.preventDefault();
          e.stopPropagation();
          showPreviewBlocked('Read-only Ops preview: file uploads are disabled.');
        }
      }}
      onClickCapture={(e) => {
        if (!opsPreview) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest('[data-ops-preview-allow="true"]')) return;
        const btn = target.closest('button, [role="button"]') as HTMLElement | null;
        if (!btn) return;
        const label = `${btn.getAttribute('aria-label') || ''} ${btn.textContent || ''}`.trim();
        if (btn.getAttribute('type') === 'submit' || BLOCKED_PREVIEW_ACTION_RE.test(label)) {
          e.preventDefault();
          e.stopPropagation();
          showPreviewBlocked('Read-only Ops preview: write actions are disabled.');
        }
      }}
      style={{
        width: '100%',
        height: '100dvh',
        overflowY: 'auto',
        overflowX: 'hidden',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        fontFamily: ENCORE.fontSans,
      }}
    >
      {opsPreview ? (
        <div
          data-ops-preview-allow="true"
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 9999,
            backgroundColor: '#e8e8e6',
            color: '#121212',
            padding: '10px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <span>
            Read-only Ops Preview · {opsPreview.actor} · Creator {opsPreview.cid} · Expires{' '}
            {new Date(opsPreview.exp).toLocaleTimeString()}
            {opsPreviewNotice ? ` — ${opsPreviewNotice}` : ''}
          </span>
          <button
            type="button"
            data-ops-preview-allow="true"
            onClick={exitOpsPreview}
            style={{
              backgroundColor: '#121212',
              color: '#e8e8e6',
              border: 0,
              borderRadius: 4,
              padding: '5px 10px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Exit preview
          </button>
        </div>
      ) : null}
      <React.Suspense fallback={suspenseFallback}>{renderContent()}</React.Suspense>
    </div>
  );
};
