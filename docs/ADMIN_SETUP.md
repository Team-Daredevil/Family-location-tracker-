# Firebase administrator setup

The web app uses Firebase Authentication and Realtime Database. Administrator privileges are granted with the Firebase Authentication custom claim `admin: true`. Never put a service-account key in browser code.

## Administrator setup

1. Use a trusted computer and install the Admin SDK in a private working copy:
   `npm install firebase-admin`.
2. Create a service account in Firebase Console → Project settings → Service accounts.
3. Store its JSON key outside the repository with owner-only file permissions.
4. Set `GOOGLE_APPLICATION_CREDENTIALS` to that key and run:

   ```bash
   GOOGLE_APPLICATION_CREDENTIALS="/secure/path/service-account.json" node scripts/set-admin-claim.cjs FIREBASE_AUTH_UID
   ```

5. Sign out and sign back in so the browser receives the refreshed admin claim.

The app checks the claim from the signed-in user's ID token. Only admins see the Admin button.

## Review access requests

Open **Admin → Access requests**.

- **Approve** adds `approved/{uid}: true`, clears any rejection, and removes the pending request in one Realtime Database multi-location update.
- **Reject** stores the request details under `rejected/{uid}` and removes it from the pending queue.
- **Restore access** approves a previously rejected account and clears its rejection record.
- A rejected account remains a Firebase Authentication account, but it stays outside the tracker until an administrator restores access.

## Location freshness and accuracy

The browser only publishes a GPS fix when the reported accuracy is at most 5,000 metres. This avoids presenting very rough network-derived coordinates as precise live tracking. The app heartbeat and last accepted GPS fix are recorded separately, so a device can be active while its displayed location is stale.

## SOS behavior and limits

An SOS writes an active flag into the sender's own approved location record. Other approved members see an in-app alert banner and SOS map/list indicators. Members can optionally enable browser notifications from the Family panel; notifications require browser permission and the tracker page to remain open.

**This is not a guaranteed emergency dispatch service.** If the browser is closed, the device is offline, location permission is denied, or database access fails, an alert may not reach the family. It does not send SMS, call emergency services, or provide server-driven push notifications.

## Realtime Database rules

The rules in `database.rules.json` support the admin panel and reject workflow. Deploy them to the `family-safety-tracking` Realtime Database only after reviewing them in the Firebase Rules Playground or Emulator Suite.

Verify these cases before using real family accounts:

- Signed-out users cannot read or write tracker data.
- An unapproved user can create only their own pending request.
- An unapproved user cannot read family locations, approve themselves, or change their rejection record.
- An approved user can read family locations and write only their own location and SOS status.
- An administrator can read pending requests and manage approval/rejection records.
- A non-admin cannot read the pending queue or write approval/rejection records.

## Important

The Admin SDK service-account key is a server-side secret. Never commit it, upload it to the website, or paste it into chat. The Firebase web configuration in `js/config.js` is client configuration; database security must be enforced by the published Realtime Database rules.
