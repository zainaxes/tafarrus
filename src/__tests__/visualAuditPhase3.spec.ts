import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Visual audit Phase 3 fixes', () => {
  test('LivingHomeHero removes Sparkles iconography and avoids duplicating Surah Al-Fatihah', () => {
    const hero = read('src/features/home/LivingHomeHero.tsx');
    expect(hero).not.toContain('Sparkles');
    expect(hero).toContain('BookMarked');
    expect(hero).toContain("lastAudio?.deepLink || '/quran'");
    expect(hero).toContain(": '/tadabbur/quran'");
  });

  test('HomeScreen aligns featured CTA geometry and differentiates Trending shelves', () => {
    const home = read('src/screens/HomeScreen.tsx');
    expect(home).not.toContain('Trending bayans & recitations');
    expect(home).toContain('Popular bayans & lectures');
    const listenIdx = home.indexOf('data-testid="home-starter-listen"');
    const readIdx = home.indexOf('data-testid="home-starter-read"');
    expect(listenIdx).toBeGreaterThan(-1);
    expect(readIdx).toBeGreaterThan(-1);
    const listenBlock = home.slice(listenIdx, listenIdx + 600);
    const readBlock = home.slice(readIdx, readIdx + 500);
    expect(listenBlock).toContain('minHeight: 44');
    expect(listenBlock).toContain('borderRadius: 8');
    expect(readBlock).toContain('minHeight: 44');
    expect(readBlock).toContain('borderRadius: 8');
  });

  test('ExploreScreen expands mood tones, labels tile groups, and unifies naming', () => {
    const explore = read('src/screens/ExploreScreen.tsx');
    expect(explore).not.toContain('Moods & genres');
    expect(explore).not.toContain('Moods &amp; genres');
    expect(explore).toContain('Moods & occasions');
    expect(explore).toContain('MOOD_GROUP_LABELS');
    expect(explore).toContain('View all moods');

    const tonesMatch = explore.match(/const MOOD_JEWEL_TONES = \[([\s\S]*?)\] as const;/);
    expect(tonesMatch).not.toBeNull();
    const toneCount = (tonesMatch?.[1].match(/#[0-9A-Fa-f]{6}/g) || []).length;
    expect(toneCount).toBe(8);
  });

  test('SearchScreen removes rotated streaming cards and caps suggestion chip clutter', () => {
    const search = read('src/screens/SearchScreen.tsx');
    expect(search).not.toContain('rotate(22deg)');
    expect(search).toContain('trendingTopics.top_searches.slice(0, 6)');
    expect(search).toContain('trendingTopics.recommended_for_you.slice(0, 4)');
    expect(search).toContain('borderRadius: 8');
  });

  test('CoursesComingSoonPage avoids nested bordered cards inside the syllabus container', () => {
    const courses = read('src/pages/CoursesComingSoonPage.tsx');
    const syllabusStart = courses.indexOf('SAMPLE_SYLLABUS.map');
    const syllabusEnd = courses.indexOf('</ol>');
    expect(syllabusStart).toBeGreaterThan(-1);
    const syllabusBlock = courses.slice(syllabusStart, syllabusEnd);
    expect(syllabusBlock).not.toContain('border: `1px solid');
    expect(syllabusBlock).toContain('borderTop:');
  });

  test('RadioMixCard improves web badge text sizing and radius consistency', () => {
    const radio = read('src/components/encore/RadioMixCard.tsx');
    const webStart = radio.indexOf("if (Platform.OS === 'web')");
    const nativeStart = radio.indexOf('styles.nativeBadge');
    expect(webStart).toBeGreaterThan(-1);
    expect(nativeStart).toBeGreaterThan(webStart);
    const webPart = radio.slice(webStart, nativeStart);
    expect(webPart).not.toContain('fontSize: 10,');
    expect(webPart).toContain('fontSize: 11,');
  });
});
