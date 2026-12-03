// Google Identity Services token client. The access token lives only in memory and is revoked after the run.
export const SCOPES = {
  calendar: "https://www.googleapis.com/auth/calendar.readonly",
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
};
const ALL = ["openid", "email", "profile", SCOPES.calendar, SCOPES.gmail].join(" ");

function gis() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = () => {
      if (window.google?.accounts?.oauth2) return resolve(window.google.accounts.oauth2);
      if (Date.now() - t0 > 10000) return reject(new Error("Google sign-in failed to load"));
      setTimeout(poll, 100);
    };
    poll();
  });
}

// Prepare the token client before the click: Safari only opens Google's popup if requestAccessToken runs
// synchronously inside the tap, so nothing may be awaited between the click and request().
export async function prepareSignIn(clientId) {
  const oauth2 = await gis();
  let pending = null;
  const client = oauth2.initTokenClient({
    client_id: clientId,
    scope: ALL,
    include_granted_scopes: true,
    callback: (resp) => {
      if (!pending) return;
      const { resolve, reject } = pending;
      pending = null;
      if (resp.error) return reject(new Error(resp.error_description || resp.error));
      resolve({
        token: resp.access_token,
        granted: {
          calendar: oauth2.hasGrantedAllScopes(resp, SCOPES.calendar),
          gmail: oauth2.hasGrantedAllScopes(resp, SCOPES.gmail),
        },
      });
    },
    error_callback: (err) => {
      if (!pending) return;
      const { reject } = pending;
      pending = null;
      reject(new Error(err?.type === "popup_closed" ? "Sign-in window was closed" : (err?.message || "Sign-in failed")));
    },
  });
  return {
    request() {
      const p = new Promise((resolve, reject) => { pending = { resolve, reject }; });
      client.requestAccessToken();
      return p;
    },
  };
}

// Bounded: if Google's callback never fires, a finished scan must still render (the token expires on its own).
export async function revoke(token, { timeoutMs = 3000 } = {}) {
  if (!token) return;
  const oauth2 = await gis();
  await Promise.race([
    new Promise((resolve) => oauth2.revoke(token, () => resolve())),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export async function fetchProfile(token, fetchImpl = fetch) {
  const r = await fetchImpl("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`profile ${r.status}`);
  const p = await r.json();
  return { email: String(p.email || "").toLowerCase(), firstName: p.given_name || (p.name || "You").split(" ")[0], fullName: p.name || "" };
}
