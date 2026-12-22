import { describe, expect, it } from 'bun:test';
import {
  filterVerifiedFiqhEntries,
  hasVerifiedFiqhPdfRef,
  isQuarantinedFiqhEntry,
  matchesFiqhQueryWithSynonyms,
  normalizeFiqhApiQuery,
  sanitizeFiqhDisplayText,
} from '../modules/tadabbur/fiqh/fiqhIntegrity';
import {
  AR_ALPHABET,
  EN_ALPHABET,
  UR_ALPHABET,
  getAlphabetForScript,
} from '../modules/tadabbur/names/constants/alphabets';
import {
  deduplicateNamesEntries,
  resolveNamePhonetic,
  scoreNameSearchMatch,
} from '../modules/tadabbur/names/namesPolish';
import { FALLBACK_MASAIL_ENTRIES } from '../modules/tadabbur/masail/masailFallbackCatalog';
import { GOLDEN_NAMES_CORE_PACK } from '../modules/tadabbur/names/data/goldenSeedNames';
import type { MasailEntry } from '../modules/tadabbur/masail/types';
import type { NameEntry } from '../modules/tadabbur/names/types/names.types';

function makeMasla(overrides: Partial<MasailEntry> & { id: string }): MasailEntry {
  return {
    book_slug: 'bahar-e-shariat-ur',
    language: 'ur',
    category_slug: 'wudu-and-ablution',
    subcategory_slug: 'wudu-faraid-and-sunan',
    title_en: 'Valid ruling title about ablution',
    title_ur: 'وضو کا درست مسئلہ',
    ruling_tag: 'Fard',
    short_answer_en: 'Clean short answer describing the ruling clearly.',
    short_answer_ur: 'وضو کے فرائض چار ہیں۔',
    verbatim_text: 'وضو کے فرائض چار ہیں: چہرہ دھونا اور دونوں ہاتھ کہنیوں سمیت دھونا۔',
    conditions: [],
    user_questions_text: '',
    is_essential: false,
    pdf_ref: {},
    ocr_confidence: 0.98,
    verification_status: 'published',
    content_sha256: null,
    updated_at: 1735689600,
    ...overrides,
  };
}

describe('Audit #4: Fiqh Integrity, Quarantine, Synonyms & PDF Gating', () => {
  it('keeps all 9 curated fallback Hanafi rulings clean', () => {
    const clean = filterVerifiedFiqhEntries(FALLBACK_MASAIL_ENTRIES);
    expect(clean.length).toBe(FALLBACK_MASAIL_ENTRIES.length);
  });

  it('quarantines stage2_fallback_draft, boilerplate, frontmatter p1, and Aqeedah-in-Wudu OCR rows', () => {
    const draft = makeMasla({
      id: 'bahar-e-shariat-ur-v1-p1-m418',
      title_en: 'Faraid & Sunan of Wudu — Wudu & Ablution',
      short_answer_en: 'Verified Hanafi ruling under Faraid & Sunan of Wudu (see Urdu verbatim book text).',
      verbatim_text: 'شعاعء (و) السادسة (الارادةء و) السابعة (التکوین و) الشامنة',
      pdf_ref: { taxonomy_stage: 'stage2_fallback_draft', taxonomy_confidence: 0.35 } as any,
    });
    const aqeedahInWudu = makeMasla({
      id: 'bahar-e-shariat-ur-v1-p99-m435',
      verbatim_text: 'فی ”شرح العقائد النسفیة“ ص٦۷ : (والله تعالی خالق لأفعال العباد)',
    });
    const bioFrontmatter = makeMasla({
      id: 'bahar-e-shariat-en-v1-p1-m100',
      category_slug: 'aqeedah-and-blasphemy-rulings',
      title_en: 'Due to his potential, Imam Ahmed Raza £$$$ looked at him with respect',
      short_answer_en: 'He returned to Bareilly Shareef in 1351.',
    });
    const cleanWudu = FALLBACK_MASAIL_ENTRIES[0];

    expect(isQuarantinedFiqhEntry(draft)).toBe(true);
    expect(isQuarantinedFiqhEntry(aqeedahInWudu)).toBe(true);
    expect(isQuarantinedFiqhEntry(bioFrontmatter)).toBe(true);
    expect(isQuarantinedFiqhEntry(cleanWudu)).toBe(false);

    const out = filterVerifiedFiqhEntries([draft, aqeedahInWudu, bioFrontmatter, cleanWudu]);
    expect(out).toEqual([cleanWudu]);
  });

  it('deduplicates identical ruling titles within the same category', () => {
    const a = makeMasla({ id: 'a', title_en: 'Washing the face in Wudu', short_answer_en: 'Clean answer A' });
    const b = makeMasla({ id: 'b', title_en: 'Washing the face in Wudu', short_answer_en: 'Clean answer B' });
    expect(filterVerifiedFiqhEntries([a, b]).length).toBe(1);
  });

  it('gates PDF deep links strictly to verified PDF page mappings', () => {
    const unverifiedSawm = FALLBACK_MASAIL_ENTRIES.find((e) => e.id === 'bahar-e-shariat-en-v1-p982-m1')!;
    expect(hasVerifiedFiqhPdfRef(unverifiedSawm)).toBe(false);

    const verified = makeMasla({
      id: 'verified-custom-m1',
      pdf_ref: { pdf_id: 'test-pdf', pdf_page_index: 12, pdf_verified: true } as any,
    });
    expect(hasVerifiedFiqhPdfRef(verified)).toBe(true);
  });

  it('expands Roman-Urdu Fiqh search synonyms bidirectionally', () => {
    expect(matchesFiqhQueryWithSynonyms('namaz', 'salah breakers and sajdah sahw')).toBe(true);
    expect(matchesFiqhQueryWithSynonyms('roza', 'sawm and fasting')).toBe(true);
    expect(matchesFiqhQueryWithSynonyms('wuzu', 'does bleeding break wudu')).toBe(true);
    expect(matchesFiqhQueryWithSynonyms('zakat', 'zakah on gold jewelry')).toBe(true);
    expect(normalizeFiqhApiQuery('namaz')).toBe('salah');
    expect(normalizeFiqhApiQuery('roza')).toBe('fasting');
    expect(normalizeFiqhApiQuery('wuzu')).toBe('wudu');
  });

  it('strips replacement and PUA characters during Fiqh text sanitization', () => {
    expect(sanitizeFiqhDisplayText('Valid\uFFFD text\uE001 here', 'en')).toBe('Valid text here');
  });
});

