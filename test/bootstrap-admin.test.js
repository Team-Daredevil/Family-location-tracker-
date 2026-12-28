import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { grantAdmin } = require("../functions/scripts/bootstrap-admin.js");

test("admin bootstrap approves the account and preserves existing custom claims", async () => {
  const calls = [];
  const auth = {
    async getUser(uid) {
      calls.push(["getUser", uid]);
      return { uid, email: "admin@example.test", customClaims: { support: true } };
    },
    async setCustomUserClaims(uid, claims) {
      calls.push(["setCustomUserClaims", uid, claims]);
    }
  };
  const database = {
    ref(path) {
      return {
        async set(value) {
          calls.push(["database.set", path, value]);
        }
      };
    }
  };

  const user = await grantAdmin({ uid: "first-admin-uid", auth, database });

  assert.equal(user.uid, "first-admin-uid");
  assert.deepEqual(calls, [
    ["getUser", "first-admin-uid"],
    ["database.set", "approved/first-admin-uid", true],
    ["setCustomUserClaims", "first-admin-uid", { support: true, admin: true }]
  ]);
});

test("admin bootstrap rejects unsafe UIDs before changing Firebase", async () => {
  let called = false;
  const auth = { async getUser() { called = true; } };
  const database = { ref() { called = true; } };

  await assert.rejects(
    grantAdmin({ uid: "../other-user", auth, database }),
    /valid Firebase Authentication UID/
  );
  assert.equal(called, false);
});
