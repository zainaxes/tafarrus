import { describe, expect, it } from 'bun:test';
import fs from 'fs';
import path from 'path';
import {
  formatQuranPointerLabel,
  isPlaceholderQuranText,
  resolveIbadahSectionHeading,
} from '../modules/tadabbur/ibadah/ibadahMushafHydration';
import {
  getLocalFajrDayKey,
  isLatinScriptText,
} from '../modules/tadabbur/ibadah/ibadahCounters';
import { MANZIL_QURAN_POINTERS } from '../modules/tadabbur/ibadah/data/goldenSeedPack';

function readRepo(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
}

describe('Audit #6: Tadabbur Ibadah & Clips Cleanliness', () => {
  it('removes fake 24-bar MinimalWaveformPulse from Clips backdrop overlay', () => {
    const overlay = readRepo('src/components/lamhat/LamhatSafeZoneOverlay.tsx');
    expect(overlay.includes('MinimalWaveformPulse')).toBe(false);
  });

  it('returns pure Arabic section headings in Arabic mode (no hardcoded Urdu)', () => {
    expect(resolveIbadahSectionHeading('purification', 'ar')).toBe('الطهارة والوضوء');
    expect(resolveIbadahSectionHeading('obligatory', 'ar')).toBe('الصلوات المفروضة والوتر');
    expect(resolveIbadahSectionHeading('sunnah', 'ar')).toBe('النوافل والصلوات الخاصة');
    expect(resolveIbadahSectionHeading('duas', 'ar')).toBe('الأدعية والأذكار');
    expect(resolveIbadahSectionHeading('search', 'ar')).toBe('النتائج');

    expect(resolveIbadahSectionHeading('purification', 'ur')).toBe('طہارت و وضو');
    expect(resolveIbadahSectionHeading('purification', 'en')).toBe('Purification & Ablution');
  });

  it('detects legacy placeholder strings so they never reach the UI', () => {
    expect(
      isPlaceholderQuranText(
        'The 33 classical Quranic verses of spiritual protection (resolved live from Mushaf & Kanz-ul-Iman).'
      )
    ).toBe(true);
    expect(
      isPlaceholderQuranText('Full Kanz-ul-Iman translation of Ayat-ul-Kursi resolved live from the Mushaf.')
    ).toBe(true);
    expect(
      isPlaceholderQuranText('Allah – there is no God except Him; He is Alive and the Upholder.')
    ).toBe(false);
  });

  it('resolves all Manzil pointers and Ayat-ul-Kursi (2:255) against real quran-kanzuliman-all.json', () => {
    const raw = readRepo('public/tadabbur-data/quran-kanzuliman-all.json');
    const bundle = JSON.parse(raw) as {
      surahs: Array<{ surah: number; ayahs: Array<{ a: number; ar: string; ur: string; en: string }> }>;
    };
    const bySurah = new Map<number, Map<number, { ar: string; ur: string; en: string }>>();
    for (const s of bundle.surahs) {
      const m = new Map<number, { ar: string; ur: string; en: string }>();
      for (const a of s.ayahs) m.set(a.a, a);
      bySurah.set(s.surah, m);
    }

    // Verify all 18 Manzil Surah ranges resolve completely with non-empty AR, UR, EN
    let totalAyahs = 0;
    for (const ptr of MANZIL_QURAN_POINTERS) {
      const surahMap = bySurah.get(ptr.surah);
      expect(surahMap).toBeDefined();
      for (let a = ptr.fromAyah; a <= ptr.toAyah; a++) {
        const row = surahMap!.get(a);
        expect(row).toBeDefined();
        expect(row!.ar.length).toBeGreaterThan(0);
        expect(row!.ur.length).toBeGreaterThan(0);
        expect(row!.en.length).toBeGreaterThan(0);
        totalAyahs += 1;
      }
    }
    expect(totalAyahs).toBeGreaterThanOrEqual(33);

    // Verify Ayat-ul-Kursi 2:255 label
    expect(formatQuranPointerLabel({ surah: 2, fromAyah: 255, toAyah: 255 }, 'en')).toBe(
      'Surah Al-Baqara · 2:255'
    );
  });

  it('rolls local Fajr counter day key over at 05:00 local time', () => {
    const beforeFajr = new Date(2026, 11, 22, 4, 30, 0);
    const afterFajr = new Date(2026, 11, 22, 5, 1, 0);
    expect(getLocalFajrDayKey(beforeFajr)).toBe('2026-12-21');
    expect(getLocalFajrDayKey(afterFajr)).toBe('2026-12-22');
  });

  it('isolates Latin strings inside RTL views', () => {
    expect(isLatinScriptText('Recite 3 times.')).toBe(true);
    expect(isLatinScriptText('اللهم أنت السلام')).toBe(false);
    expect(isLatinScriptText('')).toBe(false);
  });

  it('verifies Ibadah screen source invariants (theme vars, Nastaleeq, Escape, Bookmark, Share, URL sync)', () => {
    const idx = readRepo('src/modules/tadabbur/ibadah/ClassicalIbadahIndexScreen.tsx');
    const rdr = readRepo('src/modules/tadabbur/ibadah/ClassicalIbadahReaderScreen.tsx');
    expect(idx.includes('var(--paper-surface)')).toBe(true);
    expect(idx.includes('#181818')).toBe(false);
    expect(idx.includes('resolveIbadahSectionHeading')).toBe(true);
    expect(idx.includes('tquran-scroll-lane')).toBe(true);
    expect(rdr.includes('MASAIL_URDU_FONT')).toBe(true);
    expect(rdr.includes('ibadah-repeat-counter-')).toBe(true);
    expect(rdr.includes('ibadah-reader-bookmark-btn')).toBe(true);
    expect(rdr.includes('ibadah-reader-share-btn')).toBe(true);
    expect(rdr.includes('ibadah-reader-fullscreen-btn')).toBe(true);
    expect(rdr.includes('syncUrlPageParam')).toBe(true);
    expect(rdr.includes('FullScreenReaderShell')).toBe(true);
  });
});
