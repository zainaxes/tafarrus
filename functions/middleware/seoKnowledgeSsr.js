import { readSurah } from './quranAssets.js';
/**
 * Edge SSR Knowledge Graph Module for Taffarus (Quran Surahs/Ayahs, Canonical Hadiths,
 * Curated Topic Hubs, WhatsApp Reference Verifier, and Media Citation/Clip Enrichment).
 *
 * Reads precomputed links from Cloudflare D1 (`env.TADABBUR_DB`) with zero runtime vector scans.
 * Preserves existing visual tokens (#162424 / #1C2E2E / #348888 / #64C2C2 / #F0F5F5) and
 * strict Ahl-us-Sunnah classical grading integrity.
 */

const SITE_URL = 'https://taffarus.com';

const WRAPPER_STYLE =
  'max-width:920px;margin:0 auto;padding:24px;height:100%;overflow-y:auto;box-sizing:border-box;color:#F0F5F5;background:#162424;font-family:system-ui,sans-serif;line-height:1.6';

const HADITH_BOOK_META = {
  'sahih-bukhari': { title: 'Sahih al-Bukhari', ar: 'صحيح البخاري', compiler: 'Imam Muhammad ibn Ismail al-Bukhari' },
  'sahih-muslim': { title: 'Sahih Muslim', ar: 'صحيح مسلم', compiler: 'Imam Muslim ibn al-Hajjaj' },
  'sunan-abi-dawud': { title: 'Sunan Abi Dawud', ar: 'سنن أبي داود', compiler: 'Imam Abu Dawud al-Sijistani' },
  'jami-tirmidhi': { title: 'Jami at-Tirmidhi', ar: 'جامع الترمذي', compiler: 'Imam Abu Isa al-Tirmidhi' },
  'sunan-nasai': { title: "Sunan an-Nasa'i", ar: 'سنن النسائي', compiler: "Imam Ahmad ibn Shu'ayb al-Nasa'i" },
  'sunan-ibn-majah': { title: 'Sunan Ibn Majah', ar: 'سنن ابن ماجه', compiler: 'Imam Muhammad ibn Yazid Ibn Majah' },
};

const HADITH_SHORT_TO_CANONICAL = {
  bukhari: 'sahih-bukhari',
  'sahih-bukhari': 'sahih-bukhari',
  muslim: 'sahih-muslim',
  'sahih-muslim': 'sahih-muslim',
  abudawud: 'sunan-abi-dawud',
  'abu-dawud': 'sunan-abi-dawud',
  'abi-dawud': 'sunan-abi-dawud',
  'sunan-abi-dawud': 'sunan-abi-dawud',
  tirmidhi: 'jami-tirmidhi',
  'jami-tirmidhi': 'jami-tirmidhi',
  nasai: 'sunan-nasai',
  'sunan-nasai': 'sunan-nasai',
  ibnmajah: 'sunan-ibn-majah',
  'ibn-majah': 'sunan-ibn-majah',
  'sunan-ibn-majah': 'sunan-ibn-majah',
};

