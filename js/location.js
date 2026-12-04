import { db } from './firebase.js';
import { getUserId, getUserName } from './session.js';
import { updateMyPosition } from './map.js';

const MAX_PUBLISH_ACCURACY_METERS = 5000;
let lastLat = null;
let lastLng = null;
let watchId = null;
let heartbeatId = null;
const positionListeners = [];

export function getLastPosition() {
  return lastLat === null ? null : { lat: lastLat, lng: lastLng };
}

export function onPosition(callback) {
  if (typeof callback === 'function') positionListeners.push(callback);
}

export function stopLocationSharing() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  if (heartbeatId !== null) {
    clearInterval(heartbeatId);
    heartbeatId = null;
  }
}

export function startLocationSharing() {
  const statusEl = document.getElementById('status');
  if (!navigator.geolocation) {
    statusEl.textContent = 'Location is not supported by this browser.';
    return;
  }
  if (watchId !== null || heartbeatId !== null) stopLocationSharing();

  watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const { latitude: lat, longitude: lng, accuracy } = position.coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
          lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        statusEl.textContent = 'The device returned invalid location coordinates.';
        return;
      }
      if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > MAX_PUBLISH_ACCURACY_METERS) {
        const shownAccuracy = Number.isFinite(accuracy) ? Math.round(accuracy) : 'unknown';
        statusEl.textContent = 'GPS accuracy is too low (±' + shownAccuracy +
          ' m). Waiting for a more reliable location before sharing.';
        return;
      }

      statusEl.textContent = 'Location accuracy: about ' + Math.round(accuracy) + ' m';
      updateMyPosition(lat, lng, accuracy);
      lastLat = lat;
      lastLng = lng;

      try {
        // update() preserves SOS fields; set() would erase an active alert.
        await db.ref('locations/' + getUserId()).update({
          name: getUserName(),
          lat,
          lng,
          accuracy,
          timestamp: firebase.database.ServerValue.TIMESTAMP,
          locationTimestamp: firebase.database.ServerValue.TIMESTAMP
        });
      } catch (error) {
        console.error('Could not publish location:', error);
        statusEl.textContent = 'Location found, but could not sync to the family.';
      }

      positionListeners.forEach((callback) => {
        try { callback(lat, lng); }
        catch (error) { console.error('Location listener failed:', error); }
      });
    },
    (error) => {
      const messages = {
        1: 'Location permission was denied.',
        2: 'Your current location is unavailable.',
        3: 'Location request timed out. Waiting for another GPS update.'
      };
      statusEl.textContent = messages[error.code] || 'Location error: ' + error.message;
      console.error('Geolocation error:', error);
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 }
  );

  heartbeatId = setInterval(async () => {
    if (lastLat === null || lastLng === null) return;
    try {
      // Heartbeat tracks app connectivity; locationTimestamp tracks the last good GPS fix.
      await db.ref('locations/' + getUserId()).update({
        timestamp: firebase.database.ServerValue.TIMESTAMP
      });
    } catch (error) {
      console.error('Location heartbeat failed:', error);
    }
  }, 30000);
}

export function listenToFamily(callback) {
  const locationsRef = db.ref('locations');
  const listener = (snapshot) => callback(snapshot.val() || {});
  const onError = (error) => {
    console.error('Family location listener failed:', error);
    document.getElementById('status').textContent = 'Cannot read family locations. Check access and connection.';
  };
  locationsRef.on('value', listener, onError);
  return () => locationsRef.off('value', listener);
}
