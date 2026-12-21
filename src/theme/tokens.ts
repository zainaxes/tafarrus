import { Platform } from 'react-native';

export type TaffarusThemeMode = 'light' | 'dark';

export const THEME_PALETTES = {
  light: {
    // Strictly Monochrome Light Surface Ladder (Pure Grayscale, R=G=B)
    bgVoid: '#F5F5F5',
    bgSidebar: '#EBEBEB',
    bgBase: '#F5F5F5',
    bgCanvas: '#F5F5F5',
    bgFlyout: '#FFFFFF',
    bgSurface: '#EBEBEB',
    bgSurfaceHover: '#E0E0E0',
    bgEditorial: '#EBEBEB',
    bgElevated: '#FFFFFF',
    bgCharcoal: '#E0E0E0',
    bgOverlay: 'rgba(0, 0, 0, 0.56)',
    bgInverse: '#121212',
    textInverse: '#FFFFFF',

    // Monochrome Actions & Functional States (WCAG 2.1 AA/AAA)
    accentPrimary: '#121212',
    accentPrimaryHover: '#262626',
    accentPrimaryActive: '#000000',
    accentOnPrimary: '#FFFFFF',
    accentRing: 'rgba(0, 0, 0, 0.55)',
    accentWarm: '#404040',
    accentLive: '#000000',
    accentVerified: '#121212',

    // Monochrome Semantic States (paired with icons, border styles & explicit text labels)
    stateDanger: '#000000',
    stateDangerSurface: '#E0E0E0',
    stateSuccess: '#121212',
    stateSuccessSurface: '#EBEBEB',
    stateWarning: '#262626',
    stateWarningSurface: '#F0F0F0',

    // High-Contrast Ink Hierarchy (WCAG AAA >= 7:1 on canvas/elevated, AA+ everywhere)
    textPrimary: '#121212',
    textHeading: '#000000',
    textEmphasis: '#000000',
    textSecondary: '#404040',
    textSubdued: '#525252',

    // High-Contrast Borders & Focus (WCAG 1.4.11 >= 3:1 UI component contrast)
    borderSubtle: 'rgba(0, 0, 0, 0.46)',
    borderHover: 'rgba(0, 0, 0, 0.65)',
    borderStrong: '#262626',
    borderFocus: '#000000',

    // Neutral Elevation Shadows
    shadowSm: '0 1px 2px rgba(0, 0, 0, 0.08)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.12), 0 1px 2px rgba(0, 0, 0, 0.06)',
    shadowLg: '0 16px 40px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.08)',
  },
  dark: {
    // Strictly Monochrome Dark Surface Ladder (Pure Grayscale, R=G=B)
    bgVoid: '#0F0F0F',
    bgSidebar: '#0F0F0F',
    bgBase: '#121212',
    bgCanvas: '#0F0F0F',
    bgFlyout: '#181818',
    bgSurface: '#181818',
    bgSurfaceHover: '#242424',
    bgEditorial: '#181818',
    bgElevated: '#1C1C1C',
    bgCharcoal: '#242424',
    bgOverlay: 'rgba(0, 0, 0, 0.76)',
    bgInverse: '#F5F5F5',
    textInverse: '#0F0F0F',

    // Inverted Monochrome Actions & Functional States (WCAG 2.1 AA/AAA)
    accentPrimary: '#F5F5F5',
    accentPrimaryHover: '#D4D4D4',
    accentPrimaryActive: '#FFFFFF',
    accentOnPrimary: '#0F0F0F',
    accentRing: 'rgba(255, 255, 255, 0.55)',
    accentWarm: '#C7C7C7',
    accentLive: '#FFFFFF',
    accentVerified: '#F5F5F5',

    // Monochrome Semantic States (paired with icons, border styles & explicit text labels)
    stateDanger: '#FFFFFF',
    stateDangerSurface: '#2E2E2E',
    stateSuccess: '#F5F5F5',
    stateSuccessSurface: '#242424',
    stateWarning: '#E5E5E5',
    stateWarningSurface: '#292929',

    // High-Contrast Off-White Ink Hierarchy (WCAG AAA >= 7:1 on canvas/base)
    textPrimary: '#F5F5F5',
    textHeading: '#FFFFFF',
    textEmphasis: '#FFFFFF',
    textSecondary: '#C7C7C7',
    textSubdued: '#A3A3A3',

    // High-Contrast Borders & Focus (WCAG 1.4.11 >= 3:1 UI component contrast)
    borderSubtle: 'rgba(255, 255, 255, 0.38)',
    borderHover: 'rgba(255, 255, 255, 0.58)',
    borderStrong: '#D4D4D4',
    borderFocus: '#FFFFFF',

    // Neutral Elevation Shadows
    shadowSm: '0 1px 2px rgba(0, 0, 0, 0.4)',
    shadowMd: '0 6px 20px rgba(0, 0, 0, 0.56), 0 1px 3px rgba(0, 0, 0, 0.36)',
    shadowLg: '0 20px 48px rgba(0, 0, 0, 0.72), 0 4px 12px rgba(0, 0, 0, 0.48)',
  },
} as const;

