import { db } from './firebase.js';
import { getUserId, getUserName } from './session.js';
import { updateMyPosition } from './map.js';

const MAX_PUBLISH_ACCURACY_METERS = 5000;
const STALE_AFTER_MS = 90 * 1000;
const STATUS_REFRESH_MS = 15 * 1000;

let lastLat = null;
let lastLng = null;
let lastGoodFixAt = null;
let sharingStartedAt = null;
let watchId = null;
let heartbeatId = null;
let freshnessIntervalId = null;
const positionListeners = [];

function setStatus(message) {
  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.textContent = message;
}

export function getLastPosition() {
  return lastLat === null ? null : { lat: lastLat, lng: lastLng };
}

export function onPosition(callback) {
  if (typeof callback === 'function') positionListeners.push(callback);
}

function handleOffline() {
  setStatus('Internet disconnected. Your latest GPS fix cannot sync until connection returns.');
}

function handleOnline() {
  setStatus('Internet restored. Waiting for the next GPS update to sync.');
}

function checkLocationFreshness() {
  if (!navigator.onLine) return;

  const referenceTime = lastGoodFixAt || sharingStartedAt;
  if (!referenceTime || Date.now() - referenceTime < STALE_AFTER_MS) return;

  if (lastGoodFixAt) {
    const seconds = Math.floor((Date.now() - lastGoodFixAt) / 1000);
    setStatus('GPS location is stale. Last reliable fix was ' + seconds +
      ' seconds ago; waiting for a fresh GPS reading.');
  } else {
    setStatus('Still waiting for the first reliable GPS fix. Check location permission and GPS settings.');
  }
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
  if (freshnessIntervalId !== null) {
    clearInterval(freshnessIntervalId);
    freshnessIntervalId = null;
  }
  window.removeEventListener('offline', handleOffline);
  window.removeEventListener('online', handleOnline);
}

export function startLocationSharing() {
  if (!navigator.geolocation) {
    setStatus('Location is not supported by this browser.');
    return;
  }

  if (watchId !== null || heartbeatId !== null || freshnessIntervalId !== null) {
    stopLocationSharing();
  }

  lastGoodFixAt = null;
  sharingStartedAt = Date.now();
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);

  if (!navigator.onLine) handleOffline();

  watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const { latitude: lat, longitude: lng, accuracy } = position.coords;

      if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
          lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        setStatus('The device returned invalid location coordinates. Waiting for another GPS reading.');
        return;
      }

      if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > MAX_PUBLISH_ACCURACY_METERS) {
        const shownAccuracy = Number.isFinite(accuracy) ? Math.round(accuracy) : 'unknown';
        setStatus('GPS accuracy is too low (±' + shownAccuracy +
          ' m). Waiting for a more reliable location before sharing.');
        return;
      }

      lastGoodFixAt = Date.now();
      setStatus('Live GPS fix · accuracy about ' + Math.round(accuracy) + ' m');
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
        setStatus('GPS fix found, but it could not sync to the family. Check your connection.');
      }

      positionListeners.forEach((callback) => {
        try { callback(lat, lng); }
        catch (error) { console.error('Location listener failed:', error); }
      });
    },
    (error) => {
      const messages = {
        1: 'Location permission was denied. Allow location access in browser settings.',
        2: 'GPS is temporarily unavailable. Waiting for another location reading.',
        3: 'GPS request timed out. Waiting for another location reading.'
      };

      setStatus(messages[error.code] || 'Location error: ' + error.message);
      console.error('Geolocation error:', error);

      // A denied permission will not recover until the user changes browser settings.
      // Keep the watch alive for temporary unavailable/timeout errors.
      if (error.code === 1 && watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 }
  );

  freshnessIntervalId = setInterval(checkLocationFreshness, STATUS_REFRESH_MS);

  heartbeatId = setInterval(async () => {
    if (lastLat === null || lastLng === null || !navigator.onLine) return;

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
    setStatus('Cannot read family locations. Check access and connection.');
  };

  locationsRef.on('value', listener, onError);
  return () => locationsRef.off('value', listener);
}
