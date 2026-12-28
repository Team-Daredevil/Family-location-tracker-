import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceMeters, geofenceTransition, getSosHoldState, formatTelemetry } from '../js/utils/safety.js';

test('geofence distance handles identical, nearby and invalid coordinates', () => {
  assert.equal(distanceMeters(0, 0, 0, 0), 0);
  assert.ok(distanceMeters(0, 0, 0, 0.001) > 110 && distanceMeters(0, 0, 0, 0.001) < 112);
  assert.ok(Number.isNaN(distanceMeters(91, 0, 0, 0)));
  assert.ok(Number.isNaN(distanceMeters(0, NaN, 0, 0)));
});

test('geofence transitions distinguish initial state, entry, exit and no change', () => {
  assert.equal(geofenceTransition(undefined, 40, 50), 'initial-inside');
  assert.equal(geofenceTransition(undefined, 80, 50), 'initial-outside');
  assert.equal(geofenceTransition(false, 50, 50), 'entered');
  assert.equal(geofenceTransition(true, 50.01, 50), 'exited');
  assert.equal(geofenceTransition(true, 20, 50), 'unchanged');
  assert.equal(geofenceTransition(false, NaN, 50), 'invalid');
});

test('SOS hold requires the full duration and supports cancellation', () => {
  assert.equal(getSosHoldState(0), 'holding');
  assert.equal(getSosHoldState(1999), 'holding');
  assert.equal(getSosHoldState(2000), 'triggered');
  assert.equal(getSosHoldState(2500, 2000, true), 'cancelled');
  assert.equal(getSosHoldState(-1), 'holding');
});

test('telemetry formatting handles normal and missing device values', () => {
  assert.deepEqual(formatTelemetry({ batteryLevel: 82.6, charging: true, speed: 9, accuracy: 12.4 }), {
    battery: '83% · charging', movement: 'Driving', accuracy: '±12 m'
  });
  assert.deepEqual(formatTelemetry({ batteryLevel: 0, charging: false, speed: 0.7, accuracy: 0 }), {
    battery: '0%', movement: 'Walking', accuracy: '±0 m'
  });
  assert.deepEqual(formatTelemetry({ batteryLevel: 140, speed: null, accuracy: -1 }), {
    battery: 'Not supported', movement: 'Waiting for GPS', accuracy: '—'
  });
});

test('telemetry movement thresholds are stable', () => {
  assert.equal(formatTelemetry({ speed: 0.69 }).movement, 'Stationary');
  assert.equal(formatTelemetry({ speed: 0.7 }).movement, 'Walking');
  assert.equal(formatTelemetry({ speed: 8.29 }).movement, 'Walking');
  assert.equal(formatTelemetry({ speed: 8.3 }).movement, 'Driving');
});
