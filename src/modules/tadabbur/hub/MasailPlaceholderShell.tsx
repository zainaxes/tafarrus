/**
 * Taffarus Tadabbur — Phase B Masail Mount Shell (/tadabbur/masail/*)
 *
 * Clean, minimal mount point with header, back navigation to Tadabbur Hub,
 * and direct access to Saved Masail so Phase B (30×5 Hanafi Masail engine)
 * drops straight in without refactoring Phase A.
 */

import React from 'react';
import { ENCORE } from '../../../constants/encoreTheme';
import type { TadabburColorScheme } from '../tadabburState';
import { useContinueStrip, useSavedMasail } from '../vaults/useTadabburVaults';

export interface MasailPlaceholderShellProps {
  theme: TadabburColorScheme;
  maslaId?: string;
  onBackToHub: () => void;
  onNavigateRelative: (relativePath: string) => void;
}

export const MasailPlaceholderShell: React.FC<MasailPlaceholderShellProps> = ({
  theme: _theme,
  maslaId,
  onBackToHub,
  onNavigateRelative,
}) => {
  const bg = ENCORE.bgCanvas;
  const surface = ENCORE.bgElevated;
  const border = ENCORE.borderSubtle;
  const heading = ENCORE.textPrimary;
  const secondary = ENCORE.textSecondary;
  const muted = ENCORE.textSubdued;

  const savedMasail = useSavedMasail();
  const { snapshot } = useContinueStrip();

  return (
    <div
      data-testid="masail-placeholder-shell"
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        overflowY: 'auto',
        backgroundColor: bg,
        color: heading,
        fontFamily: ENCORE.fontSans,
        padding: '20px clamp(16px, 4vw, 32px) calc(24px + env(safe-area-inset-bottom, 0px))',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button
              type="button"
              data-testid="masail-shell-back-hub"
              aria-label="Back to Tadabbur Hub"
              onClick={onBackToHub}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 36,
                padding: '0 12px 0 8px',
                borderRadius: 8,
                border: `1px solid ${border}`,
                background: 'transparent',
                color: secondary,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span aria-hidden="true">←</span>
              <span>Tadabbur</span>
            </button>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', color: heading }}>
              Fiqh
            </h1>
          </div>

          <button
            type="button"
            data-testid="masail-shell-open-saved"
            onClick={() => onNavigateRelative('/saved/fiqh')}
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 8,
              border: `1px solid ${border}`,
              backgroundColor: surface,
              color: secondary,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            Saved ({savedMasail.count})
          </button>
        </header>

        <section
          style={{
            padding: '32px 24px',
            borderRadius: 12,
            border: `1px solid ${border}`,
            backgroundColor: surface,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: heading }}>
            Verified Hanafi rulings
          </h2>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: secondary, maxWidth: 580 }}>
            Bahar-e-Shariat categories, sub-topics, and source citations will be available in the next release.
          </p>
          {maslaId ? (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: muted }}>
              Requested ruling ID: {maslaId}
            </p>
          ) : snapshot.masail.hasProgress ? (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: muted }}>
              Last location: {snapshot.masail.label}
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
};

export default MasailPlaceholderShell;
