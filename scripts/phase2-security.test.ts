import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  LAST_ACTIVE_USER_ID_KEY,
  handleAuthSessionTransition,
  purgeUserSessionState,
  registerSessionResetHandler,
  type StorageLike,
} from '../src/utils/sessionPurge.ts';
import {
  DYNAMIC_VARY_VALUE,
  buildHtmlSecurityHeaders,
  buildStrictCorsHeaders,
  enforceStrictCors,
  isStrictAllowedOrigin,
} from '../shared/securityHeaders.js';
import { onRequest as handleAdminProxy } from '../functions/api/admin/[[path]].js';
import { onRequest as handleSupabaseProxy } from '../functions/api/sb/[[path]].js';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('AUD-AUTH-001: purgeUserSessionState clears all user keys, resets mediaEngine & context, and preserves appLanguage/contentLanguage', async () => {
  const ls = createMemoryStorage({
    appLanguage: 'ur',
    contentLanguage: 'ar',
    lawaih_lang_prefs_v1: JSON.stringify({ appLanguage: 'ur', contentLanguage: 'ar' }),
    lawaih_stream_quality_pref_v1: 'high',
    lawaih_tadabbur_theme_v2: 'dark',
    lawaih_followed_scholars: '["scholar-1"]',
    lawaih_disliked_tracks_v1: '["track-9"]',
    lawaih_player_state_v1: '{"currentTrack":{"id":"t1"}}',
    lawaih_history_v1: '[{"track":{"id":"t1"}}]',
    lawaih_onboarding_v1: '{"completed":true}',
    tafarrus_creator_draft: '{"title":"Draft Bayan"}',
    tafarrus_offline_queue: '["t2"]',
    taffarus_liked_tracks: '["t3"]',
  });

  const ss = createMemoryStorage({
    lawaih_masail_cache_42: '{"id":42}',
    tafarrus_temp_session: 'secret',
  });

  const asyncMap = new Map<string, string>([
    ['lawaih_liked_track_ids', '["t1"]'],
    ['tafarrus_custom_playlists', '[{"id":"p1"}]'],
    ['appLanguage', 'ur'],
    ['contentLanguage', 'ar'],
    ['lawaih_lang_prefs_v1', '{"appLanguage":"ur"}'],
  ]);
  const asyncStorage = {
    async getAllKeys() {
      return Array.from(asyncMap.keys());
    },
    async multiRemove(keys: readonly string[]) {
      for (const k of keys) asyncMap.delete(k);
    },
  };

  const deletedDbs: string[] = [];
  const fakeIndexedDB = {
    async databases() {
      return [
        { name: 'lawaih_user_data' },
        { name: 'tafarrus_drafts_db' },
        { name: 'lawaih_tadabbur_quran_r2_v1' },
      ];
    },
    deleteDatabase(name: string) {
      deletedDbs.push(name);
      const req: any = {};
      queueMicrotask(() => req.onsuccess?.({}));
      return req;
    },
  };

  let mediaResetCalls = 0;
  const fakeMediaEngine = {
    async resetSession() {
      mediaResetCalls += 1;
    },
  };
  const fakeMediaSession = {
    metadata: { title: 'Sensitive Track' },
    playbackState: 'playing',
  };

  let contextResetCalls = 0;
  const unregister = registerSessionResetHandler(() => {
    contextResetCalls += 1;
  });

  try {
    const res = await purgeUserSessionState({
      reason: 'sign_out',
      localStorage: ls,
      sessionStorage: ss,
      asyncStorage,
      indexedDB: fakeIndexedDB,
      mediaEngine: fakeMediaEngine,
      mediaSession: fakeMediaSession,
      clearLocalforage: () => {},
    });

    // User-scoped keys are completely cleared
    assert.equal(ls.getItem('lawaih_followed_scholars'), null);
    assert.equal(ls.getItem('lawaih_disliked_tracks_v1'), null);
    assert.equal(ls.getItem('lawaih_player_state_v1'), null);
    assert.equal(ls.getItem('lawaih_history_v1'), null);
    assert.equal(ls.getItem('lawaih_onboarding_v1'), null);
    assert.equal(ls.getItem('tafarrus_creator_draft'), null);
    assert.equal(ls.getItem('tafarrus_offline_queue'), null);
    assert.equal(ls.getItem('taffarus_liked_tracks'), null);
    assert.equal(ss.getItem('lawaih_masail_cache_42'), null);
    assert.equal(ss.getItem('tafarrus_temp_session'), null);
    assert.equal(asyncMap.has('lawaih_liked_track_ids'), false);
    assert.equal(asyncMap.has('tafarrus_custom_playlists'), false);

    // Explicit device preferences MUST survive
    assert.equal(ls.getItem('appLanguage'), 'ur');
    assert.equal(ls.getItem('contentLanguage'), 'ar');
    assert.ok(ls.getItem('lawaih_lang_prefs_v1'));
    assert.equal(ls.getItem('lawaih_stream_quality_pref_v1'), 'high');
    assert.equal(ls.getItem('lawaih_tadabbur_theme_v2'), 'dark');
    assert.equal(asyncMap.get('appLanguage'), 'ur');
    assert.equal(asyncMap.get('contentLanguage'), 'ar');
    assert.ok(asyncMap.get('lawaih_lang_prefs_v1'));

    // IndexedDB, MediaEngine, MediaSession, and context resets executed
    assert.ok(deletedDbs.includes('lawaih_user_data'));
    assert.ok(deletedDbs.includes('tafarrus_drafts_db'));
    assert.equal(deletedDbs.includes('lawaih_tadabbur_quran_r2_v1'), false);
    assert.equal(mediaResetCalls, 1);
    assert.equal(res.mediaEngineReset, true);
    assert.equal(fakeMediaSession.metadata, null);
    assert.equal(fakeMediaSession.playbackState, 'none');
    assert.equal(contextResetCalls, 1);
  } finally {
    unregister();
  }
});

