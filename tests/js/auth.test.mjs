import { test } from "node:test";
import assert from "node:assert/strict";

test("CR3: prepared sign-in calls requestAccessToken synchronously inside the click (Safari popup rule)", async () => {
  let cb = null;
  let requested = 0;
  globalThis.window = { google: { accounts: { oauth2: {
    initTokenClient: (cfg) => { cb = cfg.callback; return { requestAccessToken: () => { requested += 1; } }; },
    hasGrantedAllScopes: (resp, scope) => resp.scope.includes(scope),
  } } } };
  const { prepareSignIn, SCOPES } = await import("../../public/js/auth.js");
  const signer = await prepareSignIn("cid");
  const p = signer.request();
  assert.equal(requested, 1, "requestAccessToken must run before any await");
  cb({ access_token: "tok", scope: SCOPES.calendar });
  const r = await p;
  assert.deepEqual(r, { token: "tok", granted: { calendar: true, gmail: false } });
  delete globalThis.window;
});
