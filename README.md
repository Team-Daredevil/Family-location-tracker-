# Family Location Tracker

A lightweight family safety web app for approved family members to share their current location and send SOS alerts.

## Current capabilities

- Email/password authentication with administrator approval
- Family member list and live map updates
- GPS accuracy checks and location freshness timestamps
- SOS activation, cancellation, in-page alert and optional alarm
- Administrator approval, rejection and restoration workflow
- Optional Firebase Cloud Messaging background SOS notifications (requires setup; see below)

## Install the app

Open the hosted tracker over HTTPS in a supported browser and choose **Install app** or **Add to Home Screen**. On browsers that do not show an install prompt, use the browser menu to install it manually.

The shared service worker caches the application shell and same-origin static files. The live map, map tiles, Firebase authentication, database updates and push delivery still require a working network connection. Offline mode does not show live or newly refreshed family locations.

## Project structure

- `index.html` — application shell
- `js/` — authentication, map, location, SOS, sidebar and push-notification modules
- `css/` — focused stylesheets
- `firebase-messaging-sw.js` — background push service worker
- `functions/` — trusted server-side SOS push sender
- `database.rules.json` — Realtime Database access rules
- `firebase.json` — Firebase deployment configuration

## Local development

Serve the project over localhost or HTTPS. Browser geolocation, service workers and push messaging require a secure context; ordinary LAN HTTP addresses may not support all features.

Do not open `index.html` directly as a file. Use a local static web server.

## Firebase configuration

The public web configuration is in `js/config.js`. Firebase web API configuration is not a server secret, but database rules and server-side authorization must protect user data.

Background push requires all of the following:

1. HTTPS hosting.
2. A Web Push public VAPID key configured as `firebaseMessagingVapidKey` in `js/config.js`.
3. Firebase Cloud Messaging enabled for the project.
4. The `notifyFamilyOnSos` Cloud Function deployed in the correct project and region.
5. The Realtime Database rules reviewed and deployed by an authorized administrator.
6. Each approved member explicitly enables notifications from the Family panel.

Never put a VAPID private key, service-account JSON, Admin SDK credential or other server secret in this repository.

### First administrator setup (one-time)

1. Create the first account in Firebase Authentication and sign in once.
2. Copy that account's Firebase Authentication UID from Firebase Console.
3. On a trusted administrator workstation, authenticate Google Application Default Credentials with an account that can manage Firebase Authentication custom claims and write to Realtime Database. For example, use `gcloud auth application-default login`, or set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account file stored outside this repository.
4. Install the Functions dependencies and run the bootstrap command:

   ```bash
   cd functions
   npm install
   npm run bootstrap:admin -- <FIREBASE_AUTH_UID>
   ```

5. Verify the target account shown by the script, then type `GRANT ADMIN` to confirm.
6. Sign out of Family Tracker and sign in again so Firebase issues an ID token containing the new admin claim.

The script checks the configured project, verifies that the UID belongs to an existing Firebase user, marks the account approved, preserves existing custom claims and adds `admin: true`. It does not store credentials in the repository. Review the target UID carefully: this command grants administrator access to family location and account-management data.


## Important browser limitations

- A web page cannot guarantee continuous GPS updates after the browser is closed or suspended by the operating system.
- Push delivery depends on browser support, notification permission, network availability, device power settings and Firebase configuration.
- The in-page alarm is not a substitute for a phone call or other emergency service.
- Treat stale coordinates as the last known location, not the person's current position.

## Safety and release documentation

See [the safety, security and release playbook](docs/SAFETY-AND-RELEASE-PLAYBOOK.md) for the SOS workflow, location states, threat model, test matrix, UX decisions and deployment checklist.

## Development status

Features on development branches are not production-ready until the documented tests pass and the required Firebase/hosting configuration has been reviewed. No live Firebase rules or functions should be deployed without explicit authorization.
