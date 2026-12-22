import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanRecordingDisplay,
  groupBooksBySeries,
  isArchiveSourceLabel,
  isDirectoryProfile,
  isRawArchiveFilenameTitle,
} from '../../shared/catalogPresentation.js';
import { normalizeAuthorName } from '../utils/catalogHygiene';
import { CANONICAL_DESCRIPTION, HOME_HERO_LEAD } from '../../functions/middleware/seoSsr.js';
import { buildKnowledgeRouteSeo, getHomepageKnowledgeLinksHtml } from '../../functions/middleware/seoKnowledgeSsr.js';

const ROOT = path.resolve(import.meta.dir, '../..');

describe('Catalog presentation & DOM hygiene fixes', () => {
  test('1. Hero lead focuses on listener/reader value while founder bio stays on /about & JSON-LD', () => {
    expect(HOME_HERO_LEAD).not.toMatch(/Zain Ul Abidin|ZainAxes|Layyah|founded/i);
    expect(HOME_HERO_LEAD).toMatch(/Quran|bayans|naats|books/i);
    expect(CANONICAL_DESCRIPTION).toMatch(/Zain Ul Abidin|Layyah|ZainAxes/);
    const seoSsr = fs.readFileSync(path.join(ROOT, 'functions/middleware/seoSsr.js'), 'utf8');
    expect(seoSsr).toContain('<p>${escapeHtml(HOME_HERO_LEAD)}</p>');
    expect(seoSsr).toContain('description: CANONICAL_DESCRIPTION');
  });

  test('2. Scraped YouTube track titles are normalized cleanly and extract Part N', () => {
    expect(
      cleanRecordingDisplay(
        'Allama Khadim Hussain Rizvi Full Bayan ll Namaz Kab Qabool Hoti Hai ? ll Part 296',
        'Allama Khadim Hussain Rizvi'
      )
    ).toEqual({ title: 'Namaz Kab Qabool Hoti Hai?', part: 'Part 296' });

    expect(
      cleanRecordingDisplay(
        'Complete Bayan · Bargah E Risalat ﷺ Ka Adab · Allama Hafiz Saad Hussain Rizvi Official',
        'Allama Khadim Hussain Rizvi'
      )
    ).toEqual({ title: 'Bargah E Risalat ﷺ Ka Adab', part: null });

    expect(
      cleanRecordingDisplay(
        'Rula Dene Wala Bayan · Dr. Hafiz Suleman Misbahi Sahab Emotional Bayan.',
        'Suleman Misbahi'
      ).title
    ).not.toBe('Dr. Hafiz');

    expect(
      cleanRecordingDisplay(
        'Ye Bayan Krte Hoye Raza Saqib Mustafai Sahb Ro Pare · Most Emotional Bayan 2019',
        'Saqib Raza Mustafai'
      ).title
    ).not.toMatch(/\bRaza\b/);

    expect(
      cleanRecordingDisplay(
        'Khadim Hussain Rizvi Bayan · Hazrat Umer Farooq ( R.Z ) Ka Waqia',
        'Allama Khadim Hussain Rizvi'
      ).title
    ).toBe('Hazrat Umer Farooq (R.Z) Ka Waqia');

    expect(
      cleanRecordingDisplay(
        'رقت انگیز دعا · مولانا محمد عمران عطاری · Dua By Haji Muhammad Imran Attari',
        'Haji Muhammad Imran Attari'
      ).title
    ).toBe('رقت انگیز دعا');

    expect(isRawArchiveFilenameTitle('08 track 8')).toBe(true);
    expect(isRawArchiveFilenameTitle('03 mmm')).toBe(true);
    expect(isRawArchiveFilenameTitle('jerusalem 07 track 7')).toBe(true);
    expect(isRawArchiveFilenameTitle('Surah Al-Fatihah')).toBe(false);
  });

  test('3. Platform brand, radio stations, and archive uploaders are excluded from scholar directories', () => {
    expect(isDirectoryProfile('Taffarus', 'taffarus')).toBe(false);
    expect(isDirectoryProfile('Lawaih 24/7 Live Radio', 'lawaih-live-radio')).toBe(false);
    expect(isDirectoryProfile('Vocals-Only Islamic Nasheeds', 'vocals-only-nasheed-archive')).toBe(false);
    expect(isDirectoryProfile('Al Ameen Library', 'al-ameen-library-2')).toBe(false);
    expect(isDirectoryProfile('Masnoon Azkar & Durood Sharif', 'masnoon-azkar-and-durood')).toBe(false);
    expect(isDirectoryProfile('Sheikh Mishary Rashid Alafasy', 'mishary-rashid-alafasy')).toBe(true);
    expect(isDirectoryProfile('Mufti Akhtar Raza Khan Azhari (Taajush Shariah)', 'mufti-akhtar-raza-khan-azhari')).toBe(true);
  });

  test('4. Multi-volume books group into one canonical series without dropping volumes or leaking archive sources as authors', () => {
    expect(isArchiveSourceLabel('Marfat Digital Library')).toBe(true);
    expect(isArchiveSourceLabel('Raza Academy Publications')).toBe(true);
    expect(isArchiveSourceLabel('Imam Ahmad Raza Khan (Ala Hazrat)')).toBe(false);
    expect(normalizeAuthorName('Marfat Digital Library', '')).toBe('');

    const grouped = groupBooksBySeries([
      {
        id: 'old-12',
        title: 'Fatawa Ridawiyyah old-12vol',
        author_name: 'Raza Academy Publications',
        language: 'Urdu',
      },
      {
        id: 'v23',
        title: 'Fatawa Razawiyya jild 23',
        author_name: 'Imam Ahmad Raza Khan (Ala Hazrat)',
        language: 'Urdu',
      },
      {
        id: 'v1p1',
        title: 'fatawa-razawiyya-jild-1-part-1',
        author_name: 'Imam Ahmad Raza Khan (Ala Hazrat)',
        language: 'Urdu',
      },
      {
        id: 'marfat-1',
        title: 'Tafseer Zia ul Quran - Volume 4',
        author_name: 'Marfat Digital Library',
        language: 'Urdu',
      },
    ]);

    expect(grouped).toHaveLength(2);
    expect(grouped[0].seriesTitle).toBe('Fatawa Razawiyya');
    expect(grouped[0].displayAuthor).toBe('Imam Ahmad Raza Khan (Ala Hazrat)');
    expect(grouped[0].editionCount).toBe(3);
    expect(grouped[0].volumes.map((v: { id: string }) => v.id)).toEqual(['v1p1', 'v23', 'old-12']);
    expect(grouped[1].displayAuthor).toBe('');
  });

  test('5. <noscript> sits below #root with data-nosnippet and audit rule is present', () => {
    const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    expect(html.indexOf('<div id="root"></div>')).toBeLessThan(html.indexOf('<noscript'));
    expect(html).toContain('<noscript data-nosnippet>');
    const rule = fs.readFileSync(path.join(ROOT, '.agents/rules/taffarus-audit.md'), 'utf8');
    expect(rule).toContain('STRICT READ-ONLY AUDIT FOR TAFFARUS.COM');
  });

  test('6. SSR knowledge routes bind Aeon corpus, align columns, and avoid 404/Soft-404 traps', async () => {
    const workerSrc = fs.readFileSync(path.join(ROOT, 'worker/index.js'), 'utf8');
    expect(workerSrc).toContain('const seoEnv = primary(env) ? { ...env, TADABBUR_DB: aeonCorpus(env) } : env;');

    const knowledgeSrc = fs.readFileSync(path.join(ROOT, 'functions/middleware/seoKnowledgeSsr.js'), 'utf8');
    expect(knowledgeSrc).not.toContain('e.family_id');
    expect(knowledgeSrc).not.toContain('t.is_indexable');
    expect(knowledgeSrc).not.toContain('editorial_status');
    expect(knowledgeSrc).toContain('summary_en AS aeo_answer_en');

    const emptyDb = { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }) };
    const homeHtml = await getHomepageKnowledgeLinksHtml({ TADABBUR_DB: emptyDb });
    expect(homeHtml).not.toContain('/topics/patience-sabr');
    expect(homeHtml).toContain('/topics');

    const mockHadithDb = {
      prepare: (sql: string) => ({
        bind: () => ({
          first: async () =>
            sql.includes('FROM hadith_entries')
              ? {
                  id: 'sahih-bukhari:1',
                  book_slug: 'sahih-bukhari',
                  chapter_id: 'sahih-bukhari-ch-1',
                  hadith_number: '1',
                  hadith_number_int: 1,
                  narrator_en: "Narrated 'Umar bin Al-Khattab",
                  text_arabic: 'إنما الأعمال بالنيات',
                  text_english: 'Actions are judged by intentions.',
                  classical_grade: 'Sahih',
                  classical_grader: 'Imam al-Bukhari',
                  verification_status: 'published',
                }
              : null,
          all: async () => ({ results: [] }),
        }),
      }),
    };
    const bukhariSeo = await buildKnowledgeRouteSeo(
      new URL('https://taffarus.com/hadith/sahih-bukhari/1'),
      { TADABBUR_DB: mockHadithDb }
    );
    expect(bukhariSeo?.status).toBe(200);
    expect(bukhariSeo?.noindex).toBe(false);
    expect(bukhariSeo?.canonical).toBe('https://taffarus.com/hadith/sahih-bukhari/1');

    for (const [p, expectedCanon] of [
      ['/tadabbur/quran', 'https://taffarus.com/quran'],
      ['/tadabbur/hadith', 'https://taffarus.com/hadith'],
      ['/tadabbur/books', 'https://taffarus.com/books'],
    ]) {
      const seo = await buildKnowledgeRouteSeo(new URL(`https://taffarus.com${p}`), { TADABBUR_DB: emptyDb });
      expect(seo?.status).toBe(200);
      expect(seo?.canonical).toBe(expectedCanon);
      expect((seo?.bodyHtml || '').length).toBeGreaterThan(250);
    }

    const r2Mock = {
      get: async (key: string) => {
        if (key === 'tadabbur/hadith/sihah/sahih-bukhari/number_map.json') {
          return { json: async () => ({ '6116': 12 }) };
        }
        if (key === 'tadabbur/hadith/sihah/sahih-bukhari/idx/12.json') {
          return {
            json: async () => [
              {
                id: 'sahih-bukhari:6116',
                book_slug: 'sahih-bukhari',
                hadith_number: '6116',
                text_arabic: 'لا تغضب',
                text_english: 'Do not become angry.',
                classical_grade: 'Sahih',
              },
            ],
          };
        }
        return null;
      },
    };
    const r2Seo = await buildKnowledgeRouteSeo(
      new URL('https://taffarus.com/hadith/sahih-bukhari/6116'),
      { TADABBUR_DB: emptyDb, BOOKS_R2: r2Mock }
    );
    expect(r2Seo?.status).toBe(200);
    expect(r2Seo?.noindex).toBe(false);
    expect(r2Seo?.bodyHtml).toContain('Do not become angry.');
  });
});
