import { auth, db } from './firebase.js';

const el = (id) => document.getElementById(id);
const overlay = el('auth-overlay');
const views = {
  loading: el('auth-loading-view'),
  login: el('auth-login-view'),
  waiting: el('auth-waiting-view'),
  rejected: el('auth-rejected-view')
};
const form = el('auth-form');
const subtitleEl = el('auth-subtitle');
const nameInput = el('auth-name');
const emailInput = el('auth-email');
const passwordInput = el('auth-password');
const submitBtn = el('auth-submit');
const messageEl = el('auth-message');
const waitingMessage = el('auth-waiting-message');
const retryRequestBtn = el('auth-retry-request');
const toggleBtn = el('auth-toggle');
const forgotBtn = el('auth-forgot');

let mode = 'login';
let signupName = '';

function showView(name) {
  overlay.classList.remove('hidden');
  Object.entries(views).forEach(([key, view]) => view.classList.toggle('hidden', key !== name));
}

function setMode(newMode) {
  mode = newMode;
  const isSignup = mode === 'signup';
  nameInput.classList.toggle('hidden', !isSignup);
  nameInput.required = isSignup;
  forgotBtn.classList.toggle('hidden', isSignup);
  passwordInput.autocomplete = isSignup ? 'new-password' : 'current-password';
  subtitleEl.textContent = isSignup
    ? 'Create an account. An administrator must approve access.'
    : 'Log in to continue';
  submitBtn.textContent = isSignup ? 'Request access' : 'Log in';
  toggleBtn.textContent = isSignup ? 'Already have an account? Log in' : 'New here? Request access';
  messageEl.textContent = '';
}

function friendlyError(error) {
  const messages = {
    'auth/invalid-email': "That email address doesn't look right.",
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/email-already-in-use': 'That email already has an account. Try logging in.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a while and try again.',
    'auth/network-request-failed': 'Connection failed. Check your internet.'
  };
  return messages[error.code] || 'Something went wrong. Please try again.';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  const name = nameInput.value.trim();

  if (!email || !password || (mode === 'signup' && !name)) {
    messageEl.textContent = 'Complete all required fields.';
    return;
  }
  if (mode === 'signup' && name.length > 40) {
    messageEl.textContent = 'Your name must be 40 characters or fewer.';
    return;
  }

  submitBtn.disabled = true;
  messageEl.textContent = '';
  try {
    if (mode === 'signup') {
      signupName = name;
      const credential = await auth.createUserWithEmailAndPassword(email, password);
      await credential.user.updateProfile({ displayName: name });
    } else {
      await auth.signInWithEmailAndPassword(email, password);
    }
  } catch (error) {
    messageEl.textContent = friendlyError(error);
  } finally {
    submitBtn.disabled = false;
  }
});

toggleBtn.addEventListener('click', () => setMode(mode === 'login' ? 'signup' : 'login'));

forgotBtn.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  if (!email) {
    messageEl.textContent = 'Enter your email first.';
    return;
  }
  try {
    await auth.sendPasswordResetEmail(email);
    messageEl.textContent = 'Password reset link sent. Check your inbox and spam folder.';
  } catch (error) {
    messageEl.textContent = friendlyError(error);
  }
});

['auth-logout-btn', 'auth-rejected-logout-btn'].forEach((id) => {
  el(id).addEventListener('click', () => auth.signOut());
});

async function sendAccessRequest(user) {
  await db.ref('pending/' + user.uid).set({
    name: user.displayName || signupName || (user.email ? user.email.split('@')[0] : 'Unknown'),
    email: user.email || '',
    requestedAt: firebase.database.ServerValue.TIMESTAMP
  });
}

retryRequestBtn.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return;
  retryRequestBtn.disabled = true;
  waitingMessage.textContent = 'Sending request…';
  try {
    await sendAccessRequest(user);
    waitingMessage.textContent = 'Your request has been sent. An administrator must approve access.';
  } catch (error) {
    console.error('Could not send access request:', error);
    waitingMessage.textContent = 'Request could not be sent. Check your connection and try again.';
  } finally {
    retryRequestBtn.disabled = false;
  }
});

export function requireApproval() {
  return new Promise((resolve) => {
    let stopWatching = () => {};
    let unlocked = false;
    let requestSent = false;

    setMode('login');
    showView('loading');

    auth.onAuthStateChanged((user) => {
      stopWatching();
      stopWatching = () => {};
      requestSent = false;

      if (!user) {
        if (unlocked) {
          location.reload();
          return;
        }
        passwordInput.value = '';
        showView('login');
        return;
      }

      showView('loading');
      const approvedRef = db.ref('approved/' + user.uid);
      const rejectedRef = db.ref('rejected/' + user.uid);
      let evaluation = 0;

      const onError = (error) => {
        console.error('Access check failed:', error);
        showView('login');
        messageEl.textContent = 'Could not check access. Check your connection and database rules.';
      };

      const evaluateAccess = async () => {
        const currentEvaluation = ++evaluation;
        try {
          const [approvedSnapshot, rejectedSnapshot] = await Promise.all([
            approvedRef.once('value'),
            rejectedRef.once('value')
          ]);
          if (currentEvaluation !== evaluation) return;

          if (approvedSnapshot.val() === true) {
            unlocked = true;
            overlay.classList.add('hidden');
            resolve(user);
            return;
          }
          if (unlocked) {
            location.reload();
            return;
          }
          if (rejectedSnapshot.val() === true) {
            showView('rejected');
            return;
          }

          showView('waiting');
          if (!requestSent) {
            requestSent = true;
            waitingMessage.textContent = 'Sending your access request…';
            try {
              await sendAccessRequest(user);
              waitingMessage.textContent = 'Your request has been sent. An administrator must approve access.';
            } catch (error) {
              requestSent = false;
              console.error('Could not send access request:', error);
              waitingMessage.textContent = 'Request could not be sent. Use the retry button.';
            }
          }
        } catch (error) {
          onError(error);
        }
      };

      approvedRef.on('value', evaluateAccess, onError);
      rejectedRef.on('value', evaluateAccess, onError);
      stopWatching = () => {
        approvedRef.off('value', evaluateAccess);
        rejectedRef.off('value', evaluateAccess);
      };
    });
  });
}
