// ============================================================================
// Tafarrus In-Flight Guest Save-Intent Preservation (`sessionStorage`, 15m TTL)
// Preserves Save / Like / Add-to-Playlist intent across sign-in so returning
// users never lose their track action or playback position.
// ============================================================================

export type PendingAuthIntentType =
  | 'save_track'
  | 'like_track'
  | 'add_to_playlist'
  | 'follow_creator';

export interface PendingAuthIntent {
  type: PendingAuthIntentType;
  trackId: string;
  entityId: string;
  playlistId?: string;
  collectionName?: string;
  returnPath: string;
  returnUrl: string;
  expiresAt: number;
}

export interface SavePendingAuthIntentInput {
  type: PendingAuthIntentType;
  trackId?: string;
  entityId?: string;
  playlistId?: string;
  collectionName?: string;
  returnPath?: string;
  returnUrl?: string;
  ttlMs?: number;
}

export const PENDING_AUTH_INTENT_KEY = 'tafarrus_pending_auth_intent_v1';
export const DEFAULT_INTENT_TTL_MS = 15 * 60_000; // 15 minutes

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
      return (globalThis as any).sessionStorage as StorageLike;
    }
  } catch {
    // Restricted WebView or private mode
  }
  return null;
}

function getCurrentPath(): string {
  try {
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.pathname || '/'}${window.location.search || ''}`;
    }
  } catch {
    // ignore
  }
  return '/';
}

function sanitizeReturnPath(raw?: string): string {
  const path = String(raw || '').trim();
  if (!path || !path.startsWith('/') || path.startsWith('//')) {
    return '/';
  }
  return path.slice(0, 512);
}

export function isPendingIntentExpired(
  intent: PendingAuthIntent,
  nowMs: number = Date.now()
): boolean {
  return !Number.isFinite(intent.expiresAt) || nowMs > intent.expiresAt;
}

/**
 * Stores a pending guest Like/Save/Follow/Add-to-Playlist intent in `sessionStorage`
 * with a 15-minute expiration TTL.
 */
export function savePendingAuthIntent(
  input: SavePendingAuthIntentInput,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs: number = Date.now()
): PendingAuthIntent | null {
  const resolvedId = String(input.entityId || input.trackId || '').trim();
  if (!resolvedId) return null;

  const ttlMs =
    typeof input.ttlMs === 'number' && Number.isFinite(input.ttlMs) && input.ttlMs > 0
      ? input.ttlMs
      : DEFAULT_INTENT_TTL_MS;

  const safePath = sanitizeReturnPath(input.returnPath || input.returnUrl || getCurrentPath());
  const intent: PendingAuthIntent = {
    type: input.type,
    trackId: resolvedId,
    entityId: resolvedId,
    ...(input.playlistId ? { playlistId: String(input.playlistId).trim() } : {}),
    ...(input.collectionName ? { collectionName: String(input.collectionName).trim().slice(0, 64) } : {}),
    returnPath: safePath,
    returnUrl: safePath,
    expiresAt: nowMs + ttlMs,
  };

  if (storage) {
    try {
      storage.setItem(PENDING_AUTH_INTENT_KEY, JSON.stringify(intent));
    } catch {
      // Ignore storage quota errors
    }
  }
  return intent;
}

/**
 * Reads the stored pending intent without clearing it.
 * Automatically purges expired or malformed records.
 */
export function peekPendingAuthIntent(
  storage: StorageLike | null = getDefaultStorage(),
  nowMs: number = Date.now()
): PendingAuthIntent | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_AUTH_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAuthIntent> | null;
    const resolvedId = String(parsed?.entityId || parsed?.trackId || '').trim();
    if (
      !parsed ||
      !resolvedId ||
      (parsed.type !== 'save_track' &&
        parsed.type !== 'like_track' &&
        parsed.type !== 'add_to_playlist' &&
        parsed.type !== 'follow_creator') ||
      typeof parsed.expiresAt !== 'number'
    ) {
      storage.removeItem(PENDING_AUTH_INTENT_KEY);
      return null;
    }

    const safePath = sanitizeReturnPath(parsed.returnPath || parsed.returnUrl);
    const intent: PendingAuthIntent = {
      type: parsed.type,
      trackId: resolvedId,
      entityId: resolvedId,
      ...(typeof parsed.playlistId === 'string' && parsed.playlistId.trim()
        ? { playlistId: parsed.playlistId.trim() }
        : {}),
      ...(typeof parsed.collectionName === 'string' && parsed.collectionName.trim()
        ? { collectionName: parsed.collectionName.trim().slice(0, 64) }
        : {}),
      returnPath: safePath,
      returnUrl: safePath,
      expiresAt: parsed.expiresAt,
    };

    if (isPendingIntentExpired(intent, nowMs)) {
      storage.removeItem(PENDING_AUTH_INTENT_KEY);
      return null;
    }

    return intent;
  } catch {
    try {
      storage.removeItem(PENDING_AUTH_INTENT_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

/**
 * Atomically reads and clears the pending auth intent so it is guaranteed
 * to execute at most once after sign-in completes.
 */
export function consumePendingAuthIntent(
  storage: StorageLike | null = getDefaultStorage(),
  nowMs: number = Date.now()
): PendingAuthIntent | null {
  const intent = peekPendingAuthIntent(storage, nowMs);
  clearPendingAuthIntent(storage);
  return intent;
}

export function clearPendingAuthIntent(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(PENDING_AUTH_INTENT_KEY);
  } catch {
    // ignore
  }
}
