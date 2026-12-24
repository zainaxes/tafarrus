import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluatePullToRefreshGesture } from '../src/utils/touchInteraction';
import {
  QURAN_ECOSYSTEM_TRANSLATION_OPTIONS,
  detectQuranSurahNumber,
  getVerifiedQuranEditionForLanguage,
  isForbiddenPayloadForQuranTrack,
  isQuranTaggedTrack,
  sanitizeLyricsLanguageForTrack,
} from '../src/services/lyricsQuranPolicy';
import { shouldAutoPrewarmSada } from '../src/modules/tadabbur/identify/prewarmSada';
import { buildTadabburCorsHeaders } from '../src/worker/tadabbur/cors';

test('touchInteraction: ignores micro-jitter taps and horizontal swipes so clicks are never swallowed', () => {
  // Small jitter during a normal tap (12px dy) must NOT engage pull-to-refresh
  const microTap = evaluatePullToRefreshGesture({
    startX: 180,
    startY: 320,
    currentX: 182,
    currentY: 332,
    scrollTop: 0,
  });
  assert.equal(microTap.active, false);
  assert.equal(microTap.pullDistance, 0);

  // Diagonal / horizontal shelf swipe must NOT engage pull-to-refresh
  const horizontalSwipe = evaluatePullToRefreshGesture({
    startX: 220,
    startY: 300,
    currentX: 140,
    currentY: 345,
    scrollTop: 0,
  });
  assert.equal(horizontalSwipe.active, false);
  assert.equal(horizontalSwipe.pullDistance, 0);
  assert.equal(horizontalSwipe.cancelGesture, true);

  // Scrolled away from top must NOT engage
  const scrolled = evaluatePullToRefreshGesture({
    startX: 180,
    startY: 300,
    currentX: 181,
    currentY: 420,
    scrollTop: 24,
  });
  assert.equal(scrolled.active, false);

  // Clear intentional downward pull at scrollTop === 0 engages cleanly
  const intentionalPull = evaluatePullToRefreshGesture({
    startX: 180,
    startY: 200,
    currentX: 184,
    currentY: 320,
    scrollTop: 0,
  });
  assert.equal(intentionalPull.active, true);
  assert.ok(intentionalPull.pullDistance > 0);
});

test('lyricsQuranPolicy: strictly separates Quran-tagged tracks from Naat/Bayan/Nasheed', () => {
  assert.equal(isQuranTaggedTrack({ category_slug: 'quran', title: 'Recitation' }), true);
  assert.equal(isQuranTaggedTrack({ category: { slug: 'quran-tilawat' }, title: 'Audio' }), true);
  assert.equal(isQuranTaggedTrack({ genre_tags: ['tilawat', 'mushaf'], title: 'Audio' }), true);
  assert.equal(isQuranTaggedTrack({ surah_number: 3, title: 'Al Imran' }), true);

  assert.equal(isQuranTaggedTrack({ category_slug: 'naats', title: 'Mustafa Jaan e Rehmat' }), false);
  assert.equal(isQuranTaggedTrack({ category_slug: 'bayans', title: 'Tafsir Lesson on Surah Baqarah' }), false);
  assert.equal(isQuranTaggedTrack({ category_slug: 'nasheeds', title: 'Qasida Burdah' }), false);
});

