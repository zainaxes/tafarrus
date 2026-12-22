import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Visual audit Phase 1 fixes', () => {
  test('Explore mood tiles do not inherit elevated white hover background', () => {
    const explore = read('src/screens/ExploreScreen.tsx');
    const moodFnStart = explore.indexOf('const renderMoodTile');
    const moodFnEnd = explore.indexOf('const renderReleaseCard');
    expect(moodFnStart).toBeGreaterThan(-1);
    expect(moodFnEnd).toBeGreaterThan(moodFnStart);
    const moodFn = explore.slice(moodFnStart, moodFnEnd);
    expect(moodFn).not.toContain('className="taffarus-hover-card"');
    expect(moodFn).toContain('taffarus-tone-tile');
    expect(moodFn).toContain('data-tone-surface="true"');

    const styles = read('src/styles/injectEncoreStyles.ts');
    expect(styles).toContain('.taffarus-hover-card:not([data-tone-surface]):hover');
  });

  test('Secondary action buttons use theme tokens instead of hardcoded #1F1F1F', () => {
    const files = [
      'src/screens/ExploreScreen.tsx',
      'src/screens/UserCollectionScreen.tsx',
      'src/screens/HomeScreen.tsx',
      'src/screens/ReleaseScreen.tsx',
    ];
    for (const file of files) {
      expect(read(file)).not.toContain("backgroundColor: '#1F1F1F'");
    }
  });

  test('Light theme inactive Quran and creator tabs use readable contrast', () => {
    const quranCss = read('src/modules/tadabbur/quran/quranReaderPolish.css');
    expect(quranCss).toMatch(/\[data-theme="light"\]\s+\.tqindex-tab\s*\{\s*color:\s*#525252;/);

    const creatorCss = read('src/features/creator/creatorArchive.css');
    expect(creatorCss).toMatch(/\[data-theme="light"\]\s+\.tcreator-tab\s*\{\s*color:\s*#525252;/);
  });

  test('SSR fallback injects readable link color override', () => {
    const ssr = read('functions/middleware/seoSsr.js');
    expect(ssr).toContain('#root>main a');
  });

  test('FirstLaunchOverlay traps Tab focus and closes on Escape', () => {
    const overlay = read('src/features/onboarding/FirstLaunchOverlay.tsx');
    expect(overlay).toContain("'Escape'");
    expect(overlay).toContain("'Tab'");
  });

  test('EncoreTrackRow exposes a keyboard-focusable play button and drops invalid row role', () => {
    const row = read('src/components/encore/EncoreTrackRow.tsx');
    expect(row).toContain("aria-label={`${isPlayingThis ? 'Pause' : 'Play'} ${track.title}`}");
    expect(row).not.toContain('role="row"');
  });

  test('GlobalTopBar left column reserves max-content width to avoid search overlap', () => {
    const topBar = read('src/components/encore/GlobalTopBar.tsx');
    expect(topBar).toContain("'minmax(max-content, 1fr) minmax(0, 520px)");
  });

  test('SearchScreen recommendation pills grow instead of clipping at fixed height', () => {
    const search = read('src/screens/SearchScreen.tsx');
    const recStart = search.indexOf('Recommended for you');
    expect(recStart).toBeGreaterThan(-1);
    const recSection = search.slice(recStart, recStart + 900);
    expect(recSection).toContain('minHeight: 34');
    expect(recSection).not.toContain('height: 34,');
  });
});
