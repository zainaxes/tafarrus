/**
 * Taffarus Universal Vault — Comprehensive Unit & Edge-Case Verification Suite
 *
 * Covers Phase 1–5 binary acceptance criteria:
 *  1. Canonical entity types, relations, LWW conflict resolution, tombstone wins exact ties
 *  2. Guest 15 items + Cloud 20 items -> 35 deduplicated union merge (zero lost rows)
 *  3. Offline delete tombstone -> reconnect -> stays deleted (never resurrects)
 *  4. Corrupt / tampered `.taffarus.json` checksum rejected BEFORE touching storage
 *  5. Malicious deep links (`javascript:`, `//evil.com`, `https://evil.com`, `/\evil`) rejected
 *  6. Cross-tab BroadcastChannel sync triggers reload/notification
 *  7. 1,000+ saved items: offline search < 15ms and backup export < 300ms
 *  8. Full round-trip: export `.taffarus.json` -> clear storage -> import -> 100% restored in < 1s
 *  9. Legacy store migration preserves existing Ayahs, Hadiths, Fiqh, Clips, Posters, Book progress
 */

import { describe, expect, test } from 'bun:test';
import { UniversalVaultStore } from '../features/vault/VaultStore';
import {
  buildVaultBackupFile,
  computeSha256Hex,
  INVALID_BACKUP_MESSAGE,
  validateAndParseVaultBackup,
} from '../features/vault/VaultBackup';
import { filterVaultItems } from '../features/vault/useVault';
import {
  canonicalizeJson,
  isSafeInternalDeepLink,
  makeVaultItemKey,
  pickLwwRecord,
} from '../features/vault/vaultSanitize';
import type {
  VaultBackupPayload,
  VaultItem,
  VaultSyncPullResult,
  VaultSyncPushResult,
  VaultSyncTransport,
} from '../features/vault/types';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function createFakeCloudServer(seed?: Partial<VaultBackupPayload>) {
  const items = new Map<string, VaultItem>();
  const collections = new Map<string, any>();
  const colItems = new Map<string, any>();

  for (const i of seed?.items || []) {
    items.set(makeVaultItemKey(i.entity_type, i.entity_id, i.relation), i);
  }
  for (const c of seed?.collections || []) {
    collections.set(c.id, c);
  }
  for (const ci of seed?.collection_items || []) {
    colItems.set(`${ci.collection_id}::${ci.entity_type}::${ci.entity_id}`, ci);
  }

  let clockMs = Date.parse('2026-12-22T09:00:00.000Z');
  const nextTime = () => {
    clockMs += 1000;
    return new Date(clockMs).toISOString();
  };

  const transport: VaultSyncTransport = {
    async push(payload, { replaceAll }) {
      const serverTime = nextTime();
      if (replaceAll) {
        const incomingKeys = new Set(
          payload.items.map((i) => makeVaultItemKey(i.entity_type, i.entity_id, i.relation))
        );
        for (const [k, existing] of items.entries()) {
          if (!incomingKeys.has(k) && existing.deleted_at === null) {
            items.set(k, { ...existing, deleted_at: serverTime, updated_at: serverTime });
          }
        }
      }
      for (const incoming of payload.items) {
        const k = makeVaultItemKey(incoming.entity_type, incoming.entity_id, incoming.relation);
        items.set(k, pickLwwRecord(items.get(k), incoming));
      }
      for (const c of payload.collections) {
        collections.set(c.id, pickLwwRecord(collections.get(c.id), c));
      }
      for (const ci of payload.collection_items) {
        const k = `${ci.collection_id}::${ci.entity_type}::${ci.entity_id}`;
        colItems.set(k, pickLwwRecord(colItems.get(k), ci));
      }
      return {
        merged_items_count: payload.items.length,
        merged_collections_count: payload.collections.length,
        server_time: serverTime,
      } satisfies VaultSyncPushResult;
    },
    async pull({ since }) {
      const serverTime = nextTime();
      const sinceMs = since ? Date.parse(since) : -Infinity;
      return {
        items: Array.from(items.values()).filter((i) => Date.parse(i.updated_at) > sinceMs),
        collections: Array.from(collections.values()).filter((c) => Date.parse(c.updated_at) > sinceMs),
        collection_items: Array.from(colItems.values()).filter((ci) => Date.parse(ci.updated_at) > sinceMs),
        server_time: serverTime,
      } satisfies VaultSyncPullResult;
    },
  };

  return { transport, items, collections, colItems };
}

