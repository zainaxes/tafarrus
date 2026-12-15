import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCollectionRoutes } from '../worker/src/collection';

test('private and missing profiles have identical visitor responses while the owner can view their profile', async () => {
  const original = globalThis.fetch;
  const owner = 'listener_owner_123';
  const profile = { actor_id: owner, handle: 'hidden', display_name: 'Fixture', is_public: false };
  globalThis.fetch = (async (url: string) =>
    Response.json(url.includes('listener_profiles?handle=eq.hidden&') ? [profile] : [])) as typeof fetch;
  async function view(handle: string, actor: string) {
    const url = new URL('https://fixture.invalid/api/profiles/' + handle);
    const request = new Request(url, { headers: { 'X-Lawaih-Actor': actor } });
    const response = await handleCollectionRoutes(request, { SUPABASE_URL: url.origin }, url, {});
    assert.ok(response);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return { status: response.status, body: await response.json() };
  }
  try {
    for (const actor of ['', 'listener_other_456']) {
      const hidden = await view('hidden', actor);
      assert.equal(hidden.status, 404);
      assert.deepEqual(hidden, await view('missing', actor));
      assert.doesNotMatch(JSON.stringify(hidden), /Fixture|hidden|listener_owner/);
    }
    assert.equal((await view('hidden', owner)).body.profile.handle, 'hidden');
  } finally { globalThis.fetch = original; }
});
