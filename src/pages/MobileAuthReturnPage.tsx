import React, { useEffect, useMemo } from 'react';
import { LAWAIH_TOKENS } from '../theme/tokens';

export const MobileAuthReturnPage: React.FC = () => {
  const deepLinkUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'com.zainaxes.tafarrus://auth/callback';
    return `com.zainaxes.tafarrus://auth/callback${window.location.search || ''}${window.location.hash || ''}`;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        window.location.href = deepLinkUrl;
      } catch {
        // Fallback handled by manual button below
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [deepLinkUrl]);

  return (
    <div
      style={{
        minHeight: '100dvh',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        color: LAWAIH_TOKENS.textPrimary,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        fontFamily: LAWAIH_TOKENS.fontSans,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          backgroundColor: LAWAIH_TOKENS.bgElevated,
          border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
          borderRadius: 16,
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 16,
          boxShadow: LAWAIH_TOKENS.shadowLg,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderStrong}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M9 6v12h6.5"
              stroke={LAWAIH_TOKENS.textPrimary}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}>
          Signed in to Taffarus
        </h1>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: LAWAIH_TOKENS.textSecondary }}>
          Returning you to the Taffarus app. If your browser did not switch back, tap Open Taffarus App.
        </p>

        <a
          href={deepLinkUrl}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: 46,
            borderRadius: 9999,
            backgroundColor: LAWAIH_TOKENS.accentPrimary,
            color: LAWAIH_TOKENS.accentOnPrimary,
            fontSize: 14,
            fontWeight: 600,
            textDecoration: 'none',
            letterSpacing: '0.02em',
          }}
        >
          Open Taffarus App
        </a>
      </div>
    </div>
  );
};
