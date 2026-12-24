import { Platform } from 'react-native';

export type TaffarusThemeMode = 'light' | 'dark';

export const THEME_PALETTES = {
  light: {
    // Zero-Box Monochrome Light Canvas (#FAFAFA) & Flush Tonal Plane (#F3F3F3)
    bgVoid: '#FAFAFA',
    bgSidebar: '#F3F3F3',
    bgBase: '#FAFAFA',
    bgCanvas: '#FAFAFA',
    bgFlyout: '#FAFAFA',
    bgSurface: '#FAFAFA',
    bgSurfaceHover: 'rgba(0, 0, 0, 0.03)',
    bgEditorial: '#FAFAFA',
    bgElevated: '#F2F2F2',
    bgCharcoal: '#F3F3F3',
    bgOverlay: 'rgba(0, 0, 0, 0.4)',
    bgInverse: '#111111',
    textInverse: '#FAFAFA',

    // Monochrome Actions & Functional States
    accentPrimary: '#111111',
    accentPrimaryHover: '#222222',
    accentPrimaryActive: '#000000',
    accentOnPrimary: '#FAFAFA',
    accentRing: '#111111',
    accentWarm: '#666666',
    accentLive: '#111111',
    accentVerified: '#111111',

    // Monochrome Semantic States (typographic / zero-border)
    stateDanger: '#111111',
    stateDangerSurface: '#F3F3F3',
    stateSuccess: '#111111',
    stateSuccessSurface: '#F3F3F3',
    stateWarning: '#111111',
    stateWarningSurface: '#F3F3F3',

    // Pure Monochrome Ink Hierarchy
    textPrimary: '#111111',
    textHeading: '#111111',
    textEmphasis: '#111111',
    textSecondary: '#666666',
    textSubdued: '#999999',

    // Zero-Line Structural Tokens (focus preserved)
    borderSubtle: 'transparent',
    borderHover: 'transparent',
    borderStrong: 'transparent',
    borderFocus: '#111111',

    // Zero-Shadow Elevation Tokens
    shadowSm: 'none',
    shadowMd: 'none',
    shadowLg: 'none',
  },
  dark: {
    // Zero-Box Monochrome Dark Canvas (#0A0A0A) & Flush Tonal Plane (#111111)
    bgVoid: '#0A0A0A',
    bgSidebar: '#111111',
    bgBase: '#0A0A0A',
    bgCanvas: '#0A0A0A',
    bgFlyout: '#141414',
    bgSurface: '#0A0A0A',
    bgSurfaceHover: 'rgba(255, 255, 255, 0.04)',
    bgEditorial: '#0A0A0A',
    bgElevated: '#141414',
    bgCharcoal: '#141414',
    bgOverlay: 'rgba(0, 0, 0, 0.4)',
    bgInverse: '#FAFAFA',
    textInverse: '#0A0A0A',

    // Monochrome Actions & Functional States
    accentPrimary: '#FAFAFA',
    accentPrimaryHover: '#E5E5E5',
    accentPrimaryActive: '#FFFFFF',
    accentOnPrimary: '#0A0A0A',
    accentRing: '#FAFAFA',
    accentWarm: '#999999',
    accentLive: '#FAFAFA',
    accentVerified: '#FAFAFA',

    // Monochrome Semantic States (typographic / zero-border)
    stateDanger: '#FAFAFA',
    stateDangerSurface: '#141414',
    stateSuccess: '#FAFAFA',
    stateSuccessSurface: '#141414',
    stateWarning: '#FAFAFA',
    stateWarningSurface: '#141414',

    // Pure Monochrome Ink Hierarchy
    textPrimary: '#FAFAFA',
    textHeading: '#FAFAFA',
    textEmphasis: '#FAFAFA',
    textSecondary: '#999999',
    textSubdued: '#555555',

    // Zero-Line Structural Tokens (focus preserved)
    borderSubtle: 'transparent',
    borderHover: 'transparent',
    borderStrong: 'transparent',
    borderFocus: '#FAFAFA',

    // Zero-Shadow Elevation Tokens
    shadowSm: 'none',
    shadowMd: 'none',
    shadowLg: 'none',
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
  xs: 2,
  sm: 2,
  md: 4,
  lg: 4,
  xl: 4,
  pill: 4,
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
    "'Plus Jakarta Sans', 'Inter', 'Noto Sans Arabic', 'Noto Sans Thaana', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Kohinoor Devanagari', 'Nirmala UI', 'Mangal', 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  fontArabic: "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif",
  fontUrdu: "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif",
} as const;

export const BIDI_TEXT_STYLE = {
  unicodeBidi: 'plaintext' as const,
};

export const TABULAR_NUMS_STYLE = {
  fontVariantNumeric: 'tabular-nums' as const,
};
