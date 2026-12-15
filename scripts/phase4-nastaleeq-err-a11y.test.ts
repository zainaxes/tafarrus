import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyFetchError,
  classifyHttpStatus,
  safeParseJsonArray,
} from '../src/types/fetchResult';
import { splitBilingualTitle, bilingualClampStyle } from '../src/utils/catalogHygiene';
import { TYPOGRAPHY_TOKEN_MATRIX, tokenToStyleObject } from '../src/modules/language/registry/typographyTokens';

const ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function walkFiles(dir: string, exts: RegExp, exclude: string[] = []): string[] {
  const out: string[] = [];
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git', '__tests__'].includes(entry.name)) continue;
      out.push(...walkFiles(rel, exts, exclude));
    } else if (exts.test(entry.name)) {
      if (exclude.some((ex) => rel.includes(ex))) continue;
      out.push(rel);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. AUD-NAST-001 — Nastaleeq Typography, Cross-OS Font Metrics & BiDi Isolation
// ---------------------------------------------------------------------------

test('AUD-NAST-001: public/fonts/lawaih-fonts.css declares cross-OS metric overrides and font-synthesis: none', () => {
  const css = readFile('public/fonts/lawaih-fonts.css');
  assert.match(css, /font-family:\s*'Noto Nastaliq Urdu'[\s\S]*?ascent-override:\s*\d+%/);
  assert.match(css, /font-family:\s*'Noto Nastaliq Urdu'[\s\S]*?descent-override:\s*\d+%/);
  assert.match(css, /font-family:\s*'Noto Nastaliq Urdu'[\s\S]*?line-gap-override:\s*\d+%/);
  assert.match(css, /font-family:\s*'Amiri Quran'[\s\S]*?ascent-override:\s*\d+%/);
  assert.match(css, /font-family:\s*'Noto Naskh Arabic'[\s\S]*?ascent-override:\s*\d+%/);
  assert.match(css, /font-synthesis:\s*none;/);
});

test('AUD-NAST-001: typographyTokens enforces >= 2.2 lineHeight, 0 letterSpacing, and fontSynthesis none for Urdu Nastaleeq', () => {
  for (const [role, token] of Object.entries(TYPOGRAPHY_TOKEN_MATRIX.urdu_nastaleeq)) {
    assert.ok(
      token.lineHeight >= 2.2,
      `urdu_nastaleeq.${role}.lineHeight (${token.lineHeight}) must be >= 2.2`
    );
    assert.equal(token.letterSpacing, 0, `urdu_nastaleeq.${role}.letterSpacing must be 0`);
    const style = tokenToStyleObject(token);
    assert.equal(style.fontSynthesis, 'none', `urdu_nastaleeq.${role} must set fontSynthesis: none`);
  }
});

test('AUD-NAST-001: mixed-script title preserves exact logical order with zero BiDi override control characters', () => {
  const mixed = 'آوازِ دل (Live 2026)';
  const parts = splitBilingualTitle(mixed);
  assert.deepEqual(parts, { latin: 'Live 2026', rtl: 'آوازِ دل' });
  assert.equal(/[\u202A-\u202E]/.test(parts!.rtl), false);
  assert.equal(/[\u202A-\u202E]/.test(parts!.latin), false);

  const rtlClamp = bilingualClampStyle(2, true);
  assert.equal(rtlClamp.unicodeBidi, 'isolate');
  assert.equal(rtlClamp.letterSpacing, 0);
  assert.equal(rtlClamp.fontSynthesis, 'none');
  assert.ok(rtlClamp.paddingBlock, 'RTL clamped style must include vertical padding to avoid clipping');
});

test('AUD-NAST-001: zero Unicode BiDi override characters (U+202A–U+202E) across src/ and public/', () => {
  const files = [
    ...walkFiles('src', /\.(ts|tsx|css|html)$/),
    ...walkFiles('public', /\.(css|html)$/),
  ];
  const violations: string[] = [];
  for (const f of files) {
    if (/[\u202A-\u202E]/.test(readFile(f))) {
      violations.push(f);
    }
  }
  assert.deepEqual(violations, []);
});

test('AUD-NAST-001: zero Nastaleeq rules with line-height < 2.2 across audited UI components', () => {
  const ibadahCss = readFile('src/modules/tadabbur/ibadah/components/ibadahStyles.ts');
  const urBlocks = (ibadahCss.match(/\.ibadah-[a-z-]+-ur\s*\{[^}]*\}/g) || []).filter(
    (block) => !/^\.ibadah-[a-z-]+-ur\s*\{\s*display:\s*none;\s*\}$/.test(block.trim())
  );
  assert.ok(urBlocks.length >= 10, 'Expected >= 10 Nastaleeq CSS rules in IbadahShell.tsx');
  for (const block of urBlocks) {
    const lh = block.match(/line-height:\s*([0-9.]+)/);
    assert.ok(lh, `Missing line-height in ${block.slice(0, 40)}`);
    assert.ok(parseFloat(lh[1]) >= 2.2, `Nastaleeq rule line-height < 2.2: ${block}`);
    assert.match(block, /letter-spacing:\s*0\s*;/);
    assert.match(block, /font-synthesis:\s*none\s*;/);
  }

  for (const rel of [
    'src/components/SmartArtwork.tsx',
    'src/components/encore/EncoreCard.tsx',
    'src/components/encore/RightNowPlayingPanel.tsx',
    'src/modules/tadabbur/hadith/HadithCard.tsx',
    'src/modules/tadabbur/masail/MasailCard.tsx',
    'src/modules/tadabbur/masail/MasailFilterDrawer.tsx',
    'src/modules/tadabbur/masail/MasailPdfDeepViewer.tsx',
    'src/modules/tadabbur/MushafStudySheet.tsx',
    'src/components/ShareCardModal.tsx',
  ]) {
    const src = readFile(rel);
    assert.match(src, /fontSynthesis:\s*(?:[^,\n]*'none')/, `${rel} must set fontSynthesis: 'none'`);
    assert.match(src, /unicodeBidi:\s*'isolate'/, `${rel} must use unicodeBidi: 'isolate'`);
  }
});

