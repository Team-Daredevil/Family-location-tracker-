# Safety, Security and Release Playbook

This document defines the product behaviour and verification requirements. It is not evidence that every item has already been implemented.

## 1. Product priorities

1. Correct, clearly labelled last-known family locations.
2. SOS delivery that is observable and does not silently claim success.
3. Least-privilege access to family data.
4. Predictable account approval and recovery.
5. A small, maintainable interface.

Avoid adding features that make the safety-critical flows harder to test or understand.

## 2. SOS response workflow

### Activation

- The member taps SOS and confirms the action if the interface requires confirmation.
- The client writes the SOS state to that member's own location record.
- The interface must show a pending/sending state while the write is in progress.
- Only after the database write succeeds may the UI describe the SOS as active.
- The alert includes the member's name and last shared coordinates, with the location timestamp clearly visible.
- If no recent GPS fix exists, send the SOS anyway but label the coordinates as last known or unavailable. Never imply that an old fix is live.

### Recipient behaviour

- An active SOS is shown in the app and the sender is highlighted in the family list and map.
- A recipient who has enabled push notifications may receive a background push when the server-side notification function is deployed.
- A notification means the alert was delivered to the push service/device; it does not prove that a person saw or acknowledged it.
- Recipients should open the tracker and use the member's last shared location to coordinate help.

### Acknowledgement policy

Acknowledgement is a planned enhancement, not yet implemented. When implemented:
- A recipient explicitly taps **I’m responding**.
- Store acknowledgements under the SOS event, keyed by recipient UID, with a server timestamp.
- Only an approved recipient may acknowledge; a member cannot acknowledge their own SOS.
- Display the responder's name and acknowledgement time to the sender and other approved members.
- Multiple recipients may acknowledge. Do not make acknowledgement exclusive.
- Acknowledgement must not cancel the SOS.
- If nobody acknowledges, keep the SOS active and continue the configured alert behaviour. Do not invent an automatic emergency escalation that the app cannot actually perform.

### Cancellation and audit record

- Only the person who raised the SOS or an authorized administrator may clear it.
- Cancellation stops the in-app alarm and updates the visible state.
- Retaining an emergency history is a planned enhancement. Before implementation, define retention, deletion and who can read it.
- Do not retain precise location history indefinitely by default.

## 3. Location status vocabulary

Use these terms consistently:

| State | Meaning | UI wording |
|---|---|---|
| Live | A recent location fix was received | Live location |
| Stale | The last location fix is older than the freshness threshold | Last location is outdated |
| No fix | No valid GPS fix has been received in this session | Waiting for GPS |
| Unavailable | Browser/device reports a location error | Location unavailable |
| Offline | The device has not sent its app heartbeat within the configured threshold | App connection may be offline |
| SOS active | The member has an active SOS flag | SOS ACTIVE |

Important distinctions:
- A recent app heartbeat does not mean the GPS coordinates are recent.
- A stale GPS fix does not prove the device is offline.
- Offline status is an inference from missing heartbeats, not proof that the person is safe or unsafe.
- Always show the age of the last location fix when it is stale.
- Never display stale coordinates as live.

## 4. Location reliability rules

- Validate latitude, longitude and accuracy before publishing.
- Preserve the last good coordinates when a new fix is invalid.
- Keep GPS fix time separate from app heartbeat time.
- Do not refresh the location timestamp merely because the app heartbeat succeeds.
- Retry temporary GPS errors through the existing watch; permission denial requires user action.
- Avoid excessively frequent database writes and battery-draining polling.
- When offline, retain the last known position locally in memory and clearly report that it cannot sync. Do not queue an SOS as if it has already reached the server.
- On reconnect, publish a newly acquired GPS fix; do not relabel an old fix as current.

## 5. Security threat model

| Threat | Required control |
|---|---|
| Unapproved account reads family locations | Database rules require approved membership |
| Member edits another member's location/SOS | Writes restricted to the authenticated member's own UID |
| Member grants themselves admin rights | Admin privilege comes from trusted custom claims, never client data |
| Forged or cross-user push-token writes | Token paths are scoped to the authenticated UID and approved account |
| Fake push from a client | Push sending occurs only in trusted Cloud Functions/Admin SDK |
| Leaked service-account credentials | Keep credentials out of browser code, Git and client devices; rotate immediately if exposed |
| Stale location mistaken for live | Separate heartbeat and GPS timestamps; show explicit freshness |
| Duplicate SOS pushes | Trigger only on a false-to-true SOS transition and consider idempotency for retries |
| Notification token becomes invalid | Remove only tokens that FCM confirms are invalid |
| Malicious display names or notification content | Render user text with textContent; do not inject it as HTML |
| Denial of service through repeated SOS | Consider server-side rate limits and abuse handling without blocking genuine emergencies |

