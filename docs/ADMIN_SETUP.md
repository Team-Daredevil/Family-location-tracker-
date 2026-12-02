# Firebase administrator setup

The database rules use a Firebase Authentication custom claim named `admin`.
Do not put an administrator UID or service-account key in browser JavaScript.

## 1. Install the Admin SDK locally

Use a trusted computer and a private working copy of this repository:

```bash
npm install firebase-admin
```

Create a service account in Firebase Console → Project settings → Service accounts.
Download its JSON key to a location outside this repository. Never commit or share it.

## 2. Set the admin claim

Set `GOOGLE_APPLICATION_CREDENTIALS` to the downloaded key path and run this
script with the administrator's Firebase Authentication UID:

```bash
GOOGLE_APPLICATION_CREDENTIALS="/secure/path/service-account.json" node scripts/set-admin-claim.cjs YOUR_FIREBASE_AUTH_UID
```

The script preserves existing custom claims and adds `admin: true`. Sign out and
sign back in (or force-refresh the ID token) so the browser receives the new claim.

## 3. Approve a family member

In Firebase Console → Realtime Database → Data, set:

```json
approved: {
  "FAMILY_MEMBER_AUTH_UID": true
}
```

Only a user with the admin custom claim can write to `approved` or read `pending`.
The app's signup flow creates an account and a pending access request. Approval is
a separate administrator action.

## 4. Deploy and verify rules

Deploy `database.rules.json` to the Realtime Database for the
`family-safety-tracking` project. Test at least these cases in the Firebase Rules
Playground or Emulator Suite:

- Signed-out users cannot read or write any data.
- An authenticated, unapproved user can create only their own pending request.
- An approved user can read family locations and write only their own location.
- An admin can read pending requests and approve users.
- A normal authenticated user cannot approve themselves or another user.

## Important

The admin claim script requires trusted server-side credentials. Never expose the
service-account JSON in the website, GitHub, a public issue, or chat.
