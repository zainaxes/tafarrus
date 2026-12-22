import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Visual audit Phase 5 fixes', () => {
  test('GlobalTopBar removes duplicate Home icon button and labels Verify and Browse actions', () => {
    const topBar = read('src/components/encore/GlobalTopBar.tsx');
    expect(topBar).toContain('aria-label="Taffarus Home"');
    expect(topBar).not.toContain('aria-label="Home"');
    expect(topBar).toContain('<span>Verify</span>');
    expect(topBar).toContain('<span>Browse</span>');
  });

  test('AppShell mobile top bar reduces actions to Search, ThemeToggle, and Profile', () => {
    const shell = read('src/components/AppShell.tsx');
    const start = shell.indexOf('data-testid="mobile-top-bar"');
    const end = shell.indexOf('MOBILE_TOP_CHIPS', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const mobileHeader = shell.slice(start, end);
    expect(mobileHeader).toContain('aria-label="Search"');
    expect(mobileHeader).toContain('<ThemeToggle />');
    expect(mobileHeader).toContain('<ProfileDropdownButton');
    expect(mobileHeader).not.toContain('aria-label="Install App"');
    expect(mobileHeader).not.toContain("shellLabel(shellLanguage, 'Voice search')");
  });

  test('Off-palette #F4F5F7 light surfaces are consolidated to theme surface tokens', () => {
    const files = [
      'src/features/home/livingHomeHero.css',
      'src/features/creator/creatorArchive.css',
      'src/features/comfort/comfortMode.css',
      'src/features/search/globalSearch.css',
    ];
    for (const file of files) {
      expect(read(file)).not.toContain('#F4F5F7');
    }
  });

  test('TrendingNowShelf prevents truncating play counts and durations', () => {
    const shelf = read('src/components/encore/TrendingNowShelf.tsx');
    expect(shelf).toContain("flexShrink: 0, whiteSpace: 'nowrap' }}>{playsOrDur}");
  });

  test('HorizontalShelf balances multi-word headings and radio title avoids awkward wrapping', () => {
    const shelf = read('src/components/encore/HorizontalShelf.tsx');
    expect(shelf).toContain("textWrap: 'balance'");

    const home = read('src/screens/HomeScreen.tsx');
    expect(home).toContain('Live Haramain & scholar radio');
    expect(home).not.toContain('24/7 Haramain & scholar radios');
  });
});
