/**
 * Taffarus Creator Studio Design Tokens
 *
 * Strictly shares the Taffarus web player pure monochrome palette & font stack
 * from `src/theme/tokens.ts` (`THEME_PALETTES` & `LAWAIH_TOKENS`).
 * Zero zinc/slate drift. Tabular numerals on every numeric cell;
 * dir="auto" + generous line-height on Arabic/Urdu.
 */

import type React from 'react';
import { LAWAIH_TOKENS, THEME_PALETTES } from '../theme/tokens';

export type StudioThemeMode = 'dark' | 'light';

export interface StudioPalette {
  mode: StudioThemeMode;
  canvas: string;
  sidebar: string;
  surface1: string;
  surface2: string;
  hover: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentOn: string;
  positive: string;
  negative: string;
  chartGrid: string;
  chartCompare: string;
  fontSans: string;
  fontArabic: string;
  fontUrdu: string;
}

export const STUDIO_DARK: StudioPalette = {
  mode: 'dark',
  canvas: THEME_PALETTES.dark.bgCanvas,
  sidebar: THEME_PALETTES.dark.bgVoid,
  surface1: THEME_PALETTES.dark.bgEditorial,
  surface2: THEME_PALETTES.dark.bgElevated,
  hover: THEME_PALETTES.dark.bgSurfaceHover,
  border: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(255, 255, 255, 0.22)',
  textPrimary: THEME_PALETTES.dark.textPrimary,
  textSecondary: THEME_PALETTES.dark.textSecondary,
  textMuted: THEME_PALETTES.dark.textSubdued,
  accent: THEME_PALETTES.dark.accentPrimary,
  accentOn: THEME_PALETTES.dark.accentOnPrimary,
  positive: THEME_PALETTES.dark.textPrimary,
  negative: THEME_PALETTES.dark.textSecondary,
  chartGrid: 'rgba(255, 255, 255, 0.08)',
  chartCompare: '#8A8A8A',
  fontSans: LAWAIH_TOKENS.fontSans,
  fontArabic: LAWAIH_TOKENS.fontArabic,
  fontUrdu: LAWAIH_TOKENS.fontUrdu,
};

export const STUDIO_LIGHT: StudioPalette = {
  mode: 'light',
  canvas: THEME_PALETTES.light.bgCanvas,
  sidebar: THEME_PALETTES.light.bgSidebar,
  surface1: THEME_PALETTES.light.bgElevated,
  surface2: THEME_PALETTES.light.bgSurface,
  hover: THEME_PALETTES.light.bgSurfaceHover,
  border: 'rgba(0, 0, 0, 0.10)',
  borderStrong: 'rgba(0, 0, 0, 0.24)',
  textPrimary: THEME_PALETTES.light.textPrimary,
  textSecondary: THEME_PALETTES.light.textSecondary,
  textMuted: THEME_PALETTES.light.textSubdued,
  accent: THEME_PALETTES.light.accentPrimary,
  accentOn: THEME_PALETTES.light.accentOnPrimary,
  positive: THEME_PALETTES.light.textHeading,
  negative: THEME_PALETTES.light.textSecondary,
  chartGrid: 'rgba(0, 0, 0, 0.08)',
  chartCompare: '#6B6B6B',
  fontSans: LAWAIH_TOKENS.fontSans,
  fontArabic: LAWAIH_TOKENS.fontArabic,
  fontUrdu: LAWAIH_TOKENS.fontUrdu,
};

export function getStudioPalette(mode: StudioThemeMode): StudioPalette {
  return mode === 'light' ? STUDIO_LIGHT : STUDIO_DARK;
}

export const STUDIO_MOTION = '150ms cubic-bezier(0.2, 0, 0, 1)';

const RTL_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsRtlScript(text?: string | null): boolean {
  if (!text) return false;
  return RTL_SCRIPT_RE.test(text);
}

export function getTitleTypographyStyle(text?: string | null): React.CSSProperties {
  const rtl = containsRtlScript(text);
  return {
    lineHeight: rtl ? 2.25 : 1.35,
    fontFamily: rtl
      ? "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', sans-serif"
      : 'inherit',
  };
}

export function formatStudioInt(value: number | null | undefined): string {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return n.toLocaleString('en-US');
}

export function formatStudioCompact(value: number | null | undefined): string {
  const n = Math.max(0, Math.round(Number(value) || 0));
  if (n < 1_000) return String(n);
  if (n < 1_000_000) {
    const k = n / 1_000;
    return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K`;
  }
  const m = n / 1_000_000;
  return `${m >= 100 ? Math.round(m) : Number(m.toFixed(1))}M`;
}

export function formatStudioHours(seconds: number | null | undefined): string {
  const hrs = Math.max(0, (Number(seconds) || 0) / 3600);
  if (hrs >= 100) return `${Math.round(hrs).toLocaleString('en-US')}`;
  return hrs.toFixed(1);
}

export function formatStudioDuration(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function computeCtrPercent(clicks: number, impressions: number): number {
  const imp = Number(impressions) || 0;
  if (imp <= 0) return 0;
  return Number((((Number(clicks) || 0) / imp) * 100).toFixed(2));
}

export function computeDeltaPercent(current: number, previous: number): number | null {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev <= 0 && cur <= 0) return 0;
  if (prev <= 0) return null;
  return Number((((cur - prev) / prev) * 100).toFixed(1));
}

export function formatDeltaLabel(current: number, previous: number): {
  text: string;
  direction: 'up' | 'down' | 'flat';
} {
  const delta = computeDeltaPercent(current, previous);
  if (delta === null) {
    return current > 0 ? { text: '+100%', direction: 'up' } : { text: '0%', direction: 'flat' };
  }
  if (delta > 0) return { text: `+${delta}%`, direction: 'up' };
  if (delta < 0) return { text: `${delta}%`, direction: 'down' };
  return { text: '0%', direction: 'flat' };
}
