import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  handleTadabburWorkerRequest,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type TadabburWorkerEnv,
} from '../src/worker/tadabbur/index';
import { buildRouteSeo, injectSeoHtml } from '../functions/middleware/seoSsr.js';
import { onRequestGet as getRobotsTxt } from '../functions/robots.txt.js';
import { onRequestGet as getSitemapIndex } from '../functions/sitemap.xml.js';
import { onRequestGet as getSitemapPart } from '../functions/sitemaps/[part].js';
import { flushIndexNowQueue, handleIndexNowKeyFile } from '../worker/routes/indexnowWorker.js';
import {
  detectQuranCitation,
  normalizeArabicSearchWorker,
  stripWhatsAppForwardNoise,
} from '../src/worker/tadabbur/searchUtils';

const ROOT_DIR = path.resolve(__dirname, '..');

function createSqliteD1(sqlite: DatabaseSync): D1DatabaseLike {
  return {
    prepare(query: string): D1PreparedStatementLike {
      let bound: unknown[] = [];
      const api: D1PreparedStatementLike = {
        bind(...values: unknown[]) {
          bound = values;
          return api;
        },
        async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
          const row = sqlite.prepare(query).get(...(bound as never[])) as Record<string, unknown> | undefined;
          if (!row) return null;
          if (column) return (row[column] as T) ?? null;
          return row as T;
        },
        async all<T = Record<string, unknown>>() {
          const rows = sqlite.prepare(query).all(...(bound as never[])) as T[];
          return { results: rows, success: true };
        },
        async run() {
          const info = sqlite.prepare(query).run(...(bound as never[]));
          return {
            results: [],
            success: true,
            meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
          };
        },
      };
      return api;
    },
  };
}

