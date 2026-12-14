import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  compareRankKeys,
  generateInitialRank,
  generateRankSequence,
  rankAfter,
  rankBefore,
  rankBetween,
} from '../src/utils/lexorank';
import {
  consumePendingAuthIntent,
  DEFAULT_INTENT_TTL_MS,
  isPendingIntentExpired,
  peekPendingAuthIntent,
  PENDING_AUTH_INTENT_KEY,
  savePendingAuthIntent,
  type StorageLike,
} from '../src/utils/pendingAuthIntent';
import {
  BRANDED_OG_CARD_URL,
  buildTrackAudioObjectGraph,
  formatIso8601Duration,
  resolveBrandedOgImage,
} from '../src/utils/seoJsonLd';
import {
  buildQuranCorpusIndex,
  matchQuranTranscript,
} from '../worker/src/identify/quranMatcher';
import { normalizeQuranArabic } from '../worker/src/identify/normalize';
import {
  mapGetUserMediaError,
  selectSupportedRecorderMime,
} from '../src/modules/tadabbur/identify/audio/micCapture';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err?.message || err}`);
  }
}

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

console.log('\nPhase 5 Architecture, Scale, Shazam, SEO & Hygiene Tests\n');

// ============================================================================
// 1. LexoRank Fractional Indexing
// ============================================================================
test('lexorank: 50 consecutive midpoint insertions between adjacent keys have 0 collisions and strict order', () => {
  const keys = [generateInitialRank(), rankAfter(generateInitialRank())];
  const seen = new Set<string>(keys);

  for (let i = 0; i < 50; i++) {
    // Repeatedly insert between index 0 and index 1 (worst-case density stress)
    const mid = rankBetween(keys[0], keys[1]);
    assert.ok(
      compareRankKeys(keys[0], mid) < 0,
      `Iteration ${i}: expected ${keys[0]} < ${mid}`
    );
    assert.ok(
      compareRankKeys(mid, keys[1]) < 0,
      `Iteration ${i}: expected ${mid} < ${keys[1]}`
    );
    assert.ok(!seen.has(mid), `Iteration ${i}: collision detected on ${mid}`);
    seen.add(mid);
    keys.splice(1, 0, mid);
  }

  assert.equal(keys.length, 52);
  const sorted = [...keys].sort(compareRankKeys);
  assert.deepEqual(keys, sorted);
});

test('lexorank: 50 consecutive head/tail/middle reorders preserve strict order', () => {
  let seq = generateRankSequence(10);
  const seen = new Set<string>(seq);

  for (let i = 0; i < 50; i++) {
    let nextKey: string;
    if (i % 3 === 0) {
      nextKey = rankBefore(seq[0]);
      seq = [nextKey, ...seq];
    } else if (i % 3 === 1) {
      nextKey = rankAfter(seq[seq.length - 1]);
      seq = [...seq, nextKey];
    } else {
      const midIdx = Math.floor(seq.length / 2);
      nextKey = rankBetween(seq[midIdx - 1], seq[midIdx]);
      seq.splice(midIdx, 0, nextKey);
    }
    assert.ok(!seen.has(nextKey), `Reorder ${i}: collision on ${nextKey}`);
    seen.add(nextKey);
  }

  for (let i = 1; i < seq.length; i++) {
    assert.ok(
      compareRankKeys(seq[i - 1], seq[i]) < 0,
      `Order broken at ${i}: ${seq[i - 1]} >= ${seq[i]}`
    );
  }
});

// ============================================================================
// 2. Pending Auth Intent Preservation (sessionStorage, 15m TTL)
// ============================================================================
test('pendingAuthIntent: saves, restores, and executes at most once on consume', () => {
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;

  const saved = savePendingAuthIntent(
    {
      type: 'add_to_playlist',
      trackId: 'track-123',
      playlistId: 'pl-456',
      returnPath: '/track/track-123?t=42',
    },
    storage,
    now
  );

  assert.ok(saved);
  assert.equal(saved.type, 'add_to_playlist');
  assert.equal(saved.trackId, 'track-123');
  assert.equal(saved.playlistId, 'pl-456');
  assert.equal(saved.returnPath, '/track/track-123?t=42');
  assert.equal(saved.expiresAt, now + DEFAULT_INTENT_TTL_MS);

  // Peek does not clear
  const peeked = peekPendingAuthIntent(storage, now + 60_000);
  assert.deepEqual(peeked, saved);

  // Consume returns once and clears storage
  const consumed = consumePendingAuthIntent(storage, now + 60_000);
  assert.deepEqual(consumed, saved);
  assert.equal(storage.getItem(PENDING_AUTH_INTENT_KEY), null);
  assert.equal(consumePendingAuthIntent(storage, now + 60_000), null);
});

test('pendingAuthIntent: expires and purges stale intents older than 15 minutes', () => {
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;

  const saved = savePendingAuthIntent(
    { type: 'like_track', trackId: 'track-stale', returnPath: '/explore' },
    storage,
    now
  );
  assert.ok(saved);
  assert.equal(isPendingIntentExpired(saved, now + DEFAULT_INTENT_TTL_MS - 1), false);
  assert.equal(isPendingIntentExpired(saved, now + DEFAULT_INTENT_TTL_MS + 1), true);

  // Expired intent is dropped and cleared
  const stale = consumePendingAuthIntent(storage, now + DEFAULT_INTENT_TTL_MS + 1000);
  assert.equal(stale, null);
  assert.equal(storage.getItem(PENDING_AUTH_INTENT_KEY), null);
});

test('pendingAuthIntent: sanitizes unsafe protocol-relative returnPath', () => {
  const storage = createMemoryStorage();
  const saved = savePendingAuthIntent(
    { type: 'save_track', trackId: 't-1', returnPath: '//evil.example/phish' },
    storage
  );
  assert.ok(saved);
  assert.equal(saved.returnPath, '/');
});

// ============================================================================
// 3. Shazam for Quran — Arabic Normalizer, Fuzzy Matcher & Mic Capture Safety
// ============================================================================
const sampleCorpusIndex = buildQuranCorpusIndex({
  surahs: [
    {
      surah: 1,
      ayahs: [
        { a: 1, ar: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ' },
        { a: 2, ar: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ' },
        { a: 3, ar: 'ٱلرَّحْمَٰنِ ٱلرَّحِيمِ' },
        { a: 4, ar: 'مَٰلِكِ يَوْمِ ٱلدِّينِ' },
      ],
    },
    {
      surah: 2,
      ayahs: [
        {
          a: 255,
          ar: 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ',
        },
      ],
    },
    {
      surah: 112,
      ayahs: [
        { a: 1, ar: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ' },
        { a: 2, ar: 'ٱللَّهُ ٱلصَّمَدُ' },
        { a: 3, ar: 'لَمْ يَلِدْ وَلَمْ يُولَدْ' },
      ],
    },
  ],
});

test('shazam-quran: normalizes diacritics and matches Al-Fatihah with verified metadata', () => {
  const transcript = 'الحمد لله رب العالمين';
  assert.ok(normalizeQuranArabic(transcript).includes('الحمد لله رب العالمين'));

  const result = matchQuranTranscript(transcript, sampleCorpusIndex);
  assert.equal(result.status, 'quran_locked');
  assert.equal(result.surahNumber, 1);
  assert.equal(result.ayahNumber, 2);
  assert.equal(result.surahNameEn, 'Al-Fatihah');
  assert.ok(result.surahNameAr.length > 0);
  assert.ok(result.ayahTextUthmani.length > 0);
  assert.ok(result.matchedExcerpt.length > 0);
  assert.ok(result.confidence >= 0.78);
});

test('shazam-quran: matches Ayat al-Kursi (2:255) accurately', () => {
  const result = matchQuranTranscript(
    'الله لا اله الا هو الحي القيوم لا تاخذه سنة ولا نوم',
    sampleCorpusIndex
  );
  assert.equal(result.status, 'quran_locked');
  assert.equal(result.surahNumber, 2);
  assert.equal(result.ayahNumber, 255);
  assert.equal(result.surahNameEn, 'Al-Baqarah');
  assert.ok(result.confidence >= 0.78);
});

test('shazam-quran: rejects low-confidence noise without false match', () => {
  const noise = matchQuranTranscript(
    'static hum background chatter 12345',
    sampleCorpusIndex
  );
  assert.equal(noise.status, 'no_match');
});

test('shazam-quran: MediaRecorder MIME selection falls back cleanly and error mapper strips raw DOMException strings', () => {
  const prevMR = (globalThis as any).MediaRecorder;
  try {
    (globalThis as any).MediaRecorder = {
      isTypeSupported: (m: string) => m === 'audio/webm;codecs=opus',
    };
    assert.equal(selectSupportedRecorderMime(), 'audio/webm;codecs=opus');

    (globalThis as any).MediaRecorder = {
      isTypeSupported: (m: string) => m === 'audio/mp4',
    };
    assert.equal(selectSupportedRecorderMime(), 'audio/mp4');
  } finally {
    (globalThis as any).MediaRecorder = prevMR;
  }

  const mapped = mapGetUserMediaError(
    new Error('DOMException: Requested device not found (raw internal stack)')
  );
  assert.equal(mapped.code, 'mic_unavailable');
  assert.ok(!mapped.message.includes('DOMException'));
  assert.ok(!mapped.message.includes('raw internal stack'));
});

// ============================================================================
// 4. SEO / AEO Track JSON-LD @graph & Branded OG Card
// ============================================================================
test('seoJsonLd: builds valid AudioObject + BreadcrumbList @graph with ISO 8601 duration & BCP-47 inLanguage', () => {
  assert.equal(formatIso8601Duration(272), 'PT4M32S');
  assert.equal(formatIso8601Duration(3665), 'PT1H1M5S');
  assert.equal(
    resolveBrandedOgImage('https://images.unsplash.com/photo-1564769625905-50e93615e769'),
    BRANDED_OG_CARD_URL
  );

  const graphDoc = buildTrackAudioObjectGraph({
    id: '11111111-2222-3333-4444-555555555555',
    title: 'Surah Ar-Rahman',
    reciterName: 'Qari Abdul Basit',
    reciterSlug: 'qari-abdul-basit',
    categoryName: 'Quran Tilawat',
    categorySlug: 'quran',
    durationSec: 272,
    audioUrl: 'https://cdn.tafarrus.com/audio/rahman.mp3',
    imageUrl: 'https://images.unsplash.com/photo-fake',
  });

  assert.equal(graphDoc['@context'], 'https://schema.org');
  assert.ok(Array.isArray(graphDoc['@graph']));
  assert.equal(graphDoc['@graph'].length, 2);

  const audio = graphDoc['@graph'][0] as any;
  const breadcrumb = graphDoc['@graph'][1] as any;

  assert.equal(audio['@type'], 'AudioObject');
  assert.equal(audio.name, 'Surah Ar-Rahman');
  assert.equal(audio.inLanguage, 'ar');
  assert.equal(audio.duration, 'PT4M32S');
  assert.equal(audio.encodingFormat, 'audio/mpeg');
  assert.equal(audio.contentUrl, 'https://cdn.tafarrus.com/audio/rahman.mp3');
  assert.ok(String(audio.embedUrl).includes('?embed=1'));
  assert.equal(audio.image, BRANDED_OG_CARD_URL);
  assert.equal(audio.byArtist['@type'], 'Person');
  assert.equal(audio.byArtist.name, 'Qari Abdul Basit');
  assert.equal(audio.publisher['@type'], 'Organization');
  assert.equal(audio.publisher.name, 'Tafarrus');

  assert.equal(breadcrumb['@type'], 'BreadcrumbList');
  assert.equal(breadcrumb.itemListElement.length, 3);
  assert.equal(breadcrumb.itemListElement[0].name, 'Tafarrus');
});

// ============================================================================
// 5. Phase 5 Static Hygiene, Architecture & SQL Security Gates
// ============================================================================
test('hygiene gates: zero cycle, zero brand remnants, Clips 2.0 safe zones & SQL search_path intact', () => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  // Cycle broken
  assert.ok(!read('src/context/LawaihContext.tsx').includes('CategoryBrowseView'));

  // Brand & copy hygiene
  assert.ok(!read('package.json').includes('expo-spotify'));
  assert.ok(!read('src/constants/fonts.js').includes('spotifyBold'));
  assert.ok(!read('public/index.html').includes('"iOS"'));
  assert.ok(!read('public/index.html').includes('unsplash.com'));
  assert.ok(!read('src/services/catalogService.ts').includes('unsplash.com'));
  assert.ok(!read('worker/index.js').includes('unsplash.com'));
  assert.ok(!read('functions/api/img.js').includes('unsplash.com'));
  assert.ok(!read('src/components/VerificationBadge.tsx').includes('#3B82F6'));
  assert.ok(!/[🤲💚✨📿🤍]/.test(read('src/components/HalqahRoom.tsx')));

  // Clips 2.0 safe zones & Nastaleeq geometry preserved verbatim
  const safeZoneSrc = read('src/components/lamhat/LamhatSafeZoneOverlay.tsx');
  assert.ok(safeZoneSrc.includes('11.2%'));
  assert.ok(safeZoneSrc.includes('21.6%'));
  assert.ok(safeZoneSrc.includes('5.6%'));
  assert.ok(safeZoneSrc.includes('13.4%'));
  assert.ok(safeZoneSrc.includes('lineHeight: 2.5'));

  // Phase 5 SQL migration: zero OFFSET, zero SELECT *, every SECURITY DEFINER has SET search_path
  const sql = read('supabase/migrations/20261212_phase5_keyset_lexorank.sql');
  assert.ok(!/\bOFFSET\b/i.test(sql.replace(/--.*/g, '')));
  assert.ok(!/SELECT\s+\*/i.test(sql.replace(/--.*/g, '')));
  assert.ok(sql.includes('idx_playlist_items_playlist_rank'));
  assert.ok(sql.includes('SECURITY DEFINER'));
  assert.ok(sql.includes('SET search_path = public, pg_temp'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
