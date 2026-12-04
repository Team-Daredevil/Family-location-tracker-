const admin = require('firebase-admin');

const uid = process.argv[2];
if (!uid) {
  console.error('Usage: node scripts/set-admin-claim.cjs FIREBASE_AUTH_UID');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });

async function main() {
  const user = await admin.auth().getUser(uid);
  const claims = user.customClaims || {};
  await admin.auth().setCustomUserClaims(uid, { ...claims, admin: true });
  console.log(`Admin claim enabled for ${uid}. Sign in again to refresh the ID token.`);
}

main()
  .catch((error) => {
    console.error('Could not set admin claim:', error);
    process.exitCode = 1;
  })
  .finally(() => admin.app().delete());
