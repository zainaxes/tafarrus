/**
 * Taffarus Tadabbur — Live & Offline-Cached Mushaf Hydration for Ibadah Duas
 *
 * Resolves `QuranPointer[]` (Manzil's 33 verses, Ayat-ul-Kursi `2:255`, Ayat-e-Kareema `21:87`)
 * from the verified 114-Surah `quran-kanzuliman-all.json` bundle via `MushafPointerResolver`,
 * caching resolved passages in `localStorage` so Airplane Mode works with zero placeholder text.
 */

import { getSurahNameMetadata } from '../quran/data/surahNamesTable';
import {
  MushafPointerResolver,
  createLawaihMushafAdapter,
} from './services/mushafPointerResolver';
import type {
  DuaItem,
  HydratedQuranPassage,
  QuranPointer,
} from './types/ibadah.types';

const CACHE_KEY = 'taffarus_ibadah_mushaf_cache_v1';

let sharedResolver: MushafPointerResolver | null = null;
const memoryCache = new Map<string, HydratedQuranPassage[]>();

function getSharedResolver(): MushafPointerResolver {
  if (!sharedResolver) {
    sharedResolver = new MushafPointerResolver(createLawaihMushafAdapter());
  }
  return sharedResolver;
}

function readPersistedCache(): Record<string, HydratedQuranPassage[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedCache(key: string, passages: HydratedQuranPassage[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = readPersistedCache();
    existing[key] = passages;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota limits
  }
}

/**
 * Synchronously reads cached hydrated passages for a Quranic DuaItem (zero spinner).
 */
export function getCachedHydratedPassages(duaId: string): HydratedQuranPassage[] | null {
  if (memoryCache.has(duaId)) {
    return memoryCache.get(duaId)!;
  }
  const disk = readPersistedCache();
  if (Array.isArray(disk[duaId]) && disk[duaId].length > 0) {
    memoryCache.set(duaId, disk[duaId]);
    return disk[duaId];
  }
  return null;
}

/**
 * Resolves all `quranPointers` on a `DuaItem` via the verified Kanz-ul-Iman bundle
 * and persists the result locally for offline access.
 */
export async function resolveDuaQuranPassages(
  dua: Pick<DuaItem, 'id' | 'quranPointers'>
): Promise<HydratedQuranPassage[]> {
  if (!dua.quranPointers || dua.quranPointers.length === 0) return [];
  const cached = getCachedHydratedPassages(dua.id);
  if (cached && cached.length === dua.quranPointers.length) {
    return cached;
  }
  const resolver = getSharedResolver();
  const resolved = await resolver.resolvePointers(dua.quranPointers, dua.id);
  if (resolved.length > 0) {
    memoryCache.set(dua.id, resolved);
    writePersistedCache(dua.id, resolved);
  }
  return resolved;
}

/**
 * Detects legacy unresolved placeholder strings so they are never displayed to users.
 */
export function isPlaceholderQuranText(raw: string | null | undefined): boolean {
  if (!raw) return true;
  return /resolved live from|hydrated directly from|براہِ راست مصحف سے حاصل ہوتا ہے|براہِ راست مصحف سے\)/i.test(
    raw
  );
}

/**
 * Formats a canonical QuranPointer header, e.g. `Surah Al-Baqarah · 2:255` or `Al-Fatihah 1:1–7`.
 */
export function formatQuranPointerLabel(
  pointer: QuranPointer,
  lang: 'en' | 'ur' | 'ar' | string = 'en'
): string {
  const meta = getSurahNameMetadata(pointer.surah);
  const range =
    pointer.fromAyah === pointer.toAyah
      ? `${pointer.surah}:${pointer.fromAyah}`
      : `${pointer.surah}:${pointer.fromAyah}–${pointer.toAyah}`;
  if (lang === 'ar' || lang === 'ur') {
    const arName = meta?.nameArabic || `${pointer.surah}`;
    return `${arName} · ${range}`;
  }
  const enName = meta?.nameSimple ? `Surah ${meta.nameSimple}` : `Surah ${pointer.surah}`;
  return `${enName} · ${range}`;
}

export type IbadahSectionGroupId = 'purification' | 'obligatory' | 'sunnah' | 'duas' | 'search';

/**
 * Pure localized section headings for `/tadabbur/ibadah` (fixes Urdu hardcoded in Arabic mode).
 */
export function resolveIbadahSectionHeading(
  groupId: IbadahSectionGroupId,
  language: string
): string {
  if (language === 'ar') {
    switch (groupId) {
      case 'purification':
        return 'الطهارة والوضوء';
      case 'obligatory':
        return 'الصلوات المفروضة والوتر';
      case 'sunnah':
        return 'النوافل والصلوات الخاصة';
      case 'duas':
        return 'الأدعية والأذكار';
      case 'search':
        return 'النتائج';
    }
  }
  if (language === 'ur') {
    switch (groupId) {
      case 'purification':
        return 'طہارت و وضو';
      case 'obligatory':
        return 'فرض و واجب نمازیں';
      case 'sunnah':
        return 'نوافل و خصوصی نمازیں';
      case 'duas':
        return 'دعائیں اور اذکار';
      case 'search':
        return 'نتائج';
    }
  }
  switch (groupId) {
    case 'purification':
      return 'Purification & Ablution';
    case 'obligatory':
      return 'Obligatory & Witr Prayers';
    case 'sunnah':
      return 'Sunnah & Special Prayers';
    case 'duas':
      return "Du'as & Azkar";
    case 'search':
      return 'Results';
  }
}

/**
 * Canonical Ibadah Continue Reading title lookup by `sectionType:sectionId`
 * so switching language updates the `/tadabbur` Continue Reading banner dynamically.
 */
export function resolveIbadahContinueTitle(
  itemId: string | undefined,
  fallbackTitle: string,
  language: string
): string {
  if (!itemId) return fallbackTitle;
  const [, rawId] = itemId.includes(':') ? itemId.split(':', 2) : ['', itemId];
  const map: Record<string, { en: string; ur: string; ar: string }> = {
    wudu: { en: 'Method of Wudu', ur: 'وضو کا طریقہ', ar: 'صفة الوضوء' },
    ghusl: { en: 'Method of Ghusl', ur: 'غسل کا طریقہ', ar: 'صفة الغسل' },
    tayammum: { en: 'Method of Tayammum', ur: 'تیمم کا طریقہ', ar: 'صفة التيمم' },
    namaz: { en: 'Method of Salah', ur: 'نماز کا طریقہ', ar: 'صفة الصلاة' },
    janazah: { en: 'Janazah Prayer', ur: 'نمازِ جنازہ', ar: 'صلاة الجنازة' },
    manzil_ruqyah: { en: 'Manzil & Ruqyah', ur: 'منزل و رقیہ', ar: 'المنزل والرقية' },
    morning_evening: { en: 'Morning & Evening Azkar', ur: 'صبح و شام کے اذکار', ar: 'أذكار الصباح والمساء' },
    daily_routine: { en: 'Daily Duas', ur: 'روزمرہ دعائیں', ar: 'أدعية اليوم والليلة' },
  };
  const hit = map[rawId];
  if (!hit) return fallbackTitle;
  if (language === 'ar') return hit.ar;
  if (language === 'ur') return hit.ur;
  return hit.en;
}
