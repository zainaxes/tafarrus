import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSemver,
  evaluateRuntimePolicy,
  isAccountRevokedResponse,
  isVersionBelowMinimum,
} from './opsRuntimeGuard';
import {
  computeClientFieldDiff,
  validateDestructiveActionForm,
} from '../screens/ops/opsControlPlaneLogic';

test('compareSemver & isVersionBelowMinimum accurately compare versions across platforms', () => {
  assert.equal(compareSemver('1.0.32', '1.0.32'), 0);
  assert.equal(compareSemver('1.0.29', '1.0.30'), -1);
  assert.equal(compareSemver('1.1.0', '1.0.99'), 1);
  assert.equal(isVersionBelowMinimum('1.0.20', '1.0.25'), true);
  assert.equal(isVersionBelowMinimum('1.0.32', '1.0.25'), false);
});

test('evaluateRuntimePolicy blocks listeners during maintenance but exempts /admin and /ops', () => {
  const listenerVerdict = evaluateRuntimePolicy(
    { maintenance_mode: true, maintenance_message: 'DB upgrade in progress' },
    { platform: 'web', appVersion: '1.0.32', pathname: '/home' }
  );
  assert.equal(listenerVerdict.blocked, true);
  assert.equal(listenerVerdict.gate, 'maintenance');
  assert.equal(listenerVerdict.signupsEnabled, false);

  const adminVerdict = evaluateRuntimePolicy(
    { maintenance_mode: true, maintenance_message: 'DB upgrade in progress' },
    { platform: 'web', appVersion: '1.0.32', pathname: '/admin' }
  );
  assert.equal(adminVerdict.blocked, false);
  assert.equal(adminVerdict.gate, null);
});

test('evaluateRuntimePolicy enforces platform-specific minimum version force-update', () => {
  const androidBlocked = evaluateRuntimePolicy(
    { min_supported_version_android: '1.1.0', min_supported_version_web: '1.0.0' },
    { platform: 'android', appVersion: '1.0.32', pathname: '/' }
  );
  assert.equal(androidBlocked.blocked, true);
  assert.equal(androidBlocked.gate, 'force_update');
  assert.equal(androidBlocked.requiredVersion, '1.1.0');

  const webAllowed = evaluateRuntimePolicy(
    { min_supported_version_android: '1.1.0', min_supported_version_web: '1.0.0' },
    { platform: 'web', appVersion: '1.0.32', pathname: '/' }
  );
  assert.equal(webAllowed.blocked, false);
});

test('isAccountRevokedResponse detects suspension and session revocation codes', () => {
  assert.equal(isAccountRevokedResponse(403, { code: 'ACCOUNT_SUSPENDED', error: 'Suspended' }).revoked, true);
  assert.equal(isAccountRevokedResponse(401, { code: 'SESSION_REVOKED', error: 'Revoked' }).revoked, true);
  assert.equal(isAccountRevokedResponse(200, { code: 'OK' }).revoked, false);
});

test('validateDestructiveActionForm and computeClientFieldDiff enforce audit hygiene', () => {
  const tooShort = validateDestructiveActionForm({
    reason: 'nope',
    requireStepUp: true,
    stepUpConfirmed: true,
  });
  assert.equal(tooShort.ok, false);

  const missingStepUp = validateDestructiveActionForm({
    reason: 'Verified policy violation on reported track',
    requireStepUp: true,
    stepUpConfirmed: false,
  });
  assert.equal(missingStepUp.ok, false);

  const ok = validateDestructiveActionForm({
    reason: 'Verified policy violation on reported track',
    requireStepUp: true,
    stepUpConfirmed: true,
  });
  assert.equal(ok.ok, true);

  const diff = computeClientFieldDiff({ maintenance_mode: false }, { maintenance_mode: true });
  assert.deepEqual(diff, [{ field: 'maintenance_mode', before: false, after: true }]);
});