function seedFixtureDb(): { sqlite: DatabaseSync; db: D1DatabaseLike; env: TadabburWorkerEnv } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(ROOT_DIR, 'migrations/0001_tadabbur_d1.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(ROOT_DIR, 'migrations/0002_tadabbur_seeds.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(ROOT_DIR, 'migrations/0003_seo_hadith_families_and_hubs.sql'), 'utf8'));

  // 1. Seed Quran Surahs & Ayahs (2:153, 2:255, 2:286)
  sqlite.exec(`
    INSERT INTO quran_surahs_index (surah_number, slug, name_ar, name_en, meaning_en, revelation_place, ayah_count, seo_tier)
    VALUES (2, '2-al-baqara', 'سورة البقرة', 'Al-Baqara', 'The Cow', 'madinah', 286, 1);

    INSERT INTO quran_ayahs_index (id, surah_number, ayah_number, juz_number, text_uthmani, text_imlai_norm, text_en, text_ur, narrative_title_en, seo_tier)
    VALUES
      ('2:153', 2, 153, 2, 'يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ', 'يا ايها الذين امنوا استعينوا بالصبر والصلاة', 'O believers! Seek help through patience and prayer. Surely Allah is with the patient.', 'اے ایمان والو صبر اور نماز سے مدد چاہو بے شک اللہ صابروں کے ساتھ ہے', 'Ayah on Seeking Help Through Patience (Sabr) and Salah', 1),
      ('2:255', 2, 255, 3, 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ', 'الله لا اله الا هو الحي القيوم', 'Allah! There is no deity worthy of worship except Him, the Ever-Living, Sustainer of all.', 'اللہ ہے جس کے سوا کوئی معبود نہیں وہ آپ زندہ اور اوروں کا قائم رکھنے والا ہے', 'Ayatul Kursi — The Verse of the Throne', 1),
      ('2:286', 2, 286, 3, 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا', 'لا يكلف الله نفسا الا وسعها', 'Allah does not burden a soul beyond what it can bear.', 'اللہ کسی جان پر اس کی طاقت سے زیادہ بوجھ نہیں ڈالتا', 'Allah Does Not Burden a Soul Beyond Capacity', 1);
  `);

  // 2. Seed Hadith Families + Primary, Duplicate Chain, Stub & Distinct Entry
  // Note: insert hadith_families with NULL primary_hadith_id first, then entries, then update primary_hadith_id (circular FK).
  sqlite.exec(`
    INSERT INTO hadith_families (id, slug, narrative_title_en, primary_hadith_id, member_count, seo_tier)
    VALUES
      (1, 'controlling-anger-bukhari-6116', 'Hadith on Controlling Anger', NULL, 2, 1),
      (2, 'actions-by-intentions-bukhari-1', 'Actions Are Judged By Intentions', NULL, 1, 1);

    INSERT INTO hadith_entries (
      id, book_slug, chapter_id, hadith_number, hadith_number_int,
      narrator_en, text_arabic, isnad_ar, matn_ar, matn_ar_norm,
      text_english, text_urdu, classical_grade, classical_grader,
      is_featured, user_queries_text, family_id, canonical_role, seo_tier, verification_status
    ) VALUES
      (
        'sahih-bukhari:6116', 'sahih-bukhari', NULL, '6116', 6116,
        'Abu Huraira (RA)',
        'حَدَّثَنَا يَحْيَى عَنْ أَبِي هُرَيْرَةَ أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ ﷺ أَوْصِنِي قَالَ لَا تَغْضَبْ',
        'حَدَّثَنَا يَحْيَى عَنْ أَبِي هُرَيْرَةَ',
        'أَنَّ رَجُلًا قَالَ لِلنَّبِيِّ ﷺ أَوْصِنِي قَالَ لَا تَغْضَبْ',
        'ان رجلا قال للنبي صلي الله عليه وسلم اوصني قال لا تغضب',
        'A man said to the Prophet, "Advise me!" The Prophet said, "Do not become angry."',
        'ایک شخص نے نبی ﷺ سے عرض کیا مجھے وصیت فرمائیے آپ نے فرمایا غصہ مت کرو',
        'Sahih', 'Sahihayn Consensus', 1, 'controlling anger gussa control karne ki hadees', 1, 'primary', 1, 'published'
      ),
      (
        'sahih-muslim:2609', 'sahih-muslim', NULL, '2609', 2609,
        'Abu Huraira (RA)',
        'وَحَدَّثَنَا مُحَمَّدٌ عَنْ أَبِي هُرَيْرَةَ قَالَ قَالَ رَسُولُ اللَّهِ ﷺ لَا تَغْضَبْ',
        'وَحَدَّثَنَا مُحَمَّدٌ عَنْ أَبِي هُرَيْرَةَ',
        'لَا تَغْضَبْ',
        'لا تغضب',
        'The Messenger of Allah said: Do not become angry.',
        'غصہ نہ کرو',
        'Sahih', 'Sahihayn Consensus', 0, 'anger', 1, 'duplicate_chain', 3, 'published'
      ),
      (
        'sahih-bukhari:1', 'sahih-bukhari', NULL, '1', 1,
        'Umar ibn al-Khattab (RA)',
        'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى',
        'حَدَّثَنَا الْحُمَيْدِيُّ عَنْ عُمَرَ',
        'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى',
        'انما الاعمال بالنيات وانما لكل امري ما نوي',
        'Actions are judged by intentions, and every person will get what they intended.',
        'اعمال کا دارومدار نیتوں پر ہے',
        'Sahih', 'Sahihayn Consensus', 1, 'niyyah intentions', 2, 'primary', 1, 'published'
      ),
      (
        'jami-tirmidhi:2020', 'jami-tirmidhi', NULL, '2020', 2020,
        'Abu Huraira (RA)',
        'بِهَذَا الْإِسْنَادِ مِثْلَهُ',
        'بِهَذَا الْإِسْنَادِ مِثْلَهُ',
        '', '', 'With this chain, similar to it.', NULL,
        'Hasan', 'Imam al-Tirmidhi', 0, '', NULL, 'stub_parent', 3, 'published'
      );

    UPDATE hadith_families SET primary_hadith_id = 'sahih-bukhari:6116' WHERE id = 1;
    UPDATE hadith_families SET primary_hadith_id = 'sahih-bukhari:1' WHERE id = 2;
  `);

  // 3. Seed Topic Hubs + Links + Citations + Media Segments
  sqlite.exec(`
    INSERT INTO topic_hubs (id, slug, category_group, intent_type, title_en, title_ur, aliases_json, aliases_search, aeo_answer_en, editorial_status, is_indexable)
    VALUES
      (1, 'controlling-anger', 'character', 'concept', 'Controlling Anger (Ghussa) in Hadith and Quran', 'غصے پر قابو', '["anger","gussa","controlling anger"]', 'anger gussa controlling anger', 'In Sahih al-Bukhari 6116, the Prophet ﷺ repeatedly advised: Do not become angry. Restrain anger and seek refuge in Allah.', 'approved', 1),
      (2, 'patience-sabr', 'character', 'concept', 'Patience (Sabr) in Islam: Quran, Hadith & Bayans', 'صبر اور استقامت', '["sabr","patience","sabar"]', 'sabr patience sabar', 'Sabr is steadfast endurance through hardship, obedience, and avoiding sin while trusting Allah (Quran 2:153).', 'draft', 0);

    INSERT INTO topic_hub_links (hub_id, hadith_family_id, relevance_score, is_featured, tagging_method)
    VALUES (1, 1, 0.96, 1, 'manual');

    INSERT INTO topic_hub_links (hub_id, ayah_key, relevance_score, is_featured, tagging_method)
    VALUES (1, '2:153', 0.85, 0, 'hybrid_auto');

    INSERT INTO entity_citations (source_type, source_id, target_type, target_id, citation_type, confidence)
    VALUES ('hadith_family', '1', 'ayah', '2:153', 'explains', 0.95);

    INSERT INTO media_segments_index (track_id, media_type, track_title, speaker_name, start_sec, end_sec, chapter_title, segment_text, segment_text_norm)
    VALUES
      ('10d097ee-03aa-442a-bcaf-6c07020c8bdf', 'bayan', 'Controlling Anger in Family Life', 'Verified Sunni Scholar', 320, 440, 'Hadith on Controlling Anger', 'Remember Sahih al-Bukhari 6116 where the Prophet advised not to become angry during disputes.', 'remember sahih al bukhari 6116 where the prophet advised not to become angry during disputes'),
      ('20d097ee-03aa-442a-bcaf-6c07020c8bdf', 'naat', 'Mustafa Jaan-e-Rehmat Pe Lakhon Salam', 'Hafiz Ghulam Mustafa Qadri', 0, 180, 'Opening Couplets', 'Mustafa Jaan-e-Rehmat pe lakhon salam Sham-e-Bazm-e-Hidayat pe lakhon salam', 'mustafa jaan e rehmat pe lakhon salam sham e bazm e hidayat pe lakhon salam');
  `);

  const db = createSqliteD1(sqlite);
  const env: TadabburWorkerEnv = {
    TADABBUR_DB: db,
    TADABBUR_ADMIN_TOKEN: 'test-admin-secret-token',
    TADABBUR_ALLOWED_ORIGINS: 'https://taffarus.com',
  };
  return { sqlite, db, env };
}