// ---------------------------------------------------------------------------
// 2. AUD-ERR-001 — Typed FetchResult<T>, Zero Silent catch -> [], InlineErrorRetry
// ---------------------------------------------------------------------------

test('AUD-ERR-001: classifyFetchError & classifyHttpStatus distinguish NETWORK, TIMEOUT, UNAUTHORIZED, SERVER', () => {
  assert.equal(classifyHttpStatus(401).code, 'UNAUTHORIZED');
  assert.equal(classifyHttpStatus(403).code, 'UNAUTHORIZED');
  assert.equal(classifyHttpStatus(408).code, 'TIMEOUT');
  assert.equal(classifyHttpStatus(504).code, 'TIMEOUT');
  assert.equal(classifyHttpStatus(500).code, 'SERVER');
  assert.equal(classifyHttpStatus(503).code, 'SERVER');

  const abortErr = new Error('The operation was aborted.');
  abortErr.name = 'AbortError';
  assert.equal(classifyFetchError(abortErr).code, 'TIMEOUT');
  assert.equal(classifyFetchError(new TypeError('Failed to fetch')).code, 'NETWORK');
});

test('AUD-ERR-001: safeParseJsonArray recovers cleanly on corrupt JSON and notifies callback', () => {
  let caught = false;
  const out = safeParseJsonArray('{not-valid-json', () => {
    caught = true;
  });
  assert.deepEqual(out, []);
  assert.equal(caught, true);
  assert.deepEqual(safeParseJsonArray('["a","b"]'), ['a', 'b']);
});

