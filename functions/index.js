const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { getMessaging } = require('firebase-admin/messaging');
const { onValueWritten } = require('firebase-functions/v2/database');

initializeApp({
  databaseURL: 'https://family-safety-tracking-default-rtdb.europe-west1.firebasedatabase.app'
});

const database = getDatabase();
const messaging = getMessaging();

exports.notifyFamilyOnSos = onValueWritten(
  {
    ref: '/locations/{uid}/sos',
    instance: 'family-safety-tracking-default-rtdb',
    region: 'europe-west1'
  },
  async (event) => {
    const wasActive = event.data.before.val() === true;
    const isActive = event.data.after.val() === true;

    // Notify only on a new SOS activation, not on unrelated location updates.
    if (wasActive || !isActive) return;

    const senderUid = event.params.uid;
    const [approvedSnapshot, senderSnapshot, tokensSnapshot] = await Promise.all([
      database.ref('approved').once('value'),
      database.ref('locations/' + senderUid).once('value'),
      database.ref('pushTokens').once('value')
    ]);

    const approved = approvedSnapshot.val() || {};
    if (approved[senderUid] !== true) {
      console.warn('Ignoring SOS from an account that is not approved:', senderUid);
      return;
    }

    const sender = senderSnapshot.val() || {};
    const senderName = typeof sender.name === 'string' && sender.name.trim()
      ? sender.name.trim()
      : 'A family member';
    const tokenTree = tokensSnapshot.val() || {};
    const targets = [];

    Object.entries(tokenTree).forEach(([uid, tokenRecords]) => {
      if (uid === senderUid || approved[uid] !== true || !tokenRecords ||
          typeof tokenRecords !== 'object') return;

      Object.entries(tokenRecords).forEach(([tokenId, record]) => {
        if (record && typeof record.token === 'string' && record.token) {
          targets.push({ uid, tokenId, token: record.token });
        }
      });
    });

    if (!targets.length) {
      console.info('SOS activated, but no other approved family member has registered push notifications.');
      return;
    }

    const messageData = {
      data: {
        title: 'Family Tracker SOS',
        body: senderName + ' has requested help. Open Family Tracker to view their location.',
        senderUid,
        url: '/'
      },
      webpush: {
        headers: { Urgency: 'high' }
      }
    };

    // FCM multicast requests accept at most 500 registration tokens.
    for (let offset = 0; offset < targets.length; offset += 500) {
      const batch = targets.slice(offset, offset + 500);
      const response = await messaging.sendEachForMulticast({
        ...messageData,
        tokens: batch.map((item) => item.token)
      });

      const removals = {};
      response.responses.forEach((result, index) => {
        if (result.success) return;
        const code = result.error && result.error.code;
        if (code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token') {
          const item = batch[index];
          removals['pushTokens/' + item.uid + '/' + item.tokenId] = null;
        } else {
          console.error('Could not send SOS push notification:', code || result.error);
        }
      });

      if (Object.keys(removals).length) {
        await database.ref().update(removals);
      }
    }
  }
);