describe('Audit #5: Names Pure Arabic Alphabet, Dedup, Phonetics & Ranking', () => {
  it('exposes exact 26 EN, pure 28 AR (no Urdu letters), and 36 UR alphabets', () => {
    expect(EN_ALPHABET.length).toBe(26);
    expect(AR_ALPHABET.length).toBe(28);
    expect(UR_ALPHABET.length).toBe(36);
    expect(getAlphabetForScript('ar')).toBe(AR_ALPHABET);

    const forbiddenUrduOnly = ['آ', 'پ', 'ٹ', 'چ', 'ڈ', 'ڑ', 'ژ', 'گ', 'ک', 'ہ', 'ی'];
    for (const ch of forbiddenUrduOnly) {
      expect((AR_ALPHABET as readonly string[]).includes(ch)).toBe(false);
    }
  });

  it('deduplicates Fatima and Fatimah while keeping both spellings searchable as aliases', () => {
    const base = GOLDEN_NAMES_CORE_PACK.entries.find((e) => e.id === 'girl_fatimah')!;
    const dup: NameEntry = {
      ...base,
      id: 'girl_fatima',
      english: 'Fatima',
      phonetic: 'Fatima',
      tier: 'general_dictionary',
      historicalNote: undefined,
    };
    const deduped = deduplicateNamesEntries([base, dup]);
    expect(deduped.length).toBe(1);
    expect(scoreNameSearchMatch(deduped[0], 'Fatima', '', '').matchKind).toBe('exact');
    expect(scoreNameSearchMatch(deduped[0], 'Fatimah', '', '').matchKind).toBe('exact');
  });

  it('resolves real syllable phonetics instead of echoing bare English names', () => {
    expect(resolveNamePhonetic({ english: 'Muhammad', phonetic: 'Muhammad' })).toBe('Mu-ham-mad');
    expect(resolveNamePhonetic({ english: 'Zain', phonetic: 'Zain' })).toBe('Zayn');
    expect(resolveNamePhonetic({ english: 'Zainab', phonetic: 'Zainab' })).toBe('Zay-nab');
    expect(resolveNamePhonetic({ english: 'Fatima', phonetic: 'Fatima' })).toBe('Faa-ti-mah');
    expect(resolveNamePhonetic({ english: 'Dawood', phonetic: 'Dawood' })).toBe('Daa-wood');
  });

  it('ranks Exact > Prefix > Substring > Context deterministically', () => {
    const zain = GOLDEN_NAMES_CORE_PACK.entries[0];
    const exactEntry: NameEntry = { ...zain, id: 't1', english: 'Zain', arabic: 'زَيْن', urdu: 'زین', phonetic: 'Zain', meaning: { en: 'Beauty', ur: 'خوبصورتی' } };
    const prefixEntry: NameEntry = { ...zain, id: 't2', english: 'Zainab', arabic: 'زَيْنَب', urdu: 'زینب', phonetic: 'Zainab', meaning: { en: 'Fragrant flower', ur: 'خوشبودار پھول' } };
    const subEntry: NameEntry = { ...zain, id: 't3', english: 'Huzain', arabic: 'حزين', urdu: 'حزین', phonetic: 'Huzain', meaning: { en: 'Calm', ur: 'پرسکون' } };
    const ctxEntry: NameEntry = { ...zain, id: 't4', english: 'Bilal', arabic: 'بلال', urdu: 'بلال', phonetic: 'Bilal', meaning: { en: 'Named after zain light', ur: 'نور' } };

    const sExact = scoreNameSearchMatch(exactEntry, 'zain', exactEntry.meaning.en, exactEntry.urdu);
    const sPrefix = scoreNameSearchMatch(prefixEntry, 'zain', prefixEntry.meaning.en, prefixEntry.urdu);
    const sSub = scoreNameSearchMatch(subEntry, 'zain', subEntry.meaning.en, subEntry.urdu);
    const sCtx = scoreNameSearchMatch(ctxEntry, 'zain', ctxEntry.meaning.en, ctxEntry.urdu);

    expect(sExact.score).toBeGreaterThan(sPrefix.score);
    expect(sPrefix.score).toBeGreaterThan(sSub.score);
    expect(sSub.score).toBeGreaterThan(sCtx.score);
    expect(sExact.matchKind).toBe('exact');
    expect(sPrefix.matchKind).toBe('prefix');
    expect(sSub.matchKind).toBe('substring');
    expect(sCtx.matchKind).toBe('context');
  });
});
