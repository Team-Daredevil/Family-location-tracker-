import { db } from './firebase.js';

const toggle = document.getElementById('admin-toggle');
const panel = document.getElementById('admin-panel');
const closeButton = document.getElementById('admin-close');
const message = document.getElementById('admin-message');
const list = document.getElementById('pending-list');

let pendingRef = null;
let pendingListener = null;
let pendingError = null;

function setPanelOpen(open) {
  panel.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) startListening();
  else stopListening();
}

function stopListening() {
  if (pendingRef && pendingListener) pendingRef.off('value', pendingListener);
  if (pendingRef && pendingError) pendingRef.off('value', pendingError);
  pendingRef = null;
  pendingListener = null;
  pendingError = null;
}

function startListening() {
  if (pendingRef) return;
  pendingRef = db.ref('pending');
  pendingListener = (snapshot) => renderRequests(snapshot.val() || {});
  pendingError = (error) => {
    console.error('Pending request listener failed:', error);
    message.textContent = 'Cannot load requests. Check admin database permissions.';
  };
  pendingRef.on('value', pendingListener, pendingError);
}

function renderRequests(requests) {
  list.replaceChildren();
  const entries = Object.entries(requests).filter(([, request]) =>
    request && typeof request === 'object'
  );

  if (!entries.length) {
    message.textContent = 'No pending access requests.';
    return;
  }

  message.textContent = entries.length +
    (entries.length === 1 ? ' request needs review.' : ' requests need review.');

  entries.forEach(([uid, request]) => {
    const item = document.createElement('li');
    const details = document.createElement('div');
    const name = document.createElement('strong');
    const email = document.createElement('span');
    const date = document.createElement('small');
    const actions = document.createElement('div');

    name.textContent = typeof request.name === 'string' ? request.name : 'Unknown';
    email.textContent = typeof request.email === 'string' ? request.email : 'No email supplied';
    date.textContent = request.requestedAt
      ? 'Requested ' + new Date(request.requestedAt).toLocaleString()
      : 'Request date unavailable';
    details.className = 'request-details';
    details.append(name, email, date);
    actions.className = 'request-actions';

    const approveButton = document.createElement('button');
    const rejectButton = document.createElement('button');
    approveButton.type = 'button';
    approveButton.textContent = 'Approve';
    approveButton.className = 'approve-request';
    rejectButton.type = 'button';
    rejectButton.textContent = 'Reject';
    rejectButton.className = 'reject-request';

    approveButton.addEventListener('click', () =>
      reviewRequest(uid, 'approve', approveButton, rejectButton)
    );
    rejectButton.addEventListener('click', () =>
      reviewRequest(uid, 'reject', approveButton, rejectButton)
    );

    actions.append(approveButton, rejectButton);
    item.append(details, actions);
    list.appendChild(item);
  });
}

async function reviewRequest(uid, decision, approveButton, rejectButton) {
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
    changes['rejected/' + uid] = true;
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
