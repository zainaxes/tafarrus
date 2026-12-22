/**
 * Taffarus Tadabbur — Fiqh Data Integrity, Quarantine & Search Synonym Helpers
 *
 * Strictly deterministic scholarly safeguard:
 *  - Quarantines `stage2_fallback_draft` entries, boilerplate placeholders,
 *    frontmatter/biography OCR fragments (`-p1-m*`), PUA/tofu runs, and heavy OCR noise.
 *  - Deduplicates identical ruling titles within the same category.
 *  - Expands bilingual/Roman-Urdu search synonyms (`namaz <-> salah`, `roza <-> sawm`, etc.).
 *  - Gates PDF deep-link & `bbox` overlay strictly to explicitly verified PDF page mappings.
 */

import { cleanMasailDisplayText, scoreMasailTextCorruption } from '../masail/masailScriptUtils';
import type { MasailEntry } from '../masail/types';

const BOILERPLATE_DESC_RE =
  /see urdu verbatim book text|verified hanafi ruling under\b|faraid\s*&\s*sunan of wudu\s*[—–-]\s*wudu\s*&\s*ablution/i;

const FRONTMATTER_BIO_RE =
  /£\${2,}|bareilly shareef|translated\s+some volumes|served as a\s+teacher at the darul ifta|qadi sadrush shariah hazrat allama maulana mufti|imam ahmed raza\s*£|allama ghulam jilani ghoswi|standard of\s+education at darul uloom/i;

const AQEEDAH_IN_FIQH_RE =
  /شرح\s*العقائد\s*النسفي|التفسير\s*الكبير|اليواقیت|خالق\s*لأفعال\s*العباد|عن\s*الحدود\s*والج[ھه]ات|لایجوز\s*عليه\s*الحرکة|شعاعء\s*\(و\)\s*السادسة/i;

const PUA_OR_REPLACEMENT_RE = /[\uE000-\uF8FF\uFFFD]{1,}/;

const VERIFIED_FIQH_PDF_IDS = new Set<string>([]);

