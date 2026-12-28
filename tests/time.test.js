import test from 'node:test';
import assert from 'node:assert/strict';
import { isStale, STALE_THRESHOLD_MS, timeAgo } from '../js/utils/time.js';

test('missing location timestamp is stale', () => {
  assert.equal(isStale(null), true);
  assert.equal(isStale(undefined), true);
  assert.equal(isStale(0), true);
});

test('recent location timestamp is fresh', () => {
  const originalNow = Date.now;
  const now = 1_800_000_000_000;
  Date.now = () => now;

  try {
    assert.equal(isStale(now), false);
    assert.equal(isStale(now - STALE_THRESHOLD_MS + 1), false);
  } finally {
    Date.now = originalNow;
  }
});

test('location becomes stale only after the configured threshold', () => {
  const originalNow = Date.now;
  const now = 1_800_000_000_000;
  Date.now = () => now;

  try {
    assert.equal(isStale(now - STALE_THRESHOLD_MS), false);
    assert.equal(isStale(now - STALE_THRESHOLD_MS - 1), true);
  } finally {
    Date.now = originalNow;
  }
});

test('timeAgo labels missing timestamps as never', () => {
  assert.equal(timeAgo(null), 'never');
  assert.equal(timeAgo(0), 'never');
});
