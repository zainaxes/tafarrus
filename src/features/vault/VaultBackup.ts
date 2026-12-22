/**
 * Taffarus Universal Vault — Portable `.taffarus.json` Backup Export & Import Engine
 *
 * Cross-platform delivery:
 *  - Web / Tauri Desktop: Blob download (`taffarus-backup-YYYY-MM-DD.taffarus.json`)
 *  - Android (Capacitor/Expo): `expo-file-system` cache write + `expo-sharing` share sheet
 *    (with React Native `Share.share` fallback).
 *
 * Integrity & Security:
 *  - Canonical JSON SHA-256 checksum via Web Crypto API.
 *  - 10 MB max file size guard.
 *  - Strict schema, format, entity_type, relation, and internal deep_link sanitization.
 *  - Zero raw binary media ever stored inside backup files.
 */

import type {
  VaultBackupFile,
  VaultBackupPayload,
  VaultCollection,
  VaultCollectionItem,
  VaultItem,
  VaultSummary,
} from './types';
import {
  canonicalizeJson,
  computeVaultSummary,
  sanitizeVaultCollection,
  sanitizeVaultCollectionItem,
  sanitizeVaultItem,
} from './vaultSanitize';
import type { UniversalVaultStore } from './VaultStore';

export const VAULT_BACKUP_FORMAT = 'taffarus-vault-backup';
export const VAULT_BACKUP_SCHEMA_VERSION = 1;
export const VAULT_BACKUP_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_APP_VERSION = '1.0.32';

export function buildBackupFilename(date: Date = new Date()): string {
  return `taffarus-backup-${date.toISOString().slice(0, 10)}.taffarus.json`;
}

/**
 * Pure SHA-256 hex digest using Web Crypto (`crypto.subtle.digest`),
 * working across modern browsers, Tauri WebView, Bun, and Node 20+.
 */
export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('SHA-256 cryptography is unavailable in this environment.');
}

export async function buildVaultBackupFile(
  activePayload: VaultBackupPayload,
  options: { appVersion?: string; exportedAt?: string } = {}
): Promise<VaultBackupFile> {
  const items = activePayload.items.filter((i) => i.deleted_at === null);
  const collections = activePayload.collections.filter((c) => c.deleted_at === null);
  const collection_items = activePayload.collection_items.filter((ci) => ci.deleted_at === null);

  const payload: VaultBackupPayload = { items, collections, collection_items };
  const canonicalPayload = canonicalizeJson(payload);
  const checksum_sha256 = await computeSha256Hex(canonicalPayload);
  const summary = computeVaultSummary(items, collections);

  return {
    format: VAULT_BACKUP_FORMAT,
    schema_version: VAULT_BACKUP_SCHEMA_VERSION,
    exported_at: options.exportedAt || new Date().toISOString(),
    app_version: options.appVersion || DEFAULT_APP_VERSION,
    checksum_sha256,
    summary,
    payload,
  };
}

export type VaultBackupValidationResult =
  | {
      ok: true;
      backup: VaultBackupFile;
      summary: VaultSummary;
      exportedAt: string;
      droppedCount: number;
    }
  | {
      ok: false;
      error: string;
    };

export const INVALID_BACKUP_MESSAGE = 'This file is not a valid Taffarus backup.';

/**
 * Validates raw `.taffarus.json` text strictly before touching IndexedDB or cloud sync.
 * Rejects tampered checksums, invalid formats, unsupported versions, oversized files,
 * and malicious deep links (e.g. `javascript:`, external URLs, protocol-relative URLs).
 */
