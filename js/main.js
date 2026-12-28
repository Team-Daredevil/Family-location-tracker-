import { requireApproval } from './auth.js';
import { setSession } from './session.js';
import { initMap, updateOtherMarkers, setSafeZones, focusOn } from './map.js';
import { startLocationSharing, listenToFamily, onPosition } from './location.js';
import { initSidebar, updateSidebar, updateOwnTelemetry } from './sidebar.js';
import { initAdmin } from './admin.js';
import { initSos, updateSos } from './sos.js';
import { initSafety } from './safety.js';

const statusText = document.getElementById('status-text');

async function start() {
  // Render a useful base map before authentication or GPS can delay startup.
  try {
    initMap();
    statusText.textContent = 'Map ready · waiting for secure access';
  } catch (error) {
    console.error('Map initialization failed:', error);
    statusText.textContent = 'Map tiles could not load. Check your connection.';
  }

  try {
    const user = await requireApproval();
    setSession(user);
    initSidebar();
    initSos(user);
    const admin = await initAdmin(user).catch((error) => {
      console.error('Administrator panel could not initialize:', error);
      return false;
    });
    const safety = initSafety(user, admin);
    onPosition((lat, lng, accuracy, speed) => {
      updateOwnTelemetry(lat, lng, accuracy, speed);
      safety.checkPosition(lat, lng);
    });
    startLocationSharing();
    listenToFamily((allLocations) => {
      updateOtherMarkers(allLocations, user.uid);
      updateSidebar(allLocations, user.uid);
      updateSos(allLocations, user.uid);
    });
    safety.start();
    document.getElementById('locate-btn').addEventListener('click', () => {
      const own = document.querySelector('#sidebar-list li[data-own="true"]');
      if (own) own.click();
    });
  } catch (error) {
    console.error('Tracker startup failed:', error);
    statusText.textContent = 'Tracker access could not be verified. Check your connection and reload.';
  }
}

start();