import { LAWAIH_TOKENS } from '../../../../theme/tokens';
/**
 * Taffarus Tadabbur — Quran Pillar Phase 4 (Final)
 * Vault-Safe Quran R2 Error Boundary
 * (`src/modules/tadabbur/quran/components/QuranR2ErrorBoundary.tsx`)
 *
 * Crash-Safety & Vault Preservation Contract:
 *  - Catches unexpected Quran R2 pack decode/render errors inside Taffarus's calm
 *    Obsidian Black (`#0B0B0B` / `#141414`) & Deep Ceramic Teal (`#767676`) surface.
 *  - Offers 1-tap `Reset Quran Pack Cache & Reload` calling `clearQuranPackCacheOnly()`
 *    strictly on `lawaih_tadabbur_quran_r2_v1` — leaving `saved_ayahs`, `continue_quran`,
 *    study notes, and all other user vaults 100% untouched.
 */

import React from 'react';
import { quranOfflineDb, type QuranOfflineDb } from '../storage/quranOfflineDb';

export interface QuranR2ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional IndexedDB override (defaults to `quranOfflineDb`). */
  db?: QuranOfflineDb;
  /** Optional reload handler (defaults to safe `window.location.reload()` in browsers). */
  onReload?: () => void;
  /** Optional error callback. */
  onError?: (error: Error, info: React.ErrorInfo) => void;
  /** Optional initial error state for deterministic fallback verification & testing. */
  initialError?: Error | null;
}

export interface QuranR2ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  isResetting: boolean;
}

/**
 * Safely clears ONLY the isolated Quran R2 pack cache (`lawaih_tadabbur_quran_r2_v1`)
 * while strictly preserving `saved_ayahs`, `continue_quran`, notes, and language preferences.
 */
export async function resetQuranPackCacheSafely(
  db: QuranOfflineDb = quranOfflineDb
): Promise<void> {
  try {
    await db.clearQuranPackCacheOnly();
  } catch {
    // Never throw inside error recovery
  }
}

export class QuranR2ErrorBoundary extends React.Component<
  QuranR2ErrorBoundaryProps,
  QuranR2ErrorBoundaryState
> {
  constructor(props: QuranR2ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: Boolean(props.initialError),
      error: props.initialError ?? null,
      isResetting: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<QuranR2ErrorBoundaryState> {
    return {
      hasError: true,
      error,
      isResetting: false,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  handleResetCacheAndReload = async (): Promise<void> => {
    this.setState({ isResetting: true });

    await resetQuranPackCacheSafely(this.props.db ?? quranOfflineDb);

    this.setState({ hasError: false, error: null, isResetting: false });

    if (typeof this.props.onReload === 'function') {
      this.props.onReload();
      return;
    }

    try {
      if (
        typeof globalThis !== 'undefined' &&
        'window' in globalThis &&
        globalThis.window &&
        globalThis.window.location &&
        typeof globalThis.window.location.reload === 'function'
      ) {
        globalThis.window.location.reload();
      }
    } catch {
      // Safe no-op in non-browser runtimes
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        dir="ltr"
        data-testid="quran-r2-error-boundary-fallback"
        style={{
          minHeight: '100dvh',
          width: '100%',
          backgroundColor: LAWAIH_TOKENS.bgBase,
          color: LAWAIH_TOKENS.textPrimary,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 20px',
          boxSizing: 'border-box',
          fontFamily: 'var(--lawaih-font-ui, system-ui, -apple-system, sans-serif)',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 320,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 20,
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 15,
              lineHeight: 1.5,
              fontWeight: 500,
              color: LAWAIH_TOKENS.textPrimary,
              letterSpacing: '-0.01em',
            }}
          >
            Unable to open this page.
          </p>

          <button
            type="button"
            data-testid="quran-r2-error-reset-btn"
            disabled={this.state.isResetting}
            onClick={() => {
              void this.handleResetCacheAndReload();
            }}
            style={{
              minHeight: 40,
              padding: '0 20px',
              borderRadius: 4,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.textPrimary,
              color: LAWAIH_TOKENS.bgBase,
              fontSize: 13,
              fontWeight: 500,
              cursor: this.state.isResetting ? 'wait' : 'pointer',
            }}
          >
            {this.state.isResetting ? 'Reloading…' : 'Reload'}
          </button>
        </div>
      </div>
    );
  }
}
