import { auth, db } from './firebase.js';
import { getUserName, setUserName } from './session.js';
import { focusOn } from './map.js';
import { enablePushNotifications } from './push.js';
import { isStale } from './utils/time.js';

const sidebar = document.getElementById('sidebar');
const sidebarList = document.getElementById('sidebar-list');
const toggleBtn = document.getElementById('sidebar-toggle');
const closeBtn = document.getElementById('sidebar-close');
const editNameBtn = document.getElementById('edit-name-btn');
const notificationBtn = document.getElementById('notification-enable-btn');
let pushEnabledThisSession = false;
let freshnessRefreshId = null;

function timeAgo(timestamp) {
  if (!timestamp) return 'unknown';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago';
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago';
  return Math.floor(seconds / 86400) + 'd ago';
}

function setSidebarOpen(open) {
  sidebar.classList.toggle('hidden', !open);
  toggleBtn.setAttribute('aria-expanded', String(open));
}

function updateNotificationButton() {
  if (!('Notification' in window)) {
    notificationBtn.textContent = 'Notifications not supported';
    notificationBtn.disabled = true;
  } else if (Notification.permission === 'denied') {
    notificationBtn.textContent = 'Allow notifications in browser settings';
    notificationBtn.disabled = true;
  } else if (pushEnabledThisSession) {
    notificationBtn.textContent = 'Background SOS alerts enabled';
    notificationBtn.disabled = true;
  } else {
    notificationBtn.textContent = 'Enable background SOS alerts';
    notificationBtn.disabled = false;
  }
}

function refreshMemberStatuses() {
  document.querySelectorAll('#sidebar-list [data-status-kind]').forEach((status) => {
    const timestamp = Number(status.dataset.timestamp);
    const missing = !status.dataset.timestamp || !Number.isFinite(timestamp) || timestamp <= 0;
    const stale = missing || isStale(timestamp);

    if (status.dataset.statusKind === 'app') {
      status.textContent = missing
        ? 'App status: no heartbeat received'
        : stale
          ? 'App status: connection may be offline'
          : 'App status: recently active';
    } else {
      status.textContent = missing
        ? 'Location status: no GPS fix shared'
        : stale
          ? 'Location status: outdated'
          : 'Location status: recent';
    }

    status.dataset.state = missing ? 'unknown' : stale ? 'stale' : 'fresh';
  });
}

export function initSidebar() {
  toggleBtn.addEventListener('click', () => setSidebarOpen(sidebar.classList.contains('hidden')));
  closeBtn.addEventListener('click', () => setSidebarOpen(false));
  editNameBtn.addEventListener('click', editMyName);
  updateNotificationButton();

  if (freshnessRefreshId === null) {
    freshnessRefreshId = setInterval(refreshMemberStatuses, 15000);
  }

  notificationBtn.addEventListener('click', async () => {
    notificationBtn.disabled = true;
    notificationBtn.textContent = 'Setting up background alerts…';

    try {
      await enablePushNotifications();
      pushEnabledThisSession = true;
    } catch (error) {
      console.error('Background SOS notification setup failed:', error);
      alert(error.message || 'Could not enable background SOS notifications.');
    } finally {
      updateNotificationButton();
    }
  });

  document.getElementById('sidebar-logout-btn').addEventListener('click', async () => {
    if (!confirm('Log out of Family Tracker?')) return;
    try {
      await auth.signOut();
    } catch (error) {
      console.error('Logout failed:', error);
      alert('Could not log out. Check your connection and try again.');
    }
  });
}

async function editMyName() {
  const newName = prompt('Enter your display name:', getUserName());
  if (newName === null) return;
  const name = newName.trim();
  if (!name || name.length > 40) {
    alert('Enter a name between 1 and 40 characters.');
    return;
  }

  const user = auth.currentUser;
  if (!user) {
    alert('You are not logged in.');
    return;
  }

  try {
    await user.updateProfile({ displayName: name });
    await db.ref('locations/' + user.uid).update({ name });
    setUserName(name);
  } catch (error) {
    console.error('Name update failed:', error);
    alert('Could not save the name. Check your connection.');
  }
}

export function updateSidebar(allLocations, myId) {
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  sidebarList.replaceChildren();

  Object.entries(locations).forEach(([id, person]) => {
    if (!person || typeof person !== 'object') return;
    const item = document.createElement('li');
    const name = document.createElement('span');
    const activity = document.createElement('span');
    const locationAge = document.createElement('span');
    const appStatus = document.createElement('span');
    const locationStatus = document.createElement('span');

    name.className = 'person-name';
    name.textContent = (typeof person.name === 'string' ? person.name : 'Unknown') +
      (id === myId ? ' (you)' : '');
    activity.className = 'last-seen';
    activity.textContent = 'App heartbeat: ' + timeAgo(person.timestamp);
    locationAge.className = 'location-age';
    locationAge.textContent = 'Last GPS fix: ' + timeAgo(person.locationTimestamp);

    appStatus.className = 'member-status';
    appStatus.dataset.statusKind = 'app';
    appStatus.dataset.timestamp = person.timestamp || '';
    locationStatus.className = 'member-status';
    locationStatus.dataset.statusKind = 'location';
    locationStatus.dataset.timestamp = person.locationTimestamp || '';

    item.append(name, activity, appStatus, locationAge, locationStatus);

    if (Number.isFinite(person.accuracy) && person.accuracy > 0) {
      const accuracy = document.createElement('span');
      accuracy.className = 'location-age';
      accuracy.textContent = 'Accuracy: about ' + Math.round(person.accuracy) + ' m';
      item.appendChild(accuracy);
    }

    if (person.sos === true) {
      item.classList.add('sos');
      const alertTag = document.createElement('span');
      alertTag.className = 'sos-tag';
      alertTag.textContent = 'SOS ACTIVE';
      item.appendChild(alertTag);
    }

    const validCoordinates = Number.isFinite(person.lat) && Number.isFinite(person.lng) &&
      person.lat >= -90 && person.lat <= 90 && person.lng >= -180 && person.lng <= 180;

    if (validCoordinates) {
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      const focusMember = () => {
        focusOn(person.lat, person.lng);
        setSidebarOpen(false);
      };
      item.addEventListener('click', focusMember);
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          focusMember();
        }
      });
    } else {
      item.classList.add('no-location');
    }
    sidebarList.appendChild(item);
  });

  refreshMemberStatuses();
}
