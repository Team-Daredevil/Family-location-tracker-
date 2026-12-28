import { db } from './firebase.js';
import { getLastPosition } from './location.js';
import { getUserName } from './session.js';
import { renderSafeZones } from './map.js';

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

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add('hidden'), 4500);
}
function distanceMeters(lat1, lng1, lat2, lng2) {
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
async function createZone() {
  const position = getLastPosition();
  const name = zoneNameInput.value.trim();
  const radius = Number(zoneRadiusInput.value);
  if (!isAdmin) return;
  if (!position) { showToast('Wait for a GPS fix before creating a zone.'); return; }
  if (!name || name.length > 40 || !Number.isFinite(radius) || radius < 50 || radius > 5000) { showToast('Enter a name and radius between 50 and 5000 metres.'); return; }
  const id = 'zone_' + Date.now().toString(36);
  createZoneButton.disabled = true;
  try {
    await db.ref('safeZones/' + id).set({ name, lat: position.lat, lng: position.lng, radius, createdBy: uid, createdAt: firebase.database.ServerValue.TIMESTAMP });
    zoneNameInput.value = '';
    showToast(name + ' safe zone created.');
  } catch (error) { console.error(error); showToast('Could not create zone. Check admin permissions.'); }
  finally { createZoneButton.disabled = false; }
}
async function checkIn() {
  if (!uid) return;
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
  } catch (error) { console.error(error); showToast('Check-in could not sync. Check your connection.'); }
  finally { checkinButton.disabled = false; }
}
export function initSafety(user, admin) {
  uid = user.uid;
  isAdmin = admin === true;
  checkinButton.addEventListener('click', checkIn);
  if (isAdmin) createZoneButton.addEventListener('click', createZone);
  else createZoneButton.classList.add('hidden');
  return {
    start() {
      db.ref('safeZones').on('value', (snapshot) => { zones = snapshot.val() || {}; renderSafeZones(zones); renderZoneList(); }, (error) => console.error('Safe zones listener failed:', error));
      db.ref('checkins').on('value', (snapshot) => {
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
      }, (error) => console.error('Check-in listener failed:', error));
    },
    checkPosition(lat, lng) {
      Object.entries(zones).forEach(([zoneId, zone]) => {
        if (!zone || !Number.isFinite(zone.lat) || !Number.isFinite(zone.lng) || !Number.isFinite(zone.radius)) return;
        const inside = distanceMeters(lat, lng, zone.lat, zone.lng) <= zone.radius;
        const previous = previousInside.get(zoneId);
        if (previous !== undefined && previous !== inside) showToast(inside ? 'You entered ' + zone.name + ' safe zone.' : 'You left ' + zone.name + ' safe zone.');
        previousInside.set(zoneId, inside);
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
        if (!confirm('Remove ' + zone.name + ' safe zone?')) return;
        try { await db.ref('safeZones/' + id).remove(); } catch (error) { showToast('Could not remove safe zone.'); }
      });
      item.appendChild(remove);
    }
    list.appendChild(item);
  });
}