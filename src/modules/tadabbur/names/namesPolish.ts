/**
 * Taffarus Tadabbur — Names Deduplication, Exact-Match Ranking & Real Syllable Phonetics
 *
 * Pure deterministic helpers:
 *  - Deduplicates `(normalizedArabic, gender)` entries (e.g., `Fatima` & `Fatimah`)
 *    while preserving alternate English spellings as searchable aliases.
 *  - Ranks searches strictly: Exact -> Prefix -> Substring -> Context (meaning/note).
 *  - Supplies true syllable pronunciation (`Muhammad -> Mu-ham-mad`, `Zain -> Zayn`,
 *    `Zainab -> Zay-nab`, `Fatima -> Faa-ti-mah`) whenever the R2 pack echoes `english`.
 */

import type { NameEntry } from './types/names.types';

const ARABIC_TASHKEEL_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;
const LATIN_DIACRITIC_RE = /[\u0300-\u036f]/g;

export function normalizeArabicNameKey(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(ARABIC_TASHKEEL_RE, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/[ىی]/gu, 'ي')
    .replace(/ة/gu, 'ه')
    .replace(/ک/gu, 'ك')
    .replace(/ہ/gu, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeLatinNameKey(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(LATIN_DIACRITIC_RE, '')
    .replace(/['’`\-_.,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const NAME_ALIASES_MAP = new WeakMap<NameEntry, readonly string[]>();

export function getNameAliases(entry: NameEntry): readonly string[] {
  return NAME_ALIASES_MAP.get(entry) ?? [];
}

function scoreCanonicalCandidate(e: NameEntry): number {
  let score = 0;
  if (e.darulIftaVerified) score += 20;
  if (e.isQuranic) score += 10;
  if (e.tier !== 'general_dictionary') score += 12;
  if (e.phonetic && e.phonetic.toLowerCase() !== e.english.toLowerCase()) score += 8;
  if (e.historicalNote?.en) score += 4;
  if (e.historicalNote?.ur) score += 4;
  // Slightly prefer concise standard spelling (e.g. "Fatima" or "Amina") over overly elongated double vowels
  if (/^Aa|^Ee|^Oo/i.test(e.english)) score -= 3;
  return score;
}

/**
 * Deterministically deduplicates entries sharing `(normalizedArabic, gender)`.
 * Preserves all variant English spellings in a WeakMap alias table for instant search.
 */
export function deduplicateNamesEntries(entries: readonly NameEntry[]): NameEntry[] {
  const bestByKey = new Map<string, { entry: NameEntry; score: number; aliases: Set<string> }>();
  const order: string[] = [];

  for (const entry of entries) {
    const arKey = normalizeArabicNameKey(entry.arabic);
    const key = arKey ? `${arKey}|${entry.gender}` : `${normalizeLatinNameKey(entry.english)}|${entry.gender}`;
    const score = scoreCanonicalCandidate(entry);

    const existing = bestByKey.get(key);
    if (!existing) {
      bestByKey.set(key, {
        entry,
        score,
        aliases: new Set<string>([entry.english]),
      });
      order.push(key);
      continue;
    }

    existing.aliases.add(entry.english);
    if (score > existing.score) {
      existing.entry = entry;
      existing.score = score;
    }
  }

  return order.map((k) => {
    const rec = bestByKey.get(k)!;
    const altList = Array.from(rec.aliases).filter(
      (a) => a.toLowerCase() !== rec.entry.english.toLowerCase()
    );
    if (altList.length > 0) {
      NAME_ALIASES_MAP.set(rec.entry, altList);
    }
    return rec.entry;
  });
}

/**
 * Curated syllable pronunciation table for high-frequency Islamic names
 * whose R2 `phonetic` field currently mirrors `english`.
 */
const SYLLABLE_PHONETICS_MAP: Record<string, string> = {
  muhammad: 'Mu-ham-mad',
  mohammad: 'Mu-ham-mad',
  ahmad: 'Ah-mad',
  ahmed: 'Ah-mad',
  ibrahim: 'Ib-raa-heem',
  musa: 'Moo-saa',
  isa: 'Ee-saa',
  dawood: 'Daa-wood',
  daud: 'Daa-wood',
  yusuf: 'Yoo-suf',
  sulaiman: 'Su-lay-maan',
  sulayman: 'Su-lay-maan',
  idris: 'Id-rees',
  shuayb: 'Shu-ayb',
  yahya: 'Yah-yaa',
  adam: 'Aa-dam',
  ayyub: 'Ay-yoob',
  nuh: 'Nooh',
  hud: 'Hood',
  salih: 'Saa-lih',
  ismail: 'Is-maa-eel',
  ishaq: 'Is-haaq',
  yaqub: 'Yaa-qoob',
  zakariya: 'Za-ka-ree-yaa',
  yunus: 'Yoo-nus',
  ilyas: 'Il-yaas',
  zain: 'Zayn',
  zayn: 'Zayn',
  zainab: 'Zay-nab',
  zaynab: 'Zay-nab',
  fatima: 'Faa-ti-mah',
  fatimah: 'Faa-ti-mah',
  aisha: 'Aa-i-shah',
  aishah: 'Aa-i-shah',
  khadija: 'Kha-dee-jah',
  khadijah: 'Kha-dee-jah',
  maryam: 'Mar-yam',
  mariam: 'Mar-yam',
  asiya: 'Aa-si-yah',
  amina: 'Aa-mi-nah',
  aminah: 'Aa-mi-nah',
  amna: 'Aam-nah',
  aamna: 'Aam-nah',
  asma: 'As-maa',
  aasma: 'As-maa',
  ali: 'A-lee',
  umar: 'U-mar',
  omar: 'U-mar',
  uthman: 'Uth-maan',
  usman: 'Us-maan',
  hasan: 'Ha-san',
  hassan: 'Ha-san',
  husain: 'Hu-sayn',
  hussain: 'Hu-sayn',
  bilal: 'Bi-laal',
  hamza: 'Ham-zah',
  hamzah: 'Ham-zah',
  khalid: 'Khaa-lid',
  tariq: 'Taa-riq',
  saad: 'Saad',
  talha: 'Tal-hah',
  zubair: 'Zu-bayr',
  salman: 'Sal-maan',
  zayd: 'Zayd',
  zaid: 'Zayd',
  amira: 'A-mee-rah',
  ameera: 'A-mee-rah',
  adila: 'Aa-di-lah',
  aadila: 'Aa-di-lah',
  abida: 'Aa-bi-dah',
  aabida: 'Aa-bi-dah',
  afiya: 'Aa-fi-yah',
  aafiya: 'Aa-fi-yah',
  alia: 'Aa-li-yah',
  aalia: 'Aa-li-yah',
  alim: 'Aa-lim',
  aalam: 'Aa-lam',
  aliza: 'A-lee-zah',
  aleeza: 'A-lee-zah',
  alina: 'A-lee-nah',
  aleena: 'A-lee-nah',
  huda: 'Hu-daa',
  noor: 'Noor',
  nur: 'Noor',
  rahma: 'Rah-mah',
  sabr: 'Sabr',
  luqman: 'Luq-maan',
  khizr: 'Khi-zr',
  iman: 'Ee-maan',
  imaan: 'Ee-maan',
};

/**
 * Deterministic fallback syllabifier for multi-vowel Islamic transliterations
 * whenever the source pack echoes `phonetic === english`.
 */
function buildSyllableGuide(word: string): string {
  const clean = String(word || '').trim();
  if (!clean) return '';
  if (clean.includes(' ') || clean.includes('-')) {
    return clean
      .split(/([\s-]+)/)
      .map((part) => (part.trim() && part !== '-' ? buildSyllableGuide(part) : part))
      .join('');
  }
  const lower = clean.toLowerCase();
  if (SYLLABLE_PHONETICS_MAP[lower]) {
    return SYLLABLE_PHONETICS_MAP[lower];
  }
  // Simple CV syllable split fallback (avoids mangling very short 1-4 char names)
  if (lower.length <= 4) {
    return clean
      .replace(/ai/gi, 'ay')
      .replace(/ee/gi, 'ee')
      .replace(/oo/gi, 'oo');
  }
  const chunks = clean.match(/[^aeiouAEIOU]*[aeiouAEIOU]+(?:[^aeiouAEIOU](?![aeiouAEIOU]))?/g);
  if (!chunks || chunks.length < 2) {
    return clean;
  }
  return chunks.join('-');
}

/**
 * Returns a real syllable pronunciation string, never echoing bare `english`
 * when a syllable breakdown is available.
 */
export function resolveNamePhonetic(entry: Pick<NameEntry, 'english' | 'phonetic'>): string {
  const en = String(entry.english || '').trim();
  const ph = String(entry.phonetic || '').trim();
  const mapHit = SYLLABLE_PHONETICS_MAP[en.toLowerCase()];
  if (ph && ph.toLowerCase() !== en.toLowerCase() && ph.includes('-')) {
    return ph;
  }
  if (mapHit) return mapHit;
  if (ph && ph.toLowerCase() !== en.toLowerCase()) {
    return ph;
  }
  return buildSyllableGuide(en);
}

export type NameSearchMatchKind = 'exact' | 'prefix' | 'substring' | 'context' | 'none';

export interface NameSearchScoreResult {
  score: number;
  matchKind: NameSearchMatchKind;
}

/**
 * Computes deterministic ranking tier for Names search:
 *  - exact (1000): matches canonical English, alias, Arabic, or Urdu exactly
 *  - prefix (750): primary name starts with query
 *  - substring (500): primary name contains query
 *  - context (250): matches meaning, phonetic, or historical note
 */
export function scoreNameSearchMatch(
  entry: NameEntry,
  queryRaw: string,
  meaningLocalized: string,
  regionalLocalized: string
): NameSearchScoreResult {
  const qLat = normalizeLatinNameKey(queryRaw);
  const qAr = normalizeArabicNameKey(queryRaw);
  if (!qLat && !qAr) return { score: 1, matchKind: 'context' };

  const enNorm = normalizeLatinNameKey(entry.english);
  const phNorm = normalizeLatinNameKey(resolveNamePhonetic(entry));
  const arNorm = normalizeArabicNameKey(entry.arabic);
  const urNorm = normalizeArabicNameKey(entry.urdu);
  const regNorm = normalizeLatinNameKey(regionalLocalized);
  const aliasNorms = getNameAliases(entry).map(normalizeLatinNameKey);

  // 1. Exact
  if (
    (qLat && (enNorm === qLat || aliasNorms.includes(qLat))) ||
    (qAr && (arNorm === qAr || urNorm === qAr))
  ) {
    return { score: 1000, matchKind: 'exact' };
  }

  // 2. Prefix
  if (
    (qLat && (enNorm.startsWith(qLat) || aliasNorms.some((a) => a.startsWith(qLat)))) ||
    (qAr && (arNorm.startsWith(qAr) || urNorm.startsWith(qAr)))
  ) {
    return { score: 750, matchKind: 'prefix' };
  }

  // 3. Substring on primary name fields
  if (
    (qLat && (enNorm.includes(qLat) || regNorm.includes(qLat) || phNorm.includes(qLat) || aliasNorms.some((a) => a.includes(qLat)))) ||
    (qAr && (arNorm.includes(qAr) || urNorm.includes(qAr)))
  ) {
    return { score: 500, matchKind: 'substring' };
  }

  // 4. Context (meaning / historical note / multi-token)
  const ctxHay = normalizeLatinNameKey(
    [
      entry.english,
      ...getNameAliases(entry),
      entry.meaning.en,
      meaningLocalized,
      regionalLocalized,
      entry.historicalNote?.en || '',
    ].join(' ')
  );
  const ctxArHay = normalizeArabicNameKey(
    [entry.arabic, entry.urdu, entry.meaning.ur, entry.historicalNote?.ur || ''].join(' ')
  );
  const tokens = (qLat || qAr).split(' ').filter(Boolean);
  if (
    tokens.every((t) => ctxHay.includes(normalizeLatinNameKey(t)) || ctxArHay.includes(normalizeArabicNameKey(t)))
  ) {
    return { score: 250, matchKind: 'context' };
  }

  return { score: 0, matchKind: 'none' };
}
