import { db } from './firebase.js';
import { getLastPosition } from './location.js';
import { getUserName } from './session.js';
import { renderSafeZones } from './map.js';
import { distanceMeters, geofenceTransition } from './utils/safety.js';

const toast = document.getElementById('toast');
const checkinButton = document.getElementById('checkin-btn');
const createZoneButton = document.getElementById('zone-create-btn');
const zoneNameInput = document.getElementById('zone-name');
const zoneRadiusInput = document.getElementById('zone-radius');
let uid = null;
let isAdmin = false;
let zones = {};
let previousInside = new Map();
let previousCheckins = new Map();
let checkinsInitialized = false;
let listeners = [];
let started = false;
let toastTimer = null;

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 4500);
}
async function createZone() {
  const position = getLastPosition();
  const name = zoneNameInput.value.trim();
  const radius = Number(zoneRadiusInput.value);
  if (!isAdmin) return;
  if (!navigator.onLine) { showToast('You are offline. A safe zone cannot be saved yet.'); return; }
  if (!position) { showToast('Wait for a GPS fix before creating a zone.'); return; }
  if (!name || name.length > 40 || !Number.isFinite(radius) || radius < 50 || radius > 5000) { showToast('Enter a name and radius between 50 and 5000 metres.'); return; }
  const id = 'zone_' + Date.now().toString(36);
  createZoneButton.disabled = true;
  try {
    await db.ref('safeZones/' + id).set({ name, lat: position.lat, lng: position.lng, radius, createdBy: uid, createdAt: firebase.database.ServerValue.TIMESTAMP });
    zoneNameInput.value = '';
    showToast(name + ' safe zone created.');
  } catch (error) { console.error(error); showToast('Could not create zone. Check admin permissions or connection.'); }
  finally { createZoneButton.disabled = false; }
}
async function checkIn() {
  if (!uid) return;
  if (!navigator.onLine) { showToast('You are offline. Your check-in was not sent. Reconnect and try again.'); return; }
  const position = getLastPosition();
  checkinButton.disabled = true;
  try {
    await db.ref('checkins/' + uid).set({
      name: getUserName(), status: 'safe',
      lat: position ? position.lat : null,
      lng: position ? position.lng : null,
      checkedInAt: firebase.database.ServerValue.TIMESTAMP
    });
    showToast('Your safe check-in was shared with approved family members.');
  } catch (error) { console.error(error); showToast('Check-in could not sync. Check your connection and retry.'); }
  finally { checkinButton.disabled = false; }
}
function listen(path, callback) {
  const ref = db.ref(path);
  const listener = callback;
  ref.on('value', listener, (error) => console.error(path + ' listener failed:', error));
  listeners.push({ ref, listener });
}
export function initSafety(user, admin) {
  uid = user.uid;
  isAdmin = admin === true;
  checkinButton.addEventListener('click', checkIn);
  if (isAdmin) createZoneButton.addEventListener('click', createZone);
  else createZoneButton.classList.add('hidden');
  return {
    start() {
      if (started) return;
      started = true;
      listen('safeZones', (snapshot) => { zones = snapshot.val() || {}; renderSafeZones(zones); renderZoneList(); });
      listen('checkins', (snapshot) => {
        const all = snapshot.val() || {};
        Object.entries(all).forEach(([memberId, record]) => {
          if (!record || !record.checkedInAt) return;
          const previous = previousCheckins.get(memberId);
          if (!checkinsInitialized) {
            previousCheckins.set(memberId, record.checkedInAt);
            return;
          }
          if (memberId !== uid && (previous === undefined || record.checkedInAt > previous)) showToast((record.name || 'A family member') + ' checked in safely.');
          previousCheckins.set(memberId, record.checkedInAt);
        });
        checkinsInitialized = true;
      });
    },
    stop() {
      listeners.forEach(({ ref, listener }) => ref.off('value', listener));
      listeners = [];
      started = false;
      previousInside.clear();
      previousCheckins.clear();
      checkinsInitialized = false;
      checkinButton.removeEventListener('click', checkIn);
      createZoneButton.removeEventListener('click', createZone);
      clearTimeout(toastTimer);
    },
    checkPosition(lat, lng) {
      Object.entries(zones).forEach(([zoneId, zone]) => {
        if (!zone || !Number.isFinite(zone.lat) || !Number.isFinite(zone.lng) || !Number.isFinite(zone.radius)) return;
        const distance = distanceMeters(lat, lng, zone.lat, zone.lng);
        const previous = previousInside.get(zoneId);
        const transition = geofenceTransition(previous, distance, zone.radius);
        if (transition === 'entered' || transition === 'exited') showToast(transition === 'entered' ? 'You entered ' + zone.name + ' safe zone.' : 'You left ' + zone.name + ' safe zone.');
        if (transition !== 'invalid') previousInside.set(zoneId, distance <= zone.radius);
      });
    }
  };
}
function renderZoneList() {
  const list = document.getElementById('zone-list');
  list.replaceChildren();
  Object.entries(zones).forEach(([id, zone]) => {
    if (!zone) return;
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = zone.name + ' · ' + zone.radius + ' m';
    item.appendChild(name);
    if (isAdmin) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        if (!navigator.onLine) { showToast('You are offline. This safe zone was not removed.'); return; }
        if (!confirm('Remove ' + zone.name + ' safe zone?')) return;
        try { await db.ref('safeZones/' + id).remove(); } catch (error) { showToast('Could not remove safe zone.'); }
      });
      item.appendChild(remove);
    }
    list.appendChild(item);
  });
}