test('lyricsQuranPolicy: enforces Quran-only 13-language database editions and rejects AI languages', () => {
  // Non-Quran tracks ALWAYS force original (zero translation)
  assert.equal(sanitizeLyricsLanguageForTrack('ur', false), 'original');
  assert.equal(sanitizeLyricsLanguageForTrack('en', false), 'original');
  assert.equal(sanitizeLyricsLanguageForTrack('ur-Latn', false), 'original');

  // Quran tracks allow our 13 verified ecosystem languages
  assert.equal(sanitizeLyricsLanguageForTrack('ur', true), 'ur');
  assert.equal(sanitizeLyricsLanguageForTrack('en', true), 'en');
  assert.equal(sanitizeLyricsLanguageForTrack('tr', true), 'tr');
  assert.equal(sanitizeLyricsLanguageForTrack('id', true), 'id');
  assert.equal(sanitizeLyricsLanguageForTrack('dv', true), 'dv');
  assert.equal(sanitizeLyricsLanguageForTrack('ar', true), 'original');

  // Non-ecosystem / AI languages are cleanly rejected back to original
  assert.equal(sanitizeLyricsLanguageForTrack('ur-Latn', true), 'original');
  assert.equal(sanitizeLyricsLanguageForTrack('fr', true), 'original');
  assert.equal(sanitizeLyricsLanguageForTrack('hi', true), 'original');

  // Verified edition lookup covers database languages and returns null for quarantined/unlisted
  assert.equal(getVerifiedQuranEditionForLanguage('ur')?.editionId, 'ur.kanzuliman');
  assert.equal(getVerifiedQuranEditionForLanguage('en')?.editionId, 'en.ahmedraza');
  assert.equal(getVerifiedQuranEditionForLanguage('tr')?.editionId, 'tr.yazir');
  assert.equal(getVerifiedQuranEditionForLanguage('tt'), null);
  assert.equal(getVerifiedQuranEditionForLanguage('fr'), null);

  // Total options = Original Arabic + 12 non-Arabic entries from GLOBAL_QURAN_LANGUAGES (13 languages total)
  assert.equal(QURAN_ECOSYSTEM_TRANSLATION_OPTIONS.length, 13);
});

test('lyricsQuranPolicy: detects Arabic and English Surah names and enforces Quran Whisper kill-switch', () => {
  assert.equal(detectQuranSurahNumber({ title: 'سورة آل عمران - القارئ' }), 3);
  assert.equal(detectQuranSurahNumber({ title: 'Surah Al-Imran Complete' }), 3);
  assert.equal(detectQuranSurahNumber({ title: 'سورة يس' }), 36);
  assert.equal(detectQuranSurahNumber({ title: 'Surah Yaseen' }), 36);
  assert.equal(detectQuranSurahNumber({ title: 'Surah Al-Mulk' }), 67);
  assert.equal(detectQuranSurahNumber({ title: 'Surah An-Nasr' }), 110);
  assert.equal(detectQuranSurahNumber({ title: 'Surah An-Nas' }), 114);

  // Hard Whisper ASR kill-switch on Quran tracks
  assert.equal(isForbiddenPayloadForQuranTrack(true, 'r2_whisper'), true);
  assert.equal(isForbiddenPayloadForQuranTrack(true, 'groq_whisper'), true);
  assert.equal(isForbiddenPayloadForQuranTrack(true, 'workers_ai_whisper'), true);
  assert.equal(isForbiddenPayloadForQuranTrack(true, 'qdc_v4'), false);
  assert.equal(isForbiddenPayloadForQuranTrack(true, 'quran_verses'), false);
  assert.equal(isForbiddenPayloadForQuranTrack(false, 'r2_whisper'), false);
});

test('prewarmSada: auto-downloads on normal connections and respects offline/saveData', () => {
  assert.equal(shouldAutoPrewarmSada({ online: true, saveData: false, effectiveType: '4g' }), true);
  assert.equal(shouldAutoPrewarmSada({ online: true, saveData: false, effectiveType: '3g' }), true);
  assert.equal(shouldAutoPrewarmSada({ online: false, saveData: false, effectiveType: '4g' }), false);
  assert.equal(shouldAutoPrewarmSada({ online: true, saveData: true, effectiveType: '4g' }), false);
  assert.equal(shouldAutoPrewarmSada({ online: true, saveData: false, effectiveType: 'slow-2g' }), false);
});

test('tadabbur CORS: allows Capacitor Android https://localhost and production taffarus.com origins', () => {
  const capReq = new Request('https://taffarus.com/api/identify/audio', {
    headers: { Origin: 'https://localhost' },
  });
  const capHeaders = buildTadabburCorsHeaders(capReq, {} as any);
  assert.equal(capHeaders['Access-Control-Allow-Origin'], 'https://localhost');

  const prodReq = new Request('https://taffarus.com/api/identify/audio', {
    headers: { Origin: 'https://taffarus.com' },
  });
  const prodHeaders = buildTadabburCorsHeaders(prodReq, {} as any);
  assert.equal(prodHeaders['Access-Control-Allow-Origin'], 'https://taffarus.com');

  const evilReq = new Request('https://taffarus.com/api/identify/audio', {
    headers: { Origin: 'https://evil.example.com' },
  });
  const untrustedHeaders = buildTadabburCorsHeaders(evilReq, {} as any);
  assert.equal(untrustedHeaders['Access-Control-Allow-Origin'], undefined);
});
