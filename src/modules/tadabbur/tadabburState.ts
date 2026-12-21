/**
 * Taffarus Tadabbur — Dual Theme Tokens & Persistent Reader State
 *
 * Neutral controls follow the app theme. Classical readers have separate paper choices.
 */

import { safeParseJsonArray } from '../../types/fetchResult';

export type TadabburColorScheme = 'dark' | 'light';
export type TadabburSpace = 'quran' | 'hadith' | 'masail';
export type TranslationLanguage = 'ur' | 'en';

export interface TadabburThemeTokens {
  mode: TadabburColorScheme;
  bg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  modalBackdrop: string;
  floatingBg: string;
  floatingText: string;
  floatingBorder: string;
  dangerText: string;
  dangerBg: string;
}

export const TADABBUR_PALETTE: Record<TadabburColorScheme, TadabburThemeTokens> = {
  dark: {
    mode: 'dark',
    bg: '#0F0F0F',
    surface: '#181818',
    surfaceSubtle: '#242424',
    border: 'rgba(255, 255, 255, 0.38)',
    borderStrong: '#D4D4D4',
    text: '#F5F5F5',
    textSecondary: '#C7C7C7',
    textMuted: '#A3A3A3',
    accent: '#F5F5F5',
    accentText: '#F5F5F5',
    accentSoft: 'rgba(255, 255, 255, 0.16)',
    modalBackdrop: 'rgba(0, 0, 0, 0.72)',
    floatingBg: '#242424',
    floatingText: '#F5F5F5',
    floatingBorder: 'rgba(255, 255, 255, 0.46)',
    dangerText: '#FFFFFF',
    dangerBg: '#2E2E2E',
  },
  light: {
    mode: 'light',
    bg: '#F5F5F5',
    surface: '#FFFFFF',
    surfaceSubtle: '#EBEBEB',
    border: 'rgba(0, 0, 0, 0.46)',
    borderStrong: '#262626',
    text: '#121212',
    textSecondary: '#404040',
    textMuted: '#525252',
    accent: '#121212',
    accentText: '#121212',
    accentSoft: 'rgba(0, 0, 0, 0.10)',
    modalBackdrop: 'rgba(0, 0, 0, 0.56)',
    floatingBg: '#FFFFFF',
    floatingText: '#121212',
    floatingBorder: 'rgba(0, 0, 0, 0.46)',
    dangerText: '#000000',
    dangerBg: '#E0E0E0',
  },
};

export interface MushafBookmark {
  key: string; // e.g. "1:5"
  surah: number;
  ayah: number;
  surahName: string;
  arabicSnippet: string;
  createdAt: number;
}

const KEY_THEME = 'lawaih_tadabbur_theme_v2';
const KEY_DEMO_SEEN = 'lawaih_tadabbur_demo_seen_v2';
const KEY_BOOKMARKS = 'lawaih_tadabbur_bookmarks_v2';
const KEY_LAST_POS = 'lawaih_tadabbur_last_pos_v2';

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadTadabburTheme(): TadabburColorScheme {
  const st = safeStorage();
  const raw = st?.getItem(KEY_THEME);
  return raw === 'light' ? 'light' : 'dark';
}

export function saveTadabburTheme(mode: TadabburColorScheme): void {
  safeStorage()?.setItem(KEY_THEME, mode);
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('lawaih-tadabbur-theme', { detail: mode }));
    }
  } catch {
    // ignore
  }
}

export function hasSeenTadabburDemo(): boolean {
  return safeStorage()?.getItem(KEY_DEMO_SEEN) === '1';
}

export function markTadabburDemoSeen(): void {
  safeStorage()?.setItem(KEY_DEMO_SEEN, '1');
}

export function loadMushafBookmarks(): MushafBookmark[] {
  const raw = safeStorage()?.getItem(KEY_BOOKMARKS);
  return safeParseJsonArray<MushafBookmark>(raw);
}

export function toggleMushafBookmark(
  existing: MushafBookmark[],
  item: Omit<MushafBookmark, 'createdAt'>
): { next: MushafBookmark[]; added: boolean } {
  const has = existing.some((b) => b.key === item.key);
  const next = has
    ? existing.filter((b) => b.key !== item.key)
    : [{ ...item, createdAt: Date.now() }, ...existing];
  safeStorage()?.setItem(KEY_BOOKMARKS, JSON.stringify(next));
  return { next, added: !has };
}

export function loadLastMushafPosition(): { surah: number; pageIndex: number } {
  const raw = safeStorage()?.getItem(KEY_LAST_POS);
  if (!raw) return { surah: 1, pageIndex: 0 };
  try {
    const parsed = JSON.parse(raw);
    const surah = Number(parsed?.surah);
    const pageIndex = Number(parsed?.pageIndex);
    if (Number.isInteger(surah) && surah >= 1 && surah <= 114 && Number.isInteger(pageIndex) && pageIndex >= 0) {
      return { surah, pageIndex };
    }
  } catch {
    // ignore
  }
  return { surah: 1, pageIndex: 0 };
}

export function saveLastMushafPosition(surah: number, pageIndex: number): void {
  safeStorage()?.setItem(KEY_LAST_POS, JSON.stringify({ surah, pageIndex }));
}
