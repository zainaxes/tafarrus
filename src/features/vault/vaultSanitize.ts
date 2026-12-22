/**
 * Taffarus Universal Vault — Pure Validation, Sanitization, Keys & LWW Merge Helpers
 *
 * Shared across VaultStore, VaultBackup, and unit tests.
 * Zero browser/React dependencies.
 */

import type {
  VaultBackupPayload,
  VaultCollection,
  VaultCollectionItem,
  VaultEntityType,
  VaultItem,
  VaultItemSnapshot,
  VaultRelation,
  VaultSummary,
} from './types';

export const VALID_VAULT_ENTITY_TYPES: ReadonlySet<VaultEntityType> = new Set<VaultEntityType>([
  'track',
  'clip',
  'ayah',
  'hadith',
  'fiqh',
  'dua',
  'baby_name',
  'book',
  'book_page',
  'poster',
]);

export const VALID_VAULT_RELATIONS: ReadonlySet<VaultRelation> = new Set<VaultRelation>([
  'like',
  'save',
  'bookmark',
  'last_read',
]);

export const TADABBUR_ENTITY_TYPES: ReadonlySet<VaultEntityType> = new Set<VaultEntityType>([
  'ayah',
  'hadith',
  'fiqh',
  'dua',
  'baby_name',
]);

export const BOOK_ENTITY_TYPES: ReadonlySet<VaultEntityType> = new Set<VaultEntityType>([
  'book',
  'book_page',
]);

const ALLOWED_DEEP_LINK_PREFIXES: readonly string[] = [
  '/track/',
  '/t/',
  '/clips',
  '/lamhat',
  '/tadabbur',
  '/quran',
  '/hadith',
  '/fiqh',
  '/masail',
  '/ibadah',
  '/names',
  '/book/',
  '/books',
  '/social-corner',
  '/social',
  '/saved',
  '/library',
  '/collection/',
  '/playlist/',
  '/release/',
  '/scholar/',
  '/creator/',
];

const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;
const UUID_LOOSE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function makeVaultItemKey(
  entityType: VaultEntityType,
  entityId: string,
  relation: VaultRelation
): string {
  return `${entityType}::${entityId}::${relation}`;
}

export function makeVaultEntityKey(entityType: VaultEntityType, entityId: string): string {
  return `${entityType}::${entityId}`;
}

export function makeCollectionItemKey(
  collectionId: string,
  entityType: VaultEntityType,
  entityId: string
): string {
  return `${collectionId}::${entityType}::${entityId}`;
}

export function generateUuidV4(): string {
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!ISO_TS_RE.test(value)) return false;
  return Number.isFinite(Date.parse(value));
}

export function normalizeIsoTimestamp(value: unknown, fallback?: string): string {
  if (typeof value === 'string' && isValidIsoTimestamp(value)) {
    return new Date(Date.parse(value)).toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toISOString();
  }
  return fallback || new Date().toISOString();
}