function normTitleKey(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

/**
 * Returns true if a Fiqh entry fails strict scholarly / OCR integrity checks
 * and must be quarantined from user-facing listings, counts, and search.
 */
export function isQuarantinedFiqhEntry(entry: MasailEntry): boolean {
  if (!entry || !entry.id) return true;

  const ref = (entry.pdf_ref || {}) as Record<string, unknown>;
  if (ref.taxonomy_stage === 'stage2_fallback_draft') return true;
  if (typeof ref.taxonomy_confidence === 'number' && ref.taxonomy_confidence < 0.7) {
    return true;
  }

  const titleEn = String(entry.title_en || '');
  const shortEn = String(entry.short_answer_en || '');
  const verbatim = String(entry.verbatim_text || '');
  const combined = `${titleEn} ${shortEn} ${entry.title_ur || ''} ${entry.short_answer_ur || ''} ${verbatim}`;

  if (BOILERPLATE_DESC_RE.test(`${titleEn} ${shortEn}`)) return true;
  if (FRONTMATTER_BIO_RE.test(combined)) return true;

  // Uncurated page-1 frontmatter/draft rows extracted from multi-volume PDFs
  if (/^bahar-e-shariat-(?:en|ur)-v1-p1-m\d+$/i.test(entry.id)) {
    return true;
  }

  // Miscategorized Aqeedah/Tafsir footnote text sitting under Wudu or Taharah categories
  if (
    (entry.category_slug === 'wudu-and-ablution' ||
      entry.category_slug === 'ghusl-and-ritual-bath' ||
      entry.category_slug === 'tayammum-and-masah' ||
      entry.category_slug === 'najasat-and-purification') &&
    AQEEDAH_IN_FIQH_RE.test(combined)
  ) {
    return true;
  }

  // Reject entries containing replacement characters / unmapped PUA tofu runs
  if (PUA_OR_REPLACEMENT_RE.test(`${titleEn} ${shortEn} ${entry.short_answer_ur || ''}`)) {
    return true;
  }

  // Reject heavy OCR corruption via shared heuristic
  if (scoreMasailTextCorruption(entry) >= 120) {
    return true;
  }

  return false;
}

/**
 * Filters out quarantined entries and deduplicates identical ruling titles
 * within the same category, preferring cleaner/verified entries.
 */
export function filterVerifiedFiqhEntries(entries: readonly MasailEntry[]): MasailEntry[] {
  const seenByCatTitle = new Map<string, MasailEntry>();
  const out: MasailEntry[] = [];

  for (const entry of entries) {
    if (isQuarantinedFiqhEntry(entry)) continue;

    const key = `${entry.category_slug}::${normTitleKey(entry.title_en || entry.title_ur)}`;
    if (!key.endsWith('::') && seenByCatTitle.has(key)) {
      const existing = seenByCatTitle.get(key)!;
      const existingScore = scoreMasailTextCorruption(existing);
      const nextScore = scoreMasailTextCorruption(entry);
      if (nextScore < existingScore) {
        const idx = out.indexOf(existing);
        if (idx >= 0) out[idx] = entry;
        seenByCatTitle.set(key, entry);
      }
      continue;
    }

    if (!key.endsWith('::')) {
      seenByCatTitle.set(key, entry);
    }
    out.push(entry);
  }

  return out;
}

/**
 * Strictly determines whether a Fiqh entry's PDF volume & page offset has been
 * verified against the actual target scan. Unverified synthetic offsets (such as
 * `printed_page + 12` on combined multi-volume scans) MUST return false so users
 * are never sent to the wrong page or shown a dashed box over unrelated text.
 */
export function hasVerifiedFiqhPdfRef(entry: MasailEntry): boolean {
  if (!entry || entry.id.includes('::')) return false;
  const ref = (entry.pdf_ref || {}) as Record<string, unknown>;
  if (ref.pdf_verified === true && typeof ref.pdf_page_index === 'number' && ref.pdf_page_index >= 1) {
    return true;
  }
  return VERIFIED_FIQH_PDF_IDS.has(entry.id);
}

/**
 * Cleans OCR/PUA artifacts from Fiqh strings prior to rendering.
 */
export function sanitizeFiqhDisplayText(
  raw: string | null | undefined,
  scriptHint?: 'en' | 'ur' | 'ar'
): string {
  const cleaned = cleanMasailDisplayText(raw, scriptHint)
    .replace(/[\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

const FIQH_SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ['namaz', 'salah', 'salat', 'prayer', 'نماز', 'صلاۃ', 'صلاة'],
  ['roza', 'sawm', 'fast', 'fasting', 'siyam', 'روزہ', 'صوم'],
  ['wuzu', 'wudu', 'wudhu', 'ablution', 'وضو'],
  ['zakat', 'zakah', 'zakath', 'زکوۃ', 'زکوٰۃ', 'زکاة'],
  ['ghusal', 'ghusl', 'bath', 'غسل'],
  ['nikkah', 'nikah', 'marriage', 'نکاح'],
  ['talaq', 'divorce', 'طلاق'],
  ['janaza', 'janazah', 'funeral', 'جنازہ'],
  ['haj', 'hajj', 'pilgrimage', 'حج'],
  ['umra', 'umrah', 'عمرہ'],
  ['qurbani', 'sacrifice', 'udhiyah', 'قربانی'],
  ['sood', 'riba', 'interest', 'سود'],
  ['sajda', 'sajdah', 'sujood', 'prostration', 'سجدہ', 'سجدۂ'],
];

/**
 * Expands a single normalized token to include its Islamic jurisprudence synonyms.
 */
export function expandFiqhTokenSynonyms(token: string): string[] {
  const t = String(token || '').toLowerCase().trim();
  if (!t) return [];
  for (const group of FIQH_SYNONYM_GROUPS) {
    if (group.includes(t)) {
      return [...group];
    }
  }
  return [t];
}

/**
 * Checks whether `haystack` satisfies every query token (allowing synonym matches).
 */
export function matchesFiqhQueryWithSynonyms(query: string, haystack: string): boolean {
  const q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!q) return false;
  const hay = String(haystack || '').toLowerCase();
  const tokens = q.split(' ').filter(Boolean);
  return tokens.every((tok) => {
    const alts = expandFiqhTokenSynonyms(tok);
    return alts.some((alt) => hay.includes(alt));
  });
}

/**
 * Expands a user query string into a canonical English synonym for backend API calls
 * when the raw term is Roman-Urdu (`namaz` -> `salah`, `roza` -> `fasting`, `wuzu` -> `wudu`).
 */
export function normalizeFiqhApiQuery(raw: string): string {
  const q = String(raw || '').trim();
  if (!q) return '';
  const lower = q.toLowerCase();
  if (lower === 'namaz') return 'salah';
  if (lower === 'roza') return 'fasting';
  if (lower === 'wuzu' || lower === 'wudhu') return 'wudu';
  if (lower === 'zakat') return 'zakah';
  return q;
}
