// Section numbers and inclusive bounds from metadata.section_details in the
// same edition used by the Arabic pack (ara-bukhari, hadith-api@1).
// https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari.min.json
// The Sihah import placed every unassigned entry in Revelation. Keep source
// IDs, numbering and texts intact and apply this only to the affected import.
import type { HadithChapter, HadithEntry } from './types';
import type { ChapterWithRange } from '../phase4FlagshipLogic';

// The last two columns are the archived row count and how many rows for
// this section came from the first source chapter. verify.ts checks both.
const sections: readonly [first: number, last: number, original: number, fromFirst: number][] = [
  [1, 7, 313, 7], [8, 58, 51, 0], [59, 134, 76, 0], [135, 247, 113, 0], [248, 293, 46, 0], [294, 333, 37, 3],
  [334, 348, 15, 0], [349, 520, 167, 6], [522, 602, 77, 4], [603, 875, 266, 9], [876, 941, 65, 1], [942, 947, 6, 0],
  [948, 989, 37, 5], [990, 1004, 15, 0], [1005, 1039, 34, 1], [1040, 1066, 24, 3], [1067, 1079, 13, 0], [1080, 1119, 39, 1],
  [1120, 1187, 63, 6], [1188, 1197, 9, 1], [1198, 1223, 27, 0], [1224, 1236, 14, 0], [1237, 1394, 148, 12], [1395, 1512, 112, 6],
  [1513, 1772, 247, 13], [1773, 1805, 30, 3], [1806, 1820, 15, 0], [1821, 1866, 46, 0], [1867, 1890, 24, 0], [1891, 2007, 112, 5],
  [2008, 2013, 6, 0], [2014, 2024, 11, 0], [2025, 2046, 21, 1], [2047, 2238, 184, 9], [2239, 2256, 16, 4], [2257, 2259, 3, 0],
  [2260, 2286, 25, 2], [2287, 2289, 3, 0], [2290, 2298, 9, 0], [2299, 2319, 18, 3], [2320, 2350, 28, 3], [2351, 2383, 31, 2],
  [2385, 2409, 24, 1], [2410, 2425, 15, 1], [2426, 2439, 15, 0], [2440, 2482, 43, 0], [2483, 2507, 22, 3], [2508, 2515, 8, 0],
  [2517, 2559, 41, 2], [2560, 2565, 6, 0], [2566, 2636, 68, 3], [2637, 2689, 50, 3], [2690, 2710, 20, 1], [2712, 2737, 24, 2],
  [2738, 2781, 44, 0], [2782, 3090, 294, 15], [3091, 3155, 63, 2], [3157, 3189, 30, 3], [3190, 3325, 131, 5], [3326, 3488, 154, 9],
  [3489, 3648, 151, 11], [3649, 3775, 120, 8], [3776, 3948, 172, 1], [3949, 4473, 488, 38], [4474, 4977, 499, 7], [4979, 5062, 87, 0],
  [5063, 5250, 183, 5], [5251, 5350, 95, 5], [5351, 5372, 22, 0], [5373, 5466, 95, 0], [5467, 5474, 9, 0], [5475, 5544, 69, 1],
  [5545, 5574, 30, 0], [5575, 5639, 65, 0], [5640, 5677, 37, 1], [5678, 5782, 91, 9], [5783, 5969, 185, 3], [5970, 6226, 248, 5],
  [6227, 6303, 75, 2], [6304, 6411, 106, 2], [6412, 6593, 181, 1], [6594, 6620, 26, 1], [6621, 6707, 84, 3], [6708, 6722, 15, 0],
  [6723, 6771, 47, 2], [6772, 6860, 81, 8], [6861, 6917, 55, 4], [6918, 6939, 21, 1], [6940, 6952, 13, 0], [6953, 6981, 28, 1],
  [6982, 7047, 61, 5], [7048, 7136, 83, 6], [7137, 7225, 84, 5], [7226, 7245, 20, 0], [7246, 7267, 21, 1], [7268, 7370, 97, 6],
  [7371, 7563, 188, 5],
];

export const UNASSIGNED = 'sahih-bukhari-unassigned';

export const unassignedNumbers = [521, 2384, 2516, 2711, 3156, 4978];

export function usesFirstChapter(number: number): boolean {
  return number === 0 || sections[number - 1]?.[3] > 0;
}

export function bukhariSection(number: string): number {
  const n = Number(number);
  return sections.findIndex(([first, last]) => first <= n && n <= last) + 1;
}

export function needsBukhariRepair(chapters: readonly HadithChapter[]) {
  return chapters.length === sections.length &&
    chapters.every((ch, i) => ch.book_slug === 'sahih-bukhari' && ch.chapter_number === i + 1 &&
      ch.id === 'sahih-bukhari-ch-' + (i + 1) && ch.hadith_count === sections[i][2] &&
      (ch.published_count ?? ch.hadith_count) === ch.hadith_count);
}

export function sectionIndex(chapters: readonly HadithChapter[]): ChapterWithRange[] {
  const result: ChapterWithRange[] = chapters.map((chapter, i) => {
    const [rangeStart, rangeEnd, original, fromFirst] = sections[i];
    const count = (i === 0 ? 0 : original) + fromFirst;
    return {
      ...chapter,
      ...(i === 0 ? { title_ar: 'كتاب بدء الوحي', title_ur: 'وحی کا بیان' } : {}),
      hadith_count: count, published_count: count, rangeStart, rangeEnd,
    };
  });
  // Six numbers fall in gaps in the published section metadata. Keep them
  // accessible separately until their chapter attribution has been reviewed.
  result.push({
    book_slug: 'sahih-bukhari', id: UNASSIGNED, chapter_number: 0,
    title_en: 'Unassigned narrations', title_ar: 'أحاديث غير مصنفة',
    title_ur: 'غیر درجہ بند احادیث', hadith_count: unassignedNumbers.length,
    published_count: unassignedNumbers.length, rangeStart: null, rangeEnd: null,
  });
  return result;
}

export function sectionEntries(chapter: HadithChapter, rows: HadithEntry[]): HadithEntry[] {
  return rows.filter(row => bukhariSection(row.hadith_number) === chapter.chapter_number)
    .map(row => ({
      ...row, chapter_id: chapter.id, chapter_number: chapter.chapter_number,
      chapter_title_ar: chapter.title_ar, chapter_title_ur: chapter.title_ur,
      chapter_title_en: chapter.title_en,
    }))
    .sort((a, b) => Number(a.hadith_number) - Number(b.hadith_number));
}
