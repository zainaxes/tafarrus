import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, View, Text, Pressable } from 'react-native';
import { TadabburBridgeProvider } from './TadabburBridgeProvider';
import type { TadabburBridge } from './bridge';
import type { SurahPackContent } from './types';
import {
  loadTadabburTheme,
  saveTadabburTheme,
  type TadabburColorScheme,
  type TadabburSpace,
} from './tadabburState';
import { applyWebThemeMode, getResolvedPalette } from '../../theme/tokens';
import { useWebThemeMode } from '../../theme/useWebThemeMode';
import { TadabburRouter } from './hub/TadabburRouter';
import { TadabburQuranReader } from './TadabburQuranReader';
import { TadabburHadithSpace } from './TadabburHadithSpace';
import { TadabburMasailSpace } from './TadabburMasailSpace';

export interface TadabburRouteState {
  space: TadabburSpace;
  surah?: number;
  ayah?: number;
  page?: number;
  fromReminder?: boolean;
  masailSlug?: string;
}

export function parseTadabburSubPath(subPath: string, search = ''): TadabburRouteState {
  const [rawPath, inlineQuery = ''] = (subPath || '/').split('?');
  const queryString = inlineQuery || (search ? search.replace(/^\?/, '') : '');
  let page: number | undefined;
  let fromReminder = false;

  if (queryString) {
    try {
      const params = new URLSearchParams(queryString);
      const rawPage = params.get('page');
      if (rawPage) {
        const parsedPage = Number.parseInt(rawPage, 10);
        if (Number.isInteger(parsedPage) && parsedPage >= 1) page = parsedPage;
      }
      fromReminder = params.get('from') === 'reminder';
    } catch {
      // ignore malformed query string
    }
  }

  const clean = (rawPath || '/').replace(/^\/+|\/+$/g, '');
  if (!clean) return { space: 'quran', page, fromReminder };
  const parts = clean.split('/').filter(Boolean);
  const head = (parts[0] || '').toLowerCase();

  if (head === 'hadith' || head === 'ahadith') return { space: 'hadith' };
  if (head === 'fiqh' || head === 'masail') return { space: 'masail', masailSlug: parts[1] };
  if (head === 'guide') return { space: 'quran' };
  if (head === 'quran') {
    const s = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
    const a = parts[2] ? Number.parseInt(parts[2], 10) : undefined;
    return {
      space: 'quran',
      surah: s && Number.isInteger(s) && s >= 1 && s <= 114 ? s : undefined,
      ayah: a && Number.isInteger(a) && a >= 1 ? a : undefined,
      page,
      fromReminder,
    };
  }

  const surahNum = Number.parseInt(parts[0], 10);
  const ayahNum = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
  if (Number.isInteger(surahNum) && surahNum >= 1 && surahNum <= 114) {
    return {
      space: 'quran',
      surah: surahNum,
      ayah: ayahNum && Number.isInteger(ayahNum) && ayahNum >= 1 ? ayahNum : undefined,
      page,
      fromReminder,
    };
  }
  return { space: 'quran', page, fromReminder };
}

export interface TadabburAppProps {
  bridge: TadabburBridge;
  subPath?: string;
  packContent?: SurahPackContent | null;
  onNavigateApp?: (path: string) => void;
  onOpenCompanionTools?: (initialTab?: 'salah' | 'tasbih' | 'hijri') => void;
  renderMasailPublic?: (slug?: string) => React.ReactNode;
  renderAdminConsole?: (mode: 'verify' | 'masail') => React.ReactNode;
}

const SPACES: ReadonlyArray<{ id: TadabburSpace; label: string; path: string }> = [
  { id: 'quran', label: 'Quran', path: '/tadabbur/quran' },
  { id: 'hadith', label: 'Hadith', path: '/tadabbur/hadith' },
  { id: 'masail', label: 'Fiqh', path: '/tadabbur/fiqh' },
];

