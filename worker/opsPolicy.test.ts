import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFieldDiff,
  decodeKeysetCursor,
  encodeKeysetCursor,
  evaluateAccountAccess,
  hasCapability,
  resolveCapabilities,
  roleSatisfies,
  timingSafeEqualStr,
  validateDestructiveGuard,
} from './opsPolicy.js';

test('roleSatisfies normalizes super_admin over admin checks', () => {
  assert.equal(roleSatisfies('super_admin', ['admin']), true);
  assert.equal(roleSatisfies('admin', ['admin']), true);
  assert.equal(roleSatisfies('moderator', ['admin']), false);
  assert.equal(roleSatisfies('listener', ['creator', 'admin']), false);
});

test('resolveCapabilities & hasCapability enforce granular permissions', () => {
  const modCaps = resolveCapabilities('moderator');
  assert.equal(hasCapability(modCaps, 'users.ban'), true);
  assert.equal(hasCapability(modCaps, 'config.killswitch'), false);
  assert.equal(hasCapability(modCaps, 'billing.payout_run'), false);

  const superCaps = resolveCapabilities('super_admin');
  assert.equal(hasCapability(superCaps, 'config.killswitch'), true);
  assert.equal(hasCapability(superCaps, 'billing.payout_run'), true);
});

test('evaluateAccountAccess blocks banned, suspended, deleted, and session-revoked users', () => {
  assert.equal(evaluateAccountAccess({ account_status: 'active', is_banned: false }).allowed, true);

  const banned = evaluateAccountAccess({
    account_status: 'suspended',
    is_banned: true,
    ban_reason: 'Spam',
  });
  assert.equal(banned.allowed, false);
  assert.equal(banned.code, 'ACCOUNT_SUSPENDED');
  assert.equal(banned.status, 403);

  const revoked = evaluateAccountAccess(
    {
      account_status: 'active',
      is_banned: false,
      session_revoked_at: '2026-12-23T10:00:00Z',
    },
    { iat: Math.floor(Date.parse('2026-12-23T09:00:00Z') / 1000) }
  );
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.code, 'SESSION_REVOKED');
  assert.equal(revoked.status, 401);

  const freshAfterRevoke = evaluateAccountAccess(
    {
      account_status: 'active',
      is_banned: false,
      session_revoked_at: '2026-12-23T10:00:00Z',
    },
    { iat: Math.floor(Date.parse('2026-12-23T10:05:00Z') / 1000) }
  );
  assert.equal(freshAfterRevoke.allowed, true);
});

test('validateDestructiveGuard enforces mandatory reason & step-up confirmation', () => {
  const noReason = validateDestructiveGuard({
    capability: 'users.ban',
    reason: 'short',
    stepUpHeader: 'confirmed',
  });
  assert.equal(noReason.ok, false);
  assert.equal(noReason.code, 'REASON_REQUIRED');

  const noStepUp = validateDestructiveGuard({
    capability: 'config.killswitch',
    reason: 'Emergency outage mitigation for DB failover',
    stepUpHeader: '',
    jwtClaims: { iat: 1000 },
    nowSec: 5000,
  });
  assert.equal(noStepUp.ok, false);
  assert.equal(noStepUp.code, 'STEP_UP_REQUIRED');

  const valid = validateDestructiveGuard({
    capability: 'config.killswitch',
    reason: 'Emergency outage mitigation for DB failover',
    stepUpHeader: 'confirmed',
    jwtClaims: { iat: 1000 },
    nowSec: 5000,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.stepUpVerified, true);
});

test('computeFieldDiff captures exact changed fields only', () => {
  const diff = computeFieldDiff(
    { role: 'listener', is_banned: false, unchanged: 1 },
    { role: 'creator', is_banned: true, unchanged: 1 }
  );
  assert.deepEqual(diff, [
    { field: 'is_banned', before: false, after: true },
    { field: 'role', before: 'listener', after: 'creator' },
  ]);
});

test('keyset cursor roundtrip encodes and validates cleanly', () => {
  const cursor = encodeKeysetCursor('2026-12-23T08:00:00.000Z', '11111111-1111-4111-8111-111111111111');
  assert.ok(cursor);
  const decoded = decodeKeysetCursor(cursor);
  assert.deepEqual(decoded, {
    createdAt: '2026-12-23T08:00:00.000Z',
    id: '11111111-1111-4111-8111-111111111111',
  });
  assert.equal(decodeKeysetCursor('not-valid-base64!!!'), null);
});

test('timingSafeEqualStr compares secrets safely and rejects empty values', () => {
  assert.equal(timingSafeEqualStr('secret-123', 'secret-123'), true);
  assert.equal(timingSafeEqualStr('secret-123', 'secret-124'), false);
  assert.equal(timingSafeEqualStr('', ''), false);
});
