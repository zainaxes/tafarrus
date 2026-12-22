/**
 * Taffarus Universal Vault — Canonical Entity, Relation, Sync & Backup Types
 *
 * Single source of truth for every like, save, bookmark, reading position,
 * and custom mixed collection across Audio, Clips, Tadabbur, Books, and Social Corner.
 * Zero AI dependencies. 100% deterministic local-first + LWW tombstone sync.
 */

export type VaultEntityType =
  | 'track'      // Quran recitation, Bayan, Naat, Lecture audio/video
  | 'clip'       // Vertical 9:16 virtual clip part
  | 'ayah'       // Quran Surah:Ayah bookmark (Tadabbur)
  | 'hadith'     // Verified Hadith bookmark (Tadabbur)
  | 'fiqh'       // Fiqh reference bookmark (Tadabbur)
  | 'dua'        // Dua / Azkar / Worship Guide bookmark
  | 'baby_name'  // Saved Muslim Baby Name
  | 'book'       // Saved Book
  | 'book_page'  // Specific Book page/chapter bookmark
  | 'poster';    // Saved Social Corner editorial poster

export type VaultRelation = 'like' | 'save' | 'bookmark' | 'last_read';

export interface VaultItemSnapshot {
  title: string;                 // Primary display title (supports Urdu/Arabic/English)
  subtitle?: string;             // Creator, Book name, Surah name, or Reference
  excerpt?: string;              // Optional short Arabic/Urdu text snippet (<= 160 chars)
  thumbnail_url?: string;        // Lightweight cover/poster/avatar thumbnail URL
  content_language?: string;     // Active contentLanguage when saved
  deep_link: string;             // Exact internal route (must start with '/')
  resume_sec?: number;           // Optional exact playback timestamp for tracks/clips
  page_number?: number;          // Optional exact page for books
  part_number?: number;          // Optional clip part number
}

export interface VaultItem {
  entity_type: VaultEntityType;
  entity_id: string;             // Canonical deterministic ID
  relation: VaultRelation;
  snapshot: VaultItemSnapshot;   // Enables instant offline rendering & search
  created_at: string;            // ISO-8601 UTC
  updated_at: string;            // ISO-8601 UTC (LWW conflict resolution)
  deleted_at: string | null;     // Tombstone ISO-8601 UTC (prevents resurrection)
}

export interface VaultCollection {
  id: string;                    // Client-generated UUIDv4
  name: string;                  // 1..60 chars
  description?: string;          // Optional <= 120 chars
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface VaultCollectionItem {
  collection_id: string;
  entity_type: VaultEntityType;
  entity_id: string;
  added_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface VaultSummary {
  total_items: number;
  tracks: number;
  clips: number;
  tadabbur: number;
  books: number;
  posters: number;
  collections: number;
}

export interface VaultBackupPayload {
  items: VaultItem[];
  collections: VaultCollection[];
  collection_items: VaultCollectionItem[];
}

export interface VaultBackupFile {
  format: 'taffarus-vault-backup';
  schema_version: 1;
  exported_at: string;
  app_version: string;
  checksum_sha256: string;
  summary: VaultSummary;
  payload: VaultBackupPayload;
}

export type VaultTab =
  | 'all'
  | 'collections'
  | 'tadabbur'
  | 'audio'
  | 'clips'
  | 'books'
  | 'posters';

export type VaultTadabburSubFilter = 'all' | 'ayah' | 'hadith' | 'fiqh' | 'dua' | 'baby_name';
export type VaultAudioSubFilter = 'all' | 'liked' | 'saved' | 'offline';

export interface VaultLibraryFilter {
  tab?: VaultTab;
  tadabburSub?: VaultTadabburSubFilter;
  audioSub?: VaultAudioSubFilter;
  query?: string;
  collectionId?: string | null;
}

export type VaultSyncStatus =
  | 'guest_local'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export interface VaultSyncMeta {
  last_synced_at: string | null;
  bound_user_id: string | null;
  dirty: boolean;
  legacy_migrated_v1: boolean;
  sync_status: VaultSyncStatus;
  last_error: string | null;
}

export interface VaultSyncPushResult {
  merged_items_count: number;
  merged_collections_count: number;
  merged_collection_items_count?: number;
  server_time: string;
}

export interface VaultSyncPullResult {
  items: VaultItem[];
  collections: VaultCollection[];
  collection_items: VaultCollectionItem[];
  server_time: string;
}

export interface VaultSyncTransport {
  push(
    payload: VaultBackupPayload,
    options: { replaceAll: boolean; accessToken: string; keepalive?: boolean }
  ): Promise<VaultSyncPushResult>;
  pull(options: {
    since: string | null;
    accessToken: string;
  }): Promise<VaultSyncPullResult>;
}
