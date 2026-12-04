import { cardModels, render } from "./js/cards.js";
import { getCopy } from "./js/copy.js";
import { prepareSignIn, revoke, fetchProfile } from "./js/auth.js";
import { fetchCalendarEvents, fetchSentHeaders, fetchGmailSignals } from "./js/google.js";
import { buildStats } from "./js/stats/index.js";
import { shareTiles, downloadShare } from "./js/share.js";
import { calibrationReport, renderDebug, methodComparison } from "./js/debug.js";
import { classmateCandidates } from "./js/stats/people.js";
import { createProgress } from "./js/progress.js";
import { keepAwake } from "./js/awake.js";

const root = document.getElementById("app");

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

let shareHandler = null;
function showDeck(pub, priv, copy) {
  if (shareHandler) root.removeEventListener("share", shareHandler);
  shareHandler = (e) => downloadShare(shareTiles(pub, priv, copy, { includeNames: !!e.detail?.includeNames }), priv.first_name || "You");
  root.addEventListener("share", shareHandler);
  render(root, cardModels(copy), priv, pub, copy);
}

function status(text) {
  root.replaceChildren(el("p", "loading", text));
}

const ONBOARD = [
  ["What we read", "Your Google Calendar events, and the To / Cc / Date / Subject of emails you sent in 2026. Read-only. Never email bodies, never received mail."],
  ["Where it goes", "Stats are computed in your browser. Subject lines never leave it; they're only scanned for business-speak, and just the counts go out. Calendar event titles (email addresses removed) and totals go to Claude, Anthropic's AI, once, to write your cards. We store nothing, and we ask Google to revoke your access as soon as your wrap is done (it expires within the hour either way)."],
  ["Limits", "Unofficial student project, not endorsed by Haas. Heuristics can miscount. Partiful only shows up if the event made it onto your Google Calendar. Google will call this an internal Berkeley app."],
];

function onboarding() {
  const card = el("section", "onboard");
  card.append(el("span", "kicker", "Unofficially presenting"), el("h1", "headline", "MBA 2026 Wrapped"));
  for (const [h, p] of ONBOARD) {
    const block = el("div", "ob-block");
    block.append(el("h2", "ob-h", h), el("p", "body", p));
    card.append(block);
  }
  const cohortLabel = el("label", "ob-row", "Your cohort ");
  const cohort = el("select", "ob-select");
  for (const [v, t] of [["", "Prefer not to say"], ["Axe", "Axe"], ["Blue", "Blue"], ["Gold", "Gold"], ["Oski", "Oski"], ["EWMBA", "EWMBA"]]) {
    const o = el("option", "", t);
    o.value = v;
    cohort.append(o);
  }
  cohortLabel.append(cohort);
  const consentLabel = el("label", "ob-row");
  const consent = el("input");
  consent.type = "checkbox";
  consentLabel.append(consent, document.createTextNode(" I get what's read, where it goes, and the limits."));
  const wackyLabel = el("label", "ob-row");
  const wacky = el("input");
  wacky.type = "checkbox"; // off by default: the wackiest-event card can pick a party title
  wackyLabel.append(wacky, document.createTextNode(" Add my wackiest event. It can pick a party title (yes, that kegger), so it's off unless you tick it."));
  const go = el("button", "btn share", "Sign in with Google");
  const note = el("p", "body ob-note", "Getting Google sign-in ready…");
  go.disabled = true;
  let signer = null;
  const refresh = () => { go.disabled = !(consent.checked && signer); };
  consent.onchange = refresh;
  go.onclick = () => run(cohort.value || null, signer, wacky.checked); // run() calls signer.request() before any await
  fetch("/api/health").then((r) => r.json()).then(({ client_id: id }) => {
    if (!id) throw new Error("Google client is not configured");
    return prepareSignIn(id);
  }).then((s) => { signer = s; note.textContent = ""; refresh(); })
    .catch((e) => { note.textContent = `Sign-in unavailable: ${e.message}. If you opened this inside an app, try Safari or Chrome.`; });
  card.append(cohortLabel, wackyLabel, consentLabel, go, note);
  root.replaceChildren(card);
}

async function run(cohort, signer, includeWacky = false) {
  let token = null;
  let progress = null;
  let letSleep = null;
  const authPromise = signer.request(); // synchronous inside the click, so Safari allows the popup
  try {
    const auth = await authPromise;
    token = auth.token;
    if (!auth.granted.calendar) throw new Error("Calendar access is needed for a wrap. Try again and leave Calendar ticked.");
    progress = createProgress(root);
    letSleep = keepAwake(); // a locked phone freezes the page and the scan with it
    progress.phase("Reading your calendar…", { indeterminate: true });
    const profile = await fetchProfile(token);
    const { events, tz } = await fetchCalendarEvents(token, {
      onProgress: (n) => progress.phase(`Reading your calendar… ${n.toLocaleString()} events`, { indeterminate: true }),
    });
    const debug = new URLSearchParams(location.search).has("debug");
    let gmail = null;
    let sent = null; // the full read: only under ?debug=1, as the reference the search path is checked against
    const gmailDiag = {};
    const fullDiag = {};
    let gmailFailed = false;
    if (auth.granted.gmail) {
      progress.phase("Searching the emails you sent…", { indeterminate: true });
      try {
        const candidates = classmateCandidates(events, profile.email, { selfName: profile.fullName });
        gmail = await fetchGmailSignals(token, { candidates, diag: gmailDiag,
          onProgress: (n, total) => progress.update("Searching your sent mail", n, total) });
        if (debug) {
          sent = await fetchSentHeaders(token, { diag: fullDiag, onProgress: (n, total) => progress.update("Calibration: reading every sent email", n, total) });
        }
      } catch {
        gmailFailed = true; // a Gmail list error costs the email cards, not the whole wrap
      }
    }
    await revoke(token);
    token = null;
    progress.writing();
    const stats = buildStats({ events, gmail, selfEmail: profile.email, firstName: profile.firstName, selfName: profile.fullName,
      tz, cohort, sentIncomplete: gmailFailed, includeWacky });
    const copyPromise = getCopy(stats.public);
    if (debug) {
      const report = { ...calibrationReport({ events, sent, selfEmail: profile.email, selfName: profile.fullName, tz, dropped: stats.dropped }), gmailDiag,
        comparison: gmail && sent ? methodComparison({ events, gmail, sent, selfEmail: profile.email, fullDiag }) : null };
      renderDebug(root, report, async () => showDeck(stats.public, stats.private, await copyPromise));
      return;
    }
    showDeck(stats.public, stats.private, await copyPromise);
  } catch (e) {
    progress?.stop();
    status(`Something went wrong: ${e.message}`);
  } finally {
    progress?.stop();
    letSleep?.();
    if (token) revoke(token).catch(() => {});
  }
}

async function main() {
  if (new URLSearchParams(location.search).has("fixture")) {
    const { public: pub, private: priv } = await (await fetch("/fixtures/stats.json")).json();
    showDeck(pub, priv, await getCopy(pub));
    return;
  }
  onboarding();
}

main().catch((e) => { root.textContent = `Something broke: ${e.message}`; });
