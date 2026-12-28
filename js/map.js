import { isStale } from './utils/time.js';

let map = null;
let myMarker = null;
let accuracyCircle = null;
let lightTiles = null;
let darkTiles = null;
let currentTheme = 'light';
const otherMarkers = {};
const zoneLayers = {};

const tileOptions = { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors &copy; CARTO' };

export function initMap() {
  if (map) return map;
  map = L.map('map', { zoomControl: false, preferCanvas: true }).setView([9.082, 8.6753], 6);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  lightTiles = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { ...tileOptions, subdomains: 'abcd' });
  darkTiles = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { ...tileOptions, subdomains: 'abcd' });
  lightTiles.addTo(map);
  window.setTimeout(() => map.invalidateSize(), 120);
  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);
  window.addEventListener('resize', () => map && map.invalidateSize());
  return map;
}

export function toggleTheme() {
  if (!map) return;
  currentTheme = currentTheme === 'light' ? 'dark' : 'light';
  if (currentTheme === 'dark') { map.removeLayer(lightTiles); darkTiles.addTo(map); }
  else { map.removeLayer(darkTiles); lightTiles.addTo(map); }
  document.body.dataset.mapTheme = currentTheme;
  const button = document.getElementById('theme-toggle');
  if (button) { button.textContent = currentTheme === 'light' ? '☾' : '☀'; button.setAttribute('aria-label', currentTheme === 'light' ? 'Switch to dark map' : 'Switch to light map'); }
}

function avatarIcon(person, sos, stale, own = false) {
  const root = document.createElement('div');
  root.className = 'avatar-marker' + (sos ? ' is-sos' : stale ? ' is-idle' : ' is-active') + (own ? ' is-own' : '');
  const initials = document.createElement('span');
  const name = typeof person.name === 'string' ? person.name.trim() : 'Family';
  initials.textContent = name.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'F';
  root.appendChild(initials);
  const label = document.createElement('small');
  label.textContent = sos ? 'SOS' : name;
  root.appendChild(label);
  return L.divIcon({ className: 'family-avatar-icon', html: root, iconSize: [58, 58], iconAnchor: [29, 29] });
}

export function updateMyPosition(lat, lng, accuracy, name = 'You') {
  if (!map) initMap();
  const point = [lat, lng];
  const person = { name };
  if (!myMarker) {
    myMarker = L.marker(point, { icon: avatarIcon(person, false, false, true), zIndexOffset: 500 }).addTo(map);
    accuracyCircle = L.circle(point, { radius: accuracy, color: '#3b82f6', weight: 1, fillColor: '#60a5fa', fillOpacity: 0.12 }).addTo(map);
    map.setView(point, 16, { animate: true });
  } else {
    myMarker.setLatLng(point);
    myMarker.setIcon(avatarIcon(person, false, false, true));
    accuracyCircle.setLatLng(point);
    accuracyCircle.setRadius(accuracy);
  }
}

export function focusOn(lat, lng) {
  if (map) map.setView([lat, lng], 16, { animate: true });
}

export function recenterOnFamily() {
  if (!map) return;
  const points = [];
  if (myMarker) points.push(myMarker.getLatLng());
  Object.values(otherMarkers).forEach((marker) => points.push(marker.getLatLng()));
  if (points.length === 1) map.setView(points[0], 16, { animate: true });
  else if (points.length > 1) map.fitBounds(L.latLngBounds(points).pad(0.25), { maxZoom: 16, animate: true });
}

export function updateOtherMarkers(allLocations, myId) {
  if (!map) initMap();
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  const validIds = new Set();
  Object.entries(locations).forEach(([id, person]) => {
    if (id === myId || !person || typeof person !== 'object') return;
    const valid = Number.isFinite(person.lat) && Number.isFinite(person.lng) && person.lat >= -90 && person.lat <= 90 && person.lng >= -180 && person.lng <= 180;
    if (!valid) return;
    validIds.add(id);
    const stale = isStale(person.locationTimestamp);
    const icon = avatarIcon(person, person.sos === true, stale);
    if (otherMarkers[id]) { otherMarkers[id].setLatLng([person.lat, person.lng]); otherMarkers[id].setIcon(icon); }
    else otherMarkers[id] = L.marker([person.lat, person.lng], { icon }).addTo(map);
  });
  Object.keys(otherMarkers).forEach((id) => {
    if (!validIds.has(id)) { map.removeLayer(otherMarkers[id]); delete otherMarkers[id]; }
  });
}

export function renderSafeZones(zones) {
  if (!map) initMap();
  Object.keys(zoneLayers).forEach((id) => { map.removeLayer(zoneLayers[id]); delete zoneLayers[id]; });
  Object.entries(zones || {}).forEach(([id, zone]) => {
    if (!zone || !Number.isFinite(zone.lat) || !Number.isFinite(zone.lng) || !Number.isFinite(zone.radius)) return;
    zoneLayers[id] = L.circle([zone.lat, zone.lng], { radius: zone.radius, color: '#16a34a', fillColor: '#4ade80', fillOpacity: 0.1, weight: 2 }).addTo(map).bindTooltip(String(zone.name || 'Safe zone'));
  });
}