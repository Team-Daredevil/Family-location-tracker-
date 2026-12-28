# Background SOS push notifications

This branch adds the client and Cloud Function code for background SOS push delivery. It does not deploy anything to the live Firebase project.

## Required setup before push can work

1. Host the tracker over HTTPS. Service workers and web push do not work from an ordinary HTTP LAN address.
2. In Firebase Console, open Project settings > Cloud Messaging > Web Push certificates and generate a Web Push key pair.
3. Copy the PUBLIC VAPID key into `firebaseMessagingVapidKey` in `js/config.js`. Never commit a private VAPID key.
4. Confirm Firebase Cloud Messaging is enabled for the project.
5. Cloud Functions deployment requires a Firebase project on the Blaze billing plan. Review expected costs before enabling billing.
6. Install the Firebase CLI, select the existing `family-safety-tracking` project, and install function dependencies with `cd functions && npm install`.
7. Review the database rules diff before deploying any rules. The push-token rules are required for client registration. The rejected-request admin read rule is retained from the existing local fix.

## Deployment boundaries

- Deploying the function is separate from deploying database rules.
- After review and explicit approval, the function can be deployed with `firebase deploy --only functions:notifyFamilyOnSos`.
- Do not deploy database rules until their complete diff has been reviewed and explicitly approved.
- No live database, rules, Cloud Function, or billing setting was changed by creating this branch.

## Security and behaviour

- Clients can write push tokens only beneath their own approved UID.
- Clients can read only their own push-token records.
- The Cloud Function uses the Admin SDK to read approved accounts and send push notifications to other approved family members.
- Push payloads contain the sender's display name and a link, not GPS coordinates. Recipients open the tracker to view the current shared location.
- Only a transition from inactive SOS to active SOS triggers a push. Updates to location fields do not repeatedly trigger alerts.
- Invalid or expired FCM tokens are removed by the function.

## Browser limitations

Background push requires a supported browser, granted notification permission, HTTPS, and a registered service worker. Browser vendors differ, especially on iOS; some iOS web-push support requires the web app to be installed. Push delivery is best-effort and must not be treated as a guaranteed emergency service.

The current in-page SOS banner and siren remain separate from push delivery. Location sharing while a browser is closed or suspended is still not guaranteed by a web app.
