import { db } from './firebase.js';

const toggle = document.getElementById('admin-toggle');
const panel = document.getElementById('admin-panel');
const closeButton = document.getElementById('admin-close');
const message = document.getElementById('admin-message');
const pendingList = document.getElementById('pending-list');
const rejectedList = document.getElementById('rejected-list');
const approvedList = document.getElementById('approved-list');
let refs = [];

function setPanelOpen(open) {
  panel.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) startListening(); else stopListening();
}
function stopListening() { refs.forEach(({ ref, listener }) => ref.off('value', listener)); refs = []; }
function listen(path, callback) {
  const ref = db.ref(path);
  const listener = (snapshot) => callback(snapshot.val() || {});
  ref.on('value', listener, (error) => { console.error(path + ' listener failed:', error); message.textContent = 'Could not load ' + path + '. Check admin permissions.'; });
  refs.push({ ref, listener });
}
function requestDetails(request) {
  const details = document.createElement('div');
  const name = document.createElement('strong');
  const email = document.createElement('span');
  name.textContent = request.name || 'Unknown';
  email.textContent = request.email || 'No email';
  details.className = 'request-details';
  details.append(name, email);
  return details;
}
function emptyItem(text) { const item = document.createElement('li'); item.className = 'empty-request-list'; item.textContent = text; return item; }

function renderPending(requests) {
  pendingList.replaceChildren();
  const entries = Object.entries(requests).filter(([, value]) => value && typeof value === 'object');
  if (!entries.length) { pendingList.appendChild(emptyItem('No pending requests.')); return; }
  entries.forEach(([uid, request]) => {
    const item = document.createElement('li');
    const actions = document.createElement('div');
    const approve = document.createElement('button');
    const reject = document.createElement('button');
    actions.className = 'request-actions';
    approve.className = 'approve-request'; approve.textContent = 'Approve'; approve.type = 'button';
    reject.className = 'reject-request'; reject.textContent = 'Reject'; reject.type = 'button';
    approve.addEventListener('click', () => reviewPending(uid, request, true, approve, reject));
    reject.addEventListener('click', () => reviewPending(uid, request, false, approve, reject));
    actions.append(approve, reject); item.append(requestDetails(request), actions); pendingList.appendChild(item);
  });
}
function renderRejected(requests) {
  rejectedList.replaceChildren();
  const entries = Object.entries(requests).filter(([, value]) => value && typeof value === 'object');
  if (!entries.length) { rejectedList.appendChild(emptyItem('No rejected requests.')); return; }
  entries.forEach(([uid, request]) => {
    const item = document.createElement('li');
    const restore = document.createElement('button');
    restore.className = 'approve-request'; restore.type = 'button'; restore.textContent = 'Restore access';
    restore.addEventListener('click', () => changeAccess(uid, true, restore));
    item.append(requestDetails(request), restore); rejectedList.appendChild(item);
  });
}
function renderApproved(users) {
  approvedList.replaceChildren();
  const entries = Object.entries(users).filter(([, value]) => value === true);
  if (!entries.length) { approvedList.appendChild(emptyItem('No approved accounts found.')); return; }
  entries.forEach(([uid]) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    const revoke = document.createElement('button');
    label.textContent = uid === authUid ? uid + ' · you' : uid;
    revoke.type = 'button'; revoke.className = 'reject-request'; revoke.textContent = 'Revoke';
    revoke.disabled = uid === authUid;
    revoke.title = uid === authUid ? 'You cannot revoke your own access here.' : 'Revoke this member access';
    revoke.addEventListener('click', () => changeAccess(uid, false, revoke));
    item.append(label, revoke); approvedList.appendChild(item);
  });
}
let authUid = null;
async function reviewPending(uid, request, approve, approveButton, rejectButton) {
  if (!approve && !confirm('Reject this access request?')) return;
  approveButton.disabled = true; rejectButton.disabled = true;
  try {
    const changes = { ['approved/' + uid]: approve ? true : null, ['rejected/' + uid]: approve ? null : { name: request.name || 'Unknown', email: request.email || '', requestedAt: request.requestedAt || null, rejectedAt: firebase.database.ServerValue.TIMESTAMP }, ['pending/' + uid]: null };
    await db.ref().update(changes);
    message.textContent = approve ? 'Account approved.' : 'Request rejected.';
  } catch (error) { console.error(error); message.textContent = 'Decision failed. Check database rules.'; approveButton.disabled = false; rejectButton.disabled = false; }
}
async function changeAccess(uid, grant, button) {
  if (!grant && !confirm('Revoke this member’s access? Their account will no longer be able to read family locations.')) return;
  button.disabled = true;
  try {
    await db.ref().update({ ['approved/' + uid]: grant ? true : null, ['rejected/' + uid]: null, ['pending/' + uid]: null });
    message.textContent = grant ? 'Access restored.' : 'Member access revoked.';
  } catch (error) { console.error(error); message.textContent = 'Access update failed. Check database rules.'; button.disabled = false; }
}
export async function initAdmin(user) {
  const token = await user.getIdTokenResult(true);
  if (token.claims.admin !== true) return false;
  authUid = user.uid;
  toggle.classList.remove('hidden');
  toggle.addEventListener('click', () => setPanelOpen(panel.classList.contains('hidden')));
  closeButton.addEventListener('click', () => setPanelOpen(false));
  document.getElementById('zone-create-btn').classList.remove('hidden');
  return true;
}
function startListening() {
  if (refs.length) return;
  listen('pending', renderPending);
  listen('rejected', renderRejected);
  listen('approved', renderApproved);
}