import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Visual audit Phase 4 fixes', () => {
  test('Sidebar defaults to compact rail on tablet widths and removes width transition', () => {
    const sidebar = read('src/components/Sidebar.tsx');
    expect(sidebar).toContain('width >= 768 && width < 1024');
    expect(sidebar).not.toContain("transition: 'width 180ms");

    const leftLib = read('src/components/encore/LeftLibrarySidebar.tsx');
    expect(leftLib).not.toContain("transition: 'width 180ms");
  });

  test('TadabburHubScreen wraps utility subtitles and stacks at intermediate widths', () => {
    const hub = read('src/modules/tadabbur/hub/TadabburHubScreen.tsx');
    expect(hub).toContain('-webkit-line-clamp: 2');
    expect(hub).toContain('@media (max-width: 820px)');
  });

  test('ClassicalBooksIndexScreen improves mobile grid density and filter target heights', () => {
    const books = read('src/modules/tadabbur/books/ClassicalBooksIndexScreen.tsx');
    expect(books).toContain('minmax(min(148px, 100%), 1fr)');
    expect(books).toContain('minHeight: 40');
    expect(books).toContain('minHeight: 36');
  });

  test('ClassicalTopBars raises reader font and header control touch targets', () => {
    const bars = read('src/modules/tadabbur/classical-engine/ClassicalTopBars.tsx');
    expect(bars).toContain('const btnWidth = compact ? 34 : 38;');
    expect(bars).toContain('height: 40,');
  });

  test('Secondary mobile touch targets meet comfort minimums', () => {
    const social = read('src/screens/SocialCornerScreen.tsx');
    expect(social).toMatch(/\.sc-icon-btn\s*\{\s*width:\s*40px;\s*height:\s*40px;/);

    const launchCss = read('src/features/onboarding/firstLaunch.css');
    expect(launchCss).toContain('min-height: 44px');

    const row = read('src/components/encore/EncoreTrackRow.tsx');
    expect(row).toContain('minWidth: 36');
    expect(row).toContain('minHeight: 36');
  });

  test('Home filters avoid orphan wrap at 320px and mobile nav captions use 11.5px', () => {
    const home = read('src/screens/HomeScreen.tsx');
    expect(home).not.toContain("flexWrap: width < 360 ? 'wrap' : 'nowrap'");
    expect(home).toContain("flexWrap: 'nowrap'");
    expect(home).toContain('minHeight: 40');

    const shell = read('src/components/AppShell.tsx');
    expect(shell).toContain('fontSize: 11.5');
    expect(shell).not.toContain('fontSize: 10.5');
  });
});
