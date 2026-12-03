import { isStale } from './utils/time.js';

let map = null;
let myMarker = null;
let accuracyCircle = null;
const otherMarkers = {};

export function initMap() {
  map = L.map('map').setView([9.0820, 8.6753], 6);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
    maxNativeZoom: 17
  }).addTo(map);
}

export function updateMyPosition(lat, lng, accuracy) {
  if (!myMarker) {
    myMarker = L.marker([lat, lng]).addTo(map);
    accuracyCircle = L.circle([lat, lng], { radius: accuracy, color: '#3388ff', fillOpacity: 0.1 }).addTo(map);
    map.setView([lat, lng], 16);
  } else {
    myMarker.setLatLng([lat, lng]);
    accuracyCircle.setLatLng([lat, lng]);
    accuracyCircle.setRadius(accuracy);
  }
}

export function focusOn(lat, lng) {
  if (map) map.setView([lat, lng], 16);
}

function buildIconElement(person, isSos, stale) {
  const label = document.createElement('div');
  label.style.cssText = 'color:white;padding:3px 10px;border-radius:10px;font-size:12px;white-space:nowrap;font-weight:bold;';
  const name = typeof person.name === 'string' ? person.name : 'Unknown';

  if (isSos) {
    label.className = 'sos-marker-label';
    label.textContent = 'SOS · ' + name;
    label.style.background = '#a61b1b';
  } else if (stale) {
    label.textContent = 'Location stale · ' + name;
    label.style.background = '#7f8c8d';
    label.style.opacity = '0.8';
  } else {
    label.textContent = name;
    label.style.background = '#236b9b';
  }
  return label;
}

export function updateOtherMarkers(allLocations, myId) {
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  const validIds = new Set();

  Object.entries(locations).forEach(([id, person]) => {
    if (id === myId || !person || typeof person !== 'object') return;
    const validCoordinates = Number.isFinite(person.lat) && Number.isFinite(person.lng) &&
      person.lat >= -90 && person.lat <= 90 && person.lng >= -180 && person.lng <= 180;
    if (!validCoordinates) return;
    validIds.add(id);

    const locationTime = person.locationTimestamp || person.timestamp;
    const icon = L.divIcon({
      className: 'other-user-icon',
      html: buildIconElement(person, person.sos === true, isStale(locationTime)),
      iconSize: null
    });

    if (otherMarkers[id]) {
      otherMarkers[id].setLatLng([person.lat, person.lng]);
      otherMarkers[id].setIcon(icon);
    } else {
      otherMarkers[id] = L.marker([person.lat, person.lng], { icon }).addTo(map);
    }
  });

  Object.keys(otherMarkers).forEach((id) => {
    if (!validIds.has(id)) {
      map.removeLayer(otherMarkers[id]);
      delete otherMarkers[id];
    }
  });
}
