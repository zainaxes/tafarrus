/**
 * Taffarus Universal Vault — Reactive `useSyncExternalStore` Hooks
 *
 * Guarantees zero re-render cascades and instant cross-module lockstep updates
 * between VaultScreen, Clips, Player, Tadabbur, Books, and Social Corner.
 */

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { vaultStore, type VaultSnapshot } from './VaultStore';
import type {
  VaultCollection,
  VaultEntityType,
  VaultItem,
  VaultItemSnapshot,
  VaultLibraryFilter,
  VaultRelation,
  VaultSummary,
} from './types';
import { BOOK_ENTITY_TYPES, TADABBUR_ENTITY_TYPES } from './vaultSanitize';

export function useVaultSnapshot(): VaultSnapshot {
  useEffect(() => {
    void vaultStore.hydrate();
  }, []);
  return useSyncExternalStore(
    vaultStore.subscribe,
    vaultStore.getSnapshot,
    vaultStore.getSnapshot
  );
}

export function useVaultItem(
  entityType: VaultEntityType,
  entityId: string,
  relation: VaultRelation
): {
  saved: boolean;
  item: VaultItem | null;
  toggle: (snapshot: Partial<VaultItemSnapshot> & { title: string }) => boolean;
} {
  const snap = useVaultSnapshot();
  const item = useMemo(
    () =>
      snap.items.find(
        (i) =>
          i.entity_type === entityType &&
          i.entity_id === entityId &&
          i.relation === relation
      ) || null,
    [snap.items, entityType, entityId, relation]
  );

  const toggle = useCallback(
    (snapshot: Partial<VaultItemSnapshot> & { title: string }) =>
      vaultStore.toggleVaultItem(entityType, entityId, relation, snapshot),
    [entityType, entityId, relation]
  );

  return { saved: Boolean(item), item, toggle };
}

export function useVaultStats(): VaultSummary {
  return useVaultSnapshot().summary;
}

export function filterVaultItems(
  items: ReadonlyArray<VaultItem>,
  filters: VaultLibraryFilter
): VaultItem[] {
  const tab = filters.tab || 'all';
  const tadabburSub = filters.tadabburSub || 'all';
  const audioSub = filters.audioSub || 'all';
  const q = String(filters.query || '').trim().toLowerCase();

  const out: VaultItem[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.deleted_at !== null) continue;

    if (tab === 'tadabbur') {
      if (!TADABBUR_ENTITY_TYPES.has(item.entity_type)) continue;
      if (tadabburSub !== 'all' && item.entity_type !== tadabburSub) continue;
    } else if (tab === 'audio') {
      if (item.entity_type !== 'track') continue;
      if (audioSub === 'liked' && item.relation !== 'like') continue;
      if (audioSub === 'saved' && item.relation !== 'save' && item.relation !== 'bookmark') continue;
    } else if (tab === 'clips') {
      if (item.entity_type !== 'clip') continue;
    } else if (tab === 'books') {
      if (!BOOK_ENTITY_TYPES.has(item.entity_type)) continue;
    } else if (tab === 'posters') {
      if (item.entity_type !== 'poster') continue;
    }

    if (q) {
      const hay = `${item.snapshot.title} ${item.snapshot.subtitle || ''} ${item.snapshot.excerpt || ''} ${item.entity_id}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    out.push(item);
  }
  return out;
}

export function useVaultLibrary(filters: VaultLibraryFilter = {}) {
  const snap = useVaultSnapshot();

  const filteredItems = useMemo(
    () => filterVaultItems(snap.items, filters),
    [snap.items, filters.tab, filters.tadabburSub, filters.audioSub, filters.query]
  );

  const collectionMembers = useMemo(() => {
    if (!filters.collectionId) return null;
    return vaultStore.getCollectionMembers(filters.collectionId);
  }, [filters.collectionId, snap.version]);

  const filteredCollections = useMemo<VaultCollection[]>(() => {
    const q = String(filters.query || '').trim().toLowerCase();
    if (!q) return snap.collections;
    return snap.collections.filter((c) =>
      `${c.name} ${c.description || ''}`.toLowerCase().includes(q)
    );
  }, [snap.collections, filters.query]);

  return {
    hydrated: snap.hydrated,
    items: snap.items,
    filteredItems,
    collections: filteredCollections,
    collectionItems: snap.collectionItems,
    collectionMembers,
    summary: snap.summary,
    meta: snap.meta,
    toggleVaultItem: vaultStore.toggleVaultItem.bind(vaultStore),
    upsertVaultItem: vaultStore.upsertVaultItem.bind(vaultStore),
    removeVaultItem: vaultStore.removeVaultItem.bind(vaultStore),
    createCollection: vaultStore.createCollection.bind(vaultStore),
    renameCollection: vaultStore.renameCollection.bind(vaultStore),
    deleteCollection: vaultStore.deleteCollection.bind(vaultStore),
    addItemToCollection: vaultStore.addItemToCollection.bind(vaultStore),
    removeItemFromCollection: vaultStore.removeItemFromCollection.bind(vaultStore),
    getCollectionMembers: vaultStore.getCollectionMembers.bind(vaultStore),
    getCollectionsForEntity: vaultStore.getCollectionsForEntity.bind(vaultStore),
    syncNow: vaultStore.syncNow.bind(vaultStore),
  };
}
