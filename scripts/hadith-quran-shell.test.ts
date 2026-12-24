import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildHadithPackCandidateUrls,
  getLocalizedSharhStrings,
  resolveHadithApiUrl,
} from '../src/modules/tadabbur/hadith/hadithLocalization';
import { computeFloatingRect } from '../src/utils/floatingPosition';

test('resolveHadithApiUrl prefixes relative paths with live origin on localhost/native', () => {
  assert.equal(
    resolveHadithApiUrl('/api/tadabbur/hadith/pack/ur/bukhari', ''),
    'https://taffarus.com/api/tadabbur/hadith/pack/ur/bukhari'
  );
  assert.equal(
    resolveHadithApiUrl('/api/tadabbur/hadith/pack/tr/muslim', 'http://localhost:3000'),
    'https://taffarus.com/api/tadabbur/hadith/pack/tr/muslim'
  );
  assert.equal(
    resolveHadithApiUrl('https://cdn.example.com/a.json', ''),
    'https://cdn.example.com/a.json'
  );
});

test('buildHadithPackCandidateUrls provides live worker and jsDelivr fallbacks for all supported languages', () => {
  const urUrls = buildHadithPackCandidateUrls('ur', 'bukhari', 'https://taffarus.com');
  assert.ok(urUrls.some((c) => c.url.includes('/api/tadabbur/hadith/pack/ur/bukhari')));
  assert.ok(urUrls.some((c) => c.url.includes('urd-bukhari.min.json')));

  const bnUrls = buildHadithPackCandidateUrls('bn', 'bukhari', 'https://taffarus.com');
  assert.ok(bnUrls.some((c) => c.url.includes('ben-bukhari.min.json')));

  const msUrls = buildHadithPackCandidateUrls('ms', 'muslim', 'https://taffarus.com');
  assert.ok(msUrls.some((c) => c.url.includes('ind-muslim.min.json')));

  const trUrls = buildHadithPackCandidateUrls('tr', 'tirmidhi', 'https://taffarus.com');
  assert.ok(trUrls.some((c) => c.url.includes('tur-tirmidhi.min.json')));
});

test('getLocalizedSharhStrings localizes Sharh label and direction cleanly (including Urdu Nastaliq)', () => {
  const ur = getLocalizedSharhStrings('ur');
  assert.equal(ur.label, 'شرح');
  assert.equal(ur.dir, 'rtl');
  assert.equal(ur.isUrdu, true);
  assert.notEqual(ur.unavailable, 'No Sharh available');

  const ar = getLocalizedSharhStrings('ar');
  assert.equal(ar.label, 'الشرح');
  assert.equal(ar.dir, 'rtl');

  const tr = getLocalizedSharhStrings('tr');
  assert.equal(tr.label, 'Şerh');
  assert.equal(tr.dir, 'ltr');

  const bn = getLocalizedSharhStrings('bn');
  assert.equal(bn.label, 'শরাহ');

  const ms = getLocalizedSharhStrings('ms');
  assert.equal(ms.label, 'Syarah');
});

test('computeFloatingRect clamps horizontally, flips above near bottom edge, and switches to bottom sheet on narrow mobile', () => {
  // Desktop right-edge clamp
  const rightEdge = computeFloatingRect({
    anchorRect: { top: 60, bottom: 92, left: 1350, right: 1420, width: 70, height: 32 },
    menuWidth: 260,
    menuHeight: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
    align: 'start',
    padding: 10,
  });
  assert.equal(rightEdge.isBottomSheet, false);
  assert.equal(rightEdge.placement, 'bottom');
  assert.ok(rightEdge.left + rightEdge.width <= 1440 - 10);

  // Desktop bottom-edge flip above
  const bottomEdge = computeFloatingRect({
    anchorRect: { top: 820, bottom: 852, left: 120, right: 240, width: 120, height: 32 },
    menuWidth: 260,
    menuHeight: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
    padding: 10,
  });
  assert.equal(bottomEdge.isBottomSheet, false);
  assert.equal(bottomEdge.placement, 'top');
  assert.ok(bottomEdge.top >= 10);
  assert.ok(bottomEdge.top + bottomEdge.maxHeight <= bottomEdge.top + 300);

  // Mobile narrow screen (< 640px) uses bottom sheet and shrinks with keyboard bottomInset
  const mobile = computeFloatingRect({
    anchorRect: { top: 44, bottom: 76, left: 40, right: 180, width: 140, height: 32 },
    menuWidth: 280,
    menuHeight: 360,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(mobile.isBottomSheet, true);
  assert.equal(mobile.placement, 'sheet');

  const mobileKeyboard = computeFloatingRect({
    anchorRect: { top: 44, bottom: 76, left: 40, right: 180, width: 140, height: 32 },
    menuWidth: 280,
    menuHeight: 360,
    viewportWidth: 390,
    viewportHeight: 844,
    bottomInset: 320,
  });
  assert.equal(mobileKeyboard.isBottomSheet, true);
  assert.ok(mobileKeyboard.maxHeight < mobile.maxHeight);
});

test('LucideSolarCompat exports every runtime symbol imported from lucide-react across src/', () => {
  const compatSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/icons/LucideSolarCompat.tsx'),
    'utf8'
  );
  const exported = new Set<string>();
  for (const m of compatSrc.matchAll(/export\s+(?:const|function|class)\s+([A-Za-z0-9_]+)/g)) {
    exported.add(m[1]);
  }

  const missing: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !full.endsWith('LucideSolarCompat.tsx')) {
        const text = fs.readFileSync(full, 'utf8');
        for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g)) {
          for (const raw of m[1].split(',')) {
            const trimmed = raw.trim();
            if (!trimmed || trimmed.startsWith('type ')) continue;
            const name = trimmed.split(/\s+as\s+/)[0].trim();
            if (name && !exported.has(name)) {
              missing.push(`${path.relative(process.cwd(), full)}: ${name}`);
            }
          }
        }
      }
    }
  };
  walk(path.join(process.cwd(), 'src'));
  assert.deepEqual(missing, [], `Missing lucide-react exports in LucideSolarCompat.tsx: ${missing.join(', ')}`);
});

test('AndroidManifest, web/index.html, and ClassicalTopBars preserve mobile viewport and safe-area invariants', () => {
  const manifest = fs.readFileSync(
    path.join(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.ok(manifest.includes('android:windowSoftInputMode="adjustResize"'));

  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'web/index.html'), 'utf8');
  assert.ok(indexHtml.includes('interactive-widget=resizes-content'));
  assert.ok(indexHtml.includes('prefers-reduced-motion'));

  const topBars = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/tadabbur/classical-engine/ClassicalTopBars.tsx'),
    'utf8'
  );
  assert.ok(topBars.includes('env(safe-area-inset-top'));
  assert.ok(topBars.includes('--taffarus-safe-top'));
});
