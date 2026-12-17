import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCollectionRoutes } from '../worker/src/collection';

const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const profile = {
  actor_id: 'user:' + owner, user_id: owner, handle: 'hidden', display_name: 'Fixture', is_public: false,
};

async function view(handle: string, token = '', body?: Record<string, unknown>) {
  const url = new URL('https://fixture.invalid/api/profiles/' + handle);
  const request = new Request(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Lawaih-Actor': profile.actor_id,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const response = await handleCollectionRoutes(request, {
    SUPABASE_URL: url.origin, SUPABASE_ANON_KEY: 'fixture',
  }, url, {});
  assert.ok(response);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { status: response.status, body: await response.json() };
}

test('listener profile privacy, ownership, counts and retryable failures', async () => {
  const original = globalThis.fetch;
  const writes: any[] = [];
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.hostname, 'fixture.invalid');
    const headers = new Headers(init.headers);
    if (url.pathname === '/auth/v1/user') {
      const token = headers.get('Authorization');
      if (token === 'Bearer a.owner.b') return Response.json({ id: owner });
      if (token === 'Bearer a.other.b') return Response.json({ id: other });
      return new Response(null, { status: 401 });
    }
    if (url.pathname.endsWith('/listener_profiles')) {
      if (init.method === 'POST') {
        assert.equal(url.searchParams.get('on_conflict'), 'user_id');
        writes.push(JSON.parse(String(init.body)));
        return Response.json(writes.slice(-1));
      }
      const handle = url.searchParams.get('handle');
      if (handle === 'eq.outage') return new Response(null, { status: 503 });
      if (handle === 'eq.malformed') return Response.json({});
      if (handle === 'eq.visible') return Response.json([{ ...profile, is_public: true }]);
      if (handle === 'eq.hidden' || url.searchParams.get('user_id') === 'eq.' + owner) {
        return Response.json([profile]);
      }
    }
    if (init.method === 'HEAD') {
      assert.equal(headers.get('Prefer'), 'count=exact');
      return new Response(null, { headers: { 'Content-Range': '0-999/1543' } });
    }
    return Response.json([]);
  }) as typeof fetch;
  try {
    for (const token of ['', 'a.expired.b', 'a.other.b']) {
      const hidden = await view('hidden', token);
      assert.equal(hidden.status, 404);
      assert.deepEqual(hidden, await view('missing', token));
      assert.doesNotMatch(JSON.stringify(hidden), /Fixture|hidden|11111111/);
    }
    const visible = (await view('visible')).body.profile;
    assert.equal(visible.is_owner, false);
    assert.equal(visible.user_id, undefined);
    assert.equal(visible.follower_count, 1543);
    assert.equal((await view('hidden', 'a.owner.b')).body.profile.is_owner, true);
    assert.equal((await view('outage')).status, 503);
    assert.equal((await view('malformed')).status, 503);
    assert.equal((await view('me')).status, 401);
    assert.equal((await view('me', '', profile)).status, 401);
    assert.equal(writes.length, 0);
    assert.equal((await view('me', 'a.owner.b')).body.profile.user_id, owner);
    assert.equal((await view('me', 'a.other.b')).body.profile, null);
    const save = await view('me', 'a.other.b', { ...profile, handle: 'second' });
    assert.equal(save.status, 200);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].user_id, other);
    assert.equal(writes[0].actor_id, 'user:' + other);
  } finally {
    globalThis.fetch = original;
  }
});
