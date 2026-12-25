import { Platform } from 'react-native';
import {
  formatCollectionDuration,
  formatDuration,
  formatPosition,
} from '../utils/formatDuration';
import {
  LAWAIH_TOKENS,
  BIDI_TEXT_STYLE,
  TABULAR_NUMS_STYLE,
  TYPE,
  WEIGHT,
  SPACE,
  RADIUS,
  MOTION,
  LETTER_SPACING,
  THEME_PALETTES,
  getResolvedPalette,
} from '../theme/tokens';
import { Z_INDEX, Z_LAYERS } from '../theme/zIndex';

export {
  formatCollectionDuration,
  formatDuration,
  formatPosition,
  LAWAIH_TOKENS,
  BIDI_TEXT_STYLE,
  TABULAR_NUMS_STYLE,
  TYPE,
  WEIGHT,
  SPACE,
  RADIUS,
  MOTION,
  LETTER_SPACING,
  THEME_PALETTES,
  getResolvedPalette,
  Z_INDEX,
  Z_LAYERS,
};

/**
 * ENCORE aliases mapped 1-to-1 to Taffarus's theme-aware monochrome surface ladder and WCAG AA tokens.
 * Preserves existing import names across components while resolving via CSS variables on web.
 */
export const ENCORE = {
  // Surface Elevation Ladder
  bgVoid: LAWAIH_TOKENS.bgVoid,
  bgBlack: LAWAIH_TOKENS.bgVoid,
  bgSidebar: LAWAIH_TOKENS.bgSidebar,
  bgBase: LAWAIH_TOKENS.bgBase,
  bgCanvas: LAWAIH_TOKENS.bgCanvas,
  bgFlyout: LAWAIH_TOKENS.bgFlyout,
  bgSurface: LAWAIH_TOKENS.bgSurface,
  bgSurfaceHover: LAWAIH_TOKENS.bgSurfaceHover,
  bgEditorial: LAWAIH_TOKENS.bgEditorial,
  bgElevated: LAWAIH_TOKENS.bgElevated,
  bgElevatedHover: LAWAIH_TOKENS.bgCharcoal,
  bgCardSolid: LAWAIH_TOKENS.bgCharcoal,
  bgCardSolidHover: LAWAIH_TOKENS.bgElevated,
  bgCharcoal: LAWAIH_TOKENS.bgCharcoal,
  bgChip: LAWAIH_TOKENS.bgCharcoal,
  bgOverlay: LAWAIH_TOKENS.bgOverlay,
  bgInverse: LAWAIH_TOKENS.bgInverse,
  textInverse: LAWAIH_TOKENS.textInverse,

  // Monochrome Actions & Functional States
  accentPrimary: LAWAIH_TOKENS.accentPrimary,
  accentPrimaryHover: LAWAIH_TOKENS.accentPrimaryHover,
  accentOnPrimary: LAWAIH_TOKENS.accentOnPrimary,
  accentGreen: LAWAIH_TOKENS.accentPrimary,
  accentGreenHover: LAWAIH_TOKENS.accentPrimaryHover,
  accentTeal: LAWAIH_TOKENS.accentPrimary,
  accentTealHover: LAWAIH_TOKENS.accentPrimaryHover,
  accentTealActive: LAWAIH_TOKENS.accentPrimaryActive,
  accentTealSurface: LAWAIH_TOKENS.bgEditorial,
  accentTealRing: LAWAIH_TOKENS.accentRing,
  accentWarm: LAWAIH_TOKENS.accentWarm,
  accentLive: LAWAIH_TOKENS.accentLive,
  accentVerified: LAWAIH_TOKENS.accentVerified,

  // Semantic State Tokens
  stateDanger: LAWAIH_TOKENS.stateDanger,
  stateDangerSurface: LAWAIH_TOKENS.stateDangerSurface,
  stateSuccess: LAWAIH_TOKENS.stateSuccess,
  stateSuccessSurface: LAWAIH_TOKENS.stateSuccessSurface,
  stateWarning: LAWAIH_TOKENS.stateWarning,
  stateWarningSurface: LAWAIH_TOKENS.stateWarningSurface,

  // WCAG AA Text Hierarchy
  textPrimary: LAWAIH_TOKENS.textPrimary,
  textHeading: LAWAIH_TOKENS.textHeading,
  textEmphasis: LAWAIH_TOKENS.textEmphasis,
  textSecondary: LAWAIH_TOKENS.textSecondary,
  textSubdued: LAWAIH_TOKENS.textSubdued,

  // Borders, Focus, Shadows & Radii
  borderSubtle: LAWAIH_TOKENS.borderSubtle,
  borderHover: LAWAIH_TOKENS.borderHover,
  borderStrong: LAWAIH_TOKENS.borderStrong,
  borderFocus: LAWAIH_TOKENS.borderFocus,
  shadowSm: LAWAIH_TOKENS.shadowSm,
  shadowMd: LAWAIH_TOKENS.shadowMd,
  shadowLg: LAWAIH_TOKENS.shadowLg,
  radiusPanel: LAWAIH_TOKENS.radiusPanel,
  radiusCard: LAWAIH_TOKENS.radiusCard,
  radiusThumbSm: LAWAIH_TOKENS.radiusThumbSm,
  radiusPill: LAWAIH_TOKENS.radiusPill,

  // Typography
  fontSans: LAWAIH_TOKENS.fontSans,
  fontArabic: LAWAIH_TOKENS.fontArabic,
  fontUrdu: LAWAIH_TOKENS.fontUrdu,

  // Scales
  TYPE,
  WEIGHT,
  SPACE,
  RADIUS,
  MOTION,
  LETTER_SPACING,
} as const;

