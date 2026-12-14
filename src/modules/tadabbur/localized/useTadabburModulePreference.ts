/**
 * Taffarus Tadabbur Phase 5 — Persisted Module Preferences (`useTadabburModulePreference`)
 *
 * Persists reader toggles & density preferences (`ibadah_show_translation`,
 * `names_show_meaning`, `names_show_pronunciation`, `names_show_regional_spelling`,
 * `names_per_page_density`) in `localStorage`, syncs across tabs/components, and
 * silently syncs to Supabase `user_metadata` when signed in (matching `useReaderTheme`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { creatorSupabase } from '../../../services/creatorService';
import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  writeLocalPrefTimestamp,
} from '../state/tadabburSyncLogic';

const PREF_EVENT_PREFIX = 'taffarus:tadabbur-pref:';
const prefMetaExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

function readStoredPreference<T>(
  storageKey: string,
  defaultValue: T,
  validator: (value: unknown) => value is T
): { hasLocal: boolean; value: T } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { hasLocal: false, value: defaultValue };
    }
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return { hasLocal: false, value: defaultValue };
    const parsed: unknown = JSON.parse(raw);
    return validator(parsed)
      ? { hasLocal: true, value: parsed }
      : { hasLocal: false, value: defaultValue };
  } catch {
    return { hasLocal: false, value: defaultValue };
  }
}

function writeStoredPreference<T>(
  storageKey: string,
  value: T,
  updatedAt = Date.now()
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(storageKey, JSON.stringify(value));
    writeLocalPrefTimestamp(storageKey, updatedAt);
  } catch {
    // ignore restricted storage contexts
  }
}

export function isBooleanPref(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export type NamesPerPageDensity = 20 | 30 | 50;

export function isNamesPerPageDensity(value: unknown): value is NamesPerPageDensity {
  return value === 20 || value === 30 || value === 50;
}

export function useTadabburModulePreference<T>(
  storageKey: string,
  defaultValue: T,
  validator: (value: unknown) => value is T
): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValueState] = useState<T>(
    () => readStoredPreference(storageKey, defaultValue, validator).value
  );
  const hasAuthSessionRef = useRef<boolean>(false);

  const pushToProfile = useCallback(
    (next: T, updatedAt = Date.now()) => {
      enqueueTadabburMetadataSync(
        storageKey,
        next,
        updatedAt,
        prefMetaExecutor,
        hasAuthSessionRef.current
      );
    },
    [storageKey]
  );

  useEffect(() => {
    let active = true;

    const reconcileSession = (
      user: { user_metadata?: Record<string, unknown> | null } | null | undefined
    ) => {
      hasAuthSessionRef.current = Boolean(user);
      if (!user) return;
      const meta = (user.user_metadata ?? null) as Record<string, unknown> | null;
      const remote = meta?.[storageKey];
      const local = readStoredPreference(storageKey, defaultValue, validator);
      const hasRemote = validator(remote);

      const decision = reconcileTimestampedPreference<T>({
        hasLocal: local.hasLocal,
        localValue: local.hasLocal ? local.value : null,
        localUpdatedAt: readLocalPrefTimestamp(storageKey),
        hasRemote,
        remoteValue: hasRemote ? remote : null,
        remoteUpdatedAt: readRemotePrefTimestamp(meta, storageKey),
      });

      if (decision.action === 'apply_remote' && decision.resolvedValue !== null) {
        setValueState(decision.resolvedValue);
        writeStoredPreference(storageKey, decision.resolvedValue, decision.resolvedUpdatedAt);
      } else if (decision.action === 'push_remote' && decision.resolvedValue !== null) {
        pushToProfile(decision.resolvedValue, decision.resolvedUpdatedAt);
      }
    };

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileSession(data?.session?.user);
      })
      .catch(() => {
        // guest / offline mode
      });

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      reconcileSession(session?.user);
    });

    const eventName = `${PREF_EVENT_PREFIX}${storageKey}`;
    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<unknown>).detail;
      if (validator(detail)) {
        setValueState(detail);
      }
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === storageKey) {
        setValueState(readStoredPreference(storageKey, defaultValue, validator).value);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(eventName, onCustomSync as EventListener);
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener(eventName, onCustomSync as EventListener);
        window.removeEventListener('storage', onStorage);
      }
    };
  }, [storageKey, defaultValue, validator, pushToProfile]);

  const setValue = useCallback(
    (nextOrUpdater: T | ((prev: T) => T)) => {
      setValueState((prev) => {
        const next =
          typeof nextOrUpdater === 'function'
            ? (nextOrUpdater as (curr: T) => T)(prev)
            : nextOrUpdater;
        if (!validator(next)) return prev;
        const now = Date.now();
        writeStoredPreference(storageKey, next, now);
        pushToProfile(next, now);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent<T>(`${PREF_EVENT_PREFIX}${storageKey}`, { detail: next })
          );
        }
        return next;
      });
    },
    [storageKey, validator, pushToProfile]
  );

  return [value, setValue];
}
