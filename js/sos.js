import { db } from './firebase.js';
import { getUserName } from './session.js';
import { getLastPosition } from './location.js';
import { getSosHoldState } from './utils/safety.js';

const button = document.getElementById('sos-btn');
const label = document.getElementById('sos-label');
const banner = document.getElementById('sos-alert');
let currentUid = null;
let ownAlertActive = false;
let previousActive = new Set();
let firstSnapshot = true;
let holdTimer = null;
let holdStarted = 0;
let progressTimer = null;
let ignoreNextClick = false;

export function initSos(user) {
  currentUid = user.uid;
  button.addEventListener('pointerdown', startHold);
  ['pointerup', 'pointerleave', 'pointercancel', 'contextmenu'].forEach((eventName) => {
    button.addEventListener(eventName, (event) => { if (eventName === 'contextmenu') event.preventDefault(); cancelHold(); });
  });
  button.addEventListener('click', () => {
    if (ignoreNextClick) { ignoreNextClick = false; return; }
    if (ownAlertActive) cancelOwnAlert();
  });
  renderOwnButton();
}

function startHold(event) {
  if (ownAlertActive || button.disabled || event.button > 0) return;
  event.preventDefault();
  cancelHold();
  holdStarted = Date.now();
  button.classList.add('holding');
  label.textContent = 'KEEP HOLDING · 2s';
  progressTimer = setInterval(() => {
    const elapsed = Date.now() - holdStarted;
    const progress = Math.min(1, elapsed / 2000);
    button.style.setProperty('--hold-progress', String(progress));
    if (getSosHoldState(elapsed) === 'triggered') {
      cancelHold();
      ignoreNextClick = true;
      activateSos();
    }
  }, 40);
  holdTimer = setTimeout(() => {
    cancelHold();
    ignoreNextClick = true;
    activateSos();
  }, 2000);
}

function cancelHold() {
  if (holdTimer) clearTimeout(holdTimer);
  if (progressTimer) clearInterval(progressTimer);
  holdTimer = null;
  progressTimer = null;
  button.classList.remove('holding');
  button.style.setProperty('--hold-progress', '0');
  if (!ownAlertActive) label.textContent = 'HOLD FOR SOS';
}

async function activateSos() {
  if (!currentUid || ownAlertActive) return;
  if (!navigator.onLine) { label.textContent = 'OFFLINE · SOS NOT SENT'; return; }
  button.disabled = true;
  label.textContent = 'SENDING SOS…';
  try {
    const changes = { name: getUserName(), sos: true, sosAt: firebase.database.ServerValue.TIMESTAMP };
    const position = getLastPosition();
    if (position) { changes.lat = position.lat; changes.lng = position.lng; }
    await db.ref('locations/' + currentUid).update(changes);
    ownAlertActive = true;
    renderOwnButton();
  } catch (error) {
    console.error('SOS activation failed:', error);
    label.textContent = 'SOS FAILED · RETRY';
    ignoreNextClick = false;
  } finally { button.disabled = false; }
}

async function cancelOwnAlert() {
  if (!currentUid || !confirm('Cancel your active SOS alert?')) return;
  if (!navigator.onLine) { alert('You are offline. Your SOS remains active until cancellation syncs.'); return; }
  button.disabled = true;
  label.textContent = 'CANCELLING…';
  try {
    await db.ref('locations/' + currentUid).update({ sos: false, sosAt: null });
    ownAlertActive = false;
    renderOwnButton();
  } catch (error) {
    console.error('SOS cancellation failed:', error);
    alert('Could not cancel SOS. Check your connection and retry.');
  } finally { button.disabled = false; }
}

function renderOwnButton() {
  button.classList.toggle('active', ownAlertActive);
  button.setAttribute('aria-pressed', String(ownAlertActive));
  label.textContent = ownAlertActive ? 'I’M SAFE · CANCEL SOS' : 'HOLD FOR SOS';
}

function playIncomingAlarm() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.value = 0.0001;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.2);
    oscillator.stop(context.currentTime + 1.25);
    oscillator.onended = () => context.close();
  } catch (error) { console.warn('Incoming SOS sound unavailable:', error); }
}

export function updateSos(allLocations, myId) {
  const locations = allLocations && typeof allLocations === 'object' ? allLocations : {};
  const active = Object.entries(locations).filter(([uid, person]) => uid !== myId && person && person.sos === true);
  ownAlertActive = !!(locations[myId] && locations[myId].sos === true);
  renderOwnButton();
  if (!active.length) { banner.classList.add('hidden'); banner.textContent = ''; }
  else {
    const names = active.map(([, person]) => typeof person.name === 'string' ? person.name : 'A family member');
    banner.textContent = 'SOS ACTIVE · ' + names.join(', ') + ' needs help. Select their map marker or Family list.';
    banner.classList.remove('hidden');
  }
  const nowActive = new Set(active.map(([uid]) => uid));
  if (!firstSnapshot) {
    nowActive.forEach((uid) => {
      if (previousActive.has(uid)) return;
      playIncomingAlarm();
      const person = locations[uid];
      const name = person && typeof person.name === 'string' ? person.name : 'A family member';
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        try { new Notification('Family Tracker SOS', { body: name + ' has requested help.', tag: 'family-sos-' + uid }); } catch (error) { console.warn(error); }
      }
    });
  }
  previousActive = nowActive;
  firstSnapshot = false;
}