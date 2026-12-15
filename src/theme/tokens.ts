import { Platform } from 'react-native';

export type TaffarusThemeMode = 'light' | 'dark';

export const THEME_PALETTES = {
  light: {
    // Light-Mode-First Monochrome Surface Ladder
    bgVoid: '#F4F4F2',
    bgSidebar: '#ECECE8',
    bgBase: '#F4F4F2',
    bgCanvas: '#F4F4F2',
    bgFlyout: '#FFFFFF',
    bgSurface: '#ECECE8',
    bgSurfaceHover: '#E4E4DF',
    bgEditorial: '#ECECE8',
    bgElevated: '#FFFFFF',
    bgCharcoal: '#E4E4DF',
    bgOverlay: 'rgba(17, 17, 17, 0.48)',
    bgInverse: '#111111',
    textInverse: '#FFFFFF',

    // Monochrome Actions & Functional States
    accentPrimary: '#111111',
    accentPrimaryHover: '#2B2B2E',
    accentPrimaryActive: '#000000',
    accentOnPrimary: '#FFFFFF',
    accentRing: 'rgba(17, 17, 17, 0.25)',
    accentWarm: '#4A4A4D',
    accentLive: '#B91C1C',
    accentVerified: '#111111',

    // Functional Semantic States (used only for real status/error/live states)
    stateDanger: '#B91C1C',
    stateDangerSurface: 'rgba(185, 28, 28, 0.08)',
    stateSuccess: '#15803D',
    stateSuccessSurface: 'rgba(21, 128, 61, 0.08)',
    stateWarning: '#854D0E',
    stateWarningSurface: 'rgba(133, 77, 14, 0.08)',

    // High-Contrast Ink Hierarchy (WCAG AA >= 4.5:1)
    textPrimary: '#111111',
    textHeading: '#111111',
    textEmphasis: '#000000',
    textSecondary: '#4A4A4D',
    textSubdued: '#5E5E63',

    // 1px Hairline Dividers & Focus
    borderSubtle: 'rgba(0, 0, 0, 0.08)',
    borderHover: 'rgba(0, 0, 0, 0.16)',
    borderStrong: 'rgba(0, 0, 0, 0.24)',
    borderFocus: 'rgba(17, 17, 17, 0.45)',

    // Neutral Elevation Shadows
    shadowSm: '0 1px 2px rgba(0, 0, 0, 0.05)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04)',
    shadowLg: '0 16px 40px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.06)',
  },
  dark: {
    // Toggleable Dark Monochrome Surface Ladder
    bgVoid: '#0F0F10',
    bgSidebar: '#0F0F10',
    bgBase: '#121213',
    bgCanvas: '#0F0F10',
    bgFlyout: '#18181A',
    bgSurface: '#18181A',
    bgSurfaceHover: '#222225',
    bgEditorial: '#18181A',
    bgElevated: '#1C1C1F',
    bgCharcoal: '#222225',
    bgOverlay: 'rgba(0, 0, 0, 0.72)',
    bgInverse: '#F4F4F5',
    textInverse: '#111111',

    // Inverted Monochrome Actions & Functional States
    accentPrimary: '#F4F4F5',
    accentPrimaryHover: '#D4D4D8',
    accentPrimaryActive: '#FFFFFF',
    accentOnPrimary: '#111111',
    accentRing: 'rgba(244, 244, 245, 0.28)',
    accentWarm: '#A1A1AA',
    accentLive: '#F87171',
    accentVerified: '#F4F4F5',

    // Functional Semantic States (WCAG AA on dark surfaces)
    stateDanger: '#F87171',
    stateDangerSurface: 'rgba(248, 113, 113, 0.12)',
    stateSuccess: '#4ADE80',
    stateSuccessSurface: 'rgba(74, 222, 128, 0.12)',
    stateWarning: '#FACC15',
    stateWarningSurface: 'rgba(250, 204, 21, 0.12)',

    // High-Contrast Off-White Ink Hierarchy (WCAG AA >= 4.5:1)
    textPrimary: '#F4F4F5',
    textHeading: '#F4F4F5',
    textEmphasis: '#FFFFFF',
    textSecondary: '#A1A1AA',
    textSubdued: '#8E8E96',

    // 1px Hairline Dividers & Focus
    borderSubtle: 'rgba(255, 255, 255, 0.08)',
    borderHover: 'rgba(255, 255, 255, 0.16)',
    borderStrong: 'rgba(255, 255, 255, 0.24)',
    borderFocus: 'rgba(244, 244, 245, 0.45)',

    // Neutral Elevation Shadows
    shadowSm: '0 1px 2px rgba(0, 0, 0, 0.32)',
    shadowMd: '0 6px 20px rgba(0, 0, 0, 0.48), 0 1px 3px rgba(0, 0, 0, 0.28)',
    shadowLg: '0 20px 48px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.4)',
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
    "'Inter', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Kohinoor Devanagari', 'Nirmala UI', 'Mangal', 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  fontArabic: "'Amiri Quran', 'Scheherazade New', 'Noto Naskh Arabic', serif",
  fontUrdu: "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif",
} as const;

export const BIDI_TEXT_STYLE = {
  unicodeBidi: 'plaintext' as const,
};

export const TABULAR_NUMS_STYLE = {
  fontVariantNumeric: 'tabular-nums' as const,
};