// Compact 114-Surah canonical table [nameEn, meaningEn, revelationPlace, ayahCount]
const SURAH_TABLE = [
  null,
  ['Al-Faatiha', 'The Opening', 'makkah', 7],
  ['Al-Baqara', 'The Cow', 'madinah', 286],
  ['Aal-i-Imraan', 'The Family of Imraan', 'madinah', 200],
  ['An-Nisaa', 'The Women', 'madinah', 176],
  ['Al-Maaida', 'The Table', 'madinah', 120],
  ["Al-An'aam", 'The Cattle', 'makkah', 165],
  ["Al-A'raaf", 'The Heights', 'makkah', 206],
  ['Al-Anfaal', 'The Spoils of War', 'madinah', 75],
  ['At-Tawba', 'The Repentance', 'madinah', 129],
  ['Yunus', 'Jonas', 'makkah', 109],
  ['Hud', 'Hud', 'makkah', 123],
  ['Yusuf', 'Joseph', 'makkah', 111],
  ["Ar-Ra'd", 'The Thunder', 'madinah', 43],
  ['Ibrahim', 'Abraham', 'makkah', 52],
  ['Al-Hijr', 'The Rock', 'makkah', 99],
  ['An-Nahl', 'The Bee', 'makkah', 128],
  ['Al-Israa', 'The Night Journey', 'makkah', 111],
  ['Al-Kahf', 'The Cave', 'makkah', 110],
  ['Maryam', 'Mary', 'makkah', 98],
  ['Taa-Haa', 'Taa-Haa', 'makkah', 135],
  ['Al-Anbiyaa', 'The Prophets', 'makkah', 112],
  ['Al-Hajj', 'The Pilgrimage', 'madinah', 78],
  ['Al-Muminoon', 'The Believers', 'makkah', 118],
  ['An-Noor', 'The Light', 'madinah', 64],
  ['Al-Furqaan', 'The Criterion', 'makkah', 77],
  ["Ash-Shu'araa", 'The Poets', 'makkah', 227],
  ['An-Naml', 'The Ant', 'makkah', 93],
  ['Al-Qasas', 'The Stories', 'makkah', 88],
  ['Al-Ankaboot', 'The Spider', 'makkah', 69],
  ['Ar-Room', 'The Romans', 'makkah', 60],
  ['Luqman', 'Luqman', 'makkah', 34],
  ['As-Sajda', 'The Prostration', 'makkah', 30],
  ['Al-Ahzaab', 'The Clans', 'madinah', 73],
  ['Saba', 'Sheba', 'makkah', 54],
  ['Faatir', 'The Originator', 'makkah', 45],
  ['Yaseen', 'Yaseen', 'makkah', 83],
  ['As-Saaffaat', 'Those drawn up in Ranks', 'makkah', 182],
  ['Saad', 'The letter Saad', 'makkah', 88],
  ['Az-Zumar', 'The Groups', 'makkah', 75],
  ['Ghafir', 'The Forgiver', 'makkah', 85],
  ['Fussilat', 'Explained in detail', 'makkah', 54],
  ['Ash-Shura', 'Consultation', 'makkah', 53],
  ['Az-Zukhruf', 'Ornaments of gold', 'makkah', 89],
  ['Ad-Dukhaan', 'The Smoke', 'makkah', 59],
  ['Al-Jaathiya', 'Crouching', 'makkah', 37],
  ['Al-Ahqaf', 'The Dunes', 'makkah', 35],
  ['Muhammad', 'Muhammad', 'madinah', 38],
  ['Al-Fath', 'The Victory', 'madinah', 29],
  ['Al-Hujuraat', 'The Inner Apartments', 'madinah', 18],
  ['Qaaf', 'The letter Qaaf', 'makkah', 45],
  ['Adh-Dhaariyat', 'The Winnowing Winds', 'makkah', 60],
  ['At-Tur', 'The Mount', 'makkah', 49],
  ['An-Najm', 'The Star', 'makkah', 62],
  ['Al-Qamar', 'The Moon', 'makkah', 55],
  ['Ar-Rahmaan', 'The Beneficent', 'madinah', 78],
  ['Al-Waaqia', 'The Inevitable', 'makkah', 96],
  ['Al-Hadid', 'The Iron', 'madinah', 29],
  ['Al-Mujaadila', 'The Pleading Woman', 'madinah', 22],
  ['Al-Hashr', 'The Exile', 'madinah', 24],
  ['Al-Mumtahana', 'She that is to be examined', 'madinah', 13],
  ['As-Saff', 'The Ranks', 'madinah', 14],
  ["Al-Jumu'a", 'Friday', 'madinah', 11],
  ['Al-Munaafiqoon', 'The Hypocrites', 'madinah', 11],
  ['At-Taghaabun', 'Mutual Disillusion', 'madinah', 18],
  ['At-Talaaq', 'Divorce', 'madinah', 12],
  ['At-Tahrim', 'The Prohibition', 'madinah', 12],
  ['Al-Mulk', 'The Sovereignty', 'makkah', 30],
  ['Al-Qalam', 'The Pen', 'makkah', 52],
  ['Al-Haaqqa', 'The Reality', 'makkah', 52],
  ["Al-Ma'aarij", 'The Ascending Stairways', 'makkah', 44],
  ['Nooh', 'Noah', 'makkah', 28],
  ['Al-Jinn', 'The Jinn', 'makkah', 28],
  ['Al-Muzzammil', 'The Enshrouded One', 'makkah', 20],
  ['Al-Muddaththir', 'The Cloaked One', 'makkah', 56],
  ['Al-Qiyaama', 'The Resurrection', 'makkah', 40],
  ['Al-Insaan', 'Man', 'madinah', 31],
  ['Al-Mursalaat', 'The Emissaries', 'makkah', 50],
  ['An-Naba', 'The Announcement', 'makkah', 40],
  ["An-Naazi'aat", 'Those who drag forth', 'makkah', 46],
  ['Abasa', 'He frowned', 'makkah', 42],
  ['At-Takwir', 'The Overthrowing', 'makkah', 29],
  ['Al-Infitaar', 'The Cleaving', 'makkah', 19],
  ['Al-Mutaffifin', 'Defrauding', 'makkah', 36],
  ['Al-Inshiqaaq', 'The Splitting Open', 'makkah', 25],
  ['Al-Burooj', 'The Constellations', 'makkah', 22],
  ['At-Taariq', 'The Morning Star', 'makkah', 17],
  ["Al-A'laa", 'The Most High', 'makkah', 19],
  ['Al-Ghaashiya', 'The Overwhelming', 'makkah', 26],
  ['Al-Fajr', 'The Dawn', 'makkah', 30],
  ['Al-Balad', 'The City', 'makkah', 20],
  ['Ash-Shams', 'The Sun', 'makkah', 15],
  ['Al-Lail', 'The Night', 'makkah', 21],
  ['Ad-Dhuhaa', 'The Morning Hours', 'makkah', 11],
  ['Ash-Sharh', 'The Consolation', 'makkah', 8],
  ['At-Tin', 'The Fig', 'makkah', 8],
  ['Al-Alaq', 'The Clot', 'makkah', 19],
  ['Al-Qadr', 'The Power, Fate', 'makkah', 5],
  ['Al-Bayyina', 'The Evidence', 'madinah', 8],
  ['Az-Zalzala', 'The Earthquake', 'madinah', 8],
  ['Al-Aadiyaat', 'The Chargers', 'makkah', 11],
  ["Al-Qaari'a", 'The Calamity', 'makkah', 11],
  ['At-Takaathur', 'Competition', 'makkah', 8],
  ['Al-Asr', 'The Declining Day, Epoch', 'makkah', 3],
  ['Al-Humaza', 'The Traducer', 'makkah', 9],
  ['Al-Fil', 'The Elephant', 'makkah', 5],
  ['Quraish', 'Quraysh', 'makkah', 4],
  ["Al-Maa'un", 'Almsgiving', 'makkah', 7],
  ['Al-Kawthar', 'Abundance', 'makkah', 3],
  ['Al-Kaafiroon', 'The Disbelievers', 'makkah', 6],
  ['An-Nasr', 'Divine Support', 'madinah', 3],
  ['Al-Masad', 'The Palm Fibre', 'makkah', 5],
  ['Al-Ikhlaas', 'Sincerity', 'makkah', 4],
  ['Al-Falaq', 'The Dawn', 'makkah', 5],
  ['An-Naas', 'Mankind', 'makkah', 6],
];

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(val, maxLen = 158) {
  const s = String(val || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

function buildBreadcrumbSchema(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function renderNavHeader() {
  return `<header><nav aria-label="Primary"><a href="/" style="color:#64C2C2">Taffarus</a> · <a href="/quran">Quran</a> · <a href="/hadith">Hadith</a> · <a href="/topics">Topics</a> · <a href="/verify">Verify Hadith</a> · <a href="/bayans">Bayans</a> · <a href="/naats">Naats</a> · <a href="/books">Books</a></nav></header>`;
}

function renderNavFooter() {
  return `<footer><nav aria-label="Directory"><a href="/explore">Explore</a> · <a href="/topics">All Topics</a> · <a href="/verify">Reference Verifier</a> · <a href="/scholars">Scholars</a> · <a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></nav></footer>`;
}

const r2HadithCache = new Map();

async function readR2HadithJson(bucket, key, cacheable = true) {
  if (!bucket || typeof bucket.get !== 'function') return null;
  if (cacheable) {
    const hit = r2HadithCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
  }
  try {
    const obj = await bucket.get(key);
    if (!obj) return null;
    const value = await obj.json();
    if (cacheable && value) {
      if (r2HadithCache.size >= 24) {
        const oldest = r2HadithCache.keys().next().value;
        if (oldest !== undefined) r2HadithCache.delete(oldest);
      }
      r2HadithCache.set(key, { expiresAt: Date.now() + 300_000, value });
    }
    return value;
  } catch {
    return null;
  }
}

async function loadR2HadithEntry(env, bookSlug, hadithNum) {
  const bucket = env?.BOOKS_R2;
  if (!bucket || !bookSlug || !hadithNum) return null;
  const numPart = String(hadithNum).trim().toLowerCase();
  const numberMap = await readR2HadithJson(bucket, `tadabbur/hadith/sihah/${bookSlug}/number_map.json`, true);
  if (!numberMap || typeof numberMap[numPart] !== 'number') return null;
  const chunk = await readR2HadithJson(bucket, `tadabbur/hadith/sihah/${bookSlug}/idx/${numberMap[numPart]}.json`, false);
  if (!Array.isArray(chunk)) return null;
  return (
    chunk.find(
      (e) =>
        String(e?.id || '').toLowerCase() === `${bookSlug}:${numPart}` ||
        String(e?.hadith_number || '').trim().toLowerCase() === numPart
    ) || null
  );
}

async function loadR2HadithChapters(env, bookSlug) {
  const bucket = env?.BOOKS_R2;
  if (!bucket || !bookSlug) return [];
  const data = await readR2HadithJson(bucket, `tadabbur/hadith/sihah/${bookSlug}/chapters.json`, true);
  return Array.isArray(data?.chapters) ? data.chapters : [];
}

async function safeD1First(db, sql, params = []) {
  if (!db) return null;
  try {
    return await db.prepare(sql).bind(...params).first();
  } catch {
    return null;
  }
}

async function safeD1All(db, sql, params = []) {
  if (!db) return [];
  try {
    const res = await db.prepare(sql).bind(...params).all();
    return Array.isArray(res?.results) ? res.results : [];
  } catch {
    return [];
  }
}

/**
 * Generates crawlable internal links for the Homepage SSR HTML without cluttering the UI.
 */
export async function getHomepageKnowledgeLinksHtml(env) {
  const db = env?.TADABBUR_DB;
  const hubs = await safeD1All(
    db,
    `SELECT slug, title_en FROM topic_hubs WHERE is_published = 1 ORDER BY id ASC LIMIT 8`
  );
  const featuredHadiths = await safeD1All(
    db,
    `SELECT book_slug, hadith_number, narrator_en
     FROM hadith_entries
     WHERE verification_status = 'published'
     ORDER BY is_featured DESC, hadith_number_int ASC LIMIT 6`
  );

  // Never emit hardcoded /topics/:slug links that would 404 when topic_hubs has no row.
  const topicLinks = hubs
    .map((h) => `<li><a href="/topics/${encodeURIComponent(h.slug)}">${escapeHtml(h.title_en)}</a></li>`)
    .join('');

  const surahLinks = [
    [1, 'Al-Faatiha (1)'],
    [2, 'Al-Baqarah (2)'],
    [18, 'Al-Kahf (18)'],
    [36, 'Yaseen (36)'],
    [55, 'Ar-Rahmaan (55)'],
    [67, 'Al-Mulk (67)'],
  ]
    .map(([num, label]) => `<li><a href="/quran/${num}">Surah ${escapeHtml(label)}</a></li>`)
    .join('');

  const hadithLinks = (featuredHadiths.length > 0
    ? featuredHadiths.map((h) => ({
        book_slug: h.book_slug,
        hadith_number: h.hadith_number,
        title: `${HADITH_BOOK_META[h.book_slug]?.title || h.book_slug} ${h.hadith_number}`,
      }))
    : [
        { book_slug: 'sahih-bukhari', hadith_number: '1', title: 'Sahih al-Bukhari 1 (Intentions)' },
        { book_slug: 'sahih-bukhari', hadith_number: '6116', title: 'Sahih al-Bukhari 6116 (Controlling Anger)' },
        { book_slug: 'sahih-muslim', hadith_number: '2564', title: 'Sahih Muslim 2564 (Brotherhood)' },
      ]
  )
    .map(
      (h) =>
        `<li><a href="/hadith/${encodeURIComponent(h.book_slug)}/${encodeURIComponent(h.hadith_number)}">${escapeHtml(h.title)}</a></li>`
    )
    .join('');

  return `<section><h2>Explore Quran, Hadith &amp; Topics</h2>
  <p><a href="/verify">Verify a Hadith or WhatsApp Quote</a> · <a href="/topics">Browse Islamic Topic Hubs</a> · <a href="/hadith">Sihah Sitta Hadith Collections</a></p>
  <h3>Read a surah</h3><ul>${surahLinks}</ul>
  <h3>Look up a Hadith</h3><ul>${hadithLinks}</ul>
  ${topicLinks ? `<h3>Browse by topic</h3><ul>${topicLinks}</ul>` : ''}
</section>`;
}

/**
 * Fetches timestamped segments, cited Ayahs/Hadiths, and Topic Hubs for `/track/:id` SSR.
 */
export async function fetchTrackEnrichmentFromD1(env, trackId) {
  const db = env?.TADABBUR_DB;
  if (!db || !trackId) return { segments: [], citations: [], topics: [] };
  const [segments, citations, topics] = await Promise.all([
    safeD1All(
      db,
      `SELECT start_sec, end_sec, track_title AS chapter_title, substr(transcript_text, 1, 240) AS snippet
       FROM media_segments_index WHERE track_id = ? ORDER BY start_sec ASC LIMIT 12`,
      [trackId]
    ),
    safeD1All(
      db,
      `SELECT target_type, target_id, start_sec FROM entity_citations
       WHERE source_id = ? AND source_type IN ('track', 'media_segment') LIMIT 10`,
      [trackId]
    ),
    safeD1All(
      db,
      `SELECT t.slug, t.title_en FROM topic_hub_links l
       JOIN topic_hubs t ON t.id = l.hub_id
       WHERE l.track_id = ? AND t.is_published = 1
       ORDER BY l.relevance_score DESC LIMIT 5`,
      [trackId]
    ),
  ]);
  return { segments, citations, topics };
}

/**
 * Main router for Quran Surahs/Ayahs, Canonical Hadiths, Topic Hubs, and `/verify`.
 */
export async function buildKnowledgeRouteSeo(url, env) {
  const rawPath = url.pathname.replace(/\/+$/, '') || '/';
  const navHtml = renderNavHeader();
  const footerHtml = renderNavFooter();
  const defaultImage = `${SITE_URL}/og-image.png`;
  const db = env?.TADABBUR_DB;

  // Normalize `/tadabbur/quran/...` or `/tadabbur/hadith/...` to clean canonicals while serving rich HTML
  const normalizedPath = rawPath.startsWith('/tadabbur/quran')
    ? rawPath.slice('/tadabbur'.length)
    : rawPath.startsWith('/tadabbur/hadith')
    ? rawPath.slice('/tadabbur'.length)
    : rawPath;

  // 1) /verify (WhatsApp Hadith & Ayah Reference Verifier)
  if (normalizedPath === '/verify') {
    const hasQueryParams = Array.from(url.searchParams.keys()).length > 0;
    const canonical = `${SITE_URL}/verify`;
    const title = 'Verify a Hadith or Quran Quote — WhatsApp Hadith Checker | Taffarus';
    const description =
      'Paste any forwarded Islamic quote, Arabic snippet, Urdu/Roman Urdu text, or reference (e.g. Bukhari 6116, Quran 2:255) to check authentic sources on Taffarus.';
    const examples = [
      ['Controlling anger — Sahih al-Bukhari 6116', '/hadith/sahih-bukhari/6116'],
      ['Ayatul Kursi — Surah Al-Baqarah 2:255', '/quran/2/255'],
      ['Actions are judged by intentions — Bukhari 1', '/hadith/sahih-bukhari/1'],
      ['Allah does not burden a soul — Quran 2:286', '/quran/2/286'],
      ['Browse Sihah Sitta Hadith Collections', '/hadith'],
      ['Browse Islamic Topic Hubs', '/topics'],
    ];

    return {
      status: 200,
      title,
      description,
      canonical: hasQueryParams ? null : canonical,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: hasQueryParams,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebApplication',
            name: 'Taffarus Hadith & Quran Reference Verifier',
            url: canonical,
            applicationCategory: 'ReferenceApplication',
            operatingSystem: 'All',
            description,
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
          buildBreadcrumbSchema([
            { name: 'Taffarus', url: `${SITE_URL}/` },
            { name: 'Verify Reference', url: canonical },
          ]),
        ],
      },
      bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus Home</a> / Verify Hadith &amp; Quran Reference</nav>
  <h1>Verify a Hadith or Quran Reference</h1>
  <p>Paste any WhatsApp forward, Arabic quote, English/Urdu translation, or citation such as <strong>Bukhari 6116</strong> or <strong>2:255</strong> to locate verified Ahl-us-Sunnah sources and classical Muhaddith grading. Absence from this index never proves fabrication—when a wording is uncertain, consult a qualified scholar.</p>
  <section>
    <h2>Popular Reference Checks</h2>
    <ul>${examples.map(([label, href]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`).join('')}</ul>
  </section>
  ${footerHtml}
</main>`,
    };
  }

  // 2) /topics and /topics/:slug
  if (normalizedPath === '/topics') {
    const hubs = await safeD1All(
      db,
      `SELECT slug, category_group, title_en, summary_en AS aeo_answer_en, is_published AS is_indexable
       FROM topic_hubs
       WHERE is_published = 1
       ORDER BY category_group ASC, title_en ASC`
    );
    const listHtml =
      hubs.length > 0
        ? hubs
            .map(
              (h) =>
                `<li><a href="/topics/${encodeURIComponent(h.slug)}">${escapeHtml(h.title_en)}</a>${
                  h.aeo_answer_en ? ` — ${escapeHtml(truncateText(h.aeo_answer_en, 140))}` : ''
                }</li>`
            )
            .join('')
        : [
            ['Quran — 114 Surahs with Kanz-ul-Iman', '/quran'],
            ['Hadith — Sihah Sitta Collections', '/hadith'],
            ['Verify a Hadith or Quran Quote', '/verify'],
            ['Classical Islamic Books', '/books'],
            ['Ahl-us-Sunnah Bayans & Lectures', '/bayans'],
            ['Naat Sharif & Hamd', '/naats'],
          ]
            .map(([label, href]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`)
            .join('');

    const canonical = `${SITE_URL}/topics`;
    return {
      status: 200,
      title: 'Islamic Topics — Quran Verses, Graded Hadiths & Bayans | Taffarus',
      description:
        'Explore curated Islamic topic hubs connecting exact Quran Ayahs, graded Ahl-us-Sunnah Hadiths, and scholar Bayans across faith, worship, character, and family.',
      canonical,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'CollectionPage', name: 'Islamic Topic Hubs', url: canonical },
          buildBreadcrumbSchema([
            { name: 'Taffarus', url: `${SITE_URL}/` },
            { name: 'Topics', url: canonical },
          ]),
        ],
      },
      bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus Home</a> / Topics</nav>
  <h1>Islamic Topics — Quran, Graded Hadiths &amp; Bayans</h1>
  <p>Browse reviewed Ahl-us-Sunnah topic guides uniting exact Quran references, classical Hadith collections, and scholarly Bayans in English, Urdu, and Arabic.</p>
  <section><h2>Curated Topic Hubs</h2><ul>${listHtml}</ul></section>
  ${footerHtml}
</main>`,
    };
  }

  const topicMatch = normalizedPath.match(/^\/topics\/([^/]+)$/);
  if (topicMatch) {
    const slug = decodeURIComponent(topicMatch[1]).trim().toLowerCase();
    const hub = await safeD1First(
      db,
      `SELECT id, slug, category_group, title_en, title_ur, summary_en AS aeo_answer_en, is_published AS is_indexable, updated_at
       FROM topic_hubs WHERE slug = ? AND is_published = 1 LIMIT 1`,
      [slug]
    );
    if (!hub && db) {
      return {
        status: 404,
        title: 'Topic Not Found · Taffarus',
        description: 'The requested Islamic topic hub was not found on Taffarus.',
        canonical: null,
        ogType: 'website',
        ogImage: defaultImage,
        noindex: true,
        jsonLd: null,
        bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Topic Not Found</h1><p><a href="/topics">Browse All Topics</a></p></main>`,
      };
    }

    const safeHub = hub || {
      id: 0,
      slug,
      title_en: slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      aeo_answer_en: 'Curated Quran verses, Ahl-us-Sunnah Hadiths, and verified scholarly Bayans on this topic.',
      is_indexable: 0,
    };
    const [ayahLinks, hadithLinks, mediaLinks] = hub
      ? await Promise.all([
          safeD1All(
            db,
            `SELECT q.surah_number, q.ayah_number, q.text_uthmani, q.text_en
             FROM topic_hub_links l JOIN quran_ayahs_index q ON q.id = l.ayah_key
             WHERE l.hub_id = ? ORDER BY l.relevance_score DESC LIMIT 8`,
            [hub.id]
          ),
          safeD1All(
            db,
            `SELECT he.book_slug, he.hadith_number, he.text_arabic AS matn_ar,
                    he.text_english, he.classical_grade, he.classical_grader
             FROM topic_hub_links l
             JOIN hadith_families hf ON hf.id = l.hadith_family_id
             JOIN hadith_entries he ON he.id = hf.primary_hadith_id
             WHERE l.hub_id = ? AND he.verification_status = 'published'
             ORDER BY l.relevance_score DESC LIMIT 10`,
            [hub.id]
          ),
          safeD1All(
            db,
            `SELECT l.track_id, m.track_title, m.speaker_name
             FROM topic_hub_links l
             LEFT JOIN media_segments_index m ON m.track_id = l.track_id
             WHERE l.hub_id = ? AND l.track_id IS NOT NULL LIMIT 6`,
            [hub.id]
          ),
        ])
      : [[], [], []];

    const canonical = `${SITE_URL}/topics/${encodeURIComponent(safeHub.slug)}`;
    const title = `${safeHub.title_en} — Quran, Hadith & Bayans | Taffarus`;
    const description = truncateText(
      safeHub.aeo_answer_en || `Explore verified Quran Ayahs, graded Hadiths, and Bayans about ${safeHub.title_en} on Taffarus.`
    );
    const isNoindex = hub ? Number(hub.is_indexable) !== 1 : true;

    const ayahsHtml = ayahsToHtml(ayahLinks);
    const hadithsHtml = hadithLinks
      .map(
        (h) =>
          `<li><a href="/hadith/${encodeURIComponent(h.book_slug)}/${encodeURIComponent(h.hadith_number)}">${escapeHtml(
            (HADITH_BOOK_META[h.book_slug]?.title || h.book_slug) + ' ' + h.hadith_number
          )}</a>${h.classical_grade ? ` (${escapeHtml(h.classical_grade)})` : ''} — ${escapeHtml(
            truncateText(h.text_english || h.matn_ar, 180)
          )}</li>`
      )
      .join('');
    const mediaHtml = mediaLinks
      .map(
        (m) =>
          `<li><a href="/track/${encodeURIComponent(m.track_id)}${
            m.track_segment_start_sec ? `?t=${Number(m.track_segment_start_sec)}` : ''
          }">${escapeHtml(m.chapter_title || m.track_title || 'Scholar Bayan')}</a>${
            m.speaker_name ? ` — ${escapeHtml(m.speaker_name)}` : ''
          }</li>`
      )
      .join('');

    return {
      status: 200,
      title,
      description,
      canonical: isNoindex ? null : canonical,
      ogType: 'article',
      ogImage: defaultImage,
      noindex: isNoindex,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Article',
            headline: safeHub.title_en,
            description,
            url: canonical,
            publisher: { '@id': `${SITE_URL}/#organization` },
          },
          buildBreadcrumbSchema([
            { name: 'Taffarus', url: `${SITE_URL}/` },
            { name: 'Topics', url: `${SITE_URL}/topics` },
            { name: safeHub.title_en, url: canonical },
          ]),
        ],
      },
      bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus Home</a> / <a href="/topics">Topics</a> / ${escapeHtml(safeHub.title_en)}</nav>
  <article>
    <h1>${escapeHtml(safeHub.title_en)}</h1>
    ${safeHub.title_ur ? `<p lang="ur" dir="rtl">${escapeHtml(safeHub.title_ur)}</p>` : ''}
    <section><h2>Quick Answer &amp; Overview</h2><p>${escapeHtml(safeHub.aeo_answer_en || description)}</p></section>
    ${ayahsHtml ? `<section><h2>Quran Verses</h2><ul>${ayahsHtml}</ul></section>` : ''}
    ${hadithsHtml ? `<section><h2>Graded Hadith References</h2><ul>${hadithsHtml}</ul></section>` : ''}
    ${mediaHtml ? `<section><h2>Related Bayans &amp; Media</h2><ul>${mediaHtml}</ul></section>` : ''}
  </article>
  ${footerHtml}
</main>`,
    };
  }

  // 3) /quran/:surah and /quran/:surah/:ayah
  const quranMatch = normalizedPath.match(/^\/quran\/(\d{1,3})(?:\/(\d{1,3}))?$/);
  if (quranMatch) {
    const surahNum = Number.parseInt(quranMatch[1], 10);
    const ayahNum = quranMatch[2] ? Number.parseInt(quranMatch[2], 10) : null;
    const surahTuple = surahNum >= 1 && surahNum <= 114 ? SURAH_TABLE[surahNum] : null;
    if (!surahTuple || (ayahNum !== null && (ayahNum < 1 || ayahNum > surahTuple[3]))) {
      return {
        status: 404,
        title: 'Quran Reference Not Found · Taffarus',
        description: 'The requested Surah or Ayah could not be found.',
        canonical: null,
        ogType: 'website',
        ogImage: defaultImage,
        noindex: true,
        jsonLd: null,
        bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Quran Reference Not Found</h1><p><a href="/quran">Browse Quran</a></p></main>`,
      };
    }

    const [surahName, meaningEn, revPlace, ayahCount] = surahTuple;

    // 3a) Individual Ayah Page: /quran/:surah/:ayah
    if (ayahNum !== null) {
      const ayahKey = `${surahNum}:${ayahNum}`;
      const [storedAyah, explainingHadiths, ayahTopics, ayahBayans] = await Promise.all([
        safeD1First(
          db,
          `SELECT id, text_uthmani, text_imlai_norm, text_en, text_ur, tafsir_summary_en, tafsir_source, narrative_title_en
           FROM quran_ayahs_index WHERE id = ? LIMIT 1`,
          [ayahKey]
        ),
        safeD1All(
          db,
          `SELECT he.book_slug, he.hadith_number, he.text_english, he.classical_grade
           FROM entity_citations ec
           JOIN hadith_families hf ON cast(hf.id AS TEXT) = ec.target_id
           JOIN hadith_entries he ON he.id = hf.primary_hadith_id
           WHERE ec.source_type = 'ayah' AND ec.source_id = ? AND ec.target_type = 'hadith_family'
           LIMIT 5`,
          [ayahKey]
        ),
        safeD1All(
          db,
          `SELECT t.slug, t.title_en FROM topic_hub_links l
           JOIN topic_hubs t ON t.id = l.hub_id
           WHERE l.ayah_key = ? AND t.is_published = 1
           ORDER BY l.relevance_score DESC LIMIT 5`,
          [ayahKey]
        ),
        safeD1All(
          db,
          `SELECT ec.source_id AS track_id, ec.start_sec, m.track_title, m.speaker_name
           FROM entity_citations ec
           LEFT JOIN media_segments_index m ON m.track_id = ec.source_id AND m.start_sec = coalesce(ec.start_sec, m.start_sec)
           WHERE ec.target_type = 'ayah' AND ec.target_id = ? AND ec.source_type IN ('media_segment', 'track')
           LIMIT 5`,
          [ayahKey]
        ),
      ]);

      const ayahRow = storedAyah?.text_uthmani ? storedAyah
        : (await readSurah(env, surahNum, ayahCount))[ayahNum - 1];
      const canonical = `${SITE_URL}/quran/${surahNum}/${ayahNum}`;
      const h1 = ayahRow?.narrative_title_en
        ? `${ayahRow.narrative_title_en} — Surah ${surahName} (${ayahKey})`
        : `Surah ${surahName} (${ayahKey}) — Arabic, Urdu Kanz-ul-Iman & English`;
      const title = `${h1} | Taffarus`;
      const description = truncateText(
        ayahRow?.text_en
          ? `Surah ${surahName} ${ayahKey}: "${ayahRow.text_en}" — Read Uthmani Arabic, Urdu Kanz-ul-Iman, and Tafsir free on Taffarus.`
          : `Read Surah ${surahName} Ayah ${ayahNum} (${ayahKey}) with Uthmani Arabic, Urdu Kanz-ul-Iman translation, and Tafsir on Taffarus.`
      );

      const prevLink = ayahNum > 1 ? `<a href="/quran/${surahNum}/${ayahNum - 1}">← Ayah ${surahNum}:${ayahNum - 1}</a>` : '';
      const nextLink = ayahNum < ayahCount ? `<a href="/quran/${surahNum}/${ayahNum + 1}">Ayah ${surahNum}:${ayahNum + 1} →</a>` : '';

      return {
        status: 200,
        title,
        description,
        canonical,
        ogType: 'article',
        ogImage: defaultImage,
        noindex: false,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebPage',
              name: h1,
              description,
              url: canonical,
              isPartOf: { '@id': `${SITE_URL}/#website` },
            },
            buildBreadcrumbSchema([
              { name: 'Taffarus', url: `${SITE_URL}/` },
              { name: 'Quran', url: `${SITE_URL}/quran` },
              { name: `Surah ${surahName}`, url: `${SITE_URL}/quran/${surahNum}` },
              { name: `Ayah ${ayahKey}`, url: canonical },
            ]),
          ],
        },
        bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus</a> / <a href="/quran">Quran</a> / <a href="/quran/${surahNum}">Surah ${escapeHtml(surahName)}</a> / Ayah ${ayahNum}</nav>
  <article>
    <h1>${escapeHtml(h1)}</h1>
    <p>Surah ${escapeHtml(surahName)} (${escapeHtml(meaningEn)}) · Revealed in ${revPlace === 'madinah' ? 'Madinah' : 'Makkah'} · Verse ${ayahKey}</p>
    ${ayahRow?.text_uthmani ? `<p lang="ar" dir="rtl" style="font-size:1.5rem">${escapeHtml(ayahRow.text_uthmani)}</p>` : ''}
    ${ayahRow?.text_en ? `<p>${escapeHtml(ayahRow.text_en)}</p>` : ''}
    ${ayahRow?.text_ur ? `<p lang="ur" dir="rtl">${escapeHtml(ayahRow.text_ur)}</p>` : ''}
    ${ayahRow && ayahRow !== storedAyah ? '<p>Arabic text from <a href="https://tanzil.net/">Tanzil</a> · Urdu and English from Kanzul Iman, Imam Ahmad Raza Khan.</p>' : ''}
    ${ayahRow?.tafsir_summary_en ? `<section><h2>Tafsir Note (${escapeHtml(ayahRow.tafsir_source || 'Classical Tafsir')})</h2><p>${escapeHtml(ayahRow.tafsir_summary_en)}</p></section>` : ''}
    ${ayahRow?.text_imlai_norm ? `<p style="opacity:0.75;font-size:0.85rem" lang="ar" dir="rtl">${escapeHtml(ayahRow.text_imlai_norm)}</p>` : ''}
    ${explainingHadiths.length > 0 ? `<section><h2>Related Hadiths</h2><ul>${explainingHadiths.map((h) => `<li><a href="/hadith/${encodeURIComponent(h.book_slug)}/${encodeURIComponent(h.hadith_number)}">${escapeHtml((HADITH_BOOK_META[h.book_slug]?.title || h.book_slug) + ' ' + h.hadith_number)}</a> — ${escapeHtml(truncateText(h.text_english || '', 150))}</li>`).join('')}</ul></section>` : ''}
    ${ayahBayans.length > 0 ? `<section><h2>Bayans Discussing ${ayahKey}</h2><ul>${ayahBayans.map((b) => `<li><a href="/track/${encodeURIComponent(b.track_id)}${b.start_sec ? `?t=${b.start_sec}` : ''}">${escapeHtml(b.chapter_title || b.track_title || 'Bayan')}</a></li>`).join('')}</ul></section>` : ''}
    ${ayahTopics.length > 0 ? `<section><h2>Related Topics</h2><ul>${ayahTopics.map((t) => `<li><a href="/topics/${encodeURIComponent(t.slug)}">${escapeHtml(t.title_en)}</a></li>`).join('')}</ul></section>` : ''}
    <nav aria-label="Ayah Navigation">${[prevLink, `<a href="/quran/${surahNum}">Full Surah ${escapeHtml(surahName)}</a>`, nextLink].filter(Boolean).join(' · ')}</nav>
  </article>
  ${footerHtml}
</main>`,
      };
    }

    // 3b) Full Surah Page: /quran/:surah
    const storedVerses = await safeD1All(
      db,
      `SELECT ayah_number, text_uthmani, text_en FROM quran_ayahs_index WHERE surah_number = ? ORDER BY ayah_number ASC LIMIT 286`,
      [surahNum]
    );
    const canonical = `${SITE_URL}/quran/${surahNum}`;
    const h1 = `Surah ${surahName} (${meaningEn}) — Complete ${ayahCount} Ayahs`;
    const title = `Surah ${surahName} — Arabic, Kanz-ul-Iman Urdu & English Audio | Taffarus`;
    const description = `Read and listen to Surah ${surahName} (${meaningEn}, ${ayahCount} verses, ${
      revPlace === 'madinah' ? 'Madani' : 'Makki'
    }) with synced Mushaf, Kanz-ul-Iman translation, and Tafsir on Taffarus.`;

    const bundled = storedVerses.length === ayahCount ? [] : await readSurah(env, surahNum, ayahCount);
    const surahAyahs = bundled.length ? bundled : storedVerses;
    const previewList = surahAyahs.length > 0
      ? surahAyahs.map((a) => `<li><a href="/quran/${surahNum}/${a.ayah_number}">${surahNum}:${a.ayah_number}</a> — ${escapeHtml(truncateText(a.text_en || a.text_uthmani, 140))}</li>`).join('')
      : Array.from({ length: Math.min(ayahCount, 10) }, (_, i) => `<li><a href="/quran/${surahNum}/${i + 1}">Read Surah ${escapeHtml(surahName)} ${surahNum}:${i + 1}</a></li>`).join('');

    return {
      status: 200,
      title,
      description,
      canonical,
      ogType: 'article',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', name: h1, description, url: canonical },
          buildBreadcrumbSchema([
            { name: 'Taffarus', url: `${SITE_URL}/` },
            { name: 'Quran', url: `${SITE_URL}/quran` },
            { name: `Surah ${surahName}`, url: canonical },
          ]),
        ],
      },
      bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus</a> / <a href="/quran">Quran</a> / Surah ${escapeHtml(surahName)}</nav>
  <article>
    <h1>${escapeHtml(h1)}</h1>
    <p>${escapeHtml(description)}</p>
    <section><h2>Ayahs in Surah ${escapeHtml(surahName)}</h2><ul>${previewList}</ul></section>
    <nav aria-label="Surah Navigation">${surahNum > 1 ? `<a href="/quran/${surahNum - 1}">← Previous Surah</a> · ` : ''}<a href="/quran">All 114 Surahs</a>${surahNum < 114 ? ` · <a href="/quran/${surahNum + 1}">Next Surah →</a>` : ''}</nav>
  </article>
  ${footerHtml}
</main>`,
    };
  }

  // 4) /hadith/:book and /hadith/:book/:number
  const hadithMatch = normalizedPath.match(/^\/hadith\/([^/]+)(?:\/([^/]+))?$/);
  if (hadithMatch) {
    const rawBook = decodeURIComponent(hadithMatch[1]).trim().toLowerCase();
    const bookSlug = HADITH_SHORT_TO_CANONICAL[rawBook] || rawBook;
    const bookMeta = HADITH_BOOK_META[bookSlug];
    const hadithNum = hadithMatch[2] ? decodeURIComponent(hadithMatch[2]).trim() : null;

    if (!bookMeta) {
      return {
        status: 404,
        title: 'Hadith Collection Not Found · Taffarus',
        description: 'The requested Hadith collection was not found.',
        canonical: null,
        ogType: 'website',
        ogImage: defaultImage,
        noindex: true,
        jsonLd: null,
        bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Hadith Collection Not Found</h1><p><a href="/hadith">Browse Hadith Collections</a></p></main>`,
      };
    }

    // 4a) Single Hadith Page: /hadith/:book/:number
    if (hadithNum) {
      let entry = await safeD1First(
        db,
        `SELECT id, book_slug, chapter_id, hadith_number, hadith_number_int,
                narrator_en, narrator_ur, text_arabic, text_urdu, text_english,
                classical_grade, classical_grader, is_featured, verification_status
         FROM hadith_entries
         WHERE book_slug = ? AND lower(hadith_number) = lower(?) AND verification_status = 'published'
         LIMIT 1`,
        [bookSlug, hadithNum]
      );

      if (!entry && env?.BOOKS_R2) {
        entry = await loadR2HadithEntry(env, bookSlug, hadithNum);
      }

      if (!entry && (db || env?.BOOKS_R2)) {
        return {
          status: 404,
          title: 'Hadith Not Found · Taffarus',
          description: 'The requested Hadith narration was not found.',
          canonical: null,
          ogType: 'website',
          ogImage: defaultImage,
          noindex: true,
          jsonLd: null,
          bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Hadith Not Found</h1><p><a href="/hadith/${encodeURIComponent(bookSlug)}">Browse ${escapeHtml(bookMeta.title)}</a></p></main>`,
        };
      }

      const safeEntry = entry || {
        id: `${bookSlug}:${hadithNum}`,
        book_slug: bookSlug,
        hadith_number: hadithNum,
        text_arabic: '',
        text_english: `Read ${bookMeta.title} Hadith ${hadithNum} in Arabic, English, and Urdu on Taffarus.`,
      };

      const canonical = `${SITE_URL}/hadith/${encodeURIComponent(bookSlug)}/${encodeURIComponent(safeEntry.hadith_number)}`;
      const isNoindex = !entry;
      const otherChains = [];
      const linkedTopics = [];
      const linkedAyahs = [];

      const refLabel = `${bookMeta.title} ${safeEntry.hadith_number}`;
      const narrativeH1 = safeEntry.narrative_title_en
        ? `${safeEntry.narrative_title_en} — ${refLabel}`
        : refLabel;
      const gradeBadge = safeEntry.classical_grade
        ? `${safeEntry.classical_grade}${safeEntry.classical_grader ? ` (${safeEntry.classical_grader})` : ''}`
        : 'Classical Grade Unspecified';

      const description = truncateText(
        `In ${refLabel} (${gradeBadge})${safeEntry.narrator_en ? `, ${safeEntry.narrator_en}` : ''}: ${
          safeEntry.text_english || safeEntry.text_arabic
        }`
      );

      const matnDisplay = safeEntry.matn_ar || safeEntry.text_arabic || '';
      const isnadDisplay = safeEntry.isnad_ar || '';

      return {
        status: 200,
        title: `${narrativeH1} | Taffarus`,
        description,
        canonical: isNoindex ? null : canonical,
        ogType: 'article',
        ogImage: defaultImage,
        noindex: isNoindex,
        jsonLd: isNoindex
          ? null
          : {
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Article',
                  headline: narrativeH1,
                  description,
                  url: canonical,
                  publisher: { '@id': `${SITE_URL}/#organization` },
                },
                buildBreadcrumbSchema([
                  { name: 'Taffarus', url: `${SITE_URL}/` },
                  { name: 'Hadith', url: `${SITE_URL}/hadith` },
                  { name: bookMeta.title, url: `${SITE_URL}/hadith/${bookSlug}` },
                  { name: refLabel, url: canonical },
                ]),
              ],
            },
        bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus</a> / <a href="/hadith">Hadith</a> / <a href="/hadith/${encodeURIComponent(bookSlug)}">${escapeHtml(bookMeta.title)}</a> / ${escapeHtml(safeEntry.hadith_number)}</nav>
  <article>
    <h1>${escapeHtml(narrativeH1)}</h1>
    <p><strong>${escapeHtml(refLabel)}</strong> · Authenticity: <strong>${escapeHtml(gradeBadge)}</strong>${safeEntry.narrator_en ? ` · ${escapeHtml(safeEntry.narrator_en)}` : ''}</p>
    ${matnDisplay ? `<section><h2>Arabic Matn</h2><p lang="ar" dir="rtl" style="font-size:1.4rem">${escapeHtml(matnDisplay)}</p></section>` : ''}
    ${isnadDisplay ? `<details><summary>Show Arabic Isnad (Narrator Chain)</summary><p lang="ar" dir="rtl">${escapeHtml(isnadDisplay)}</p></details>` : ''}
    ${safeEntry.text_english ? `<section><h2>English Translation</h2><p>${escapeHtml(safeEntry.text_english)}</p></section>` : ''}
    ${safeEntry.text_urdu ? `<section><h2>Urdu Translation</h2><p lang="ur" dir="rtl">${escapeHtml(safeEntry.text_urdu)}</p></section>` : ''}
    ${otherChains.length > 0 ? `<details><summary>Also Narrated In (${otherChains.length} Other Chains)</summary><ul>${otherChains.map((c) => `<li><a href="/hadith/${encodeURIComponent(c.book_slug)}/${encodeURIComponent(c.hadith_number)}">${escapeHtml((HADITH_BOOK_META[c.book_slug]?.title || c.book_slug) + ' ' + c.hadith_number)}</a>${c.classical_grade ? ` (${escapeHtml(c.classical_grade)})` : ''}</li>`).join('')}</ul></details>` : ''}
    ${linkedAyahs.length > 0 ? `<section><h2>Related Quran Verses</h2><ul>${linkedAyahs.map((a) => `<li><a href="/quran/${a.surah_number}/${a.ayah_number}">Quran ${a.surah_number}:${a.ayah_number}</a> — ${escapeHtml(truncateText(a.text_en, 130))}</li>`).join('')}</ul></section>` : ''}
    ${linkedTopics.length > 0 ? `<section><h2>Explore Related Topics</h2><ul>${linkedTopics.map((t) => `<li><a href="/topics/${encodeURIComponent(t.slug)}">${escapeHtml(t.title_en)}</a></li>`).join('')}</ul></section>` : ''}
  </article>
  ${footerHtml}
