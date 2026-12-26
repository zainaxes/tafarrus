import { describe, expect, test } from 'bun:test';
import {
  HARD_DENYLIST_AUTHORS_AND_TERMS,
  HARD_DENYLIST_BOOKLETS,
  HARD_DENYLIST_CHANNELS,
  VERIFIED_CLASSICAL_CORE_URLS,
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

  test('encodes 30/30 verified /tadabbur/fiqh categories with classical core encyclopedias', () => {
    expect(VERIFIED_FIQH_CATEGORIES.length).toBe(30);
    const nums = VERIFIED_FIQH_CATEGORIES.map((c) => c.number).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

    expect(VERIFIED_CLASSICAL_CORE_URLS.length).toBe(11);
    for (const c of VERIFIED_FIQH_CATEGORIES) {
      expect(c.externalSourcesAllowed).toBe(true);
      expect(c.verifiedUrls.length).toBeGreaterThan(0);
      expect(c.officialVideoIds.length).toBeGreaterThan(0);
    }

    // Shared classical core encyclopedia URLs allowed across categories
    expect(
      isAllowedFiqhExternalUrl(4, 'https://archive.org/details/FatawaRazawiyya')
    ).toBe(true);
    expect(
      isAllowedFiqhExternalUrl(28, 'https://www.dawateislami.net/bookslibrary/ur/bahar-e-shariat-jild-1')
    ).toBe(true);

    // Spot-check Part 2B categories & honest gaps on Category 30
    expect(getVerifiedFiqhCategoryDossier(23)?.verifiedCodeRepos).toContain(
      'https://github.com/yazinsai/islamic-inheritance-calc'
    );
    expect(isAllowedFiqhExternalUrl(25, 'https://sanha.org.za/e-numbers/')).toBe(true);
    expect(isAllowedFiqhExternalUrl(25, 'https://random-unverified-site.example.com')).toBe(false);
    expect(
      isAllowedFiqhExternalUrl(
        30,
        'https://www.fatwaqa.com/ur/books/fiqh-o-usool-e-fiqh/plastic-surgery-fiqh-islami-ki-roshni-me'
      )
    ).toBe(true);
    expect(getVerifiedFiqhCategoryDossier(30)?.pendingAuditSubtopics?.length).toBe(2);

    // Official video IDs across Part 1 + Part 2B
    expect(isAllowedOfficialVideoId('goPgxgSnFis')).toBe(true);
    expect(isAllowedOfficialVideoId('fh8qLwboil0')).toBe(true);
    expect(isAllowedOfficialVideoId('blkUPgvU7zY')).toBe(true);
    expect(isAllowedOfficialVideoId('s3yGzZQ6e3k')).toBe(true);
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

    // Ensure official Mufti Muhammad Akmal references are NOT false-positived
    expect(isDenylistedSunniSource('Mufti Muhammad Akmal — ARY Qtv')).toBe(false);
    expect(isDenylistedSunniSource('Mufti Akmal')).toBe(false);

    // Also verify sunniGradingLock throws on denylist terms incl. Part 2B additions
    expect(() => assertCleanSunniText('Source: namaz-e-janaza-ka-tariqa-shafai', 't1', 'source')).toThrow();
    expect(() => assertCleanSunniText('https://www.dawateislami.net/bookslibrary/ur/azaan-k-fazail-masail-shafi/page-1', 't1b', 'source')).toThrow();
    expect(() => assertCleanSunniText('Translated by Sir William Jones', 't2', 'source')).toThrow();
    expect(() => assertCleanSunniText('Binori Town Uddah-al-Hisn-al-Hasin', 't3', 'source')).toThrow();
    expect(() => assertCleanSunniText('Channel: @AttarKaChaman786', 't4', 'channel')).toThrow();
    expect(() => assertCleanSunniText('Verdict from en:halal tag', 't5', 'label')).toThrow();
    expect(() => assertCleanSunniText('Speaker: Javed Ahmad Ghamidi', 't6', 'speaker')).toThrow();
    expect(() => assertCleanSunniText('Channel: Soban Attari', 't7', 'channel')).toThrow();
    expect(() => assertCleanSunniText('Channel: Mufti Akmal Sahab', 't8', 'channel')).toThrow();
  });

  test('allowlist contains zero denylisted URLs or strings', () => {
    for (const u of VERIFIED_CLASSICAL_CORE_URLS) {
      expect(isDenylistedSunniSource(u)).toBe(false);
    }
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
