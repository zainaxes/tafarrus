import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRateLimit, getClientIp, resetRateLimitStore } from './rateLimit.js';

test('checkRateLimit enforces window ceiling and emits standard headers', () => {
  resetRateLimitStore();
  const baseTime = 1_700_000_000_000;

  const r1 = checkRateLimit('user-ip-1', { bucket: 'search', maxRequests: 2, windowMs: 60_000, now: baseTime });
  assert.equal(r1.allowed, true);
  assert.equal(r1.response, null);
  assert.equal(r1.remaining, 1);
  assert.equal(r1.headers['X-RateLimit-Limit'], '2');

  const r2 = checkRateLimit('user-ip-1', { bucket: 'search', maxRequests: 2, windowMs: 60_000, now: baseTime + 500 });
  assert.equal(r2.allowed, true);
  assert.equal(r2.response, null);
  assert.equal(r2.remaining, 0);

  const r3 = checkRateLimit('user-ip-1', { bucket: 'search', maxRequests: 2, windowMs: 60_000, now: baseTime + 1000 });
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
  assert.ok(Number(r3.headers['Retry-After']) >= 1);
  assert.equal(r3.response?.status, 429);

  // Resets after window expiry
  const r4 = checkRateLimit('user-ip-1', { bucket: 'search', maxRequests: 2, windowMs: 60_000, now: baseTime + 61_000 });
  assert.equal(r4.allowed, true);
  assert.equal(r4.response, null);
  assert.equal(r4.remaining, 1);
});

test('getClientIp prefers CF-Connecting-IP then X-Forwarded-For', () => {
  const req1 = new Request('https://taffarus.com', {
    headers: { 'CF-Connecting-IP': '203.0.113.10', 'X-Forwarded-For': '198.51.100.2, 10.0.0.1' },
  });
  assert.equal(getClientIp(req1), '203.0.113.10');

  const req2 = new Request('https://taffarus.com', {
    headers: { 'X-Forwarded-For': '198.51.100.2, 10.0.0.1' },
  });
  assert.equal(getClientIp(req2), '198.51.100.2');
});
