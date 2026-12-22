/**
 * Taffarus Tadabbur — Global 13-Language Context, Dual Persistence & Scoped RTL/LTR Wrapper
 *
 * Single source of truth mounted at the app level (`AppShell`):
 *   - Guest persistence: `localStorage` (`tadabbur_language`, `tadabbur_language_selected`)
 *   - Authenticated persistence: Supabase `user_metadata.tadabbur_language`
 *   - Deterministic login reconciliation via `reconcileLanguagePreference`
 *   - Scoped `<TadabburDirScope>` applies `dir="rtl" | "ltr"` and `lang` to Tadabbur
 *     surfaces without disturbing the outer global media player bar.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { creatorSupabase } from '../services/creatorService';
import {
  DEFAULT_TADABBUR_LANGUAGE,
  TADABBUR_LANGUAGES,
  TADABBUR_LANGUAGE_SELECTED_KEY,
  TADABBUR_LANGUAGE_STORAGE_KEY,
  formatTadabburNumber,
  getTadabburDictionary,
  getTadabburLanguageMeta,
  isValidTadabburLanguage,
  reconcileLanguagePreference,
  type TadabburDictionary,
  type TadabburLanguageCode,
  type TadabburLanguageMeta,
  type TadabburTextDirection,
} from '../modules/tadabbur/language/tadabburLanguageRegistry';
import {
  enqueueTadabburMetadataSync,
  readLocalPrefTimestamp,
  readRemotePrefTimestamp,
  reconcileTimestampedPreference,
  setTadabburAuthSyncActive,
  writeLocalPrefTimestamp,
} from '../modules/tadabbur/state/tadabburSyncLogic';
import {
  clearUnifiedReadingSyncSession,
  syncUnifiedReadingProgressWithSession,
} from '../modules/tadabbur/progress/unifiedReadingProgress';

export interface TadabburLanguageContextValue {
  language: TadabburLanguageCode;
  languageMeta: TadabburLanguageMeta;
  dir: TadabburTextDirection;
  isRtl: boolean;
  dict: TadabburDictionary;
  hasSelectedLanguage: boolean;
  isHydratingAuth: boolean;
  languages: readonly TadabburLanguageMeta[];
  selectLanguage: (code: TadabburLanguageCode) => void;
  formatNumber: (num: number | string) => string;
}

const supabaseMetadataExecutor = (data: Record<string, unknown>) =>
  creatorSupabase.auth.updateUser({ data });

function readLocalLanguageState(): {
  language: TadabburLanguageCode;
  hasSelected: boolean;
  updatedAt: number;
} {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { language: DEFAULT_TADABBUR_LANGUAGE, hasSelected: false, updatedAt: 0 };
    }
    const storedLang = window.localStorage.getItem(TADABBUR_LANGUAGE_STORAGE_KEY);
    const storedSelected = window.localStorage.getItem(TADABBUR_LANGUAGE_SELECTED_KEY);
    if (isValidTadabburLanguage(storedLang)) {
      return {
        language: storedLang,
        hasSelected: storedSelected === 'true' || storedSelected === '1',
        updatedAt: readLocalPrefTimestamp(TADABBUR_LANGUAGE_STORAGE_KEY),
      };
    }
  } catch {
    // ignore storage access errors
  }
  return { language: DEFAULT_TADABBUR_LANGUAGE, hasSelected: false, updatedAt: 0 };
}

function writeLocalLanguageState(code: TadabburLanguageCode, updatedAt = Date.now()): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(TADABBUR_LANGUAGE_STORAGE_KEY, code);
    window.localStorage.setItem(TADABBUR_LANGUAGE_SELECTED_KEY, 'true');
    writeLocalPrefTimestamp(TADABBUR_LANGUAGE_STORAGE_KEY, updatedAt);
  } catch {
    // ignore storage access errors
  }
}

const DEFAULT_META = getTadabburLanguageMeta(DEFAULT_TADABBUR_LANGUAGE);
const DEFAULT_DICT = getTadabburDictionary(DEFAULT_TADABBUR_LANGUAGE);

const TadabburLanguageContext = createContext<TadabburLanguageContextValue>({
  language: DEFAULT_TADABBUR_LANGUAGE,
  languageMeta: DEFAULT_META,
  dir: DEFAULT_META.dir,
  isRtl: DEFAULT_META.dir === 'rtl',
  dict: DEFAULT_DICT,
  hasSelectedLanguage: false,
  isHydratingAuth: false,
  languages: TADABBUR_LANGUAGES,
  selectLanguage: () => {},
  formatNumber: (num) => formatTadabburNumber(num, DEFAULT_TADABBUR_LANGUAGE),
});

export const TadabburLanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const initial = useMemo(() => readLocalLanguageState(), []);
  const [language, setLanguage] = useState<TadabburLanguageCode>(initial.language);
  const [hasSelectedLanguage, setHasSelectedLanguage] = useState<boolean>(
    initial.hasSelected
  );
  const [isHydratingAuth, setIsHydratingAuth] = useState<boolean>(false);

  const hasAuthSessionRef = useRef<boolean>(false);
  const languageRef = useRef<TadabburLanguageCode>(language);
  languageRef.current = language;
  const hasSelectedRef = useRef<boolean>(hasSelectedLanguage);
  hasSelectedRef.current = hasSelectedLanguage;

  const pushLanguageToSupabase = useCallback(
    (code: TadabburLanguageCode, updatedAt = Date.now()) => {
      enqueueTadabburMetadataSync(
        'tadabbur_language',
        code,
        updatedAt,
        supabaseMetadataExecutor,
        hasAuthSessionRef.current
      );
    },
    []
  );

  const reconcileWithSession = useCallback(
    (
      session: {
        user?: { user_metadata?: Record<string, unknown> | null } | null;
      } | null
    ) => {
      const signedIn = Boolean(session?.user);
      hasAuthSessionRef.current = signedIn;
      const meta = (session?.user?.user_metadata ?? null) as Record<string, unknown> | null;

      setTadabburAuthSyncActive(signedIn, meta, supabaseMetadataExecutor);

      if (!signedIn) {
        // Sign-out: clear account sync bindings while preserving guest language cleanly
        clearUnifiedReadingSyncSession();
        return;
      }

      // Sync unified Continue Reading progress with authenticated account
      syncUnifiedReadingProgressWithSession(meta, supabaseMetadataExecutor);

      const remoteLang =
        meta && typeof meta.tadabbur_language === 'string' && isValidTadabburLanguage(meta.tadabbur_language)
          ? meta.tadabbur_language
          : null;
      const remoteTs = readRemotePrefTimestamp(meta, 'tadabbur_language');

      const local = readLocalLanguageState();
      if (local.hasSelected && remoteLang) {
        const lww = reconcileTimestampedPreference<TadabburLanguageCode>({
          hasLocal: true,
          localValue: local.language,
          localUpdatedAt: local.updatedAt,
          hasRemote: true,
          remoteValue: remoteLang,
          remoteUpdatedAt: remoteTs,
        });
        if (lww.resolvedValue) {
          setLanguage(lww.resolvedValue);
          setHasSelectedLanguage(true);
          if (lww.action === 'apply_remote') {
            writeLocalLanguageState(lww.resolvedValue, lww.resolvedUpdatedAt);
          } else if (lww.action === 'push_remote') {
            pushLanguageToSupabase(lww.resolvedValue, lww.resolvedUpdatedAt);
          }
        }
        return;
      }

      const decision = reconcileLanguagePreference({
        localLanguage: local.hasSelected ? local.language : null,
        localSelected: local.hasSelected,
        accountLanguage: remoteLang,
      });

      if (decision.hasSelected) {
        const resolvedTs =
          decision.shouldWriteLocal
            ? remoteTs || Date.now()
            : local.updatedAt || Date.now();
        setLanguage(decision.resolvedLanguage);
        setHasSelectedLanguage(true);
        if (decision.shouldWriteLocal) {
          writeLocalLanguageState(decision.resolvedLanguage, resolvedTs);
        }
        if (decision.shouldPushAccount) {
          pushLanguageToSupabase(decision.resolvedLanguage, resolvedTs);
        }
      }
    },
    [pushLanguageToSupabase]
  );

  useEffect(() => {
    let active = true;
    setIsHydratingAuth(true);

    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        reconcileWithSession(data?.session ?? null);
      })
      .catch(() => {
        // Offline / guest fallback
      })
      .finally(() => {
        if (active) setIsHydratingAuth(false);
      });

    const { data: authSub } = creatorSupabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return;
        reconcileWithSession(nextSession ?? null);
      }
    );

    const onStorage = (ev: StorageEvent) => {
      if (
        ev.key === null ||
        ev.key === TADABBUR_LANGUAGE_STORAGE_KEY ||
        ev.key === TADABBUR_LANGUAGE_SELECTED_KEY
      ) {
        const next = readLocalLanguageState();
        setLanguage(next.language);
        setHasSelectedLanguage(next.hasSelected);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }, [reconcileWithSession]);

  const selectLanguage = useCallback(
    (code: TadabburLanguageCode) => {
      if (!isValidTadabburLanguage(code)) return;
      const now = Date.now();
      setLanguage(code);
      setHasSelectedLanguage(true);
      writeLocalLanguageState(code, now);
      pushLanguageToSupabase(code, now);
    },
    [pushLanguageToSupabase]
  );

  const languageMeta = useMemo(
    () => getTadabburLanguageMeta(language),
    [language]
  );

  const dict = useMemo(() => getTadabburDictionary(language), [language]);

  const formatNumber = useCallback(
    (num: number | string) => formatTadabburNumber(num, language),
    [language]
  );

  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = language;
    }
  }, [language]);

  const value = useMemo<TadabburLanguageContextValue>(
    () => ({
      language,
      languageMeta,
      dir: languageMeta.dir,
      isRtl: languageMeta.dir === 'rtl',
      dict,
      hasSelectedLanguage,
      isHydratingAuth,
      languages: TADABBUR_LANGUAGES,
      selectLanguage,
      formatNumber,
    }),
    [
      language,
      languageMeta,
      dict,
      hasSelectedLanguage,
      isHydratingAuth,
      selectLanguage,
      formatNumber,
    ]
  );

  return (
    <TadabburLanguageContext.Provider value={value}>
      {children}
    </TadabburLanguageContext.Provider>
  );
};

export function useTadabburLanguage(): TadabburLanguageContextValue {
  return useContext(TadabburLanguageContext);
}

/**
 * Reusable Scoped Directional Container (`dir="rtl" | "ltr"`) for Tadabbur Hub
 * and Phases 3–5 Classical Index & Reader views. Keeps the outer Taffarus audio
 * player bar untouched while mirroring all Tadabbur UI cleanly.
 */
export interface TadabburDirScopeProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
}

export const TadabburDirScope: React.FC<TadabburDirScopeProps> = ({
  children,
  className,
  style,
  testId = 'tadabbur-dir-scope',
}) => {
  const { language, languageMeta, dir } = useTadabburLanguage();
  return (
    <div
      data-testid={testId}
      data-tadabbur-lang={language}
      data-tadabbur-dir={dir}
      dir={dir}
      lang={language}
      className={className}
      style={
        {
          '--tadabbur-ui-font': languageMeta.fontFamily,
          ...style,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
};
