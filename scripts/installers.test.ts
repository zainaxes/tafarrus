import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/releases/latest.json.js';
import { detectDevice, readInstallers, releases } from '../src/platform/installers';

test('device hints distinguish touch iPads, desktop browsers and unsupported devices', () => {
  assert.equal(detectDevice('Macintosh', 5), 'ios');
  assert.equal(detectDevice('Macintosh', 0), 'macos');
  assert.equal(detectDevice('Linux Android', 5), 'android');
  assert.equal(detectDevice('Linux aarch64', 0), 'web');
  assert.equal(detectDevice('Linux x86_64', 0), 'linux');
  assert.equal(detectDevice('Windows NT 10', 0), 'windows');
  assert.equal(detectDevice('unknown', 0), 'web');
});

test('download view rejects malformed URLs, wrong file types, missing sizes and stale tags', () => {
  const file = {url: releases+'/download/v1.2.3/file.dmg',version:'1.2.3',bytes:200};
  for (const change of [
    { url:'https://example.com/file.dmg' }, {url:file.url+'.tar.gz'}, {version:'1.2.2'},
    {bytes:-1},{bytes:null},{url:file.url+'/../../file.dmg'},
  ]) assert.deepEqual(readInstallers({downloads:{macos:{...file,...change}}}), {});
  assert.deepEqual(readInstallers({platforms:{}}), {});
});

test('installer bytes and signatures come from matching release files, separate from updater bundles', async () => {
  const original = globalThis.fetch;
  const asset = (name: string, size: number, tag='v1.2.3') =>
    ({name, size, browser_download_url: releases+'/download/'+tag+'/'+name});
  const release = {tag_name:'v1.2.3', assets:[
    asset('app_universal.app.tar.gz', 9000),asset('app_universal.app.tar.gz.sig',50),
    asset('app.dmg', 4500),asset('app.AppImage.tar.gz',1800),asset('app.AppImage', 2800),
    asset('app.AppImage.sig',50),asset('app-setup.exe',3500),
  ]};
  try {
    globalThis.fetch = (async (input: string) => {
      if (input.endsWith('.sig')) return new Response('sample-signature');
      if (input.endsWith('/latest')) return Response.json(release);
      return Response.json([{tag_name:'v1.2.2',assets:[asset('test.apk', 5000, 'v1.2.2')]}]);
    }) as typeof fetch;
    const response = await onRequest({request:new Request('https://taffarus.com/releases/latest.json'),env:{}});
    const data = await response.json();
    const files = readInstallers(data);
    assert.equal(files.android?.version,'1.2.2');
    assert.equal(files.android?.bytes,5000);
    assert.equal(files.macos?.bytes,4500);
    assert.equal(files.macos?.signatureUrl,undefined);
    assert.equal(files.windows?.bytes,3500);
    assert.equal(files.linux?.bytes,2800);
    assert.equal(files.linux?.signatureUrl,files.linux?.url+'.sig');
    assert.ok(data.platforms['linux-x86_64'].url.endsWith('AppImage.tar.gz'));
    assert.equal(data.platforms['darwin-universal'].signature,'sample-signature');
  } finally { globalThis.fetch = original; }
});
