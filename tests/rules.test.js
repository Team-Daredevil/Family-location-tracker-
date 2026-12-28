import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;

test('database denies global reads and writes by default', () => {
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
});

test('family location and telemetry reads require approval or admin', () => {
  for (const path of ['locations', 'telemetry', 'checkins', 'safeZones']) {
    assert.match(rules[path]['.read'], /auth != null/);
    assert.match(rules[path]['.read'], /approved/);
    assert.match(rules[path]['.read'], /admin/);
  }
});

test('members can only write their own location, telemetry and check-in records', () => {
  for (const path of ['locations', 'telemetry', 'checkins']) {
    assert.match(rules[path].$uid['.write'], /auth.uid === \$uid/);
    assert.match(rules[path].$uid['.write'], /approved/);
  }
});

test('admin-only paths remain protected', () => {
  assert.match(rules.approved.$uid['.write'], /admin/);
  assert.match(rules.rejected.$uid['.write'], /admin/);
  assert.match(rules.safeZones.$zoneId['.write'], /admin/);
});

test('unrecognized child fields are rejected on sensitive records', () => {
  for (const path of ['pending', 'locations', 'telemetry', 'checkins', 'safeZones']) {
    const node = path === 'safeZones' ? rules[path].$zoneId : path === 'pending' ? rules[path].$uid : rules[path].$uid;
    assert.equal(node.$other['.validate'], false, path + ' must reject unknown fields');
  }
  assert.equal(rules.pushTokens.$uid.$tokenId.$other['.validate'], false);
});

test('location, telemetry and safe-zone numeric constraints are present', () => {
  assert.match(rules.locations.$uid.lat['.validate'], /-90/);
  assert.match(rules.locations.$uid.lng['.validate'], /-180/);
  assert.match(rules.telemetry.$uid.batteryLevel['.validate'], /100/);
  assert.match(rules.safeZones.$zoneId.radius['.validate'], /5000/);
});
