#!/usr/bin/env bun
/**
 * Deterministic Replay Check: F-001
 * Verifies that POST /api/reports through worker/index.js enforces authentication (401)
 * and is NOT shadowed by worker/src/explore.ts handleCreateContentReport (202/201 unauthenticated).
 */
import assert from 'node:assert/strict';
import worker from '../../worker/index.js';

const env = {
  SITE_ORIGIN: 'https://tafarrus.com',
  CREATOR_ORIGIN: 'https://creator.tafarrus.com',
  TADABBUR_ALLOWED_ORIGINS: 'https://tafarrus.com,https://creator.tafarrus.com',
};
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

const req = new Request('https://tafarrus.com/api/reports', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    track_id: '11111111-1111-1111-1111-111111111111',
    reason: 'other',
  }),
});

const res = await worker.fetch(req, env, ctx);
const body = await res.text();
console.log(JSON.stringify({ status: res.status, body }));
assert.equal(
  res.status,
  401,
  `F-001 REPRODUCED: Unauthenticated POST /api/reports returned HTTP ${res.status} (${body}) instead of 401`
);