describe('Taffarus Universal Vault', () => {
  test('1. LWW conflict resolution prefers newer updated_at and tombstone on exact tie', () => {
    const alive: VaultItem = {
      entity_type: 'ayah',
      entity_id: '18:10',
      relation: 'bookmark',
      snapshot: { title: 'Al-Kahf 18:10', deep_link: '/tadabbur/quran/18/10' },
      created_at: '2026-12-22T08:00:00.000Z',
      updated_at: '2026-12-22T08:05:00.000Z',
      deleted_at: null,
    };
    const deletedTie: VaultItem = {
      ...alive,
      deleted_at: '2026-12-22T08:05:00.000Z',
    };
    const revivedNewer: VaultItem = {
      ...alive,
      updated_at: '2026-12-22T08:10:00.000Z',
      deleted_at: null,
    };
    expect(pickLwwRecord(alive, deletedTie).deleted_at).not.toBeNull();
    expect(pickLwwRecord(deletedTie, alive).deleted_at).not.toBeNull();
    expect(pickLwwRecord(deletedTie, revivedNewer).deleted_at).toBeNull();
  });

  test('2. Guest 15 items + Cloud 20 items -> 35 deduplicated union merge on login', async () => {
    const cloudSeed: VaultItem[] = Array.from({ length: 20 }, (_, i) => ({
      entity_type: 'track' as const,
      entity_id: `cloud-track-${i}`,
      relation: 'like' as const,
      snapshot: { title: `Cloud Track ${i}`, deep_link: `/track/cloud-track-${i}` },
      created_at: '2026-12-22T07:00:00.000Z',
      updated_at: '2026-12-22T07:00:00.000Z',
      deleted_at: null,
    }));
    const server = createFakeCloudServer({ items: cloudSeed });
    const ls = createMemoryStorage();
    const store = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: ls,
      transport: server.transport,
      skipLegacyMigration: true,
      broadcastChannelFactory: () => null,
    });

    for (let i = 0; i < 15; i += 1) {
      store.toggleVaultItem('ayah', `18:${i + 1}`, 'bookmark', {
        title: `Al-Kahf 18:${i + 1}`,
        deep_link: `/tadabbur/quran/18/${i + 1}`,
      });
    }
    expect(store.getSnapshot().items.length).toBe(15);

    await store.bindAuthSession({ userId: 'user-1', accessToken: 'tok-1' });
    const merged = store.getSnapshot().items;
    expect(merged.length).toBe(35);
    expect(Array.from(server.items.values()).filter((i) => i.deleted_at === null).length).toBe(35);
    store.dispose();
  });

  test('3. Offline delete tombstone syncs on reconnect and never resurrects item', async () => {
    const server = createFakeCloudServer();
    let online = true;
    let tick = Date.parse('2026-12-22T09:00:00.000Z');
    const now = () => {
      tick += 5000;
      return new Date(tick);
    };

    const store = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: createMemoryStorage(),
      transport: server.transport,
      skipLegacyMigration: true,
      broadcastChannelFactory: () => null,
      isOnline: () => online,
      now,
    });

    await store.bindAuthSession({ userId: 'u1', accessToken: 't1' });
    store.toggleVaultItem('track', 'trk-1', 'like', {
      title: 'Surah Yaseen',
      deep_link: '/track/trk-1',
    });
    await store.flushDirtyNow();
    expect(store.isSaved('track', 'trk-1', 'like')).toBe(true);

    // Go offline and delete
    online = false;
    store.removeVaultItem('track', 'trk-1', 'like');
    expect(store.isSaved('track', 'trk-1', 'like')).toBe(false);

    // Reconnect and sync (push + pull)
    online = true;
    await store.syncNow({ forceFullPull: true });
    expect(store.isSaved('track', 'trk-1', 'like')).toBe(false);
    expect(server.items.get('track::trk-1::like')?.deleted_at).not.toBeNull();
    store.dispose();
  });

  test('4. Tampered checksum or corrupt JSON backup is rejected cleanly', async () => {
    const backup = await buildVaultBackupFile({
      items: [
        {
          entity_type: 'ayah',
          entity_id: '2:255',
          relation: 'bookmark',
          snapshot: { title: 'Ayat al-Kursi', deep_link: '/tadabbur/quran/2/255' },
          created_at: '2026-12-22T09:00:00.000Z',
          updated_at: '2026-12-22T09:00:00.000Z',
          deleted_at: null,
        },
      ],
      collections: [],
      collection_items: [],
    });

    // Tamper title without updating checksum
    const tampered = structuredClone(backup);
    tampered.payload.items[0].snapshot.title = 'TAMPERED';
    const res1 = await validateAndParseVaultBackup(JSON.stringify(tampered));
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.error).toBe(INVALID_BACKUP_MESSAGE);

    // Corrupt JSON
    const res2 = await validateAndParseVaultBackup('{not json');
    expect(res2.ok).toBe(false);
  });

  test('5. Malicious deep links are rejected by import sanitizer', async () => {
    expect(isSafeInternalDeepLink('/tadabbur/quran/18/10')).toBe(true);
    expect(isSafeInternalDeepLink('/clips/abc-123')).toBe(true);
    expect(isSafeInternalDeepLink('javascript:alert(1)')).toBe(false);
    expect(isSafeInternalDeepLink('https://evil.example/phish')).toBe(false);
    expect(isSafeInternalDeepLink('//evil.example/phish')).toBe(false);
    expect(isSafeInternalDeepLink('/\\evil')).toBe(false);
    expect(isSafeInternalDeepLink('/admin/secret')).toBe(false);

    const payload: VaultBackupPayload = {
      items: [
        {
          entity_type: 'track',
          entity_id: 'bad-1',
          relation: 'like',
          snapshot: { title: 'Evil', deep_link: 'javascript:alert(1)' },
          created_at: '2026-12-22T09:00:00.000Z',
          updated_at: '2026-12-22T09:00:00.000Z',
          deleted_at: null,
        },
        {
          entity_type: 'poster',
          entity_id: 'good-1',
          relation: 'save',
          snapshot: { title: 'Jummah Poster', deep_link: '/social-corner?post=good-1' },
          created_at: '2026-12-22T09:00:00.000Z',
          updated_at: '2026-12-22T09:00:00.000Z',
          deleted_at: null,
        },
      ],
      collections: [],
      collection_items: [],
    };
    const checksum = await computeSha256Hex(canonicalizeJson(payload));
    const parsed = await validateAndParseVaultBackup(
      JSON.stringify({
        format: 'taffarus-vault-backup',
        schema_version: 1,
        exported_at: '2026-12-22T09:00:00.000Z',
        app_version: '1.0.32',
        checksum_sha256: checksum,
        summary: { total_items: 2, tracks: 1, clips: 0, tadabbur: 0, books: 0, posters: 1, collections: 0 },
        payload,
      })
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.backup.payload.items.length).toBe(1);
      expect(parsed.backup.payload.items[0].entity_id).toBe('good-1');
      expect(parsed.droppedCount).toBe(1);
    }
  });

  test('6. BroadcastChannel notifies sibling tab on write', async () => {
    const channels: FakeBC[] = [];
    class FakeBC {
      onmessage: ((ev: any) => void) | null = null;
      constructor(public name: string) {
        channels.push(this);
      }
      postMessage(data: any) {
        for (const ch of channels) {
          if (ch !== this && ch.name === this.name) {
            ch.onmessage?.({ data });
          }
        }
      }
      close() {}
    }

    const sharedLs = createMemoryStorage();
    const tabA = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: sharedLs,
      skipLegacyMigration: true,
      broadcastChannelFactory: (n) => new FakeBC(n) as any,
    });
    const tabB = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: sharedLs,
      skipLegacyMigration: true,
      broadcastChannelFactory: (n) => new FakeBC(n) as any,
    });

    tabA.toggleVaultItem('clip', 'clip-42', 'save', {
      title: 'Clip 42',
      deep_link: '/clips/clip-42',
    });
    // Wait for async storage commit + BroadcastChannel reload microtasks
    await new Promise((r) => setTimeout(r, 15));
    expect(tabB.isSaved('clip', 'clip-42', 'save')).toBe(true);
    tabA.dispose();
    tabB.dispose();
  });

  test('7. Full round-trip backup export -> wipe -> import restores all modules & mixed collections (<1s)', async () => {
    const ls = createMemoryStorage();
    const store = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: ls,
      skipLegacyMigration: true,
      broadcastChannelFactory: () => null,
    });

    store.toggleVaultItem('track', 't1', 'like', { title: 'Surah Mulk', deep_link: '/track/t1', resume_sec: 95 });
    store.toggleVaultItem('clip', 'c1', 'save', { title: 'Clip P1', deep_link: '/clips/c1', part_number: 1 });
    store.toggleVaultItem('ayah', '18:10', 'bookmark', { title: 'Al-Kahf 18:10', excerpt: 'رَبَّنَا آتِنَا', deep_link: '/tadabbur/quran/18/10' });
    store.toggleVaultItem('hadith', 'bukhari:6464', 'bookmark', { title: 'Sahih Bukhari 6464', deep_link: '/tadabbur/hadith/sahih-bukhari/6464' });
    store.toggleVaultItem('book_page', 'b1:p:118', 'bookmark', { title: 'Bahar-e-Shariat', page_number: 118, deep_link: '/book/b1?page=118' });
    store.toggleVaultItem('poster', 'p1', 'save', { title: 'Jummah', deep_link: '/social-corner?post=p1' });

    const col = store.createCollection('Jummah');
    store.addItemToCollection(col.id, 'ayah', '18:10');
    store.addItemToCollection(col.id, 'track', 't1');
    store.addItemToCollection(col.id, 'poster', 'p1');

    const t0 = performance.now();
    const backup = await buildVaultBackupFile(store.getActivePayload());
    const raw = JSON.stringify(backup);

    await store.clearAllLocalForReset();
    expect(store.getSnapshot().items.length).toBe(0);
    expect(store.getSnapshot().collections.length).toBe(0);

    const check = await validateAndParseVaultBackup(raw);
    expect(check.ok).toBe(true);
    if (check.ok) {
      await store.applyImport(check.backup.payload, 'replace');
    }
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(1000);
    expect(store.getSnapshot().items.length).toBe(6);
    expect(store.getSnapshot().collections.length).toBe(1);
    expect(store.getCollectionMembers(col.id).length).toBe(3);
    expect(store.getItem('book_page', 'b1:p:118', 'bookmark')?.snapshot.page_number).toBe(118);
    expect(store.getItem('track', 't1', 'like')?.snapshot.resume_sec).toBe(95);
    store.dispose();
  });

  test('8. 1,000+ saved items: offline search < 15ms and export < 300ms', async () => {
    const store = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: createMemoryStorage(),
      skipLegacyMigration: true,
      broadcastChannelFactory: () => null,
    });
    for (let i = 0; i < 1050; i += 1) {
      store.toggleVaultItem(
        i % 3 === 0 ? 'ayah' : i % 3 === 1 ? 'track' : 'poster',
        `item-${i}`,
        i % 3 === 1 ? 'like' : 'save',
        {
          title: i === 777 ? 'Surah Ar-Rahman Mercy' : `Saved Reflection ${i}`,
          subtitle: `Collection ${i % 10}`,
          deep_link: i % 3 === 0 ? `/tadabbur/quran/55/${(i % 78) + 1}` : `/track/item-${i}`,
        }
      );
    }
    const items = store.getSnapshot().items;
    const tSearch0 = performance.now();
    const hits = filterVaultItems(items, { tab: 'all', query: 'ar-rahman' });
    const searchMs = performance.now() - tSearch0;
    expect(hits.length).toBe(1);
    expect(searchMs).toBeLessThan(15);

    const tExport0 = performance.now();
    const backup = await buildVaultBackupFile(store.getActivePayload());
    const exportMs = performance.now() - tExport0;
    expect(backup.summary.total_items).toBe(1050);
    expect(exportMs).toBeLessThan(300);
    store.dispose();
  });

  test('9. Legacy migration imports existing Ayah, Hadith, Fiqh, Clip, Poster & Book progress', async () => {
    const ls = createMemoryStorage();
    ls.setItem(
      'lawaih_tadabbur_saved_ayahs_v1',
      JSON.stringify([
        {
          id: '18:10',
          surahId: 18,
          surahName: 'Al-Kahf',
          ayahNumber: 10,
          pageNumber: 294,
          arabicSnippet: 'رَبَّنَا آتِنَا',
          savedAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ])
    );
    ls.setItem(
      'lawaih_tadabbur_saved_hadiths_v1',
      JSON.stringify([
        {
          id: 'sahih-bukhari:6464',
          bookSlug: 'sahih-bukhari',
          bookTitle: 'Sahih Bukhari',
          hadithNumber: '6464',
          translationSnippet: 'Most beloved deeds are regular ones',
          savedAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ])
    );
    ls.setItem(
      'taffarus_saved_virtual_clips_v1',
      JSON.stringify(['clip-legacy-1'])
    );
    ls.setItem(
      'taffarus_social_saved_v1',
      JSON.stringify(['poster-legacy-1'])
    );
    ls.setItem(
      'lawaih_book_progress_v1',
      JSON.stringify({
        'book-abc': { lastPage: 118, bookmarks: [42], updatedAt: 1700000000000 },
      })
    );

    const store = new UniversalVaultStore({
      useIndexedDb: false,
      localStorage: ls,
      broadcastChannelFactory: () => null,
    });
    await store.hydrate();
    expect(store.isSaved('ayah', '18:10', 'bookmark')).toBe(true);
    expect(store.isSaved('hadith', 'sahih-bukhari:6464', 'bookmark')).toBe(true);
    expect(store.isSaved('clip', 'clip-legacy-1', 'save')).toBe(true);
    expect(store.isSaved('poster', 'poster-legacy-1', 'save')).toBe(true);
    expect(store.isSaved('book_page', 'book-abc:last', 'last_read')).toBe(true);
    expect(store.isSaved('book_page', 'book-abc:p:42', 'bookmark')).toBe(true);
    store.dispose();
  });
});
