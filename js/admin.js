import { db } from './firebase.js';

const toggle = document.getElementById('admin-toggle');
const panel = document.getElementById('admin-panel');
const closeButton = document.getElementById('admin-close');
const message = document.getElementById('admin-message');
const pendingList = document.getElementById('pending-list');
const rejectedList = document.getElementById('rejected-list');

let pendingRef = null;
let rejectedRef = null;
let pendingListener = null;
let rejectedListener = null;
let pendingError = null;
let rejectedError = null;

function setPanelOpen(open) {
  panel.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) startListening();
  else stopListening();
}

function stopListening() {
  if (pendingRef && pendingListener) pendingRef.off('value', pendingListener);
  if (pendingRef && pendingError) pendingRef.off('value', pendingError);
  if (rejectedRef && rejectedListener) rejectedRef.off('value', rejectedListener);
  if (rejectedRef && rejectedError) rejectedRef.off('value', rejectedError);
  pendingRef = null;
  rejectedRef = null;
  pendingListener = null;
  rejectedListener = null;
  pendingError = null;
  rejectedError = null;
}

function startListening() {
  if (pendingRef || rejectedRef) return;
  pendingRef = db.ref('pending');
  rejectedRef = db.ref('rejected');

  pendingListener = (snapshot) => renderPending(snapshot.val() || {});
  rejectedListener = (snapshot) => renderRejected(snapshot.val() || {});
  pendingError = (error) => {
    console.error('Pending request listener failed:', error);
    message.textContent = 'Cannot load pending requests. Check admin database permissions.';
  };
  rejectedError = (error) => {
    console.error('Rejected request listener failed:', error);
    message.textContent = 'Cannot load rejected requests. Check admin database permissions.';
  };

  pendingRef.on('value', pendingListener, pendingError);
  rejectedRef.on('value', rejectedListener, rejectedError);
}

function createRequestDetails(request) {
  const details = document.createElement('div');
  const name = document.createElement('strong');
  const email = document.createElement('span');
  const date = document.createElement('small');

  name.textContent = typeof request.name === 'string' ? request.name : 'Unknown';
  email.textContent = typeof request.email === 'string' ? request.email : 'No email supplied';
  date.textContent = request.requestedAt
    ? 'Requested ' + new Date(request.requestedAt).toLocaleString()
    : 'Request date unavailable';
  details.className = 'request-details';
  details.append(name, email, date);
  return details;
}

function renderPending(requests) {
  pendingList.replaceChildren();
  const entries = Object.entries(requests).filter(([, request]) =>
    request && typeof request === 'object'
  );

  if (!entries.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-request-list';
    empty.textContent = 'No pending requests.';
    pendingList.appendChild(empty);
    return;
  }

  entries.forEach(([uid, request]) => {
    const item = document.createElement('li');
    const actions = document.createElement('div');
    const approveButton = document.createElement('button');
    const rejectButton = document.createElement('button');

    actions.className = 'request-actions';
    approveButton.type = 'button';
    approveButton.textContent = 'Approve';
    approveButton.className = 'approve-request';
    rejectButton.type = 'button';
    rejectButton.textContent = 'Reject';
    rejectButton.className = 'reject-request';

    approveButton.addEventListener('click', () =>
      reviewPending(uid, request, 'approve', approveButton, rejectButton)
    );
    rejectButton.addEventListener('click', () =>
      reviewPending(uid, request, 'reject', approveButton, rejectButton)
    );

    actions.append(approveButton, rejectButton);
    item.append(createRequestDetails(request), actions);
    pendingList.appendChild(item);
  });
}

function renderRejected(requests) {
  rejectedList.replaceChildren();
  const entries = Object.entries(requests).filter(([, request]) =>
    request && typeof request === 'object'
  );

  if (!entries.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-request-list';
    empty.textContent = 'No rejected requests.';
    rejectedList.appendChild(empty);
    return;
  }

  entries.forEach(([uid, request]) => {
    const item = document.createElement('li');
    const actions = document.createElement('div');
    const restoreButton = document.createElement('button');

    item.appendChild(createRequestDetails(request));
    actions.className = 'request-actions';
    restoreButton.type = 'button';
    restoreButton.textContent = 'Restore access';
    restoreButton.className = 'approve-request';
    restoreButton.addEventListener('click', () => restoreAccess(uid, request, restoreButton));
    actions.appendChild(restoreButton);
    item.appendChild(actions);
    rejectedList.appendChild(item);
  });
}

async function reviewPending(uid, request, decision, approveButton, rejectButton) {
  if (decision === 'reject' && !confirm('Reject this access request?')) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  message.textContent = decision === 'approve' ? 'Approving account…' : 'Rejecting request…';

  const changes = {};
  if (decision === 'approve') {
    changes['approved/' + uid] = true;
    changes['rejected/' + uid] = null;
  } else {
    changes['approved/' + uid] = null;
    changes['rejected/' + uid] = {
      name: typeof request.name === 'string' ? request.name : 'Unknown',
      email: typeof request.email === 'string' ? request.email : '',
      requestedAt: request.requestedAt || null,
      rejectedAt: firebase.database.ServerValue.TIMESTAMP
    };
  }
  changes['pending/' + uid] = null;

  try {
    await db.ref().update(changes);
    message.textContent = decision === 'approve' ? 'Account approved.' : 'Request rejected.';
  } catch (error) {
    console.error('Could not review access request:', error);
    message.textContent = 'Could not save that decision. Check the database rules and try again.';
    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

async function restoreAccess(uid, request, button) {
  const name = typeof request.name === 'string' ? request.name : 'this account';
  if (!confirm('Restore tracker access for ' + name + '?')) return;
  button.disabled = true;
  message.textContent = 'Restoring access…';

  try {
    await db.ref().update({
      ['approved/' + uid]: true,
      ['rejected/' + uid]: null,
      ['pending/' + uid]: null
    });
    message.textContent = 'Access restored.';
  } catch (error) {
    console.error('Could not restore access:', error);
    message.textContent = 'Could not restore access. Check the database rules and try again.';
    button.disabled = false;
  }
}

export async function initAdmin(user) {
  try {
    const token = await user.getIdTokenResult(true);
    if (token.claims.admin !== true) return;

    toggle.classList.remove('hidden');
    toggle.addEventListener('click', () => setPanelOpen(panel.classList.contains('hidden')));
    closeButton.addEventListener('click', () => setPanelOpen(false));
  } catch (error) {
    console.error('Could not verify administrator role:', error);
  }
}