export function truncateClean(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

/**
 * Strictly validates that a deep link is an internal Taffarus route.
 * Rejects external URLs, protocol-relative URLs, javascript:/data: schemes,
 * backslashes, control characters, and non-allowlisted route prefixes.
 */
export function isSafeInternalDeepLink(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 400) return false;
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//')) return false;
  if (/[\\\r\n\0]/.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (lower.includes('javascript:') || lower.includes('data:') || lower.includes('vbscript:')) {
    return false;
  }

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return false;
  }
  if (decoded.startsWith('//') || decoded.includes('\\')) return false;
  const lowerDecoded = decoded.toLowerCase();
  if (
    lowerDecoded.includes('javascript:') ||
    lowerDecoded.includes('data:') ||
    lowerDecoded.includes('vbscript:')
  ) {
    return false;
  }

  const pathOnly = trimmed.split(/[?#]/, 1)[0] || '/';
  return ALLOWED_DEEP_LINK_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(prefix)
  );
}

export function isSafeThumbnailUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function defaultDeepLinkForEntity(
  entityType: VaultEntityType,
  entityId: string,
  pageNumber?: number
): string {
  const safeId = encodeURIComponent(entityId);
  switch (entityType) {
    case 'track':
      return `/track/${safeId}`;
    case 'clip':
      return `/clips/${safeId}`;
    case 'ayah': {
      const m = entityId.match(/^(?:surah:)?(\d{1,3}):(?:ayah:)?(\d{1,3})$/);
      if (m) return `/tadabbur/quran/${m[1]}/${m[2]}`;
      return '/tadabbur/quran';
    }
    case 'hadith': {
      const m = entityId.match(/^([^:]+):(.+)$/);
      if (m) return `/tadabbur/hadith/${encodeURIComponent(m[1])}/${encodeURIComponent(m[2])}`;
      return '/tadabbur/hadith';
    }
    case 'fiqh':
      return `/tadabbur/fiqh?masla=${safeId}`;
    case 'dua':
      return `/tadabbur/ibadah?dua=${safeId}`;
    case 'baby_name':
      return `/tadabbur/names?id=${safeId}`;
    case 'book':
      return `/book/${safeId}`;
    case 'book_page':
      return pageNumber && pageNumber > 0
        ? `/book/${safeId}?page=${Math.floor(pageNumber)}`
        : `/book/${safeId}`;
    case 'poster':
      return `/social-corner?post=${safeId}`;
    default:
      return '/saved';
  }
}

export function sanitizeSnapshot(
  raw: unknown,
  entityType: VaultEntityType,
  entityId: string,
  options?: { strictDeepLink?: boolean }
): VaultItemSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const title = truncateClean(obj.title, 180) || entityId;
  const subtitle = truncateClean(obj.subtitle, 140) || undefined;
  const excerpt = truncateClean(obj.excerpt, 160) || undefined;
  const thumbnail_url = isSafeThumbnailUrl(obj.thumbnail_url);
  const content_language = truncateClean(obj.content_language, 16) || undefined;

  const pageNumberRaw = Number(obj.page_number);
  const page_number =
    Number.isFinite(pageNumberRaw) && pageNumberRaw >= 1 && pageNumberRaw <= 50000
      ? Math.floor(pageNumberRaw)
      : undefined;

  const resumeRaw = Number(obj.resume_sec);
  const resume_sec =
    Number.isFinite(resumeRaw) && resumeRaw >= 0 && resumeRaw <= 86400
      ? Math.floor(resumeRaw)
      : undefined;

  const partRaw = Number(obj.part_number);
  const part_number =
    Number.isFinite(partRaw) && partRaw >= 1 && partRaw <= 5000
      ? Math.floor(partRaw)
      : undefined;

  let deep_link: string;
  if (isSafeInternalDeepLink(obj.deep_link)) {
    deep_link = obj.deep_link.trim();
  } else if (options?.strictDeepLink) {
    return null;
  } else {
    deep_link = defaultDeepLinkForEntity(entityType, entityId, page_number);
  }

  return {
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(excerpt ? { excerpt } : {}),
    ...(thumbnail_url ? { thumbnail_url } : {}),
    ...(content_language ? { content_language } : {}),
    deep_link,
    ...(resume_sec !== undefined ? { resume_sec } : {}),
    ...(page_number !== undefined ? { page_number } : {}),
    ...(part_number !== undefined ? { part_number } : {}),
  };
}

export function sanitizeVaultItem(
  raw: unknown,
  options?: { strictDeepLink?: boolean }
): VaultItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const entity_type = obj.entity_type as VaultEntityType;
  const relation = obj.relation as VaultRelation;
  if (!VALID_VAULT_ENTITY_TYPES.has(entity_type)) return null;
  if (!VALID_VAULT_RELATIONS.has(relation)) return null;
  const entity_id = truncateClean(obj.entity_id, 200);
  if (!entity_id) return null;

  const snapshot = sanitizeSnapshot(obj.snapshot, entity_type, entity_id, options);
  if (!snapshot) return null;

  const nowIso = new Date().toISOString();
  const created_at = normalizeIsoTimestamp(obj.created_at, nowIso);
  const updated_at = normalizeIsoTimestamp(obj.updated_at, created_at);
  const deleted_at =
    obj.deleted_at === null || obj.deleted_at === undefined || obj.deleted_at === ''
      ? null
      : isValidIsoTimestamp(obj.deleted_at)
      ? normalizeIsoTimestamp(obj.deleted_at)
      : null;

  return {
    entity_type,
    entity_id,
    relation,
    snapshot,
    created_at,
    updated_at,
    deleted_at,
  };
}

