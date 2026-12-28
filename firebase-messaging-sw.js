/* Shared app-shell and Firebase Cloud Messaging service worker.
 * Keep this at the app root. PWA caching and FCM must share one registration.
 */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

const CACHE_NAME = 'family-tracker-shell-v1';
const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/base.css',
  './css/map.css',
  './css/sidebar.css',
  './css/auth.css',
  './css/admin.css',
  './css/pwa.css',
  './js/main.js',
  './js/pwa.js',
  './js/auth.js',
  './js/admin.js',
  './js/config.js',
  './js/firebase.js',
  './js/location.js',
  './js/map.js',
  './js/push.js',
  './js/session.js',
  './js/sidebar.js',
  './js/sos.js',
  './js/utils/geo.js',
  './js/utils/time.js',
  './icons/icon-192.svg',
  './icons/icon-512.svg'
];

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
    data: { url: data.url || self.registration.scope },
    vibrate: [400, 200, 400, 200, 800]
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const urls = APP_FILES.map((path) => new URL(path, self.registration.scope).href);
    await cache.addAll(urls);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith('family-tracker-shell-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (requestUrl.origin !== scopeUrl.origin ||
      !requestUrl.pathname.startsWith(scopeUrl.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(new URL('./index.html', self.registration.scope).href, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(new URL('./index.html', self.registration.scope).href);
        if (cached) return cached;
        return new Response('Family Tracker is offline. Reconnect to access live family locations.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // Only cache known static assets. Never cache arbitrary same-origin API or
  // application data responses as part of the offline shell.
  if (!/\\.(?:css|js|svg|webmanifest|html)$/i.test(requestUrl.pathname)) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return new Response('', { status: 503, statusText: 'Offline' });
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = new URL(
    event.notification.data && event.notification.data.url
      ? event.notification.data.url
      : self.registration.scope,
    self.registration.scope
  ).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        if ('navigate' in client) await client.navigate(targetUrl);
        return client.focus();
      }
    }

    return self.clients.openWindow(targetUrl);
  })());
});
