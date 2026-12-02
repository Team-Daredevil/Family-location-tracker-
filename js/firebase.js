import { firebaseConfig } from './config.js';

// Firebase compat SDKs are loaded before this ES module in index.html.
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

export const db = firebase.database();
export const auth = firebase.auth();
