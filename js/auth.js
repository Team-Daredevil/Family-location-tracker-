import { auth, db } from './firebase.js';

const el = (id) => document.getElementById(id);
const overlay = el('auth-overlay');
const views = {
  loading: el('auth-loading-view'),
  login: el('auth-login-view'),
  waiting: el('auth-waiting-view')
};
const form = el('auth-form');
const subtitleEl = el('auth-subtitle');
const nameInput = el('auth-name');
const emailInput = el('auth-email');
const passwordInput = el('auth-password');
const submitBtn = el('auth-submit');
const messageEl = el('auth-message');
const toggleBtn = el('auth-toggle');
const forgotBtn = el('auth-forgot');
const logoutBtn = el('auth-logout-btn');

let mode = 'login';
let signupName = '';

function showView(name) {
  overlay.classList.remove('hidden');
  Object.keys(views).forEach((key) => views[key].classList.toggle('hidden', key !== name));
}

function setMode(newMode) {
  mode = newMode;
  const isSignup = mode === 'signup';
  nameInput.classList.toggle('hidden', !isSignup);
  nameInput.required = isSignup;
  forgotBtn.classList.toggle('hidden', isSignup);
  passwordInput.autocomplete = isSignup ? 'new-password' : 'current-password';
  subtitleEl.textContent = isSignup
    ? 'Request access. An administrator must approve your account.'
    : 'Log in to continue';
  submitBtn.textContent = isSignup ? 'Request access' : 'Log in';
  toggleBtn.textContent = isSignup ? 'Already have an account? Log in' : 'New here? Request access';
  messageEl.textContent = '';
}

function friendlyError(error) {
  const messages = {
    'auth/invalid-email': "That email doesn't look right.",
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/email-already-in-use': 'That email already has an account. Try logging in.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/too-many-requests': 'Too many tries. Wait a bit and try again.',
    'auth/network-request-failed': 'No internet. Check your connection.'
  };
  return messages[error.code] || 'Something went wrong. Try again.';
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

logoutBtn.addEventListener('click', () => auth.signOut());

export function logout() {
  return auth.signOut();
}

function sendAccessRequest(user) {
  return db.ref('pending/' + user.uid).set({
    name: user.displayName || signupName || 'Unknown',
    email: user.email || '',
    requestedAt: firebase.database.ServerValue.TIMESTAMP
  }).catch((error) => {
    console.error('Could not send access request:', error);
    messageEl.textContent = 'Could not send your request. Please try again.';
  });
}

export function requireApproval() {
  return new Promise((resolve) => {
    let stopWatching = null;
    let unlocked = false;
    let requestSent = false;

    setMode('login');
    showView('loading');

    auth.onAuthStateChanged((user) => {
      if (stopWatching) {
        stopWatching();
        stopWatching = null;
      }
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
      const onChange = (snapshot) => {
        if (snapshot.val() === true) {
          unlocked = true;
          overlay.classList.add('hidden');
          resolve(user);
          return;
        }
        if (unlocked) {
          location.reload();
          return;
        }
        showView('waiting');
        if (!requestSent) {
          requestSent = true;
          sendAccessRequest(user);
        }
      };
      const onError = (error) => {
        console.error('Approval check failed:', error);
        showView('login');
        messageEl.textContent = 'Could not check approval. Check the Firebase database rules.';
      };
      approvedRef.on('value', onChange, onError);
      stopWatching = () => approvedRef.off('value', onChange);
    });
  });
}