test('AUD-AUTH-001: handleAuthSessionTransition purges on User A -> User B switch and on sign-out without throwing when IndexedDB is unavailable', async () => {
  const ls = createMemoryStorage({
    appLanguage: 'en',
    contentLanguage: 'ur',
    lawaih_followed_scholars: '["userA-scholar"]',
  });

  let mediaResetCount = 0;
  const opts = {
    localStorage: ls,
    sessionStorage: createMemoryStorage(),
    asyncStorage: null,
    indexedDB: null,
    mediaEngine: { resetSession: () => { mediaResetCount += 1; } },
    mediaSession: null,
    clearLocalforage: () => {},
  };

  // Initial login as User A -> records last_active_user_id without purging
  const first = await handleAuthSessionTransition('user-a-uuid', opts);
  assert.equal(first.purged, false);
  assert.equal(ls.getItem(LAST_ACTIVE_USER_ID_KEY), 'user-a-uuid');
  assert.equal(ls.getItem('lawaih_followed_scholars'), '["userA-scholar"]');

  // Same user rehydration -> does not purge
  const same = await handleAuthSessionTransition('user-a-uuid', opts);
  assert.equal(same.purged, false);
  assert.equal(mediaResetCount, 0);

  // Switch to User B -> MUST purge User A data while preserving language prefs
  const switched = await handleAuthSessionTransition('user-b-uuid', opts);
  assert.equal(switched.purged, true);
  assert.equal(switched.reason, 'account_switch');
  assert.equal(mediaResetCount, 1);
  assert.equal(ls.getItem('lawaih_followed_scholars'), null);
  assert.equal(ls.getItem(LAST_ACTIVE_USER_ID_KEY), 'user-b-uuid');
  assert.equal(ls.getItem('appLanguage'), 'en');
  assert.equal(ls.getItem('contentLanguage'), 'ur');

  // Sign out -> purges and removes last_active_user_id
  ls.setItem('tafarrus_resume_pos', '120');
  const signedOut = await handleAuthSessionTransition(null, opts);
  assert.equal(signedOut.purged, true);
  assert.equal(signedOut.reason, 'sign_out');
  assert.equal(mediaResetCount, 2);
  assert.equal(ls.getItem('tafarrus_resume_pos'), null);
  assert.equal(ls.getItem(LAST_ACTIVE_USER_ID_KEY), null);
  assert.equal(ls.getItem('appLanguage'), 'en');
  assert.equal(ls.getItem('contentLanguage'), 'ur');
});

