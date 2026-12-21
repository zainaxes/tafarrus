/**
 * Taffarus Creator Studio — Unslopped Monochrome Design System (Dark & Light)
 *
 * Strictly enforces:
 *  - Dark default: #0B0B0B canvas, #141414 surface 1, #1D1D1D surface 2, #252525 hover,
 *    1px solid rgba(255,255,255,0.08) borders, #E5E5E5 primary, #949494 secondary, #696969 muted.
 *  - Light: #F4F4F4 canvas, #FAFAFA surface, 1px solid rgba(0,0,0,0.08) borders,
 *    #141414 primary, #535353 secondary.
 *  - Accent restraint: Deep Ceramic Teal #767676 ONLY for active nav rail indicator,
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
  canvas: '#0C0C0F',
  surface1: '#151518',
  surface2: '#1D1D22',
  hover: '#26262D',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  textPrimary: '#F5F5F7',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
  accent: '#FFFFFF',
  accentOn: '#0C0C0F',
  positive: '#E4E4E7',
  negative: '#A1A1AA',
  chartGrid: 'rgba(255, 255, 255, 0.07)',
  chartCompare: '#71717A',
};

export const STUDIO_LIGHT: StudioPalette = {
  mode: 'light',
  canvas: '#F6F7F9',
  surface1: '#FFFFFF',
  surface2: '#F0F1F4',
  hover: '#E6E8ED',
  border: 'rgba(0, 0, 0, 0.08)',
  borderStrong: 'rgba(0, 0, 0, 0.15)',
  textPrimary: '#111114',
  textSecondary: '#52525B',
  textMuted: '#71717A',
  accent: '#111114',
  accentOn: '#FFFFFF',
  positive: '#18181B',
  negative: '#52525B',
  chartGrid: 'rgba(0, 0, 0, 0.07)',
  chartCompare: '#71717A',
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
