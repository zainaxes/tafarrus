import { describe, expect, test } from 'bun:test';
import {
  HARD_DENYLIST_AUTHORS_AND_TERMS,
  HARD_DENYLIST_BOOKLETS,
  HARD_DENYLIST_CHANNELS,
  VERIFIED_FIQH_CATEGORIES,
  VERIFIED_IBADAH_ALLOWLIST,
  getTotalIbadahItemCount,
  getVerifiedFiqhCategoryDossier,
  isAllowedFiqhExternalUrl,
  isAllowedOfficialVideoId,
  isDenylistedSunniSource,
} from '../verifiedSourceAllowlist';
import { assertCleanSunniText } from '../ibadah/validators/sunniGradingLock';

describe('Taffarus Strictly Verified Hanafi Source Allowlist & Denylist', () => {
  test('encodes exactly 4 /tadabbur/ibadah categories totaling 44 items', () => {
    const cats = new Set(VERIFIED_IBADAH_ALLOWLIST.map((i) => i.category));
    expect(cats.size).toBe(4);
    expect(getTotalIbadahItemCount()).toBe(44);

    // Gender selector & 4-way Janazah selector invariants
    const byId = new Map(VERIFIED_IBADAH_ALLOWLIST.map((i) => [i.id, i]));
    expect(byId.get('wudu')?.variantMode).toBe('gender_2way');
    expect(byId.get('ghusl')?.variantMode).toBe('gender_2way');
    expect(byId.get('namaz')?.variantMode).toBe('gender_2way');
    expect(byId.get('janazah')?.variantMode).toBe('janazah_4way');

    // Manzil renders strictly via Mushaf pointers
    expect(byId.get('manzil_quranic_protection')?.quranPointerOnly).toBe(true);
    expect(byId.get('manzil_quranic_protection')?.verifiedTextUrls.length).toBe(0);
  });

  test('encodes exactly 30 /tadabbur/fiqh categories (15 dedicated dossiers + 15 Wave-1 R2 locked)', () => {
    expect(VERIFIED_FIQH_CATEGORIES.length).toBe(30);
    const nums = VERIFIED_FIQH_CATEGORIES.map((c) => c.number).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

    const externalEnabled = VERIFIED_FIQH_CATEGORIES.filter((c) => c.externalSourcesAllowed);
    const wave1Locked = VERIFIED_FIQH_CATEGORIES.filter((c) => !c.externalSourcesAllowed);
    expect(externalEnabled.length).toBe(15);
    expect(wave1Locked.length).toBe(15);

    // Every Wave-1 locked category refuses external URLs
    for (const c of wave1Locked) {
      expect(c.verifiedUrls.length).toBe(0);
      expect(c.verifiedCodeRepos.length).toBe(0);
      expect(isAllowedFiqhExternalUrl(c.number, 'https://www.dawateislami.net/bookslibrary/ur/faizan-namaz')).toBe(false);
    }

    // Verified Fiqh category dossier lookup
    expect(getVerifiedFiqhCategoryDossier(23)?.verifiedCodeRepos).toContain(
      'https://github.com/yazinsai/islamic-inheritance-calc'
    );
    expect(isAllowedFiqhExternalUrl(25, 'https://sanha.org.za/e-numbers/')).toBe(true);
    expect(isAllowedFiqhExternalUrl(25, 'https://random-unverified-site.example.com')).toBe(false);
    expect(isAllowedOfficialVideoId('goPgxgSnFis')).toBe(true);
    expect(isAllowedOfficialVideoId('unverified123')).toBe(false);
  });

  test('blocks every single denylisted booklet, author, orientalist translator, and unofficial channel', () => {
    for (const item of [
      ...HARD_DENYLIST_BOOKLETS,
      ...HARD_DENYLIST_AUTHORS_AND_TERMS,
      ...HARD_DENYLIST_CHANNELS,
    ]) {
      expect(isDenylistedSunniSource(item)).toBe(true);
    }

    // Also verify sunniGradingLock throws on newly added denylist terms
    expect(() => assertCleanSunniText('Source: namaz-e-janaza-ka-tariqa-shafai', 't1', 'source')).toThrow();
    expect(() => assertCleanSunniText('Translated by Sir William Jones', 't2', 'source')).toThrow();
    expect(() => assertCleanSunniText('Binori Town Uddah-al-Hisn-al-Hasin', 't3', 'source')).toThrow();
    expect(() => assertCleanSunniText('Channel: @AttarKaChaman786', 't4', 'channel')).toThrow();
    expect(() => assertCleanSunniText('Verdict from en:halal tag', 't5', 'label')).toThrow();
  });

  test('allowlist contains zero denylisted URLs or strings', () => {
    for (const item of VERIFIED_IBADAH_ALLOWLIST) {
      for (const u of item.verifiedTextUrls) {
        expect(isDenylistedSunniSource(u)).toBe(false);
      }
    }
    for (const cat of VERIFIED_FIQH_CATEGORIES) {
      for (const u of [...cat.verifiedUrls, ...cat.verifiedCodeRepos]) {
        expect(isDenylistedSunniSource(u)).toBe(false);
      }
    }
  });
});
