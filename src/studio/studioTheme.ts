/**
 * Taffarus Creator Studio — Unslopped Monochrome Design System (Dark & Light)
 *
 * Strictly enforces:
 *  - Dark default: #0A0B0C canvas, #141416 surface 1, #1C1D20 surface 2, #242528 hover,
 *    1px solid rgba(255,255,255,0.08) borders, #E5E5E7 primary, #8E9696 secondary, #636A6A muted.
 *  - Light: #F4F4F5 canvas, #FAFAFA surface, 1px solid rgba(0,0,0,0.08) borders,
 *    #141416 primary, #52525B secondary.
 *  - Accent restraint: Deep Ceramic Teal #348888 ONLY for active nav rail indicator,
 *    live pulse dot, primary chart series line, and primary CTA button.
 *  - Tabular numerals on every numeric cell; dir="auto" + line-height 2.2 on Arabic/Urdu.
 */

import type React from 'react';

export type StudioThemeMode = 'dark' | 'light';

export interface StudioPalette {
  mode: StudioThemeMode;
  canvas: string;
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
}

export const STUDIO_DARK: StudioPalette = {
  mode: 'dark',
  canvas: '#0A0B0C',
  surface1: '#141416',
  surface2: '#1C1D20',
  hover: '#242528',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  textPrimary: '#E5E5E7',
  textSecondary: '#8E9696',
  textMuted: '#636A6A',
  accent: '#348888',
  accentOn: '#FFFFFF',
  positive: '#4ADE80',
  negative: '#F87171',
  chartGrid: 'rgba(255, 255, 255, 0.06)',
  chartCompare: '#636A6A',
};

export const STUDIO_LIGHT: StudioPalette = {
  mode: 'light',
  canvas: '#F4F4F5',
  surface1: '#FAFAFA',
  surface2: '#EFEFF1',
  hover: '#E4E4E7',
  border: 'rgba(0, 0, 0, 0.08)',
  borderStrong: 'rgba(0, 0, 0, 0.16)',
  textPrimary: '#141416',
  textSecondary: '#52525B',
  textMuted: '#71717A',
  accent: '#348888',
  accentOn: '#FFFFFF',
  positive: '#16A34A',
  negative: '#DC2626',
  chartGrid: 'rgba(0, 0, 0, 0.07)',
  chartCompare: '#A1A1AA',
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
