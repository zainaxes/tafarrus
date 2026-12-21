import { LAWAIH_TOKENS } from '../theme/tokens';
export const CANONICAL_CATEGORY_SLUGS = [
  'quran',
  'naats',
  'bayans',
  'azkar',
  'nasheeds',
  'tafsir-dars',
  'radios',
] as const;

export type CanonicalCategorySlug = (typeof CANONICAL_CATEGORY_SLUGS)[number];

export interface CanonicalCategoryMeta {
  slug: CanonicalCategorySlug;
  name: string;
  subtitle: string;
  gradient_colors: [string, string];
  sort_order: number;
  isRadio?: boolean;
}

export const CANONICAL_CATEGORIES: Record<CanonicalCategorySlug, CanonicalCategoryMeta> = {
  quran: {
    slug: 'quran',
    name: 'Quran Tilawat',
    subtitle: 'Listen to recitations or follow along in the Mushaf.',
    gradient_colors: [LAWAIH_TOKENS.bgElevated, LAWAIH_TOKENS.bgVoid],
    sort_order: 1,
  },
  naats: {
    slug: 'naats',
    name: 'Naat Sharif',
    subtitle: 'Pure vocal Naat, Hamd, Manqabat, and Salam without instruments',
    gradient_colors: ['#262626', '#0A0A0A'],
    sort_order: 2,
  },
  bayans: {
    slug: 'bayans',
    name: 'Bayans & Lectures',
    subtitle: 'Authentic Ahl-us-Sunnah wal-Jama’ah discourses, speeches, and gatherings',
    gradient_colors: ['#333333', '#121212'],
    sort_order: 3,
  },
  azkar: {
    slug: 'azkar',
    name: 'Dua & Azkar',
    subtitle: 'Morning, evening, Prophetic supplications, Durood, and Wazaif',
    gradient_colors: ['#404040', '#171717'],
    sort_order: 4,
  },
  nasheeds: {
    slug: 'nasheeds',
    name: 'Nasheeds & Qasidah',
    subtitle: 'Classical Arabic, Urdu, and English vocals-only Nasheeds and Qasaid',
    gradient_colors: ['#2E2E2E', '#0F0F0F'],
    sort_order: 5,
  },
  'tafsir-dars': {
    slug: 'tafsir-dars',
    name: 'Tafsir & Dars',
    subtitle: 'Structured Dars-e-Quran, Dars-e-Hadith, Bahar-e-Shariat, and Fiqh courses',
    gradient_colors: ['#3A3A3A', '#141414'],
    sort_order: 6,
  },
  radios: {
    slug: 'radios',
    name: '24/7 Live Radios',
    subtitle: 'Continuous live Haramain and Ahl-us-Sunnah broadcasts',
    gradient_colors: ['#1A1A1A', '#000000'],
    sort_order: 7,
    isRadio: true,
  },
};

export const CANONICAL_CATEGORY_LIST: CanonicalCategoryMeta[] =
  CANONICAL_CATEGORY_SLUGS.map((slug) => CANONICAL_CATEGORIES[slug]);

const CANONICAL_SET = new Set<string>(CANONICAL_CATEGORY_SLUGS);

export function isCanonicalCategorySlug(slug?: string | null): slug is CanonicalCategorySlug {
  if (!slug) return false;
  return CANONICAL_SET.has(slug.trim().toLowerCase());
}

/**
 * Exact alias normalization ONLY for incoming deep-link URLs (never heuristic title guessing).
 */
export function normalizeRouteCategorySlug(rawSlug?: string | null): CanonicalCategorySlug | null {
  const clean = (rawSlug || '').trim().toLowerCase();
  if (!clean) return null;
  if (isCanonicalCategorySlug(clean)) return clean;

  const exactUrlAliases: Record<string, CanonicalCategorySlug> = {
    'quran-tilawat': 'quran',
    quran_tilawat: 'quran',
    'naat-sharif': 'naats',
    naat: 'naats',
    'bayan-lectures': 'bayans',
    bayan: 'bayans',
    'morning-evening-azkar': 'azkar',
    'dua-azkar': 'azkar',
    'vocals-only-nasheed': 'nasheeds',
    nasheed: 'nasheeds',
    tafsir: 'tafsir-dars',
    radio: 'radios',
    'live-radios': 'radios',
  };

  return exactUrlAliases[clean] || null;
}