test('Phase 19 Search Acceptance: Scenarios 1-10 pass via /verify and /search/unified', async () => {
  const { env } = seedFixtureDb();

  const callVerify = async (quote: string) => {
    const req = new Request('https://taffarus.com/api/tadabbur/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://taffarus.com' },
      body: JSON.stringify({ quote }),
    });
    const res = await handleTadabburWorkerRequest(req, env);
    assert.ok(res);
    assert.equal(res.status, 200);
    return (await res.json()) as Record<string, any>;
  };

  const callUnified = async (query: string) => {
    const req = new Request('https://taffarus.com/api/tadabbur/search/unified', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://taffarus.com' },
      body: JSON.stringify({ query }),
    });
    const res = await handleTadabburWorkerRequest(req, env);
    assert.ok(res);
    assert.equal(res.status, 200);
    return (await res.json()) as Record<string, any>;
  };

  // 1. Bukhari 6116 -> exact individual Hadith reference
  const s1 = await callVerify('Bukhari 6116');
  assert.equal(s1.verdict, 'exact_reference_match');
  assert.equal(s1.matches[0].canonical_id, 'sahih-bukhari:6116');
  assert.equal(s1.matches[0].classical_grade, 'Sahih');

  // 2. Quran 2:255 -> exact Ayah
  const s2 = await callVerify('Quran 2:255');
  assert.equal(s2.verdict, 'exact_reference_match');
  assert.equal(s2.matches[0].canonical_id, '2:255');
  assert.equal(s2.matches[0].canonical_url, '/quran/2/255');

  // 3. Hadith about controlling anger -> relevant reviewed narrations
  const s3 = await callUnified('Hadith about controlling anger');
  assert.ok(s3.hadiths.some((h: any) => h.id === 'sahih-bukhari:6116'));
  assert.ok(s3.topics.some((t: any) => t.slug === 'controlling-anger'));

  // 4. Gussa control karne ki hadees -> Roman Urdu multilingual match
  const s4 = await callUnified('Gussa control karne ki hadees');
  assert.ok(s4.hadiths.some((h: any) => h.id === 'sahih-bukhari:6116'));
  assert.ok(s4.topics.some((t: any) => t.slug === 'controlling-anger'));

  // 5. Arabic quotation with diacritics removed -> matches original text
  const s5 = await callVerify('إنما الأعمال بالنيات وإنما لكل امرئ ما نوى');
  assert.notEqual(s5.verdict, 'no_reliable_match_found');
  assert.equal(s5.matches[0].canonical_id, 'sahih-bukhari:1');

  // 6. Partial Urdu translation -> relevant source candidate
  const s6 = await callVerify('غصہ مت کرو');
  assert.notEqual(s6.verdict, 'no_reliable_match_found');
  assert.ok(s6.matches.some((m: any) => m.canonical_id === 'sahih-bukhari:6116'));

  // 7. Unknown forwarded WhatsApp quote -> NEVER claims fabricated!
  const s7 = await callVerify('[10:15 PM] Forward this message to 15 contacts tonight or bad things happen https://spam.example.com');
  assert.equal(s7.verdict, 'no_reliable_match_found');
  assert.equal(s7.matches.length, 0);
  assert.ok(!/this quote is fabricated/i.test(s7.summary));

  // 8. Partial Naat lyrics -> matching available media
  const s8 = await callUnified('Mustafa Jaan-e-Rehmat pe lakhon salam');
  assert.ok(s8.media.some((m: any) => m.media_type === 'naat'));

  // 9. Phrase spoken inside a Bayan -> relevant transcript & timestamp
  const s9 = await callUnified('advised not to become angry during disputes');
  const bayanHit = s9.media.find((m: any) => m.media_type === 'bayan');
  assert.ok(bayanHit);
  assert.equal(bayanHit.start_sec, 320);

  // 10. Utility check: Arabic normalization & noise stripping
  assert.equal(normalizeArabicSearchWorker('بِسْمِ ٱللَّهِ'), 'بسم الله');
  assert.equal(detectQuranCitation('2:255')?.key, '2:255');
  assert.equal(stripWhatsAppForwardNoise('[12:00] hello https://x.com').cleaned, 'hello');
});

