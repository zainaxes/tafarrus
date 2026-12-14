/**
 * Taffarus Tadabbur Phase 5 — `useLocalizedTadabburData` Hook
 *
 * Returns instant pre-translated, versioned, cached content resolvers for any of
 * the 13 supported languages across `fiqh`, `ibadah`, and `names`.
 * Zero live AI calls at runtime.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  getTadabburLanguageMeta,
  type TadabburLanguageCode,
} from '../language/tadabburLanguageRegistry';
import {
  TADABBUR_LOCALIZED_CONTENT_VERSION,
  getAllNameRegionalSpellings,
  getBundledLocalizedPack,
  readCachedLocalizedPack,
  resolveFiqhCategoryTitle,
  resolveFiqhRulingFields,
  resolveIbadahDuaCategoryTitle,
  resolveIbadahDuaFields,
  resolveIbadahGuideGroupTitle,
  resolveIbadahGuideTitle,
  resolveIbadahStepRulingLabel,
  resolveNameHistoricalNote,
  resolveNameMeaning,
  resolveNameOriginLabel,
  resolveNamePrimaryDisplay,
  resolveNameRegionalSpelling,
  resolveNameRoleLabel,
  resolveNamesCategoryTitle,
  writeCachedLocalizedPack,
  type LocalizedContentPack,
  type LocalizedTadabburModule,
  type NamesCategorySlug,
} from './tadabburLocalizedContent';
import type { DuaCategoryId, DuaItem, GuideGroupId, GuideRecord, StepRulingType } from '../ibadah/types/ibadah.types';
import type { MasailCategory, MasailEntry } from '../masail/types';
import type { NameEntry, NameOrigin, NameRoleTag } from '../names/types/names.types';

export interface UseLocalizedTadabburDataResult {
  pack: LocalizedContentPack;
  version: string;
  language: TadabburLanguageCode;
  dir: 'ltr' | 'rtl';
  isRtl: boolean;
  cacheReady: boolean;
  resolveFiqhCategory: (category: Pick<MasailCategory, 'slug' | 'label_en' | 'label_ur'>) => string;
  resolveFiqhRuling: (entry: MasailEntry) => {
    title: string;
    shortAnswer: string;
    verbatimText: string;
    bookTitle: string;
  };
  resolveIbadahGroup: (groupId: GuideGroupId) => string;
  resolveIbadahGuide: (guide: Pick<GuideRecord, 'id' | 'title'>) => string;
  resolveIbadahDuaCategory: (categoryId: DuaCategoryId) => string;
  resolveIbadahStepRuling: (rulingType: StepRulingType) => string;
  resolveIbadahDua: (dua: DuaItem) => { title: string; translation: string; virtueNote: string };
  resolveNamesCategory: (slug: NamesCategorySlug) => string;
  resolveNameOrigin: (origin: NameOrigin) => string;
  resolveNameRole: (roleTag: NameRoleTag) => string;
  resolveNameMeaningText: (entry: Pick<NameEntry, 'id' | 'meaning'>) => string;
  resolveNameNoteText: (entry: Pick<NameEntry, 'id' | 'historicalNote'>) => string;
  resolveNameDisplay: (entry: Pick<NameEntry, 'english' | 'arabic' | 'urdu'>) => string;
  resolveNameRegional: (entry: Pick<NameEntry, 'english' | 'arabic' | 'urdu'>) => string;
  getNameAllSpellings: (entry: Pick<NameEntry, 'english' | 'arabic' | 'urdu'>) => ReturnType<
    typeof getAllNameRegionalSpellings
  >;
}

export function useLocalizedTadabburData(
  module: LocalizedTadabburModule,
  language: TadabburLanguageCode
): UseLocalizedTadabburDataResult {
  const bundled = useMemo(
    () => getBundledLocalizedPack(module, language),
    [module, language]
  );

  const [pack, setPack] = useState<LocalizedContentPack>(bundled);
  const [cacheReady, setCacheReady] = useState<boolean>(false);

  useEffect(() => {
    setPack(bundled);
    let active = true;

    readCachedLocalizedPack(module, language)
      .then((cached) => {
        if (!active) return;
        if (cached) {
          setPack({
            ...bundled,
            entries: { ...bundled.entries, ...cached.entries },
          });
          setCacheReady(true);
        } else {
          // Seed IndexedDB cache with the bundled deterministic pack so subsequent boots are warm
          writeCachedLocalizedPack(bundled).catch(() => {});
          setCacheReady(true);
        }
      })
      .catch(() => {
        if (active) setCacheReady(true);
      });

    return () => {
      active = false;
    };
  }, [module, language, bundled]);

  const meta = getTadabburLanguageMeta(language);
  const isRtl = meta.dir === 'rtl';

  return useMemo(
    () => ({
      pack,
      version: TADABBUR_LOCALIZED_CONTENT_VERSION,
      language,
      dir: meta.dir,
      isRtl,
      cacheReady,
      resolveFiqhCategory: (category) => resolveFiqhCategoryTitle(category, language, pack),
      resolveFiqhRuling: (entry) => resolveFiqhRulingFields(entry, language, pack),
      resolveIbadahGroup: (groupId) => resolveIbadahGuideGroupTitle(groupId, language, pack),
      resolveIbadahGuide: (guide) => resolveIbadahGuideTitle(guide, language, pack),
      resolveIbadahDuaCategory: (categoryId) =>
        resolveIbadahDuaCategoryTitle(categoryId, language, pack),
      resolveIbadahStepRuling: (rulingType) =>
        resolveIbadahStepRulingLabel(rulingType, language, pack),
      resolveIbadahDua: (dua) => resolveIbadahDuaFields(dua, language, pack),
      resolveNamesCategory: (slug) => resolveNamesCategoryTitle(slug, language, pack),
      resolveNameOrigin: (origin) => resolveNameOriginLabel(origin, language, pack),
      resolveNameRole: (roleTag) => resolveNameRoleLabel(roleTag, language, pack),
      resolveNameMeaningText: (entry) => resolveNameMeaning(entry, language, pack),
      resolveNameNoteText: (entry) => resolveNameHistoricalNote(entry, language, pack),
      resolveNameDisplay: (entry) => resolveNamePrimaryDisplay(entry, language),
      resolveNameRegional: (entry) => resolveNameRegionalSpelling(entry, language),
      getNameAllSpellings: (entry) => getAllNameRegionalSpellings(entry),
    }),
    [pack, language, meta.dir, isRtl, cacheReady]
  );
}