</main>`,
      };
    }

    // 4b) Hadith Book Collection Page: /hadith/:book
    let chapters = await safeD1All(
      db,
      `SELECT id, chapter_number, title_en, hadith_count FROM hadith_chapters WHERE book_slug = ? ORDER BY chapter_number ASC LIMIT 50`,
      [bookSlug]
    );
    if (chapters.length === 0 && env?.BOOKS_R2) {
      chapters = (await loadR2HadithChapters(env, bookSlug)).slice(0, 50);
    }
    const canonical = `${SITE_URL}/hadith/${bookSlug}`;
    const title = `${bookMeta.title} (${bookMeta.ar}) — Arabic, Urdu & English | Taffarus`;
    const description = `Browse verified narrations from ${bookMeta.title} compiled by ${bookMeta.compiler} with Arabic Matn, English and Urdu translations, and classical Ahl-us-Sunnah grading on Taffarus.`;

    return {
      status: 200,
      title,
      description,
      canonical,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'CollectionPage', name: bookMeta.title, description, url: canonical },
          buildBreadcrumbSchema([
            { name: 'Taffarus', url: `${SITE_URL}/` },
            { name: 'Hadith', url: `${SITE_URL}/hadith` },
            { name: bookMeta.title, url: canonical },
          ]),
        ],
      },
      bodyHtml: `<main style="${WRAPPER_STYLE}">
  ${navHtml}
  <nav aria-label="Breadcrumb"><a href="/">Taffarus</a> / <a href="/hadith">Hadith</a> / ${escapeHtml(bookMeta.title)}</nav>
  <h1>${escapeHtml(bookMeta.title)} (${escapeHtml(bookMeta.ar)})</h1>
  <p>${escapeHtml(description)}</p>
  ${chapters.length > 0 ? `<section><h2>Books &amp; Chapters</h2><ul>${chapters.map((c) => `<li>Chapter ${c.chapter_number}: ${escapeHtml(c.title_en)} (${c.hadith_count} hadiths)</li>`).join('')}</ul></section>` : ''}
  <p><a href="/verify">Search or verify a narration from ${escapeHtml(bookMeta.title)}</a></p>
  ${footerHtml}
