import { auth, db } from './firebase.js';
import { getUserName, setUserName } from './session.js';
import { focusOn, recenterOnFamily } from './map.js';
import { enablePushNotifications } from './push.js';
import { formatTelemetry } from './utils/safety.js';

const sidebar = document.getElementById('sidebar');
const sidebarList = document.getElementById('sidebar-list');
const toggleBtn = document.getElementById('sidebar-toggle');
const closeBtn = document.getElementById('sidebar-close');
const editNameBtn = document.getElementById('edit-name-btn');
const notificationBtn = document.getElementById('notification-enable-btn');
const telemetry = document.getElementById('device-telemetry');
let pushEnabled = false;
let battery = null;
let latestTelemetry = { accuracy: null, speed: null };
let ownCoordinates = null;
let lastGeocodeAt = 0;
let telemetryRef = null;
let telemetryListener = null;
let batteryListeners = null;

function timeAgo(timestamp) {
  if (!timestamp) return 'never';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago';
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago';
  return Math.floor(seconds / 86400) + 'd ago';
}
function setSidebarOpen(open) {
  sidebar.classList.toggle('hidden', !open);
  toggleBtn.setAttribute('aria-expanded', String(open));
  if (open) recenterOnFamily();
}
function updateTelemetry() {
  const formatted = formatTelemetry({
    batteryLevel: battery ? battery.level * 100 : null,
    charging: battery ? battery.charging : false,
    speed: latestTelemetry.speed,
    accuracy: latestTelemetry.accuracy
  });
  telemetry.querySelector('[data-battery]').textContent = formatted.battery;
  telemetry.querySelector('[data-movement]').textContent = formatted.movement;
  telemetry.querySelector('[data-accuracy]').textContent = formatted.accuracy;
}
async function saveBattery() {
  const user = auth.currentUser;
  if (!user || !battery || !navigator.onLine) return;
  try {
    await db.ref('telemetry/' + user.uid).update({
      batteryLevel: Math.round(battery.level * 100),
      charging: battery.charging,
      updatedAt: firebase.database.ServerValue.TIMESTAMP
    });
  } catch (error) { console.warn('Battery telemetry could not sync:', error); }
}
async function initBattery() {
  if (!navigator.getBattery) { updateTelemetry(); return; }
  try {
    battery = await navigator.getBattery();
    if (batteryListeners) {
      battery.removeEventListener('levelchange', batteryListeners.update);
      battery.removeEventListener('chargingchange', batteryListeners.update);
    }
    const update = () => { updateTelemetry(); saveBattery(); };
    batteryListeners = { update };
    battery.addEventListener('levelchange', update);
    battery.addEventListener('chargingchange', update);
    await saveBattery();
  } catch (error) { console.warn('Battery status unavailable:', error); }
  updateTelemetry();
}
async function reverseGeocode(lat, lng) {
  const area = telemetry.querySelector('[data-area]');
  if (!area || Date.now() - lastGeocodeAt < 60000) return;
  lastGeocodeAt = Date.now();
  try {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lng);
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Geocoding unavailable');
    const data = await response.json();
    const address = data.address || {};
    area.textContent = address.suburb || address.neighbourhood || address.village || address.town || address.city || address.county || 'Area unavailable';
  } catch (error) { area.textContent = 'Area unavailable'; }
}
export function updateOwnTelemetry(lat, lng, accuracy, speed) {
  latestTelemetry = { accuracy, speed };
  const moved = !ownCoordinates || Math.abs(ownCoordinates.lat - lat) > 0.001 || Math.abs(ownCoordinates.lng - lng) > 0.001;
  ownCoordinates = { lat, lng };
  updateTelemetry();
  if (moved) {
    const area = telemetry.querySelector('[data-area]');
    if (area) area.textContent = 'Resolving area…';
    reverseGeocode(lat, lng);
  }
}
function updateNotificationButton() {
  if (!('Notification' in window)) { notificationBtn.textContent = 'Notifications not supported'; notificationBtn.disabled = true; }
  else if (Notification.permission === 'denied') { notificationBtn.textContent = 'Allow notifications in browser settings'; notificationBtn.disabled = true; }
  else if (pushEnabled) { notificationBtn.textContent = 'SOS notifications enabled'; notificationBtn.disabled = true; }
  else { notificationBtn.textContent = 'Enable SOS notifications'; notificationBtn.disabled = false; }
}
async function toggleWakeLock() {
  const button = document.getElementById('wake-lock-btn');
  if (window.__familyWakeLock) {
    await window.__familyWakeLock.release();
    window.__familyWakeLock = null;
    button.textContent = 'Keep awake';
    button.setAttribute('aria-pressed', 'false');
    return;
  }
  if (!('wakeLock' in navigator)) { button.textContent = 'Not supported'; return; }
  try {
    const lock = await navigator.wakeLock.request('screen');
    window.__familyWakeLock = lock;
    button.textContent = 'Screen awake ✓';
    button.setAttribute('aria-pressed', 'true');
    lock.addEventListener('release', () => {
      window.__familyWakeLock = null;
      button.textContent = 'Keep awake';
      button.setAttribute('aria-pressed', 'false');
    });
  } catch (error) { button.textContent = 'Wake lock unavailable'; }
}
export function initSidebar() {
  toggleBtn.addEventListener('click', () => setSidebarOpen(sidebar.classList.contains('hidden')));
  closeBtn.addEventListener('click', () => setSidebarOpen(false));
  editNameBtn.addEventListener('click', editMyName);
  document.getElementById('wake-lock-btn').addEventListener('click', toggleWakeLock);
  updateNotificationButton();
  initBattery();
  if (telemetryRef && telemetryListener) telemetryRef.off('value', telemetryListener);
  telemetryRef = db.ref('telemetry');
  telemetryListener = (snapshot) => {
    window.__familyTelemetry = snapshot.val() || {};
    updateSidebar(window.__familyLocations || {}, auth.currentUser?.uid, window.__familyTelemetry);
  };
  telemetryRef.on('value', telemetryListener, (error) => console.warn('Family telemetry unavailable:', error));
  notificationBtn.addEventListener('click', async () => {
    notificationBtn.disabled = true;
    notificationBtn.textContent = 'Enabling notifications…';
    try { await enablePushNotifications(); pushEnabled = true; }
    catch (error) { alert(error.message || 'Could not enable SOS notifications.'); }
    finally { updateNotificationButton(); }
  });
  document.getElementById('sidebar-logout-btn').addEventListener('click', async () => {
    if (!confirm('Log out of Family Tracker?')) return;
    try { await auth.signOut(); } catch (error) { console.error(error); alert('Could not log out.'); }
  });
}
async function editMyName() {
  const input = prompt('Enter your display name:', getUserName());
  if (input === null) return;
  const name = input.trim();
  if (!name || name.length > 40) { alert('Enter a name between 1 and 40 characters.'); return; }
  const user = auth.currentUser;
  if (!user) return;
  try {
    await user.updateProfile({ displayName: name });
    await db.ref('locations/' + user.uid).update({ name });
    setUserName(name);
    updateSidebar(window.__familyLocations || {}, user.uid, window.__familyTelemetry || {});
  } catch (error) { console.error(error); alert('Could not save your name.'); }
}
export function updateSidebar(allLocations, myId, allTelemetry = window.__familyTelemetry || {}) {
  window.__familyLocations = allLocations || {};
  window.__familyTelemetry = allTelemetry || {};
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  sidebarList.replaceChildren();
  document.getElementById('member-count').textContent = String(Object.keys(locations).length);
  Object.entries(locations).forEach(([id, person]) => {
    if (!person || typeof person !== 'object') return;
    const device = allTelemetry && allTelemetry[id] ? allTelemetry[id] : {};
    const item = document.createElement('li');
    const name = document.createElement('span');
    const lastSeen = document.createElement('span');
    const status = document.createElement('span');
    name.className = 'person-name';
    name.textContent = (typeof person.name === 'string' ? person.name : 'Family member') + (id === myId ? ' · you' : '');
    lastSeen.className = 'last-seen';
    lastSeen.textContent = 'Last seen ' + timeAgo(person.locationTimestamp || person.timestamp);
    status.className = 'member-status';
    status.textContent = person.sos ? 'SOS ACTIVE' : (Date.now() - Number(person.timestamp || 0) < 90000 ? 'Active' : 'Offline / idle');
    item.append(name, lastSeen, status);
    if (id === myId) item.dataset.own = 'true';
    if (person.sos) item.classList.add('sos');
    if (Number.isFinite(device.batteryLevel)) {
      const batteryLabel = document.createElement('span');
      batteryLabel.className = 'location-age';
      batteryLabel.textContent = 'Battery ' + Math.round(device.batteryLevel) + '%' + (device.charging ? ' · charging' : '');
      item.appendChild(batteryLabel);
    }
    if (typeof device.movement === 'string') {
      const movementLabel = document.createElement('span');
      movementLabel.className = 'location-age';
      movementLabel.textContent = device.movement + (Number.isFinite(device.speed) ? ' · ' + (device.speed * 3.6).toFixed(1) + ' km/h' : '');
      item.appendChild(movementLabel);
    }
    if (Number.isFinite(person.accuracy)) {
      const accuracy = document.createElement('span');
      accuracy.className = 'location-age';
      accuracy.textContent = 'GPS accuracy ±' + Math.round(person.accuracy) + ' m';
      item.appendChild(accuracy);
    }
    if (Number.isFinite(person.lat) && Number.isFinite(person.lng)) {
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      const select = () => { focusOn(person.lat, person.lng); setSidebarOpen(false); };
      item.addEventListener('click', select);
      item.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); } });
    } else item.classList.add('no-location');
    sidebarList.appendChild(item);
  });
  updateTelemetry();
}