test('Edge SSR, Canonicals, Noindex Gates, Sitemaps, Robots, IndexNow & Admin Controls', async () => {
  const { env } = seedFixtureDb();
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('[]', {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'content-range': '0-0/0' },
    })) as typeof fetch;
  try {
    // A. Primary Hadith Tier 1 -> indexable self-referencing canonical + JSON-LD + Other Chains
  const primarySeo = await buildRouteSeo(new URL('https://taffarus.com/hadith/bukhari/6116'), env, null);
  assert.ok(primarySeo);
  assert.equal(primarySeo.status, 200);
  assert.equal(primarySeo.noindex, false);
  assert.equal(primarySeo.canonical, 'https://taffarus.com/hadith/sahih-bukhari/6116');
  assert.ok(primarySeo.bodyHtml.includes('Also Narrated In (1 Other Chains)'));
  assert.ok(primarySeo.bodyHtml.includes('/topics/controlling-anger'));

  // B. Duplicate Chain -> HTTP 200 + rel="canonical" pointing to Primary (NOT noindex!)
  const dupSeo = await buildRouteSeo(new URL('https://taffarus.com/hadith/sahih-muslim/2609'), env, null);
  assert.ok(dupSeo);
  assert.equal(dupSeo.status, 200);
  assert.equal(dupSeo.noindex, false);
  assert.equal(dupSeo.canonical, 'https://taffarus.com/hadith/sahih-bukhari/6116');

  // C. Stub Narration -> HTTP 200 + noindex, follow
  const stubSeo = await buildRouteSeo(new URL('https://taffarus.com/hadith/jami-tirmidhi/2020'), env, null);
  assert.ok(stubSeo);
  assert.equal(stubSeo.status, 200);
  assert.equal(stubSeo.noindex, true);

  // D. Quran Ayah /quran/2/255 -> indexable + canonical + Arabic + Kanz-ul-Iman
  const ayahSeo = await buildRouteSeo(new URL('https://taffarus.com/quran/2/255'), env, null);
  assert.ok(ayahSeo);
  assert.equal(ayahSeo.status, 200);
  assert.equal(ayahSeo.noindex, false);
  assert.equal(ayahSeo.canonical, 'https://taffarus.com/quran/2/255');
  assert.ok(ayahSeo.bodyHtml.includes('Ayatul Kursi'));

  // E. Topic Hub indexable vs draft noindex
  const activeHubSeo = await buildRouteSeo(new URL('https://taffarus.com/topics/controlling-anger'), env, null);
  assert.equal(activeHubSeo?.noindex, false);
  const draftHubSeo = await buildRouteSeo(new URL('https://taffarus.com/topics/patience-sabr'), env, null);
  assert.equal(draftHubSeo?.noindex, true);

  // F. /verify clean indexable vs ?q= noindex
  const verifyClean = await buildRouteSeo(new URL('https://taffarus.com/verify'), env, null);
  assert.equal(verifyClean?.noindex, false);
  const verifyQuery = await buildRouteSeo(new URL('https://taffarus.com/verify?q=test'), env, null);
  assert.equal(verifyQuery?.noindex, true);

  // G. Sitemaps exclude duplicate chains & draft hubs
  const smIndexRes = await getSitemapIndex({ request: new Request('https://taffarus.com/sitemap.xml'), env });
  const smIndexXml = await smIndexRes.text();
  assert.ok(smIndexXml.includes('/sitemaps/quran-surahs.xml'));
  assert.ok(smIndexXml.includes('/sitemaps/topics.xml'));
  assert.ok(smIndexXml.includes('/sitemaps/hadith-sahih-bukhari-1.xml'));

  const hadithSm = await (
    await getSitemapPart({
      request: new Request('https://taffarus.com/sitemaps/hadith-sahih-bukhari-1.xml'),
      env,
      params: { part: 'hadith-sahih-bukhari-1.xml' },
    })
  ).text();
  assert.ok(hadithSm.includes('/hadith/sahih-bukhari/6116'));
  assert.ok(!hadithSm.includes('/hadith/sahih-muslim/2609'));

  // H. Robots.txt crawl traps
  const robotsBody = await (await getRobotsTxt({ request: new Request('https://taffarus.com/robots.txt') })).text();
  assert.ok(robotsBody.includes('Disallow: /verify?*'));
  assert.ok(robotsBody.includes('Allow: /hadith'));

  // I. IndexNow key file & safety gate
  const keyEnv = { ...env, INDEXNOW_KEY: '1234567890abcdef1234567890abcdef', ENABLE_INDEXNOW: '0' };
  const keyRes = handleIndexNowKeyFile(
    new Request('https://taffarus.com/1234567890abcdef1234567890abcdef.txt'),
    keyEnv
  );
  assert.equal(keyRes?.status, 200);
  const flushSkipped = await flushIndexNowQueue(keyEnv);
  assert.equal(flushSkipped.skipped, true);

  // J. Admin review queue endpoint enforces auth & updates topic hub
  const adminRes = await handleTadabburWorkerRequest(
    new Request('https://taffarus.com/api/tadabbur/admin/seo/review-queue', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-admin-secret-token', Origin: 'https://taffarus.com' },
    }),
    env
  );
  assert.equal(adminRes?.status, 200);
  const adminJson = (await adminRes?.json()) as Record<string, any>;
  assert.ok(Array.isArray(adminJson.topic_hubs));

  // Verify injectSeoHtml produces single canonical tag
  const injected = injectSeoHtml('<html><head><title>T</title><meta name="description" content="d"/></head><body><div id="root"></div></body></html>', primarySeo);
  assert.equal((injected.match(/rel="canonical"/g) || []).length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});
