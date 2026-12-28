const { createInterface } = require('node:readline/promises');
const { stdin, stdout } = require('node:process');

const PROJECT_ID = 'family-safety-tracking';
const DATABASE_URL = 'https://family-safety-tracking-default-rtdb.europe-west1.firebasedatabase.app';

async function grantAdmin({ uid, auth, database }) {
  const targetUid = typeof uid === 'string' ? uid.trim() : '';
  if (!targetUid || targetUid.length > 128 || targetUid.includes('/') || /[\u0000-\u001f\u007f]/.test(targetUid)) {
    throw new Error('Provide a valid Firebase Authentication UID (1–128 characters, without slashes or control characters).');
  }

  const user = await auth.getUser(targetUid);

  // Approve membership first. If setting the custom claim fails, this leaves
  // the account as a normal approved member rather than a partially granted admin.
  await database.ref('approved/' + targetUid).set(true);
  await auth.setCustomUserClaims(targetUid, {
    ...(user.customClaims || {}),
    admin: true
  });

  return user;
}

async function main() {
  const uid = process.argv[2];
  if (!uid) {
    throw new Error('Usage: npm run bootstrap:admin -- <FIREBASE_AUTH_UID>');
  }

  const configuredProject = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  if (configuredProject && configuredProject !== PROJECT_ID) {
    throw new Error('Refusing to run: active Google Cloud project is ' + configuredProject + ', expected ' + PROJECT_ID + '.');
  }

  const { applicationDefault, initializeApp } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const { getDatabase } = require('firebase-admin/database');

  initializeApp({
    credential: applicationDefault(),
    projectId: PROJECT_ID,
    databaseURL: DATABASE_URL
  });

  const auth = getAuth();
  const user = await auth.getUser(uid.trim());
  console.log('Target account:', user.email || user.uid);
  console.log('Project:', PROJECT_ID);
  console.log('This will approve the account and add the admin custom claim.');

  const prompt = createInterface({ input: stdin, output: stdout });
  let answer;
  try {
    answer = await prompt.question('Type GRANT ADMIN to continue: ');
  } finally {
    prompt.close();
  }

  if (answer !== 'GRANT ADMIN') {
    console.log('Cancelled. No changes were made.');
    return;
  }

  await grantAdmin({ uid, auth, database: getDatabase() });
  console.log('Admin access granted. Sign out and sign back in so Firebase refreshes the ID token.');
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}

module.exports = { grantAdmin, PROJECT_ID };