export type ThemePaletteKey = keyof typeof THEME_PALETTES.light;
export type ThemePalette = Record<ThemePaletteKey, string>;

export function tokenKeyToCssVar(key: string): string {
  return `--taffarus-${key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;
}

export const THEME_STORAGE_KEY = 'taffarus_theme_mode';

export function getStoredThemeMode(): TaffarusThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function getResolvedPalette(mode?: TaffarusThemeMode): ThemePalette {
  const resolvedMode = mode ?? getStoredThemeMode();
  return THEME_PALETTES[resolvedMode];
}

export function applyWebThemeMode(mode: TaffarusThemeMode, persist = true): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', mode);
  root.style.colorScheme = mode;
  const metaTheme = document.querySelector('meta[name="theme-color"]:not([media])');
  if (metaTheme) {
    metaTheme.setAttribute('content', THEME_PALETTES[mode].bgVoid);
  }
  if (!persist) return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function buildThemeTokens(): ThemePalette {
  const isWeb = Platform.OS === 'web';
  const result = {} as ThemePalette;
  (Object.keys(THEME_PALETTES.light) as ThemePaletteKey[]).forEach((key) => {
    const fallback = THEME_PALETTES.light[key];
    result[key] = isWeb ? `var(${tokenKeyToCssVar(key)}, ${fallback})` : fallback;
  });
  return result;
}

export const TYPE = {
  xs: { fontSize: 11, lineHeight: 16 },
  sm: { fontSize: 12, lineHeight: 16 },
  base: { fontSize: 13, lineHeight: 18 },
  md: { fontSize: 14, lineHeight: 20 },
  lg: { fontSize: 16, lineHeight: 24 },
  xl: { fontSize: 18, lineHeight: 24 },
  '2xl': { fontSize: 20, lineHeight: 28 },
  '3xl': { fontSize: 24, lineHeight: 32 },
  '4xl': { fontSize: 32, lineHeight: 40 },
  '5xl': { fontSize: 40, lineHeight: 48 },
} as const;

export const WEIGHT = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

export const LETTER_SPACING = {
  display: -0.02,
  heading: -0.01,
  body: 0,
} as const;

export const SPACE = {
  0: 0,
  0.5: 2,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 9999,
} as const;

export const MOTION = {
  fast: 120,
  base: 180,
  slow: 260,
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

export const LAWAIH_TOKENS = {
  ...buildThemeTokens(),

  // Editorial Radii
  radiusThumbSm: RADIUS.xs,
  radiusCard: RADIUS.sm,
  radiusPanel: RADIUS.md,
  radiusPill: RADIUS.pill,

  // Typography
  fontSans:
    "'Inter', 'Noto Sans Arabic', 'Noto Sans Thaana', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Kohinoor Devanagari', 'Nirmala UI', 'Mangal', 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  fontArabic: "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif",
  fontUrdu: "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif",
} as const;

export const BIDI_TEXT_STYLE = {
  unicodeBidi: 'plaintext' as const,
};

export const TABULAR_NUMS_STYLE = {
  fontVariantNumeric: 'tabular-nums' as const,
};
