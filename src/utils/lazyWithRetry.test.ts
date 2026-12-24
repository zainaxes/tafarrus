import test from 'node:test';
import assert from 'node:assert/strict';
import { isChunkFetchError } from './lazyWithRetry';

test('recognizes Metro split-bundle 502 Bad Gateway errors', () => {
  const metro502 = new Error(
    'Failed to load split bundle from URL: https://example.run.app/src/components/QualityPickerSheet.bundle?platform=web\n<html><head><title>502 Bad Gateway</title></head></html>'
  );
  assert.equal(isChunkFetchError(metro502), true);
});

test('recognizes transient gateway and web chunk fetch errors', () => {
  assert.equal(isChunkFetchError(new Error('503 Service Unavailable')), true);
  assert.equal(isChunkFetchError(new Error('504 Gateway Timeout')), true);
  assert.equal(isChunkFetchError(new Error('Failed to fetch dynamically imported module')), true);
  assert.equal(isChunkFetchError(new Error('Loading chunk 42 failed')), true);
});

test('does not misclassify ordinary application runtime errors as chunk fetch errors', () => {
  assert.equal(isChunkFetchError(new TypeError('Cannot read properties of undefined')), false);
  assert.equal(isChunkFetchError(new ReferenceError('foo is not defined')), false);
});
