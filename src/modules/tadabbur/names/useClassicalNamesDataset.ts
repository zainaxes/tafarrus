/**
 * Taffarus Tadabbur Phase 5 — Shared Classical Names Dataset & Shortlist Hook
 *
 * Boots instantaneously (<16ms) from `GOLDEN_NAMES_CORE_PACK` + IndexedDB cache,
 * silently hydrates the full Cloudflare R2 core pack in background, and exposes
 * persisted Boys/Girls shortlist toggling.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { GOLDEN_NAMES_CORE_PACK } from './data/goldenSeedNames';
import { NamesHybridService } from './services/namesHybridService';
import { createEmptyShortlistState } from './storage/namesDb';
import type { NameEntry, NamesShortlistState } from './types/names.types';
import { deduplicateNamesEntries } from './namesPolish';
import { vaultStore } from '../../../features/vault/VaultStore';

let sharedService: NamesHybridService | null = null;
function getSharedNamesService(): NamesHybridService {
  if (!sharedService) {
    sharedService = new NamesHybridService();
  }
  return sharedService;
}

export interface UseClassicalNamesDatasetResult {
  entries: NameEntry[];
  shortlist: NamesShortlistState;
  isHydrating: boolean;
  isShortlisted: (entry: Pick<NameEntry, 'id' | 'gender'>) => boolean;
  toggleShortlist: (entry: Pick<NameEntry, 'id' | 'gender'>) => Promise<void>;
}

export function useClassicalNamesDataset(): UseClassicalNamesDatasetResult {
  const [entries, setEntries] = useState<NameEntry[]>(() =>
    deduplicateNamesEntries(GOLDEN_NAMES_CORE_PACK.entries)
  );
  const [shortlist, setShortlist] = useState<NamesShortlistState>(() =>
    createEmptyShortlistState()
  );
  const [isHydrating, setIsHydrating] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const service = getSharedNamesService();

    setIsHydrating(true);
    service
      .bootOffline()
      .then((booted) => {
        if (!active) return;
        if (booted.entries.length > 0) {
          setEntries(deduplicateNamesEntries(booted.entries));
        }
        return service.getShortlist();
      })
      .then((sl) => {
        if (active && sl) setShortlist(sl);
      })
      .catch(() => {
        // GOLDEN_NAMES_CORE_PACK already active
      })
      .finally(() => {
        if (active) setIsHydrating(false);
      });

    // Silent background R2 core pack hydration (non-blocking)
    service
      .hydrateCorePackFromR2()
      .then((res) => {
        if (active && res.entries.length > 0) {
          setEntries(deduplicateNamesEntries(res.entries));
        }
      })
      .catch(() => {
        // Offline / local dev fallback stays active seamlessly
      });

    return () => {
      active = false;
    };
  }, []);

  const boySet = useMemo(() => new Set(shortlist.boy), [shortlist.boy]);
  const girlSet = useMemo(() => new Set(shortlist.girl), [shortlist.girl]);

  const isShortlisted = useCallback(
    (entry: Pick<NameEntry, 'id' | 'gender'>) =>
      entry.gender === 'boy' ? boySet.has(entry.id) : girlSet.has(entry.id),
    [boySet, girlSet]
  );

  const toggleShortlist = useCallback(
    async (entry: Pick<NameEntry, 'id' | 'gender'>) => {
      const service = getSharedNamesService();
      const res = await service.toggleShortlist(entry.gender, entry.id);
      setShortlist(res.state);
      if (res.isSaved) {
        const full = entries.find((e) => e.id === entry.id);
        vaultStore.upsertVaultItem('baby_name', entry.id, 'save', {
          title: full?.english || full?.arabic || entry.id,
          subtitle: entry.gender === 'boy' ? 'Boy Name' : 'Girl Name',
          excerpt: (full?.meaning?.en || full?.meaning?.ur || '').slice(0, 160) || undefined,
          deep_link: `/tadabbur/names?id=${encodeURIComponent(entry.id)}`,
        });
      } else {
        vaultStore.removeVaultItem('baby_name', entry.id, 'save');
      }
    },
    [entries]
  );

  return {
    entries,
    shortlist,
    isHydrating,
    isShortlisted,
    toggleShortlist,
  };
}
