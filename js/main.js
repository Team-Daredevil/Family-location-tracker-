import { requireApproval } from './auth.js';
import { setSession } from './session.js';
import { initMap, updateOtherMarkers } from './map.js';
import { startLocationSharing, listenToFamily } from './location.js';
import { initSidebar, updateSidebar } from './sidebar.js';
import { initAdmin } from './admin.js';
import { initSos, updateSos } from './sos.js';

async function start() {
  try {
    const user = await requireApproval();
    setSession(user);

    initMap();
    initSidebar();
    initSos(user);
    startLocationSharing();
    initAdmin(user).catch((error) => {
      console.error('Administrator panel could not initialize:', error);
    });

    listenToFamily((allLocations) => {
      updateOtherMarkers(allLocations, user.uid);
      updateSidebar(allLocations, user.uid);
      updateSos(allLocations, user.uid);
    });
  } catch (error) {
    console.error('Tracker startup failed:', error);
    const status = document.getElementById('status');
    if (status) status.textContent = 'The tracker could not start. Reload and try again.';
  }
}

start();