export const TadabburApp: React.FC<TadabburAppProps> = ({
  bridge,
  subPath = '/',
  onNavigateApp,
  onOpenCompanionTools,
}) => {
  const parsed = useMemo(() => {
    const search =
      Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.search : '';
    return parseTadabburSubPath(subPath, search);
  }, [subPath]);
  const [activeSpace, setActiveSpace] = useState<TadabburSpace>(parsed.space);
  const webTheme = useWebThemeMode();
  const [nativeTheme, setNativeTheme] = useState(loadTadabburTheme);
  const theme = Platform.OS === 'web' ? webTheme : nativeTheme;

  useEffect(() => {
    setActiveSpace(parsed.space);
  }, [parsed.space]);

  const palette = getResolvedPalette(theme);

  const handleToggleTheme = useCallback(() => {
    const next: TadabburColorScheme = theme === 'dark' ? 'light' : 'dark';
    if (Platform.OS === 'web') applyWebThemeMode(next);
    else setNativeTheme(next);
    saveTadabburTheme(next);
  }, [theme]);

  const handleSwitchSpace = useCallback(
    (space: TadabburSpace, path: string) => {
      setActiveSpace(space);
      onNavigateApp?.(path);
    },
    [onNavigateApp]
  );

  const handleBackToLawaih = useCallback(() => {
    if (onNavigateApp) {
      onNavigateApp('/');
    } else {
      bridge.onNavigateBack();
    }
  }, [onNavigateApp, bridge]);

  const handlePlayExternalTrack = useCallback(
    async (trackId: string, startSec: number) => {
      try {
        const lease = await bridge.media.acquireFocus();
        try {
          await bridge.media.playExternalTrack({
            trackId,
            startSec: Math.max(0, Math.floor(startSec)),
            leaseId: lease.leaseId,
          });
        } finally {
          lease.release();
        }
      } catch {
        // Non-fatal fallback if host player lease fails
      }
    },
    [bridge]
  );

  if (Platform.OS !== 'web') {
    return (
      <TadabburBridgeProvider bridge={bridge}>
        <View style={{ flex: 1, backgroundColor: palette.bgCanvas }}>
          <View
            style={{
              height: 52,
              paddingHorizontal: 16,
              borderBottomWidth: 1,
              borderBottomColor: palette.borderSubtle,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Pressable
              onPress={handleBackToLawaih}
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
              hitSlop={8}
            >
              <Text style={{ color: palette.textSecondary, fontSize: 13 }}>← Home</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {SPACES.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => handleSwitchSpace(s.id, s.path)}
                  accessibilityRole="button"
                  accessibilityLabel={s.label}
                  accessibilityState={{ selected: activeSpace === s.id }}
                  hitSlop={8}
                >
                  <Text
                    style={{
                      color: activeSpace === s.id ? palette.textPrimary : palette.textSubdued,
                      fontWeight: activeSpace === s.id ? '600' : '400',
                      fontSize: 13,
                    }}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={handleToggleTheme}
              accessibilityRole="button"
              accessibilityLabel={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              hitSlop={8}
            >
              <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                {theme === 'dark' ? 'Light' : 'Dark'}
              </Text>
            </Pressable>
          </View>
          {activeSpace === 'quran' ? (
            <TadabburQuranReader
              theme={theme}
              initialSurah={parsed.surah}
              initialAyah={parsed.ayah}
              initialPage={parsed.page}
              fromReminder={parsed.fromReminder}
            />
          ) : activeSpace === 'hadith' ? (
            <TadabburHadithSpace theme={theme} />
          ) : (
            <TadabburMasailSpace
              theme={theme}
              initialSlug={parsed.masailSlug}
            />
          )}
        </View>
      </TadabburBridgeProvider>
    );
  }

  return (
    <TadabburBridgeProvider bridge={bridge}>
      <TadabburRouter
        basePath={bridge.config.routeBase || '/tadabbur'}
        apiBaseUrl={bridge.config.apiBaseUrl}
        packBaseUrl={bridge.config.packBaseUrl}
        subPath={subPath}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onNavigateApp={onNavigateApp}
        onOpenCompanionTools={onOpenCompanionTools}
        onExitToHost={handleBackToLawaih}
        onPauseHostAudio={bridge.media.pauseExternalAudio}
        onPlayExternalTrack={handlePlayExternalTrack}
        requestWakeLock={bridge.requestWakeLock}
      />
    </TadabburBridgeProvider>
  );
};

export default TadabburApp;
