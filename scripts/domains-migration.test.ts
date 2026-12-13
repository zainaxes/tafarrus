import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTypoRedirectResponse,
  DEFAULT_CREATOR_ORIGIN,
  DEFAULT_MEDIA_ORIGIN,
  DEFAULT_SITE_ORIGIN,
  getDomainConfig,
  isAllowedDomainOrigin,
  isAllowedTurnstileHost,
} from '../shared/domains.js';

test('getDomainConfig returns canonical taffarus.com defaults and respects env overrides', () => {
  const defaults = getDomainConfig();
  assert.equal(defaults.siteOrigin, DEFAULT_SITE_ORIGIN);
  assert.equal(defaults.creatorOrigin, DEFAULT_CREATOR_ORIGIN);
  assert.equal(defaults.mediaOrigin, DEFAULT_MEDIA_ORIGIN);

  const custom = getDomainConfig({
    SITE_ORIGIN: 'https://taffarus.com/',
    MEDIA_ORIGIN: 'https://taffarusmain.taffarus.com/',
    WORKER_ORIGIN: 'https://taffarus.new-acct.workers.dev/',
    R2_PUBLIC_BASE_URL: 'https://tadabburstorage.taffarus.com/',
  });
  assert.equal(custom.siteOrigin, 'https://taffarus.com');
  assert.equal(custom.mediaOrigin, 'https://taffarusmain.taffarus.com');
  assert.equal(custom.workerOrigin, 'https://taffarus.new-acct.workers.dev');
  assert.equal(custom.storageOrigin, 'https://tadabburstorage.taffarus.com');
  assert.equal(custom.allowedOrigins.has('https://taffarus.new-acct.workers.dev'), true);
});

test('isAllowedDomainOrigin allows taffarus.com, legacy/typo tafarrus.com, native shells, and rejects untrusted origins', () => {
  assert.equal(isAllowedDomainOrigin('https://taffarus.com'), true);
  assert.equal(isAllowedDomainOrigin('https://creator.taffarus.com'), true);
  assert.equal(isAllowedDomainOrigin('https://tafarrus.com'), true);
  assert.equal(isAllowedDomainOrigin('https://creator.tafarrus.com'), true);
  assert.equal(isAllowedDomainOrigin('capacitor://localhost'), true);
  assert.equal(isAllowedDomainOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedDomainOrigin('https://evil-phishing.example'), false);
});

test('isAllowedTurnstileHost accepts canonical taffarus.com and transition hosts', () => {
  assert.equal(isAllowedTurnstileHost('taffarus.com'), true);
  assert.equal(isAllowedTurnstileHost('creator.taffarus.com'), true);
  assert.equal(isAllowedTurnstileHost('tafarrus.com'), true);
  assert.equal(isAllowedTurnstileHost('preview.taffarus.pages.dev'), true);
  assert.equal(isAllowedTurnstileHost('attacker.example'), false);
});

test('buildTypoRedirectResponse is opt-in and issues path/query-preserving 301 from tafarrus.com to taffarus.com', () => {
  const typoReq = new Request('https://tafarrus.com/scholar/mishary-rashid-alafasy?lang=en');
  assert.equal(buildTypoRedirectResponse(typoReq, {}), null);

  const res = buildTypoRedirectResponse(typoReq, { ENABLE_TYPO_DOMAIN_REDIRECT: '1' });
  assert.ok(res);
  assert.equal(res.status, 301);
  assert.equal(
    res.headers.get('Location'),
    'https://taffarus.com/scholar/mishary-rashid-alafasy?lang=en'
  );

  const canonicalReq = new Request('https://taffarus.com/scholar/mishary-rashid-alafasy');
  assert.equal(buildTypoRedirectResponse(canonicalReq, { ENABLE_TYPO_DOMAIN_REDIRECT: '1' }), null);
});