### Security review gates

- Verify every database path has an explicit read/write rule.
- Verify ordinary members cannot read pending/rejected queues or other users' push-token records.
- Verify a member cannot write another UID's location, SOS state or token.
- Verify the Cloud Function checks approval before sending.
- Verify service-account credentials and private VAPID material are never committed.
- Review the complete rules diff before any deployment.
- Bootstrap the first administrator only with the confirmed `functions/scripts/bootstrap-admin.js` command from a trusted workstation; verify the UID and refresh the user's ID token after the claim is set.
- Use a test Firebase project for destructive or permission-sensitive tests where possible.

## 6. Privacy and retention decisions

Recommended defaults:
- Store only the latest location in the live location record.
- Do not add route history until there is a clear family need and explicit member consent.
- If emergency records are added, retain only the minimum fields needed to understand the incident.
- Define a short, documented retention period and provide an administrator deletion process.
- Never expose precise locations through public URLs, analytics events or notification text.
- Push notifications should contain minimal personal information; the authenticated app shows details.

## 7. UX review

- Keep SOS visually distinct and reachable without opening the sidebar.
- Show a sending state and a clear failure message.
- Keep stale/offline wording factual and avoid green "safe" indicators.
- Distinguish **app last active** from **location last updated**.
- Show GPS accuracy where available.
- Make notification permission an explicit user action and explain why it is needed.
- Do not claim background notifications are enabled until token registration succeeds.
- Provide a visible path to browser notification settings if permission is denied.
- Ensure controls remain keyboard accessible and readable on small screens.

## 8. Test matrix

### Authentication and authorization
- Approved member signs in.
- Pending member cannot open the tracker.
- Rejected member cannot open the tracker.
- Restored member regains access.
- Non-admin cannot open administrator controls or read admin queues.
- Member A cannot write Member B's location or push-token path.

### Location
- Fresh GPS fix updates marker and location timestamp.
- Invalid coordinates are rejected.
- Poor accuracy does not replace a good fix.
- Permission denied displays a clear instruction.
- Temporary unavailable/timeout errors do not permanently stop the watch.
- Offline state is visible and no false successful sync is shown.
- Reconnection publishes a new fix.
- A heartbeat does not make an old GPS fix appear fresh.
- Stale location is labelled and its age is visible.
- Screen-off/background behaviour is tested on each target browser/device.

### SOS
- SOS write success updates sender and recipients.
- Database/network failure does not show a false active state.
- Multiple active SOS members are all represented.
- Incoming SOS starts the local alarm only when enabled.
- Clearing the final incoming SOS stops the alarm.
- Mute stops sound without hiding the visual alert.
- Repeated database updates do not generate repeated push notifications.
- Sender does not receive their own family push.
- Unapproved sender does not trigger a push.
- Invalid FCM tokens are cleaned up safely.
- Push receipt, notification display and human acknowledgement are tested as separate outcomes.

### Device/browser
- Android Chrome foreground.
- Android Chrome background.
- Android browser tab suspended.
- Browser fully closed (document actual browser/OS behaviour).
- Laptop browser foreground/background.
- Notification permission granted, denied and reset.
- Low battery and battery-saver modes.
- Intermittent mobile data and Wi-Fi changes.

## 9. Deployment checklist

Before release:
- Choose and verify the HTTPS hosting domain.
- Confirm Firebase project ID, RTDB URL and Functions region.
- Configure the public Web Push VAPID key in client config.
- Confirm Cloud Messaging is enabled.
- Confirm billing/plan requirements for Cloud Functions; do not upgrade billing without owner approval.
- Review rules in a test project and obtain explicit approval before production deployment.
- Install function dependencies and run the syntax/lint check.
- Deploy Cloud Functions only after review and explicit authorization.
- Deploy static assets over HTTPS.
- Test push registration on real Android devices.
- Test an SOS from one approved account to a different approved account.
- Confirm logs contain no credentials or unnecessary personal location data.
- Keep a rollback commit and documented rollback procedure.

## 10. Explicitly deferred features

### Safe zones
Defer until background execution limitations are understood. A browser-only geofence cannot promise alerts when the browser is suspended or closed. A reliable implementation may require a native app or operating-system geofencing.

### Location history
Defer until consent, retention and deletion rules are defined. Continuous route history increases privacy risk and database cost.

### Device battery status
Treat as advisory only. Browser battery APIs are inconsistently supported and may be unavailable; never infer that a member is safe because battery data is present.

### Emergency escalation
Do not automatically contact emergency services or claim that help has been dispatched. The current product has no verified emergency-service integration.
