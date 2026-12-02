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
  map.setView([lat, lng], 16);
}

// Use a DOM node and textContent; never inject a database name as HTML.
function buildIconElement(person, isSos, stale) {
  const label = document.createElement('div');
  label.style.cssText = 'color:white;padding:3px 10px;border-radius:10px;font-size:12px;white-space:nowrap;font-weight:bold;';
  const name = typeof person.name === 'string' ? person.name : 'Unknown';

  if (isSos) {
    label.style.background = '#c0392b';
    label.textContent = '🆘 ' + name;
  } else if (stale) {
    label.style.background = '#95a5a6';
    label.style.opacity = '0.7';
    label.textContent = '⚠️ ' + name;
  } else {
    label.style.background = '#e74c3c';
    label.textContent = name;
  }
  return label;
}

export function updateOtherMarkers(allLocations, myId) {
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};

  Object.keys(locations).forEach((id) => {
    if (id === myId) return;
    const person = locations[id];
    if (!person || typeof person.lat !== 'number' || typeof person.lng !== 'number') return;
    if (!Number.isFinite(person.lat) || !Number.isFinite(person.lng) ||
        person.lat < -90 || person.lat > 90 || person.lng < -180 || person.lng > 180) return;

    const icon = L.divIcon({
      className: 'other-user-icon',
      html: buildIconElement(person, !!person.sos, isStale(person.timestamp)),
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
    if (!locations[id]) {
      map.removeLayer(otherMarkers[id]);
      delete otherMarkers[id];
    }
  });
}
