import { db } from './firebase.js';
import { getUserName } from './session.js';
import { getLastPosition } from './location.js';

const button = document.getElementById('sos-btn');
const banner = document.getElementById('sos-alert');
let currentUid = null;
let ownAlertActive = false;
let previousActive = new Set();

export function initSos(user) {
  currentUid = user.uid;
  button.addEventListener('click', toggleOwnAlert);
}

async function toggleOwnAlert() {
  if (!currentUid) return;
  const nextState = !ownAlertActive;
  if (!nextState && !confirm('Cancel your active SOS alert?')) return;

  button.disabled = true;
  button.textContent = nextState ? 'Sending SOS…' : 'Cancelling…';
  try {
    const changes = {
      name: getUserName(),
      sos: nextState,
      sosAt: nextState ? firebase.database.ServerValue.TIMESTAMP : null
    };
    const position = getLastPosition();
    if (position) {
      changes.lat = position.lat;
      changes.lng = position.lng;
    }
    await db.ref('locations/' + currentUid).update(changes);
    ownAlertActive = nextState;
    renderOwnButton();
  } catch (error) {
    console.error('SOS update failed:', error);
    alert('The SOS status could not be sent. Check your internet connection.');
    renderOwnButton();
  } finally {
    button.disabled = false;
  }
}

function renderOwnButton() {
  button.classList.toggle('active', ownAlertActive);
  button.setAttribute('aria-pressed', String(ownAlertActive));
  button.textContent = ownAlertActive ? 'Cancel SOS' : 'SOS';
}

export function updateSos(allLocations, myId) {
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  const active = Object.entries(locations).filter(([uid, person]) =>
    uid !== myId && person && person.sos === true
  );

  ownAlertActive = !!(locations[myId] && locations[myId].sos === true);
  renderOwnButton();

  if (!active.length) {
    banner.classList.add('hidden');
    banner.textContent = '';
  } else {
    const names = active.map(([, person]) =>
      typeof person.name === 'string' && person.name.trim() ? person.name : 'A family member'
    );
    banner.textContent = 'SOS ACTIVE: ' + names.join(', ') +
      ' needs help. Open Family and select their name to view their last shared location.';
    banner.classList.remove('hidden');
  }

  const nowActive = new Set(active.map(([uid]) => uid));
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
    nowActive.forEach((uid) => {
      if (!previousActive.has(uid)) {
        const person = locations[uid];
        const name = person && typeof person.name === 'string' ? person.name : 'A family member';
        try {
          new Notification('Family Tracker SOS', {
            body: name + ' has requested help.',
            tag: 'family-sos-' + uid
          });
        } catch (error) {
          console.error('Could not display SOS notification:', error);
        }
      }
    });
  }
  previousActive = nowActive;
}
