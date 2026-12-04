import { db } from './firebase.js';
import { getUserId, getUserName } from './session.js';
import { updateMyPosition } from './map.js';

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
    statusEl.textContent = 'Geolocation is not supported by this browser.';
    return;
  }
  if (watchId !== null || heartbeatId !== null) stopLocationSharing();

  watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const { latitude: lat, longitude: lng, accuracy } = position.coords;
      statusEl.textContent = `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)} (±${Math.round(accuracy)}m)`;
      updateMyPosition(lat, lng, accuracy);
      lastLat = lat;
      lastLng = lng;
      try {
        await db.ref('locations/' + getUserId()).set({
          name: getUserName(), lat, lng,
          timestamp: firebase.database.ServerValue.TIMESTAMP
        });
      } catch (error) {
        console.error('Could not publish location:', error);
        statusEl.textContent = 'Location found, but could not sync with Firebase.';
      }
      positionListeners.forEach((callback) => {
        try { callback(lat, lng); }
        catch (error) { console.error('Location listener failed:', error); }
      });
    },
    (error) => {
      statusEl.textContent = 'Location error: ' + error.message;
      console.error('Geolocation error:', error);
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 }
  );

  heartbeatId = setInterval(async () => {
    if (lastLat === null || lastLng === null) return;
    try {
      await db.ref('locations/' + getUserId()).update({
        timestamp: firebase.database.ServerValue.TIMESTAMP
      });
    } catch (error) {
      console.error('Location heartbeat failed:', error);
    }
  }, 15000);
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