export function sanitizeVaultCollection(raw: unknown): VaultCollection | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = truncateClean(obj.id, 80);
  if (!id || !UUID_LOOSE_RE.test(id)) return null;
  const name = truncateClean(obj.name, 60);
  if (!name) return null;
  const description = truncateClean(obj.description, 120) || undefined;
  const nowIso = new Date().toISOString();
  const created_at = normalizeIsoTimestamp(obj.created_at, nowIso);
  const updated_at = normalizeIsoTimestamp(obj.updated_at, created_at);
  const deleted_at =
    obj.deleted_at === null || obj.deleted_at === undefined || obj.deleted_at === ''
      ? null
      : isValidIsoTimestamp(obj.deleted_at)
      ? normalizeIsoTimestamp(obj.deleted_at)
      : null;

  return {
    id,
    name,
    ...(description ? { description } : {}),
    created_at,
    updated_at,
    deleted_at,
  };
}

export function sanitizeVaultCollectionItem(raw: unknown): VaultCollectionItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const collection_id = truncateClean(obj.collection_id, 80);
  if (!collection_id || !UUID_LOOSE_RE.test(collection_id)) return null;
  const entity_type = obj.entity_type as VaultEntityType;
  if (!VALID_VAULT_ENTITY_TYPES.has(entity_type)) return null;
  const entity_id = truncateClean(obj.entity_id, 200);
  if (!entity_id) return null;
  const nowIso = new Date().toISOString();
  const added_at = normalizeIsoTimestamp(obj.added_at, nowIso);
  const updated_at = normalizeIsoTimestamp(obj.updated_at, added_at);
  const deleted_at =
    obj.deleted_at === null || obj.deleted_at === undefined || obj.deleted_at === ''
      ? null
      : isValidIsoTimestamp(obj.deleted_at)
      ? normalizeIsoTimestamp(obj.deleted_at)
      : null;

  return {
    collection_id,
    entity_type,
    entity_id,
    added_at,
    updated_at,
    deleted_at,
  };
}

/**
 * Deterministic Last-Write-Wins (LWW) conflict resolver.
 * When `updated_at` ties exactly, tombstones (`deleted_at !== null`) win so
 * deleted items never resurrect across devices.
 */
export function pickLwwRecord<
  T extends { updated_at: string; deleted_at: string | null }
>(existing: T | undefined, incoming: T): T {
  if (!existing) return incoming;
  const existingMs = Date.parse(existing.updated_at) || 0;
  const incomingMs = Date.parse(incoming.updated_at) || 0;
  if (incomingMs > existingMs) return incoming;
  if (incomingMs < existingMs) return existing;
  if (incoming.deleted_at !== null && existing.deleted_at === null) return incoming;
  return existing;
}

export function computeVaultSummary(
  items: ReadonlyArray<VaultItem>,
  collections: ReadonlyArray<VaultCollection>
): VaultSummary {
  const activeItems = items.filter((i) => i.deleted_at === null);
  const activeCollections = collections.filter((c) => c.deleted_at === null);

  let tracks = 0;
  let clips = 0;
  let tadabbur = 0;
  let books = 0;
  let posters = 0;

  for (const item of activeItems) {
    if (item.entity_type === 'track') tracks += 1;
    else if (item.entity_type === 'clip') clips += 1;
    else if (TADABBUR_ENTITY_TYPES.has(item.entity_type)) tadabbur += 1;
    else if (BOOK_ENTITY_TYPES.has(item.entity_type)) books += 1;
    else if (item.entity_type === 'poster') posters += 1;
  }

  return {
    total_items: activeItems.length,
    tracks,
    clips,
    tadabbur,
    books,
    posters,
    collections: activeCollections.length,
  };
}

/**
 * Deterministic canonical JSON stringify (recursively sorted object keys)
 * so SHA-256 backup checksums remain stable across runtimes and key orderings.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalizeJson(entry)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
  }
  return 'null';
}

export function buildEmptyPayload(): VaultBackupPayload {
  return { items: [], collections: [], collection_items: [] };
}
