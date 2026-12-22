import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Visual audit Phase 2 fixes', () => {
  test('Explore worker filters empty releases and deduplicates identical creator+title entries', () => {
    const workerExplore = read('worker/src/explore.ts');
    expect(workerExplore).toContain('trackCountMap');
    expect(workerExplore).toContain('.filter((r) => !hasTrackCounts || (r.track_count || 0) > 0)');
    expect(workerExplore).toContain('deduped');
  });

  test('ReleaseScreen explains empty releases instead of rendering a blank strip', () => {
    const screen = read('src/screens/ReleaseScreen.tsx');
    expect(screen).toContain('release-empty-state');
    expect(screen).toContain('No recordings are available in this release yet');
  });

  test('ExploreScreen keeps release track counts visible, hides dead play buttons, and aligns book identity', () => {
    const explore = read('src/screens/ExploreScreen.tsx');
    expect(explore).toContain('rel.track_count !== 0');
    expect(explore).toContain('seedId={b.id}');
    expect(explore).toContain('subject={b.category}');

    const smartArt = read('src/components/SmartArtwork.tsx');
    expect(smartArt).toContain('isBookCard && seedId');
  });

  test('ReciterScreen avoids duplicate verification labels and explains loaded vs total counts', () => {
    const reciter = read('src/screens/ReciterScreen.tsx');
    expect(reciter).toContain('reciter.verified_badge !== true && reciter.is_verified_sunni === true');
    expect(reciter).toContain('Audio (${tracks.length} of ${exactTrackCount.toLocaleString()})');
  });

  test('TopicHubScreen renders a single explicit empty state with recovery actions', () => {
    const topics = read('src/modules/tadabbur/topics/TopicHubScreen.tsx');
    const occurrences = topics.split('topics-empty-state').length - 1;
    expect(occurrences).toBe(1);
    expect(topics).toContain('No reviewed topic hubs are published yet');
  });

  test('LivingHomeHero routes new visitors clicking Listen to Recitations to /quran', () => {
    const hero = read('src/features/home/LivingHomeHero.tsx');
    expect(hero).toContain("lastAudio?.deepLink || '/quran'");
  });

  test('SocialCornerScreen serves resized thumbnails in grid and preview via toDisplayImageUri', () => {
    const social = read('src/screens/SocialCornerScreen.tsx');
    expect(social).toContain("import { toDisplayImageUri } from '../services/artworkResolver';");
    expect(social).toContain('toDisplayImageUri(resolveMediaUrl(post.image_url), { width: 420, quality: 75 })');
    expect(social).toContain('toDisplayImageUri(resolveMediaUrl(activePost.image_url), { width: 960, quality: 82 })');
    expect(social).toContain('decoding="async"');
  });
});