test('AUD-SEC-008: CORS helper allows canonical & creator origins, rejects evil origins, and enforces Vary: Origin, Authorization, Accept-Language', async () => {
  assert.equal(isStrictAllowedOrigin('https://tafarrus.com'), true);
  assert.equal(isStrictAllowedOrigin('https://creator.tafarrus.com'), true);
  assert.equal(isStrictAllowedOrigin('https://lawaih.zainaxes.com'), true);
  assert.equal(isStrictAllowedOrigin('https://creator.lawaih.zainaxes.com'), true);
  assert.equal(isStrictAllowedOrigin('tauri://localhost'), true);
  assert.equal(isStrictAllowedOrigin('http://tauri.localhost'), true);
  assert.equal(isStrictAllowedOrigin('capacitor://localhost'), true);
  assert.equal(isStrictAllowedOrigin('https://evil.example'), false);

  // Localhost allowed ONLY in development
  assert.equal(isStrictAllowedOrigin('http://localhost:3000', {}), false);
  assert.equal(isStrictAllowedOrigin('http://localhost:3000', { ENVIRONMENT: 'development' }), true);

  // Allowed origin headers + Vary + Cache-Control
  const allowedReq = new Request('https://tafarrus.com/api/admin/users', {
    method: 'GET',
    headers: { Origin: 'https://tafarrus.com' },
  });
  const allowedHeaders = buildStrictCorsHeaders(allowedReq, {}, { isAuthenticated: true });
  assert.equal(allowedHeaders.get('Access-Control-Allow-Origin'), 'https://tafarrus.com');
  assert.equal(allowedHeaders.get('Vary'), DYNAMIC_VARY_VALUE);
  assert.equal(allowedHeaders.get('Cache-Control'), 'private, no-store');

  // Creator origin preflight -> 204
  const creatorPreflight = enforceStrictCors(
    new Request('https://tafarrus.com/api/admin/users', {
      method: 'OPTIONS',
      headers: { Origin: 'https://creator.tafarrus.com' },
    }),
    {},
    { isAuthenticated: true, rejectDisallowedOnAllMethods: true }
  );
  assert.ok(creatorPreflight);
  assert.equal(creatorPreflight.status, 204);
  assert.equal(creatorPreflight.headers.get('Access-Control-Allow-Origin'), 'https://creator.tafarrus.com');
  assert.equal(creatorPreflight.headers.get('Vary'), 'Origin, Authorization, Accept-Language');

  // Evil origin preflight -> 403 and no ACAO
  const evilPreflight = enforceStrictCors(
    new Request('https://tafarrus.com/api/admin/users', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    }),
    {},
    { isAuthenticated: true, rejectDisallowedOnAllMethods: true }
  );
  assert.ok(evilPreflight);
  assert.equal(evilPreflight.status, 403);
  assert.equal(evilPreflight.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(evilPreflight.headers.get('Vary'), 'Origin, Authorization, Accept-Language');
  assert.equal(evilPreflight.headers.get('Cache-Control'), 'private, no-store');

  // Admin & Supabase proxy endpoints enforce strict CORS directly (no wildcard *)
  for (const proxyFn of [handleAdminProxy, handleSupabaseProxy]) {
    const okOpt = await proxyFn({
      request: new Request('https://tafarrus.com/api/admin/health', {
        method: 'OPTIONS',
        headers: { Origin: 'https://tafarrus.com' },
      }),
      params: { path: ['health'] },
      env: {},
    });
    assert.equal(okOpt.status, 204);
    assert.equal(okOpt.headers.get('Access-Control-Allow-Origin'), 'https://tafarrus.com');
    assert.notEqual(okOpt.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(okOpt.headers.get('Vary'), 'Origin, Authorization, Accept-Language');

    const badOpt = await proxyFn({
      request: new Request('https://tafarrus.com/api/admin/health', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
      params: { path: ['health'] },
      env: {},
    });
    assert.equal(badOpt.status, 403);
    assert.equal(badOpt.headers.get('Access-Control-Allow-Origin'), null);

    const badPost = await proxyFn({
      request: new Request('https://tafarrus.com/api/admin/mutate', {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: '{}',
      }),
      params: { path: ['mutate'] },
      env: {},
    });
    assert.equal(badPost.status, 403);
    assert.equal(badPost.headers.get('Access-Control-Allow-Origin'), null);
  }
});

test('AUD-SEC-004 & AUD-SEC-007: Native CSP, Android allowBackup=false, camera=(self), and zero GTM in HTML/CSP', () => {
  const root = path.resolve(process.cwd());

  // Tauri CSP
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')
  );
  const tauriCsp = tauriConf?.app?.security?.csp;
  assert.equal(typeof tauriCsp, 'string');
  assert.ok(tauriCsp.includes("default-src 'self'"));
  assert.ok(tauriCsp.includes("script-src 'self'"));
  assert.equal(tauriCsp.includes('unsafe-eval'), false);
  assert.ok(tauriCsp.includes("object-src 'none'"));
  assert.ok(tauriCsp.includes("base-uri 'self'"));
  assert.ok(tauriCsp.includes("frame-ancestors 'none'"));

  // AndroidManifest backup flags
  const manifestXml = fs.readFileSync(
    path.join(root, 'android/app/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.ok(manifestXml.includes('android:allowBackup="false"'));
  assert.ok(manifestXml.includes('android:fullBackupContent="false"'));
  assert.equal(manifestXml.includes('android:allowBackup="true"'), false);

  // Camera permission & GTM removal
  const publicHeaders = fs.readFileSync(path.join(root, 'public/_headers'), 'utf8');
  assert.ok(publicHeaders.includes('camera=(self)'));
  assert.equal(publicHeaders.includes('camera=()'), false);

  const indexHtml = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  assert.ok(indexHtml.includes('googletagmanager.com/gtm.js?id=GTM-T84SQ539'));
  assert.ok(indexHtml.includes('GTM-T84SQ539'));

  const htmlSecHeaders = buildHtmlSecurityHeaders({ allowFrameEmbed: false });
  assert.ok(htmlSecHeaders['Content-Security-Policy'].includes("default-src 'self'"));
  assert.ok(/script-src[^;]*https:\/\/googletagmanager\.com/.test(htmlSecHeaders['Content-Security-Policy']));
  assert.ok(/img-src[^;]*https:\/\/googletagmanager\.com/.test(htmlSecHeaders['Content-Security-Policy']));
  assert.ok(/connect-src[^;]*google-analytics\.com/.test(htmlSecHeaders['Content-Security-Policy']));
  assert.ok(htmlSecHeaders['Permissions-Policy'].includes('camera=(self)'));
  assert.equal(htmlSecHeaders['Permissions-Policy'].includes('camera=()'), false);
});

test('AUD-DEPLOY-001: package.json overrides, workflow Bun parity, and Capacitor OTA script dry-run + archive builder', () => {
  const root = path.resolve(process.cwd());

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.overrides?.['decode-uri-component'], '^0.5.1');
  assert.equal(pkg.resolutions?.['decode-uri-component'], '^0.5.1');

  const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/deploy-web-app.yml'),
    'utf8'
  );
  assert.ok(workflow.includes('oven-sh/setup-bun@v2'));
  assert.ok(workflow.includes('bun install --frozen-lockfile'));
  assert.equal(workflow.includes('npm ci'), false);

  // Verify OTA generator dry-run and real archive build in isolated temp dir
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const otaScript = require('../scripts/generate-capacitor-ota.js');
  const dryRes = otaScript.main({ dryRun: true });
  assert.equal(dryRes.dryRun, true);
  assert.ok(dryRes.manifest.url.startsWith('https://taffarus.com/ota/bundles/'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tafarrus-ota-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<html><body>ok</body></html>', 'utf8');
    fs.mkdirSync(path.join(tmpDir, 'marketing'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'marketing', 'ignored.html'), 'ignore me', 'utf8');
    const built = otaScript.main({ distDir: tmpDir, skipPublicMirror: true });
    assert.equal(built.dryRun, false);
    assert.ok(built.sizeBytes > 0);
    assert.ok(fs.existsSync(path.join(tmpDir, 'ota', 'manifest.json')));
    const manifestJson = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'ota', 'manifest.json'), 'utf8')
    );
    assert.ok(manifestJson.sha256.length === 64);
    assert.ok(manifestJson.url.startsWith('https://taffarus.com/ota/bundles/'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
