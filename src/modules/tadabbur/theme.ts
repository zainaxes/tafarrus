/**
 * Taffarus Tadabbur — Design Tokens (Exact EXPERIENCE.md specification)
 *
 * Quiet reading surface:
 * - Zero marketing hero, fake status badges, glass overlays, or ambient animations
 * - 4px spacing rhythm, 760px max reading column, 44px minimum touch targets
 * - WCAG 2.2 AA contrast (>= 4.5:1 for primary & muted text)
 * - Zero letter-spacing on Arabic (lh 2.1, 24–56px, default 32px) and Urdu (lh 2.5, 16–36px, default 20px)
 */

import type { TadabburThemeMode } from './types';

export interface TadabburPalette {
  mode: TadabburThemeMode;
  surface: string;
  elevated: string;
  text: string;
  muted: string;
  accent: string;
  selection: string;
  border: string;
  focusRing: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;
}

export const TADABBUR_THEMES: Record<TadabburThemeMode, TadabburPalette> = {
  dark: {
    mode: 'dark',
    surface: '#0F0F0F',
    elevated: '#181818',
    text: '#F5F5F5',
    muted: '#C7C7C7',
    accent: '#F5F5F5',
    selection: '#2B2B2B',
    border: 'rgba(255, 255, 255, 0.38)',
    focusRing: '#FFFFFF',
    dangerBg: '#262626',
    dangerBorder: '#FFFFFF',
    dangerText: '#FFFFFF',
  },
  paper: {
    mode: 'paper',
    surface: '#F5F5F5',
    elevated: '#FFFFFF',
    text: '#121212',
    muted: '#404040',
    accent: '#121212',
    selection: '#E0E0E0',
    border: 'rgba(0, 0, 0, 0.46)',
    focusRing: '#000000',
    dangerBg: '#E0E0E0',
    dangerBorder: '#000000',
    dangerText: '#000000',
  },
};

export const READER_LAYOUT = {
  maxColumnWidth: 760,
  minTouchTarget: 44,
  rhythmUnit: 4,
  arabicSizeMin: 24,
  arabicSizeMax: 56,
  arabicSizeDefault: 32,
  arabicLineHeightRatio: 2.1,
  urduSizeMin: 16,
  urduSizeMax: 36,
  urduSizeDefault: 20,
  urduLineHeightRatio: 2.5,
} as const;

export function clampArabicSize(size: number): number {
  return Math.max(READER_LAYOUT.arabicSizeMin, Math.min(READER_LAYOUT.arabicSizeMax, Math.round(size)));
}

export function clampUrduSize(size: number): number {
  return Math.max(READER_LAYOUT.urduSizeMin, Math.min(READER_LAYOUT.urduSizeMax, Math.round(size)));
}

export const WAQF_LEGEND: ReadonlyArray<{ symbol: string; name: string; guidance: string }> = [
  { symbol: 'مـ', name: 'Waqf Lazim', guidance: 'Mandatory pause to preserve meaning.' },
  { symbol: 'لا', name: 'La Waqf', guidance: 'Do not stop unless out of breath; continue reading.' },
  { symbol: 'ج', name: 'Waqf Jaiz', guidance: 'Permissible to pause or continue.' },
  { symbol: 'ط', name: 'Waqf Mutlaq', guidance: 'Preferred pause at a complete thought.' },
  { symbol: 'صلى', name: 'Al-Wasl Awla', guidance: 'Continuing is better, though pausing is allowed.' },
  { symbol: 'قلى', name: 'Al-Waqf Awla', guidance: 'Pausing is better, though continuing is allowed.' },
];