</main>`,
    };
  }

  // 5) Canonical SSR for /tadabbur/* index hubs (prevents empty 122-char Soft 404 shells)
  if (rawPath === '/tadabbur/quran') {
    const surahLinks = SURAH_TABLE.slice(1, 115)
      .map((s, idx) => `<li><a href="/quran/${idx + 1}">Surah ${escapeHtml(s[0])} (${idx + 1})</a></li>`)
      .join('');
    return {
      status: 200,
      title: 'Quran recitations & Tadabbur Reader · Taffarus',
      description: 'Read all 114 Surahs of the Quran with Kanz-ul-Iman translation, word-by-word meanings, and classical Tafsir.',
      canonical: `${SITE_URL}/quran`,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: null,
      bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>The Noble Quran — 114 Surahs</h1><p>Read the Quran in Uthmani and IndoPak script with Kanz-ul-Iman translation and classical Sunni Tafsir.</p><section><h2>Surahs</h2><ul>${surahLinks}</ul></section>${footerHtml}</main>`,
    };
  }
  if (rawPath === '/tadabbur/hadith') {
    const booksHtml = Object.entries(HADITH_BOOK_META)
      .map(([slug, m]) => `<li><a href="/hadith/${slug}">${escapeHtml(m.title)} (${escapeHtml(m.ar)})</a> — ${escapeHtml(m.compiler)}</li>`)
      .join('');
    return {
      status: 200,
      title: 'Hadith collections · Taffarus',
      description: 'Read Sahih al-Bukhari, Sahih Muslim, Abu Dawud, Tirmidhi, Nasa’i and Ibn Majah with Arabic, Urdu and English translations.',
      canonical: `${SITE_URL}/hadith`,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: null,
      bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Hadith Collections — Sihah Sitta</h1><p>Browse the six canonical Hadith collections with Arabic Matn and English and Urdu translations.</p><ul>${booksHtml}</ul>${footerHtml}</main>`,
    };
  }
  if (rawPath === '/tadabbur/books') {
    return {
      status: 200,
      title: 'Books · Taffarus',
      description: 'Browse Urdu, Arabic and English classical Islamic books on Tafsir, Hadith, Fiqh and Seerah.',
      canonical: `${SITE_URL}/books`,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: null,
      bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>Classical Islamic Books</h1><p>Search and read classical works on Tafsir, Hadith, Fiqh, Aqeedah, Seerah, and Tasawwuf free and ad-free.</p><p><a href="/books">Browse the complete Books library</a></p>${footerHtml}</main>`,
    };
  }

  const tadabburMeta = {
    '/tadabbur': {
      title: 'Tadabbur — Quran, Hadith, Fiqh & Worship Guides · Taffarus',
      description: 'Read the Quran, Sihah Sitta Hadith collections, Hanafi Fiqh references, classical Islamic books, baby names, and daily Duas on Taffarus.',
      h1: 'Tadabbur — Study & Contemplation',
      body: `<ul><li><a href="/quran">The Noble Quran (114 Surahs)</a></li><li><a href="/hadith">Sihah Sitta Hadith Collections</a></li><li><a href="/books">Classical Islamic Books</a></li><li><a href="/tadabbur/fiqh">Hanafi Fiqh References</a></li><li><a href="/tadabbur/ibadah">Duas, Azkar &amp; Worship Guides</a></li><li><a href="/tadabbur/names">Muslim Baby Names</a></li><li><a href="/tadabbur/halal-scanner">Halal Ingredient &amp; E-Code Guide</a></li></ul>`,
    },
    '/tadabbur/fiqh': {
      title: 'Hanafi Fiqh References · Taffarus',
      description: 'Browse referenced Hanafi Fiqh rulings across purification, prayer, fasting, zakat, and everyday worship.',
      h1: 'Hanafi Fiqh References',
      body: `<p>Study classic Hanafi Fiqh topics including Taharah, Salah, Sawm, Zakat, and Hajj with source page citations.</p>`,
    },
    '/tadabbur/names': {
      title: 'Muslim Baby Names & Meanings · Taffarus',
      description: 'Search Islamic boy and girl names with verified meanings in English, Urdu, and Arabic.',
      h1: 'Muslim Baby Names',
      body: `<p>Explore Islamic names for boys and girls in Arabic, Urdu, and English with origins and meanings.</p>`,
    },
    '/tadabbur/ibadah': {
      title: 'Duas, Azkar & Worship Guides · Taffarus',
      description: 'Read authentic daily Duas, morning and evening Azkar, Manzil, and step-by-step Wudu and Salah guides.',
      h1: 'Duas, Azkar & Worship Guides',
      body: `<p>Daily prophetic supplications, morning and evening remembrance, Manzil verses, and step-by-step worship guides.</p>`,
    },
    '/tadabbur/halal-scanner': {
      title: 'Halal Ingredient & E-Code Guide · Taffarus',
      description: 'Look up food additive E-codes, ingredient rulings, and Halal reference standards in English, Urdu, and Arabic.',
      h1: 'Halal Ingredient & E-Code Guide',
      body: `<p>Check food additive E-codes and ingredient guidance with clear references in English, Urdu, and Arabic.</p>`,
    },
  }[rawPath];

  if (tadabburMeta) {
    return {
      status: 200,
      title: tadabburMeta.title,
      description: tadabburMeta.description,
      canonical: `${SITE_URL}${rawPath}`,
      ogType: 'website',
      ogImage: defaultImage,
      noindex: false,
      jsonLd: null,
      bodyHtml: `<main style="${WRAPPER_STYLE}">${navHtml}<h1>${escapeHtml(tadabburMeta.h1)}</h1><p>${escapeHtml(tadabburMeta.description)}</p>${tadabburMeta.body}${footerHtml}</main>`,
    };
  }

  return null;
}

function ayahsToHtml(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  return rows
    .map(
      (a) =>
        `<li><a href="/quran/${a.surah_number}/${a.ayah_number}">Quran ${a.surah_number}:${a.ayah_number}</a> — ${escapeHtml(
          truncateText(a.text_en || a.text_uthmani, 160)
        )}</li>`
    )
    .join('');
}
