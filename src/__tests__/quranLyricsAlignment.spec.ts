import { describe, expect, test } from 'bun:test';
import { buildAlignedQuranAyahTiming } from '../services/quranLyricsAlignment';
import { detectQuranSurahNumber } from '../services/lyricsQuranPolicy';

const mkWords = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ position: i + 1, text: `w${i + 1}` }));

describe('Quran Lyrics Alignment Engine', () => {
  test('preserves chronological waqf/ibtida repetitions without merging overlaps (Surah 67:28)', () => {
    const words = mkWords(15);
    const segments = [
      [1, 389665, 390075], [2, 390075, 391215], [3, 391215, 391475],
      [4, 391475, 392775], [5, 392775, 393595], [6, 393595, 394375],
      [7, 394375, 395405], [8, 395405, 395675], [9, 395675, 396745],
      [10, 396745, 397305], [11, 397305, 398765], [12, 398765, 401155],
      // Qari pauses and repeats words 10, 11, 12
      [10, 401985, 402345], [11, 403275, 403975], [12, 403975, 405465],
      [13, 405465, 405805], [14, 405805, 406855], [15, 406855, 409960],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 389740, 410090, 389740);

    // Displayed words strictly 1:1
    expect(res.words.length).toBe(15);
    // Word 10 keeps its FIRST contiguous reading (never smeared across 396745..402345)
    expect(res.words[9]).toEqual({ w: 'w10', s: 396745, e: 397305 });
    expect(res.words[10]).toEqual({ w: 'w11', s: 397305, e: 398765 });
    expect(res.words[11]).toEqual({ w: 'w12', s: 398765, e: 401155 });

    // Chronological cues preserve BOTH readings in exact order
    expect(res.cues.length).toBe(18);
    expect(res.cues[12]).toEqual([9, 401985, 402345]);
    expect(res.cues[13]).toEqual([10, 403275, 403975]);
    expect(res.cues[14]).toEqual([11, 403975, 405465]);

    // Strictly monotonic non-overlapping cues
    for (let i = 1; i < res.cues.length; i += 1) {
      expect(res.cues[i][1]).toBeGreaterThanOrEqual(res.cues[i - 1][2]);
    }
  });

  test('drops isolated stray tail jump-back artifact (Surah 67:15)', () => {
    const words = mkWords(14);
    const segments = [
      [1, 193805, 194145], [2, 194145, 195025], [3, 195025, 195665],
      [4, 195665, 196085], [5, 196085, 197075], [6, 197075, 198595],
      [7, 198595, 199385], [8, 199385, 199815], [9, 199815, 201205],
      [10, 201205, 202065], [11, 202065, 202335], [12, 202335, 203805],
      [13, 203805, 204855], [14, 204855, 206255],
      // Stray QDC tail artifact mapped back to word 1
      [1, 206255, 208340],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 193840, 209200, 193840);

    expect(res.words.length).toBe(14);
    expect(res.words[0]).toEqual({ w: 'w1', s: 193805, e: 194145 });
    expect(res.cues.length).toBe(14);
    expect(res.cues[res.cues.length - 1]).toEqual([13, 204855, 206255]);
  });

  test('repairs inverted adjacent segment boundaries without dropping words (Surah 4:18 pattern)', () => {
    const words = mkWords(24);
    const segments = [
      ...Array.from({ length: 19 }, (_, i) => [i + 1, 610905 + i * 1000, 610905 + (i + 1) * 1000]),
      [20, 641053, 640855], // inverted!
      [21, 640855, 642135],
      [22, 642135, 642715],
      [23, 642715, 643825],
      [24, 643825, 645350],
    ];
    segments[18] = [19, 635145, 638793];

    const res = buildAlignedQuranAyahTiming(words, segments, 610970, 645450, 610970);
    expect(res.words.length).toBe(24);
    expect(res.exactWordCount).toBe(24);
    // Word 20 repaired cleanly into [638793, 640855]
    expect(res.words[19]).toEqual({ w: 'w20', s: 638793, e: 640855 });
    expect(res.words[20]).toEqual({ w: 'w21', s: 640855, e: 642135 });
  });

  test('handles truncated tuples cleanly (Surah 1:3 R7)', () => {
    const words = mkWords(2);
    const segments = [[1, 11615, 12855], [1], [2, 12855, 16180], [2], [1]];
    const res = buildAlignedQuranAyahTiming(words, segments, 11680, 16300, 11680);
    expect(res.words.length).toBe(2);
    expect(res.cues).toEqual([
      [0, 11615, 12855],
      [1, 12855, 16180],
    ]);
  });

  test('interpolates missing words within local gap instead of full ayah (Surah 18:13)', () => {
    const words = mkWords(5);
    const segments = [
      [2, 140500, 141500],
      [3, 141500, 142500],
      // word 4 missing!
      [5, 143500, 145000],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 140000, 145200, 140000);
    expect(res.words.length).toBe(5);
    expect(res.exactWordCount).toBe(3);
    // Word 1 placed in [140000, 140500]
    expect(res.words[0].s).toBe(140000);
    expect(res.words[0].e).toBe(140500);
    // Word 4 placed precisely in [142500, 143500]
    expect(res.words[3].s).toBe(142500);
    expect(res.words[3].e).toBe(143500);
    for (let i = 1; i < res.cues.length; i += 1) {
      expect(res.cues[i][1]).toBeGreaterThanOrEqual(res.cues[i - 1][2]);
    }
  });

  test('fixes 0-indexed QDC positions and overlap shift (Surah 60:12)', () => {
    const words = mkWords(4);
    const segments = [
      [0, 364970, 367000],
      [1, 367000, 368000],
      [2, 368000, 369000],
      [3, 369000, 370000],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 364870, 370000, 370440);
    expect(res.words.length).toBe(4);
    expect(res.exactWordCount).toBe(4);
    expect(res.startMs).toBeGreaterThanOrEqual(370440);
    expect(res.words[0].s).toBe(370440);
  });

  test('snaps shifted segment block onto ayah bounds when durations match (Surah 60:13)', () => {
    const words = mkWords(3);
    const segments = [
      [1, 370305, 378000],
      [2, 378000, 386000],
      [3, 386000, 395920],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 420800, 446500, 420200);
    expect(res.startMs).toBe(420800);
    expect(res.words[0].s).toBe(420800);
    expect(res.words[2].e).toBeGreaterThanOrEqual(446000);
    expect(res.words[2].e).toBeLessThanOrEqual(446500);
  });

  test('clamps stray early word-1 start (Surah 6:93)', () => {
    const words = mkWords(3);
    const segments = [
      [1, 2187736, 2210440],
      [2, 2210440, 2212000],
      [3, 2212000, 2214000],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 2209650, 2215000, 2209650);
    expect(res.startMs).toBe(2209650);
    expect(res.words[0].s).toBe(2209650);
    expect(res.words[0].e).toBe(2210440);
  });

  test('trusts verified segment span when ayah metadata is corrupt/tiny (Surah 14:17)', () => {
    const words = mkWords(3);
    const segments = [
      [1, 406145, 412000],
      [2, 412000, 422000],
      [3, 422000, 432340],
    ];
    const res = buildAlignedQuranAyahTiming(words, segments, 405131, 405262, 406100);
    expect(res.startMs).toBe(406145);
    expect(res.endMs).toBe(432340);
  });

  test('detectQuranSurahNumber resolves CH-NNN titles used by Archive.org Sudais/Shuraim tracks', () => {
    expect(detectQuranSurahNumber({ title: 'Surah Mu’min / Gaffir (CH-040)' })).toBe(40);
    expect(detectQuranSurahNumber({ title: 'Surah Al-Lahab / Masad (CH-111)' })).toBe(111);
    expect(detectQuranSurahNumber({ title: 'Surah Bani-Israel / Al-Isra’ (CH-017)' })).toBe(17);
  });
});
