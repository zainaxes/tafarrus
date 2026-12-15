/**
 * Taffarus Tadabbur — Feature #4, Phase 4: Isolated Names Module Error Boundary
 *
 * Isolates render, virtualization, or IndexedDB failures inside the Islamic Names
 * module without crashing the parent Tadabbur shell.
 *
 * CRITICAL INVARIANT (Shortlist Safety):
 * `resetNamesCachePreservingShortlist()` clears ONLY `core_pack` and `letter_cache`
 * inside `lawaih_tadabbur_names_v1` — it NEVER deletes the database or touches the
 * user's saved `shortlist` object store.
 */

import React from 'react';
import { LAWAIH_TOKENS } from '../../../../theme/tokens';
import {
  NAMES_DB_NAME,
  NAMES_DB_VERSION,
  NAMES_STORE_CORE_PACK,
  NAMES_STORE_LETTER_CACHE,
  type NamesStorageAdapter,
} from '../storage/namesDb';

/**
 * Clears ONLY `core_pack` and `letter_cache` while strictly preserving `shortlist`.
 * Returns the list of cleared store identifiers.
 */
export async function resetNamesCachePreservingShortlist(
  storage?: NamesStorageAdapter
): Promise<string[]> {
  const cleared: string[] = [];

  if (storage) {
    try {
      await storage.clearCachePreservingShortlist();
      cleared.push(`adapter:${NAMES_STORE_CORE_PACK}`, `adapter:${NAMES_STORE_LETTER_CACHE}`);
    } catch {
      // Continue attempting direct IndexedDB store-level clear below
    }
  }

  const idb = globalThis.indexedDB;
  if (idb && typeof idb.open === 'function') {
    await new Promise<void>((resolve) => {
      try {
        const req = idb.open(NAMES_DB_NAME, NAMES_DB_VERSION);
        req.onsuccess = () => {
          const db = req.result;
          try {
            const targetStores = [NAMES_STORE_CORE_PACK, NAMES_STORE_LETTER_CACHE].filter((name) =>
              db.objectStoreNames.contains(name)
            );
            if (targetStores.length === 0) {
              db.close();
              resolve();
              return;
            }
            const tx = db.transaction(targetStores, 'readwrite');
            for (const storeName of targetStores) {
              tx.objectStore(storeName).clear();
            }
            tx.oncomplete = () => {
              cleared.push(...targetStores.map((s) => `${NAMES_DB_NAME}:${s}`));
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              resolve();
            };
          } catch {
            db.close();
            resolve();
          }
        };
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return cleared;
}

export interface NamesErrorBoundaryProps {
  children: React.ReactNode;
  storage?: NamesStorageAdapter;
  onResetComplete?: (clearedStores: string[]) => void;
}

export interface NamesErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isResetting: boolean;
  resetNonce: number;
}

export class NamesErrorBoundary extends React.Component<
  NamesErrorBoundaryProps,
  NamesErrorBoundaryState
> {
  constructor(props: NamesErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isResetting: false,
      resetNonce: 0,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<NamesErrorBoundaryState> {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Unexpected error inside Islamic Names library.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(_error: unknown, _info: React.ErrorInfo): void {
    // Error is strictly isolated inside the Islamic Names module boundary.
  }

  handleResetCacheAndReload = async (): Promise<void> => {
    this.setState({ isResetting: true });
    try {
      const cleared = await resetNamesCachePreservingShortlist(this.props.storage);
      this.props.onResetComplete?.(cleared);
    } finally {
      this.setState((prev) => ({
        hasError: false,
        errorMessage: '',
        isResetting: false,
        resetNonce: prev.resetNonce + 1,
      }));
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return (
        <React.Fragment key={this.state.resetNonce}>
          {this.props.children}
        </React.Fragment>
      );
    }

    return (
      <section
        className="nm-boundary-card"
        role="alert"
        aria-live="assertive"
        data-testid="names-error-boundary"
      >
        <style>{NAMES_BOUNDARY_STYLES}</style>
        <h2 className="nm-boundary-title">Names library recovery</h2>
        <p className="nm-boundary-copy">
          {this.state.errorMessage ||
            'A display or offline cache issue occurred. Resetting restores the names cache and keeps your saved shortlist.'}
        </p>
        <button
          type="button"
          className="nm-boundary-btn"
          disabled={this.state.isResetting}
          onClick={() => void this.handleResetCacheAndReload()}
          data-testid="names-error-reset-btn"
        >
          <span>
            {this.state.isResetting ? 'Resetting…' : 'Reset names cache and reload'}
          </span>
        </button>
      </section>
    );
  }
}

const NAMES_BOUNDARY_STYLES = `
.nm-boundary-card {
  max-width: 440px;
  margin: 32px auto;
  padding: 24px 20px;
  border-radius: 12px;
  border: 1px solid ${LAWAIH_TOKENS.borderSubtle};
  background: ${LAWAIH_TOKENS.bgElevated};
  color: ${LAWAIH_TOKENS.textPrimary};
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
}

.nm-boundary-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.nm-boundary-copy {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: ${LAWAIH_TOKENS.textSecondary};
  max-width: 38ch;
}

.nm-boundary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  margin-top: 4px;
  border-radius: 8px;
  border: 1px solid ${LAWAIH_TOKENS.borderStrong};
  background: ${LAWAIH_TOKENS.bgSurface};
  color: ${LAWAIH_TOKENS.textPrimary};
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1), border-color 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.nm-boundary-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
`;
