/**
 * Taffarus Internationalization & Script Isolation Engine — Phase 5 (Final)
 * Vault-Safe Language Error Boundary (`src/modules/language/components/LanguageErrorBoundary.tsx`)
 *
 * Crash-Safety & Vault Preservation Contract:
 *  - Isolates unexpected language/render errors so the entire Taffarus app never white-screens.
 *  - Provides a 1-tap `Reset Language Settings & Reload` action that clears ONLY
 *    `lawaih_lang_prefs_v1` — strictly preserving ALL user vaults (`saved_ayahs`,
 *    `saved_hadiths`, `saved_masail`, `shortlist`, and authentication tokens).
 */

import React from 'react';
import { LAWAIH_TOKENS } from '../../../theme/tokens';
import { LAWAIH_LANG_PREFS_STORAGE_KEY } from '../storage/languagePersistence';

export interface MinimalRemovableStorage {
  removeItem(key: string): void;
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
}

export interface MinimalAsyncRemovableStorage {
  removeItem?(key: string): Promise<void> | void;
}

export interface LanguageErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional storage override (defaults to `globalThis.localStorage`). */
  storage?: MinimalRemovableStorage | null;
  /** Optional cross-platform async storage adapter (Expo AsyncStorage / Tauri Store). */
  asyncStorageAdapter?: MinimalAsyncRemovableStorage | null;
  /** Optional reload handler (defaults to safe `window.location.reload()` in browsers). */
  onReload?: () => void;
  /** Optional error hook for external telemetry. */
  onError?: (error: Error, info: React.ErrorInfo) => void;
  /** Optional initial error state (for deterministic fallback previews & testing). */
  initialError?: Error | null;
}

export interface LanguageErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Safely clears ONLY `lawaih_lang_prefs_v1` while strictly preserving every other key
 * in local/async storage (`lawaih_saved_ayahs`, `lawaih_shortlist`, auth tokens, etc.).
 */
export function resetOnlyLanguagePreferences(
  storage?: MinimalRemovableStorage | null,
  asyncStorageAdapter?: MinimalAsyncRemovableStorage | null
): void {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? globalThis.localStorage
        : null;

  if (targetStorage) {
    try {
      targetStorage.removeItem(LAWAIH_LANG_PREFS_STORAGE_KEY);
    } catch {
      // Never throw inside error recovery
    }
  }

  if (asyncStorageAdapter && typeof asyncStorageAdapter.removeItem === 'function') {
    try {
      const maybePromise = asyncStorageAdapter.removeItem(LAWAIH_LANG_PREFS_STORAGE_KEY);
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        void (maybePromise as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Never throw inside error recovery
    }
  }
}

export class LanguageErrorBoundary extends React.Component<
  LanguageErrorBoundaryProps,
  LanguageErrorBoundaryState
> {
  constructor(props: LanguageErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: Boolean(props.initialError),
      error: props.initialError ?? null,
    };
  }

  static getDerivedStateFromError(error: Error): LanguageErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  handleResetAndReload = (): void => {
    resetOnlyLanguagePreferences(this.props.storage, this.props.asyncStorageAdapter);

    this.setState({ hasError: false, error: null });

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
        data-testid="language-error-boundary-fallback"
        style={{
          minHeight: '100dvh',
          width: '100%',
          backgroundColor: LAWAIH_TOKENS.bgCanvas,
          color: LAWAIH_TOKENS.textPrimary,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 16px',
          boxSizing: 'border-box',
          fontFamily: LAWAIH_TOKENS.fontSans,
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 16,
            padding: '24px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            boxShadow: LAWAIH_TOKENS.shadowMd,
            boxSizing: 'border-box',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 18,
              lineHeight: 1.35,
              fontWeight: 600,
              color: LAWAIH_TOKENS.textHeading,
            }}
          >
            Language settings need recovery
          </h2>

          <p
            style={{
              margin: 0,
              fontSize: 14,
              lineHeight: 1.6,
              color: LAWAIH_TOKENS.textSecondary,
            }}
          >
            A display issue interrupted this screen. Resetting language preferences restores
            defaults and keeps your saved Ayahs, Hadiths, Masail, and Name Shortlist safe.
          </p>

          <button
            type="button"
            data-testid="language-error-reset-btn"
            onClick={this.handleResetAndReload}
            style={{
              width: '100%',
              minHeight: 46,
              padding: '12px 16px',
              borderRadius: 8,
              border: `1px solid ${LAWAIH_TOKENS.accentPrimary}`,
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              color: LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Reset Language Settings &amp; Reload
          </button>
        </div>
      </div>
    );
  }
}
