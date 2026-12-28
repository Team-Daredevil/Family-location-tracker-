import { db } from './firebase.js';
import { getUserId, getUserName } from './session.js';
import { updateMyPosition } from './map.js';

const MAX_PUBLISH_ACCURACY_METERS = 5000;
const STALE_AFTER_MS = 90 * 1000;
const STATUS_REFRESH_MS = 15000;
let lastLat = null;
let lastLng = null;
let lastGoodFixAt = null;
let sharingStartedAt = null;
let watchId = null;
let heartbeatId = null;
let freshnessIntervalId = null;
const positionListeners = [];

function setStatus(message) {
  const status = document.getElementById('status-text');
  if (status) status.textContent = message;
}

export function getLastPosition() {
  return lastLat === null ? null : { lat: lastLat, lng: lastLng };
}

export function onPosition(callback) {
  if (typeof callback === 'function') positionListeners.push(callback);
}

function handleOffline() { setStatus('Offline · latest GPS fix will sync when connected'); }
function handleOnline() { setStatus('Online · waiting for a fresh GPS reading'); }

function checkLocationFreshness() {
  if (!navigator.onLine) return;
  const referenceTime = lastGoodFixAt || sharingStartedAt;
  if (!referenceTime || Date.now() - referenceTime < STALE_AFTER_MS) return;
  setStatus(lastGoodFixAt ? 'GPS location is stale · waiting for a fresh fix' : 'Waiting for GPS · check location permission');
}

export function stopLocationSharing() {
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  if (heartbeatId !== null) { clearInterval(heartbeatId); heartbeatId = null; }
  if (freshnessIntervalId !== null) { clearInterval(freshnessIntervalId); freshnessIntervalId = null; }
  window.removeEventListener('offline', handleOffline);
  window.removeEventListener('online', handleOnline);
}

export function startLocationSharing() {
  if (!navigator.geolocation) { setStatus('Location is not supported on this browser'); return; }
  stopLocationSharing();
  lastGoodFixAt = null;
  sharingStartedAt = Date.now();
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);
  if (!navigator.onLine) handleOffline();

  watchId = navigator.geolocation.watchPosition(async (position) => {
    const { latitude: lat, longitude: lng, accuracy, speed } = position.coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > MAX_PUBLISH_ACCURACY_METERS) {
      setStatus('GPS accuracy is weak · waiting for a better fix');
      return;
    }
    lastGoodFixAt = Date.now();
    lastLat = lat;
    lastLng = lng;
    const speedMps = Number.isFinite(speed) && speed >= 0 ? speed : 0;
    const movement = speedMps >= 8.3 ? 'Driving' : speedMps >= 0.7 ? 'Walking' : 'Stationary';
    setStatus('Live GPS · ±' + Math.round(accuracy) + ' m');
    updateMyPosition(lat, lng, accuracy, getUserName());

    try {
      await db.ref('locations/' + getUserId()).update({
        name: getUserName(), lat, lng, accuracy,
        timestamp: firebase.database.ServerValue.TIMESTAMP,
        locationTimestamp: firebase.database.ServerValue.TIMESTAMP
      });
      await db.ref('telemetry/' + getUserId()).update({
        accuracy, speed: speedMps, movement,
        updatedAt: firebase.database.ServerValue.TIMESTAMP
      });
    } catch (error) {
      console.error('Location sync failed:', error);
      setStatus('GPS available · sync failed, check connection');
    }
    positionListeners.forEach((callback) => {
      try { callback(lat, lng, accuracy, speedMps); } catch (error) { console.error('Position listener failed:', error); }
    });
  }, (error) => {
    const messages = {
      1: 'Location permission denied · allow access in browser settings',
      2: 'GPS temporarily unavailable · retrying',
      3: 'GPS timed out · retrying'
    };
    setStatus(messages[error.code] || 'Location unavailable');
    if (error.code === 1 && watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 });

  freshnessIntervalId = setInterval(checkLocationFreshness, STATUS_REFRESH_MS);
  heartbeatId = setInterval(async () => {
    if (!navigator.onLine) return;
    try { await db.ref('locations/' + getUserId()).update({ timestamp: firebase.database.ServerValue.TIMESTAMP }); }
    catch (error) { console.error('Location heartbeat failed:', error); }
  }, 30000);
}

export function listenToFamily(callback) {
  const ref = db.ref('locations');
  const listener = (snapshot) => callback(snapshot.val() || {});
  const onError = (error) => { console.error('Family listener failed:', error); setStatus('Family data unavailable · check access'); };
  ref.on('value', listener, onError);
  return () => ref.off('value', listener);
}