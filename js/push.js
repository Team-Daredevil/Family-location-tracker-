import { db } from './firebase.js';
import { getUserId } from './session.js';
import { firebaseMessagingVapidKey } from './config.js';

async function hashToken(token) {
  if (!crypto.subtle) {
    throw new Error('Secure browser cryptography is unavailable. Open the tracker over HTTPS.');
  }

  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token)
  );

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function enablePushNotifications() {
  if (!window.isSecureContext) {
    throw new Error('Background SOS notifications require HTTPS. Open the hosted tracker over a secure connection.');
  }

  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    throw new Error('This browser does not support background web notifications.');
  }

  if (!firebaseMessagingVapidKey) {
    throw new Error('Background push is not configured yet. The Firebase Web Push public VAPID key must be added first.');
  }

  if (!firebase.messaging ||
      typeof firebase.messaging.isSupported !== 'function' ||
      !(await firebase.messaging.isSupported())) {
    throw new Error('Firebase messaging is not supported by this browser or device.');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted. Check this site’s browser permissions.');
  }

  // Reuse the app's service worker registration. Two root-scope workers would
  // replace one another and silently break either offline support or push.
  const workerUrl = new URL('../firebase-messaging-sw.js', import.meta.url);
  const scope = new URL('../', import.meta.url).pathname;
  const registration = await navigator.serviceWorker.register(workerUrl, { scope });
  await navigator.serviceWorker.ready;

  const messaging = firebase.messaging();
  const token = await messaging.getToken({
    vapidKey: firebaseMessagingVapidKey,
    serviceWorkerRegistration: registration
  });

  if (!token) {
    throw new Error('Firebase did not issue a push token. Check the Web Push configuration.');
  }

  const uid = getUserId();
  const tokenId = await hashToken(token);

  await db.ref('pushTokens/' + uid + '/' + tokenId).set({
    token,
    updatedAt: firebase.database.ServerValue.TIMESTAMP
  });

  return true;
}
