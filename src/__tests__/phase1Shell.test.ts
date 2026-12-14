import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_TADABBUR_MODULES,
  resolveMasailRedirectPath,
  shouldHideGlobalTopBar,
} from '../utils/phase1ShellLogic';
import { parseTadabburHubRoute } from '../modules/tadabbur/hub/routeParser';

test('HOME_TADABBUR_MODULES exposes all 6 required Phase 1 modules with canonical routes', () => {
  assert.equal(HOME_TADABBUR_MODULES.length, 6);
  const byId = new Map(HOME_TADABBUR_MODULES.map((m) => [m.id, m]));
  assert.deepEqual(
    HOME_TADABBUR_MODULES.map((m) => m.title),
    ['Quran', 'Ahadith', 'Fiqh', 'Ibadah', 'Names', 'Books']
  );
  assert.equal(byId.get('quran')?.path, '/tadabbur/quran');
  assert.equal(byId.get('ahadith')?.path, '/tadabbur/hadith');
  assert.equal(byId.get('fiqh')?.path, '/tadabbur/fiqh');
  assert.equal(byId.get('ibadah')?.path, '/tadabbur/ibadah');
  assert.equal(byId.get('names')?.path, '/tadabbur/names');
  assert.equal(byId.get('books')?.path, '/books');
});

test('shouldHideGlobalTopBar defaults to false and respects either context flag or route meta', () => {
  assert.equal(shouldHideGlobalTopBar(false), false);
  assert.equal(shouldHideGlobalTopBar(false, { hideGlobalTopBar: false }), false);
  assert.equal(shouldHideGlobalTopBar(true), true);
  assert.equal(shouldHideGlobalTopBar(false, { hideGlobalTopBar: true }), true);
  assert.equal(shouldHideGlobalTopBar(true, { hideGlobalTopBar: true }), true);
});

test('resolveMasailRedirectPath safely redirects legacy Masail paths to Fiqh while preserving query params', () => {
  assert.equal(resolveMasailRedirectPath('/masail'), '/tadabbur/fiqh');
  assert.equal(resolveMasailRedirectPath('/masail/'), '/tadabbur/fiqh');
  assert.equal(resolveMasailRedirectPath('/masail/wudu-101', '?q=wudu'), '/tadabbur/fiqh/wudu-101?q=wudu');
  assert.equal(resolveMasailRedirectPath('/tadabbur/masail'), '/tadabbur/fiqh');
  assert.equal(
    resolveMasailRedirectPath('/tadabbur/masail/book/bahar-1', 'page=42'),
    '/tadabbur/fiqh/book/bahar-1?page=42'
  );
  assert.equal(resolveMasailRedirectPath('/tadabbur/saved/masail'), '/tadabbur/saved/fiqh');

  // Non-legacy routes must not redirect
  assert.equal(resolveMasailRedirectPath('/tadabbur/fiqh'), null);
  assert.equal(resolveMasailRedirectPath('/tadabbur/quran'), null);
  assert.equal(resolveMasailRedirectPath('/explore'), null);
  assert.equal(resolveMasailRedirectPath('/'), null);
});

test('parseTadabburHubRoute resolves both canonical /fiqh and legacy /masail routes', () => {
  assert.deepEqual(parseTadabburHubRoute('/fiqh'), { kind: 'masail', maslaId: undefined });
  assert.deepEqual(parseTadabburHubRoute('/fiqh/ruling-42'), { kind: 'masail', maslaId: 'ruling-42' });
  assert.deepEqual(parseTadabburHubRoute('/masail/ruling-42'), { kind: 'masail', maslaId: 'ruling-42' });

  const pdfRoute = parseTadabburHubRoute('/fiqh/book/bahar-vol-1?page=18&returnTo=%2Ffiqh');
  assert.equal(pdfRoute.kind, 'masail_pdf');
  if (pdfRoute.kind === 'masail_pdf') {
    assert.equal(pdfRoute.pdfId, 'bahar-vol-1');
    assert.equal(pdfRoute.page, 18);
    assert.equal(pdfRoute.returnTo, '/fiqh');
  }

  assert.deepEqual(parseTadabburHubRoute('/saved/fiqh'), { kind: 'saved', vaultType: 'masail' });
  assert.deepEqual(parseTadabburHubRoute('/saved/masail'), { kind: 'saved', vaultType: 'masail' });
});
