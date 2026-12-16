/**
 * Taffarus Phase 3 — Telemetry Identity, Session & Surface Manager
 *
 * - Persistent anonymous `visitor_id` in localStorage (safe in-memory fallback).
 * - Fresh per-playback `session_id` UUID on every track play start.
 * - Deterministic `app_surface` detection (`web | android | desktop_tauri | embed`).
 * - Dual-language reader (`app_language`, `content_language`) synced with Taffarus preferences.
 */

import type { AppSurface } from '../../shared/telemetry';

export const VISITOR_ID_KEY = 'taffarus_visitor_id_v1';

let memoryVisitorId: string | null = null;

function makeUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  const hex = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

export function getVisitorId(storage?: Pick<Storage, 'getItem' | 'setItem'> | null): string {
  if (memoryVisitorId && !storage) return memoryVisitorId;
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;

  if (store) {
    try {
      const existing = store.getItem(VISITOR_ID_KEY);
      if (existing && existing.trim()) {
        if (!storage) memoryVisitorId = existing.trim();
        return existing.trim();
      }
      const created = makeUuid();
      store.setItem(VISITOR_ID_KEY, created);
      if (!storage) memoryVisitorId = created;
      return created;
    } catch {
      // Private browsing / quota blocked
    }
  }

  const fallback = memoryVisitorId || makeUuid();
  if (!storage) memoryVisitorId = fallback;
  return fallback;
}

export function createPlaybackSessionId(): string {
  return makeUuid();
}

export function detectAppSurface(pathnameOverride?: string): AppSurface {
  try {
    const pathname =
      pathnameOverride ??
      (typeof window !== 'undefined' ? window.location?.pathname || '' : '');
    if (pathname.startsWith('/embed/')) return 'embed';
    if (typeof window !== 'undefined') {
      const w = window as any;
      if (Boolean(w.__TAURI__ || w.__TAURI_INTERNALS__)) return 'desktop_tauri';
      const cap = w.Capacitor;
      if (cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android') {
        return 'android';
      }
    }
  } catch {
    // fallback to web
  }
  return 'web';
}

export function readDualLanguages(
  storage?: Pick<Storage, 'getItem'> | null
): { appLanguage: string; contentLanguage: string } {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;

  let appLanguage = 'en';
  let contentLanguage = 'ur';

  if (store) {
    try {
      const unifiedRaw =
        store.getItem('taffarus_lang_prefs_v1') ||
        store.getItem('tafarrus_lang_prefs_v1') ||
        store.getItem('lawaih_lang_prefs_v1');
      if (unifiedRaw) {
        const parsed = JSON.parse(unifiedRaw);
        if (typeof parsed?.appLanguage === 'string' && parsed.appLanguage.trim()) {
          appLanguage = parsed.appLanguage.trim().slice(0, 12);
        }
        if (typeof parsed?.contentLanguage === 'string' && parsed.contentLanguage.trim()) {
          contentLanguage = parsed.contentLanguage.trim().slice(0, 12);
        }
      }
      const directApp = store.getItem('appLanguage');
      const directContent = store.getItem('contentLanguage');
      if (directApp && directApp.trim()) appLanguage = directApp.trim().slice(0, 12);
      if (directContent && directContent.trim()) contentLanguage = directContent.trim().slice(0, 12);
    } catch {
      // use defaults
    }
  }

  return { appLanguage, contentLanguage };
}

export function extractReferrerDomain(referrerOverride?: string): string {
  try {
    const ref =
      referrerOverride !== undefined
        ? referrerOverride
        : typeof document !== 'undefined'
        ? document.referrer || ''
        : '';
    if (!ref) return '';
    const host = new URL(ref).hostname.toLowerCase();
    return host.slice(0, 128);
  } catch {
    return '';
  }
}
