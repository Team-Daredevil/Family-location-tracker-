const installButton = document.getElementById('pwa-install-btn');
const connectionStatus = document.getElementById('pwa-connection-status');

let installPrompt = null;

function updateConnectionStatus() {
  if (!connectionStatus) return;

  if (navigator.onLine) {
    connectionStatus.textContent = 'Online · live tracking available';
    connectionStatus.dataset.state = 'online';
  } else {
    connectionStatus.textContent = 'Offline · live locations are paused';
    connectionStatus.dataset.state = 'offline';
  }
}

updateConnectionStatus();
window.addEventListener('online', updateConnectionStatus);
window.addEventListener('offline', updateConnectionStatus);

if ('serviceWorker' in navigator && window.isSecureContext) {
  const workerUrl = new URL('../firebase-messaging-sw.js', import.meta.url);
  const scope = new URL('../', import.meta.url).pathname;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register(workerUrl, { scope })
      .then(() => navigator.serviceWorker.ready)
      .catch((error) => {
        console.error('Family Tracker offline support could not start:', error);
      });
  });
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  if (installButton) installButton.textContent = 'Install app';
});

if (installButton) {
  installButton.addEventListener('click', async () => {
    if (!installPrompt) {
      connectionStatus.textContent = 'Use your browser menu and choose “Install app” or “Add to Home Screen”.';
      return;
    }

    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      installButton.textContent = 'Installing…';
    }
    installPrompt = null;
  });
}

window.addEventListener('appinstalled', () => {
  if (installButton) {
    installButton.textContent = 'App installed';
    installButton.disabled = true;
  }
});