test('AUD-ERR-001: collectionService returns typed FetchResult failure (never silent []) on simulated network & server outage', async () => {
  const collectionSrc = readFile('src/services/collectionService.ts');
  // Verify collectionService API fetchers return FetchResult and classify HTTP/network failures
  for (const fn of [
    'fetchCollectionMixes',
    'fetchCollectionPlaylists',
    'fetchCollectionAlbums',
    'fetchCollectionTracks',
    'fetchCollectionBooks',
    'fetchCollectionProfiles',
    'fetchCollectionSaved',
  ]) {
    assert.match(
      collectionSrc,
      new RegExp(`export async function ${fn}[\\s\\S]*?Promise<FetchResult<`),
      `${fn} must return Promise<FetchResult<...>>`
    );
  }
  assert.match(collectionSrc, /if \(!res\.ok\)\s*\{\s*return classifyHttpStatus\(/);
  assert.match(collectionSrc, /catch \(err\)\s*\{\s*return classifyFetchError\(err\);/);

  // Simulate fetch failure using the exact FetchResult contract
  const simulateFetch = async (mockFetch: () => Promise<Response>) => {
    try {
      const res = await mockFetch();
      if (!res.ok) return classifyHttpStatus(res.status);
      return { ok: true as const, data: await res.json() };
    } catch (err) {
      return classifyFetchError(err);
    }
  };

  const netOut = await simulateFetch(() => Promise.reject(new TypeError('Failed to fetch')));
  assert.equal(netOut.ok, false);
  if (!netOut.ok) assert.equal(netOut.code, 'NETWORK');

  const srvOut = await simulateFetch(() => Promise.resolve(new Response('err', { status: 503 })));
  assert.equal(srvOut.ok, false);
  if (!srvOut.ok) assert.equal(srvOut.code, 'SERVER');

  const authOut = await simulateFetch(() => Promise.resolve(new Response('denied', { status: 401 })));
  assert.equal(authOut.ok, false);
  if (!authOut.ok) assert.equal(authOut.code, 'UNAUTHORIZED');
});

test('AUD-ERR-001: zero bare silent catch -> [] blocks in src/ (excluding locked mediaEngine.ts)', () => {
  const files = walkFiles('src', /\.(ts|tsx)$/, ['mediaEngine.ts', 'fetchResult.ts']);
  const hits: string[] = [];
  const re =
    /catch\s*\{\s*(?:\/\/[^\n]*\n\s*)*(?:return\s*\[\s*\]|set[A-Za-z0-9_]+\s*\(\s*\[\s*\]\s*\))|\.catch\(\s*\(\)\s*=>\s*\[\s*\]\s*\)/g;
  for (const f of files) {
    const src = readFile(f);
    const m = src.match(re);
    if (m) hits.push(`${f}: ${m.join(' | ')}`);
  }
  assert.deepEqual(hits, []);
});

test('AUD-ERR-001: InlineErrorRetry matches brand tokens, role=alert, zero emojis, and is wired into key screens', () => {
  const comp = readFile('src/components/InlineErrorRetry.tsx');
  assert.match(comp, /LAWAIH_TOKENS\.bgSurface/);
  assert.match(comp, /LAWAIH_TOKENS\.bgElevated/);
  assert.match(comp, /LAWAIH_TOKENS\.accentPrimary/);
  assert.match(comp, /LAWAIH_TOKENS\.textPrimary/);
  assert.match(comp, /LAWAIH_TOKENS\.textSecondary/);
  assert.match(comp, /role=\{isAlert \? 'alert' : 'status'\}/);
  assert.match(comp, /Clear filters/);
  assert.match(comp, /Retry/);
  assert.equal(/[\p{Extended_Pictographic}]/u.test(comp), false, 'InlineErrorRetry must contain zero raw emojis');

  for (const screen of [
    'src/screens/UserCollectionScreen.tsx',
    'src/screens/SearchScreen.tsx',
    'src/screens/BooksScreen.tsx',
    'src/screens/CategoryScreen.tsx',
    'src/screens/CollectionScreen.tsx',
    'src/screens/ReciterScreen.tsx',
    'src/pages/EmbedTrackPage.tsx',
  ]) {
    assert.match(readFile(screen), /InlineErrorRetry/, `${screen} must wire InlineErrorRetry`);
  }
});

// ---------------------------------------------------------------------------
// 3. AUD-A11Y-001 — ConfirmDialog, Zero window.confirm/alert/prompt, PUA Hygiene, Hover & Viewport
// ---------------------------------------------------------------------------

test('AUD-A11Y-001: zero window.confirm / window.alert / window.prompt calls across src/', () => {
  const files = walkFiles('src', /\.(ts|tsx)$/);
  const hits: string[] = [];
  for (const f of files) {
    const src = readFile(f);
    if (/window\.(confirm|alert|prompt)\s*\(/.test(src)) {
      hits.push(f);
    }
  }
  assert.deepEqual(hits, []);
});

test('AUD-A11Y-001: ConfirmDialog provides alertdialog, aria-modal, Escape/Tab keyboard support, and unambiguous destructive labels exist', () => {
  const dlg = readFile('src/components/ConfirmDialog.tsx');
  assert.match(dlg, /role="alertdialog"/);
  assert.match(dlg, /aria-modal="true"/);
  assert.match(dlg, /e\.key === 'Escape'/);
  assert.match(dlg, /e\.key === 'Tab'/);
  assert.equal(/[\p{Extended_Pictographic}]/u.test(dlg), false, 'ConfirmDialog must contain zero raw emojis');

  assert.match(readFile('src/components/SaveToPlaylistModal.tsx'), /Remove from playlist/);
  assert.match(readFile('src/components/encore/ContextMenuModal.tsx'), /Remove from library/);
  assert.match(readFile('src/screens/CollectionScreen.tsx'), /confirmLabel="Delete playlist"/);
  assert.match(readFile('src/screens/creators/CreatorStudioScreen.tsx'), /Delete track permanently/);
  assert.match(readFile('src/screens/creators/CreatorAdminScreen.tsx'), /Delete track permanently/);
});

test('AUD-A11Y-001: PUA Ionicons wrapper enforces aria-hidden=true and importantForAccessibility=no in shell, nav, player, and cards', () => {
  const icon = readFile('src/components/DecorativeIonicons.tsx');
  assert.match(icon, /aria-hidden="true"/);
  assert.match(icon, /importantForAccessibility="no"/);
  assert.match(icon, /accessible=\{false\}/);

  for (const f of [
    'src/components/AppShell.tsx',
    'src/components/encore/GlobalTopBar.tsx',
    'src/components/encore/EncorePlayerBar.tsx',
    'src/components/encore/LeftLibrarySidebar.tsx',
    'src/components/encore/EncoreTrackRow.tsx',
    'src/components/encore/RadioMixCard.tsx',
    'src/components/encore/RightNowPlayingPanel.tsx',
    'src/pages/EmbedTrackPage.tsx',
  ]) {
    assert.match(readFile(f), /DecorativeIonicons/, `${f} must use DecorativeIonicons for PUA glyph hygiene`);
  }
});

test('AUD-A11Y-001: hover-only CSS rules guarded with @media (hover: hover) and (pointer: fine), EmbedTrackPage uses 100dvh, #root does not clip scroll', () => {
  const encoreCss = readFile('src/styles/injectEncoreStyles.ts');
  assert.match(encoreCss, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(encoreCss, /min-height:\s*100dvh;/);

  const embed = readFile('src/pages/EmbedTrackPage.tsx');
  assert.match(embed, /100dvh/);
  assert.doesNotMatch(embed, /minHeight:\s*'100vh'/);

  const html = readFile('public/index.html');
  assert.match(html, /#root\s*\{[^}]*overflow-x:\s*clip;/);
  assert.match(html, /#root\s*\{[^}]*overflow-y:\s*auto;/);
  assert.match(html, /unicode-bidi:\s*isolate;/);
});