const isWeb = Platform.OS === 'web';

const DOMINANT_PALETTE = [
  { rgb: '243, 243, 243', hex: isWeb ? 'var(--taffarus-bg-sidebar, #F3F3F3)' : '#F3F3F3' },
  { rgb: '242, 242, 242', hex: isWeb ? 'var(--taffarus-bg-elevated, #F2F2F2)' : '#F2F2F2' },
  { rgb: '250, 250, 250', hex: isWeb ? 'var(--taffarus-bg-canvas, #FAFAFA)' : '#FAFAFA' },
  { rgb: '243, 243, 243', hex: isWeb ? 'var(--taffarus-bg-sidebar, #F3F3F3)' : '#F3F3F3' },
];

export function getDominantAccent(seed = 'lawaih'): { rgb: string; hex: string } {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return DOMINANT_PALETTE[h % DOMINANT_PALETTE.length];
}

export const BROWSE_TILE_COLORS = isWeb
  ? [
      'var(--taffarus-bg-canvas, #FAFAFA)',
      'var(--taffarus-bg-canvas, #FAFAFA)',
      'var(--taffarus-bg-canvas, #FAFAFA)',
      'var(--taffarus-bg-canvas, #FAFAFA)',
    ]
  : ['#FAFAFA', '#FAFAFA', '#FAFAFA', '#FAFAFA'];

export function isRtlText(value?: string | null): boolean {
  if (!value) return false;
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(value);
}

/**
 * Returns true only when the active application UI itself is in an RTL locale (ar/ur).
 * Track/card text alignment MUST follow the app UI direction, not per-string Arabic substrings.
 */
export function isAppUiRtl(): boolean {
  if (typeof document === 'undefined') return false;
  const htmlEl = document.documentElement;
  if (htmlEl.dir === 'rtl') return true;
  return /^(ar|ur)\b/i.test(htmlEl.lang || '');
}

export function getUiTextDir(): 'ltr' | 'rtl' {
  return isAppUiRtl() ? 'rtl' : 'ltr';
}

export function getUiTextAlign(): 'left' | 'right' {
  return isAppUiRtl() ? 'right' : 'left';
}

export function formatTrackDuration(
  seconds?: number | null,
  isLive = false
): string {
  return formatDuration(seconds, isLive);
}

export function slugifyLabel(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
