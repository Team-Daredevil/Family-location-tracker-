/* Firebase Cloud Messaging service worker.
 * Keep this file at the website root so it can receive background push events.
 */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyB_gJ5fqObdoajcnyqjvFlf5TRdl4U2oDQ",
  authDomain: "family-safety-tracking.firebaseapp.com",
  databaseURL: "https://family-safety-tracking-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "family-safety-tracking",
  storageBucket: "family-safety-tracking.firebasestorage.app",
  messagingSenderId: "778400009939",
  appId: "1:778400009939:web:29ed4eb571e3860c8d0e26"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const data = payload.data || {};
  const title = data.title || 'Family Tracker SOS';
  const options = {
    body: data.body || 'A family member has requested help.',
    tag: data.senderUid ? 'family-sos-' + data.senderUid : 'family-sos',
    renotify: true,
    requireInteraction: true,
    data: { url: data.url || '/' },
    vibrate: [400, 200, 400, 200, 800]
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = new URL(
    event.notification.data && event.notification.data.url
      ? event.notification.data.url
      : '/',
    self.location.origin
  ).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        if ('navigate' in client) await client.navigate(targetUrl);
        return client.focus();
      }
    }

    return self.clients.openWindow(targetUrl);
  })());
});