export async function validateAndParseVaultBackup(
  rawText: string,
  declaredByteSize?: number
): Promise<VaultBackupValidationResult> {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  const byteLen =
    typeof declaredByteSize === 'number' && declaredByteSize > 0
      ? declaredByteSize
      : new TextEncoder().encode(rawText).byteLength;

  if (byteLen > VAULT_BACKUP_MAX_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 10 MB size limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== VAULT_BACKUP_FORMAT) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }
  if (obj.schema_version !== VAULT_BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }
  if (typeof obj.checksum_sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(obj.checksum_sha256)) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }
  if (!obj.payload || typeof obj.payload !== 'object' || Array.isArray(obj.payload)) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  const rawPayload = obj.payload as Record<string, unknown>;
  if (
    !Array.isArray(rawPayload.items) ||
    !Array.isArray(rawPayload.collections) ||
    !Array.isArray(rawPayload.collection_items)
  ) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  // Verify SHA-256 against canonical JSON of the exact raw payload BEFORE sanitization
  const canonicalRaw = canonicalizeJson({
    items: rawPayload.items,
    collections: rawPayload.collections,
    collection_items: rawPayload.collection_items,
  });
  let computedHash = '';
  try {
    computedHash = await computeSha256Hex(canonicalRaw);
  } catch {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }
  if (computedHash.toLowerCase() !== obj.checksum_sha256.toLowerCase()) {
    return { ok: false, error: INVALID_BACKUP_MESSAGE };
  }

  // Strict field & deep_link allowlist sanitization
  let droppedCount = 0;
  const items: VaultItem[] = [];
  for (const rawItem of rawPayload.items) {
    const clean = sanitizeVaultItem(rawItem, { strictDeepLink: true });
    if (!clean) {
      droppedCount += 1;
      continue;
    }
    items.push({ ...clean, deleted_at: null });
  }

  const collections: VaultCollection[] = [];
  for (const rawCol of rawPayload.collections) {
    const clean = sanitizeVaultCollection(rawCol);
    if (!clean) {
      droppedCount += 1;
      continue;
    }
    collections.push({ ...clean, deleted_at: null });
  }

  const collection_items: VaultCollectionItem[] = [];
  for (const rawCi of rawPayload.collection_items) {
    const clean = sanitizeVaultCollectionItem(rawCi);
    if (!clean) {
      droppedCount += 1;
      continue;
    }
    collection_items.push({ ...clean, deleted_at: null });
  }

  const summary = computeVaultSummary(items, collections);
  const exportedAt =
    typeof obj.exported_at === 'string' && Number.isFinite(Date.parse(obj.exported_at))
      ? new Date(Date.parse(obj.exported_at)).toISOString()
      : new Date().toISOString();

  return {
    ok: true,
    backup: {
      format: VAULT_BACKUP_FORMAT,
      schema_version: VAULT_BACKUP_SCHEMA_VERSION,
      exported_at: exportedAt,
      app_version: typeof obj.app_version === 'string' ? obj.app_version : DEFAULT_APP_VERSION,
      checksum_sha256: computedHash,
      summary,
      payload: { items, collections, collection_items },
    },
    summary,
    exportedAt,
    droppedCount,
  };
}

export async function exportVaultBackupToPlatform(
  store: UniversalVaultStore
): Promise<{ filename: string; json: string; summary: VaultSummary }> {
  await store.hydrate();
  const backup = await buildVaultBackupFile(store.getActivePayload());
  const json = JSON.stringify(backup, null, 2);
  const filename = buildBackupFilename();

  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { filename, json, summary: backup.summary };
  }

  // Android / iOS native delivery: cache file + native share sheet (fallback to RN Share.share)
  try {
    const FileSystem = await import('expo-file-system');
    const Sharing = await import('expo-sharing');
    const cacheDir =
      (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
    if (cacheDir) {
      const uri = `${cacheDir}${filename}`;
      await (FileSystem as any).writeAsStringAsync(uri, json, {
        encoding: (FileSystem as any).EncodingType?.UTF8 ?? 'utf8',
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/json',
          dialogTitle: 'Save Taffarus Backup',
        });
        return { filename, json, summary: backup.summary };
      }
    }
  } catch {
    // fallback to OS Share sheet
  }

  const rn = await import('react-native');
  await rn.Share.share({
    message: json,
    title: filename,
  });
  return { filename, json, summary: backup.summary };
}

export function formatBackupSummaryLine(summary: VaultSummary): string {
  const parts: string[] = [];
  if (summary.tadabbur > 0) parts.push(`${summary.tadabbur} Tadabbur`);
  if (summary.tracks > 0) parts.push(`${summary.tracks} Audio`);
  if (summary.clips > 0) parts.push(`${summary.clips} Clips`);
  if (summary.books > 0) parts.push(`${summary.books} Books`);
  if (summary.posters > 0) parts.push(`${summary.posters} Posters`);
  if (summary.collections > 0) parts.push(`${summary.collections} Collections`);
  if (parts.length === 0) return '0 items';
  return parts.join(' · ');
}
