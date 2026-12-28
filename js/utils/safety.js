// Pure safety-domain helpers. Kept separate so edge cases can be tested without Firebase or DOM.
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const values = [lat1, lng1, lat2, lng2];
  if (!values.every(Number.isFinite) || Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || Math.abs(lng1) > 180 || Math.abs(lng2) > 180) return NaN;
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export function geofenceTransition(previousInside, distance, radius) {
  if (!Number.isFinite(distance) || !Number.isFinite(radius) || radius <= 0) return 'invalid';
  const inside = distance <= radius;
  if (previousInside === undefined || previousInside === null) return inside ? 'initial-inside' : 'initial-outside';
  if (previousInside === inside) return 'unchanged';
  return inside ? 'entered' : 'exited';
}
export function getSosHoldState(elapsedMs, requiredMs = 2000, cancelled = false) {
  if (cancelled) return 'cancelled';
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || !Number.isFinite(requiredMs) || requiredMs <= 0) return 'holding';
  return elapsedMs >= requiredMs ? 'triggered' : 'holding';
}
export function formatTelemetry({ batteryLevel, charging, speed, accuracy } = {}) {
  const battery = Number.isFinite(batteryLevel) && batteryLevel >= 0 && batteryLevel <= 100 ? Math.round(batteryLevel) + '%' + (charging === true ? ' · charging' : '') : 'Not supported';
  const movement = Number.isFinite(speed) && speed >= 0 ? speed >= 8.3 ? 'Driving' : speed >= 0.7 ? 'Walking' : 'Stationary' : 'Waiting for GPS';
  const gpsAccuracy = Number.isFinite(accuracy) && accuracy >= 0 ? '±' + Math.round(accuracy) + ' m' : '—';
  return { battery, movement, accuracy: gpsAccuracy };
}
